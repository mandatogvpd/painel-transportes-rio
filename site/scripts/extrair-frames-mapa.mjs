// Converte os vídeos do mapa do Rio (site/src/raw-assets/map-<tema>.mp4) em sequências de quadros
// WebP para o topo da landing e grava o manifesto (site/public/frames/manifest.json) com o que o site
// precisa saber de cada tema: quantos quadros, tamanho, cor da borda esquerda e versão.
//
// Cada tema sai em dois formatos:
//   - paisagem: site/public/frames/<tema>/frame_0001.webp…         (computador e tablet deitado)
//   - retrato:  site/public/frames/<tema>-retrato/frame_0001.webp… (celular em pé: recorte vertical
//     do vídeo no trecho onde os ônibus passam, com um terço do peso)
//
// Tema claro: o vídeo vem com o chão bege. O script mede o chão e faz duas coisas: tira o tom bege
// (balanço de branco, canal a canal) e clareia por igual até o chão ficar quase branco (CHAO_CLARO).
// O que já era mais claro que o chão (faces iluminadas dos morros, teto dos ônibus) entra num
// "ombro" suave até o branco, sem estourar: o relevo, as sombras e os detalhes continuam visíveis.
//
// Qualidade: o ffmpeg só decodifica e corrige a cor; quem grava o WebP é o sharp, com a conversão de
// cor "sharp YUV" (bordas das linhas ciano sem borrão); no claro, também uma nitidez leve (NITIDEZ).
//
// Rodar (na raiz do repositório):   npm --prefix site run frames
// Só um tema:                       npm --prefix site run frames -- dark
// Outro ffmpeg:                     FFMPEG=/caminho/ffmpeg npm --prefix site run frames
//
// Os MP4 ficam fora do Git (.gitignore); os quadros e o manifesto entram no Git, porque o build da
// publicação não tem os vídeos. Um tema sem vídeo nesta máquina mantém os quadros que já existem.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGEM = path.join(SITE, "src", "raw-assets");
const DESTINO = path.join(SITE, "public", "frames");
const MANIFESTO = path.join(DESTINO, "manifest.json");
const TEMAS = ["light", "dark"];

// Parâmetros da conversão. Mudar qualquer um gera uma versão nova (os navegadores baixam de novo).
const FPS = 24;
const LARGURA_MAXIMA = 1920;
const ALTURA_MAXIMA_RETRATO = 1080;
/** Qualidade do WebP (0 a 100) e esforço do codificador (0 a 6: mais lento, arquivo menor). */
const QUALIDADE = 80;
const ESFORCO = 5;
/**
 * Nitidez leve só no brilho (não mexe na cor), aplicada no tamanho final de cada formato. Só no
 * tema claro: no escuro ela realça o granulado do brilho das linhas e o peso sobe um quarto.
 */
const NITIDEZ = { light: ",unsharp=5:5:0.4:5:5:0" };
/**
 * Recorte do celular: proporção (largura ÷ altura), centro horizontal no vídeo (0 a 1) e quadros por
 * segundo (metade: no celular a rolagem é rápida e o peso cai pela metade).
 */
const RETRATO = { proporcao: 16 / 27, centro: 0.66, fps: 12 };
/**
 * Temas com o chão corrigido e o brilho (0 a 255) a que o chão chega. 255 seria branco puro, mas
 * estoura o relevo (o que é mais claro que o chão não teria para onde ir); 251 fica branco aos olhos
 * e deixa 4 tons para as faces iluminadas.
 */
const CHAO_CLARO = { light: 251 };

/** Acha o ffmpeg: variável FFMPEG, depois o PATH, depois a pasta do winget (Windows recém-instalado). */
function acharFfmpeg() {
  const candidatos = [process.env.FFMPEG, "ffmpeg"].filter(Boolean);
  const pacotes = path.join(process.env.LOCALAPPDATA ?? "", "Microsoft", "WinGet", "Packages");
  if (process.platform === "win32" && fs.existsSync(pacotes)) {
    for (const pasta of fs.readdirSync(pacotes).filter((p) => p.startsWith("Gyan.FFmpeg"))) {
      for (const build of fs.readdirSync(path.join(pacotes, pasta))) {
        candidatos.push(path.join(pacotes, pasta, build, "bin", "ffmpeg.exe"));
      }
    }
  }
  for (const c of candidatos) {
    const r = spawnSync(c, ["-hide_banner", "-version"], { encoding: "utf-8" });
    if (r.status === 0) return c;
  }
  return null;
}

function rodarFfmpeg(ffmpeg, args, erro) {
  const r = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(erro);
}

/** Versão curta: muda quando o vídeo ou os parâmetros mudam (vai na URL dos quadros como ?v=). */
function versaoDe(arquivo, filtro) {
  const hash = createHash("sha256");
  hash.update(fs.readFileSync(arquivo));
  hash.update(`sharp|${QUALIDADE}|${ESFORCO}|${filtro}`);
  return hash.digest("hex").slice(0, 10);
}

