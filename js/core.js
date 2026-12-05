// Regras de negócio: ciclo do dia 20, competência, orçamento, projeção, patrimônio e análise.
import { SEED } from './seed.js';
import * as N from './nuvem.js';

const KEY = 'financas-moa-v1';

/** Atualiza dados salvos de versões anteriores sem perder lançamentos. */
function migrar(st) {
  if (!st.patrimonio) st.patrimonio = structuredClone(SEED.patrimonio);
  if ((st.versao || 1) < 2) {
    const ids = new Set(st.regras.map(r => r[0]));
    for (const r of SEED.regras) if (!ids.has(r[0])) st.regras.unshift(r);
    const seedItens = Object.fromEntries(SEED.items.map(i => [i.id, i]));
    for (const it of st.items) if (seedItens[it.id]?.divida) it.divida = true;
    st.versao = 2;
  }
  if (st.versao < 3) { st.categorias ??= []; st.versao = 3; }
  return st;
}
export function carregar() {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return migrar(JSON.parse(s));
  } catch { /* sem storage: usa a semente */ }
  return structuredClone(SEED);
}

// ---------- Armazenamento: navegador + arquivo no OneDrive (servidor.py, só no PC) + nuvem (Supabase) ----------
// O arquivo só existe quando o app é aberto pelo servidor.py nesta máquina.
export const temServidor = ['localhost', '127.0.0.1'].includes(location.hostname);
export const armazenamento = {
  status: 'local', erro: '', salvoEm: null, pronto: false,
  nuvem: N.ativa() ? (N.logado() ? 'ok' : 'deslogado') : 'off', nuvemErro: '',
  aoMudar: () => {},
  /** Chamado quando a nuvem tem uma versão mais nova que a deste aparelho: o app troca os dados na tela. */
  aoTrocar: () => {},
};
const setStatus = (status, erro = '') => { Object.assign(armazenamento, { status, erro }); armazenamento.aoMudar(); };
const setNuvem = (nuvem, nuvemErro = '') => { Object.assign(armazenamento, { nuvem, nuvemErro }); armazenamento.aoMudar(); };
const temDados = s => s.items.length > 0 || s.transactions.length > 0;
// Versão da nuvem em que os dados deste aparelho se baseiam (para não sobrescrever o que outro aparelho gravou).
const BASE = KEY + '-base-nuvem';
let baseNuvem = (() => { try { return localStorage.getItem(BASE); } catch { return null; } })();
// Junto com a versão, guarda quais lançamentos existiam nela: assim, num conflito, dá para saber
// o que foi lançado neste aparelho (e juntar) e o que foi apagado no outro (e não ressuscitar).
const setBase = (v, st) => {
  baseNuvem = v;
  try {
    if (!v) { localStorage.removeItem(BASE); localStorage.removeItem(BASE + '-ids'); return; }
    localStorage.setItem(BASE, v);
    localStorage.setItem(BASE + '-ids', JSON.stringify(st.transactions.map(t => t.id)));
  } catch { /* ignora */ }
};
const idsBase = () => { try { return new Set(JSON.parse(localStorage.getItem(BASE + '-ids')) || []); } catch { return new Set(); } };
const guardarLocal = st => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* ignora */ } };
const guardarAnterior = st => { try { localStorage.setItem(KEY + '-anterior', JSON.stringify(st)); } catch { /* ignora */ } };

