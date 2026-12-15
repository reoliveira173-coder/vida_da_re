// Comunicação com o Apps Script da planilha. Sem chaves no código: URL e chave ficam só neste aparelho.
import { lsGet, lsSet, lsDel } from './util.js';

const KEY = 'vdr_cfg';

export const cfg = {
  get() { try { return JSON.parse(lsGet(KEY)) || null; } catch { return null; } },
  set(v) { lsSet(KEY, JSON.stringify(v)); },
  clear() { lsDel(KEY); },
};

export class ApiError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}

export const RETRYABLE = new Set(['offline', 'network', 'timeout']);

export async function request(action, payload = {}, { timeout = 35000 } = {}) {
  const c = cfg.get();
  if (!c || !c.url) throw new ApiError('not_configured', 'App ainda não conectado.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    // Corpo em texto puro evita a checagem prévia do navegador (CORS simples), que o Apps Script não responde.
    res = await fetch(c.url, { method: 'POST', body: JSON.stringify({ secret: c.secret, action, ...payload }), signal: ctl.signal, redirect: 'follow' });
  } catch (e) {
    if (e.name === 'AbortError') throw new ApiError('timeout', 'O Google demorou demais para responder.');
    if (navigator.onLine === false) throw new ApiError('offline', 'Sem internet.');
    throw new ApiError('network', 'Não consegui falar com o script. Confira se a implantação permite acesso a “Qualquer pessoa”.');
  } finally {
    clearTimeout(timer);
  }
  let json;
  try { json = await res.json(); } catch {
    throw new ApiError('bad_response', 'O Google respondeu algo inesperado. Reimplante o script como App da Web com acesso para “Qualquer pessoa”.');
  }
  if (json.error) {
    const code = json.error === 'unauthorized' ? 'unauthorized' : json.error === 'stale' ? 'stale' : 'server';
    throw new ApiError(code, json.error);
  }
  return json;
}

export function apiMessage(e) {
  const m = {
    not_configured: 'O app ainda não está conectado à sua planilha. Abra Ajustes.',
    offline: 'Sem internet. As alterações ficam guardadas e sobem quando a conexão voltar.',
    network: e && e.message,
    timeout: 'O Google demorou demais. Tente de novo em instantes.',
    bad_response: e && e.message,
    unauthorized: 'A chave do script não confere. Reconecte o app em Ajustes.',
    stale: 'A planilha mudou fora do app.',
    server: `O script recusou a operação: ${(e && e.message) || ''}`,
  };
  return m[e && e.code] || 'Falha ao falar com a planilha.';
}