/**
 * Cor típica do chão, canal a canal (r, g, b de 0 a 255): a mediana das 64 colunas da borda
 * esquerda (só chão, sem cidade) no começo, no meio e no fim do vídeo.
 */
async function corDoChao(ffmpeg, video) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "frames-mapa-"));
  try {
    rodarFfmpeg(
      ffmpeg,
      ["-i", video, "-vf", "select='eq(n,0)+eq(n,95)+eq(n,189)'", "-fps_mode", "passthrough", path.join(pasta, "a_%d.png")],
      "O ffmpeg falhou ao medir o chão do vídeo.",
    );
    const canais = [[], [], []];
    for (const f of fs.readdirSync(pasta)) {
      const arquivo = path.join(pasta, f);
      const { height } = await sharp(arquivo).metadata();
      const { data, info } = await sharp(arquivo)
        .removeAlpha()
        .extract({ left: 0, top: 0, width: 64, height })
        .raw()
        .toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += info.channels) {
        for (let c = 0; c < 3; c++) canais[c].push(data[i + c]);
      }
    }
    return canais.map((v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]);
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

/**
 * Correção do tema claro (filtro lutrgb do ffmpeg), canal a canal: até a cor do chão, uma reta que
 * leva o chão ao `alvo` (balanço de branco + exposição, sem mudar o contraste das sombras); acima do
 * chão, um ombro exponencial que chega a 255 só no 255 e começa com a mesma inclinação da reta (sem
 * degrau). Assim nada estoura.
 */
function correcaoDoClaro(chao, alvo) {
  const canal = (b) => {
    const inclinacao = alvo / b;
    const folga = 255 - alvo;
    const resto = 255 - b;
    // k tal que a derivada do ombro no chão seja igual à inclinação da reta (busca binária).
    let baixo = 1e-6;
    let alto = 5;
    for (let i = 0; i < 80; i++) {
      const k = (baixo + alto) / 2;
      const derivada = (folga * k) / (1 - Math.exp(-k * resto));
      if (derivada > inclinacao) alto = k;
      else baixo = k;
    }
    const k = (baixo + alto) / 2;
    const den = 1 - Math.exp(-k * resto);
    return (
      `if(lte(val\\,${b})\\,val*${inclinacao.toFixed(6)}\\,` +
      `${alvo}+${folga}*(1-exp(-${k.toFixed(6)}*(val-${b})))/${den.toFixed(6)})`
    );
  };
  const [r, g, b] = chao;
  return `lutrgb=r='${canal(r)}':g='${canal(g)}':b='${canal(b)}'`;
}

/** Mediana de cada canal nas 4 colunas da borda esquerda do quadro, em #rrggbb. */
async function corDaBordaEsquerda(arquivo) {
  const imagem = sharp(arquivo).removeAlpha();
  const { height } = await imagem.metadata();
  const { data, info } = await imagem
    .extract({ left: 0, top: 0, width: 4, height })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const canais = [[], [], []];
  for (let i = 0; i < data.length; i += info.channels) {
    for (let c = 0; c < 3; c++) canais[c].push(data[i + c]);
  }
  return (
    "#" +
    canais
      .map((v) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)])
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Grava os PNG de uma pasta como WebP em outra, vários ao mesmo tempo. */
async function gravarWebp(origem, destino, arquivos) {
  const fila = [...arquivos];
  const trabalhador = async () => {
    for (let f = fila.shift(); f; f = fila.shift()) {
      await sharp(path.join(origem, f))
        .webp({ quality: QUALIDADE, effort: ESFORCO, smartSubsample: true })
        .toFile(path.join(destino, f.replace(/\.png$/, ".webp")));
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(8, os.cpus().length)) }, trabalhador));
}

/** Converte um formato (paisagem ou retrato) de um tema e devolve a entrada do manifesto. */
async function converter(ffmpeg, video, pasta, filtro) {
  const temporaria = fs.mkdtempSync(path.join(os.tmpdir(), "frames-mapa-png-"));
  try {
    rodarFfmpeg(
      ffmpeg,
      ["-i", video, "-an", "-vf", filtro, "-start_number", "1", path.join(temporaria, "frame_%04d.png")],
      `O ffmpeg falhou em ${path.relative(SITE, pasta)}.`,
    );
    const pngs = fs.readdirSync(temporaria).filter((f) => /^frame_\d{4}\.png$/.test(f)).sort();
    if (pngs.length === 0) throw new Error(`Nenhum quadro gerado em ${path.relative(SITE, pasta)}.`);
    fs.rmSync(pasta, { recursive: true, force: true });
    fs.mkdirSync(pasta, { recursive: true });
    await gravarWebp(temporaria, pasta, pngs);
  } finally {
    fs.rmSync(temporaria, { recursive: true, force: true });
  }
  const quadros = fs.readdirSync(pasta).filter((f) => /^frame_\d{4}\.webp$/.test(f)).sort();
  const primeiro = path.join(pasta, quadros[0]);
  const { width, height } = await sharp(primeiro).metadata();
  return {
    primeiro,
    entrada: {
      quadros: quadros.length,
      largura: width,
      altura: height,
      versao: versaoDe(video, filtro),
      peso_bytes: quadros.reduce((s, f) => s + fs.statSync(path.join(pasta, f)).size, 0),
    },
  };
}

