import json
from datetime import date, datetime, timedelta

import pyarrow as pa
import pyarrow.compute as pc

from painel import atualizar, config, historico
from painel.fontes import Fonte

from .conftest import ConsultorFalso, tabela_diaria

HOJE = date(2026, 11, 24)


def fonte_teste(**extra) -> Fonte:
    padrao = {
        "nome": "teste_dia",
        "descricao": "teste",
        "tipo": "diaria",
        "tabelas_origem": ("x.y.z",),
        "chaves": ("data", "servico"),
        "obrigatorias": ("data", "servico", "embarques"),
        "coluna_volume": "embarques",
        "inicio": date(2026, 9, 1),
        "janela_revisao_dias": 5,
        "lote_dias": 10,
    }
    return Fonte(**(padrao | extra))


def gerador_por_periodo(base=100, pular=(), multiplicar=None):
    def gerar(sql, p):
        dias = []
        d = p["inicio"]
        while d <= p["fim"]:
            if d not in pular:
                dias.append(d)
            d += timedelta(days=1)
        t = tabela_diaria(dias, base=base)
        if multiplicar:
            fator = pa.array([multiplicar.get(d, 1) for d in t["data"].to_pylist()], pa.int64())
            t = t.set_column(2, "embarques", pc.multiply(t["embarques"], fator))
        return t

    return gerar


