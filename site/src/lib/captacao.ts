// Formulário de cadastro (FormularioContato.astro): máscara do telefone, validação, envio para /api/contato e
// agradecimento. A pessoa deixa nome e WhatsApp (obrigatórios) e, se quiser, o e-mail, para acompanhar as
// atualizações do painel, os novos painéis e os outros levantamentos de dados do mandato. Junto vão a origem
// (cartão do fim da página ou janela de compartilhar) e, na página da linha, o código da linha que ela via.
// Depois de enviar, a caixa troca o formulário pelo agradecimento (e avisa quem chamou, em `aoEnviar`).
import { lerCadastro, mascararTelefone } from "./contato.js";

interface Opcoes {
  /** "Agora não" foi tocado. */
  aoDispensar?: () => void;
  /** O cadastro foi guardado. */
  aoEnviar?: () => void;
}

const ROTULO = "Acompanhar";

const MENSAGENS = {
  nome: "Digite o seu nome.",
  telefone: "Digite um WhatsApp com DDD, por exemplo (21) 99999-9999.",
  email: "Esse e-mail parece incompleto. Confira ou deixe o campo em branco (é opcional).",
} as const;

export function ligarCaptacao(caixa: HTMLElement, { aoDispensar, aoEnviar }: Opcoes = {}) {
  const form = caixa.querySelector<HTMLFormElement>("[data-contato]");
  const erro = caixa.querySelector<HTMLElement>("[data-erro]");
  const agradecimento = caixa.querySelector<HTMLElement>("[data-agradecimento]");
  const enviar = caixa.querySelector<HTMLButtonElement>("[data-enviar]");
  if (!form || !erro || !agradecimento || !enviar) return;

  const campo = (nome: string) => form.elements.namedItem(nome) as HTMLInputElement;
  // Quando o formulário apareceu para a pessoa (a janela de compartilhar só abre depois): o servidor
  // desconfia de quem preenche e envia em menos de um instante.
  let apareceuEm = performance.now();

  const limparMarcas = () => {
    form.querySelectorAll<HTMLInputElement>("input[aria-invalid]").forEach((i) => i.removeAttribute("aria-invalid"));
    erro.hidden = true;
  };
  const mostrarErro = (texto: string, alvo?: HTMLInputElement) => {
    erro.textContent = texto;
    erro.hidden = false;
    if (alvo) {
      alvo.setAttribute("aria-invalid", "true");
      alvo.focus();
    }
  };

  // Captcha Turnstile (só se o site foi construído com PUBLIC_TURNSTILE_SITEKEY): carrega o script uma vez.
  if (form.querySelector(".cf-turnstile") && !document.querySelector("script[data-turnstile]")) {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    script.dataset.turnstile = "";
    document.head.append(script);
  }

  // Máscara: (21) 99999-9999 enquanto digita ou cola (com +55, espaços e traços).
  campo("telefone").addEventListener("input", (e) => {
    const i = e.target as HTMLInputElement;
    i.value = mascararTelefone(i.value);
  });
  // Ao corrigir o campo, a marca de erro dele sai.
  form.addEventListener("input", (e) => (e.target as HTMLInputElement).removeAttribute("aria-invalid"));

  caixa.querySelector("[data-agora-nao]")?.addEventListener("click", () => {
    limparMarcas();
    aoDispensar?.();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    limparMarcas();
    const campos = new FormData(form);
    const lido = lerCadastro({ nome: campos.get("nome"), telefone: campos.get("telefone"), email: campos.get("email") });
    if (!lido.ok) {
      mostrarErro(MENSAGENS[lido.campo], campo(lido.campo));
      return;
    }
    if (campos.get("consentimento") !== "on") {
      mostrarErro("Para deixar os seus dados, marque a autorização acima.");
      return;
    }
    enviar.disabled = true;
    enviar.textContent = "Enviando…";
    try {
      const r = await fetch("/api/contato", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: campos.get("nome"),
          telefone: campos.get("telefone"),
          email: campos.get("email"),
          site: campos.get("site"),
          consentimento: true,
          origem: form.dataset.origem ?? "card_acompanhe",
          linha: form.dataset.linha ?? null,
          turnstile: campos.get("cf-turnstile-response"),
          tempoMs: Math.round(performance.now() - apareceuEm),
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      form.hidden = true;
      agradecimento.hidden = false;
      aoEnviar?.();
    } catch {
      mostrarErro("Não conseguimos guardar o seu cadastro agora. Tente de novo mais tarde.");
      (window as unknown as { turnstile?: { reset: () => void } }).turnstile?.reset(); // o token vale uma vez só
      enviar.disabled = false;
      enviar.textContent = ROTULO;
    }
  });

  // A janela de compartilhar abre o formulário depois de carregada: o relógio recomeça quando ele fica visível.
  new IntersectionObserver((entradas, obs) => {
    if (entradas.some((x) => x.isIntersecting)) {
      apareceuEm = performance.now();
      obs.disconnect();
    }
  }).observe(form);
}
