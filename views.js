import { S } from './store.js';
import { GROUPS, MESF, MES, TIPOS_DATA, TIPOS_AUTO, STATUS_LIVRO, PH, SEED_FIXOS, TIPOS_META, STATUS_META } from './config.js';
import { esc, todayStr, addDays, diffDays, parseD, fmtDate, fmtMes, rel, money, moneyPlain, compact, curMonth, isoDate } from './util.js';
import { totalsFor, finSeries, topCats, eff, addMonth } from './finance.js';

export const V = { gfilter: 'ativa', fm: curMonth(), ftab: 'mes', tfilter: 'abertas', afilter: 'todas', lfilter: 'todos', dshow: 'prox', hist: '' };

const empty = (emoji, title, text, btn) => `<div class="empty"><div class="em">${emoji}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${btn || ''}</div>`;
const star = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
const ativos = (kind) => S.data[kind].filter((x) => x.status !== 'arquivado' && x.status !== 'arquivada');

// ---------- frase do dia ----------
const K = [7, 11, 13, 17, 19, 23, 29, 31, 37];
export function phraseOf(dateStr) {
  const d = parseD(dateStr);
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const n = PH.length;
  let k = K.find((x) => n % x !== 0) || 7;
  return PH[((day * k) % n + n) % n];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}


// ---------- Metas: passos e progresso ----------
export function parseSteps(txt) {
  return String(txt || '').split('\n').map((l) => /^- \[( |x)\] (.*)$/.exec(l.trim())).filter(Boolean).map((m) => ({ c: m[1] === 'x', x: m[2] }));
}
export const stepsToText = (st) => st.map((s) => `- [${s.c ? 'x' : ' '}] ${s.x}`).join('\n');
export function goalProg(g) {
  const st = parseSteps(g.passos);
  if (st.length) { const d = st.filter((x) => x.c).length; return { pct: Math.round((d / st.length) * 100), d, n: st.length, steps: true }; }
  const m = Math.max(0, Math.min(100, Number(g.progresso) || 0));
  return { pct: g.status === 'concluida' ? 100 : m, d: 0, n: 0, steps: false };
}
const bar = (pct) => `<div class="prog"><i style="width:${pct}%"></i></div>`;

export function goalCard(g) {
  const p = goalProg(g);
  const late = g.prazo && g.prazo < todayStr() && g.status === 'ativa';
  return `<article class="goal" data-act="goal" data-id="${esc(g.id)}"><div class="goal-h"><span class="tag">${esc(TIPOS_META[g.tipo] || g.tipo)}</span>${g.periodo ? `<span class="muted sm">${esc(g.periodo)}</span>` : ''}${g.status === 'pausada' ? '<span class="tag soft">Pausada</span>' : ''}</div>
    <h3>${esc(g.titulo)}</h3>${bar(p.pct)}<div class="goal-f"><span>${p.pct}%${p.steps ? ` · ${p.d} de ${p.n} passos` : ''}</span>${g.prazo ? `<span class="${late ? 'late' : ''}">${esc(fmtDate(g.prazo))}</span>` : ''}</div></article>`;
}

export function vMetas() {
  const all = ativos('metas');
  const f = V.gfilter;
  const list = all.filter((g) => g.status === f);
  const cnt = (st) => all.filter((g) => g.status === st).length;
  const groups = {};
  list.forEach((g) => { (groups[g.periodo || 'Sem período'] = groups[g.periodo || 'Sem período'] || []).push(g); });
  const keys = Object.keys(groups).sort((a, b) => (a === 'Sem período') - (b === 'Sem período') || a.localeCompare(b));
  return `<div class="page"><div class="page-h"><h1>Metas e projetos</h1><button class="btn pri sm" data-act="add" data-kind="metas">+ Nova</button></div>
    <div class="seg">${Object.entries(STATUS_META).map(([k, v]) => `<button class="${f === k ? 'on' : ''}" data-set="gfilter" data-v="${k}">${esc(v)} <b>${cnt(k)}</b></button>`).join('')}</div>
    ${keys.length ? keys.map((k) => `<h3 class="grp">${esc(k)}</h3><div class="goals">${groups[k].map(goalCard).join('')}</div>`).join('') : empty('◎', f === 'ativa' ? 'Nenhuma meta em andamento' : 'Nada por aqui', 'Defina o que você quer alcançar, quebre em passos pequenos e acompanhe o progresso.', f === 'ativa' ? '<button class="btn pri" data-act="add" data-kind="metas">Criar uma meta</button>' : '')}</div>`;
}

