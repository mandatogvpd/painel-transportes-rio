// CSV para o Excel em português: separador ";", BOM no começo (acentos certos) e quebra CRLF.
export function baixarCsv(nomeArquivo, colunas, linhas) {
  const campo = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const texto = '﻿' + [colunas.map(campo).join(';'), ...linhas.map(l => l.map(campo).join(';'))].join('\r\n') + '\r\n';
  const blob = new Blob([texto], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = nomeArquivo.endsWith('.csv') ? nomeArquivo : `${nomeArquivo}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** "Embarques por mês (todos os modos)" → "embarques-por-mes-todos-os-modos". */
export function nomeDeArquivo(titulo) {
  return String(titulo)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}
