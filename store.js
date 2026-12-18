// Estado do app, cache local e fila de gravação (funciona offline e sobe quando a conexão volta).
import { SCHEMA, HIST } from './config.js';
import { request, cfg, ApiError, RETRYABLE, apiMessage } from './api.js';
import { lsGet, lsSet, nowStamp, uid, normDate, normMonth } from './util.js';

const CACHE = 'vdr_cache_v2';
const OUTBOX = 'vdr_outbox_v2';
const SHEETS = [...Object.values(SCHEMA).map((s) => s.sheet), HIST.sheet];

const emptyData = () => ({ tarefas: [], datas: [], auto: [], livros: [], fin: [], lanc: [], paginas: [], metas: [] });
export const S = {
  data: emptyData(),
  hist: [],
  loaded: false,
  syncing: false,
  pending: 0,
  error: '',
  lastSync: '',
  sheetUrl: '',
};
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn());

let outbox = [];
try { outbox = JSON.parse(lsGet(OUTBOX)) || []; } catch { outbox = []; }
S.pending = outbox.length;
const saveOutbox = () => { lsSet(OUTBOX, JSON.stringify(outbox)); S.pending = outbox.length; };

const clean = (kind, key, v) => {
  const sc = SCHEMA[kind];
  if (v === undefined || v === null) return '';
  if (sc.dates && sc.dates.includes(key)) return normDate(v);
  if (sc.months && sc.months.includes(key)) return normMonth(v);
  if (sc.nums && sc.nums.includes(key)) { if (v === '') return ''; const n = Number(v); return Number.isNaN(n) ? '' : n; }
  return typeof v === 'string' ? v : String(v);
};

function parseSheet(kind, rows) {
  const sc = SCHEMA[kind];
  if (!rows || rows.length < 1) return [];
  const head = rows[0].map(String);
  const idx = sc.cols.map((c) => head.indexOf(c));
  const ok = idx.every((i, n) => i === n || (i === -1 && n >= head.length)); // colunas novas no fim podem ainda não ter título
  if (!ok) throw new ApiError('schema', `A aba ${sc.sheet} está com colunas diferentes do esperado. Não mexa na linha 1 das abas.`);
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row[0] === '' || row[0] == null) continue;
    const o = {};
    sc.cols.forEach((c, i) => { o[c] = clean(kind, c, row[i]); });
    out.push(o);
  }
  return out;
}

function ingest(data) {
  const next = {};
  for (const kind of Object.keys(SCHEMA)) next[kind] = parseSheet(kind, data[SCHEMA[kind].sheet]);
  const h = (data[HIST.sheet] || []).slice(1).filter((r) => r && r[0] !== '').map((r) => ({ quando: String(r[0]), aba: String(r[1]), id: String(r[2]), acao: String(r[3]), resumo: String(r[4]) }));
  S.data = next;
  S.hist = h.slice(-300).reverse();
}

export function loadCache() {
  try {
    const c = JSON.parse(lsGet(CACHE));
    if (c && c.data) { S.data = { ...emptyData(), ...c.data }; S.hist = c.hist || []; S.lastSync = c.lastSync || ''; S.sheetUrl = c.sheetUrl || ''; S.loaded = true; }
  } catch { /* cache inválido: ignora */ }
  reapplyOutbox();
}
function saveCache() { lsSet(CACHE, JSON.stringify({ data: S.data, hist: S.hist.slice(0, 120), lastSync: S.lastSync, sheetUrl: S.sheetUrl })); }

// Reaplica sobre o estado as alterações que ainda não subiram (para o app mostrar o que ela acabou de fazer).
function reapplyOutbox() {
  for (const op of outbox) {
    if (op.action !== 'save') continue;
    const kind = op.kind;
    const arr = S.data[kind];
    const item = rowToObj(kind, op.values);
    const i = arr.findIndex((x) => x.id === item.id);
    if (i >= 0) arr[i] = item; else arr.push(item);
  }
}
const rowToObj = (kind, values) => { const o = {}; SCHEMA[kind].cols.forEach((c, i) => { o[c] = values[i]; }); return o; };
const objToRow = (kind, o) => SCHEMA[kind].cols.map((c) => clean(kind, c, o[c]));

export async function sync({ quiet = false } = {}) {
  if (!cfg.get()) return;
  if (S.syncing) return;
  S.syncing = true; if (!quiet) emit();
  try {
    await ensureTabs();
    await flush();
    if (outbox.length) { S.error = ''; return; } // ainda há pendências: não sobrescreve com dados antigos
    const r = await request('load', { sheets: SHEETS });
    ingest(r.data);
    S.loaded = true; S.error = ''; S.lastSync = nowStamp();
    saveCache();
  } catch (e) {
    S.error = e.code === 'schema' ? e.message : apiMessage(e);
    if (e.code === 'offline' || e.code === 'network' || e.code === 'timeout') S.error = '';
  } finally {
    S.syncing = false; emit();
  }
}

