"""Transforma as falhas do pytest (arquivo junit.xml) em anotações do GitHub Actions.

As anotações aparecem no topo da execução, sem abrir o log inteiro, e também podem ser lidas
pela API do GitHub. Uso: python3 scripts/anotar-falhas-testes.py pipeline/junit.xml [pipeline/pytest.log]

Com o segundo argumento, o final da saída do pytest também vira uma anotação (útil quando o
pytest nem chega a gerar o junit.xml, por exemplo num erro de importação).
"""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET


def _escapar(texto: str, propriedade: bool = False) -> str:
    texto = texto.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return texto.replace(":", "%3A").replace(",", "%2C") if propriedade else texto


def _anotar_final_do_log(caminho_log: str) -> None:
    try:
        with open(caminho_log, encoding="utf-8", errors="replace") as arquivo:
            texto = arquivo.read()
    except OSError as erro:
        print(f"::error title=Saída do pytest::não consegui ler {caminho_log}: {_escapar(str(erro))}")
        return
    print(f"::error title=Saída do pytest (final)::{_escapar(texto[-3500:])}")


def main(caminho: str, caminho_log: str | None = None) -> int:
    if caminho_log:
        _anotar_final_do_log(caminho_log)
    try:
        raiz = ET.parse(caminho).getroot()
    except (OSError, ET.ParseError) as erro:
        print(f"::error title=Testes::não consegui ler {caminho}: {_escapar(str(erro))}")
        return 0
    total = 0
    for caso in raiz.iter("testcase"):
        for no in [*caso.findall("failure"), *caso.findall("error")]:
            total += 1
            titulo = f"{caso.get('classname', '')}::{caso.get('name', '')}"
            detalhe = f"{no.get('message', '')}\n{no.text or ''}"
            print(f"::error title={_escapar(titulo, True)}::{_escapar(detalhe[:3500])}")
    if total == 0:
        print("Nenhuma falha de teste encontrada no relatório.")
    return 0


if __name__ == "__main__":
    # No Windows o console usa uma codificação que não aceita acentos e emojis.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "junit.xml", sys.argv[2] if len(sys.argv) > 2 else None))
