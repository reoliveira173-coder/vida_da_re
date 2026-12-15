import { VIEWS, SCHEMA, HIST, MESF, TIPOS_FIN } from './config.js';
import { $, $$, esc, todayStr, parseMoney, moneyPlain, money, nowStamp, curMonth, fmtMes } from './util.js';
import { S, onChange, loadCache, sync, createItem, updateItem, saveLanc, connected } from './store.js';
import { cfg, request, apiMessage } from './api.js';
import { totalsFor, finSeries, addMonth } from './finance.js';
import { V, vHoje, vTarefas, vDatas, vCrescimento, vLivros, vFinancas, vHistorico, phraseOf, seedFixos } from './views.js';
import { toast, openSheet, closeSheet, openForm, defaultsFor, sheetOpen } from './ui.js';

const NAV = [['hoje', 'Hoje', '◐'], ['tarefas', 'Tarefas', '✓'], ['datas', 'Datas', '◷'], ['crescimento', 'Crescer', '✦'], ['livros', 'Livros', '▤'], ['financas', 'Finanças', '$']];
const FAB_OFF = new Set(['financas', 'ajustes', 'historico', 'setup']);
let view = 'hoje';
let installEvt = null;

const renderers = { hoje: vHoje, tarefas: vTarefas, datas: vDatas, crescimento: vCrescimento, livros: vLivros, financas: vFinancas, historico: vHistorico, ajustes: vAjustes };

function currentView() {
  const h = location.hash.replace('#', '');
  if (!connected()) return 'setup';
  return renderers[h] ? h : 'hoje';
}

function render() {
  view = currentView();
  document.body.dataset.view = view;
  const root = $('#view');
  const keep = root.scrollTop;
  root.innerHTML = view === 'setup' ? vSetup() : (!S.loaded ? vLoading() : renderers[view]());
  if (view === 'setup') mountSetup();
  root.scrollTop = keep;
  const navHtml = NAV.map(([k, t, i]) => `<a href="#${k}" class="${view === k ? 'on' : ''}"><i>${i}</i><span>${t}</span></a>`).join('');
  $('#nav').innerHTML = navHtml; $('#nav-side').innerHTML = navHtml;
  $('#side-extra').innerHTML = `<a href="#historico" class="${view === 'historico' ? 'on' : ''}"><i>↺</i><span>Histórico</span></a><a href="#ajustes" class="${view === 'ajustes' ? 'on' : ''}"><i>⚙</i><span>Ajustes</span></a>`;
  $('#title').textContent = view === 'setup' ? 'Vida da Re' : (VIEWS[view] === 'Hoje' ? 'Vida da Re' : VIEWS[view]);
  $('#fab').hidden = FAB_OFF.has(view) || !S.loaded;
  renderStatus();
}

function renderStatus() {
  const st = $('#status');
  if (!connected()) { st.innerHTML = ''; $('#banner').hidden = true; return; }
  const cls = S.error ? 'err' : S.syncing ? 'sync' : S.pending ? 'pend' : 'ok';
  const txt = S.error ? 'Problema ao sincronizar' : S.syncing ? 'Sincronizando…' : S.pending ? `${S.pending} alteração(ões) por enviar` : 'Tudo salvo na planilha';
  st.innerHTML = `<button class="sync ${cls}" data-act="sync" title="${esc(txt)}" aria-label="${esc(txt)}"><i></i><span>${cls === 'ok' ? '' : esc(cls === 'err' ? 'erro' : cls === 'sync' ? 'sync' : S.pending)}</span></button>`;
  const b = $('#banner');
  b.hidden = !S.error;
  b.innerHTML = S.error ? `${esc(S.error)} <button data-act="sync">Tentar de novo</button>` : '';
}

const vLoading = () => '<div class="loading"><div class="spin"></div><p>Abrindo sua planilha…</p></div>';

