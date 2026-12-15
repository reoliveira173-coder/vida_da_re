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
      }
    });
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
