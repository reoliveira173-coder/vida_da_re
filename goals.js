// Detalhe de uma meta ou projeto: passos com checklist, progresso e ações.
import { S, updateItem } from './store.js';
import { esc, fmtDate, todayStr, rel } from './util.js';
import { openSheet, closeSheet, openForm, toast } from './ui.js';
import { goalProg, parseSteps, stepsToText } from './views.js';
import { TIPOS_META, STATUS_META } from './config.js';

export function openGoal(id, after) {
  const find = () => S.data.metas.find((g) => g.id === id);
  if (!find()) return;
  const draw = () => {
    const g = find();
    const p = goalProg(g);
    const st = parseSteps(g.passos);
    const late = g.prazo && g.prazo < todayStr() && g.status === 'ativa';
    return `<div class="sheet-h"><h2>${esc(g.titulo)}</h2><button class="x" data-close aria-label="Fechar">✕</button></div>
      <div class="goal-meta"><span class="tag">${esc(TIPOS_META[g.tipo] || g.tipo)}</span><span class="tag soft">${esc(STATUS_META[g.status] || g.status)}</span>${g.periodo ? `<span class="muted sm">${esc(g.periodo)}</span>` : ''}${g.area ? `<span class="muted sm">${esc(g.area)}</span>` : ''}${g.prazo ? `<span class="sm ${late ? 'late' : 'muted'}">até ${esc(fmtDate(g.prazo))} (${esc(rel(g.prazo))})</span>` : ''}</div>
      <div class="prog big"><i style="width:${p.pct}%"></i></div><p class="muted sm">${p.pct}%${p.steps ? ` · ${p.d} de ${p.n} passos` : ' · sem passos (progresso manual)'}</p>
      ${g.descricao ? `<p class="goal-d">${esc(g.descricao)}</p>` : ''}
      <h3 class="grp">Passos</h3>
      <div class="steps-l">${st.map((s, i) => `<div class="step${s.c ? ' done' : ''}"><button class="chk${s.c ? ' on' : ''}" data-g="tick" data-i="${i}" aria-label="Marcar passo"></button><span>${esc(s.x)}</span><button class="sx" data-g="del" data-i="${i}" aria-label="Remover passo">✕</button></div>`).join('') || '<p class="muted sm">Quebre a meta em passos pequenos para acompanhar o avanço.</p>'}</div>
      <form class="quick" id="step-form"><input id="step-in" placeholder="Novo passo…" autocomplete="off" enterkeyhint="done"><button class="btn pri sm" type="submit">Adicionar</button></form>
      <div class="sheet-f"><button class="btn ghost" data-g="edit">Editar</button><span class="grow"></span>${g.status === 'concluida' ? '<button class="btn ghost" data-g="reopen">Reabrir</button>' : '<button class="btn pri" data-g="done">Concluir</button>'}</div>`;
  };
  const save = (steps) => updateItem('metas', id, { passos: stepsToText(steps) }, 'editou passos');
  openSheet('', {
    onMount: (root) => {
      const paint = () => { root.innerHTML = draw(); };
      paint();
      root.addEventListener('click', (e) => {
        const b = e.target.closest('[data-g]');
        if (!b) return;
        const k = b.dataset.g; const i = +b.dataset.i;
        const st = parseSteps(find().passos);
        if (k === 'tick') { st[i].c = !st[i].c; save(st); paint(); after && after(); }
        else if (k === 'del') { st.splice(i, 1); save(st); paint(); after && after(); }
        else if (k === 'edit') { closeSheet(); openForm('metas', find(), {}, () => { after && after(); }); }
        else if (k === 'done') { updateItem('metas', id, { status: 'concluida', concluida_em: todayStr() }, 'concluiu'); closeSheet(); toast('Meta concluída. Parabéns!'); after && after(); }
        else if (k === 'reopen') { updateItem('metas', id, { status: 'ativa', concluida_em: '' }, 'reabriu'); paint(); after && after(); }
      });
      root.addEventListener('submit', (e) => {
        if (e.target.id !== 'step-form') return;
        e.preventDefault();
        const v = root.querySelector('#step-in').value.trim();
        if (!v) return;
        const st = parseSteps(find().passos); st.push({ c: false, x: v.replace(/\n/g, ' ') });
        save(st); paint(); after && after();
        root.querySelector('#step-in').focus();
      });
    },
  });
}