// ---------- Conexão ----------
function secret() {
  let s = localStorage.getItem('vdr_setup_secret');
  if (!s) { const a = new Uint8Array(24); crypto.getRandomValues(a); s = [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('vdr_setup_secret', s); }
  return s;
}

function vSetup() {
  return `<div class="page setup"><div class="logo-big">R</div><h1>Vamos conectar à sua planilha</h1>
    <p class="lead">Seus dados ficam na planilha “Meu App - Base de dados”, no seu Google Drive. É uma conexão de uma vez só, leva uns 3 minutos.</p>
    <ol class="steps">
      <li><b>Abra a planilha</b> “Meu App - Base de dados” no Google Drive e vá em <b>Extensões → Apps Script</b>.</li>
      <li><b>Apague</b> o que estiver no editor e <b>cole</b> o código abaixo. Depois clique em salvar (ícone de disquete).<div class="codebox"><button class="btn pri sm" id="copy-code">Copiar código</button><span class="muted" id="copy-st"></span></div></li>
      <li>Clique em <b>Implantar → Nova implantação</b>, no ícone de engrenagem escolha <b>App da Web</b>. Em <i>Executar como</i> deixe <b>Eu</b> e em <i>Quem pode acessar</i> escolha <b>Qualquer pessoa</b>. Clique em <b>Implantar</b> e autorize quando o Google pedir (se aparecer “app não verificado”, use <i>Avançado → Acessar</i>).</li>
      <li>Copie o <b>URL do app da Web</b> (termina em /exec) e cole aqui:
        <form id="conn-form"><input id="conn-url" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" inputmode="url"><button class="btn pri" type="submit">Conectar</button></form><p class="err" id="conn-err" hidden></p></li>
    </ol>
    <p class="hint">Só quem tem a chave gerada neste aparelho consegue ler ou gravar. Ela não aparece no código do app.</p></div>`;
}
function mountSetup() {
  $('#copy-code').onclick = async () => {
    try {
      const code = (await (await fetch('backend/Code.gs')).text()).replace('__SECRET__', secret());
      try { await navigator.clipboard.writeText(code); $('#copy-st').textContent = 'Copiado! Cole no editor do Apps Script.'; } catch {
        openSheet(`<div class="sheet-h"><h2>Código do script</h2><button class="x" data-close>✕</button></div><textarea readonly rows="14" id="code-ta">${esc(code)}</textarea><div class="sheet-f"><button class="btn pri" data-close>Fechar</button></div>`, { onMount: (r) => r.querySelector('#code-ta').select() });
      }
    } catch { $('#copy-st').textContent = 'Não consegui carregar o código. Verifique a internet.'; }
  };
  $('#conn-form').onsubmit = async (e) => {
    e.preventDefault();
    const url = $('#conn-url').value.trim();
    const err = $('#conn-err'); err.hidden = true;
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url) && !/^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/[^/]+\/exec$/.test(url)) { err.textContent = 'Esse não parece o URL do app da Web (começa com https://script.google.com/macros/s/ e termina em /exec).'; err.hidden = false; return; }
    const btn = e.submitter; btn.disabled = true; btn.textContent = 'Conectando…';
    cfg.set({ url, secret: secret() });
    try {
      const p = await request('ping');
      S.sheetUrl = p.url || '';
      await request('setup', { sheets: [...Object.values(SCHEMA), HIST].map((s) => ({ name: s.sheet, cols: s.cols })) });
      toast('Conectado à planilha!');
      location.hash = '#hoje';
      await sync();
    } catch (er) {
      cfg.clear();
      err.textContent = er.code === 'unauthorized' ? 'O código colado no Apps Script não é o gerado neste aparelho. Copie de novo, cole, salve e crie uma nova implantação.' : apiMessage(er);
      err.hidden = false; btn.disabled = false; btn.textContent = 'Conectar';
    }
    render();
  };
}