let timerEnvio = null, timerNuvem = null;
async function enviar(st) {
  try {
    const r = await fetch('/api/dados', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(st) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || r.status);
    armazenamento.salvoEm = st.salvoEm; setStatus('arquivo');
  } catch (e) { setStatus('erro', String(e.message || e)); }
}
const erroNuvem = e => setNuvem(e.login ? 'deslogado' : 'erro', e.login ? '' : (e instanceof TypeError ? 'sem internet' : String(e.message || e)));
async function enviarNuvem(st) {
  if (armazenamento.nuvem === 'off' || !N.logado()) return;
  setNuvem('salvando');
  try {
    if (await N.gravar(st, baseNuvem)) { setBase(st.salvoEm, st); setNuvem('ok'); return; }
    // Outro aparelho gravou antes: a nuvem vale e esta mudança fica guardada como cópia.
    await puxarNuvem(st, true);
  } catch (e) { erroNuvem(e); }
}
/** Troca os dados deste aparelho pela versão da nuvem (guardando os daqui como cópia, se forem diferentes). */
function adotar(local, rem, conflito) {
  const remoto = migrar(rem.dados);
  if (temDados(local) && local.salvoEm !== rem.salvo_em) guardarAnterior(local);
  // Lançamentos feitos neste aparelho desde a última sincronização entram na versão da nuvem.
  let juntados = 0;
  if (conflito && baseNuvem) {
    const base = idsBase(), naNuvem = new Set(remoto.transactions.map(t => t.id));
    const novos = local.transactions.filter(t => !base.has(t.id) && !naNuvem.has(t.id));
    remoto.transactions.push(...novos); juntados = novos.length;
  }
  setBase(rem.salvo_em, rem.dados);
  if (juntados) salvar(remoto); // sobe a versão juntada (e grava o arquivo no PC)
  else {
    guardarLocal(remoto);
    if (armazenamento.status !== 'local') enviar(remoto); // no PC, o arquivo acompanha
  }
  armazenamento.aoTrocar(remoto, conflito && temDados(local), juntados);
  return remoto;
}
async function puxarNuvem(local, conflito = false) {
  const rem = await N.baixar();
  setNuvem('ok');
  if (!rem) { // nuvem vazia: sobe o que este aparelho tem (se tiver algo)
    if (!temDados(local)) return local;
    local.salvoEm ||= new Date().toISOString();
    setNuvem('salvando');
    if (await N.gravar(local, null)) { setBase(local.salvoEm, local); setNuvem('ok'); return local; }
    return puxarNuvem(local, conflito);
  }
  if (!conflito && baseNuvem === rem.salvo_em) {
    // Este aparelho está em cima da versão atual da nuvem: se mudou algo desde então, sobe.
    if (local.salvoEm && local.salvoEm > rem.salvo_em) await enviarNuvem(local);
    return local;
  }
  return adotar(local, rem, conflito);
}
/** Confere a nuvem de novo (ao voltar para o app, ao reconectar). Devolve os dados que valem. */
export async function sincronizarNuvem(st) {
  if (armazenamento.nuvem === 'off' || !N.logado()) return st;
  try { return await puxarNuvem(st); } catch (e) { erroNuvem(e); return st; }
}
export async function entrarNuvem(email, senha, st) {
  await N.entrar(email, senha);
  setNuvem('ok');
  return sincronizarNuvem(st);
}
/** Sai da nuvem. Fora do PC, apaga os dados deste aparelho (eles continuam na nuvem). */
export async function sairNuvem() {
  await N.sair(); setBase(null); setNuvem('deslogado');
  if (!temServidor) { try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-anterior'); } catch { /* ignora */ } return structuredClone(SEED); }
  return null;
}
export const emailNuvem = N.email;
/** Busca os lançamentos dos bancos (função "pluggy" no Supabase). */
export const buscarBancos = desde => N.funcao('pluggy', { desde });
export function copiaAnterior() { try { return JSON.parse(localStorage.getItem(KEY + '-anterior')); } catch { return null; } }

export function salvar(st) {
  st.salvoEm = new Date().toISOString();
  guardarLocal(st);
  if (armazenamento.status !== 'local') { // com servidor: grava o arquivo
    clearTimeout(timerEnvio);
    setStatus('salvando');
    timerEnvio = setTimeout(() => enviar(st), 400);
  }
  if (armazenamento.nuvem !== 'off' && N.logado()) {
    clearTimeout(timerNuvem);
    timerNuvem = setTimeout(() => enviarNuvem(st), 800);
  }
}
/** Ao abrir: junta navegador, arquivo (PC) e nuvem, ficando com o mais recente. */
export async function sincronizar(local) {
  const st = await sincronizarArquivo(local);
  armazenamento.pronto = true;
  return sincronizarNuvem(st);
}
async function sincronizarArquivo(local) {
  if (!temServidor) { setStatus('local'); return local; }
  let r;
  try { r = await fetch('/api/dados', { cache: 'no-store' }); } catch { setStatus('local'); return local; }
  if (r.status === 404) { // primeira vez com o servidor: sobe o que está no navegador
    if (!local.salvoEm) local.salvoEm = new Date().toISOString();
    setStatus('salvando'); await enviar(local); return local;
  }
  if (!r.ok) { setStatus('local'); return local; }
  const remoto = migrar(await r.json());
  // Versão antiga do app não marcava a hora: se o navegador tem algo que você lançou, ele vale.
  const alterado = s => s.transactions.some(t => t.origem !== 'planilha') || s.items.length !== SEED.items.length;
  const localVale = local.salvoEm ? (!remoto.salvoEm || local.salvoEm > remoto.salvoEm) : alterado(local);
  if (localVale) {
    if (!local.salvoEm) local.salvoEm = new Date().toISOString();
    setStatus('salvando'); await enviar(local); return local;
  }
  if (alterado(local)) guardarAnterior(local); // cópia de segurança
  guardarLocal(remoto);
  armazenamento.salvoEm = remoto.salvoEm; setStatus('arquivo');
  return remoto;
}
/** Volta aos dados da planilha (só no PC). A nova versão vai para o arquivo e para a nuvem. */
export function resetar() {
  const st = structuredClone(SEED);
  salvar(st);
  return st;
}

/**
 * Atualiza o app com a planilha nova sem apagar o que você lançou no app:
 * - valores orçados dos meses da planilha: a planilha vale;
 * - itens novos da planilha: entram; itens criados no app: ficam;
 * - realizado da planilha: entra só o que passa do que você já lançou no app (não duplica);
 * - saldos de patrimônio dos meses da planilha: a planilha vale.
 */
/**
 * "A planilha vale até a data de corte": o realizado até essa data passa a ser exatamente o da planilha.
 * - Lançamentos do app/bancos com data até o corte saem (a planilha já tem esses valores).
 *   Ficam: compras de outras pessoas (A receber) e compras parceladas (as parcelas futuras dependem delas).
 * - Depois do corte vale o que você lançar no app e o que vier dos bancos.
 * - Orçado e patrimônio: igual ao "juntar" (a planilha vale).
 */
export function previaCorte(st, corte) {
  const sai = st.transactions.filter(t => t.origem !== 'planilha' && t.data <= corte && !t.pessoa && !(t.parcelas > 1));
  const ficaParcelado = st.transactions.filter(t => t.origem !== 'planilha' && t.data <= corte && t.parcelas > 1);
  return { sai: sai.length, valorSai: sai.reduce((s, t) => s + t.valor, 0), parcelados: ficaParcelado.length };
}
export function substituirPlanilha(st, p, corte) {
  const prev = previaCorte(st, corte);
  st.transactions = st.transactions.filter(t => !(t.origem !== 'planilha' && t.data <= corte && !t.pessoa && !(t.parcelas > 1)));
  // O realizado da planilha é por mês (datado no dia 5). No mês do corte, ele cobre só até o corte:
  // data = o menor entre dia 5 e o corte (dias antes do 20, então o mês de competência não muda).
  p = { ...p, transactions: p.transactions.filter(t => t.data.slice(0, 7) <= corte.slice(0, 7)).map(t => (t.data > corte ? { ...t, data: corte } : t)) };
  // Lançamentos depois do corte somam por cima da planilha: ficam de fora da conta da "diferença".
  const depois = st.transactions.filter(t => t.origem !== 'planilha' && t.data > corte);
  st.transactions = st.transactions.filter(t => !(t.origem !== 'planilha' && t.data > corte));
  const r = mesclarPlanilha(st, p); // sem lançamentos do app até o corte, entra todo o realizado da planilha
  st.transactions.push(...depois);
  st.corte = corte;
  return { ...r, removidos: prev.sai, parcelados: prev.parcelados };
}

export function mesclarPlanilha(st, p) {
  const res = { itensNovos: 0, itensAtualizados: 0, lancPlanilha: 0, complementos: 0, mesesPatrimonio: 0 };
  const porId = Object.fromEntries(st.items.map(i => [i.id, i]));
  for (const pi of p.items) {
    const it = porId[pi.id];
    if (!it) { st.items.push(pi); porId[pi.id] = pi; res.itensNovos++; continue; }
    it.valores = { ...(it.valores || {}), ...pi.valores };
    for (const k of ['divida', 'cancelavel', 'atipico', 'reembolso']) if (pi[k] && it[k] == null) it[k] = pi[k];
    res.itensAtualizados++;
  }
  // Somas do que você lançou no app por item e mês (sem compras de outras pessoas)
  const dia = st.settings.diaCiclo;
  const manual = {};
  for (const t of movimentos({ ...st, transactions: st.transactions.filter(t => t.origem !== 'planilha') })) {
    if (t.pessoa) continue;
    const k = `${t.item}|${t.mes}`; manual[k] = (manual[k] || 0) + t.valor;
  }
  const novos = [];
  for (const t of p.transactions) {
    const mes = competencia(t.data, dia, t.tipo);
    const ja = manual[`${t.item}|${mes}`] || 0;
    const resto = Math.round((t.valor - ja) * 100) / 100;
    if (resto <= 0.5) continue;
    if (ja > 0) { res.complementos++; novos.push({ ...t, valor: resto, desc: t.desc + ' (diferença da planilha)' }); }
    else { res.lancPlanilha++; novos.push(t); }
  }
  st.transactions = [...st.transactions.filter(t => t.origem !== 'planilha'), ...novos];
  if (p.patrimonio) {
    const ids = new Set(st.patrimonio.contas.map(c => c.id));
    for (const c of p.patrimonio.contas) if (!ids.has(c.id)) st.patrimonio.contas.push(c);
    for (const [m, snap] of Object.entries(p.patrimonio.saldos)) {
      st.patrimonio.saldos[m] = { ...(st.patrimonio.saldos[m] || {}), ...snap }; res.mesesPatrimonio++;
    }
  }
  st.planilha = { arquivo: p.arquivo, modificado: p.modificado, importadoEm: new Date().toISOString() };
  return res;
}

// ---------- Meses ----------
export const pad = n => String(n).padStart(2, '0');
export function addMeses(m, n) {
  let [y, mm] = m.split('-').map(Number);
  mm += n;
  y += Math.floor((mm - 1) / 12);
  mm = ((mm - 1) % 12 + 12) % 12 + 1;
  return `${y}-${pad(mm)}`;
}
const NOMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto',
  'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const nomeMes = m => `${NOMES[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
export const nomeMesCurto = m => `${NOMES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}`;
export const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/**
 * Mês do orçamento a que um lançamento pertence.
 * - Gastos e investimentos: o mês do calendário (25/11 = Novembro).
 * - Entradas a partir do dia do salário (20): pagam o mês seguinte (salário de 20/11 = Dezembro).
 *   Entradas antes do dia 20 (ex.: aluguel no dia 10) ficam no próprio mês.
 */
export function competencia(data, dia, tipo) {
  const [y, m, d] = data.split('-').map(Number);
  const base = `${y}-${pad(m)}`;
  return tipo === 'renda' && dia > 1 && d >= dia ? addMeses(base, 1) : base;
}
/** O mês do orçamento é o mês do calendário (dia 1 ao último dia). */
export function ciclo(mes) {
  const [y, m] = mes.split('-').map(Number);
  return { ini: new Date(y, m - 1, 1), fim: new Date(y, m, 0) };
}
/** Uma data que cai dentro do ciclo do mês: hoje, se for o mês atual. */
export function dataNoMes(st, mes) {
  return mes === mesAtual(st) ? hojeISO() : `${mes}-01`;
}
/** Fração do ciclo já decorrida (0..1). */
export function ritmo(mes) {
  const { ini, fim } = ciclo(mes);
  const hoje = new Date(); hoje.setHours(12);
  const total = Math.round((fim - ini) / 864e5) + 1;
  const passado = Math.floor((hoje - ini) / 864e5) + 1;
  return { frac: Math.min(1, Math.max(0, passado / total)), dia: Math.max(0, Math.min(total, passado)), total, restantes: Math.max(1, total - passado + 1) };
}

// ---------- Orçamento ----------
export function valorItem(it, m, opts = {}) {
  if (opts.semAtipico && it.atipico) return 0;
  if (opts.cancelar && opts.cancelar[it.id] && m >= opts.cancelar[it.id]) return 0;
  if (it.valores && it.valores[m] != null) return it.valores[m];
  if (it.base != null && it.inicio && m >= it.inicio && (!it.fim || m <= it.fim)) return it.base;
  return 0;
}

/** Expande os lançamentos em "movimentos" por mês do orçamento (parcelas viram vários). */
export function movimentos(st) {
  const dia = st.settings.diaCiclo;
  const out = [];
  for (const t of st.transactions) {
    const n = t.forma === 'parcelado' ? Math.max(1, +t.parcelas || 1) : 1;
    if (n > 1) {
      // Parcelado: 1ª parcela no mês escolhido (mesOrc) ou, se não escolheu, no mês seguinte à compra.
      const primeira = t.mesOrc || addMeses(competencia(t.data, dia, t.tipo), 1);
      for (let k = 0; k < n; k++) out.push({ ...t, mes: addMeses(primeira, k), valor: t.valor / n, parcela: `${k + 1}/${n}` });
    } else out.push({ ...t, mes: t.mesOrc || competencia(t.data, dia, t.tipo) }); // mesOrc: mês escolhido à mão
  }
  return out;
}

// ---------- Cartões de crédito (para bater com a fatura) ----------
export const CARTOES = ['Nubank', 'C6', 'Itaú'];
export const ehCredito = t => t.forma === 'credito' || t.forma === 'parcelado';
export const cfgCartao = (st, c) => st.settings.cartoes?.[c] || {};
/** Mês do vencimento da fatura em que cai uma compra. Compra no dia do fechamento ou depois vai para a fatura seguinte. */
export function mesFatura(data, cfg) {
  const [y, m, d] = data.split('-').map(Number);
  const ym = `${y}-${pad(m)}`;
  const f = +cfg.fecha || 0, v = +cfg.vence || 0;
  if (!f) return addMeses(ym, 1); // sem fechamento informado: compras do mês pagas no mês seguinte
  const fecha = d < f ? ym : addMeses(ym, 1);
  return v > f ? fecha : addMeses(fecha, 1);
}
/** Período de compras da fatura que vence no mês (datas ISO, inclusive). */
export function periodoFatura(mes, cfg) {
  const f = +cfg.fecha || 0, v = +cfg.vence || 0;
  const iso = (ym, d) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10); };
  if (!f) { const ant = addMeses(mes, -1); return { de: iso(ant, 1), ate: iso(mes, 0) }; }
  const fecha = v > f ? mes : addMeses(mes, -1);
  return { de: iso(addMeses(fecha, -1), f), ate: iso(fecha, f - 1) };
}
/** Lançamentos de um cartão na fatura que vence no mês: compras à vista, cada parcela no seu mês e estornos (negativos). */
export function fatura(st, cartao, mes) {
  const cfg = cfgCartao(st, cartao);
  const linhas = [];
  for (const t of st.transactions) {
    if (t.conta !== cartao || t.origem === 'planilha' || !ehCredito(t) || !t.data || t.tipo === 'investimento') continue;
    const sinal = t.tipo === 'renda' ? -1 : 1;
    const n = t.forma === 'parcelado' ? Math.max(1, +t.parcelas || 1) : 1;
    const m0 = mesFatura(t.data, cfg);
    for (let k = 0; k < n; k++) {
      if (addMeses(m0, k) === mes) linhas.push({ ...t, valor: sinal * t.valor / n, parcela: n > 1 ? `${k + 1}/${n}` : '' });
    }
  }
  linhas.sort((a, b) => (a.data + a.id).localeCompare(b.data + b.id));
  return { linhas, total: linhas.reduce((s, l) => s + l.valor, 0), cfg, periodo: periodoFatura(mes, cfg) };
}

