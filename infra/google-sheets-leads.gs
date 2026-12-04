/**
 * Google Apps Script que recebe os cadastros do site e grava uma linha por pessoa numa planilha do
 * Google Sheets. Quem chama é a função do Pages (functions/api/contato.js), nunca o navegador: a URL do
 * script e o segredo ficam só nas variáveis do Pages (SHEETS_URL e SHEETS_SEGREDO), fora do Git.
 *
 * Como ligar (uma vez, por quem administra a planilha; passo a passo em docs/OPERACAO.md):
 *  1. Criar uma planilha nova no Google Sheets (sugestão de nome: "Leads - Painel de Transportes").
 *     Ela guarda dados pessoais: deixar PRIVADA, compartilhada só com quem do gabinete precisa.
 *  2. Extensões → Apps Script. Colar este arquivo inteiro no lugar do código que aparece.
 *  3. Configurações do projeto (engrenagem) → Propriedades do script → Adicionar:
 *       SEGREDO = um texto longo e aleatório (ex.: 40 letras e números). O mesmo valor vai em SHEETS_SEGREDO no Pages.
 *       PLANILHA_ID = (opcional) o ID da planilha, se o script não foi criado de dentro dela.
 *  4. Implantar → Nova implantação → tipo "App da Web": Executar como "Eu", Quem tem acesso "Qualquer pessoa".
 *     Copiar a URL (termina em /exec) e colocar em SHEETS_URL no Pages. Quem não tem o SEGREDO não grava nada.
 *  5. Mudou este código? Implantar → Gerenciar implantações → editar → Nova versão (a URL continua a mesma).
 */

var ABA = "Leads";
var COLUNAS = ["Data e hora (Brasília)", "Nome", "Telefone (WhatsApp)", "E-mail", "Origem", "Linha pesquisada", "Versão do consentimento"];
var ORIGENS = { card_acompanhe: "Cartão: Acompanhe os próximos painéis", pos_compartilhamento: "Após compartilhar" };

function resposta(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var corpo = JSON.parse(e.postData.contents);
    var segredo = PropertiesService.getScriptProperties().getProperty("SEGREDO");
    if (!segredo || corpo.segredo !== segredo) return resposta({ ok: false, erro: "segredo" });

    lock.waitLock(10000); // dois cadastros ao mesmo tempo não pisam um no outro
    var id = PropertiesService.getScriptProperties().getProperty("PLANILHA_ID");
    var planilha = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
    var aba = planilha.getSheetByName(ABA) || planilha.insertSheet(ABA);
    if (aba.getLastRow() === 0) {
      aba.appendRow(COLUNAS);
      aba.setFrozenRows(1);
      aba.getRange(1, 1, 1, COLUNAS.length).setFontWeight("bold");
      // Tudo como texto: telefone não perde o zero nem vira número, e nada vira fórmula.
      aba.getRange(1, 1, aba.getMaxRows(), COLUNAS.length).setNumberFormat("@");
    }

    var quando = Utilities.formatDate(new Date(corpo.criado_em), "America/Sao_Paulo", "dd/MM/yyyy HH:mm:ss");
    // O mesmo telefone não entra duas vezes (coluna C).
    var telefones = aba.getLastRow() > 1 ? aba.getRange(2, 3, aba.getLastRow() - 1, 1).getValues().flat() : [];
    if (telefones.indexOf(String(corpo.telefone)) !== -1) return resposta({ ok: true, repetido: true });

    aba.appendRow([
      quando,
      String(corpo.nome || ""),
      String(corpo.telefone || ""),
      String(corpo.email || ""),
      ORIGENS[corpo.origem] || String(corpo.origem || ""),
      String(corpo.linha || ""),
      String(corpo.consentimento_versao || ""),
    ]);
    return resposta({ ok: true });
  } catch (erro) {
    return resposta({ ok: false, erro: "falha" });
  } finally {
    lock.releaseLock();
  }
}
