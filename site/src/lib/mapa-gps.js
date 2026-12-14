// "Minha localização" contínua no mapa: watchPosition com 3 estados (padrão Google Maps / Waze) e as regras de quando
// mexer na câmera e quando refazer a busca de pontos. Sem React nem MapLibre, para testar em Node.
//
// Estados do botão de GPS:
//   desligado     sem watchPosition, nada no mapa;
//   acompanhando  ponto azul e halo em tempo real, a câmera acompanha de leve quando a pessoa anda;
//   livre         o GPS segue ligado (o ponto azul continua andando), mas a câmera foi solta porque a pessoa arrastou o mapa.
// Toque no botão: desligado → acompanhando; livre → acompanhando (centraliza); acompanhando → desligado.
// Arrastar o mapa: acompanhando → livre. "Limpar" (ou escolher outro lugar de origem): qualquer estado → desligado.
import { distanciaReta } from "./mapa-pontos.js";

export const OPCOES_GPS = { enableHighAccuracy: true, maximumAge: 5_000, timeout: 15_000 };
export const LIMIAR_CAMERA_M = 12; // a câmera só se mexe se a pessoa andou mais que isso desde a última vez (sem tremer)
export const LIMIAR_BUSCA_M = 45; // distâncias a pé e "chegando perto de você" só refazem se andou mais que isso (sem pedido a cada passo)
export const DURACAO_CAMERA_MS = 800;

export const MODOS_GPS = ["desligado", "acompanhando", "livre"];

/** Transição do botão de GPS. Eventos: "toque", "arrastou", "limpar". */
export function proximoModoGps(modo, evento) {
  if (evento === "limpar") return "desligado";
  if (evento === "toque") return modo === "acompanhando" ? "desligado" : "acompanhando";
  if (evento === "arrastou") return modo === "acompanhando" ? "livre" : modo;
  return modo;
}

/**
 * A cada posição nova: o que fazer. `ref`: { camera, busca } = últimas posições {lat, lon} em que a câmera foi movida e em que
 * a busca de pontos foi feita. Devolve { camera, busca } (booleanos).
 */
export function passoDoRastreio({ modo, ref, pos }) {
  const longe = (de, limite) => !de || distanciaReta(de.lat, de.lon, pos.lat, pos.lon) > limite;
  return {
    camera: modo === "acompanhando" && longe(ref.camera, LIMIAR_CAMERA_M),
    busca: longe(ref.busca, LIMIAR_BUSCA_M),
  };
}

/**
 * Controle do watchPosition. `geolocation` e `documento` são injetados (no navegador: navigator.geolocation e document).
 * aoPosicao({ lat, lon, precisao }, primeira) a cada leitura; aoErro(erro, primeira). Pausa com a aba escondida (economia de
 * bateria) e retoma ao voltar; `parar()` limpa tudo (também no unmount).
 */
export function criarRastreioGps({ geolocation, documento, aoPosicao, aoErro }) {
  let id = null;
  let quer = false;
  let primeira = true;
  const ok = (pos) => {
    const eraPrimeira = primeira;
    primeira = false;
    aoPosicao({ lat: pos.coords.latitude, lon: pos.coords.longitude, precisao: pos.coords.accuracy }, eraPrimeira);
  };
  const erro = (e) => {
    aoErro?.(e, primeira);
    if (e?.code === 1) parar(); // permissão negada: não adianta continuar pedindo
  };
  const ligarWatch = () => {
    if (id !== null || !geolocation) return;
    id = geolocation.watchPosition(ok, erro, OPCOES_GPS);
  };
  const desligarWatch = () => {
    if (id === null) return;
    geolocation.clearWatch(id);
    id = null;
  };
  const visibilidade = () => {
    if (!quer) return;
    if (documento.hidden) desligarWatch();
    else ligarWatch();
  };
  function parar() {
    quer = false;
    desligarWatch();
    documento.removeEventListener("visibilitychange", visibilidade);
  }
  return {
    iniciar() {
      if (quer) return;
      quer = true;
      primeira = true;
      documento.addEventListener("visibilitychange", visibilidade);
      if (!documento.hidden) ligarWatch();
    },
    parar,
    get ativo() {
      return quer;
    },
    get observando() {
      return id !== null;
    },
  };
}
