// Regras do controle financeiro (funções puras sobre os dados).
// Valor do mês de uma categoria = real, senão o planejado daquele mês, senão o valor padrão.
// Sobra do mês = entradas − (fixos + variáveis + pontuais). Acumulado = saldo inicial + soma das sobras desde o primeiro mês lançado.
import { GROUPS } from './config.js';
import { pad } from './util.js';

export const addMonth = (m, n) => { let [y, mo] = m.split('-').map(Number); mo += n; y += Math.floor((mo - 1) / 12); mo = ((mo - 1) % 12 + 12) % 12 + 1; return `${y}-${pad(mo)}`; };
export const monthsOf = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));

export function activeLines(fin, m) {
  return fin.filter((f) => f.status !== 'arquivado' && f.tipo !== 'saldo_inicial' && f.mes_inicio && f.mes_inicio <= m && (!f.mes_fim || m <= f.mes_fim));
}

export function eff(f, m, lancs) {
  const l = lancs.find((x) => x.fin_id === f.id && x.mes === m);
  const ovr = l ? num(l.planejado) : null;
  const plan = ovr != null ? ovr : (num(f.valor) || 0);
  const real = l ? num(l.real) : null;
  return { plan, real, val: real != null ? real : plan, paid: !!(l && l.pago === 'sim'), obs: (l && l.observacao) || '', obsFixa: f.observacao || '', lanc: l || null };
}

export function groupSum(fin, lancs, m, g) {
  const out = { plan: 0, real: 0, val: 0, diff: 0, paid: 0, n: 0, lines: [] };
  for (const f of activeLines(fin, m).filter((x) => g.t.includes(x.tipo))) {
    const e = eff(f, m, lancs);
    out.plan += e.plan; out.val += e.val; out.n++;
    if (e.real != null) { out.real += e.real; out.diff += e.real - e.plan; }
    if (e.paid) out.paid++;
    out.lines.push({ f, e });
  }
  return out;
}

export function totalsFor(fin, lancs, m) {
  const t = {};
  for (const g of GROUPS) t[g.k] = groupSum(fin, lancs, m, g);
  const ent = t.ent.val; const saida = t.fixo.val + t.vari.val + t.pont.val;
  const anyReal = GROUPS.some((g) => t[g.k].lines.some((l) => l.e.real != null));
  // cartão de crédito: gastos marcados como "cartao" formam a fatura do mês
  const cartaoLines = [...t.fixo.lines, ...t.vari.lines, ...t.pont.lines].filter((l) => l.f.pagamento === 'cartao').sort((a, b) => b.e.val - a.e.val);
  const cartao = cartaoLines.reduce((a, l) => a + l.e.val, 0);
  const fora = saida - cartao;
  return { g: t, ent, fixo: t.fixo.val, vari: t.vari.val, pont: t.pont.val, saida, sobra: ent - saida, real: anyReal, cartao, cartaoLines, fora, antes: ent - fora };
}

export function firstMonth(fin) {
  const ms = fin.filter((f) => f.status !== 'arquivado' && f.mes_inicio).map((f) => f.mes_inicio);
  return ms.length ? ms.sort()[0] : null;
}

export function finSeries(fin, lancs, year) {
  const start = firstMonth(fin);
  const months = monthsOf(year);
  const rows = [];
  let acum = 0;
  let cardAcum = 0; // saldos anteriores ao primeiro mês entram em `early`, mais abaixo
  let m = start;
  const saldos = fin.filter((f) => f.tipo === 'saldo_inicial' && f.status !== 'arquivado' && f.mes_inicio);
  // acumula de `start` até dezembro do ano pedido; antes de `start` não há dados
  const end = `${year}-12`;
  const byMonth = {};
  while (m && m <= end) {
    const tot = totalsFor(fin, lancs, m);
    const sal = saldos.filter((s) => s.mes_inicio === m).reduce((a, s) => a + (num(s.valor) || 0), 0);
    // saldo inicial anterior ao primeiro mês de lançamentos também entra
    acum += tot.sobra + sal;
    cardAcum += tot.cartao;
    byMonth[m] = { ...tot, acum, cardAcum, saldoMes: sal };
    m = addMonth(m, 1);
  }
  const early = saldos.filter((s) => start && s.mes_inicio < start).reduce((a, s) => a + (num(s.valor) || 0), 0);
  for (const k of Object.keys(byMonth)) { byMonth[k].acum += early; byMonth[k].semCartao = byMonth[k].acum + byMonth[k].cardAcum; }
  for (const mm of months) rows.push(byMonth[mm] ? { m: mm, has: true, ...byMonth[mm] } : { m: mm, has: false, ent: 0, saida: 0, fixo: 0, vari: 0, pont: 0, sobra: 0, acum: null, real: false, cartao: 0, semCartao: null });
  return rows;
}

export function topCats(fin, lancs, year, n = 6) {
  const sum = {};
  for (const m of monthsOf(year)) {
    for (const f of activeLines(fin, m).filter((x) => ['fixo', 'variavel', 'pontual'].includes(x.tipo))) {
      const e = eff(f, m, lancs);
      sum[f.descricao] = (sum[f.descricao] || 0) + e.val;
    }
  }
  return Object.entries(sum).map(([name, v]) => ({ name, v })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
}
