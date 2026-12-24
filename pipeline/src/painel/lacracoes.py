"""Contagem dos lacres da fiscalização: registros da tabela e ônibus diferentes.

A tabela `veiculo_fiscalizacao_lacre` tem uma linha por veículo, data de início e auto de infração.
Um ônibus lacrado uma vez com dois autos aparece em duas linhas, e o mesmo ônibus pode ser lacrado
de novo depois. Por isso o número de registros não é o número de ônibus: as duas contas saem sempre
juntas, com nomes diferentes.

"Sem baixa" é o registro sem data de fim. Não prova que o ônibus esteja lacrado hoje: a SMTR pode
não ter dado baixa.
"""

import re
from collections.abc import Callable, Iterable


def veiculo(id_veiculo: str) -> str:
    """Número do ônibus sem espaços nem sinais: a fonte traz "D17501" e " D17501"."""
    return re.sub(r"[^A-Za-z0-9]", "", id_veiculo).upper()


def sem_baixa(registro: dict) -> bool:
    return registro["data_fim_lacre"] is None


def contar(registros: Iterable[dict]) -> dict[str, int]:
    """Registros e ônibus diferentes, no total e só entre os que estão sem baixa."""
    registros = list(registros)
    abertos = [r for r in registros if sem_baixa(r)]
    return {
        "registros": len(registros),
        "onibus": len({veiculo(r["id_veiculo"]) for r in registros}),
        "registros_sem_baixa": len(abertos),
        "onibus_sem_baixa": len({veiculo(r["id_veiculo"]) for r in abertos}),
    }


def contar_por(registros: Iterable[dict], chave: Callable[[dict], str]) -> dict[str, dict]:
    """A mesma conta em cada grupo. Os ônibus dos grupos não se somam: o mesmo ônibus pode estar
    em dois meses ou em dois consórcios."""
    grupos: dict[str, list[dict]] = {}
    for r in registros:
        grupos.setdefault(chave(r), []).append(r)
    return {k: contar(grupos[k]) for k in sorted(grupos)}