async function extrair(ffmpeg, tema) {
  const video = path.join(ORIGEM, `map-${tema}.mp4`);
  console.log(`→ ${tema}: convertendo ${path.relative(SITE, video)}…`);

  let cor = "";
  if (CHAO_CLARO[tema]) {
    const chao = await corDoChao(ffmpeg, video);
    console.log(`  chão do vídeo: rgb(${chao.join(", ")}); corrigindo até ${CHAO_CLARO[tema]} sem estourar`);
    cor = `,${correcaoDoClaro(chao, CHAO_CLARO[tema])}`;
  }

  const paisagem = await converter(
    ffmpeg,
    video,
    path.join(DESTINO, tema),
    `fps=${FPS}${cor},scale='min(${LARGURA_MAXIMA},iw)':-2:flags=lanczos${NITIDEZ[tema] ?? ""}`,
  );
  const metade = RETRATO.proporcao / 2;
  const recorte =
    `crop=w=trunc(ih*${RETRATO.proporcao.toFixed(5)}/2)*2:h=ih:` +
    `x=trunc((iw*${RETRATO.centro}-ih*${metade.toFixed(5)})/2)*2:y=0`;
  const retrato = await converter(
    ffmpeg,
    video,
    path.join(DESTINO, `${tema}-retrato`),
    `fps=${RETRATO.fps}${cor},${recorte},scale=-2:'min(${ALTURA_MAXIMA_RETRATO},ih)':flags=lanczos${NITIDEZ[tema] ?? ""}`,
  );

  return {
    ...paisagem.entrada,
    fundo: await corDaBordaEsquerda(paisagem.primeiro),
    retrato: retrato.entrada,
  };
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  const pedidos = process.argv.slice(2);
  const desconhecidos = pedidos.filter((t) => !TEMAS.includes(t));
  if (desconhecidos.length) {
    console.error(`Tema desconhecido: ${desconhecidos.join(", ")}. Use: ${TEMAS.join(" ou ")}.`);
    process.exit(1);
  }
  const temas = (pedidos.length ? pedidos : TEMAS).filter((t) => {
    const existe = fs.existsSync(path.join(ORIGEM, `map-${t}.mp4`));
    if (!existe) console.log(`· ${t}: sem src/raw-assets/map-${t}.mp4; os quadros atuais ficam como estão.`);
    return existe;
  });
  if (temas.length === 0) {
    console.log("Nenhum vídeo para converter.");
    return;
  }

  const ffmpeg = acharFfmpeg();
  if (!ffmpeg) {
    console.error(
      "Não achei o ffmpeg. No Windows: winget install --id Gyan.FFmpeg -e " +
        "(depois feche e abra o VS Code), ou indique o caminho na variável FFMPEG.",
    );
    process.exit(1);
  }

  fs.mkdirSync(DESTINO, { recursive: true });
  const anterior = fs.existsSync(MANIFESTO) ? JSON.parse(fs.readFileSync(MANIFESTO, "utf-8")) : {};
  const manifesto = { fps: FPS, temas: { ...(anterior.temas ?? {}) } };
  for (const tema of temas) {
    const t = await extrair(ffmpeg, tema);
    manifesto.temas[tema] = t;
    console.log(
      `  paisagem: ${t.quadros} quadros de ${t.largura}×${t.altura}, ${mb(t.peso_bytes)}, ` +
        `borda esquerda ${t.fundo}, versão ${t.versao}`,
    );
    console.log(
      `  retrato:  ${t.retrato.quadros} quadros de ${t.retrato.largura}×${t.retrato.altura}, ` +
        `${mb(t.retrato.peso_bytes)}, versão ${t.retrato.versao}`,
    );
  }
  // Ordem fixa dos temas no arquivo (diff limpo no Git).
  manifesto.temas = Object.fromEntries(
    TEMAS.filter((t) => manifesto.temas[t]).map((t) => [t, manifesto.temas[t]]),
  );
  fs.writeFileSync(MANIFESTO, JSON.stringify(manifesto, null, 2) + "\n", "utf-8");
  console.log(`Manifesto: ${path.relative(SITE, MANIFESTO)}`);
}

main().catch((erro) => {
  console.error(erro.message ?? erro);
  process.exit(1);
});
