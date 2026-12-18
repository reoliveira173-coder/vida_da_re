import { FORMS, PROMPTS } from './config.js';
import { $, esc, todayStr, curMonth, parseMoney } from './util.js';
import { createItem, updateItem } from './store.js';

let toastTimer;
export function toast(msg, { action, onAction, ms = 4200 } = {}) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" id="toast-act">${esc(action)}</button>` : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  if (action) $('#toast-act').onclick = () => { el.classList.remove('show'); onAction && onAction(); };
}

let onClose = null;
export function openSheet(html, { onMount, close } = {}) {
  const sh = $('#sheet');
  // corpo novo a cada abertura: evita acumular ouvintes de eventos de janelas anteriores
  const old = $('#sheet-body'); const fresh = old.cloneNode(false); old.replaceWith(fresh);
  fresh.innerHTML = html;
  sh.classList.add('open');
  document.body.classList.add('lock');
  onClose = close || null;
  if (onMount) onMount($('#sheet-body'));
}
export function closeSheet() {
  $('#sheet').classList.remove('open');
  document.body.classList.remove('lock');
  const f = onClose; onClose = null;
  if (f) f();
}
export const sheetOpen = () => $('#sheet').classList.contains('open');

function fieldHtml(f, val) {
  const id = `f_${f.n}`;
  let input;
  if (f.t === 'textarea') input = `<textarea id="${id}" name="${f.n}" rows="${f.big ? 7 : 3}" placeholder="${esc(f.hint || '')}">${esc(val)}</textarea>`;
  else if (f.t === 'select') input = `<select id="${id}" name="${f.n}">${Object.entries(f.o).map(([k, v]) => `<option value="${esc(k)}"${String(val) === String(k) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  else input = `<input id="${id}" name="${f.n}" type="${f.t === 'month' ? 'month' : f.t === 'date' ? 'date' : 'text'}" value="${esc(val)}" ${f.n === 'valor' ? 'inputmode="decimal"' : ''} autocomplete="off">`;
  return `<label class="fld${f.h ? ' half' : ''}" for="${id}"><span>${esc(f.l)}</span>${input}</label>`;
}

// Formulário genérico (criar ou editar) para qualquer aba.
export function openForm(kind, item, defaults = {}, afterSave) {
  const spec = FORMS[kind];
  const isNew = !item;
  const base = { ...defaults, ...(item || {}) };
  const title = isNew ? spec.title.replace('Editar ', 'Nova ').replace('Livro', 'Novo livro') : spec.title;
  const fields = isNew ? spec.fields.filter((f) => f.n !== 'status' || kind === 'livros') : spec.fields;
  openSheet(`<form id="frm" novalidate>
      <div class="sheet-h"><h2>${esc(title)}</h2><button type="button" class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="flds">${fields.map((f) => fieldHtml(f, base[f.n] ?? '')).join('')}</div>
      <p class="err" id="frm-err" hidden></p>
      <div class="sheet-f">${isNew ? '' : '<button type="button" class="btn ghost danger" id="frm-arch">Arquivar</button>'}<span class="grow"></span><button type="button" class="btn ghost" data-close>Cancelar</button><button type="submit" class="btn pri">Salvar</button></div>
    </form>`, {
    onMount: (root) => {
      const tipo = root.querySelector('[name=tipo]');
      const ta = root.querySelector('[name=texto]');
      if (kind === 'auto' && tipo && ta) {
        const upd = () => { ta.placeholder = PROMPTS[tipo.value] || ''; };
        tipo.addEventListener('change', upd); upd();
      }
      const first = root.querySelector('input[type=text],textarea');
      if (first && isNew) setTimeout(() => first.focus(), 60);
      root.querySelector('#frm').addEventListener('submit', (e) => {
        e.preventDefault();
        const vals = {};
        for (const f of fields) {
          let v = root.querySelector(`[name=${f.n}]`).value.trim();
          if (f.n === 'valor') { const n = parseMoney(v); if (Number.isNaN(n)) { if (f.req) { showErr(root, 'Informe um valor, por exemplo 150 ou 1.250,50.'); return; } v = ''; } else v = n; }
          if (f.req && v === '') { showErr(root, `Preencha: ${f.l}.`); return; }
          vals[f.n] = v;
        }
        if (kind === 'fin' && ['extra', 'pontual'].includes(vals.tipo) && !vals.mes_fim) vals.mes_fim = vals.mes_inicio;
        if (kind === 'fin' && vals.mes_fim && vals.mes_fim < vals.mes_inicio) { showErr(root, 'O mês final não pode ser antes do inicial.'); return; }
        if (kind === 'tarefas' && vals.status === 'feita' && (!item || item.status !== 'feita')) vals.concluida_em = todayStr();
        const saved = isNew ? createItem(kind, vals) : updateItem(kind, item.id, vals);
        closeSheet();
        toast(isNew ? 'Salvo.' : 'Alterações salvas.');
        afterSave && afterSave(saved);
      });
      const arch = root.querySelector('#frm-arch');
      if (arch) arch.onclick = () => {
        const st = kind === 'tarefas' ? 'arquivada' : 'arquivado';
        updateItem(kind, item.id, { status: st }, 'arquivou');
        closeSheet();
        toast('Arquivado. Continua no histórico.', { action: 'Desfazer', onAction: () => updateItem(kind, item.id, { status: { tarefas: 'aberta', livros: 'quero ler', metas: 'ativa' }[kind] || 'ativo' }, 'restaurou') });
        afterSave && afterSave();
      };
    },
  });
}
function showErr(root, msg) { const e = root.querySelector('#frm-err'); e.textContent = msg; e.hidden = false; }

export const defaultsFor = (kind) => ({
  tarefas: { prioridade: 'media' },
  datas: { data: todayStr(), tipo: 'importante' },
  auto: { data: todayStr(), tipo: 'reflexao' },
  livros: { status: 'quero ler' },
  fin: { tipo: 'fixo', mes_inicio: curMonth() },
  metas: { tipo: 'meta' },
}[kind] || {});
