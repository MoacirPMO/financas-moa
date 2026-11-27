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