const SCHEMA_V = '3';
async function ensureTabs() {
  if (lsGet('vdr_schema_v') === SCHEMA_V) return;
  await request('setup', { sheets: [...Object.values(SCHEMA), HIST].map((x) => ({ name: x.sheet, cols: x.cols })) });
  lsSet('vdr_schema_v', SCHEMA_V);
}

let flushing = null;
let inflight = 0;
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    while (outbox.length) {
      const chunk = outbox.slice(0, 20);
      let res;
      inflight = chunk.length;
      try { res = await request('batch', { ops: chunk.map(({ action, sheet, id, values }) => ({ action, sheet, id, values })) }); } catch (e) {
        inflight = 0;
        if (RETRYABLE.has(e.code)) return;
        S.error = apiMessage(e); emit(); return;
      }
      inflight = 0;
      const bad = [];
      res.results.forEach((r, i) => { if (r && r.error) bad.push(`${chunk[i].sheet}: ${r.error}`); });
      outbox.splice(0, chunk.length);
      saveOutbox(); emit();
      if (bad.length) { S.error = `Não consegui gravar alguns itens (${bad[0]}).`; emit(); }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

function queue(op) {
  // junta gravações repetidas da mesma linha que ainda não saíram (autosave do editor)
  const i = op.action === 'save' ? outbox.findIndex((o, n) => n >= inflight && o.action === 'save' && o.sheet === op.sheet && o.id === op.id) : -1;
  if (i >= 0) outbox[i] = op; else outbox.push(op); saveOutbox(); saveCache(); emit(); flush().then(() => { saveCache(); emit(); }); }

function log(sheetName, id, acao, resumo) {
  const quando = nowStamp();
  S.hist.unshift({ quando, aba: sheetName, id, acao, resumo });
  outbox.push({ action: 'log', sheet: HIST.sheet, id: '', values: [quando, sheetName, id, acao, resumo] });
}

const labelOf = (kind, o) => {
  const l = SCHEMA[kind].label;
  if (kind === 'lanc') { const f = S.data.fin.find((x) => x.id === o.fin_id); return `${f ? f.descricao : o.fin_id} ${o.mes}`; }
  return String(o[l] || '').slice(0, 80);
};

export function createItem(kind, fields) {
  const sc = SCHEMA[kind];
  const now = nowStamp();
  const o = {};
  sc.cols.forEach((c) => { o[c] = ''; });
  Object.assign(o, fields);
  o.id = uid(sc.prefix);
  if (sc.cols.includes('criada_em')) o.criada_em = now;
  if (sc.cols.includes('atualizada_em')) o.atualizada_em = now;
  if ('status' in o && !o.status) o.status = { tarefas: 'aberta', datas: 'ativo', auto: 'ativo', livros: 'quero ler', fin: 'ativo', paginas: 'ativo', metas: 'ativa' }[kind] || '';
  const row = objToRow(kind, o);
  const item = rowToObj(kind, row);
  S.data[kind].push(item);
  log(sc.sheet, item.id, 'criou', labelOf(kind, item));
  queue({ action: 'save', kind, sheet: sc.sheet, id: item.id, values: row });
  return item;
}

export function updateItem(kind, id, patch, acao = 'editou', { silent = false } = {}) {
  const sc = SCHEMA[kind];
  const cur = S.data[kind].find((x) => x.id === id);
  if (!cur) return null;
  const o = { ...cur, ...patch };
  if (sc.cols.includes('atualizada_em')) o.atualizada_em = nowStamp();
  const row = objToRow(kind, o);
  const item = rowToObj(kind, row);
  S.data[kind][S.data[kind].indexOf(cur)] = item;
  const resumo = Object.keys(patch).filter((k) => k !== 'conteudo').filter((k) => k !== 'atualizada_em' && String(cur[k]) !== String(item[k])).map((k) => `${k}: ${String(item[k]).slice(0, 40)}`).join('; ');
  if (!silent) log(sc.sheet, id, acao, `${labelOf(kind, item)}${resumo ? ' · ' + resumo : ''}`);
  queue({ action: 'save', kind, sheet: sc.sheet, id, values: row });
  return item;
}

// Atalho para o lançamento (categoria x mês): cria se não existe.
export function saveLanc(finId, mes, patch) {
  const cur = S.data.lanc.find((l) => l.fin_id === finId && l.mes === mes);
  if (cur) return updateItem('lanc', cur.id, patch);
  return createItem('lanc', { fin_id: finId, mes, planejado: '', real: '', pago: '', observacao: '', ...patch });
}

export const connected = () => !!cfg.get();

export async function setSheetUrl(url) { S.sheetUrl = url; saveCache(); }

// atualiza sozinho a cada minuto enquanto o app está aberto (pega o que foi feito em outro aparelho)
setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine !== false) sync({ quiet: true }); }, 60000);
window.addEventListener('online', () => sync({ quiet: true }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync({ quiet: true }); });
