"""Texto oficial dos incisos dos decretos que definem as infrações (Código Disciplinar do SPPO).

A tabela `rj-smtr.veiculo.infracao` corta o texto da infração em 100 caracteres. Para os códigos
cujo texto veio cortado, o texto completo é o do próprio inciso do decreto (ex.: "024.XV" =
Decreto 36.343/2012, art. 24, inciso XV). Aqui as páginas dos decretos são lidas e divididas em
artigo e inciso, sem resumir nem reescrever.

Segurança: um texto do decreto só é aceito se COMEÇAR igual ao trecho que a fonte já traz (sem
acento e sem diferença de maiúsculas). Se não bater, o painel fica com o trecho cortado.
"""

from __future__ import annotations

import re
import unicodedata
from html import unescape

import requests

DECRETOS = {
    "36343/12": "https://www.normasbrasil.com.br/norma/decreto-36343-2012-rio-de-janeiro_246176.html",
    "37154/13": "https://www.legisweb.com.br/legislacao/?id=261009",
    "52095/23": "https://transportes.prefeitura.rio/wp-content/uploads/sites/31/2023/03/CODIGO-DISCIPLINAR-STPC.pdf",
}

ARTIGO = re.compile(r"^Art\.?\s*(\d+)")
INCISO = re.compile(r"^([IVXL]+)\s*[-–—]\s*(.+)$")


def normalizar(texto: str) -> str:
    sem_acento = "".join(
        c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn"
    )
    return re.sub(r"[^a-z0-9]+", " ", sem_acento.lower()).strip()


def html_para_linhas(conteudo: bytes) -> list[str]:
    try:
        texto = conteudo.decode("utf-8")
    except UnicodeDecodeError:
        texto = conteudo.decode("cp1252", errors="replace")
    texto = re.sub(r"(?is)<(script|style).*?</\1>", " ", texto)
    texto = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", texto)
    texto = unescape(re.sub(r"<[^>]+>", " ", texto))
    linhas = [re.sub(r"\s+", " ", linha).strip() for linha in texto.split("\n")]
    return [linha for linha in linhas if linha]


def pdf_para_linhas(conteudo: bytes) -> list[str]:
    import io

    import pdfplumber

    with pdfplumber.open(io.BytesIO(conteudo)) as pdf:
        texto = "\n".join(pagina.extract_text() or "" for pagina in pdf.pages)
    linhas = [re.sub(r"\s+", " ", linha).strip() for linha in texto.split("\n")]
    return [linha for linha in linhas if linha]


def incisos_do_texto(linhas: list[str]) -> dict[tuple[int, str], str]:
    """(artigo, inciso) → texto do inciso, na primeira vez que aparece em cada artigo.

    O texto do próprio artigo (sem inciso) fica em (artigo, "").
    """
    saida: dict[tuple[int, str], str] = {}
    artigo: int | None = None
    for linha in linhas:
        m = ARTIGO.match(linha)
        if m:
            artigo = int(m.group(1))
            corpo = re.sub(r"^Art\.?\s*\d+\s*[º°o\.]?\s*", "", linha).strip()
            saida.setdefault((artigo, ""), corpo.rstrip(":;. ").strip())
            continue
        m = INCISO.match(linha)
        if m and artigo is not None:
            chave = (artigo, m.group(1))
            if chave not in saida:
                saida[chave] = m.group(2).strip().rstrip(":;. ").strip()
    return saida


def baixar_incisos(url: str) -> dict[tuple[int, str], str]:
    resposta = requests.get(url, headers={"User-Agent": "Mozilla/5.0"}, timeout=60)
    resposta.raise_for_status()
    if url.lower().endswith(".pdf"):
        return incisos_do_texto(pdf_para_linhas(resposta.content))
    return incisos_do_texto(html_para_linhas(resposta.content))


def texto_completo(trecho: str, oficial: str | None) -> str | None:
    """O texto oficial, se ele começar igual ao trecho cortado da fonte; senão, None."""
    if not oficial:
        return None
    base = normalizar(trecho.rstrip("…"))
    if len(base) < 20:
        return None
    return oficial if normalizar(oficial).startswith(base) else None
