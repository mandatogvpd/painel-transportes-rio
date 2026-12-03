// Formulário de contato (FormularioContato.astro): valida, envia para /api/contato e mostra o
// agradecimento. A pessoa deixa o contato se quiser acompanhar as atualizações do painel, os novos painéis e
// os outros levantamentos de dados do mandato; nada é ligado à linha que ela estava vendo.
// Depois de enviar, a caixa troca o formulário pelo agradecimento (e avisa quem chamou, em `aoEnviar`).
import { lerContato } from "./contato.js";

interface Opcoes {
  /** "Agora não" foi tocado. */
  aoDispensar?: () => void;
  /** O contato foi guardado. */
  aoEnviar?: () => void;
}

const ROTULO = "Acompanhar";

export function ligarCaptacao(caixa: HTMLElement, { aoDispensar, aoEnviar }: Opcoes = {}) {
  const form = caixa.querySelector<HTMLFormElement>("[data-contato]");
  const erro = caixa.querySelector<HTMLElement>("[data-erro]");
  const agradecimento = caixa.querySelector<HTMLElement>("[data-agradecimento]");
  const enviar = caixa.querySelector<HTMLButtonElement>("[data-enviar]");
  if (!form || !erro || !agradecimento || !enviar) return;

  const mostrarErro = (texto: string) => {
    erro.textContent = texto;
    erro.hidden = false;
  };

  caixa.querySelector("[data-agora-nao]")?.addEventListener("click", () => {
    erro.hidden = true;
    aoDispensar?.();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    erro.hidden = true;
    const campos = new FormData(form);
    if (!lerContato(campos.get("contato"))) {
      mostrarErro("Digite um WhatsApp com DDD (ex.: 21 99999-9999) ou um e-mail válido.");
      return;
    }
    if (campos.get("consentimento") !== "on") {
      mostrarErro("Para deixar o seu contato, marque a autorização acima.");
      return;
    }
    enviar.disabled = true;
    enviar.textContent = "Enviando…";
    try {
      const r = await fetch("/api/contato", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contato: campos.get("contato"),
          site: campos.get("site"),
          consentimento: true,
          origem: form.dataset.origem ?? "pagina",
        }),
      });
      if (!r.ok) throw new Error(String(r.status));
      form.hidden = true;
      agradecimento.hidden = false;
      aoEnviar?.();
    } catch {
      mostrarErro("Não conseguimos guardar o seu contato agora. Tente de novo mais tarde.");
      enviar.disabled = false;
      enviar.textContent = ROTULO;
    }
  });
}