export function mesAtual() { return hojeISO().slice(0, 7); }

const TIPO_LANC = { renda: 'renda', investimento: 'investimento', fixo: 'despesa', variavel: 'despesa' };

/**
 * Resumo de um mês, no formato da planilha:
 * linhas.renda / linhas.investimento / linhas.fixo / linhas.variavel com orçado x realizado,
 * mais a visão por categoria e a sobra.
 */
export function resumoMes(st, m, opts = {}, movs = movimentos(st)) {
  const atual = mesAtual(st);
  const passado = m < atual;
  const porId = {};
  const linha = (it, tipo) => (porId[it ? it.id : '_sem_' + tipo] ??= {
    id: it ? it.id : '_sem_' + tipo, nome: it ? it.nome : 'Sem item definido', tipo: it ? it.tipo : tipo,
    categoria: it ? it.categoria : 'Outros', orcado: 0, gasto: 0, atipico: !!it?.atipico, divida: !!it?.divida, n: 0,
  });
  for (const it of st.items) {
    const v = valorItem(it, m, opts);
    if (v) linha(it).orcado += v;
  }
  const itensPorId = Object.fromEntries(st.items.map(i => [i.id, i]));
  let parcelasCartao = 0;
  const lanc = [];
  for (const t of movs) {
    if (t.mes !== m) continue;
    lanc.push(t);
    if (t.pessoa) continue; // compra de outra pessoa: não pesa no seu orçamento
    if (opts.semAtipico && t.atipico) continue;
    let it = itensPorId[t.item];
    if (it && TIPO_LANC[it.tipo] !== t.tipo) it = null;
    const l = linha(it, t.tipo === 'despesa' ? 'variavel' : t.tipo);
    l.gasto += t.valor; l.n++;
    if (t.parcela && t.tipo === 'despesa') parcelasCartao += t.valor;
  }
  const linhas = { renda: [], investimento: [], fixo: [], variavel: [] };
  for (const l of Object.values(porId)) (linhas[l.tipo] ?? linhas.variavel).push(l);
  for (const k in linhas) linhas[k].sort((a, b) => Math.max(b.orcado, b.gasto) - Math.max(a.orcado, a.gasto));

  const soma = (arr, k) => arr.reduce((s, l) => s + l[k], 0);
  const comp = arr => arr.reduce((s, l) => s + (passado ? l.gasto : Math.max(l.orcado, l.gasto)), 0);
  const tot = {};
  for (const k in linhas) tot[k] = { orcado: soma(linhas[k], 'orcado'), real: soma(linhas[k], 'gasto'), comp: comp(linhas[k]) };

  const cats = {};
  for (const l of [...linhas.fixo, ...linhas.variavel]) {
    const c = (cats[l.categoria] ??= { nome: l.categoria, orcado: 0, gasto: 0, itens: [] });
    c.orcado += l.orcado; c.gasto += l.gasto; c.itens.push(l);
  }
  const renda = passado ? tot.renda.real : Math.max(tot.renda.orcado, tot.renda.real);
  const invest = passado ? tot.investimento.real : Math.max(tot.investimento.orcado, tot.investimento.real);
  const comprometido = tot.fixo.comp + tot.variavel.comp;
  return {
    mes: m, passado, atual: m === atual, linhas, tot,
    cats: Object.values(cats).sort((a, b) => b.orcado + b.gasto - a.orcado - a.gasto),
    rendaPrev: tot.renda.orcado, rendaReal: tot.renda.real, renda,
    investPrev: tot.investimento.orcado, investReal: tot.investimento.real, invest,
    fixos: tot.fixo.orcado, variaveis: tot.variavel.orcado,
    orcado: tot.fixo.orcado + tot.variavel.orcado, gasto: tot.fixo.real + tot.variavel.real,
    comprometido, parcelasCartao, sobra: renda - comprometido - invest, lanc,
  };
}