def test_primeira_carga_grava_um_arquivo_por_dia(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT @inicio, @fim"))
    consultor = ConsultorFalso(gerador_por_periodo())
    r = atualizar.atualizar_diaria(fonte_teste(), consultor, HOJE)
    total_dias = (HOJE - timedelta(days=1) - date(2026, 9, 1)).days + 1
    assert r.novos == total_dias
    assert r.situacao == "ok"
    assert len(historico.dias_existentes("teste_dia")) == total_dias
    # lotes de 10 dias
    assert len(consultor.chamadas) == -(-total_dias // 10)


def test_segunda_execucao_rele_so_a_janela_e_nao_muda_nada(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    atualizar.atualizar_diaria(fonte_teste(), ConsultorFalso(gerador_por_periodo()), HOJE)
    consultor = ConsultorFalso(gerador_por_periodo())
    r = atualizar.atualizar_diaria(fonte_teste(), consultor, HOJE)
    assert consultor.chamadas[0]["inicio"] == HOJE - timedelta(days=1) - timedelta(days=4)
    assert r.novos == 0 and r.alterados == 0 and r.iguais == 5
    assert r.situacao == "sem_novidade"


def test_correcao_da_prefeitura_dentro_da_janela_vira_alterado(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    atualizar.atualizar_diaria(fonte_teste(), ConsultorFalso(gerador_por_periodo()), HOJE)
    corrigido = HOJE - timedelta(days=2)
    consultor = ConsultorFalso(gerador_por_periodo(multiplicar={corrigido: 2}))
    r = atualizar.atualizar_diaria(fonte_teste(), consultor, HOJE)
    assert r.alterados == 1
    assert historico.total_do_dia("teste_dia", corrigido, "embarques") == 2 * (100 + 101 + 102)


def test_dia_que_some_da_fonte_nao_apaga_o_arquivo(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    atualizar.atualizar_diaria(fonte_teste(), ConsultorFalso(gerador_por_periodo()), HOJE)
    sumido = HOJE - timedelta(days=3)
    r = atualizar.atualizar_diaria(
        fonte_teste(), ConsultorFalso(gerador_por_periodo(pular={sumido})), HOJE
    )
    assert historico.arquivo_do_dia("teste_dia", sumido).exists()
    assert any("mantido" in m for m in r.mensagens)


def test_queda_brusca_retem_o_dia_e_avisa(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    ontem = HOJE - timedelta(days=1)
    consultor = ConsultorFalso(gerador_por_periodo(multiplicar={}))
    atualizar.atualizar_diaria(fonte_teste(), consultor, HOJE, fim=ontem - timedelta(days=1))

    def gerar(sql, p):
        t = gerador_por_periodo()(sql, p)
        # o dia de ontem chega com 5% do volume normal
        mascara = pc.equal(t["data"], pa.scalar(ontem, pa.date32()))
        novos = pc.if_else(mascara, pc.divide(t["embarques"], 20), t["embarques"])
        return t.set_column(2, "embarques", pc.cast(novos, pa.int64()))

    r = atualizar.atualizar_diaria(fonte_teste(), ConsultorFalso(gerar), HOJE)
    assert r.retidos == [ontem.isoformat()]
    assert r.situacao == "aviso"
    assert not historico.arquivo_do_dia("teste_dia", ontem).exists()

    forcado = atualizar.atualizar_diaria(
        fonte_teste(), ConsultorFalso(gerar), HOJE, aceitar_anomalias=True
    )
    assert forcado.retidos == []
    assert historico.arquivo_do_dia("teste_dia", ontem).exists()


def test_chave_repetida_impede_a_gravacao(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))

    def repetido(sql, p):
        t = tabela_diaria([p["inicio"]])
        return pa.concat_tables([t, t])

    resultados = atualizar.atualizar(
        [fonte_teste(inicio=HOJE - timedelta(days=1))], ConsultorFalso(repetido), HOJE
    )
    assert resultados[0].situacao == "erro"
    assert "repetida" in resultados[0].mensagens[0]
    assert historico.dias_existentes("teste_dia") == []


def test_uma_fonte_com_erro_nao_impede_as_outras(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))

    def gerar(sql, p):
        if p["inicio"] < date(2026, 11, 1):
            raise RuntimeError("tabela não encontrada")
        return gerador_por_periodo()(sql, p)

    ruim = fonte_teste(nome="ruim", inicio=date(2026, 10, 1))
    boa = fonte_teste(nome="boa", inicio=date(2026, 11, 20))
    resultados = atualizar.atualizar([ruim, boa], ConsultorFalso(gerar), HOJE)
    assert [r.situacao for r in resultados] == ["erro", "ok"]
    assert historico.dias_existentes("boa")


def test_retrato(monkeypatch):
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    fonte = Fonte(
        nome="cad",
        descricao="c",
        tipo="retrato",
        tabelas_origem=("a.b.c",),
        chaves=("servico",),
        obrigatorias=("servico",),
        minimo_linhas=2,
    )
    consultor = ConsultorFalso(lambda s, p: pa.table({"servico": ["1", "2"]}))
    assert atualizar.atualizar_retrato(fonte, consultor, HOJE).novos == 1
    assert atualizar.atualizar_retrato(fonte, consultor, HOJE).situacao == "sem_novidade"
    pequeno = ConsultorFalso(lambda s, p: pa.table({"servico": ["1"]}))
    assert atualizar.atualizar([fonte], pequeno, HOJE)[0].situacao == "erro"


def test_registro_e_relatorio():
    r = atualizar.Resultado("f", "diaria", novos=2, mensagens=["a|b"])
    arquivo = atualizar.registrar_execucao([r], 2 * 1024**3, datetime(2026, 11, 24, 6, 0))
    assert arquivo.parent == config.EXECUCOES / "2026"
    registro = json.loads(arquivo.read_text(encoding="utf-8"))
    assert registro["gb_lidos"] == 2.0
    texto = atualizar.relatorio_markdown([r], 0)
    assert "`f`" in texto and "a\\|b" in texto


def _carga_com_dia_fraco(monkeypatch, fator, dias_atras):
    """Carrega o histórico normal e relê com um dia antigo de volume alterado (fator)."""
    monkeypatch.setattr(Fonte, "consulta", property(lambda self: "SELECT 1"))
    atualizar.atualizar_diaria(fonte_teste(), ConsultorFalso(gerador_por_periodo()), HOJE)
    ruim = HOJE - timedelta(days=dias_atras)

    def gerar(sql, p):
        t = gerador_por_periodo()(sql, p)
        mascara = pc.equal(t["data"], pa.scalar(ruim, pa.date32()))
        mudado = pc.divide(t["embarques"], 20) if fator < 1 else pc.multiply(t["embarques"], fator)
        novos = pc.if_else(mascara, mudado, t["embarques"])
        return t.set_column(2, "embarques", pc.cast(novos, pa.int64()))

    # Leitura forçada de uma janela que inclui o dia ruim, mas termina bem depois dele.
    inicio = ruim - timedelta(days=1)
    return ruim, atualizar.atualizar_diaria(
        fonte_teste(), ConsultorFalso(gerar), HOJE, inicio=inicio, fim=HOJE - timedelta(days=1)
    )


def test_fonte_incompleta_fora_da_janela_e_aviso_nao_erro(monkeypatch):
    # Dia antigo com 5% do volume: a fonte veio incompleta; o robô não grava, mas não fica vermelho.
    ruim, r = _carga_com_dia_fraco(monkeypatch, 0.05, 12)
    assert r.retidos == [ruim.isoformat()]
    assert r.situacao == "aviso"
    assert any("fonte está incompleta" in m for m in r.mensagens)


def test_volume_alto_demais_fora_da_janela_continua_erro(monkeypatch):
    # Volume muito acima do normal pode ser duplicação nossa: continua pedindo olhar humano.
    ruim, r = _carga_com_dia_fraco(monkeypatch, 20, 12)
    assert r.retidos == [ruim.isoformat()]
    assert r.situacao == "erro"