function vAjustes() {
  const c = cfg.get() || {};
  const standalone = matchMedia('(display-mode: standalone)').matches;
  return `<div class="page"><div class="page-h"><h1>Ajustes</h1></div>
    <section class="card"><h2 class="sect">Planilha</h2><p>${S.error ? '⚠️ ' + esc(S.error) : '✅ Conectada.'}</p><p class="muted">Última sincronização: ${esc(S.lastSync ? S.lastSync.replace('T', ' ').slice(0, 16) : 'ainda não')}${S.pending ? ` · ${S.pending} por enviar` : ''}</p>
      <div class="row-btns"><button class="btn pri sm" data-act="sync">Sincronizar agora</button>${S.sheetUrl ? `<a class="btn ghost sm" href="${esc(S.sheetUrl)}" target="_blank" rel="noopener">Abrir a planilha</a>` : ''}</div></section>
    <section class="card"><h2 class="sect">Instalar</h2>${standalone ? '<p>✅ Este app já está instalado neste aparelho.</p>' : installEvt ? '<button class="btn pri" data-act="install">Instalar o Vida da Re</button>' : '<p>No Android (Chrome): menu ⋮ → <b>Instalar app</b>. No computador (Chrome ou Edge): ícone de instalar na barra de endereço.</p>'}</section>
    <section class="card"><h2 class="sect">Para suas IAs</h2><p>Duet, ChatGPT, Claude e Muse leem a mesma planilha. Ela tem uma aba <b>Guia</b> explicando a estrutura e as regras (nunca apagar, só arquivar). Se uma IA não abrir planilhas do Google, exporte a aba em CSV.</p></section>
    <section class="card"><h2 class="sect">Este aparelho</h2><p class="muted">Endereço do script: ${esc((c.url || '').slice(0, 44))}…</p><button class="btn ghost danger sm" data-act="disconnect">Desconectar este aparelho</button><p class="hint">Não apaga nada da planilha.</p></section>
    <p class="hint">Vida da Re · versão 1.0</p></div>`;
}

// ---------- Eventos ----------
function addMenu() {
  openSheet(`<div class="sheet-h"><h2>Adicionar</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
    <div class="menu">${[['tarefas', '✓', 'Tarefa'], ['datas', '◷', 'Data ou momento'], ['auto', '✦', 'Anotação de autodesenvolvimento'], ['livros', '▤', 'Livro']].map(([k, i, t]) => `<button class="menu-i" data-act="add" data-kind="${k}"><i>${i}</i>${t}</button>`).join('')}</div>`);
}

function finRefresh() {
  const m = V.fm;
  const tot = totalsFor(S.data.fin, S.data.lanc, m);
  const y = +m.slice(0, 4);
  const row = finSeries(S.data.fin, S.data.lanc, y).find((r) => r.m === m);
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('#s-sobra', money(tot.sobra)); set('#s-ent', money(tot.ent)); set('#s-sai', money(tot.saida));
  set('#s-acum', row && row.has ? money(row.acum) : '—');
  const main = $('.sum-main'); if (main) { main.classList.toggle('neg', tot.sobra < 0); main.classList.toggle('pos', tot.sobra >= 0); }
  // reconstrói só os totais de cada grupo
  const tmp = document.createElement('div');
  tmp.innerHTML = vFinancas();
  $$('.fgroup').forEach((g) => { const n = tmp.querySelector(`.fgroup[data-g="${g.dataset.g}"] .fg-s`); if (n) g.querySelector('.fg-s').innerHTML = n.innerHTML; });
}