/** Onde segurar no mês atual: itens variáveis gastando acima do ritmo. */
export function dicasMes(st, r) {
  if (!r.atual) return null;
  const rit = ritmo(r.mes);
  const alertas = [];
  for (const l of r.linhas.variavel) {
    if (l.orcado <= 0 && l.gasto > 0) { alertas.push({ ...l, msg: `fora do orçamento: ${l.gasto}`, peso: l.gasto, tipoAlerta: 'fora' }); continue; }
    if (l.orcado <= 0) continue;
    const esperado = l.orcado * rit.frac;
    if (l.gasto > l.orcado) alertas.push({ ...l, peso: l.gasto - l.orcado + 1000, tipoAlerta: 'estourou', resta: 0 });
    else if (l.gasto > esperado * 1.1 && l.gasto > 50) alertas.push({ ...l, peso: l.gasto - esperado, tipoAlerta: 'ritmo', resta: l.orcado - l.gasto, porDia: (l.orcado - l.gasto) / rit.restantes });
  }
  alertas.sort((a, b) => b.peso - a.peso);
  // Projeção: no ritmo atual, quanto os variáveis vão somar até o fim do ciclo
  const gastoVar = r.tot.variavel.real;
  const projVar = rit.frac > 0.05 ? Math.max(gastoVar, gastoVar / rit.frac) : r.tot.variavel.orcado;
  const sobraRitmo = r.renda - Math.max(r.tot.fixo.orcado, r.tot.fixo.real) - projVar - r.invest;
  return { rit, alertas: alertas.slice(0, 4), projVar, sobraRitmo };
}

