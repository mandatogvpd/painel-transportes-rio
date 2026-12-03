# Fonte dos títulos (Archivo condensada)

Títulos, números grandes e a imagem do link (WhatsApp e redes) usam a Archivo, a fonte aberta que
substitui a Tusker Grotesk das Notas Técnicas do gabinete (ver `src/styles/relatorio.css`).

| Arquivo | Uso |
|---|---|
| `archivo-condensada-900.woff2` | Site: títulos e números grandes (`--fonte-titulo`, em `src/styles/global.css`) |
| `archivo-condensada-900.woff` | Build: imagens 1200×630 do link (`src/lib/compartilhar.js`; a biblioteca que desenha não lê WOFF2) |
| `OFL-Archivo.txt` | Licença da fonte (SIL Open Font License 1.1, sem nome reservado) |

Os dois arquivos são a mesma fonte: uma versão fixa da Archivo variável do pacote
`@fontsource-variable/archivo` (só os caracteres latinos), no peso 900 e na largura 78%. Uma versão
fixa tem 14 KB; a variável inteira, 90 KB.

Para gerar de novo (com Python e o pacote `fonttools[woff]`, fora do projeto):

```bash
fonttools varLib.instancer node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2 wght=900 wdth=78 --static -o archivo.ttf
```

Depois, no Python: abrir `archivo.ttf` com `fontTools.ttLib.TTFont`, trocar o nome da família para
"Archivo Condensada 78" e salvar com `flavor = "woff2"` e com `flavor = "woff"`.
