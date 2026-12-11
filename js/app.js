import * as C from './core.js';
import { lerOFX, lerCSV, deBancos, contaDoBanco } from './importar.js';

let st = C.carregar();
const ui = {
  mes: C.mesAtual(st), aberto: {}, semAtipico: false, cancelar: {}, imp: null,
  impOpts: { conta: 'Nubank', forma: 'credito', cartao: true }, sub: 'orcamento', sheet: null,
  sim: {}, orcModo: 'lista',
};

const $ = s => document.querySelector(s);
const R = v => (v < -0.5 ? '−' : '') + 'R$ ' + Math.round(Math.abs(v)).toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtD = d => `${C.pad(d.getDate())}/${C.pad(d.getMonth() + 1)}`;
const fmtISO = s => s.split('-').reverse().slice(0, 2).join('/');
const pct = v => `${Math.round(v * 100)}%`;
const salvar = () => C.salvar(st);
const CONTAS = ['Nubank', 'Nubank Empresas', 'C6', 'Itaú', 'XP', 'Dinheiro'];
const PESSOAS = ['Mãe', 'Thayse', 'Pai', 'Outra'];
const TIPO_LANC = { renda: 'renda', investimento: 'investimento', fixo: 'despesa', variavel: 'despesa' };
const itemPorId = id => st.items.find(i => i.id === id);

// Ícones e cores por categoria (e por item, quando faz sentido)
const CAT = {
  'Crianças': ['🧸', '#f472b6'], 'Moradia': ['🏠', '#60a5fa'], 'Alimentação': ['🛒', '#34d399'], 'Transporte': ['🚗', '#fbbf24'],
  'Lazer': ['🎉', '#a78bfa'], 'Conforto': ['📱', '#22d3ee'], 'Saúde': ['💪', '#4ade80'], 'Conhecimento': ['📚', '#818cf8'],
  'Vestuário': ['👕', '#fb923c'], 'Dívidas': ['💳', '#f87171'], 'Impostos': ['🧾', '#94a3b8'], 'Pet': ['🐾', '#d6a35c'],
  'Doação': ['🤝', '#2dd4bf'], 'Viagem': ['✈️', '#38bdf8'], 'Renda': ['💰', '#34d399'], 'Investimento': ['📈', '#8b5cf6'], 'Outros': ['📦', '#64748b'],
};
const ICON_ITEM = {
  supermercado: '🛒', combustivel: '⛽', lazer: '🍿', 'lazer-com-filhos': '🎠', vestuario: '👕', 'presentes-vestuario-filhos': '🎁',
  'coisas-casa': '🛋️', 'suplementacao-temperos-aveias-chas': '💊', aluguel: '🏠', pensao: '👨‍👧‍👦', 'iptu-agua-e-luz': '💡',
  'financiamento-carro-pai': '🚙', consorcio: '🚘', netflix: '🎬', 'youtube-music': '🎵', 'games-pass': '🎮', 'celular-vivo': '📱',
  'corte-de-cabelo': '💈', 'atividade-fisica': '🏋️', 'das-mei': '🧾', doacao: '🤝', trabalho: '💼', 'aluguel-recebido': '🏘️',
  previdencia: '🛡️', 'reserva-de-emergencia': '🏦', mentoria: '🎯', 'gasto-com-pet-racao-areia-itens': '🐾', 'plano-de-odonto': '🦷',
};
const PALETA = ['#f472b6', '#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#22d3ee', '#fb923c', '#f87171', '#2dd4bf', '#818cf8'];
/** Ícone e cor da categoria: as que você criou/editou no app valem primeiro. */
function infoCat(nome) {
  const custom = (st.categorias || []).find(c => c.nome === nome);
  const base = CAT[nome];
  const h = [...String(nome)].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  return [custom?.icone || base?.[0] || '🏷️', custom?.cor || base?.[1] || PALETA[h % PALETA.length]];
}
const corCat = c => infoCat(c)[1];
const iconeDe = l => ICON_ITEM[l.id] || infoCat(l.categoria)[0];
const ic = (l, peq) => `<span class="ic ${peq ? 'peq' : ''}" style="--c:${corCat(l.categoria)}" aria-hidden="true">${iconeDe(l)}</span>`;

/** Gráfico de rosca (SVG) por categoria. */
function rosca(partes, centro, sub) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  const r = 52, circ = 2 * Math.PI * r;
  let off = 0;
  const arcos = partes.map(p => {
    const len = p.valor / total * circ;
    const a = `<circle r="${r}" cx="75" cy="75" fill="none" stroke="${p.cor}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 1.5)} ${circ}" stroke-dashoffset="${-off}" transform="rotate(-90 75 75)"><title>${esc(p.nome)}: ${R(p.valor)}</title></circle>`;
    off += len; return a;
  }).join('');
  const leg = partes.map(p => `<div class="linha"><span><i style="background:${p.cor}"></i>${esc(p.nome)}</span><span>${R(p.valor)} <small>${pct(p.valor / total)}</small></span></div>`).join('');
  return `<div class="rosca-box"><svg class="rosca" viewBox="0 0 150 150" role="img" aria-label="Gastos por categoria">
    <circle r="${r}" cx="75" cy="75" fill="none" stroke="var(--trilho)" stroke-width="20"/>${arcos}
    <text x="75" y="72" text-anchor="middle" font-size="15" font-weight="700">${esc(centro)}</text>
    <text x="75" y="90" text-anchor="middle" font-size="9" fill="var(--sub)" style="fill:var(--sub)">${esc(sub)}</text></svg>
    <div class="legenda-cat">${leg}</div></div>`;
}
const partesCat = cats => cats.filter(c => c.gasto > 0).sort((a, b) => b.gasto - a.gasto).map(c => ({ nome: c.nome, valor: c.gasto, cor: corCat(c.nome) }));

function barra(gasto, orcado, frac) {
  const p = orcado > 0 ? gasto / orcado : (gasto > 0 ? 1.01 : 0);
  const cls = p > 1 ? 'ruim' : p >= 0.8 ? 'alerta' : 'ok';
  const marca = frac != null ? `<i class="ritmo" style="left:${frac * 100}%" title="Onde o gasto deveria estar hoje"></i>` : '';
  return `<div class="barra ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><b style="width:${Math.min(100, p * 100)}%"></b>${marca}</div>`;
}
function subCiclo() {
  const dia = st.settings.diaCiclo;
  const c = C.ciclo(ui.mes);
  const atual = ui.mes === C.mesAtual(st);
  const r = atual ? C.ritmo(ui.mes) : null;
  const sal = C.addMeses(ui.mes, -1);
  return `Gastos de ${fmtD(c.ini)} a ${fmtD(c.fim)} · salário de ${C.pad(dia)}/${sal.slice(5)}${r ? ` · dia ${r.dia} de ${r.total}` : ''}${atual ? ' · <span class="tag">mês atual</span>' : ''}`;
}
const navMes = () => `
  <div class="navmes">
    <button class="icone" data-act="mes" data-d="-1" aria-label="Mês anterior">‹</button>
    <div><h1>${C.nomeMes(ui.mes)}</h1><small>${subCiclo()}</small></div>
    <button class="icone" data-act="mes" data-d="1" aria-label="Próximo mês">›</button>
  </div>`;