/**
 * Caixa: saldo em conta informado + o que ainda falta entrar/sair em cada mês.
 * O que já foi lançado (ex.: salário de 20/11 para Dezembro) já está no saldo, então só conta o que falta.
 */
export function projecaoCaixa(st, n = 12, opts = {}) {
  const ini = mesAtual();
  const proj = projecao(st, ini, n, opts);
  const cx = st.caixa;
  let atual = null, depois = 0, nDepois = 0;
  if (cx && cx.valor != null) {
    // Lançamentos com data depois da data do saldo ainda não estavam nele
    for (const t of st.transactions) {
      if (t.origem === 'planilha' || t.pessoa || !t.data || t.data <= cx.data || t.forma === 'parcelado') continue;
      depois += t.tipo === 'renda' ? t.valor : -t.valor; nDepois++;
    }
    atual = cx.valor + depois;
  }
  let saldo = atual;
  const meses = proj.map(p => {
    const falta = l => Math.max(0, l.orcado - l.gasto);
    const entra = p.linhas.renda.reduce((s, l) => s + falta(l), 0);
    // Parcelas de meses futuros já lançadas ainda não saíram da conta
    const parcFuturas = p.mes > ini ? p.lanc.filter(t => t.parcela && t.tipo === 'despesa' && !t.pessoa).reduce((s, t) => s + t.valor, 0) : 0;
    const sai = [...p.linhas.fixo, ...p.linhas.variavel].reduce((s, l) => s + falta(l), 0) + parcFuturas
      + p.linhas.investimento.reduce((s, l) => s + falta(l), 0);
    const mov = entra - sai;
    if (saldo != null) saldo += mov;
    return { ...p, entra, sai, mov, caixaFim: saldo };
  });
  return { atual, depois, nDepois, meses };
}

