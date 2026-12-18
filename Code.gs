/**
 * Vida da Re: ponte entre o app e esta planilha.
 * Cole este código em Extensões > Apps Script da própria planilha e implante como "App da Web".
 * O app só consegue ler e gravar se enviar a chave abaixo.
 */
var SECRET = '__SECRET__';

function doGet() {
  return ContentService.createTextOutput('Vida da Re: no ar');
}

function doPost(e) {
  var out;
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var req = JSON.parse(e.postData.contents);
    if (!SECRET || SECRET === '__SECRET__' || req.secret !== SECRET) throw new Error('unauthorized');
    lock.waitLock(25000);
    locked = true;
    out = run_(SpreadsheetApp.getActive(), req);
  } catch (err) {
    out = { error: String((err && err.message) || err) };
  } finally {
    if (locked) lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function run_(ss, r) {
  if (r.action === 'batch') {
    var results = [];
    for (var i = 0; i < r.ops.length; i++) {
      try { results.push(run_(ss, r.ops[i])); }
      catch (err) { results.push({ error: String((err && err.message) || err) }); }
    }
    return { results: results };
  }
  if (r.action === 'ping') {
    return { ok: true, name: ss.getName(), url: ss.getUrl() };
  }
  if (r.action === 'setup') {
    r.sheets.forEach(function (s) {
      var sh = ss.getSheetByName(s.name) || ss.insertSheet(s.name);
      if (!sh.getRange(1, 1).getValue()) {
        sh.getRange(1, 1, 1, s.cols.length).setValues([s.cols]).setFontWeight('bold');
        sh.setFrozenRows(1);
      } else {
        // acrescenta títulos de colunas novas no fim, sem mexer nas existentes
        var have = sh.getLastColumn();
        if (have < s.cols.length) sh.getRange(1, have + 1, 1, s.cols.length - have).setValues([s.cols.slice(have)]).setFontWeight('bold');
      }
    });
    ensureGuia_(ss);
    return { ok: true };
  }
  if (r.action === 'load') {
    var data = {};
    r.sheets.forEach(function (name) {
      var sh = ss.getSheetByName(name);
      if (!sh || sh.getLastRow() < 1) { data[name] = null; return; }
      data[name] = sh.getDataRange().getValues().map(function (row) { return row.map(cell_); });
    });
    return { data: data };
  }
  var sheet = ss.getSheetByName(r.sheet);
  if (!sheet) throw new Error('Aba não encontrada: ' + r.sheet);
  // Gravar por id (idempotente): se o id já existe atualiza a linha, senão acrescenta ao final.
  if (r.action === 'save') {
    var row = findRow_(sheet, r.id);
    if (!row) row = Math.max(sheet.getLastRow(), 1) + 1;
    write_(sheet, row, r.values);
    return { row: row };
  }
  if (r.action === 'log') {
    var lr = Math.max(sheet.getLastRow(), 1) + 1;
    write_(sheet, lr, r.values);
    return { row: lr };
  }
  throw new Error('Ação desconhecida: ' + r.action);
}

function findRow_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (var j = 0; j < ids.length; j++) if (String(ids[j][0]) === String(id)) return j + 2;
  return 0;
}

function write_(sheet, row, values) {
  var rng = sheet.getRange(row, 1, 1, values.length);
  rng.setNumberFormats([values.map(function (v) { return typeof v === 'string' ? '@' : 'General'; })]);
  rng.setValues([values]);
}

function cell_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
  }
  return v;
}

function ensureGuia_(ss) {
  if (ss.getSheetByName('Guia')) return;
  var sh = ss.insertSheet('Guia', 0);
  var rows = [
    ['GUIA PARA IAs E PESSOAS', ''],
    ['O que é', 'Base de dados do app Vida da Re (tarefas, datas, autodesenvolvimento, livros e finanças). O app grava aqui; IAs podem ler e, se a Renata pedir, escrever.'],
    ['Regra 1', 'Nunca apague linhas. Para tirar algo de vista, mude a coluna status para arquivado (em Tarefas: arquivada).'],
    ['Regra 2', 'Não altere a linha 1 (cabeçalhos) nem a ordem das colunas de nenhuma aba, senão o app para de ler.'],
    ['Regra 3', 'Ao criar ou alterar algo, acrescente uma linha na aba Historico (quando, aba, id, acao, resumo).'],
    ['Datas', 'Formato AAAA-MM-DD. Meses no formato AAAA-MM. Ids únicos, por exemplo t-20261215103000abc.'],
    ['Tarefas', 'id, titulo, status (aberta|feita|arquivada), prazo, prioridade (alta|media|baixa), area, notas, criada_em, atualizada_em, concluida_em'],
    ['Datas (aba)', 'id, data, titulo, tipo (importante|momento|aniversario|conquista), nota, status (ativo|arquivado), criada_em, atualizada_em'],
    ['Autodesenvolvimento', 'id, data, tipo (aprendizado|meta|habito|reflexao|conviccao|padrao), titulo, texto, tags, status, criada_em, atualizada_em, fixado (sim = destaque "Não posso esquecer")'],
    ['Livros', 'id, titulo, autor, status (quero ler|lendo|lido|abandonado), nota (1 a 5), inicio, fim, reflexao, aprendizados, criada_em, atualizada_em'],
    ['Financeiro', 'Categorias: id, tipo (renda|extra|fixo|variavel|pontual|saldo_inicial), descricao, valor (planejado padrão), mes_inicio, mes_fim (vazio = continua), status, criada_em, atualizada_em, observacao, pagamento (cartao = gasto pago no cartão de crédito; vazio = dinheiro, débito ou pix)'],
    ['Lancamentos', 'Valores por categoria e mês: id, fin_id, mes, planejado (substitui o padrão), real, pago (sim), observacao, atualizada_em'],
    ['Cálculo financeiro', 'Valor do mês = real; se vazio, planejado do mês; se vazio, valor padrão. Sobra do mês = (renda + extra) - fixo - variavel - pontual. Acumulado = saldo_inicial + soma das sobras desde o primeiro mês. Fatura do cartão do mês = soma dos gastos com pagamento = cartao. Saldo antes do cartão = entradas - gastos fora do cartão.']
  ];
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold');
  sh.getRange(2, 1, rows.length - 1, 1).setFontWeight('bold');
  sh.setColumnWidth(1, 170);
  sh.setColumnWidth(2, 720);
  sh.getRange(1, 1, rows.length, 2).setWrap(true).setVerticalAlignment('top');
}