// ---------- Páginas livres ----------
export function pagesTree() {
  const pgs = S.data.paginas.filter((p) => p.status !== 'arquivado');
  const ids = new Set(pgs.map((p) => p.id));
  const ord = (a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || String(a.criada_em).localeCompare(String(b.criada_em));
  const kids = (id) => pgs.filter((p) => p.pai === id).sort(ord);
  const roots = pgs.filter((p) => !p.pai || !ids.has(p.pai)).sort(ord);
  const build = (p, d) => ({ p, d, kids: kids(p.id).map((k) => build(k, d + 1)) });
  return roots.map((r) => build(r, 0));
}
export const flatTree = (t) => t.flatMap((n) => [n, ...flatTree(n.kids)]);
export const pageName = (p) => `${p.icone ? p.icone + ' ' : ''}${p.titulo || 'Sem título'}`;

export function vPaginas() {
  const tree = flatTree(pagesTree());
  return `<div class="page"><div class="page-h"><h1>Páginas</h1><button class="btn pri sm" data-act="new-page">+ Nova página</button></div>
    ${tree.length ? `<div class="list">${tree.map((n) => `<a class="li pg" href="#p/${esc(n.p.id)}" style="padding-left:${14 + n.d * 22}px"><span class="pg-i">${n.p.icone ? esc(n.p.icone) : '▫'}</span><div class="li-main"><div class="li-t">${esc(n.p.titulo || 'Sem título')}</div></div></a>`).join('')}</div>`
      : empty('▫', 'Suas páginas ficam aqui', 'Crie páginas livres para anotações, planos, listas, tabelas e o que mais quiser, como no Notion.', '<button class="btn pri" data-act="new-page">Criar a primeira página</button>')}</div>`;
}

// ---------- Hoje ----------
function taskRow(t) {
  const late = t.prazo && t.prazo < todayStr();
  return `<div class="li task${t.status === 'feita' ? ' done' : ''}" data-act="edit" data-kind="tarefas" data-id="${esc(t.id)}">
    <button class="check${t.status === 'feita' ? ' on' : ''}" data-act="toggle-task" data-id="${esc(t.id)}" aria-label="Concluir"></button>
    <div class="li-main"><div class="li-t">${esc(t.titulo)}</div>
    <div class="li-s">${t.prioridade === 'alta' ? '<span class="tag hot">alta</span>' : ''}${t.prazo ? `<span class="${late && t.status !== 'feita' ? 'late' : ''}">${esc(rel(t.prazo))} · ${esc(fmtDate(t.prazo))}</span>` : ''}${t.area ? `<span class="tag">${esc(t.area)}</span>` : ''}</div></div></div>`;
}

function pinnedHtml(compactMode) {
  const pins = ativos('auto').filter((a) => a.fixado === 'sim' && (a.tipo === 'conviccao' || a.tipo === 'padrao'));
  if (!pins.length) {
    return compactMode ? '' : `<div class="pin-empty"><b>Não posso esquecer</b><p>Fixe aqui suas convicções absolutas e os padrões que você quer melhorar. Eles ficam no topo, sempre à mão.</p><button class="btn pri sm" data-act="add" data-kind="auto" data-tipo="conviccao">Fixar a primeira convicção</button></div>`;
  }
  return `<section class="pins"><h2 class="sect">Não posso esquecer</h2>${pins.map((a) => `<article class="pin ${a.tipo}" data-act="edit" data-kind="auto" data-id="${esc(a.id)}"><span class="pin-k">${a.tipo === 'conviccao' ? 'Convicção absoluta' : 'Padrão a melhorar'}</span><div class="pin-t">${esc(a.titulo)}</div>${a.texto && !compactMode ? `<p>${esc(a.texto)}</p>` : ''}</article>`).join('')}</section>`;
}

export function vHoje() {
  const hoje = todayStr();
  const frase = phraseOf(hoje);
  const jaRefletiu = S.data.auto.find((a) => a.data === hoje && /frase do dia/.test(a.tags) && a.status !== 'arquivado');
  const tarefas = ativos('tarefas').filter((t) => t.status === 'aberta');
  const atras = tarefas.filter((t) => t.prazo && t.prazo < hoje);
  const dhoje = tarefas.filter((t) => t.prazo === hoje);
  const prio = tarefas.filter((t) => !t.prazo && t.prioridade === 'alta');
  const focus = [...atras, ...dhoje, ...prio].slice(0, 6);
  const prox = upcoming().filter((x) => x.dias <= 14).slice(0, 4);
  const tot = totalsFor(S.data.fin, S.data.lanc, curMonth());
  const temFin = S.data.fin.some((f) => f.status !== 'arquivado');
  const lendo = S.data.livros.filter((l) => l.status === 'lendo');
  const metasHoje = ativos('metas').filter((g) => g.status === 'ativa').slice(0, 3);
  return `<div class="hoje">
    <header class="hero"><p class="hello">${greeting()}, Re</p><p class="dt">${esc(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()))}</p></header>
    <section class="phrase"><span class="ph-k">Para pensar hoje</span><blockquote>${esc(frase)}</blockquote>
      ${jaRefletiu ? `<div class="ph-done" data-act="edit" data-kind="auto" data-id="${esc(jaRefletiu.id)}"><b>Sua reflexão de hoje</b><p>${esc(jaRefletiu.texto)}</p></div>` :
        `<form id="ph-form"><textarea id="ph-text" rows="2" placeholder="O que isso desperta em você?"></textarea><div class="ph-act"><button class="btn pri sm" type="submit">Guardar reflexão</button></div></form>`}
    </section>
    ${pinnedHtml(true)}
    <section><div class="sect-h"><h2 class="sect">Foco de hoje</h2><button class="lnk" data-go="tarefas">ver tudo</button></div>
      ${focus.length ? `<div class="list">${focus.map(taskRow).join('')}</div>` : `<div class="soft">Nada urgente. Aproveite para adiantar algo importante.</div>`}
      <form class="quick" id="quick-task"><input id="qt" placeholder="Nova tarefa…" autocomplete="off" enterkeyhint="done"><button class="btn pri sm" type="submit">Adicionar</button></form></section>
    <div class="grid2">
      <section class="card"><div class="sect-h"><h2 class="sect">Próximas datas</h2><button class="lnk" data-go="datas">ver</button></div>
        ${prox.length ? prox.map((x) => `<div class="mini" data-act="edit" data-kind="datas" data-id="${esc(x.d.id)}"><span class="dot ${esc(x.d.tipo)}"></span><span class="mini-t">${esc(x.d.titulo)}</span><span class="mini-s">${esc(rel(x.quando))}</span></div>`).join('') : '<p class="muted">Nada nos próximos 14 dias.</p>'}</section>
      <section class="card fin-t" data-go="financas"><div class="sect-h"><h2 class="sect">${esc(MESF[+curMonth().slice(5) - 1])}</h2><button class="lnk">finanças</button></div>
        ${temFin ? `<div class="big ${tot.sobra < 0 ? 'neg' : 'pos'}">${esc(money(tot.sobra))}</div><p class="muted">sobra prevista do mês</p>` : '<p class="muted">Cadastre suas entradas e gastos para ver quanto sobra todo mês.</p>'}</section>
    </div>
    ${metasHoje.length ? `<section class="card"><div class="sect-h"><h2 class="sect">Metas em andamento</h2><button class="lnk" data-go="metas">ver</button></div>${metasHoje.map((g) => { const p = goalProg(g); return `<div class="mini mg" data-act="goal" data-id="${esc(g.id)}"><span class="mini-t">${esc(g.titulo)}</span><span class="mg-p">${bar(p.pct)}<b>${p.pct}%</b></span></div>`; }).join('')}</section>` : ''}
    ${lendo.length ? `<section class="card"><div class="sect-h"><h2 class="sect">Lendo agora</h2><button class="lnk" data-go="livros">livros</button></div>${lendo.map((l) => `<div class="mini" data-act="edit" data-kind="livros" data-id="${esc(l.id)}"><span class="mini-t">${esc(l.titulo)}</span><span class="mini-s">${esc(l.autor)}</span></div>`).join('')}</section>` : ''}
  </div>`;
}

// ---------- Tarefas ----------
export function vTarefas() {
  const f = V.tfilter;
  const all = ativos('tarefas');
  const open = all.filter((t) => t.status === 'aberta');
  const done = all.filter((t) => t.status === 'feita').sort((a, b) => String(b.concluida_em).localeCompare(String(a.concluida_em)));
  const hoje = todayStr();
  let body = '';
  if (f === 'abertas') {
    const g = { 'Atrasadas': [], 'Hoje': [], 'Próximos dias': [], 'Sem prazo': [] };
    for (const t of open) (!t.prazo ? g['Sem prazo'] : t.prazo < hoje ? g['Atrasadas'] : t.prazo === hoje ? g['Hoje'] : g['Próximos dias']).push(t);
    const ord = (a, b) => String(a.prazo || '9').localeCompare(String(b.prazo || '9')) || ({ alta: 0, media: 1, baixa: 2 }[a.prioridade] ?? 1) - ({ alta: 0, media: 1, baixa: 2 }[b.prioridade] ?? 1);
    body = Object.entries(g).filter(([, v]) => v.length).map(([k, v]) => `<h3 class="grp${k === 'Atrasadas' ? ' late' : ''}">${k} <small>${v.length}</small></h3><div class="list">${v.sort(ord).map(taskRow).join('')}</div>`).join('')
      || empty('✓', 'Tudo em dia', 'Nenhuma tarefa aberta. Anote a próxima acima.');
  } else {
    body = done.length ? `<div class="list">${done.slice(0, 80).map(taskRow).join('')}</div>` : empty('🗂', 'Nada concluído ainda', 'As tarefas que você concluir aparecem aqui.');
  }
  return `<div class="page"><div class="page-h"><h1>Tarefas</h1></div>
    <form class="quick" id="quick-task"><input id="qt" placeholder="Nova tarefa… (Enter para salvar)" autocomplete="off" enterkeyhint="done"><button class="btn pri sm" type="submit">Adicionar</button></form>
    <div class="seg"><button class="${f === 'abertas' ? 'on' : ''}" data-set="tfilter" data-v="abertas">Abertas <b>${open.length}</b></button><button class="${f === 'feitas' ? 'on' : ''}" data-set="tfilter" data-v="feitas">Concluídas <b>${done.length}</b></button></div>${body}</div>`;
}

// ---------- Datas ----------
export function upcoming() {
  const hoje = todayStr();
  const y = +hoje.slice(0, 4);
  return ativos('datas').map((d) => {
    let quando = d.data;
    if (d.tipo === 'aniversario') {
      const p = parseD(d.data);
      if (p) { quando = `${y}-${String(p.getMonth() + 1).padStart(2, '0')}-${String(p.getDate()).padStart(2, '0')}`; if (quando < hoje) quando = `${y + 1}${quando.slice(4)}`; }
    }
    return { d, quando, dias: diffDays(quando, hoje) };
  }).filter((x) => x.d.data).sort((a, b) => a.quando.localeCompare(b.quando));
}
export function vDatas() {
  const all = upcoming();
  const fut = all.filter((x) => x.dias >= 0);
  const pas = all.filter((x) => x.dias < 0).reverse();
  const row = (x) => `<div class="li" data-act="edit" data-kind="datas" data-id="${esc(x.d.id)}"><div class="datebox"><b>${esc(String(parseD(x.quando).getDate()))}</b><span>${esc(MES[parseD(x.quando).getMonth()])}</span></div><div class="li-main"><div class="li-t">${esc(x.d.titulo)}</div><div class="li-s"><span class="tag ${esc(x.d.tipo)}">${esc(TIPOS_DATA[x.d.tipo] || x.d.tipo)}</span><span>${esc(rel(x.quando))}</span></div>${x.d.nota ? `<p class="li-n">${esc(x.d.nota)}</p>` : ''}</div></div>`;
  const show = V.dshow === 'prox' ? fut : pas;
  return `<div class="page"><div class="page-h"><h1>Datas importantes</h1><button class="btn pri sm" data-act="add" data-kind="datas">+ Nova</button></div>
    <div class="seg"><button class="${V.dshow === 'prox' ? 'on' : ''}" data-set="dshow" data-v="prox">Próximas <b>${fut.length}</b></button><button class="${V.dshow === 'pass' ? 'on' : ''}" data-set="dshow" data-v="pass">Passadas <b>${pas.length}</b></button></div>
    ${show.length ? `<div class="list">${show.map(row).join('')}</div>` : empty('📅', V.dshow === 'prox' ? 'Nenhuma data por vir' : 'Sem datas passadas', 'Registre aniversários, conquistas e momentos que você quer guardar.', `<button class="btn pri" data-act="add" data-kind="datas">Registrar uma data</button>`)}</div>`;
}

// ---------- Autodesenvolvimento ----------
export function vCrescimento() {
  const all = ativos('auto').sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.criada_em).localeCompare(String(a.criada_em)));
  const f = V.afilter;
  const list = f === 'todas' ? all : all.filter((a) => a.tipo === f);
  const chips = [['todas', 'Todas'], ...Object.entries(TIPOS_AUTO)];
  const row = (a) => `<article class="entry" data-act="edit" data-kind="auto" data-id="${esc(a.id)}"><div class="entry-h"><span class="tag ${esc(a.tipo)}">${esc(TIPOS_AUTO[a.tipo] || a.tipo)}</span><span class="muted">${esc(fmtDate(a.data))}</span>${a.fixado === 'sim' ? '<span class="pinmark" title="Fixado">📌</span>' : ''}</div><h3>${esc(a.titulo)}</h3>${a.texto ? `<p>${esc(a.texto)}</p>` : ''}${a.tags ? `<div class="tags">${esc(a.tags).split(',').map((x) => `<span class="tag">${x.trim()}</span>`).join('')}</div>` : ''}</article>`;
  return `<div class="page"><div class="page-h"><h1>Autodesenvolvimento</h1><button class="btn pri sm" data-act="add" data-kind="auto">+ Nova</button></div>
    ${pinnedHtml(false)}
    <div class="chips">${chips.map(([k, v]) => `<button class="chip${f === k ? ' on' : ''}" data-set="afilter" data-v="${esc(k)}">${esc(v)}</button>`).join('')}</div>
    ${list.length ? `<div class="entries">${list.map(row).join('')}</div>` : empty('🌱', 'Seu canal está vazio', 'Registre aprendizados, metas, hábitos e reflexões. Marque “Fixar nos destaques” para o que não pode esquecer.', `<button class="btn pri" data-act="add" data-kind="auto">Escrever agora</button>`)}</div>`;
}