export function projecao(st, de, n, opts) {
  const movs = movimentos(st);
  return Array.from({ length: n }, (_, k) => resumoMes(st, addMeses(de, k), opts, movs));
}

/** Itens que terminam: a partir de quando a sobra aumenta. */
export function alivios(st, de, ate) {
  const out = [];
  for (const it of st.items) {
    if (it.tipo === 'renda' || it.tipo === 'investimento' || !it.fim || it.base == null) continue;
    const livre = addMeses(it.fim, 1);
    if (livre >= de && livre <= ate) out.push({ mes: livre, id: it.id, nome: it.nome, valor: it.base });
  }
  for (const it of st.items) {
    if (it.tipo !== 'fixo' || it.base != null || !it.valores) continue;
    const meses = Object.keys(it.valores).sort();
    const ult = meses[meses.length - 1];
    if (meses.length >= 2 && ult >= de) {
      const livre = addMeses(ult, 1);
      if (livre <= ate) out.push({ mes: livre, id: it.id, nome: it.nome, valor: it.valores[ult] });
    }
  }
  return out.sort((a, b) => a.mes.localeCompare(b.mes));
}

// ---------- Patrimônio ----------
export const TIPOS_CONTA = { investimento: 'Investimentos', reserva: 'Reservas', previdencia: 'Previdência', bem: 'Bens' };

