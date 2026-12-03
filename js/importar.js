// Leitura de extratos OFX e CSV exportados pelos bancos (Itaú, C6, Nubank, XP...).

function num(s) {
  s = String(s).trim().replace(/[R$\s]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return parseFloat(s);
}
function data(s) {
  s = String(s).trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{2,4})/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}`;
  return null;
}

/** Retorna [{data, desc, valor (sempre positivo), entrada (bool), fitid}] */
export function lerOFX(txt) {
  const out = [];
  const blocos = txt.split(/<STMTTRN>/i).slice(1);
  const campo = (b, tag) => { const m = b.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')); return m ? m[1].trim() : ''; };
  for (const b of blocos) {
    const v = num(campo(b, 'TRNAMT'));
    const d = data(campo(b, 'DTPOSTED'));
    if (!d || isNaN(v)) continue;
    out.push({ data: d, desc: campo(b, 'MEMO') || campo(b, 'NAME') || 'Sem descrição', valor: Math.abs(v), entrada: v > 0, fitid: campo(b, 'FITID') });
  }
  return out;
}

/** Nome da conta do app (Nubank, C6, Itaú, XP) a partir do nome do banco/conta no Pluggy. */
export function contaDoBanco(c) {
  if (c.bancoDefinido && c.banco) return c.banco; // nome dado no Secret PLUGGY_ITEM_IDS (Banco=id)
  const s = `${c.banco || ''} ${c.nome || ''} ${c.marketingName || ''}`.toLowerCase();
  if (/nubank|nu pagamentos/.test(s) && /empresa|pj\b|mei\b/.test(s)) return 'Nubank Empresas';
  if (/nubank|nu pagamentos|\bnu\b/.test(s)) return 'Nubank';
  if (/\bc6\b/.test(s)) return 'C6';
  if (/ita[uú]/.test(s)) return 'Itaú';
  if (/\bxp\b/.test(s)) return 'XP';
  return null;
}
const FATURA = /pagamento.{0,12}fatura|pgto.{0,6}fatura|pag\.? fatura|fatura.{0,12}cart[aã]o|credit card payment/i;
// Dinheiro que só muda de lugar entre as suas contas/investimentos (não é renda nem gasto).
const INTERNA = /mesma titularidade|same.?(person|owner)|own account|entre contas|transfer[eê]ncia.{0,20}pr[oó]pria|moacir|aplica[cç][aã]o|resgate|\brdb\b|\bcdb\b|tesouro|caixinha|porquinho|investiment|transfer.{0,10}investment|guardado|dinheiro guardado/i;

/**
 * Lançamentos vindos do Pluggy → linhas da tela de revisão.
 * - Cartão: valor positivo = compra; negativo = pagamento/estorno.
 * - Conta: "type" DEBIT = saída, CREDIT = entrada.
 * - Pagamento de fatura vem desmarcado: as compras já entram pelo cartão (senão contaria 2 vezes).
 * - Pendentes ficam de fora (o id muda quando o banco confirma, e duplicaria).
 * - Data em horário de Brasília.
 */
export function deBancos(resp, contaPadrao) {
  const contas = Object.fromEntries((resp.contas || []).map(c => [c.id, c]));
  return (resp.transacoes || []).filter(t => t.status !== 'PENDING' && Number(t.amount)).map(t => {
    const c = contas[t.accountId] || {};
    const cartao = c.tipo === 'CREDIT';
    const entrada = cartao ? t.amount < 0 : t.type === 'CREDIT';
    const data = new Date(new Date(t.date).getTime() - 3 * 36e5).toISOString().slice(0, 10);
    const desc = t.parcelas > 1 ? `${t.description} (${t.parcela}/${t.parcelas})` : t.description;
    const conta = contaDoBanco(c) || contaPadrao;
    const texto = `${t.description} ${t.category} ${t.operationType}`;
    const aviso = FATURA.test(texto) ? 'pagamento de fatura'
      : cartao && entrada ? 'pagamento ou estorno no cartão'
      : INTERNA.test(texto) ? 'entre suas contas / investimento'
      : conta === 'Nubank Empresas' ? 'conta da empresa (MEI)' : '';
    return {
      data, desc, valor: Math.abs(Number(t.amount)), entrada, fitid: 'pluggy:' + t.id,
      conta, forma: cartao ? 'credito' : 'debito',
      origemConta: [c.banco, c.nome].filter(Boolean).join(' · '),
      aviso,
    };
  });
}

function linhasCSV(txt) {
  const linhas = txt.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const sep = (linhas[0].match(/;/g) || []).length > (linhas[0].match(/,/g) || []).length ? ';' : ',';
  return linhas.map(l => {
    const cel = []; let cur = '', q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) { cel.push(cur); cur = ''; }
      else cur += ch;
    }
    cel.push(cur);
    return cel.map(c => c.trim());
  });
}

/** CSV genérico. positivoEhGasto: true para faturas de cartão (ex.: Nubank). */
export function lerCSV(txt, positivoEhGasto) {
  const [cab, ...rows] = linhasCSV(txt);
  const h = cab.map(c => c.toLowerCase());
  const idx = re => h.findIndex(c => re.test(c));
  const iD = idx(/data|date/), iT = idx(/descri|title|hist|estabelec|lan[cç]amento|memo/), iV = idx(/valor|amount|quantia/);
  if (iD < 0 || iV < 0) throw new Error('Não achei as colunas de data e valor no CSV.');
  const out = [];
  for (const r of rows) {
    const d = data(r[iD]); const v = num(r[iV]);
    if (!d || isNaN(v) || v === 0) continue;
    const gasto = positivoEhGasto ? v > 0 : v < 0;
    out.push({ data: d, desc: (iT >= 0 ? r[iT] : '') || 'Sem descrição', valor: Math.abs(v), entrada: !gasto, fitid: '' });
  }
  return out;
}