// ---------- Livros ----------
export function vLivros() {
  const all = ativos('livros');
  const f = V.lfilter;
  const list = f === 'todos' ? all : all.filter((l) => l.status === f);
  const order = ['lendo', 'quero ler', 'lido', 'abandonado'];
  list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || String(b.atualizada_em).localeCompare(String(a.atualizada_em)));
  const card = (l) => `<article class="book" data-act="edit" data-kind="livros" data-id="${esc(l.id)}"><div class="book-c st-${esc(l.status.replace(' ', '-'))}"><span>${esc((l.titulo || '?').slice(0, 1).toUpperCase())}</span></div><div class="book-m"><h3>${esc(l.titulo)}</h3><p class="muted">${esc(l.autor)}</p><div class="li-s"><span class="tag">${esc(STATUS_LIVRO[l.status] || l.status)}</span>${l.nota ? `<span class="stars">${star(Number(l.nota))}</span>` : ''}</div>${l.reflexao ? `<p class="li-n">${esc(l.reflexao)}</p>` : ''}</div></article>`;
  return `<div class="page"><div class="page-h"><h1>Livros</h1><button class="btn pri sm" data-act="add" data-kind="livros">+ Novo</button></div>
    <div class="chips">${[['todos', 'Todos'], ...Object.entries(STATUS_LIVRO)].map(([k, v]) => `<button class="chip${f === k ? ' on' : ''}" data-set="lfilter" data-v="${esc(k)}">${esc(v)}</button>`).join('')}</div>
    ${list.length ? `<div class="books">${list.map(card).join('')}</div>` : empty('📚', 'Estante vazia', 'Adicione o que está lendo, o que quer ler e o que já leu. Para cada livro, guarde sua reflexão e os aprendizados.', `<button class="btn pri" data-act="add" data-kind="livros">Adicionar livro</button>`)}</div>`;
}