/** Saldo de uma conta no mês: último valor informado até ali (0 = encerrada). */
export function saldoConta(st, id, m) {
  let best = null;
  for (const mm of Object.keys(st.patrimonio.saldos)) {
    const v = st.patrimonio.saldos[mm][id];
    if (mm <= m && v != null && (!best || mm > best)) best = mm;
  }
  return best ? { valor: st.patrimonio.saldos[best][id], mes: best, desatualizado: best !== m } : { valor: 0, mes: null, desatualizado: false };
}

/** Saldo devedor das contas marcadas como dívida (parcelas restantes a partir do mês). */
export function dividas(st, m) {
  const out = [];
  for (const it of st.items) {
    if (!it.divida) continue;
    let total = 0, n = 0, ultimo = null, mensal = 0;
    for (let mm = m, k = 0; k < 120; mm = addMeses(mm, 1), k++) {
      const v = valorItem(it, mm);
      if (v) { total += v; n++; ultimo = mm; mensal ||= v; }
      else if (mm > (it.fim || '') && !Object.keys(it.valores || {}).some(x => x > mm)) break;
    }
    if (total) out.push({ id: it.id, nome: it.nome, total, parcelas: n, ate: ultimo, mensal });
  }
  return out.sort((a, b) => b.total - a.total);
}

export function patrimonioMes(st, m) {
  const contas = st.patrimonio.contas.map(c => ({ ...c, ...saldoConta(st, c.id, m) }));
  const porTipo = {};
  for (const c of contas) porTipo[c.tipo] = (porTipo[c.tipo] || 0) + c.valor;
  const previdencia = porTipo.previdencia || 0;
  const resgatavel = (porTipo.investimento || 0) + (porTipo.reserva || 0); // o que dá para usar (sem previdência)
  const investido = resgatavel + previdencia;
  const bens = porTipo.bem || 0;
  const divs = dividas(st, m);
  const divida = divs.reduce((s, d) => s + d.total, 0);
  return { mes: m, contas, porTipo, investido, resgatavel, previdencia, bens, divs, divida, liquido: investido + bens - divida };
}

/** Evolução mês a mês dos investimentos, com aportes lançados e variação. */
export function evolucaoPatrimonio(st) {
  const atual = mesAtual(st);
  const meses = [...new Set([...Object.keys(st.patrimonio.saldos), atual])].filter(m => m <= atual).sort();
  const movs = movimentos(st);
  let ant = null;
  return meses.map(m => {
    const p = patrimonioMes(st, m);
    const doMes = movs.filter(t => t.mes === m && t.tipo === 'investimento');
    const aportes = doMes.reduce((s, t) => s + t.valor, 0);
    const aportesResg = doMes.filter(t => !/previd/i.test(t.item || '')).reduce((s, t) => s + t.valor, 0);
    const variacao = ant ? p.investido - ant.investido : 0;
    const r = { mes: m, investido: p.investido, resgatavel: p.resgatavel, previdencia: p.previdencia, bens: p.bens, total: p.investido + p.bens, aportes, aportesResg, variacao,
      varResg: ant ? p.resgatavel - ant.resgatavel : 0, outros: ant ? variacao - aportes : 0 };
    ant = p;
    return r;
  });
}