document.addEventListener('click', async (e) => {
  const close = e.target.closest('[data-close]');
  if (close || e.target.id === 'sheet') { closeSheet(); return; }
  const go = e.target.closest('[data-go]');
  const actEl = e.target.closest('[data-act]');
  const setEl = e.target.closest('[data-set]');
  if (setEl) { V[setEl.dataset.set] = setEl.dataset.v; render(); return; }
  if (!actEl) { if (go) location.hash = '#' + go.dataset.go; return; }
  const a = actEl.dataset.act;
  const d = actEl.dataset;
  if (a === 'edit') { if (sheetOpen()) closeSheet(); openForm(d.kind, S.data[d.kind].find((x) => x.id === d.id), {}, render); }
  else if (a === 'add') { openForm(d.kind, null, { ...defaultsFor(d.kind), ...(d.tipo ? { tipo: d.tipo, fixado: 'sim' } : {}) }, render); }
  else if (a === 'add-fin') {
    const tipo = { ent: 'renda', fixo: 'fixo', vari: 'variavel', pont: 'pontual', saldo: 'saldo_inicial' }[d.g];
    openForm('fin', null, { tipo, mes_inicio: V.fm, ...(tipo === 'pontual' ? { mes_fim: V.fm } : {}) }, render);
  }
  else if (a === 'toggle-task') {
    e.stopPropagation();
    const t = S.data.tarefas.find((x) => x.id === d.id);
    const done = t.status !== 'feita';
    updateItem('tarefas', t.id, { status: done ? 'feita' : 'aberta', concluida_em: done ? todayStr() : '' }, done ? 'concluiu' : 'reabriu');
    render();
    if (done) toast('Tarefa concluída.', { action: 'Desfazer', onAction: () => { updateItem('tarefas', t.id, { status: 'aberta', concluida_em: '' }, 'reabriu'); render(); } });
  }
  else if (a === 'fin-paid') {
    const l = S.data.lanc.find((x) => x.fin_id === d.fin && x.mes === V.fm);
    const on = !(l && l.pago === 'sim');
    saveLanc(d.fin, V.fm, { pago: on ? 'sim' : '' });
    actEl.classList.toggle('on', on); actEl.closest('.frow').classList.toggle('paid', on);
  }
  else if (a === 'month') { V.fm = d.d === '0' ? curMonth() : addMonth(V.fm, +d.d); render(); }
  else if (a === 'goto-month') { V.fm = d.m; V.ftab = 'mes'; render(); window.scrollTo(0, 0); }
  else if (a === 'seed-fixos') {
    for (const [nome, valor] of seedFixos) createItem('fin', { tipo: 'fixo', descricao: nome, valor, mes_inicio: V.fm });
    toast('Seus 11 fixos foram carregados. Ajuste os valores como quiser.'); render();
  }
  else if (a === 'sync') { await sync(); if (!S.error) toast('Atualizado.'); }
  else if (a === 'install') { installEvt.prompt(); installEvt = null; render(); }
  else if (a === 'disconnect') { if (confirm('Desconectar este aparelho? Os dados da planilha continuam intactos.')) { cfg.clear(); localStorage.removeItem('vdr_cache_v2'); localStorage.removeItem('vdr_outbox_v2'); location.hash = ''; location.reload(); } }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'quick-task') {
    e.preventDefault();
    const inp = $('#qt'); const v = inp.value.trim();
    if (!v) return;
    createItem('tarefas', { titulo: v, prioridade: 'media', area: '', notas: '', prazo: view === 'hoje' ? todayStr() : '' });
    inp.value = ''; render(); const n = $('#qt'); if (n) n.focus();
    toast(view === 'hoje' ? 'Tarefa adicionada para hoje.' : 'Tarefa adicionada.');
  } else if (e.target.id === 'ph-form') {
    e.preventDefault();
    const v = $('#ph-text').value.trim();
    if (!v) return;
    createItem('auto', { data: todayStr(), tipo: 'reflexao', titulo: `Frase do dia: ${phraseOf(todayStr()).slice(0, 70)}`, texto: v, tags: 'frase do dia', fixado: '' });
    render(); toast('Reflexão guardada em Autodesenvolvimento.');
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (!el.dataset || !el.dataset.fin) return;
  const fld = el.dataset.fld;
  let v = el.value.trim();
  if (fld === 'planejado' || fld === 'real') {
    if (v === '') v = '';
    else { const n = parseMoney(v); if (Number.isNaN(n)) { toast('Digite só números, por exemplo 150 ou 1.250,50.'); render(); return; } v = n; el.value = moneyPlain(n); }
  }
  saveLanc(el.dataset.fin, V.fm, { [fld]: v });
  finRefresh();
});

document.addEventListener('input', (e) => { if (e.target.id === 'hist-q') { V.hist = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#hist-q'); q.focus(); q.setSelectionRange(pos, pos); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
$('#fab').addEventListener('click', () => {
  if (view === 'tarefas' || view === 'hoje') openForm('tarefas', null, defaultsFor('tarefas'), render);
  else if (view === 'datas') openForm('datas', null, defaultsFor('datas'), render);
  else if (view === 'crescimento') openForm('auto', null, defaultsFor('auto'), render);
  else if (view === 'livros') openForm('livros', null, defaultsFor('livros'), render);
  else addMenu();
});
$('#fab').addEventListener('contextmenu', (e) => { e.preventDefault(); addMenu(); });
$('#fab').addEventListener('dblclick', addMenu);

window.addEventListener('hashchange', () => { closeSheet(); render(); window.scrollTo(0, 0); });
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (view === 'ajustes') render(); });
window.addEventListener('appinstalled', () => { installEvt = null; });
onChange(() => { if (!(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) && !sheetOpen()) render(); else renderStatus(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* sem offline, segue normal */ });

loadCache();
render();
if (connected()) sync({ quiet: true });