// ---------- Finanças ----------
const CARD = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>';
const diffTxt = (g) => {
  if (!g.n || (!g.real && !g.diff)) return '';
  const bad = g.out ? g.diff > 0 : g.diff < 0;
  if (Math.abs(g.diff) < 0.005) return '<span class="df">no plano</span>';
  return `<span class="df ${bad ? 'bad' : 'good'}">${g.diff > 0 ? '+' : '−'}${esc(moneyPlain(Math.abs(g.diff)))} vs plano</span>`;
};

function finRow(f, m, g) {
  const e = eff(f, m, S.data.lanc);
  const frozen = '';
  return `<div class="frow${e.paid ? ' paid' : ''}${e.obs ? ' show-obs' : ''}" data-f="${esc(f.id)}">
    <button class="check${e.paid ? ' on' : ''}" data-act="fin-paid" data-fin="${esc(f.id)}" aria-label="${esc(g.paid)}"></button>
    <div class="fname-w"><button class="fname" data-act="edit" data-kind="fin" data-id="${esc(f.id)}">${esc(f.descricao)}</button><button class="ob" data-act="obs" aria-label="Observação" title="Observação"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>${g.out ? `<button class="cc${f.pagamento === 'cartao' ? ' on' : ''}" data-act="fin-card" data-fin="${esc(f.id)}" aria-label="Paga no cartão de crédito" title="Paga no cartão de crédito">${CARD}</button>` : ''}</div>
    <input class="num" inputmode="decimal" data-fin="${esc(f.id)}" data-fld="planejado" value="${e.lanc && e.lanc.planejado !== '' ? esc(moneyPlain(e.plan)) : ''}" placeholder="${esc(moneyPlain(e.plan))}" aria-label="Planejado">
    <input class="num real" inputmode="decimal" data-fin="${esc(f.id)}" data-fld="real" value="${e.real != null ? esc(moneyPlain(e.real)) : ''}" placeholder="real" aria-label="Real">
    <input class="obs" data-fin="${esc(f.id)}" data-fld="observacao" value="${esc(e.obs)}" placeholder="${esc(e.obsFixa || 'observação')}" aria-label="Observação">${frozen}
  </div>`;
}

