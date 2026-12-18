// Editor de páginas livres (blocos). O conteúdo é guardado como texto estilo Markdown, legível por pessoas e IAs.
import { esc } from './util.js';
import { openSheet, closeSheet } from './ui.js';

export const BLOCK_TYPES = [
  ['p', 'Texto', '¶'], ['h1', 'Título grande', 'H1'], ['h2', 'Título médio', 'H2'], ['h3', 'Título pequeno', 'H3'],
  ['ul', 'Lista com marcadores', '•'], ['ol', 'Lista numerada', '1.'], ['todo', 'Lista de tarefas', '☐'], ['quote', 'Citação', '❝'],
  ['divider', 'Divisor', '—'], ['table', 'Tabela', '▦'], ['link', 'Link', '↗'], ['image', 'Imagem (por endereço)', '▣'],
];
const TEXT = new Set(['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'todo', 'quote']);
const LISTS = new Set(['ul', 'ol', 'todo']);
export const EMOJIS = ['📄', '📝', '📚', '🎯', '💡', '🌱', '🏡', '✈️', '💼', '💰', '❤️', '🧠', '🏃', '🍳', '🎨', '🎵', '📅', '✅', '⭐', '🔥', '🌿', '☕', '🧘', '🔒'];

const safeUrl = (u) => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
const domain = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const splitRow = (l) => l.slice(1).replace(/\|\s*$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

export function parse(md) {
  const lines = String(md || '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if (l.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) { rows.push(splitRow(lines[i])); i++; }
      i--;
      const w = Math.max(...rows.map((r) => r.length), 1);
      out.push({ t: 'table', rows: rows.map((r) => Array.from({ length: w }, (_, k) => r[k] || '')) });
    } else if ((m = /^(#{1,3}) (.*)$/.exec(l))) out.push({ t: 'h' + m[1].length, x: m[2] });
    else if ((m = /^- \[( |x)\] ?(.*)$/.exec(l))) out.push({ t: 'todo', x: m[2], c: m[1] === 'x' });
    else if ((m = /^- (.*)$/.exec(l))) out.push({ t: 'ul', x: m[1] });
    else if ((m = /^\d+\. (.*)$/.exec(l))) out.push({ t: 'ol', x: m[1] });
    else if ((m = /^> ?(.*)$/.exec(l))) out.push({ t: 'quote', x: m[1] });
    else if (/^---+$/.test(l)) out.push({ t: 'divider' });
    else if ((m = /^!\[(.*?)\]\((.*?)\)$/.exec(l))) out.push({ t: 'image', alt: m[1], url: m[2] });
    else if ((m = /^\[(.*?)\]\((.*?)\)$/.exec(l))) out.push({ t: 'link', x: m[1], url: m[2] });
    else out.push({ t: 'p', x: l.replace(/^\\(?=[|#\-> \d![])/, '') });
  }
  return out.length ? out : [{ t: 'p', x: '' }];
}

const oneLine = (s) => String(s || '').replace(/\s*\n\s*/g, ' ');
export function serialize(B) {
  return B.map((b) => {
    const x = oneLine(b.x);
    switch (b.t) {
      case 'h1': return `# ${x}`;
      case 'h2': return `## ${x}`;
      case 'h3': return `### ${x}`;
      case 'ul': return `- ${x}`;
      case 'ol': return `1. ${x}`;
      case 'todo': return `- [${b.c ? 'x' : ' '}] ${x}`;
      case 'quote': return `> ${x}`;
      case 'divider': return '---';
      case 'table': return b.rows.map((r) => `| ${r.map((c) => oneLine(c).replace(/\|/g, '\\|')).join(' | ')} |`).join('\n');
      case 'image': return `![${oneLine(b.alt)}](${oneLine(b.url)})`;
      case 'link': return `[${x}](${oneLine(b.url)})`;
      default: return /^(\||#{1,3} |- |> |\d+\. |---|!\[|\[.*\]\()/.test(x) ? `\\${x}` : x;
    }
  }).join('\n');
}

const PH = { p: '', h1: 'Título grande', h2: 'Título médio', h3: 'Título pequeno', ul: 'Item', ol: 'Item', todo: 'Tarefa', quote: 'Citação' };

export function mountEditor(root, page, ctx) {
  let B = parse(page.conteudo);
  let title = page.titulo || '';
  let icon = page.icone || '';
  let dirty = false;
  let timer = null;
  let last = { t: title, i: icon, c: serialize(B) };

  root.innerHTML = `<div class="doc">
    <div class="crumbs">${ctx.crumbs || ''}</div>
    <div class="doc-head"><button class="icon-btn" data-ed="icon" aria-label="Ícone da página">${icon ? esc(icon) : '<span class="ghost">☺</span>'}</button><span class="saved" id="ed-st"></span><button class="more" data-ed="more" aria-label="Mais opções">⋯</button></div>
    <textarea class="doc-title" id="ed-title" rows="1" placeholder="Sem título" aria-label="Título">${esc(title)}</textarea>
    <div class="blocks" id="ed-blocks"></div>
    <button class="add-blk" data-ed="add">+ Adicionar bloco</button>
    <div class="subs">${ctx.subs || ''}</div></div>`;
  const blocksEl = root.querySelector('#ed-blocks');
  const titleEl = root.querySelector('#ed-title');
  const stEl = root.querySelector('#ed-st');

  const grow = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  const growAll = () => root.querySelectorAll('textarea').forEach(grow);

  function blockHtml(b, i, olN) {
    const handle = `<button class="hd" data-ed="menu" data-i="${i}" tabindex="-1" aria-label="Opções do bloco">⋮</button>`;
    const ta = (cls) => `<textarea class="bt ${cls || ''}" rows="1" data-i="${i}" placeholder="${esc(b.t === 'p' && B.length === 1 && !b.x ? 'Escreva algo ou digite / para escolher um bloco' : PH[b.t] || '')}" spellcheck="true">${esc(b.x)}</textarea>`;
    let inner;
    switch (b.t) {
      case 'divider': inner = '<hr>'; break;
      case 'ul': inner = `<span class="mk">•</span>${ta()}`; break;
      case 'ol': inner = `<span class="mk num">${olN}.</span>${ta()}`; break;
      case 'todo': inner = `<button class="chk${b.c ? ' on' : ''}" data-ed="tick" data-i="${i}" aria-label="Marcar"></button>${ta(b.c ? 'done' : '')}`; break;
      case 'table': inner = `<div class="tbl-box"><div class="tbl-w"><table class="tbl">${b.rows.map((r, ri) => `<tr>${r.map((c, ci) => `<td><input class="tc${ri === 0 ? ' th' : ''}" data-i="${i}" data-r="${ri}" data-c="${ci}" value="${esc(c)}"></td>`).join('')}</tr>`).join('')}</table></div>
        <div class="tbl-act"><button data-ed="t-row" data-i="${i}">+ linha</button><button data-ed="t-col" data-i="${i}">+ coluna</button><button data-ed="t-drow" data-i="${i}">− linha</button><button data-ed="t-dcol" data-i="${i}">− coluna</button></div></div>`; break;
      case 'image': {
        const u = safeUrl(b.url);
        inner = u ? `<figure class="img-f"><img src="${esc(u)}" alt="${esc(b.alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='<div class=&quot;img-err&quot;>Não consegui abrir esta imagem. Confira o endereço.</div>'"><input class="img-alt" data-i="${i}" value="${esc(b.alt)}" placeholder="Legenda (opcional)"></figure>`
          : `<div class="img-set"><input class="img-url" data-i="${i}" placeholder="Cole o endereço da imagem (https://…)" inputmode="url"><button class="btn sm" data-ed="img-ok" data-i="${i}">Inserir</button></div>`;
        break;
      }
      case 'link': {
        const u = safeUrl(b.url);
        inner = `<div class="lk"><div class="lk-fields"><input class="lk-t" data-i="${i}" value="${esc(b.x)}" placeholder="Título do link"><input class="lk-u" data-i="${i}" value="${esc(b.url)}" placeholder="https://…" inputmode="url"></div>${u ? `<a class="lk-open" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Abrir ${esc(domain(u))}">↗</a>` : ''}</div>`;
        break;
      }
      default: inner = ta();
    }
    return `<div class="blk t-${b.t}" data-blk="${i}">${inner}${handle}</div>`;
  }

  function render() {
    let n = 0;
    blocksEl.innerHTML = B.map((b, i) => { n = b.t === 'ol' ? n + 1 : 0; return blockHtml(b, i, n); }).join('');
    growAll();
  }

  function focusBlock(i, pos) {
    const el = blocksEl.querySelector(`.bt[data-i="${i}"]`) || blocksEl.querySelector(`[data-blk="${i}"] input`);
    if (!el) return;
    el.focus();
    if (el.setSelectionRange && pos != null) { const p = pos < 0 ? el.value.length : pos; el.setSelectionRange(p, p); }
  }
  const nextText = (i, d) => { for (let k = i + d; k >= 0 && k < B.length; k += d) if (TEXT.has(B[k].t)) return k; return -1; };

  function status(txt) { stEl.textContent = txt; }
  function changed() { dirty = true; status('Salvando…'); clearTimeout(timer); timer = setTimeout(() => save(false), 700); }
  function save(final) {
    clearTimeout(timer);
    const cur = { t: title.trim(), i: icon, c: serialize(B) };
    const diff = cur.t !== last.t || cur.i !== last.i || cur.c !== last.c;
    if (diff) { ctx.save({ titulo: cur.t, icone: cur.i, conteudo: cur.c }, { final }); last = cur; ctx.touched = true; }
    else if (final && ctx.touched) ctx.save(null, { final: true });
    dirty = false; status(diff || ctx.touched ? 'Salvo' : '');
  }

  function convert(i, t, x) {
    const keep = B[i];
    if (t === 'divider') { B[i] = { t }; if (!B[i + 1] || B[i + 1].t !== 'p') B.splice(i + 1, 0, { t: 'p', x: '' }); render(); focusBlock(i + 1, 0); changed(); return; }
    if (t === 'table') B[i] = { t, rows: [['Coluna 1', 'Coluna 2'], ['', ''], ['', '']] };
    else if (t === 'image') B[i] = { t, url: '', alt: '' };
    else if (t === 'link') B[i] = { t, x: keep.x || '', url: '' };
    else B[i] = { t, x: x != null ? x : (keep.x || ''), c: false };
    render();
    if (t === 'table') focusBlock(i, 0);
    else if (t === 'image') root.querySelector(`.img-url[data-i="${i}"]`)?.focus();
    else if (t === 'link') root.querySelector(`.lk-t[data-i="${i}"]`)?.focus();
    else focusBlock(i, -1);
    changed();
  }

  function typeMenu(i, mode) {
    openSheet(`<div class="sheet-h"><h2>${mode === 'append' ? 'Adicionar bloco' : 'Transformar em'}</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="menu">${BLOCK_TYPES.map(([k, n, ic]) => `<button class="menu-i" data-bt="${k}"><i>${ic}</i>${n}</button>`).join('')}</div>`, {
      onMount: (r) => r.addEventListener('click', (e) => {
        const b = e.target.closest('[data-bt]');
        if (!b) return;
        closeSheet();
        if (mode === 'append') {
          const lastB = B[B.length - 1];
          if (lastB && lastB.t === 'p' && !lastB.x) convert(B.length - 1, b.dataset.bt, '');
          else { B.push({ t: 'p', x: '' }); convert(B.length - 1, b.dataset.bt, ''); }
        } else convert(i, b.dataset.bt);
      }),
    });
  }

  function blockMenu(i) {
    const b = B[i];
    openSheet(`<div class="sheet-h"><h2>Bloco</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="menu"><button class="menu-i" data-bm="turn"><i>⇄</i>Transformar em…</button>
      <button class="menu-i" data-bm="up"${i === 0 ? ' disabled' : ''}><i>↑</i>Mover para cima</button>
      <button class="menu-i" data-bm="down"${i === B.length - 1 ? ' disabled' : ''}><i>↓</i>Mover para baixo</button>
      <button class="menu-i" data-bm="dup"><i>⧉</i>Duplicar</button>
      <button class="menu-i danger" data-bm="del"><i>✕</i>Excluir bloco</button></div>`, {
      onMount: (r) => r.addEventListener('click', (e) => {
        const a = e.target.closest('[data-bm]');
        if (!a || a.disabled) return;
        const k = a.dataset.bm;
        closeSheet();
        if (k === 'turn') setTimeout(() => typeMenu(i, 'turn'), 120);
        else if (k === 'up') { [B[i - 1], B[i]] = [B[i], B[i - 1]]; render(); changed(); }
        else if (k === 'down') { [B[i + 1], B[i]] = [B[i], B[i + 1]]; render(); changed(); }
        else if (k === 'dup') { B.splice(i + 1, 0, JSON.parse(JSON.stringify(b))); render(); changed(); }
        else if (k === 'del') { B.splice(i, 1); if (!B.length) B.push({ t: 'p', x: '' }); render(); changed(); }
      }),
    });
  }

  function iconMenu() {
    openSheet(`<div class="sheet-h"><h2>Ícone da página</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="emojis">${EMOJIS.map((e) => `<button data-em="${e}">${e}</button>`).join('')}<button data-em="" class="none">Sem ícone</button></div>`, {
      onMount: (r) => r.addEventListener('click', (e) => {
        const b = e.target.closest('[data-em]');
        if (!b) return;
        icon = b.dataset.em; closeSheet();
        root.querySelector('.icon-btn').innerHTML = icon ? esc(icon) : '<span class="ghost">☺</span>';
        changed();
      }),
    });
  }

  function pageMenu() {
    openSheet(`<div class="sheet-h"><h2>Página</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="menu"><button class="menu-i" data-pm="sub"><i>＋</i>Nova subpágina</button>
      <button class="menu-i danger" data-pm="arch"><i>▤</i>Arquivar página</button></div>`, {
      onMount: (r) => r.addEventListener('click', (e) => {
        const a = e.target.closest('[data-pm]');
        if (!a) return;
        closeSheet(); save(true);
        if (a.dataset.pm === 'sub') ctx.onNewSub(); else ctx.onArchive();
      }),
    });
  }

  // ---- eventos ----
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el === titleEl) { title = el.value.replace(/\n/g, ' '); grow(el); changed(); return; }
    const i = +el.dataset.i;
    if (el.classList.contains('bt')) {
      const b = B[i]; const v = el.value; let m;
      b.x = v; grow(el);
      if (v === '/') { el.value = ''; b.x = ''; typeMenu(i, 'turn'); return; }
      if (b.t === 'p') {
        if ((m = /^(#{1,3}) $/.exec(v))) return convert(i, `h${m[1].length}`, '');
        if (/^[-*] $/.test(v)) return convert(i, 'ul', '');
        if (/^1\. $/.test(v)) return convert(i, 'ol', '');
        if (/^\[ ?\] $/.test(v)) return convert(i, 'todo', '');
        if (/^> $/.test(v)) return convert(i, 'quote', '');
        if (v === '---') return convert(i, 'divider');
      }
      changed();
    } else if (el.classList.contains('tc')) { B[i].rows[+el.dataset.r][+el.dataset.c] = el.value; changed(); }
    else if (el.classList.contains('img-alt')) { B[i].alt = el.value; changed(); }
    else if (el.classList.contains('lk-t')) { B[i].x = el.value; changed(); }
    else if (el.classList.contains('lk-u')) { B[i].url = el.value; changed(); }
  });

  root.addEventListener('change', (e) => {
    if (e.target.classList.contains('lk-u')) { const i = +e.target.dataset.i; B[i].url = e.target.value.trim(); render(); changed(); }
    if (e.target.classList.contains('img-url')) root.querySelector(`[data-ed="img-ok"][data-i="${e.target.dataset.i}"]`)?.click();
  });

  root.addEventListener('keydown', (e) => {
    const el = e.target;
    if (el === titleEl) { if (e.key === 'Enter') { e.preventDefault(); focusBlock(0, 0); } return; }
    if (!el.classList.contains('bt')) return;
    const i = +el.dataset.i; const b = B[i];
    if (e.key === 'Enter') {
      e.preventDefault();
      if (LISTS.has(b.t) && el.value === '') { b.t = 'p'; render(); focusBlock(i, 0); changed(); return; }
      const before = el.value.slice(0, el.selectionStart); const after = el.value.slice(el.selectionEnd);
      b.x = before;
      B.splice(i + 1, 0, { t: LISTS.has(b.t) ? b.t : 'p', x: after, c: false });
      render(); focusBlock(i + 1, 0); changed();
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (b.t !== 'p') { e.preventDefault(); b.t = 'p'; render(); focusBlock(i, 0); changed(); return; }
      if (i === 0) return;
      e.preventDefault();
      const prev = B[i - 1];
      if (TEXT.has(prev.t)) { const len = prev.x.length; prev.x += b.x; B.splice(i, 1); render(); focusBlock(i - 1, len); changed(); }
      else if (!b.x && B.length > 1) { B.splice(i, 1); render(); const k = nextText(i, -1); if (k >= 0) focusBlock(k, -1); changed(); }
    } else if (e.key === 'ArrowUp' && el.selectionStart === 0 && !e.shiftKey) {
      const k = nextText(i, -1);
      if (k >= 0) { e.preventDefault(); focusBlock(k, -1); } else { e.preventDefault(); titleEl.focus(); }
    } else if (e.key === 'ArrowDown' && el.selectionEnd === el.value.length && !e.shiftKey) {
      const k = nextText(i, 1);
      if (k >= 0) { e.preventDefault(); focusBlock(k, 0); }
    }
  });

  root.addEventListener('paste', (e) => {
    const el = e.target;
    if (!el.classList || !el.classList.contains('bt')) return;
    const txt = (e.clipboardData || window.clipboardData).getData('text');
    if (!/\n/.test(txt.trim())) return;
    e.preventDefault();
    const i = +el.dataset.i;
    const parsed = parse(txt.replace(/\r/g, '').trim());
    if (!B[i].x) B.splice(i, 1, ...parsed); else B.splice(i + 1, 0, ...parsed);
    render(); changed();
  });

  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ed]');
    if (!a) return;
    const k = a.dataset.ed; const i = +a.dataset.i;
    if (k === 'tick') { B[i].c = !B[i].c; a.classList.toggle('on', B[i].c); a.nextElementSibling.classList.toggle('done', B[i].c); changed(); }
    else if (k === 'menu') blockMenu(i);
    else if (k === 'add') typeMenu(null, 'append');
    else if (k === 'icon') iconMenu();
    else if (k === 'more') pageMenu();
    else if (k === 'img-ok') {
      const v = safeUrl(root.querySelector(`.img-url[data-i="${i}"]`)?.value);
      if (!v) { root.querySelector(`.img-url[data-i="${i}"]`)?.focus(); return; }
      B[i].url = v; render(); changed();
    } else if (k === 't-row') { const w = B[i].rows[0].length; B[i].rows.push(Array(w).fill('')); render(); changed(); }
    else if (k === 't-col') { B[i].rows.forEach((r) => r.push('')); render(); changed(); }
    else if (k === 't-drow') { if (B[i].rows.length > 1) { B[i].rows.pop(); render(); changed(); } }
    else if (k === 't-dcol') { if (B[i].rows[0].length > 1) { B[i].rows.forEach((r) => r.pop()); render(); changed(); } }
  });

  const onHide = () => { if (document.visibilityState === 'hidden') save(false); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);

  render();
  grow(titleEl);
  if (!title && !serialize(B).trim()) setTimeout(() => titleEl.focus(), 80);

  return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onHide); save(true); };
}