const sel = (name, opts, v, extra = '') => `<select name="${name}" ${extra}>${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const arr2obj = a => Object.fromEntries(a.map(x => [x, x]));
const categorias = () => [...new Set([...st.items.filter(i => i.tipo === 'fixo' || i.tipo === 'variavel').map(i => i.categoria), ...(st.categorias || []).map(c => c.nome)])].sort((a, b) => a.localeCompare(b));
function registrarCategoria(nome, icone, cor) {
  if (!nome) return;
  st.categorias ??= [];
  const c = st.categorias.find(c => c.nome === nome);
  if (c) { if (icone) c.icone = icone; if (cor) c.cor = cor; return; }
  if (!icone && !cor && CAT[nome]) return;
  const [i, k] = infoCat(nome);
  st.categorias.push({ nome, icone: icone || i, cor: cor || k });
}
/** Campo de categoria: lista das existentes + "Nova categoria…" que abre um campo de texto. */
const campoCategoria = (name, valor, extra = '') => `<select name="${name}" data-cat-sel ${extra}>
  ${valor && !categorias().includes(valor) ? `<option value="${esc(valor)}" selected>${esc(valor)} (nova)</option>` : ''}
  ${categorias().map(c => `<option value="${esc(c)}" ${c === valor ? 'selected' : ''}>${infoCat(c)[0]} ${esc(c)}</option>`).join('')}
  <option value="__nova">＋ Nova categoria…</option></select>
  <input name="${name}Nova" class="oculto-total" placeholder="Nome da nova categoria" data-cat-nova>`;

/** <option>s de itens, separados em Custos fixos / Custos variáveis como na planilha. */
function opcoesItens(tipo, selId, mes = ui.mes, comNovo = false) {
  const vivo = it => it.id === selId || it.base != null || [-1, 0, 1, 2].some(k => C.valorItem(it, C.addMeses(mes, k)) > 0);
  const grupos = tipo === 'despesa' ? [['variavel', 'Custos variáveis'], ['fixo', 'Custos fixos']] : [[tipo, tipo === 'renda' ? 'Entradas' : 'Investimentos']];
  let h = `<option value="">— escolher —</option>`;
  for (const [t, label] of grupos) {
    const its = st.items.filter(i => i.tipo === t && vivo(i)).sort((a, b) => a.nome.localeCompare(b.nome));
    h += `<optgroup label="${label}">${its.map(i => `<option value="${i.id}" ${i.id === selId ? 'selected' : ''}>${esc(i.nome)}${t === 'fixo' || t === 'variavel' ? ' · ' + esc(i.categoria) : ''}</option>`).join('')}</optgroup>`;
  }
  if (comNovo) h += `<option value="__novo" ${selId === '__novo' ? 'selected' : ''}>＋ Criar item novo…</option>`;
  return h;
}

// ================= Fechamento do mês =================
/** Item de investimento para onde vai a sobra (reserva de emergência, se existir). */
function itemDaSobra() {
  const invs = st.items.filter(i => i.tipo === 'investimento');
  return invs.find(i => i.id === st.settings.itemSobra) || invs.find(i => /reserva/i.test(i.id + i.nome)) || invs[0];
}
function cardFechamento(r) {
  const m = r.mes, fe = st.fechamentos?.[m];
  const metaPct = st.settings.metaInvest;
  const pInv = r.rendaReal ? r.investReal / r.rendaReal : 0;
  const custos = [...r.linhas.fixo, ...r.linhas.variavel];
  const estouros = custos.filter(l => l.gasto - l.orcado > 0.5).sort((a, b) => (b.gasto - b.orcado) - (a.gasto - a.orcado)).slice(0, 3);
  const economias = custos.filter(l => l.orcado - l.gasto > 0.5).sort((a, b) => (b.orcado - b.gasto) - (a.orcado - a.gasto)).slice(0, 3);
  const lista = (arr, f) => arr.map(l => `<div class="linha"><span>${esc(l.nome)}</span><span>${f(l)}</span></div>`).join('');
  const sobra = Math.round(r.sobra * 100) / 100;
  const it = itemDaSobra();
  const acoes = fe
    ? `<p class="pos">✓ Mês fechado em ${new Date(fe.em).toLocaleDateString('pt-BR')}${fe.investiuSobra ? ` · sobra de ${R(fe.investiuSobra)} investida` : ''}.</p>
       <button class="link" data-act="mes-reabrir" data-id="${m}">Reabrir o mês</button>`
    : `${sobra > 0.5 && it ? `<button class="primario" data-act="investir-sobra" data-id="${m}" data-v="${sobra}">Investir a sobra: ${R(sobra)} em ${esc(it.nome)}</button>` : ''}
       ${sobra < -0.5 ? `<p class="neg">O mês fechou ${R(sobra)}: o que faltou saiu do caixa ou da reserva.</p>` : ''}
       <button data-act="mes-fechar" data-id="${m}">${sobra > 0.5 ? 'Fechar sem investir a sobra' : 'Fechar o mês'}</button>`;
  return `<section class="card fechamento"><h2>Fechamento de ${C.nomeMes(m)}</h2>
    <div class="conta">
      <div class="linha"><span>Renda recebida</span><b>${R(r.rendaReal)}</b> </div>
      <div class="linha"><span>− Custos fixos <small>(orçado ${R(r.tot.fixo.orcado)})</small></span><span>${R(r.tot.fixo.real)}</span></div>
      <div class="linha"><span>− Custos variáveis <small>(orçado ${R(r.tot.variavel.orcado)})</small></span><span>${R(r.tot.variavel.real)}</span></div>
      <div class="linha"><span>− Investido</span><span>${R(r.investReal)}</span></div>
      <div class="linha total"><span>= Sobra</span><b class="${sobra < 0 ? 'neg' : 'pos'}">${R(sobra)}</b></div></div>
    <p class="nota">Investiu ${pct(pInv)} da renda (meta ${pct(metaPct)})${sobra > 0.5 ? `; investindo a sobra, chega a ${pct((r.investReal + sobra) / (r.rendaReal || 1))}` : ''}.</p>
    ${estouros.length ? `<h3>Passou do orçado</h3>${lista(estouros, l => `<span class="neg">+${R(l.gasto - l.orcado)}</span>`)}` : ''}
    ${economias.length ? `<h3>Gastou menos</h3>${lista(economias, l => `<span class="pos">−${R(l.orcado - l.gasto)}</span>`)}` : ''}
    <div class="acoes">${acoes}</div></section>`;
}

// ================= Mês (formato da planilha) =================
function viewMes() {
  const r = C.resumoMes(st, ui.mes, {});
  const ant = C.addMeses(C.mesAtual(st), -1);
  const lembrete = r.atual && !st.fechamentos?.[ant] && C.movimentos(st).some(t => t.mes === ant && t.origem !== 'planilha')
    ? `<button class="card aviso-fechar" data-act="ir-fechamento" data-id="${ant}">📒 ${C.nomeMes(ant)} ainda não foi fechado. Ver o resumo e investir a sobra →</button>` : '';
  const dica = C.dicasMes(st, r);
  const f = dica?.rit.frac;
  const editavel = !r.passado;
  const meta = st.settings.metaInvest * r.renda;

  const linhaPlano = (l, verbo) => {
    const falta = l.orcado - l.gasto;
    const status = l.orcado > 0 && falta <= 0.5
      ? `<span class="pill ok">✓ ${R(l.gasto)}</span>`
      : editavel && l.orcado > 0
        ? `<button class="pill acao" data-act="pagar" data-id="${l.id}" data-v="${falta}">${verbo} ${R(falta)}</button>`
        : `<span>${R(l.gasto)}</span>`;
    return `<div class="row">${ic(l, true)}<button class="nome-btn" data-act="add" data-id="${l.id}"><b>${esc(l.nome)}</b><small>${l.orcado ? 'previsto ' + R(l.orcado) : 'fora do previsto'}${l.gasto && falta > 0.5 ? ' · lançado ' + R(l.gasto) : ''}</small></button>${status}</div>`;
  };
  const sec = (titulo, tot, corpo, extra = '') => `
    <section class="secao"><div class="sec-cab"><h2>${titulo}</h2><span>${R(tot.real)} <small>/ ${R(tot.orcado)}</small></span></div>
    ${extra}${corpo}</section>`;

  const entradas = r.linhas.renda.map(l => linhaPlano(l, 'Recebi')).join('');
  const invest = r.linhas.investimento.map(l => linhaPlano(l, 'Investi')).join('');
  const pendFixos = r.linhas.fixo.filter(l => l.orcado - l.gasto > 0.5).length;
  const fixos = r.linhas.fixo.map(l => linhaPlano(l, 'Paguei')).join('');
  const variaveis = r.linhas.variavel.map(l => {
    const resta = l.orcado - l.gasto;
    return `<div class="row var">${ic(l)}
      <button class="nome-btn" data-act="add" data-id="${l.id}" aria-label="Lançar gasto em ${esc(l.nome)}">
        <div class="linha"><b>${esc(l.nome)}${l.atipico ? ' <span class="tag">atípico</span>' : ''}</b><span>${R(l.gasto)} <small>/ ${R(l.orcado)}</small></span></div>
        ${barra(l.gasto, l.orcado, f)}
        <div class="linha"><small>${esc(l.categoria)}</small><small class="${resta < 0 ? 'neg' : ''}">${l.orcado ? (resta >= 0 ? 'restam ' + R(resta) : 'passou ' + R(-resta)) : 'fora do orçamento'}</small></div>
      </button>
      ${editavel ? `<button class="mais" data-act="add" data-id="${l.id}" aria-label="Lançar gasto em ${esc(l.nome)}">＋</button>` : ''}</div>`;
  }).join('');

  const cats = r.cats.filter(c => c.orcado > 0 || c.gasto > 0).map(c => `
    <div class="cat"><div class="linha"><span class="nome">${infoCat(c.nome)[0]} ${esc(c.nome)}</span><span>${R(c.gasto)} <small>/ ${R(c.orcado)}</small></span></div>${barra(c.gasto, c.orcado, f)}</div>`).join('');
  const graficoCat = r.gasto > 0 ? rosca(partesCat(r.cats), R(r.gasto), 'gasto no mês') : '';

  let segurar = '';
  if (dica) {
    const al = dica.alertas.map(a => `<div class="alerta-item ${a.tipoAlerta}"><button class="nome-btn" data-act="add" data-id="${a.id}">
      <b>${esc(a.nome)}</b><small>${a.tipoAlerta === 'estourou' ? `passou ${R(a.gasto - a.orcado)} do orçado. Evite novos gastos aqui até o fim do mês.`
        : a.tipoAlerta === 'fora' ? `${R(a.gasto)} fora do orçamento.`
        : `usou ${pct(a.gasto / a.orcado)} com ${pct(dica.rit.frac)} do mês. Segure em ${R(a.porDia)}/dia (restam ${R(a.resta)}).`}</small></button></div>`).join('');
    segurar = `<section class="card segurar"><h2>Onde segurar</h2>
      <p>No ritmo atual, os variáveis fecham o mês em <b>${R(dica.projVar)}</b> (orçado ${R(r.tot.variavel.orcado)}). Sobra para investir: <b class="${dica.sobraRitmo < 0 ? 'neg' : 'pos'}">${R(dica.sobraRitmo)}</b>.</p>
      ${al || '<p class="pos">Todos os gastos variáveis estão dentro do ritmo.</p>'}</section>`;
  }

  return `${navMes()}
  ${lembrete}${r.passado ? cardFechamento(r) : ''}
  <section class="grade">
    <div class="card destaque"><small>Sobra ${r.passado ? 'do mês' : 'prevista'} (renda − custos − investimento)</small>
      <div class="valor grande ${r.sobra < 0 ? 'neg' : 'pos'}">${R(r.sobra)}</div>
      <div class="linha"><small>Custos ${R(r.gasto)} de ${R(r.orcado)}</small><small>${r.orcado ? pct(r.gasto / r.orcado) : ''}</small></div>
      ${barra(r.gasto, r.orcado, f)}</div>
    <div class="card"><small>Renda</small><div class="valor">${R(r.rendaReal)}</div><small>prevista ${R(r.rendaPrev)}</small></div>
    <div class="card"><small>Investido</small><div class="valor">${R(r.investReal)}</div><small>plano ${R(r.investPrev)} · meta ${R(meta)}</small></div>
  </section>
  ${segurar}
  ${sec('Entradas', r.tot.renda, entradas || '<p class="vazio">Sem entradas previstas.</p>')}
  ${sec('Investimentos', r.tot.investimento, invest || '<p class="vazio">Sem investimento previsto.</p>')}
  ${sec('Custos fixos', r.tot.fixo, fixos, `${barra(r.tot.fixo.real, r.tot.fixo.orcado)}${editavel && pendFixos ? `<button class="link" data-act="pagar-todos">Marcar os ${pendFixos} fixos pendentes como pagos</button>` : ''}`)}
  ${sec('Custos variáveis', r.tot.variavel, variaveis, barra(r.tot.variavel.real, r.tot.variavel.orcado, f))}
  ${editavel ? `<button class="novo-item" data-act="add" data-id="__novo">＋ Gasto ou item novo neste mês</button>` : ''}
  <section class="secao"><h2 style="margin-top:0">Para onde foi o dinheiro</h2>${graficoCat || '<p class="vazio">Nenhum gasto lançado.</p>'}</section>
  <details class="secao" ${ui.aberto.cats ? 'open' : ''} data-toggle="cats"><summary><h2>Orçado x gasto por categoria</h2></summary><div class="lista">${cats}</div></details>
  <p class="legenda"><i class="ritmo-ex"></i> traço = onde o gasto deveria estar hoje · <b class="ok">●</b> até 80% <b class="alerta">●</b> 80–100% <b class="ruim">●</b> acima</p>`;
}

// ================= Lançamento rápido (bottom sheet) =================
const NOVO_PADRAO = () => ({ nome: '', categoria: '', tipoCusto: 'variavel', vale: 'extra' });
function abrirSheet(opts = {}) {
  const it = opts.item && opts.item !== '__novo' ? itemPorId(opts.item) : null;
  ui.sheet = {
    tipo: it ? TIPO_LANC[it.tipo] : (opts.tipo || 'despesa'), item: opts.item || '', forma: 'credito', valor: '',
    desc: '', data: C.dataNoMes(st, ui.mes), mesOrc: '', conta: 'Nubank', pessoa: '', atipico: false, parcelas: 2,
    novo: NOVO_PADRAO(), editId: null, contador: 0, ...opts.preset,
  };
  renderSheet();
  setTimeout(() => $('#sheet [name=valor]')?.focus(), 50);
}
function editarSheet(id) {
  const t = st.transactions.find(t => t.id === id); if (!t) return;
  abrirSheet({ preset: { ...t, editId: id, mesOrc: t.mesOrc || '', pessoa: t.pessoa || '', novo: NOVO_PADRAO() } });
}
function lerSheet() {
  const f = $('#f-sheet'); if (!f || !ui.sheet) return;
  const v = Object.fromEntries(new FormData(f));
  Object.assign(ui.sheet, {
    valor: v.valor, desc: v.desc, data: v.data, mesOrc: v.mesOrc || '', item: v.item ?? ui.sheet.item, conta: v.conta,
    pessoa: v.pessoa || '', atipico: !!v.atipico, parcelas: +v.parcelas || ui.sheet.parcelas || 2, valorModo: v.valorModo || ui.sheet.valorModo || 'total',
  });
  const cat = v.novoCat === '__nova' ? (v.novoCatNova || '').trim() : (v.novoCat || '');
  ui.sheet.novo = { nome: v.novoNome || '', categoria: cat, tipoCusto: v.novoTipo || 'variavel', vale: v.novoVale || 'extra' };
}
const compCompra = s => (s.data ? C.competencia(s.data, st.settings.diaCiclo, s.tipo) : ui.mes);
const ehParc = s => s.tipo === 'despesa' && s.forma === 'parcelado';
/** Mês em que o lançamento entra (no parcelado: mês da 1ª parcela). */
const mesDoSheet = s => s.mesOrc || (ehParc(s) ? C.addMeses(compCompra(s), 1) : compCompra(s));
const nParc = s => Math.max(2, +s.parcelas || 2);
const valorParcela = s => (ehParc(s) ? (s.valorModo === 'parcela' ? +s.valor || 0 : (+s.valor || 0) / nParc(s)) : +s.valor || 0);
const valorTotal = s => (ehParc(s) && s.valorModo === 'parcela' ? (+s.valor || 0) * nParc(s) : +s.valor || 0);

/** Quanto ainda cabe no item escolhido, no mês do orçamento do lançamento. */
function saldoItemHTML() {
  const s = ui.sheet;
  if (!s || !s.item || s.item === '__novo') return '';
  const mes = mesDoSheet(s);
  const r = C.resumoMes(st, mes);
  const l = Object.values(r.linhas).flat().find(x => x.id === s.item);
  const orc = l?.orcado || 0;
  let gasto = l?.gasto || 0;
  if (s.editId) { const t = st.transactions.find(t => t.id === s.editId); if (t && t.item === s.item) gasto -= t.valor; }
  const novo = valorParcela(s);
  const depois = orc - gasto - novo;
  const verbo = s.tipo === 'renda' ? 'recebido' : s.tipo === 'investimento' ? 'investido' : 'gasto';
  if (!orc) return `<div class="saldo-item"><b>Fora do orçamento</b> em ${C.nomeMesCurto(mes)}${gasto ? ` · já ${verbo} ${R(gasto)}` : ''}</div>`;
  const txtDepois = s.tipo !== 'despesa' ? '' : novo
    ? (depois >= 0 ? ` · depois deste: <b class="pos">restam ${R(depois)}</b>` : ` · depois deste: <b class="neg">passa ${R(-depois)}</b>`)
    : '';
  return `<div class="saldo-item"><div class="linha"><span>${C.nomeMesCurto(mes)}: ${verbo} <b>${R(gasto)}</b> de ${R(orc)}</span>
    <span>${s.tipo === 'despesa' ? (orc - gasto >= 0 ? 'restam ' + R(orc - gasto) : '<span class="neg">passou ' + R(gasto - orc) + '</span>') : ''}</span></div>
    ${barra(gasto + (s.tipo === 'despesa' ? novo : 0), orc)}<small>${ehParc(s) && novo ? `parcela de ${R(novo)} em ${C.nomeMesCurto(mes)}` : ''}${txtDepois}</small></div>`;
}
function atualizarSaldoSheet() {
  const el = $('#saldo-item-box'); if (!el) return;
  lerSheet(); el.innerHTML = saldoItemHTML();
}

function renderSheet() {
  const el = $('#sheet');
  if (!ui.sheet) { el.innerHTML = ''; el.hidden = true; document.body.classList.remove('travado'); return; }
  const s = ui.sheet;
  const tiles = s.tipo === 'despesa' && !s.editId ? `<div class="tiles">${C.itensFrequentes(st, 8).map(i =>
    `<button type="button" class="tile ${s.item === i.id ? 'on' : ''}" data-act="chip" data-id="${i.id}">${ic(i)}<span>${esc(i.nome)}</span></button>`).join('')}</div>` : '';
  const parc = ehParc(s);
  const auto = parc ? C.addMeses(compCompra(s), 1) : compCompra(s);
  const comp = mesDoSheet(s);
  const mesesOpc = { '': `Automático (${C.nomeMes(auto)})` };
  for (let k = parc ? -1 : -2; k <= 3; k++) { const m = C.addMeses(auto, k); if (k) mesesOpc[m] = C.nomeMes(m); }
  const n = nParc(s), vp = valorParcela(s), vt = valorTotal(s);
  const resumoParc = parc && vt ? `${n}x de <b>${R(vp)}</b> = total ${R(vt)} · de ${C.nomeMesCurto(comp)} a ${C.nomeMesCurto(C.addMeses(comp, n - 1))}` : '';
  const nv = s.novo;
  el.hidden = false; document.body.classList.add('travado');
  el.innerHTML = `<div class="fundo" data-act="fechar"></div>
  <form id="f-sheet" class="painel" role="dialog" aria-modal="true" aria-label="Novo lançamento">
    <div class="linha"><h2>${s.editId ? 'Editar lançamento' : 'Novo lançamento'}${s.contador ? ` <small>${s.contador} salvos</small>` : ''}</h2><button type="button" class="icone" data-act="fechar" aria-label="Fechar">×</button></div>
    <div class="seg">${[['despesa', 'Gasto'], ['renda', 'Entrada'], ['investimento', 'Investimento']].map(([k, l]) =>
      `<button type="button" data-act="sheet-tipo" data-id="${k}" class="${s.tipo === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="nota tipo-ajuda">${{ despesa: '<b>Gasto</b>: dinheiro que sai (mercado, conta, parcela). Desconta do orçamento.', renda: '<b>Entrada</b>: dinheiro que entra (salário, aluguel recebido, reembolso). Aumenta o que você tem para o mês.', investimento: '<b>Investimento</b>: dinheiro que você guardou (previdência, reserva). Conta para a meta de 15%.' }[s.tipo]}</p>
    <label class="valor-input">Valor<div><span>R$</span><input name="valor" type="number" step="0.01" min="0.01" inputmode="decimal" required value="${esc(s.valor)}" placeholder="0,00"></div></label>
    ${tiles}
    <label>Item do orçamento<select name="item" data-sheet="item" required>${opcoesItens(s.tipo, s.item, comp, true)}</select></label>
    <div id="saldo-item-box">${saldoItemHTML()}</div>
    <div class="novo-box ${s.item === '__novo' ? '' : 'oculto-total'}">
      <label>Nome do item novo<input name="novoNome" value="${esc(nv.nome)}" placeholder="Ex.: Presente aniversário"></label>
      ${s.tipo === 'despesa' ? `
      <div class="dupla"><label>Categoria${campoCategoria('novoCat', nv.categoria || 'Lazer')}</label>
      <label>É custo${sel('novoTipo', { variavel: 'Variável', fixo: 'Fixo' }, nv.tipoCusto)}</label></div>` : ''}
      <label>Como entra no orçamento${sel('novoVale', { extra: 'Gasto extra (não estava previsto)', mes: 'Previsto só neste mês', todo: 'Previsto todo mês a partir de agora' }, nv.vale)}</label>
    </div>
    <label>Nome do lançamento <small>(se ficar vazio, usa o nome do item)</small><input name="desc" value="${esc(s.desc)}" placeholder="${esc(itemPorId(s.item)?.nome || 'Ex.: Mercado Giassi')}" autocomplete="off"></label>
    ${s.tipo === 'despesa' ? `<div class="seg">${[['debito', 'Débito/PIX'], ['credito', 'Crédito'], ['parcelado', 'Parcelado']].map(([k, l]) =>
      `<button type="button" data-act="sheet-forma" data-id="${k}" class="${s.forma === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="dupla ${parc ? '' : 'oculto-total'}"><label>Número de parcelas<input name="parcelas" type="number" min="2" max="60" value="${n}" data-sheet="parc"></label>
      <label>O valor digitado é${sel('valorModo', { total: 'O total da compra', parcela: 'O valor de cada parcela' }, s.valorModo || 'total', 'data-sheet="modo"')}</label></div>
      ${resumoParc ? `<p class="nota resumo-parc">${resumoParc}</p>` : ''}` : ''}
    <div class="dupla"><label>Data<input name="data" type="date" value="${s.data}" required data-sheet="data"></label>
    ${s.tipo === 'despesa' && C.ehCredito(s)
      ? `<label>Cartão${sel('conta', arr2obj(C.CARTOES.includes(s.conta) ? C.CARTOES : [...C.CARTOES, s.conta]), s.conta)}</label>`
      : `<label>Conta${sel('conta', arr2obj(CONTAS), s.conta)}</label>`}</div>
    <label>${parc ? 'Mês da 1ª parcela' : 'Mês do orçamento'}${sel('mesOrc', mesesOpc, s.mesOrc, 'data-sheet="mes"')}</label>
    ${s.tipo === 'despesa' ? `<details><summary>Mais opções</summary>
      <label>Compra de outra pessoa?${sel('pessoa', { '': 'Não, é minha', ...arr2obj(PESSOAS) }, s.pessoa)}</label>
      <label class="check"><input type="checkbox" name="atipico" ${s.atipico ? 'checked' : ''}> Gasto atípico (fora da média)</label></details>` : ''}
    <p class="nota">${parc ? `Lança as ${n} parcelas de uma vez: uma em cada mês, de <b>${C.nomeMes(comp)}</b> a <b>${C.nomeMes(C.addMeses(comp, n - 1))}</b>.` : `Entra no orçamento de <b>${C.nomeMes(comp)}</b>.`}</p>
    <div class="acoes sheet-acoes">${s.editId
      ? `<button type="button" class="perigo" data-act="sheet-del">Excluir</button><button class="primario">Salvar</button>`
      : `<button name="outro" value="1">Salvar e lançar outro</button><button class="primario">Salvar</button>`}</div>
  </form>`;
}
function salvarSheet(outro) {
  lerSheet();
  const s = ui.sheet;
  const valor = Math.round(valorTotal(s) * 100) / 100;
  if (!(valor > 0)) return alert('Informe o valor.');
  const comp = mesDoSheet(s);
  const parc = ehParc(s);
  let itemId = s.item;
  if (itemId === '__novo') {
    const n = s.novo;
    if (!n.nome.trim()) return alert('Dê um nome ao item novo.');
    let id = C.slug(n.nome) || 'item'; while (st.items.some(i => i.id === id)) id += '-2';
    const tipo = s.tipo === 'despesa' ? n.tipoCusto : s.tipo;
    const it = { id, nome: n.nome.trim(), tipo, categoria: s.tipo === 'despesa' ? (n.categoria.trim() || 'Outros') : (s.tipo === 'renda' ? 'Renda' : 'Investimento'), valores: {} };
    if (parc && n.vale !== 'extra') {
      // Item parcelado: orçado de cada mês = valor da parcela, só durante as parcelas
      Object.assign(it, { base: Math.round(valorParcela(s) * 100) / 100, inicio: comp, fim: C.addMeses(comp, nParc(s) - 1) });
    } else {
      if (n.vale === 'mes') it.valores[comp] = valor;
      if (n.vale === 'todo') Object.assign(it, { base: valor, inicio: comp, fim: null });
    }
    st.items.push(it); itemId = id;
    registrarCategoria(it.categoria);
  }
  if (!itemId) return alert('Escolha o item do orçamento.');
  const it = itemPorId(itemId);
  const t = {
    id: s.editId || C.uid(), data: s.data, desc: s.desc.trim() || it.nome, valor, tipo: s.tipo, item: itemId,
    forma: s.tipo === 'despesa' ? s.forma : 'debito', parcelas: parc ? nParc(s) : 1,
    conta: s.conta, pessoa: s.tipo === 'despesa' ? s.pessoa : '', atipico: s.atipico, origem: s.origem || 'manual',
  };
  if (s.mesOrc) t.mesOrc = s.mesOrc;
  if (s.editId) st.transactions = st.transactions.map(x => x.id === s.editId ? { ...Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'mesOrc')), ...t } : x);
  else st.transactions.push(t);
  if (ui.fecharDepois && t.tipo === 'investimento') {
    const m = ui.fecharDepois, r = C.resumoMes(st, m);
    (st.fechamentos ??= {})[m] = { em: new Date().toISOString(), renda: r.rendaReal, gasto: r.gasto, investido: r.investReal, sobra: Math.round(r.sobra * 100) / 100, investiuSobra: valor };
    st.settings.itemSobra = itemId;
  }
  ui.fecharDepois = null;
  salvar();
  if (outro) {
    // Mantém data, conta, forma e mês; limpa valor, item e descrição.
    abrirSheet({ preset: { tipo: s.tipo, data: s.data, conta: s.conta, forma: s.forma, mesOrc: s.mesOrc, contador: (s.contador || 0) + 1 } });
  } else { ui.sheet = null; renderSheet(); }
  render();
  toast(s.editId ? 'Lançamento atualizado' : parc ? `${nParc(s)}x de ${R(valor / nParc(s))} em ${it.nome} (${C.nomeMesCurto(comp)} a ${C.nomeMesCurto(C.addMeses(comp, nParc(s) - 1))})` : `${R(valor)} em ${it.nome} · ${C.nomeMesCurto(comp)}`);
}

// ================= Lançamentos =================
function viewLancamentos() {
  const doMes = C.movimentos(st).filter(t => t.mes === ui.mes).sort((a, b) => (b.data + b.id).localeCompare(a.data + a.id));
  const fc = ui.fConta || '';
  const movs = doMes.filter(t => (!fc || t.conta === fc) && (!ui.fCredito || C.ehCredito(t)));
  const contasMes = CONTAS.filter(c => C.CARTOES.includes(c) || doMes.some(t => t.conta === c));
  const gastos = movs.filter(t => t.tipo === 'despesa').reduce((s, t) => s + t.valor, 0);
  const filtro = `<div class="card filtro-conta">
    <div class="chips">${['', ...contasMes].map(c => `<button data-act="f-conta" data-id="${esc(c)}" class="chip ${fc === c ? 'on' : ''}">${c ? esc(c) : 'Todas'}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-opt="fCredito" ${ui.fCredito ? 'checked' : ''}> Só cartão de crédito (à vista e parcelas)</label>
    ${fc || ui.fCredito ? `<p class="nota">${movs.length} lançamentos · gastos ${R(gastos)} em ${C.nomeMes(ui.mes)} (mês do orçamento).
      ${C.CARTOES.includes(fc) ? `<button class="link" data-act="ver-fatura" data-id="${esc(fc)}">Ver a fatura do ${esc(fc)} →</button>` : ''}</p>` : ''}
  </div>`;
  const porDia = {};
  for (const t of movs) (porDia[t.data] ??= []).push(t);
  const lista = Object.entries(porDia).map(([d, ts]) => `<h3>${fmtISO(d)}</h3>${ts.map(t => {
    const it = itemPorId(t.item);
    return `<button class="lanc ${t.tipo}" data-act="editar" data-id="${t.id}">
      ${ic(it || { id: '', categoria: t.tipo === 'renda' ? 'Renda' : t.tipo === 'investimento' ? 'Investimento' : 'Outros' }, true)}<div><b>${esc(t.desc)}</b><small>${esc(it?.nome || 'sem item')}${it ? ' · ' + (it.tipo === 'fixo' ? 'fixo' : it.tipo === 'variavel' ? 'variável' : it.tipo) : ''} · ${esc(t.conta || '')}${t.parcela ? ' · parcela ' + t.parcela : t.forma === 'credito' ? ' · crédito' : ''}${t.pessoa ? ' · de ' + esc(t.pessoa) : ''}${t.atipico ? ' · atípico' : ''}</small></div>
      <span class="${t.tipo === 'renda' ? 'pos' : ''}">${t.tipo === 'renda' ? '+' : ''}${R(t.valor)}</span></button>`;
  }).join('')}`).join('');
  return `${navMes()}
  <button class="primario cheio" data-act="add">＋ Novo lançamento</button>
  ${cardBancos()}
  <details class="card" ${ui.imp && !ui.imp.bancos ? 'open' : ''}>
    <summary>Importar extrato do banco (OFX ou CSV)</summary>
    <p class="nota">No app do banco, exporte o extrato ou a fatura em OFX/CSV e escolha o arquivo aqui. O app sugere o item pelo nome e lembra das suas escolhas.</p>
    <div class="dupla">
      <label>Conta${sel('imp-conta', arr2obj(CONTAS), ui.impOpts.conta, 'data-imp="conta"')}</label>
      <label>Os gastos são${sel('imp-forma', { credito: 'Crédito à vista', debito: 'Débito / PIX' }, ui.impOpts.forma, 'data-imp="forma"')}</label>
    </div>
    <label class="check"><input type="checkbox" data-imp="cartao" ${ui.impOpts.cartao ? 'checked' : ''}> CSV de fatura (valor positivo = gasto)</label>
    <input type="file" id="arq" accept=".ofx,.csv,.txt">
    ${ui.imp && !ui.imp.bancos ? viewImport() : (logadoNuvem() ? '' : botaoDesfazer())}
  </details>
  <h2>${movs.length} lançamentos <small>toque para editar</small></h2>
  ${filtro}
  <section class="lista">${lista || `<p class="vazio">Nenhum lançamento ${fc || ui.fCredito ? 'com esse filtro' : ''} neste mês.</p>`}</section>`;
}
// ---------- Bancos (Open Finance via Meu Pluggy) ----------
const logadoNuvem = () => ['ok', 'salvando', 'erro'].includes(C.armazenamento.nuvem);
/** Data sugerida para buscar: uma semana antes do último lançamento que veio dos bancos (ou 1º do mês passado). */
function desdeSugerido() {
  const diaSeguinte = s => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
  let desde;
  const ult = st.transactions.filter(t => String(t.fitid || '').startsWith('pluggy:')).map(t => t.data).sort().pop();
  if (ult) { const d = new Date(ult + 'T12:00:00'); d.setDate(d.getDate() - 7); desde = d.toISOString().slice(0, 10); }
  else { const h = new Date(); desde = `${h.getMonth() === 0 ? h.getFullYear() - 1 : h.getFullYear()}-${C.pad(h.getMonth() === 0 ? 12 : h.getMonth())}-01`; }
  // Antes do corte quem vale é a planilha.
  if (st.corte && desde <= st.corte) desde = diaSeguinte(st.corte);
  return desde;
}
function cardBancos() {
  if (!logadoNuvem()) return '';
  const b = ui.bancos || {};
  const info = b.resp ? (() => {
    const contas = b.resp.contas.map(c => {
      const vence = c.consentExpiresAt ? new Date(c.consentExpiresAt) : null;
      const dias = vence ? Math.round((vence - Date.now()) / 864e5) : null;
      return `<li>${esc(c.banco)} · ${esc(c.nome)}${dias != null && dias < 30 ? ` <span class="alerta-txt">autorização vence em ${dias} dias</span>` : ''}</li>`;
    }).join('');
    const avisos = b.resp.avisos.map(a => `<p class="neg">${esc(a)}</p>`).join('');
    return `<ul class="nota contas-banco">${contas}</ul>${avisos}`;
  })() : '';
  return `<details class="card" ${ui.imp?.bancos || b.erro || b.buscando ? 'open' : ''}>
    <summary>Buscar dos bancos (Open Finance)</summary>
    <p class="nota">Traz os lançamentos de Itaú, C6, Nubank e XP pelo Meu Pluggy. Os bancos atualizam uma vez por dia. Nada entra sem você conferir.</p>
    <div class="dupla"><label>A partir de<input type="date" id="bancos-desde" value="${esc(b.desde || desdeSugerido())}"></label>
    <label>&nbsp;<button class="primario" data-act="bancos-buscar" ${b.buscando ? 'disabled' : ''}>${b.buscando ? 'Buscando…' : 'Buscar lançamentos'}</button></label></div>
    ${b.erro ? `<p class="neg">${esc(b.erro)}</p>` : ''}${info}
    ${ui.imp?.bancos ? viewImport() : botaoDesfazer()}
  </details>`;
}
/**
 * Guarda o que o banco informa além dos lançamentos: saldo de cada conta, faturas fechadas e a fatura em aberto
 * de cada cartão (para "fatura do banco × lançado"), e os dias de fechamento/vencimento quando ainda não foram informados.
 */
function guardarBancos(resp) {
  if (!resp?.contas) return;
  const dataBR = s => new Date(new Date(s).getTime() - 3 * 36e5).toISOString().slice(0, 10);
  const porConta = Object.fromEntries(resp.contas.map(c => [c.id, c]));
  st.bancos = {
    em: new Date().toISOString(),
    contas: resp.contas.map(c => ({ conta: contaDoBanco(c) || c.banco, nome: c.nome, tipo: c.tipo, saldo: c.saldo ?? null })),
  };
  const novas = {};
  const somar = (cartao, venc, total, aberta) => {
    const mes = venc.slice(0, 7);
    const f = ((novas[cartao] ??= {})[mes] ??= { total: 0, vencimento: venc, aberta, em: st.bancos.em });
    f.total = Math.round((f.total + total) * 100) / 100;
  };
  for (const f of resp.faturas || []) {
    const c = porConta[f.accountId]; if (!c || !f.vencimento || typeof f.total !== 'number') continue;
    somar(contaDoBanco(c) || c.banco, dataBR(f.vencimento), f.total, false);
  }
  for (const c of resp.contas) {
    if (c.tipo !== 'CREDIT') continue;
    const cartao = contaDoBanco(c) || c.banco;
    // Fatura em aberto: o saldo do cartão no banco (ainda pode mudar até fechar).
    if (c.venceEm && typeof c.saldo === 'number' && !novas[cartao]?.[dataBR(c.venceEm).slice(0, 7)]) somar(cartao, dataBR(c.venceEm), c.saldo, true);
    const cfg = (st.settings.cartoes ??= {})[cartao] ??= {};
    if (!cfg.fecha && c.fechaEm) cfg.fecha = +dataBR(c.fechaEm).slice(8);
    if (!cfg.vence && c.venceEm) cfg.vence = +dataBR(c.venceEm).slice(8);
  }
  st.faturasBanco ??= {};
  for (const [cartao, meses] of Object.entries(novas)) st.faturasBanco[cartao] = { ...st.faturasBanco[cartao], ...meses };
  salvar();
}
/** Marca o que já existe (mesmo id do banco) ou parece um lançamento seu (mesmo valor, até 3 dias de diferença). */
function marcarLinhas(linhas) {
  const chaves = new Set(st.transactions.map(t => t.fitid || `${t.data}|${t.valor}|${t.desc}`));
  const dia = s => Date.parse(s + 'T12:00:00') / 864e5;
  const manuais = st.transactions.filter(t => !t.fitid && t.origem !== 'planilha');
  return linhas.map(l => {
    const dup = chaves.has(l.fitid || `${l.data}|${l.valor}|${l.desc}`);
    const parecido = !dup && manuais.find(t => Math.abs(t.valor - l.valor) < 0.01 && Math.abs(dia(t.data) - dia(l.data)) <= 3);
    const item = C.sugerirItem(st, l.desc);
    if (!l.aviso && st.corte && l.data <= st.corte) l = { ...l, aviso: `antes de ${fmtISO(st.corte)}: já está na planilha` };
    // Dos bancos, só vem marcado o que já tem item: assim nada entra como "Sem item definido" sem você ver.
    const ok = !dup && !parecido && !l.aviso && (!l.fitid?.startsWith('pluggy:') || !!item);
    return { ...l, dup, parecido: parecido ? `${parecido.desc} ${fmtISO(parecido.data)}` : '', ok, item };
  });
}
/** Lançamentos da última importação (para desfazer). */
function ultimaImportacao() {
  const u = st.ultimaImportacao;
  if (u) { const n = st.transactions.filter(t => t.lote === u.lote).length; return n ? { ...u, n } : null; }
  const antigos = st.transactions.filter(t => t.origem === 'banco' && !t.lote).length; // importados antes de existir o "desfazer"
  return antigos ? { lote: null, n: antigos, quando: null } : null;
}
function botaoDesfazer() {
  const u = ultimaImportacao(); if (!u) return '';
  const quando = u.quando ? ` de ${new Date(u.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ' dos bancos';
  return `<button class="perigo" data-act="imp-desfazer">Desfazer a última importação${quando} (${u.n} lançamentos)</button>`;
}
function viewImport() {
  const linhas = ui.imp.map((l, i) => `
    <tr class="${l.dup ? 'dup' : ''}"><td><input type="checkbox" data-impl="${i}" data-campo="ok" ${l.ok ? 'checked' : ''} aria-label="Importar linha"></td>
    <td>${fmtISO(l.data)}</td><td>${esc(l.desc)}${l.conta && ui.imp.bancos ? ` <span class="tag">${esc(l.conta)}${l.forma === 'credito' ? ' · cartão' : ''}</span>` : ''}${l.dup ? ' <span class="tag">já existe</span>' : ''}${l.parecido ? ` <span class="tag" title="${esc(l.parecido)}">parece com: ${esc(l.parecido)}</span>` : ''}${l.aviso ? ` <span class="tag">${esc(l.aviso)}</span>` : ''}${!l.item && !l.dup && !l.aviso && !l.parecido ? ' <span class="tag alerta-txt">escolha o item</span>' : ''}</td>
    <td class="${l.entrada ? 'pos' : ''}">${l.entrada ? '+' : ''}${R(l.valor)}</td>
    <td><select data-impl="${i}" data-campo="item">${opcoesItens(l.entrada ? 'renda' : 'despesa', l.item, C.competencia(l.data, st.settings.diaCiclo, l.entrada ? 'renda' : 'despesa'))}</select></td></tr>`).join('');
  const n = ui.imp.filter(l => l.ok).length;
  return `<div class="tabela"><table><thead><tr><th></th><th>Data</th><th>Descrição</th><th>Valor</th><th>Item</th></tr></thead><tbody>${linhas}</tbody></table></div>
    <div class="acoes"><button class="primario" data-act="imp-ok">Importar ${n} lançamentos</button><button data-act="imp-cancel">Cancelar</button></div>`;
}

// ================= Próximos meses =================
// ---------- Caixa ----------
/** Contas correntes que entram no caixa: sem a conta da empresa (MEI) e sem a XP (investimentos). */
const FORA_DO_CAIXA = ['Nubank Empresas', 'XP'];
function saldoBancos() {
  const cs = (st.bancos?.contas || []).filter(c => c.tipo === 'BANK' && typeof c.saldo === 'number');
  const usadas = cs.filter(c => !FORA_DO_CAIXA.includes(c.conta));
  return { cs, total: Math.round(usadas.reduce((s, c) => s + c.saldo, 0) * 100) / 100, em: st.bancos?.em };
}
function saldoBancosHTML() {
  const b = saldoBancos();
  if (!b.cs.length) return '';
  return `<div class="conta"><small>Saldo nos bancos (lido em ${new Date(b.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}; os bancos atualizam 1 vez por dia)</small>
    ${b.cs.map(c => `<div class="linha"><span>${esc(c.conta)}${FORA_DO_CAIXA.includes(c.conta) ? ' <small>(fora do caixa)</small>' : ''}</span><span>${R(c.saldo)}</span></div>`).join('')}
    <div class="linha total"><span>Soma para o caixa</span><b>${R(b.total)}</b></div>
    <button type="button" data-act="caixa-bancos">Usar ${R(b.total)} como saldo de hoje</button>
    <small>Dinheiro em espécie não vem do banco: some à mão se tiver.</small></div>`;
}
function viewCaixa(cx) {
  const c = st.caixa;
  const tab = cx.atual != null ? `<div class="tabela"><table class="cx-tab"><thead><tr><th>Mês</th><th>Entra</th><th>Sai</th><th>Caixa no fim</th></tr></thead><tbody>
    ${cx.meses.map(p => `<tr><td>${C.nomeMesCurto(p.mes)}</td><td class="pos">+${R(p.entra)}</td><td>−${R(p.sai)}</td><td class="${p.caixaFim < 0 ? 'neg' : ''}"><b>${R(p.caixaFim)}</b></td></tr>`).join('')}
    </tbody></table></div>
    <p class="nota">"Entra" e "Sai" são só o que ainda falta acontecer em cada mês (orçado menos o que já foi lançado). Investimento conta como saída da conta.</p>` : '';
  const menor = cx.atual != null ? cx.meses.reduce((a, p) => (p.caixaFim < a.caixaFim ? p : a), cx.meses[0]) : null;
  return `<section class="grade">
    <div class="card destaque"><small>Caixa estimado hoje</small>
      <div class="valor grande">${cx.atual != null ? R(cx.atual) : '—'}</div>
      <small>${c ? `saldo de ${R(c.valor)} informado em ${fmtISO(c.data)}${cx.nDepois ? ` ${cx.depois >= 0 ? '+' : '−'} ${R(Math.abs(cx.depois))} de ${cx.nDepois} lançamentos depois` : ''}` : 'Informe abaixo quanto tem hoje nas contas.'}</small></div>
    ${menor ? `<div class="card"><small>Menor caixa nos próximos 12 meses</small><div class="valor ${menor.caixaFim < 0 ? 'neg' : 'pos'}">${R(menor.caixaFim)}</div><small>fim de ${C.nomeMes(menor.mes)}</small></div>` : ''}
  </section>
  <form id="f-caixa" class="card form">
    <div class="dupla"><label>Saldo em conta agora <small>(soma de Itaú, C6, Nubank...; sem investimentos)</small><input name="valor" type="number" step="0.01" inputmode="decimal" required value="${c?.valor ?? ''}"></label>
    <label>Data do saldo<input name="data" type="date" value="${C.hojeISO()}" required></label></div>
    <button class="primario">${c ? 'Atualizar caixa' : 'Salvar caixa'}</button>
    ${saldoBancosHTML()}
  </form>
  ${tab ? `<details class="card" ${ui.aberto.cxTab ? 'open' : ''} data-toggle="cxTab"><summary>Caixa mês a mês</summary>${tab}</details>` : ''}`;
}
function parcResHTML(cx) {
  const p = ui.parc;
  const valor = +p.valor || 0, vezes = Math.max(1, +p.vezes || 1);
  if (!valor) return '<p class="nota">Digite o valor da parcela para ver se cabe.</p>';
  const fimP = C.addMeses(p.inicio, vezes - 1);
  let acum = 0, menorSobra = Infinity, menorCaixa = Infinity, mesSobra = null, mesCaixa = null;
  const linhas = cx.meses.map(m => {
    const tem = m.mes >= p.inicio && m.mes <= fimP;
    if (tem) acum += valor;
    const sobra = m.sobra - (tem ? valor : 0);
    const caixa = m.caixaFim != null ? m.caixaFim - acum : null;
    if (tem && sobra < menorSobra) { menorSobra = sobra; mesSobra = m.mes; }
    if (caixa != null && caixa < menorCaixa) { menorCaixa = caixa; mesCaixa = m.mes; }
    return tem || (caixa != null && acum) ? `<tr class="${tem ? '' : 'apos'}"><td>${C.nomeMesCurto(m.mes)}</td><td class="${sobra < 0 ? 'neg' : 'pos'}">${R(sobra)}</td>${caixa != null ? `<td class="${caixa < 0 ? 'neg' : ''}">${R(caixa)}</td>` : ''}</tr>` : '';
  }).join('');
  const temCaixa = cx.atual != null;
  let veredito, cls;
  if (menorSobra >= 0 && (!temCaixa || menorCaixa >= 0)) { veredito = `Cabe. A menor sobra fica em ${R(menorSobra)} (${C.nomeMesCurto(mesSobra)}).`; cls = 'ok'; }
  else if (temCaixa && menorCaixa >= 0) { veredito = `Aperta: em ${C.nomeMesCurto(mesSobra)} a sobra fica ${R(menorSobra)} e você usa o caixa. O caixa não fica negativo (menor: ${R(menorCaixa)}).`; cls = 'alerta'; }
  else if (temCaixa) { veredito = `Não cabe: o caixa fica negativo em ${C.nomeMesCurto(mesCaixa)} (${R(menorCaixa)}).`; cls = 'ruim'; }
  else { veredito = `Não cabe na sobra: em ${C.nomeMesCurto(mesSobra)} fica ${R(menorSobra)}. Informe o caixa para saber se o saldo cobre.`; cls = 'ruim'; }
  return `<div class="veredito ${cls}">${veredito}</div>
    <p class="nota">${vezes}x de ${R(valor)} = ${R(valor * vezes)} · de ${C.nomeMesCurto(p.inicio)} a ${C.nomeMesCurto(fimP)}</p>
    <div class="tabela"><table class="cx-tab"><thead><tr><th>Mês</th><th>Sobra depois</th>${temCaixa ? '<th>Caixa depois</th>' : ''}</tr></thead><tbody>${linhas}</tbody></table></div>
    <button class="primario cheio" data-act="parc-lancar">Lançar essa compra parcelada</button>`;
}
let cxCache = null;
function viewPossoParcelar(cx) {
  cxCache = cx;
  const ini = C.mesAtual(st);
  ui.parc ??= { valor: '', vezes: 10, inicio: C.addMeses(ini, 1) };
  const meses = Object.fromEntries(Array.from({ length: 6 }, (_, k) => C.addMeses(ini, k)).map(m => [m, C.nomeMes(m)]));
  return `<h2>Posso parcelar?</h2>
  <div class="card form">
    <div class="dupla"><label>Valor da parcela<input type="number" step="0.01" inputmode="decimal" data-parc="valor" value="${esc(ui.parc.valor)}" placeholder="Ex.: 250"></label>
    <label>Nº de parcelas<input type="number" min="1" max="60" data-parc="vezes" value="${ui.parc.vezes}"></label></div>
    <label>1ª parcela em${sel('parc-inicio', meses, ui.parc.inicio, 'data-parc="inicio"')}</label>
    <div id="parc-res">${parcResHTML(cx)}</div>
  </div>`;
}

function viewProximos() {
  const ini = C.mesAtual(st);
  const opts = { semAtipico: ui.semAtipico, cancelar: ui.cancelar };
  const cx = C.projecaoCaixa(st, 12, opts);
  const proj = cx.meses;
  const max = Math.max(...proj.map(p => Math.abs(p.sobra)), 1);
  const k = v => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : Math.round(v));
  const grafico = proj.map((p, idx) => `
    <button class="col" data-act="proj" data-id="${p.mes}" aria-label="${C.nomeMes(p.mes)}: sobra ${R(p.sobra)}. Toque para ver a conta.">
      <span class="pos-area">${p.sobra > 0 ? `<b class="pos" style="height:${p.sobra / max * 100}%"><em>${k(p.sobra)}</em></b>` : ''}</span>
      <span class="neg-area">${p.sobra < 0 ? `<b class="neg" style="height:${-p.sobra / max * 100}%"><em>${k(p.sobra)}</em></b>` : ''}</span>
      <small>${C.nomeMesCurto(p.mes)}</small>
      <span class="tip ${idx > 7 ? 'dir' : idx < 3 ? 'esq' : ''}" role="tooltip"><b>${C.nomeMes(p.mes)}</b>
        <span>Renda <i>${R(p.renda)}</i></span><span>− Fixos <i>${R(p.tot.fixo.comp)}</i></span><span>− Variáveis <i>${R(p.tot.variavel.comp)}</i></span>
        <span>− Investimento <i>${R(p.invest)}</i></span><span class="tot">= Sobra <i class="${p.sobra < 0 ? 'neg' : 'pos'}">${R(p.sobra)}</i></span>
        <small>toque para ver item por item</small></span></button>`).join('');
  const cancelaveis = st.items.filter(i => i.cancelavel);
  const mesesOpc = Object.fromEntries(proj.map(p => [p.mes, C.nomeMesCurto(p.mes)]));
  const cards = proj.map(p => {
    const meta = st.settings.metaInvest * p.renda;
    const base = Math.max(p.renda, p.comprometido + p.invest, 1);
    const fx = p.tot.fixo.comp, vr = p.tot.variavel.comp;
    const podeInvestir = p.invest + Math.max(0, p.sobra);
    const metaTxt = podeInvestir >= meta
      ? `<span class="pos">Investindo a sobra, chega a ${pct(podeInvestir / (p.renda || 1))} da renda (meta ${pct(st.settings.metaInvest)})</span>`
      : `<span class="neg">Mesmo investindo a sobra, faltam ${R(meta - podeInvestir)} para ${pct(st.settings.metaInvest)}</span>`;
    const aberto = ui.aberto['p' + p.mes];
    const bloco = (titulo, arr) => `<h3>${titulo}</h3>${arr.filter(l => l.orcado || l.gasto).map(l =>
      `<div class="linha"><span>${esc(l.nome)}</span><span>${R(Math.max(l.orcado, l.gasto))}</span></div>`).join('')}`;
    const conta = `<div class="conta"><div class="linha"><span>Renda prevista</span><b>${R(p.renda)}</b></div>
      <div class="linha"><span>− Custos fixos</span><span>${R(fx)}</span></div><div class="linha"><span>− Custos variáveis</span><span>${R(vr)}</span></div>
      <div class="linha"><span>− Investimento</span><span>${R(p.invest)}</span></div>
      <div class="linha total"><span>= Sobra</span><b class="${p.sobra < 0 ? 'neg' : 'pos'}">${R(p.sobra)}</b></div></div>`;
    const det = aberto ? `<div class="itens">${conta}${bloco('Entradas', p.linhas.renda)}${bloco('Custos fixos', p.linhas.fixo)}${bloco('Custos variáveis', p.linhas.variavel)}${bloco('Investimentos', p.linhas.investimento)}</div>` : '';
    return `<div class="card mesproj" id="m-${p.mes}">
      <button class="linha cab" data-act="proj" data-id="${p.mes}" aria-expanded="${!!aberto}">
        <span><b>${C.nomeMes(p.mes)}</b>${p.atual ? ' <span class="tag">atual</span>' : ''}</span>
        <span class="valor ${p.sobra < 0 ? 'neg' : 'pos'}">${R(p.sobra)}</span></button>
      <div class="pilha" aria-hidden="true"><b class="f" style="width:${fx / base * 100}%"></b><b class="g" style="width:${vr / base * 100}%"></b><b class="i" style="width:${p.invest / base * 100}%"></b><b class="s" style="width:${Math.max(0, p.sobra) / base * 100}%"></b></div>
      <div class="nums"><span>Renda <b>${R(p.renda)}</b></span><span>Fixos <b>${R(fx)}</b></span><span>Variáveis <b>${R(vr)}</b></span>
        <span>Invest. <b>${R(p.invest)}</b></span>${p.parcelasCartao ? `<span>Parcelas cartão <b>${R(p.parcelasCartao)}</b></span>` : ''}
        ${p.caixaFim != null ? `<span>Caixa no fim do mês <b class="${p.caixaFim < 0 ? 'neg' : ''}">${R(p.caixaFim)}</b></span>` : ''}</div>
      <small>${metaTxt}</small>${det}</div>`;
  }).join('');
  const alv = C.alivios(st, C.addMeses(ini, 1), C.addMeses(ini, 48)).filter(a => !ui.cancelar[a.id]);
  return `
  <h1>Caixa e próximos meses</h1>
  ${viewCaixa(cx)}
  ${viewPossoParcelar(cx)}
  <h2>Sobra de cada mês</h2>
  <p class="nota">Sobra = renda prevista − custos fixos − custos variáveis − investimento. Se você já lançou mais do que o orçado (ex.: parcelas), vale o lançado.</p>
  <div class="card form">
    <label class="check"><input type="checkbox" data-opt="semAtipico" ${ui.semAtipico ? 'checked' : ''}> Ignorar gastos atípicos (revisão do carro)</label>
    ${cancelaveis.map(i => `<div class="dupla"><label class="check"><input type="checkbox" data-cancel="${i.id}" ${ui.cancelar[i.id] ? 'checked' : ''}> Simular cancelar ${esc(i.nome.toLowerCase())} (${R(C.valorItem(i, C.addMeses(ini, 3)))}/mês)</label>
      ${ui.cancelar[i.id] ? `<label>a partir de${sel('cancel-mes', mesesOpc, ui.cancelar[i.id], `data-cancelmes="${i.id}"`)}</label>` : ''}</div>`).join('')}
  </div>
  <div class="card"><small>Sobra por mês</small><div class="grafico">${grafico}</div>
    <p class="legenda"><b style="color:var(--f)">●</b> fixos <b style="color:var(--g)">●</b> variáveis <b style="color:var(--i)">●</b> investimento <b style="color:var(--s)">●</b> sobra</p></div>
  <section class="lista">${cards}</section>
  ${alv.length ? `<h2>Quando a sobra aumenta</h2><section class="card lista">${alv.map(a => `<div class="linha"><span>${C.nomeMesCurto(a.mes)} · termina ${esc(a.nome)}</span><b class="pos">+${R(a.valor)}/mês</b></div>`).join('')}</section>` : ''}`;
}

// ================= Patrimônio =================
const difMeses = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + m2 - m1; };
const BASES_META = { resgatavel: 'Investido sem previdência', investido: 'Investido total (com previdência)', liquido: 'Patrimônio líquido (com bens)' };
/** Meta de patrimônio: quanto falta, quanto guardar por mês até a data e quando chega no ritmo atual. */
function cardMetaPatrimonio(p, aportes) {
  const mp = st.settings.metaPatrimonio;
  const atualMes = C.mesAtual(st);
  const form = `<form id="f-meta-pat" class="form">
    <div class="dupla"><label>Quero chegar a (R$)<input name="valor" type="number" step="0.01" min="1" required value="${mp?.valor || ''}" placeholder="Ex.: 100000"></label>
    <label>Até<input name="ate" type="month" required min="${C.addMeses(atualMes, 1)}" value="${mp?.ate || C.addMeses(atualMes, 24)}"></label></div>
    <div class="dupla"><label>Contando${sel('base', BASES_META, mp?.base || 'resgatavel')}</label>
    <label>Rendimento esperado (% ao ano)<input name="rend" type="number" step="0.5" min="0" max="30" value="${mp?.rend ?? 10}"></label></div>
    <button class="primario">${mp ? 'Atualizar meta' : 'Salvar meta'}</button>${mp ? ' <button type="button" class="link" data-act="meta-pat-del">Apagar meta</button>' : ''}</form>`;
  if (!mp) return `<div class="card"><b>🎯 Meta de patrimônio</b><p class="nota">Defina quanto quer juntar e até quando. O app mostra quanto guardar por mês e quando você chega no ritmo atual.</p>${form}</div>`;
  const atual = p[mp.base] || 0;
  const falta = Math.max(0, mp.valor - atual);
  const n = Math.max(1, difMeses(atualMes, mp.ate));
  const r = Math.pow(1 + (+mp.rend || 0) / 100, 1 / 12) - 1;
  const cresc = Math.pow(1 + r, n);
  const porMes = falta <= 0 ? 0 : Math.max(0, r ? (mp.valor - atual * cresc) * r / (cresc - 1) : falta / n);
  const ritmo = mp.base === 'resgatavel' ? aportes.resg : aportes.total;
  let chega = null;
  if (falta <= 0) chega = 0;
  else if (ritmo > 0 || r > 0) { let s = atual; for (let k = 1; k <= 600; k++) { s = s * (1 + r) + Math.max(0, ritmo); if (s >= mp.valor) { chega = k; break; } } }
  const mesChega = chega != null ? C.addMeses(atualMes, chega) : null;
  const noPrazo = mesChega && mesChega <= mp.ate;
  const prog = Math.min(1, atual / mp.valor);
  return `<div class="card meta-pat">
    <div class="linha"><b>🎯 Meta: ${R(mp.valor)} até ${C.nomeMes(mp.ate)}</b><b>${pct(prog)}</b></div>
    <div class="barra ok" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(prog * 100)}"><b style="width:${prog * 100}%"></b></div>
    <div class="linha"><span>${esc(BASES_META[mp.base])} hoje</span><b>${R(atual)}</b></div>
    <div class="linha"><span>Falta</span><b>${R(falta)}</b></div>
    ${falta > 0 ? `<div class="linha"><span>Guardar por mês (${n} meses, rendendo ${mp.rend}% a.a.)</span><b class="pos">${R(porMes)}</b></div>
    <div class="linha"><span>No ritmo atual (${R(ritmo)}/mês)</span><b class="${noPrazo ? 'pos' : 'neg'}">${mesChega ? `chega em ${C.nomeMes(mesChega)}` : 'não chega'}</b></div>
    <p class="nota">${noPrazo ? 'No ritmo atual você chega antes do prazo.' : `Para chegar no prazo, aumente os aportes em ${R(Math.max(0, porMes - ritmo))}/mês.`} Ritmo = média de aportes dos últimos 3 meses.</p>`
    : '<p class="pos">Meta alcançada! 🎉 Defina a próxima.</p>'}
    <details><summary>Mudar a meta</summary>${form}</details></div>`;
}
function viewPatrimonio() {
  const atual = C.mesAtual(st);
  const p = C.patrimonioMes(st, atual);
  const ev = C.evolucaoPatrimonio(st);
  const max = Math.max(...ev.map(e => e.total), 1);
  const kf = v => (v / 1000).toFixed(1).replace('.', ',') + 'k';
  const graf = ev.map(e => `<div class="col2" title="${C.nomeMes(e.mes)}: sem previdência ${R(e.resgatavel)} · previdência ${R(e.previdencia)} · bens ${R(e.bens)}">
      <span class="v">${kf(e.resgatavel)}</span>
      <div class="barras"><b class="bem" style="height:${e.bens / max * 100}%"></b><b class="prev" style="height:${e.previdencia / max * 100}%"></b><b class="inv" style="height:${e.resgatavel / max * 100}%"></b></div>
      <small>${C.nomeMesCurto(e.mes)}</small></div>`).join('');
  const varTd = v => `<td class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${v ? (v > 0 ? '+' : '') + R(v) : '—'}</td>`;
  const tabela = [...ev].reverse().map(e => `<tr><td>${C.nomeMesCurto(e.mes)}</td><td><b>${R(e.resgatavel)}</b></td>${varTd(e.varResg)}
    <td>${e.aportesResg ? R(e.aportesResg) : '—'}</td><td>${R(e.previdencia)}</td><td>${R(e.investido)}</td></tr>`).join('');
  const ultimoAporteResg = ev.slice(-4, -1).reduce((s, e) => s + e.aportesResg, 0) / 3;
  const grupos = Object.entries(C.TIPOS_CONTA).map(([tipo, nome]) => {
    const cs = p.contas.filter(c => c.tipo === tipo && (c.valor || !c.mes || c.mes === atual));
    if (!cs.length) return '';
    return `<h3>${nome} <small>${R(p.porTipo[tipo] || 0)}</small></h3>${cs.map(c => `
      <label class="row saldo"><span><b>${esc(c.nome)}</b><small>${c.desatualizado ? `último valor em ${C.nomeMesCurto(c.mes)}` : c.mes ? 'atualizado' : 'sem saldo'}</small></span>
      <input type="number" step="0.01" name="${c.id}" value="${c.valor || ''}" placeholder="0" inputmode="decimal"></label>`).join('')}`;
  }).join('');
  const meta = st.settings.metaInvest * C.resumoMes(st, C.addMeses(atual, 3)).rendaPrev;
  const ultimoAporte = ev.slice(-4, -1).reduce((s, e) => s + e.aportes, 0) / 3;
  return `
  <h1>Patrimônio</h1>
  <section class="grade">
    <div class="card destaque"><small>Patrimônio líquido (investido + bens − dívidas)</small><div class="valor grande">${R(p.liquido)}</div></div>
    <div class="card"><small>Investido sem previdência</small><div class="valor pos">${R(p.resgatavel)}</div><small>o que você pode usar: investimentos + reservas</small></div>
    <div class="card"><small>Previdência</small><div class="valor">${R(p.previdencia)}</div><small>longo prazo, fora do disponível</small></div>
    <div class="card"><small>Investido total</small><div class="valor">${R(p.investido)}</div><small>com previdência</small></div>
    <div class="card"><small>Bens</small><div class="valor">${R(p.bens)}</div><small>dívidas ${R(p.divida)}</small></div>
  </section>
  ${cardMetaPatrimonio(p, { resg: ultimoAporteResg, total: ultimoAporte })}
  <div class="card"><small>Evolução: sem previdência <b style="color:var(--i)">●</b> previdência <b style="color:#c4b5fd">●</b> bens <b style="color:var(--g)">●</b> · número = sem previdência</small><div class="grafico2">${graf}</div></div>
  <div class="card"><div class="tabela"><table class="cx-tab"><thead><tr><th>Mês</th><th>Sem prev.</th><th>Variação</th><th>Aportes</th><th>Previdência</th><th>Total</th></tr></thead><tbody>${tabela}</tbody></table></div>
    <p class="nota">"Sem prev." = investimentos + reservas, o dinheiro que você pode resgatar. Variação e aportes são dessa parte (inclui rendimentos e resgates, como o lance do consórcio em julho).</p>
    <div class="linha"><span>Aporte médio sem previdência (últimos 3 meses)</span><b>${R(ultimoAporteResg)}/mês</b></div></div>
  <div class="card">
    <b>Quanto você junta em 12 meses</b>
    <div class="linha"><span>No ritmo dos últimos 3 meses (${R(ultimoAporte)}/mês)</span><b>+${R(ultimoAporte * 12)}</b></div>
    <div class="linha"><span>Na meta de ${pct(st.settings.metaInvest)} (${R(meta)}/mês)</span><b class="pos">+${R(meta * 12)}</b></div>
    <p class="nota">Só aportes, sem contar rendimento.</p></div>
  <h2>Atualizar saldos de ${C.nomeMes(atual)}</h2>
  <form id="f-saldos" class="card form">
    <p class="nota">Uma vez por mês, abra o app de cada banco e copie o saldo. O que você não mudar continua com o último valor.</p>
    ${grupos}
    <button class="primario">Salvar saldos</button>
  </form>
  <details class="card"><summary>＋ Nova conta ou bem</summary>
    <form id="f-conta" class="form"><label>Nome<input name="nome" required placeholder="Ex.: Tesouro Selic"></label>
    <div class="dupla"><label>Tipo${sel('tipo', C.TIPOS_CONTA, 'investimento')}</label><label>Saldo atual<input name="valor" type="number" step="0.01" required></label></div>
    <button class="primario">Adicionar</button></form></details>
  <h2>Dívidas <small>${R(p.divida)}</small></h2>
  <section class="lista">${p.divs.map(d => `<div class="card"><div class="linha"><b>${esc(d.nome)}</b><b>${R(d.total)}</b></div>
    <small>${R(d.mensal)}/mês · ${d.parcelas} parcelas · até ${C.nomeMesCurto(d.ate)}</small></div>`).join('')}</section>`;
}

// ================= Análise =================
function viewAnalise() {
  const a = C.analise(st);
  const N = a.meses.length;
  const tab = a.cats.map(c => `
    <div class="cat"><div class="linha"><span class="nome">${esc(c.nome)}</span><span>${R(c.gasto)} <small>/ ${R(c.orcado)} orçado</small></span></div>
    ${barra(c.gasto, c.orcado)}
    <div class="linha sub"><small>${c.estouros ? `estourou ${c.estouros} de ${N} meses` : 'dentro do orçado'}</small>
    <small>${c.excesso > 5 ? `excesso médio ${R(c.excesso)}/mês` : ''}</small></div></div>`).join('');
  const viloes = a.viloes.slice(0, 6).map(v => `<div class="linha"><span>${esc(v.nome)} <small>estourou ${v.estouros}/${N}</small></span><b class="neg">+${R(v.excesso)}/mês</b></div>`).join('');
  let acum = 0, atingiu = false;
  const alav = a.alavancas.map(l => {
    acum += l.valor;
    const marca = !atingiu && a.falta > 0 && acum >= a.falta; if (marca) atingiu = true;
    return `<div class="alav"><div class="linha"><b>${esc(l.nome)}</b><b class="pos">+${R(l.valor)}</b></div>
      <small>${esc(l.det)}</small>${barra(Math.min(acum, a.falta), a.falta || 1)}
      <small>acumulado ${R(acum)} de ${R(a.falta)}${marca ? ' · <b class="pos">meta atingida aqui</b>' : ''}</small></div>`;
  }).join('');
  return `
  <h1>Análise</h1>
  <p class="nota">Média de ${N} meses fechados (${a.meses.map(C.nomeMesCurto).join(', ')}), sem gastos atípicos.</p>
  <section class="grade g4">
    <div class="card"><small>Renda média</small><div class="valor">${R(a.rendaMedia)}</div></div>
    <div class="card"><small>Investido médio</small><div class="valor">${R(a.investMedio)}</div><small>${pct(a.investMedio / (a.rendaMedia || 1))} da renda</small></div>
    <div class="card"><small>Custos fixos</small><div class="valor">${R(a.fixoMedio)}</div><small>${pct(a.fixoMedio / (a.rendaMedia || 1))} da renda</small></div>
    <div class="card"><small>Custos variáveis</small><div class="valor">${R(a.varMedio)}</div><small>${pct(a.varMedio / (a.rendaMedia || 1))} da renda</small></div>
    <div class="card destaque"><small>Sobra média por mês</small><div class="valor ${a.gapMedio < 0 ? 'neg' : 'pos'}">${R(a.gapMedio)}</div></div>
  </section>
  <h2>Onde o dinheiro escapa</h2>
  <div class="card">${viloes || '<p class="vazio">Nenhum item estoura com frequência.</p>'}
    <p class="nota">Itens variáveis que mais passam do orçado, em média por mês.</p></div>
  <h2>Caminho para investir ${pct(st.settings.metaInvest)}</h2>
  <div class="card">
    <div class="linha"><span>Meta (${pct(st.settings.metaInvest)} de ${R(a.ref.rendaPrev)}, ${C.nomeMesCurto(a.ref.mes)})</span><b>${R(a.meta)}</b></div>
    <div class="linha"><span>Investimento já planejado</span><span>${R(a.ref.investPrev)}</span></div>
    <div class="linha"><span>Sobra prevista no orçamento</span><span>${R(a.ref.sobra)}</span></div>
    <div class="linha"><span>Estouro médio do seu histórico</span><span class="neg">−${R(a.excessoMedio)}</span></div>
    <div class="linha total"><span>Falta para a meta</span><b class="${a.falta > 0 ? 'neg' : 'pos'}">${R(a.falta)}</b></div>
  </div>
  <section class="lista">${a.falta > 0 ? alav : '<p class="vazio">Seu orçamento já comporta a meta. Invista a sobra todo mês.</p>'}</section>
  ${viewSimulador(a)}
  <h2>Para onde vai o dinheiro <small>média por mês</small></h2>
  <div class="card">${rosca(partesCat(a.cats), R(a.cats.reduce((s, c) => s + c.gasto, 0)), 'média/mês')}</div>
  <h2>Gasto médio por categoria</h2>
  <section class="lista">${tab}</section>`;
}

// ---------- Simulador de cortes ----------
function itensSim(refMes) {
  return st.items.filter(i => C.valorItem(i, refMes) > 0 &&
    (i.tipo === 'variavel' || (i.tipo === 'fixo' && (i.cancelavel || i.categoria === 'Conforto' || i.categoria === 'Lazer'))))
    .sort((a, b) => C.valorItem(b, refMes) - C.valorItem(a, refMes));
}
function calcSim(refMes) {
  const ref = C.resumoMes(st, refMes);
  let economia = 0;
  for (const [id, v] of Object.entries(ui.sim)) { const it = itemPorId(id); if (it) economia += C.valorItem(it, refMes) - v; }
  const sobra = ref.sobra + economia;
  const podeInvestir = ref.investPrev + Math.max(0, sobra);
  return { ref, economia, sobra, podeInvestir, pctInv: podeInvestir / (ref.rendaPrev || 1) };
}
function simResumoHTML(refMes) {
  const c = calcSim(refMes);
  const meta = st.settings.metaInvest;
  return `<div class="linha"><span>Economia por mês</span><b class="${c.economia > 0 ? 'pos' : c.economia < 0 ? 'neg' : ''}">${c.economia >= 0 ? '+' : ''}${R(c.economia)}</b></div>
    <div class="linha"><span>Sobra em ${C.nomeMesCurto(refMes)}</span><b class="${c.sobra < 0 ? 'neg' : 'pos'}">${R(c.sobra)}</b></div>
    <div class="linha"><span>Investindo plano + sobra</span><b>${R(c.podeInvestir)} <small>(${pct(c.pctInv)} da renda)</small></b></div>
    ${simExcesso > 5 ? `<div class="linha"><small>Se continuar estourando como no histórico (−${R(simExcesso)}/mês)</small><small class="${c.sobra - simExcesso < 0 ? 'neg' : ''}">sobra ${R(c.sobra - simExcesso)}</small></div>` : ''}
    <div class="barra ${c.pctInv >= meta ? 'ok' : 'alerta'}"><b style="width:${Math.min(100, c.pctInv / (meta || 1) * 100)}%"></b></div>
    <small>${(() => {
      const real = (c.ref.investPrev + Math.max(0, c.sobra - simExcesso)) / (c.ref.rendaPrev || 1);
      if (c.pctInv < meta) return `Faltam ${R((meta - c.pctInv) * c.ref.rendaPrev)}/mês para ${pct(meta)}`;
      if (simExcesso > 5 && real < meta) return `<span class="pos">No orçamento bate a meta de ${pct(meta)}</span>, mas no ritmo do histórico ficaria em <b class="neg">${pct(real)}</b>`;
      return `<span class="pos">Bate a meta de ${pct(meta)}</span>`;
    })()} · em 12 meses: <b>${R(c.podeInvestir * 12)}</b></small>`;
}
let simExcesso = 0, simRef = null;
function viewSimulador(a) {
  const refMes = a.ref.mes;
  simExcesso = a.excessoMedio; simRef = refMes;
  const linhas = itensSim(refMes).map(i => {
    const orig = C.valorItem(i, refMes);
    const v = ui.sim[i.id] ?? orig;
    const max = Math.round(Math.max(orig * 1.5, orig + 100) / 10) * 10;
    const dif = orig - v;
    return `<div class="sim-row"><div class="linha"><span>${ic(i, true)}<b>${esc(i.nome)}</b></span>
      <span id="sim-v-${i.id}">${R(v)} <small class="${dif > 0 ? 'pos' : dif < 0 ? 'neg' : ''}">${dif ? (dif > 0 ? '−' : '+') + R(Math.abs(dif)) : ''}</small></span></div>
      <input type="range" min="0" max="${max}" step="10" value="${v}" data-sim="${i.id}" data-orig="${orig}" aria-label="Valor mensal de ${esc(i.nome)}"></div>`;
  }).join('');
  const mudou = Object.keys(ui.sim).length > 0;
  return `<h2>Simular cortes <small>arraste para ver o impacto</small></h2>
  <div class="card sim-resumo" id="sim-resumo">${simResumoHTML(refMes)}</div>
  <div class="card">${linhas}
    <div class="acoes"><button data-act="sim-reset" ${mudou ? '' : 'disabled'}>Zerar</button>
    <button class="primario" data-act="sim-aplicar" data-id="${refMes}" ${mudou ? '' : 'disabled'}>Aplicar ao orçamento a partir de ${C.nomeMesCurto(refMes)}</button></div>
    <p class="nota">Nada muda no orçamento até você tocar em "Aplicar".</p></div>`;
}
function atualizarSim() {
  const box = $('#sim-resumo'); if (!box) return;
  box.innerHTML = simResumoHTML(simRef);
  for (const [id, v] of Object.entries(ui.sim)) {
    const el = document.getElementById('sim-v-' + id); const inp = document.querySelector(`[data-sim="${id}"]`);
    if (!el || !inp) continue;
    const dif = +inp.dataset.orig - v;
    el.innerHTML = `${R(v)} <small class="${dif > 0 ? 'pos' : dif < 0 ? 'neg' : ''}">${dif ? (dif > 0 ? '−' : '+') + R(Math.abs(dif)) : ''}</small>`;
  }
  document.querySelectorAll('[data-act=sim-reset],[data-act=sim-aplicar]').forEach(b => { b.disabled = false; });
}

// ================= Mais =================
function viewMais() {
  const tabs = { orcamento: 'Orçamento', categorias: 'Categorias', pessoas: 'A receber', dados: 'Dados' };
  const nav = `<div class="seg abas">${Object.entries(tabs).map(([k, l]) => `<button data-act="sub" data-id="${k}" class="${ui.sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const v = { orcamento: viewOrcamento, categorias: viewCategorias, pessoas: viewPessoas, dados: viewDados }[ui.sub] || viewOrcamento;
  return `${nav}${v()}`;
}
function viewCategorias() {
  const usos = {};
  for (const i of st.items) if (i.tipo === 'fixo' || i.tipo === 'variavel') usos[i.categoria] = (usos[i.categoria] || 0) + 1;
  const linhas = categorias().map(c => {
    const [icone, cor] = infoCat(c);
    return `<div class="card cat-edit"><span class="ic" style="--c:${cor}">${icone}</span>
      <div class="cat-campos">
        <input value="${esc(c)}" data-catedit="${esc(c)}" data-campo="nome" aria-label="Nome da categoria">
        <small>${usos[c] || 0} itens</small></div>
      <input value="${esc(icone)}" data-catedit="${esc(c)}" data-campo="icone" class="emoji" maxlength="4" aria-label="Ícone (emoji)">
      <input type="color" value="${cor}" data-catedit="${esc(c)}" data-campo="cor" aria-label="Cor"></div>`;
  }).join('');
  return `<p class="nota">Toque no nome para renomear (muda em todos os itens). No ícone, use um emoji (no Windows: tecla Windows + ponto).</p>
  <form id="f-cat" class="card form"><b>＋ Nova categoria</b>
    <div class="dupla"><label>Nome<input name="nome" required placeholder="Ex.: Escola"></label>
    <label>Ícone (emoji)<input name="icone" maxlength="4" placeholder="🎒"></label></div>
    <button class="primario">Criar categoria</button></form>
  <section class="lista">${linhas}</section>`;
}
function viewOrcamento() {
  const m = ui.mes;
  const nomes = { renda: 'Entradas', investimento: 'Investimentos', fixo: 'Custos fixos', variavel: 'Custos variáveis' };
  const grupos = Object.keys(nomes).map(tipo => {
    const its = st.items.filter(i => i.tipo === tipo && (C.valorItem(i, m) || i.base != null && (!i.fim || i.fim >= m)))
      .sort((a, b) => C.valorItem(b, m) - C.valorItem(a, m));
    const total = its.reduce((s, i) => s + C.valorItem(i, m), 0);
    return `<div class="sec-cab"><h2>${nomes[tipo]}</h2><b>${R(total)}</b></div><section class="lista">${its.map(i => `
      <details class="card orc"><summary><span>${esc(i.nome)}${i.atipico ? ' <span class="tag">atípico</span>' : ''}${i.cancelavel ? ' <span class="tag">avaliando cancelar</span>' : ''}<small>${esc(i.categoria)}${i.base != null ? ` · ${R(i.base)}/mês${i.fim ? ' até ' + C.nomeMesCurto(i.fim) : ''}` : ' · só meses específicos'}</small></span>
        <input type="number" step="1" value="${Math.round(C.valorItem(i, m))}" data-orc="${i.id}" data-campo="mes" aria-label="Valor de ${esc(i.nome)} em ${C.nomeMes(m)}"></summary>
        ${i.obs ? `<p class="nota">${esc(i.obs)}</p>` : ''}
        <label>Nome<input value="${esc(i.nome)}" data-orc="${i.id}" data-campo="nome"></label>
        <div class="dupla"><label>Valor todo mês<input type="number" step="1" value="${i.base ?? ''}" data-orc="${i.id}" data-campo="base" placeholder="—"></label>
        <label>Categoria<input value="${esc(i.categoria)}" data-orc="${i.id}" data-campo="categoria" list="cats"></label></div>
        <div class="dupla"><label>Começa em<input type="month" value="${i.inicio || ''}" data-orc="${i.id}" data-campo="inicio"></label>
        <label>Termina em<input type="month" value="${i.fim || ''}" data-orc="${i.id}" data-campo="fim"></label></div>
        ${i.tipo === 'fixo' || i.tipo === 'variavel' ? `<label>Tipo de custo${sel('tipo', { fixo: 'Fixo', variavel: 'Variável' }, i.tipo, `data-orc="${i.id}" data-campo="tipo"`)}</label>` : ''}
        <button class="perigo" data-act="item-del" data-id="${i.id}">Excluir item</button></details>`).join('')}</section>`;
  }).join('');
  return `${navMes()}
  <details class="card" ${ui.aberto.novoItem ? 'open' : ''}><summary>＋ Novo item no orçamento</summary>
  <form id="f-item" class="form">
    <label>Nome<input name="nome" required placeholder="Ex.: Escola de natação"></label>
    <div class="dupla"><label>Tipo${sel('tipo', { variavel: 'Custo variável', fixo: 'Custo fixo', renda: 'Entrada', investimento: 'Investimento' }, 'variavel')}</label>
    <label>Categoria${campoCategoria('categoria', 'Lazer')}</label></div>
    <div class="dupla"><label>Valor (por mês / por parcela)<input name="base" type="number" step="0.01" required></label>
    <label>Vale para${sel('vale', { todo: 'Todo mês', parc: 'Parcelado (nº de vezes)', mes: 'Só ' + C.nomeMesCurto(m) }, 'todo')}</label></div>
    <div class="dupla"><label>A partir de<input name="inicio" type="month" value="${m}" required></label>
    <label>Nº de parcelas <small>(se parcelado)</small><input name="vezes" type="number" min="2" max="120" placeholder="Ex.: 10"></label></div>
    <label>Até (opcional, para "todo mês")<input name="fim" type="month"></label>
    <button class="primario">Adicionar</button>
  </form></details>
  <datalist id="cats">${categorias().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
  <div class="seg abas">${[['lista', 'Lista'], ['tabela', 'Tabela por mês'], ['cartoes', 'Por cartão']].map(([k, l]) => `<button data-act="orc-modo" data-id="${k}" class="${ui.orcModo === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  ${ui.orcModo === 'tabela' ? viewOrcTabela() : ui.orcModo === 'cartoes' ? viewFaturas() : `<p class="nota">O número ao lado de cada item é o valor de ${C.nomeMes(m)}. Toque no item para mudar o valor de todo mês, até quando vai ou se é fixo/variável.</p>
  ${grupos}`}`;
}

/** Fatura de cada cartão que vence no mês: para bater com a fatura do banco. */
function viewFaturas() {
  const m = ui.mes;
  const cartao = C.CARTOES.includes(ui.cartao) ? ui.cartao : C.CARTOES[0];
  const fats = Object.fromEntries(C.CARTOES.map(c => [c, C.fatura(st, c, m)]));
  const f = fats[cartao], cfg = f.cfg;
  const banco = c => st.faturasBanco?.[c]?.[m];
  const difTxt = (fb, lanc) => {
    const d = Math.round((fb.total - lanc) * 100) / 100;
    return Math.abs(d) < 1 ? '<span class="pos">✓ bate</span>' : `<span class="neg">${d > 0 ? 'faltam' : 'sobram'} ${R(Math.abs(d))}</span>`;
  };
  const resumo = `<div class="grade cartoes">${C.CARTOES.map(c => `<button class="card cartao-res ${c === cartao ? 'on' : ''}" data-act="cartao" data-id="${esc(c)}">
    <small>💳 ${esc(c)}</small><b>${R(fats[c].total)}</b><small>${fats[c].linhas.length} lançamentos</small>
    ${banco(c) ? `<small>banco ${R(banco(c).total)} · ${difTxt(banco(c), fats[c].total)}</small>` : ''}</button>`).join('')}</div>`;
  const fb = banco(cartao);
  const comparar = fb ? `<div class="conta">
      <div class="linha"><span>Fatura do banco${fb.aberta ? ' <small>(em aberto, ainda muda)</small>' : ''}</span><b>${R(fb.total)}</b></div>
      <div class="linha"><span>Lançado no app</span><span>${R(f.total)}</span></div>
      <div class="linha total"><span>Diferença</span><b>${difTxt(fb, f.total)}</b></div>
      <small>vence ${fmtISO(fb.vencimento)} · lido do banco em ${new Date(fb.em).toLocaleDateString('pt-BR')}${Math.abs(fb.total - f.total) >= 1 ? ` · ${fb.total > f.total ? 'falta lançar algo (ou veio de outro cartão)' : 'há lançamento a mais ou no cartão errado'}` : ''}</small></div>`
    : `<p class="nota">${logadoNuvem() ? 'Sem o valor do banco para esta fatura.' : 'Entre na nuvem para ler o valor da fatura no banco.'}</p>`;
  const linhas = f.linhas.map(t => {
    const it = itemPorId(t.item);
    return `<button class="lanc ${t.valor < 0 ? 'renda' : 'despesa'}" data-act="editar" data-id="${t.id}">
      ${ic(it || { id: '', categoria: 'Outros' }, true)}<div><b>${esc(t.desc)}</b><small>${fmtISO(t.data)} · ${esc(it?.nome || 'sem item')}${t.parcela ? ' · parcela ' + t.parcela : ''}${t.origem === 'banco' ? ' · banco' : ''}${t.pessoa ? ' · de ' + esc(t.pessoa) : ''}</small></div>
      <span class="${t.valor < 0 ? 'pos' : ''}">${t.valor < 0 ? '+' : ''}${R(Math.abs(t.valor))}</span></button>`;
  }).join('');
  return `<p class="nota">Fatura que <b>vence em ${C.nomeMes(m)}</b>, com as compras no crédito, as parcelas que caem nela e os estornos. Use ‹ › para trocar de fatura.</p>
  ${resumo}
  <div class="card form">
    <div class="linha"><b>💳 ${esc(cartao)}</b><b>${R(f.total)}</b></div>
    <small>${cfg.fecha ? `Compras de ${fmtISO(f.periodo.de)} a ${fmtISO(f.periodo.ate)}` : `Sem dia de fechamento: mostra as compras de ${C.nomeMes(C.addMeses(m, -1))}. Informe os dias abaixo para bater com o banco.`}</small>
    <div class="dupla"><label>Fecha no dia<input type="number" min="1" max="31" value="${cfg.fecha || ''}" data-cartao-cfg="${esc(cartao)}" data-campo="fecha" placeholder="Ex.: 3"></label>
    <label>Vence no dia<input type="number" min="1" max="31" value="${cfg.vence || ''}" data-cartao-cfg="${esc(cartao)}" data-campo="vence" placeholder="Ex.: 10"></label></div>
    ${comparar}
    ${logadoNuvem() ? `<button data-act="faturas-banco" ${ui.lendoFaturas ? 'disabled' : ''}>${ui.lendoFaturas ? 'Lendo os bancos…' : 'Atualizar valores das faturas no banco'}</button>` : ''}
  </div>
  <section class="lista">${linhas || '<p class="vazio">Nenhum lançamento nesta fatura.</p>'}</section>
  <p class="nota">Ficou faltando algo? Confira se o lançamento está com a conta <b>${esc(cartao)}</b> e a forma <b>Crédito</b> ou <b>Parcelado</b>. Os lançamentos que vieram da planilha não entram aqui (são só totais).</p>`;
}

/** Orçamento como na planilha: itens nas linhas, meses nas colunas (orçado e realizado). */
function viewOrcTabela() {
  const atual = C.mesAtual(st);
  const meses = Array.from({ length: 6 }, (_, k) => C.addMeses(ui.mes, k - 2));
  const movs = C.movimentos(st);
  const res = meses.map(m => C.resumoMes(st, m, {}, movs));
  const nomes = { renda: 'Entradas', investimento: 'Investimentos', fixo: 'Custos fixos', variavel: 'Custos variáveis' };
  const cab = `<tr><th>Item</th>${meses.map(m => `<th class="${m === atual ? 'atual' : ''}">${C.nomeMesCurto(m)}</th>`).join('')}</tr>`;
  const cel = (l, m, id) => {
    const editavel = !String(id).startsWith('_sem_');
    const orc = l?.orcado || 0, gasto = l?.gasto || 0;
    const mostraReal = m <= atual && (orc || gasto);
    const estourou = l && l.tipo !== 'renda' && gasto > orc * 1.02 && gasto > 0;
    const topo = editavel
      ? `<input class="cel" type="number" step="1" value="${orc ? Math.round(orc) : ''}" placeholder="—" data-orc="${id}" data-campo="mesX" data-mes="${m}" aria-label="Orçado em ${C.nomeMesCurto(m)}">`
      : (orc ? R(orc) : '—');
    return `<td class="${m === atual ? 'atual' : ''}">${topo}${mostraReal ? `<small class="${estourou ? 'neg' : ''}">${R(gasto)}</small>` : ''}</td>`;
  };
  let corpo = '';
  for (const tipo of Object.keys(nomes)) {
    const ids = [...new Set(res.flatMap(r => r.linhas[tipo].filter(l => l.orcado || l.gasto).map(l => l.id)))];
    const nomeDe = id => res.map(r => r.linhas[tipo].find(l => l.id === id)).find(Boolean).nome;
    ids.sort((a, b) => Math.max(...res.map(r => r.linhas[tipo].find(l => l.id === b)?.orcado || 0)) - Math.max(...res.map(r => r.linhas[tipo].find(l => l.id === a)?.orcado || 0)));
    corpo += `<tr class="grupo"><td colspan="${meses.length + 1}">${nomes[tipo]}</td></tr>`;
    corpo += ids.map(id => `<tr><td title="${esc(nomeDe(id))}">${esc(nomeDe(id))}</td>${res.map((r, k) => cel(r.linhas[tipo].find(l => l.id === id), meses[k], id)).join('')}</tr>`).join('');
    corpo += `<tr class="total"><td>Total</td>${res.map((r, k) => `<td class="${meses[k] === atual ? 'atual' : ''}">${R(r.tot[tipo].orcado)}${meses[k] <= atual ? `<small>${R(r.tot[tipo].real)}</small>` : ''}</td>`).join('')}</tr>`;
  }
  corpo += `<tr class="sobra"><td>Sobra</td>${res.map((r, k) => `<td class="${meses[k] === atual ? 'atual' : ''} ${r.sobra < 0 ? 'neg' : 'pos'}">${R(r.sobra)}</td>`).join('')}</tr>`;
  return `<p class="nota">Em cima o orçado (toque para editar; vale só para aquele mês), embaixo o realizado (vermelho quando passou). Use ‹ › para trocar os meses.</p>
    <div class="card tabela orc-tab"><table><thead>${cab}</thead><tbody>${corpo}</tbody></table></div>`;
}
function viewPessoas() {
  const movs = C.movimentos(st);
  const pend = PESSOAS.filter(p => p !== 'Pai').map(p => {
    const ts = st.transactions.filter(t => t.pessoa === p && !t.recebido);
    if (!ts.length) return '';
    const tot = ts.reduce((s, t) => s + t.valor, 0);
    return `<div class="card"><div class="linha"><b>${p}</b><b>${R(tot)}</b></div>${ts.map(t => `
      <div class="linha sub"><span>${fmtISO(t.data)} · ${esc(t.desc)}</span><span>${R(t.valor)} <button class="peq" data-act="recebido" data-id="${t.id}">Recebido</button></span></div>`).join('')}</div>`;
  }).join('');
  const fin = itemPorId('financiamento-carro-pai');
  const ini = C.mesAtual(st);
  let paiHtml = '';
  if (fin) {
    const linhas = Array.from({ length: 6 }, (_, k) => {
      const m = C.addMeses(ini, k);
      const parc = C.valorItem(fin, m);
      const ab = movs.filter(t => t.mes === m && t.pessoa === 'Pai').reduce((s, t) => s + t.valor, 0);
      return `<div class="linha sub"><span>${C.nomeMesCurto(m)}</span><span>parcela ${R(parc)} − compras dele ${R(ab)} = <b>${R(parc - ab)}</b></span></div>`;
    }).join('');
    let restante = 0;
    for (let m = ini; fin.fim && m <= fin.fim; m = C.addMeses(m, 1)) restante += C.valorItem(fin, m);
    paiHtml = `<h2>Pai · financiamento do carro</h2><div class="card">
      <div class="linha"><span>Saldo restante até ${fin.fim ? C.nomeMesCurto(fin.fim) : '?'}</span><b>${R(restante)}</b></div>
      <p class="nota">Ao lançar algo que ele usou no seu cartão, em "Mais opções" escolha "Compra de outra pessoa: Pai". O valor abate a parcela do mês.</p>${linhas}</div>`;
  }
  return `<p class="nota">Aqui ficam as compras que você faz no seu cartão para outras pessoas (Mãe, Thayse...) e que elas te devolvem. Elas não pesam no seu orçamento. Ao lançar, abra "Mais opções" e escolha "Compra de outra pessoa". Quando a pessoa te pagar, toque em "Recebido".</p>
  <h2>A receber</h2>${pend || '<p class="vazio">Ninguém te deve nada agora. Em "Mais opções" do lançamento, marque "Compra de outra pessoa".</p>'}${paiHtml}`;
}
function statusArmazenamento() {
  const a = C.armazenamento;
  const quando = st.salvoEm ? new Date(st.salvoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const arq = !C.temServidor ? '' : {
    arquivo: `<span class="pos">● Salvo no arquivo do OneDrive</span><small>dados-app/financas.json · última gravação ${quando} · cópia diária em dados-app/backups</small>`,
    salvando: `<span>● Salvando no arquivo…</span><small>&nbsp;</small>`,
    erro: `<span class="neg">● Não consegui gravar no arquivo</span><small>${esc(a.erro)} · os dados continuam neste navegador</small>`,
    local: `<span class="alerta-txt">● Só neste navegador</span><small>Feche o servidor antigo e abra o app com "python app/servidor.py" para salvar em arquivo.</small>`,
  }[a.status];
  const nuvem = {
    off: C.temServidor ? '' : `<span class="alerta-txt">● Nuvem não configurada</span><small>Os dados ficam só neste aparelho.</small>`,
    deslogado: `<span class="alerta-txt">● Nuvem: fora da conta</span><small>Entre abaixo para sincronizar com o celular.</small>`,
    ok: `<span class="pos">● Sincronizado com a nuvem</span><small>${esc(C.emailNuvem())} · última alteração ${quando}</small>`,
    salvando: `<span>● Enviando para a nuvem…</span><small>&nbsp;</small>`,
    erro: `<span class="neg">● Não consegui falar com a nuvem</span><small>${esc(a.nuvemErro)} · as mudanças ficam neste aparelho e sobem quando voltar a conexão</small>`,
  }[a.nuvem];
  return [arq, nuvem].filter(Boolean).map(h => `<div class="status-linha">${h}</div>`).join('');
}
function formLogin(titulo) {
  return `<form id="f-login" class="card form"><b>${titulo}</b>
    <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
    <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
    ${ui.loginErro ? `<p class="neg">${esc(ui.loginErro)}</p>` : ''}
    <button class="primario" ${ui.entrando ? 'disabled' : ''}>${ui.entrando ? 'Entrando…' : 'Entrar'}</button></form>`;
}
function viewLogin() {
  return `<div class="login"><h1>Finanças Moa</h1><p class="nota">Entre com a sua conta para ver e lançar os seus dados.</p>${formLogin('Entrar')}</div>`;
}
function cardNuvem() {
  const a = C.armazenamento;
  if (a.nuvem === 'off') return '';
  if (a.nuvem === 'deslogado') return formLogin('Entrar na nuvem');
  let ant = C.copiaAnterior();
  if (ant && ant.salvoEm === st.salvoEm) ant = null; // cópia igual à versão atual: nada a restaurar
  return `<div class="card form"><b>Nuvem</b>
    <p class="nota">Tudo o que você lança aqui vai para a nuvem e aparece no celular e no PC.</p>
    ${ant ? `<p class="nota">Há uma cópia guardada deste aparelho (de ${ant.salvoEm ? new Date(ant.salvoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '?'}), de antes da última troca pela versão da nuvem.</p>` : ''}
    <div class="acoes">${ant ? '<button data-act="usar-anterior">Usar a cópia guardada</button>' : ''}<button data-act="nuvem-sair">Sair da conta</button></div></div>`;
}
/** "dd/mm/aaaa hh:mm" → "aaaa-mm-dd" */
const isoDeBR = s => { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : C.hojeISO(); };
function blocoCorte(imp) {
  const corte = imp.corte || isoDeBR(imp.dados.modificado);
  const pv = C.previaCorte(st, corte);
  return `<div class="saldo-item"><b>A planilha vale até
    <input type="date" id="planilha-corte" value="${esc(corte)}" max="${C.hojeISO()}"></b>
    <p class="nota">O realizado até essa data fica <b>igual ao da planilha</b>. Saem ${pv.sai} lançamentos do app/bancos até essa data (${R(pv.valorSai)}), porque a planilha já tem esses valores.
    Ficam as compras de outras pessoas (A receber)${pv.parcelados ? ` e ${pv.parcelados} compras parceladas` : ''}.
    Depois dessa data vale o que você lançar no app e o que vier dos bancos (a busca dos bancos começa no dia seguinte).</p>
    <button class="primario" data-act="planilha-corte">Usar a planilha até ${fmtISO(corte)}</button></div>`;
}
function viewDados() {
  const imp = ui.planilha;
  const ultima = st.planilha ? `Última atualização: ${esc(st.planilha.arquivo)} (salva em ${esc(st.planilha.modificado)})` : 'Ainda não atualizado pela planilha neste app.';
  return `
  <div class="card status-arq" id="status-arq">${statusArmazenamento()}</div>
  ${cardNuvem()}
  ${!C.temServidor ? '' : `<div class="card form"><b>Atualizar com a planilha</b>
    <p class="nota">Lê a planilha "Planejamento Financeiro" salva mais recentemente nesta pasta. O orçado e os saldos dos meses da planilha são atualizados.
    O que você lançou no app <b>fica</b>: do realizado da planilha só entra a diferença, para não duplicar.</p>
    <p class="nota">${ultima}</p>
    ${imp?.erro ? `<p class="neg">${esc(imp.erro)}</p>` : ''}
    ${imp?.dados ? `<div class="saldo-item"><b>${esc(imp.dados.arquivo)}</b><br><small>salva em ${esc(imp.dados.modificado)} · ${imp.dados.items.length} itens · ${imp.dados.transactions.length} valores realizados · patrimônio de ${Object.keys(imp.dados.patrimonio?.saldos || {}).length} meses</small></div>
      ${blocoCorte(imp)}
      <div class="acoes"><button data-act="planilha-cancel">Cancelar</button><button data-act="planilha-ok">Só completar (juntar)</button></div>`
      : C.armazenamento.status === 'local'
        ? `<p class="neg">O servidor do PC não está rodando. Na pasta Financias, rode <b>python app/servidor.py</b>, deixe a janela aberta e aperte Ctrl+F5.</p>`
        : `<button class="primario" data-act="planilha-ler">${imp?.lendo ? 'Lendo a planilha…' : 'Ler planilha'}</button>`}
  </div>`}
  <form id="f-config" class="card form">
    <div class="dupla"><label>Dia do salário (entradas a partir desse dia pagam o mês seguinte)<input name="diaCiclo" type="number" min="1" max="28" value="${st.settings.diaCiclo}"></label>
    <label>Meta de investimento (%)<input name="meta" type="number" min="0" max="80" value="${Math.round(st.settings.metaInvest * 100)}"></label></div>
    <button class="primario">Salvar</button></form>
  <div class="card form">
    <p class="nota">Backup manual extra: baixe um arquivo com tudo, para guardar onde quiser.</p>
    <div class="acoes"><button data-act="exportar">Baixar backup (.json)</button>
    <label class="botao">Restaurar backup<input type="file" id="restaurar" accept=".json" hidden></label></div>
    ${C.temServidor ? '<button class="perigo" data-act="reset">Voltar aos dados da planilha</button>' : ''}
  </div>
  <div class="card"><b>Próximas fases</b>
    <p class="nota">1. Lançamentos automáticos de Itaú, C6, Nubank e XP via Pluggy (plano gratuito), com o extrato OFX como alternativa.<br>
    2. Alertas quando uma categoria passar de 80%.</p></div>`;
}

// ================= Roteamento e eventos =================
const VIEWS = { mes: viewMes, lancamentos: viewLancamentos, proximos: viewProximos, patrimonio: viewPatrimonio, analise: viewAnalise, mais: viewMais };
const COM_FAB = new Set(['mes', 'lancamentos', 'proximos']);
function render() {
  let rota = location.hash.slice(1) || 'mes';
  if (rota === 'lancar') rota = 'lancamentos';
  // Fora do PC e sem conta: só a tela de entrar (o app publicado não traz dados embutidos).
  const gate = !C.temServidor && C.armazenamento.nuvem === 'deslogado';
  document.body.classList.toggle('so-login', gate);
  if (gate) { $('#app').innerHTML = viewLogin(); $('#fab').hidden = true; return; }
  const v = VIEWS[rota] || viewMes;
  $('#app').innerHTML = v();
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + rota));
  $('#fab').hidden = !COM_FAB.has(rota);
}
let toastT;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 2200);
}
function pagar(id, valor) {
  const it = itemPorId(id); if (!it || !(valor > 0)) return;
  st.transactions.push({ id: C.uid(), data: C.dataNoMes(st, ui.mes), desc: it.nome, valor: Math.round(valor * 100) / 100, tipo: TIPO_LANC[it.tipo], item: id, forma: 'debito', parcelas: 1, conta: 'Nubank', origem: 'manual' });
}

document.addEventListener('click', e => {
  if (e.target.matches('summary input, summary select')) { e.preventDefault(); return; } // não abre/fecha o item ao editar o valor
  const b = e.target.closest('[data-act]'); if (!b) return;
  const { act, id, d } = b.dataset;
  if (act === 'mes') { ui.mes = C.addMeses(ui.mes, +d); render(); }
  else if (act === 'add') { abrirSheet({ item: id }); }
  else if (act === 'editar') { editarSheet(id); }
  else if (act === 'fechar') { ui.sheet = null; ui.fecharDepois = null; renderSheet(); }
  else if (act === 'chip') { lerSheet(); ui.sheet.item = id; renderSheet(); $('#sheet [name=valor]')?.focus(); }
  else if (act === 'sheet-tipo') { lerSheet(); ui.sheet.tipo = id; ui.sheet.item = ''; renderSheet(); }
  else if (act === 'sheet-forma') {
    lerSheet(); ui.sheet.forma = id;
    if (C.ehCredito(ui.sheet) && !C.CARTOES.includes(ui.sheet.conta)) ui.sheet.conta = C.CARTOES[0];
    renderSheet();
  }
  else if (act === 'sheet-del') {
    if (confirm('Excluir este lançamento?')) { st.transactions = st.transactions.filter(t => t.id !== ui.sheet.editId); ui.sheet = null; salvar(); renderSheet(); render(); toast('Lançamento excluído'); }
  }
  else if (act === 'pagar') { abrirSheet({ item: id, preset: { valor: Math.round(+b.dataset.v * 100) / 100 } }); }
  else if (act === 'pagar-todos') {
    const r = C.resumoMes(st, ui.mes);
    const pend = r.linhas.fixo.filter(l => l.orcado - l.gasto > 0.5);
    if (confirm(`Lançar ${pend.length} contas fixas como pagas (${R(pend.reduce((s, l) => s + l.orcado - l.gasto, 0))})?`)) {
      pend.forEach(l => pagar(l.id, l.orcado - l.gasto)); salvar(); render(); toast(`${pend.length} contas lançadas`);
    }
  }
  else if (act === 'proj') { ui.aberto['p' + id] = !ui.aberto['p' + id]; render(); document.getElementById('m-' + id)?.scrollIntoView({ block: 'nearest' }); }
  else if (act === 'sub') { ui.sub = id; render(); }
  else if (act === 'orc-modo') { ui.orcModo = id; render(); }
  else if (act === 'f-conta') { ui.fConta = id; render(); }
  else if (act === 'cartao') { ui.cartao = id; render(); }
  else if (act === 'ver-fatura') {
    // A fatura que vence no mês seguinte é a das compras deste mês (na maioria dos casos).
    ui.cartao = id; ui.sub = 'orcamento'; ui.orcModo = 'cartoes'; ui.mes = C.addMeses(ui.mes, 1);
    if (location.hash === '#mais') render(); else location.hash = '#mais';
  }
  else if (act === 'parc-lancar') {
    const p = ui.parc;
    abrirSheet({ preset: { tipo: 'despesa', forma: 'parcelado', parcelas: Math.max(2, +p.vezes || 2), valorModo: 'parcela', valor: p.valor, mesOrc: p.inicio } });
  }
  else if (act === 'planilha-ler') {
    ui.planilha = { lendo: true }; render();
    fetch('/api/planilha', { cache: 'no-store' }).then(r => r.json()).then(d => {
      ui.planilha = d.erro ? { erro: d.erro } : { dados: d }; render();
    }).catch(err => { ui.planilha = { erro: 'Não consegui ler a planilha: ' + err.message }; render(); });
  }
  else if (act === 'planilha-cancel') { ui.planilha = null; render(); }
  else if (act === 'planilha-corte') {
    const corte = $('#planilha-corte')?.value || isoDeBR(ui.planilha.dados.modificado);
    if (!confirm(`A planilha vai valer até ${fmtISO(corte)}/${corte.slice(0, 4)}. Os lançamentos do app e dos bancos até essa data serão trocados pelo realizado da planilha. Continuar?`)) return;
    try { localStorage.setItem('financas-moa-v1-anterior', JSON.stringify(st)); } catch { /* ignora */ }
    const r = C.substituirPlanilha(st, ui.planilha.dados, corte);
    ui.planilha = null; ui.bancos = null; salvar(); render();
    alert(`Pronto! A planilha vale até ${fmtISO(corte)}.\n\n• ${r.removidos} lançamentos do app/bancos trocados pela planilha\n• ${r.lancPlanilha} valores realizados da planilha\n• ${r.itensAtualizados} itens com orçado atualizado, ${r.itensNovos} itens novos\n• Patrimônio: ${r.mesesPatrimonio} meses${r.parcelados ? `\n• ${r.parcelados} compras parceladas mantidas` : ''}\n\nA versão anterior ficou guardada (Dados → Nuvem → Usar a cópia guardada).`);
  }
  else if (act === 'planilha-ok') {
    const r = C.mesclarPlanilha(st, ui.planilha.dados);
    ui.planilha = null; salvar(); render();
    alert(`Atualizado!\n\n• ${r.itensAtualizados} itens com orçado atualizado, ${r.itensNovos} itens novos\n• ${r.lancPlanilha} valores realizados da planilha\n• ${r.complementos} diferenças (você já tinha lançado parte no app)\n• Patrimônio: ${r.mesesPatrimonio} meses`);
  }
  else if (act === 'sim-reset') { ui.sim = {}; render(); }
  else if (act === 'sim-aplicar') {
    const ref = id;
    const mud = Object.entries(ui.sim).filter(([i, v]) => C.valorItem(itemPorId(i), ref) !== v);
    if (!mud.length) return;
    const txt = mud.map(([i, v]) => `${itemPorId(i).nome}: ${R(C.valorItem(itemPorId(i), ref))} → ${R(v)}`).join('\n');
    if (!confirm(`Aplicar ao orçamento a partir de ${C.nomeMes(ref)}?\n\n${txt}`)) return;
    for (const [i, v] of mud) {
      const it = itemPorId(i);
      if (it.base != null && it.inicio && it.inicio <= ref) it.base = v;
      else Object.assign(it, { base: v, inicio: ref, fim: it.fim || null });
    }
    ui.sim = {}; salvar(); render(); toast('Orçamento atualizado');
  }
  else if (act === 'recebido') { const t = st.transactions.find(t => t.id === id); if (t) { t.recebido = true; salvar(); render(); } }
  else if (act === 'item-del') { e.preventDefault(); if (confirm('Excluir este item do orçamento?')) { st.items = st.items.filter(i => i.id !== id); salvar(); render(); } }
  else if (act === 'imp-cancel') { ui.imp = null; render(); }
  else if (act === 'bancos-buscar') {
    const desde = $('#bancos-desde')?.value || desdeSugerido();
    ui.bancos = { desde, buscando: true }; ui.imp = null; render();
    C.buscarBancos(desde).then(resp => {
      guardarBancos(resp);
      const linhas = marcarLinhas(deBancos(resp, ui.impOpts.conta)).sort((a, b) => b.data.localeCompare(a.data));
      ui.bancos = { desde, resp };
      if (linhas.length) { ui.imp = linhas; ui.imp.bancos = true; }
      else ui.bancos.erro = `Nenhum lançamento confirmado desde ${fmtISO(desde)}.`;
    }).catch(err => {
      ui.bancos = { desde, erro: err instanceof TypeError ? 'Sem conexão com a internet.' : err.message };
    }).finally(render);
  }
  else if (act === 'meta-pat-del') { if (confirm('Apagar a meta de patrimônio?')) { delete st.settings.metaPatrimonio; salvar(); render(); } }
  else if (act === 'ir-fechamento') { ui.mes = id; render(); window.scrollTo(0, 0); }
  else if (act === 'investir-sobra') {
    const it = itemDaSobra();
    ui.fecharDepois = id; // ao salvar o investimento, o mês é fechado
    abrirSheet({ item: it.id, preset: { valor: +b.dataset.v, mesOrc: id, data: C.hojeISO(), desc: `Sobra de ${C.nomeMes(id)}` } });
  }
  else if (act === 'mes-fechar') {
    const r = C.resumoMes(st, id);
    (st.fechamentos ??= {})[id] = { em: new Date().toISOString(), renda: r.rendaReal, gasto: r.gasto, investido: r.investReal, sobra: Math.round(r.sobra * 100) / 100 };
    salvar(); render(); toast(`${C.nomeMes(id)} fechado`);
  }
  else if (act === 'mes-reabrir') { delete st.fechamentos[id]; salvar(); render(); }
  else if (act === 'caixa-bancos') {
    const b = saldoBancos();
    st.caixa = { valor: b.total, data: (b.em ? new Date(new Date(b.em).getTime() - 3 * 36e5) : new Date()).toISOString().slice(0, 10) };
    salvar(); render(); toast(`Caixa: ${R(b.total)}`);
  }
  else if (act === 'faturas-banco') {
    ui.lendoFaturas = true; render();
    C.buscarBancos(C.hojeISO()).then(resp => {
      guardarBancos(resp);
      if (!resp.faturas) alert('A função "pluggy" do Supabase ainda é a versão antiga: cole o código novo de ferramentas/supabase-funcao-pluggy.ts e faça o deploy.');
      else toast('Valores das faturas atualizados');
    }).catch(err => alert(err instanceof TypeError ? 'Sem conexão com a internet.' : err.message))
      .finally(() => { ui.lendoFaturas = false; render(); });
  }
  else if (act === 'imp-desfazer') {
    const u = ultimaImportacao();
    if (u && confirm(`Remover os ${u.n} lançamentos da última importação? Os outros lançamentos não mudam.`)) {
      st.transactions = st.transactions.filter(t => u.lote ? t.lote !== u.lote : !(t.origem === 'banco' && !t.lote));
      delete st.ultimaImportacao; salvar(); render(); toast(`${u.n} lançamentos removidos`);
    }
  }
  else if (act === 'imp-ok') {
    const lote = 'imp-' + Date.now().toString(36);
    for (const l of ui.imp.filter(l => l.ok)) {
      st.transactions.push({ id: C.uid(), data: l.data, desc: l.desc, valor: l.valor, tipo: l.entrada ? 'renda' : 'despesa', item: l.item,
        forma: l.forma || (l.entrada ? 'debito' : ui.impOpts.forma), parcelas: 1, conta: l.conta || ui.impOpts.conta,
        origem: ui.imp.bancos ? 'banco' : 'extrato', fitid: l.fitid, lote });
    }
    const n = ui.imp.filter(l => l.ok).length;
    if (n) st.ultimaImportacao = { lote, quando: new Date().toISOString() };
    ui.imp = null; salvar(); render(); toast(`${n} lançamentos importados`);
  }
  else if (act === 'exportar') {
    const url = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `financas-backup-${C.hojeISO()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  else if (act === 'reset') { if (confirm('Apagar tudo que você lançou e voltar aos dados da planilha? Isso também troca os dados da nuvem.')) { st = C.resetar(); render(); } }
  else if (act === 'nuvem-sair') {
    const msg = C.temServidor ? 'Sair da conta da nuvem? Os dados continuam no arquivo deste PC.' : 'Sair da conta? Os dados saem deste aparelho e continuam na nuvem.';
    if (confirm(msg)) C.sairNuvem().then(novo => { if (novo) st = novo; render(); });
  }
  else if (act === 'usar-anterior') {
    const ant = C.copiaAnterior();
    if (ant && confirm('Trocar os dados atuais pela cópia guardada deste aparelho? Os dados atuais viram a nova cópia guardada.')) {
      localStorage.setItem('financas-moa-v1-anterior', JSON.stringify(st));
      st = ant; salvar(); render(); toast('Cópia restaurada');
    }
  }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.closest('#f-sheet') && (el.name === 'valor')) { atualizarSaldoSheet(); return; }
  if (el.dataset.sim) { ui.sim[el.dataset.sim] = +el.value; atualizarSim(); }
  if (el.dataset.parc) { ui.parc[el.dataset.parc] = el.value; const r = $('#parc-res'); if (r && cxCache) r.innerHTML = parcResHTML(cxCache); }
});
document.addEventListener('toggle', e => { const k = e.target.dataset?.toggle; if (k) ui.aberto[k] = e.target.open; }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; renderSheet(); } });

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.catSel !== undefined) {
    const nova = el.parentElement.querySelector('[data-cat-nova]');
    nova?.classList.toggle('oculto-total', el.value !== '__nova');
    if (el.value === '__nova') nova?.focus();
    return;
  }
  if (el.dataset.sheet) { lerSheet(); renderSheet(); if (el.dataset.sheet === 'item' && el.value === '__novo') $('#sheet [name=novoNome]')?.focus(); return; }
  if (el.closest('#f-sheet')) {
    if (el.name === 'desc' && !ui.sheet.item) { const s = C.sugerirItem(st, el.value); if (s) { lerSheet(); ui.sheet.item = s; renderSheet(); } }
    return;
  }
  if (el.dataset.catedit) {
    const antigo = el.dataset.catedit, campo = el.dataset.campo, val = el.value.trim();
    const [icone, cor] = infoCat(antigo);
    st.categorias ??= [];
    let c = st.categorias.find(c => c.nome === antigo);
    if (!c) { c = { nome: antigo, icone, cor }; st.categorias.push(c); }
    if (campo === 'nome') {
      if (!val || val === antigo) return;
      if (categorias().includes(val) && !confirm(`Já existe "${val}". Juntar as duas categorias?`)) return render();
      st.items.forEach(i => { if (i.categoria === antigo) i.categoria = val; });
      const outra = st.categorias.find(x => x.nome === val);
      if (outra) st.categorias = st.categorias.filter(x => x !== c); else c.nome = val;
    } else c[campo] = val || c[campo];
    salvar(); render(); toast('Categoria atualizada'); return;
  }
  if (el.dataset.opt) { ui[el.dataset.opt] = el.checked; render(); return; }
  if (el.dataset.cartaoCfg) {
    const c = el.dataset.cartaoCfg, v = Math.max(0, Math.min(31, Math.round(+el.value || 0)));
    st.settings.cartoes ??= {};
    st.settings.cartoes[c] = { ...st.settings.cartoes[c], [el.dataset.campo]: v || null };
    salvar(); render(); toast(`${c}: ${el.dataset.campo === 'fecha' ? 'fechamento' : 'vencimento'} dia ${v || '—'}`); return;
  }
  if (el.dataset.cancel) {
    if (el.checked) ui.cancelar[el.dataset.cancel] = C.addMeses(C.mesAtual(st), 1); else delete ui.cancelar[el.dataset.cancel];
    render(); return;
  }
  if (el.dataset.cancelmes) { ui.cancelar[el.dataset.cancelmes] = el.value; render(); return; }
  if (el.dataset.imp) { ui.impOpts[el.dataset.imp] = el.type === 'checkbox' ? el.checked : el.value; return; }
  if (el.id === 'planilha-corte' && ui.planilha?.dados && el.value) { ui.planilha.corte = el.value; render(); return; }
  if (el.dataset.impl != null) {
    const l = ui.imp[+el.dataset.impl];
    if (el.dataset.campo === 'ok') l.ok = el.checked;
    else {
      l.item = el.value;
      if (l.item && !l.dup && !l.ok) { l.ok = true; const cb = el.closest('tr')?.querySelector('[data-campo="ok"]'); if (cb) cb.checked = true; }
    }
    const btn = document.querySelector('[data-act="imp-ok"]'); if (btn) btn.textContent = `Importar ${ui.imp.filter(l => l.ok).length} lançamentos`;
    return;
  }
  if (el.dataset.orc) {
    const it = itemPorId(el.dataset.orc); const c = el.dataset.campo;
    if (c === 'mes') { it.valores ??= {}; it.valores[ui.mes] = +el.value || 0; }
    else if (c === 'mesX') {
      // Edição na tabela: guarda a rolagem para não pular de lugar
      const tab = $('.orc-tab'); const pos = tab ? [tab.scrollLeft, tab.scrollTop] : null;
      it.valores ??= {}; it.valores[el.dataset.mes] = +el.value || 0;
      salvar(); render();
      const t2 = $('.orc-tab'); if (t2 && pos) [t2.scrollLeft, t2.scrollTop] = pos;
      toast(`${it.nome}: ${R(+el.value || 0)} em ${C.nomeMesCurto(el.dataset.mes)}`); return;
    }
    else if (c === 'base') { it.base = el.value === '' ? null : +el.value; if (it.base != null && !it.inicio) it.inicio = ui.mes; }
    else if (c === 'inicio' || c === 'fim') it[c] = el.value || null;
    else it[c] = el.value;
    salvar(); render(); toast('Orçamento atualizado'); return;
  }
  if (el.id === 'arq' && el.files[0]) {
    const txt = await el.files[0].text();
    try {
      const linhas = /<OFX>|<STMTTRN>/i.test(txt) ? lerOFX(txt) : lerCSV(txt, ui.impOpts.cartao);
      ui.imp = marcarLinhas(linhas);
      if (!ui.imp.length) alert('Nenhum lançamento encontrado no arquivo.');
    } catch (err) { alert(err.message); }
    render(); return;
  }
  if (el.id === 'restaurar' && el.files[0]) {
    try { const novo = JSON.parse(await el.files[0].text()); if (!novo.items || !novo.transactions) throw new Error(); st = novo; salvar(); render(); }
    catch { alert('Arquivo de backup inválido.'); }
  }
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'f-sheet') { salvarSheet(e.submitter?.name === 'outro'); return; }
  if (f.id === 'f-login') {
    ui.entrando = true; ui.loginErro = ''; render();
    C.entrarNuvem(v.email, v.senha, st)
      .then(s => { st = s; toast('Conectado à nuvem'); })
      .catch(err => { ui.loginErro = err instanceof TypeError ? 'Sem conexão com a internet.' : err.message; })
      .finally(() => { ui.entrando = false; render(); });
    return;
  }
  if (f.id === 'f-item') {
    let id = C.slug(v.nome) || 'item';
    while (st.items.some(i => i.id === id)) id += '-2';
    const catEsc = v.categoria === '__nova' ? (v.categoriaNova || '').trim() : (v.categoria || '').trim();
    const cat = v.tipo === 'renda' ? 'Renda' : v.tipo === 'investimento' ? 'Investimento' : (catEsc || 'Outros');
    registrarCategoria(cat);
    const it = { id, nome: v.nome.trim(), tipo: v.tipo, categoria: cat, valores: {} };
    if (v.vale === 'mes') it.valores[v.inicio] = +v.base;
    else if (v.vale === 'parc') {
      const vezes = +v.vezes;
      if (!(vezes >= 2)) return alert('Informe o número de parcelas.');
      Object.assign(it, { base: +v.base, inicio: v.inicio, fim: C.addMeses(v.inicio, vezes - 1), divida: true });
    } else Object.assign(it, { base: +v.base, inicio: v.inicio, fim: v.fim || null });
    st.items.push(it); ui.aberto.novoItem = false;
    salvar(); render();
    toast(v.vale === 'parc' ? `${v.vezes}x de ${R(+v.base)} de ${C.nomeMesCurto(it.inicio)} a ${C.nomeMesCurto(it.fim)}` : 'Item adicionado ao orçamento');
  } else if (f.id === 'f-saldos') {
    const m = C.mesAtual(st);
    const snap = (st.patrimonio.saldos[m] ??= {});
    for (const c of st.patrimonio.contas) {
      if (!(c.id in v)) continue;
      const novo = v[c.id] === '' ? 0 : +v[c.id];
      const ant = C.saldoConta(st, c.id, m);
      if (novo !== ant.valor || ant.mes === m) snap[c.id] = novo;
    }
    salvar(); render(); toast('Saldos salvos');
  } else if (f.id === 'f-conta') {
    let id = C.slug(v.nome) || 'conta'; while (st.patrimonio.contas.some(c => c.id === id)) id += '-2';
    st.patrimonio.contas.push({ id, nome: v.nome.trim(), tipo: v.tipo });
    (st.patrimonio.saldos[C.mesAtual(st)] ??= {})[id] = +v.valor;
    salvar(); render(); toast('Conta adicionada');
  } else if (f.id === 'f-meta-pat') {
    st.settings.metaPatrimonio = { valor: +v.valor, ate: v.ate, base: v.base, rend: +v.rend || 0 };
    salvar(); render(); toast('Meta de patrimônio salva');
  } else if (f.id === 'f-caixa') {
    st.caixa = { valor: +v.valor, data: v.data };
    salvar(); render(); toast('Caixa atualizado');
  } else if (f.id === 'f-cat') {
    const nome = v.nome.trim();
    if (categorias().includes(nome)) return alert('Essa categoria já existe.');
    registrarCategoria(nome, v.icone.trim() || '🏷️');
    if (!st.categorias.some(c => c.nome === nome)) st.categorias.push({ nome, icone: v.icone.trim() || '🏷️', cor: corCat(nome) });
    salvar(); render(); toast(`Categoria "${nome}" criada`);
  } else if (f.id === 'f-config') {
    st.settings.diaCiclo = Math.min(28, Math.max(1, +v.diaCiclo || 20));
    st.settings.metaInvest = (+v.meta || 0) / 100;
    salvar(); render();
  }
});

$('#fab').addEventListener('click', () => abrirSheet());
window.addEventListener('hashchange', render);
C.armazenamento.aoMudar = () => {
  const el = $('#status-arq'); if (el) el.innerHTML = statusArmazenamento();
  if (C.armazenamento.status === 'erro') toast('Não consegui salvar no arquivo. Os dados seguem no navegador.');
  if (C.armazenamento.nuvem === 'deslogado' && !C.temServidor && !document.body.classList.contains('so-login')) render();
};
// A nuvem tinha uma versão mais nova (lançada em outro aparelho): mostra ela.
C.armazenamento.aoTrocar = (novo, avisar, juntados) => {
  st = novo;
  if (!$('#sheet').hidden) return; // não fecha um lançamento sendo digitado; a tela atualiza depois
  render();
  if (juntados) toast(`Juntei com o que veio de outro aparelho (${juntados} lançamento${juntados > 1 ? 's' : ''} daqui mantido${juntados > 1 ? 's' : ''}).`);
  else if (avisar) toast('Peguei a versão mais nova da nuvem. A deste aparelho ficou guardada em Dados.');
};
render();
// Junta navegador + arquivo do OneDrive (PC) + nuvem, ficando com o mais recente.
C.sincronizar(st).then(s => { st = s; render(); });
// Ao voltar para o app ou reconectar, confere se outro aparelho mudou algo.
const reconferir = () => { if (C.armazenamento.pronto) C.sincronizarNuvem(st).then(s => { if (s !== st) { st = s; render(); } }); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reconferir(); });
window.addEventListener('online', reconferir);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