function finGroup(g, m, tot) {
  const gs = tot.g[g.k];
  return `<section class="fgroup" data-g="${g.k}"><div class="fg-h"><h3>${esc(g.title)}</h3><div class="fg-s"><b>${esc(money(gs.val))}</b>${diffTxt({ ...gs, out: g.out })}</div></div>
    <div class="fhead"><span>${esc(g.paid)} · categoria</span><span class="r">Plan.</span><span class="r">Real</span></div>
    ${gs.lines.map(({ f }) => finRow(f, m, g)).join('') || '<p class="muted pad">Nada aqui neste mês.</p>'}
    <button class="addline" data-act="add-fin" data-g="${g.k}">+ ${esc(g.addPh)}</button></section>`;
}

export function cardBox(tot) {
  if (!tot.cartaoLines.length) return `<section class="cardbox empty-c"><h3>Cartão de crédito</h3><p class="muted">Toque no ícone do cartão ao lado dos gastos que você paga no cartão. Aqui aparece a fatura do mês e quanto resta.</p></section>`;
  const line = (l, v, cls = '', strong = false) => `<div class="cb-r${strong ? ' strong' : ''}"><span>${l}</span><b class="${cls}">${esc(money(v))}</b></div>`;
  return `<section class="cardbox"><h3>Cartão de crédito</h3>
    ${line('Entradas', tot.ent)}${line('Gastos fora do cartão', -tot.fora)}
    ${line('Saldo antes de pagar o cartão', tot.antes, tot.antes < 0 ? 'neg' : '', true)}
    ${line(`Fatura do cartão (${tot.cartaoLines.length} ${tot.cartaoLines.length === 1 ? 'gasto' : 'gastos'})`, -tot.cartao)}
    ${line('Resta depois da fatura', tot.sobra, tot.sobra < 0 ? 'neg' : 'pos', true)}
    <details class="cb-d"><summary>O que está na fatura</summary>${tot.cartaoLines.map((l) => `<div class="cb-r sm"><span>${esc(l.f.descricao)}</span><span>${esc(money(l.e.val))}</span></div>`).join('')}</details></section>`;
}