// ---------- Análise ----------
export function analise(st) {
  const atual = mesAtual(st);
  const movs = movimentos(st);
  const meses = [...new Set(movs.filter(t => t.mes < atual).map(t => t.mes))].sort().slice(-8);
  const opts = { semAtipico: true };
  const res = meses.map(m => resumoMes(st, m, opts, movs));
  const porCat = {}, porItem = {};
  for (const r of res) {
    for (const c of r.cats) {
      const p = (porCat[c.nome] ??= { nome: c.nome, gasto: 0, orcado: 0, estouros: 0, excesso: 0 });
      p.gasto += c.gasto; p.orcado += c.orcado;
      if (c.orcado > 0 && c.gasto > c.orcado * 1.02) p.estouros++;
      p.excesso += Math.max(0, c.gasto - c.orcado);
    }
    for (const l of r.linhas.variavel) {
      const p = (porItem[l.id] ??= { id: l.id, nome: l.nome, gasto: 0, orcado: 0, estouros: 0, excesso: 0 });
      p.gasto += l.gasto; p.orcado += l.orcado;
      if (l.orcado > 0 && l.gasto > l.orcado * 1.02) p.estouros++;
      p.excesso += Math.max(0, l.gasto - l.orcado);
    }
  }
  const N = meses.length || 1;
  const norm = o => Object.values(o).map(p => ({ ...p, gasto: p.gasto / N, orcado: p.orcado / N, excesso: p.excesso / N }))
    .filter(p => p.gasto > 0 || p.orcado > 0).sort((a, b) => b.gasto - a.gasto);
  const cats = norm(porCat);
  const viloes = norm(porItem).filter(p => p.excesso > 15).sort((a, b) => b.excesso - a.excesso);
  const media = k => res.reduce((s, r) => s + r[k], 0) / N;
  const rendaMedia = media('rendaReal'), gastoMedio = media('gasto'), investMedio = media('investReal');
  const fixoMedio = res.reduce((s, r) => s + r.tot.fixo.real, 0) / N;
  const varMedio = res.reduce((s, r) => s + r.tot.variavel.real, 0) / N;

  const ref = resumoMes(st, addMeses(atual, 3), {}, movs);
  const meta = st.settings.metaInvest * ref.rendaPrev;
  const excessoMedio = cats.reduce((s, c) => s + c.excesso, 0);
  const falta = Math.max(0, meta - ref.investPrev - Math.max(0, ref.sobra - excessoMedio));

  const alavancas = [];
  if (excessoMedio > 0) alavancas.push({ nome: 'Respeitar o orçado nos itens que estouram', valor: excessoMedio, det: viloes.slice(0, 5).map(c => c.nome).join(', ') });
  for (const it of st.items) if (it.cancelavel) {
    const v = valorItem(it, ref.mes); if (v) alavancas.push({ nome: `Cancelar ${it.nome.toLowerCase()}`, valor: v, det: it.obs || '' });
  }
  const assin = st.items.filter(i => /netflix|youtube|games|google/i.test(i.id) && valorItem(i, ref.mes));
  const vAssin = assin.reduce((s, i) => s + valorItem(i, ref.mes), 0);
  if (vAssin) alavancas.push({ nome: 'Revisar assinaturas', valor: vAssin, det: assin.map(i => i.nome).join(', ') });
  const corte = ['supermercado', 'lazer', 'lazer-com-filhos', 'combustivel'].map(id => st.items.find(i => i.id === id)).filter(Boolean);
  const vCorte = corte.reduce((s, i) => s + 0.1 * valorItem(i, ref.mes), 0);
  if (vCorte) alavancas.push({ nome: 'Cortar 10% em mercado, lazer e combustível', valor: vCorte, det: corte.map(i => i.nome).join(', ') });

  return { meses, res, cats, viloes, rendaMedia, gastoMedio, investMedio, fixoMedio, varMedio, gapMedio: media('sobra'), ref, meta, excessoMedio, falta, alavancas };
}

// ---------- Categorização automática ----------
export function sugerirItem(st, desc) {
  const d = ' ' + desc.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + ' ';
  for (const [re, item] of st.regras) if (new RegExp(re, 'i').test(d)) return item;
  const prev = [...st.transactions].reverse().find(t => t.origem !== 'planilha' && t.desc.toLowerCase() === desc.toLowerCase() && t.item);
  return prev ? prev.item : '';
}

/** Itens mais usados nos lançamentos recentes (atalhos do lançamento rápido). */
export function itensFrequentes(st, n = 8) {
  const cont = {};
  for (const t of st.transactions.slice(-200)) if (t.item && t.tipo === 'despesa' && t.origem !== 'planilha') cont[t.item] = (cont[t.item] || 0) + 1;
  const base = ['supermercado', 'combustivel', 'lazer', 'lazer-com-filhos', 'vestuario', 'presentes-vestuario-filhos', 'coisas-casa', 'suplementacao-temperos-aveias-chas'];
  const ids = [...Object.keys(cont).sort((a, b) => cont[b] - cont[a]), ...base];
  return [...new Set(ids)].map(id => st.items.find(i => i.id === id)).filter(Boolean).slice(0, n);
}

export const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const uid = () => Math.random().toString(36).slice(2, 10);
