// Cliente mínimo do Supabase (login + 1 linha por usuário na tabela "financas"), sem biblioteca externa.
import { NUVEM } from './config.js';

const SESSAO = 'financas-moa-sessao';
const base = () => NUVEM.url.replace(/\/+$/, '');
export const ativa = () => !!(NUVEM.url && NUVEM.chave);

let sessao = (() => { try { return JSON.parse(localStorage.getItem(SESSAO)); } catch { return null; } })();
function guardar(s) {
  sessao = s;
  try { s ? localStorage.setItem(SESSAO, JSON.stringify(s)) : localStorage.removeItem(SESSAO); } catch { /* ignora */ }
}
export const logado = () => !!sessao;
export const email = () => sessao?.email || '';

const erroLogin = (msg = 'Entre de novo na nuvem.') => Object.assign(new Error(msg), { login: true });
const TRADUZ = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'E-mail ainda não confirmado no Supabase.',
};

async function auth(grant, corpo) {
  const r = await fetch(`${base()}/auth/v1/token?grant_type=${grant}`, {
    method: 'POST', headers: { apikey: NUVEM.chave, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.error_description || j.msg || j.message || j.error || `erro ${r.status}`;
    throw r.status === 400 || r.status === 401 ? erroLogin(TRADUZ[msg] || msg) : new Error(msg);
  }
  guardar({ token: j.access_token, refresh: j.refresh_token, expira: Date.now() + (j.expires_in - 60) * 1000, id: j.user.id, email: j.user.email });
}
export const entrar = (email, senha) => auth('password', { email: email.trim(), password: senha });
export async function sair() {
  if (sessao) fetch(`${base()}/auth/v1/logout`, { method: 'POST', headers: { apikey: NUVEM.chave, Authorization: `Bearer ${sessao.token}` } }).catch(() => {});
  guardar(null);
}

async function token() {
  if (!sessao) throw erroLogin();
  if (Date.now() > sessao.expira) {
    try { await auth('refresh_token', { refresh_token: sessao.refresh }); } catch (e) { if (e.login) guardar(null); throw e; }
  }
  return sessao.token;
}
async function req(caminho, opts = {}) {
  const r = await fetch(`${base()}/rest/v1/${caminho}`, {
    cache: 'no-store', ...opts,
    headers: { apikey: NUVEM.chave, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...opts.headers },
  });
  if (r.status === 401) { guardar(null); throw erroLogin(); }
  if (r.status === 409) return { conflito: true };
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || `erro ${r.status}`); }
  return r.status === 204 || r.status === 201 ? null : r.json();
}

/** Chama uma função do Supabase (Edge Function) com o seu login. */
export async function funcao(nome, corpo) {
  const r = await fetch(`${base()}/functions/v1/${nome}`, {
    method: 'POST', cache: 'no-store',
    headers: { apikey: NUVEM.chave, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error(j.erro || 'A função não aceitou o seu login. Saia e entre de novo.');
  if (r.status === 404 && !j.erro) throw new Error('A função "' + nome + '" ainda não foi criada no Supabase.');
  if (!r.ok) throw new Error(j.erro || j.message || j.msg || `erro ${r.status}`);
  return j;
}

/** A versão da nuvem: { dados, salvo_em } ou null se ainda não há nada lá. */
export async function baixar() {
  const linhas = await req('financas?select=dados,salvo_em');
  return linhas[0] || null;
}
/**
 * Grava só se a nuvem ainda estiver na versão "baseEm" (a que este aparelho conhecia).
 * Devolve false se outro aparelho gravou antes (aí quem chama baixa a versão nova).
 */
export async function gravar(st, baseEm) {
  if (!baseEm) {
    const r = await req('financas', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: sessao.id, dados: st, salvo_em: st.salvoEm }) });
    return !r?.conflito;
  }
  const filtro = `user_id=eq.${sessao.id}&salvo_em=eq.${encodeURIComponent(baseEm)}&select=salvo_em`;
  const linhas = await req(`financas?${filtro}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ dados: st, salvo_em: st.salvoEm }) });
  return Array.isArray(linhas) && linhas.length > 0;
}