export function vFinancas() {
  const m = V.fm;
  const [y, mo] = m.split('-').map(Number);
  const tabs = `<div class="seg"><button class="${V.ftab === 'mes' ? 'on' : ''}" data-set="ftab" data-v="mes">Mês</button><button class="${V.ftab === 'ano' ? 'on' : ''}" data-set="ftab" data-v="ano">Ano ${y}</button></div>`;
  const ativas = S.data.fin.filter((f) => f.status !== 'arquivado');
  if (!ativas.length) {
    return `<div class="page"><div class="page-h"><h1>Finanças</h1></div>${empty('💰', 'Vamos montar seu ano', 'Cadastre suas entradas e categorias de gasto uma vez; o app repete todo mês e mostra o que sobra. Para seus fixos, comece com o modelo da sua planilha.', `<div class="stack"><button class="btn pri" data-act="seed-fixos">Carregar meus 11 fixos</button><button class="btn ghost" data-act="add-fin" data-g="ent">Cadastrar uma entrada</button></div>`)}</div>`;
  }
  if (V.ftab === 'ano') return `<div class="page"><div class="page-h"><h1>Finanças</h1></div>${tabs}${yearView(y)}</div>`;
  const tot = totalsFor(S.data.fin, S.data.lanc, m);
  const series = finSeries(S.data.fin, S.data.lanc, y);
  const row = series.find((r) => r.m === m);
  const acum = row && row.has ? row.acum : null;
  return `<div class="page"><div class="page-h"><h1>Finanças</h1></div>${tabs}
    <div class="monthnav"><button data-act="month" data-d="-1" aria-label="Mês anterior">‹</button><div><b>${esc(MESF[mo - 1])}</b> <span class="muted">${y}</span></div><button data-act="month" data-d="1" aria-label="Próximo mês">›</button>${m !== curMonth() ? '<button class="lnk" data-act="month" data-d="0">hoje</button>' : ''}</div>
    <div class="summary"><div class="sum-main ${tot.sobra < 0 ? 'neg' : 'pos'}"><span>Sobra do mês${tot.real ? '' : ' (prevista)'}</span><b id="s-sobra">${esc(money(tot.sobra))}</b></div>
      <div class="sum-row"><div><span>Entradas</span><b id="s-ent">${esc(money(tot.ent))}</b></div><div><span>Saídas</span><b id="s-sai">${esc(money(tot.saida))}</b></div><div><span>Acumulado</span><b id="s-acum">${acum == null ? '—' : esc(money(acum))}</b></div></div></div>
    ${cardBox(tot)}
    ${GROUPS.map((g) => finGroup(g, m, tot)).join('')}
    <section class="saldo"><b>Saldo inicial</b> <span class="muted">(dinheiro que você já tinha ao começar)</span>${S.data.fin.filter((f) => f.tipo === 'saldo_inicial' && f.status !== 'arquivado').map((f) => `<button class="chip" data-act="edit" data-kind="fin" data-id="${esc(f.id)}">${esc(fmtMes(f.mes_inicio))} · ${esc(money(f.valor))}</button>`).join('')}<button class="chip" data-act="add-fin" data-g="saldo">+ Definir</button></section>
    <p class="hint">Preencha <b>Real</b> quando o valor fechar; enquanto isso vale o <b>Plan.</b> Alterar o planejado aqui vale só para este mês; para mudar daqui em diante, toque no nome da categoria.</p></div>`;
}

