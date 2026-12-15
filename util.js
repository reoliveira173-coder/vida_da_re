import { MES } from './config.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowStamp = () => { const d = new Date(); return `${isoDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
export const todayStr = () => isoDate(new Date());
export const curMonth = () => todayStr().slice(0, 7);
export const parseD = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return isoDate(d); };
export const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 864e5);
export const fmtDate = (s) => { const d = parseD(s); return d ? `${d.getDate()} ${MES[d.getMonth()]} ${d.getFullYear()}` : ''; };
export const fmtMes = (m) => { const x = /^(\d{4})-(\d{2})/.exec(m || ''); return x ? `${MES[+x[2] - 1]}/${x[1].slice(2)}` : ''; };
export const rel = (s) => {
  const d = diffDays(s, todayStr());
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  return d > 0 ? `em ${d} dias` : `há ${-d} dias`;
};
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const money = (n) => BRL.format(n || 0);
export const moneyPlain = (n) => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const compact = (v) => { const a = Math.abs(v); return (v < 0 ? '-' : '') + (a >= 1000 ? (a / 1000).toFixed(1).replace('.', ',') + 'k' : String(Math.round(a))); };
export const parseMoney = (s) => {
  s = String(s || '').replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s);
};
export const normDate = (s) => {
  s = String(s ?? '').trim();
  let m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{4}-\d{2}-\d{2})T/.exec(s);
  return m ? m[1] : s;
};
export const normMonth = (s) => {
  s = String(s ?? '').trim();
  let m = /^(\d{2})\/(\d{4})$/.exec(s);
  if (m) return `${m[2]}-${m[1]}`;
  m = /^(\d{4})-(\d{2})-\d{2}/.exec(s);
  return m ? `${m[1]}-${m[2]}` : s;
};
export const uid = (p) => { const d = new Date(); return `${p}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}${Math.random().toString(36).slice(2, 5)}`; };
export const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem espaço ou bloqueado */ } };
export const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* ignora */ } };
