// Worker `coletor-vivo`: o Durable Object que busca o mapa ao vivo a cada ~9 s (Etapa 3 da fluidez, 18/12/2026).
// Regras e ciclo em ../../functions/_lib/coletor-vivo.js; ativação em docs/OPERACAO.md ("Coletor contínuo do mapa ao vivo").
//
// - O alarme roda sem parar: busca, aplica as regras e guarda o retrato pronto (texto JSON) na memória do objeto.
// - `GET /retrato` (só pelo binding do Pages, nunca pela internet) devolve esse texto na hora, com a hora em que foi montado.
// - O cron do Worker (a cada minuto) só confere se o alarme está marcado: se algo o derrubar, ele volta sozinho.
// - A cada minuto o último retrato bom e a memória do "anterior" vão para o armazenamento do objeto, para um reinício não
//   começar do zero.
// Nenhuma placa ou identificador de viagem: o retrato é o mesmo do /api/vivo (decisão D3 do gabinete).

import {
  CABECALHO_GERADO,
  CAMINHO_GARANTIR,
  CAMINHO_RETRATO,
  INTERVALO_MS,
  NOME_DO_OBJETO,
  PERSISTIR_A_CADA_MS,
  ROTAS_VALIDADE_MS,
  cicloDoColetor,
  retratoServivel,
} from "../../functions/_lib/coletor-vivo.js";

const CAMINHO_ROTAS = "/dados/vivo/rotas.json";

export class ColetorVivo {
  /** `agora` e `buscar` só são trocados nos testes. */
  constructor(state, env, { agora = () => Date.now(), buscar = (...a) => fetch(...a) } = {}) {
    this.state = state;
    this.env = env;
    this.agora = agora;
    this.buscar = buscar;
    this.servido = null; // { texto, geradoEm }
    this.estado = { bom: null, memoria: null };
    this.rotas = null;
    this.rotasEm = 0;
    this.persistidoEm = 0;
    this.ciclos = 0;
    this.ultimaSituacao = "aquecendo";
    // Volta do armazenamento antes de atender qualquer pedido.
    state.blockConcurrencyWhile(async () => {
      const guardado = await state.storage.get(["bom", "memoria", "rotas"]);
      this.estado = { bom: guardado.get("bom") ?? null, memoria: guardado.get("memoria") ?? null };
      this.rotas = guardado.get("rotas") ?? null;
      if (this.estado.bom?.gerado_em) this.servir(this.estado.bom);
    });
  }

  servir(corpo) {
    this.servido = { texto: JSON.stringify(corpo), geradoEm: Date.parse(corpo.gerado_em) || this.agora() };
  }

  async garantirAlarme() {
    const marcado = await this.state.storage.getAlarm();
    if (marcado == null) await this.state.storage.setAlarm(this.agora() + 100);
  }

  /** route_id -> código da linha, lidos do próprio site (SITE_URL) e guardados por 10 min; o último bom fica no armazenamento. */
  async carregarRotas() {
    if (this.rotas && this.agora() - this.rotasEm < ROTAS_VALIDADE_MS) return this.rotas;
    const base = this.env?.SITE_URL;
    if (!base) return this.rotas;
    try {
      const r = await this.buscar(new URL(CAMINHO_ROTAS, base).toString(), { headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { rotas } = await r.json();
      if (rotas && typeof rotas === "object") {
        const mudou = JSON.stringify(rotas) !== JSON.stringify(this.rotas);
        this.rotas = rotas;
        this.rotasEm = this.agora();
        if (mudou) await this.state.storage.put("rotas", rotas);
      }
    } catch {
      /* sem a lista nova, segue com a última boa */
    }
    return this.rotas;
  }

  async alarm() {
    try {
      const agoraMs = this.agora();
      const rotas = await this.carregarRotas();
      const r = await cicloDoColetor({ rotas, agoraMs, buscar: this.buscar, estado: this.estado });
      this.estado = r.estado;
      this.ultimaSituacao = r.situacao;
      this.ciclos += 1;
      if (r.servir) this.servir(r.servir);
      if (agoraMs - this.persistidoEm >= PERSISTIR_A_CADA_MS && this.estado.bom) {
        this.persistidoEm = agoraMs;
        await this.state.storage.put({ bom: this.estado.bom, memoria: this.estado.memoria });
      }
    } finally {
      // O próximo ciclo é marcado sempre, mesmo se este falhar.
      await this.state.storage.setAlarm(this.agora() + INTERVALO_MS);
    }
  }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    await this.garantirAlarme();
    if (pathname === CAMINHO_GARANTIR) return new Response(null, { status: 204 });
    if (pathname !== CAMINHO_RETRATO) return new Response("não encontrado", { status: 404 });
    const s = this.servido;
    if (!s || !retratoServivel(s.geradoEm, this.agora())) {
      // Sem retrato bom recente: o /api/vivo cai no fluxo antigo.
      return new Response(JSON.stringify({ situacao: this.ultimaSituacao }), { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } });
    }
    return new Response(s.texto, {
      headers: { "Content-Type": "application/json; charset=utf-8", [CABECALHO_GERADO]: String(s.geradoEm), "X-Coletor-Ciclos": String(this.ciclos) },
    });
  }
}

const objeto = (env) => env.COLETOR_VIVO.get(env.COLETOR_VIVO.idFromName(NOME_DO_OBJETO));

export default {
  // O Worker não atende a internet (workers_dev = false); este fetch só existe para o `wrangler dev` local.
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === CAMINHO_RETRATO || pathname === CAMINHO_GARANTIR) return objeto(env).fetch(request);
    return new Response("coletor-vivo", { status: 200 });
  },
  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(objeto(env).fetch(`https://coletor-vivo${CAMINHO_GARANTIR}`));
  },
};