function yearView(y) {
  const rows = finSeries(S.data.fin, S.data.lanc, y);
  const has = rows.filter((r) => r.has);
  if (!has.length) return empty('📈', `Nada em ${y}`, 'Nenhuma categoria vale para este ano ainda.');
  const max = Math.max(...has.map((r) => Math.abs(r.sobra)), 1);
  const cur = curMonth();
  const totEnt = has.reduce((a, r) => a + r.ent, 0); const totSai = has.reduce((a, r) => a + r.saida, 0);
  const last = has[has.length - 1];
  const top = topCats(S.data.fin, S.data.lanc, y);
  const topMax = Math.max(...top.map((t) => t.v), 1);
  return `<div class="summary"><div class="sum-main ${last.acum < 0 ? 'neg' : 'pos'}"><span>Acumulado até ${esc(fmtMes(last.m))}${last.cardAcum ? ' (com a fatura do cartão paga)' : ''}</span><b>${esc(money(last.acum))}</b>${last.cardAcum ? `<small>Sem descontar o cartão: ${esc(money(last.semCartao))} · Cartão no ano: ${esc(money(last.cardAcum))}</small>` : ''}</div>
    <div class="sum-row"><div><span>Entradas no ano</span><b>${esc(money(totEnt))}</b></div><div><span>Saídas no ano</span><b>${esc(money(totSai))}</b></div><div><span>Sobra no ano</span><b>${esc(money(totEnt - totSai))}</b></div></div></div>
    <section class="card"><h2 class="sect">Sobra por mês</h2><div class="bars" role="img" aria-label="Sobra mensal em ${y}">${rows.map((r) => `<button class="bar-c${r.m === cur ? ' cur' : ''}" data-act="goto-month" data-m="${r.m}"><span class="bar-v">${r.has ? esc(compact(r.sobra)) : ''}</span><span class="bar-t"><i class="${r.sobra < 0 ? 'neg' : ''}" style="height:${r.has ? Math.max(3, Math.round(Math.abs(r.sobra) / max * 100)) : 0}%"></i></span><span class="bar-l">${esc(MES[+r.m.slice(5) - 1])}</span></button>`).join('')}</div></section>
    <section class="card tscroll"><table class="ytab"><thead><tr><th>Mês</th><th>Entra</th><th>Sai</th><th>Cartão</th><th>Sobra</th><th>Acum.</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.m === cur ? 'cur' : ''}${r.has ? '' : ' off'}" data-act="goto-month" data-m="${r.m}"><td>${esc(MES[+r.m.slice(5) - 1])}${r.real ? '' : ' <i title="previsto">~</i>'}</td><td>${r.has ? esc(money(r.ent)) : '—'}</td><td>${r.has ? esc(money(r.saida)) : '—'}</td><td>${r.has && r.cartao ? esc(money(r.cartao)) : '—'}</td><td class="${r.sobra < 0 ? 'neg' : ''}">${r.has ? esc(money(r.sobra)) : '—'}</td><td class="${r.acum != null && r.acum < 0 ? 'neg' : ''}">${r.has ? esc(money(r.acum)) : '—'}</td></tr>`).join('')}</tbody></table><p class="hint">“~” indica mês ainda sem valores reais (só previsão). Toque em um mês para abrir.</p></section>
    ${top.length ? `<section class="card"><h2 class="sect">Onde o dinheiro mais vai</h2>${top.map((t) => `<div class="topc"><span>${esc(t.name)}</span><span class="tb"><i style="width:${Math.round(t.v / topMax * 100)}%"></i></span><b>${esc(money(t.v))}</b></div>`).join('')}</section>` : ''}`;
}

export const seedFixos = SEED_FIXOS;

// ---------- Histórico ----------
export function vHistorico() {
  const q = V.hist.toLowerCase();
  const list = S.hist.filter((h) => !q || `${h.aba} ${h.resumo} ${h.acao}`.toLowerCase().includes(q)).slice(0, 150);
  return `<div class="page"><div class="page-h"><h1>Histórico</h1></div><input class="search" id="hist-q" placeholder="Buscar no histórico…" value="${esc(V.hist)}">
    ${list.length ? `<div class="hist">${list.map((h) => `<div class="hrow"><span class="hw">${esc(h.quando.replace('T', ' ').slice(0, 16))}</span><span class="tag">${esc(h.aba)}</span><span class="hs"><b>${esc(h.acao)}</b> ${esc(h.resumo)}</span></div>`).join('')}</div>` : empty('🕘', 'Sem registros', 'Tudo o que você criar ou alterar aparece aqui. Nada é apagado.')}</div>`;
}
export { addDays, isoDate };
