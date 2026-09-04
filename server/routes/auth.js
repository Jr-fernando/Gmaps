import express from 'express';
import { createUserSupabase, publicSupabase, serviceSupabase, isCloudflareDatabaseEnabled, isSupabaseAuthEnabled } from '../db.js';
import { clearSessionCookies, getSessionCookies, setD1SessionCookie, setSessionCookies } from '../auth/cookies.js';
import { claimLegacyWorkspace, loadProfile, safeProfile } from '../auth/account.js';
import { asSafeD1User, createD1Account, getD1Session, loginD1Account, logoutD1Session, updateD1Password } from '../auth/d1Auth.js';

const router = express.Router();
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const cleanEmail = (value) => String(value || '').trim().toLowerCase().slice(0, 254);
const cleanName = (value) => String(value || '').trim().slice(0, 80);
const validPassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 128;

router.post('/signup', asyncRoute(async (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = req.body?.password;
  const name = cleanName(req.body?.name);
  if (!email.includes('@') || !validPassword(password) || name.length < 2) {
    return res.status(400).json({ error: 'Informe nome, e-mail válido e uma senha com pelo menos 8 caracteres.' });
  }
  if (isCloudflareDatabaseEnabled()) {
    const result = await createD1Account({ email, password, name, workspaceCode: req.body?.workspaceCode });
    setD1SessionCookie(res, result.token);
    return res.status(201).json({ authenticated: true, requiresEmailConfirmation: false, user: asSafeD1User(result.user) });
  }
  if (!isSupabaseAuthEnabled) return res.status(503).json({ error: 'Cadastro temporariamente indisponível.' });
  const { data, error } = await publicSupabase.auth.signUp({ email, password, options: { data: { name } } });
  if (error) return res.status(400).json({ error: error.message === 'User already registered' ? 'Este e-mail já está cadastrado.' : 'Não foi possível criar a conta.' });
  if (data.user && serviceSupabase) {
    const { error: profileError } = await serviceSupabase.from('profiles').upsert({ id: data.user.id, display_name: name }, { onConflict: 'id' });
    if (profileError) throw profileError;
    if (req.body?.workspaceCode) await claimLegacyWorkspace(data.user.id, req.body.workspaceCode);
  }
  if (data.session) setSessionCookies(res, data.session);
  const profile = data.user ? await loadProfile(data.user) : null;
  return res.status(201).json({ authenticated: Boolean(data.session), requiresEmailConfirmation: !data.session, user: data.user ? safeProfile(profile, data.user) : null });
}));

router.post('/login', asyncRoute(async (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = req.body?.password;
  if (!email.includes('@') || !validPassword(password)) return res.status(400).json({ error: 'E-mail ou senha inválidos.' });
  if (isCloudflareDatabaseEnabled()) {
    const result = await loginD1Account(email, password);
    if (!result) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    setD1SessionCookie(res, result.token);
    return res.json({ authenticated: true, user: asSafeD1User(result.user) });
  }
  if (!isSupabaseAuthEnabled) return res.status(503).json({ error: 'Autenticação temporariamente indisponível.' });
  const { data, error } = await publicSupabase.auth.signInWithPassword({ email, password });
  if (error || !data.session) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  setSessionCookies(res, data.session);
  const profile = await loadProfile(data.user);
  return res.json({ authenticated: true, user: safeProfile(profile, data.user) });
}));

router.post('/forgot-password', asyncRoute(async (req, res) => {
  if (isCloudflareDatabaseEnabled()) return res.json({ success: true, message: 'A recuperação por e-mail será ativada após a configuração do remetente.' });
  if (!isSupabaseAuthEnabled) return res.status(503).json({ error: 'Recuperação temporariamente indisponível.' });
  const email = cleanEmail(req.body?.email);
  if (email.includes('@')) await publicSupabase.auth.resetPasswordForEmail(email, { redirectTo: `${req.protocol}://${req.get('host')}` });
  return res.json({ success: true, message: 'Se o e-mail estiver cadastrado, você receberá as instruções.' });
}));

router.post('/exchange-recovery', asyncRoute(async (req, res) => {
  const accessToken = String(req.body?.accessToken || '');
  const refreshToken = String(req.body?.refreshToken || '');
  const { data } = await publicSupabase.auth.getUser(accessToken);
  if (!data?.user || !refreshToken) return res.status(400).json({ error: 'Link de recuperação inválido ou expirado.' });
  setSessionCookies(res, { access_token: accessToken, refresh_token: refreshToken, expires_in: 3600 });
  return res.json({ success: true });
}));

router.post('/update-password', asyncRoute(async (req, res) => {
  const password = req.body?.password;
  const { accessToken, sessionToken } = getSessionCookies(req);
  if (isCloudflareDatabaseEnabled()) {
    const user = await getD1Session(sessionToken);
    if (!user || !validPassword(password)) return res.status(401).json({ error: 'Sessão inválida ou senha muito curta.' });
    await updateD1Password(user.id, password);
    return res.json({ success: true });
  }
  if (!validPassword(password) || !accessToken) return res.status(400).json({ error: 'Use uma senha com pelo menos 8 caracteres.' });
  const { data } = await publicSupabase.auth.getUser(accessToken);
  if (!data?.user) return res.status(401).json({ error: 'Link de recuperação expirado.' });
  const { error } = await createUserSupabase(accessToken).auth.updateUser({ password });
  if (error) return res.status(400).json({ error: 'Não foi possível atualizar a senha.' });
  return res.json({ success: true });
}));

router.post('/logout', asyncRoute(async (req, res) => {
  const { accessToken, sessionToken } = getSessionCookies(req);
  if (isCloudflareDatabaseEnabled()) await logoutD1Session(sessionToken);
  if (accessToken && serviceSupabase) await serviceSupabase.auth.admin.signOut(accessToken, 'local').catch(() => {});
  clearSessionCookies(res);
  return res.status(204).end();
}));

router.get('/session', asyncRoute(async (req, res) => {
  if (isCloudflareDatabaseEnabled()) {
    const user = await getD1Session(getSessionCookies(req).sessionToken);
    return res.json({ authenticated: Boolean(user), user });
  }
  if (!isSupabaseAuthEnabled) return res.json({ authenticated: false, user: null });
  const { accessToken, refreshToken } = getSessionCookies(req);
  if (!accessToken && !refreshToken) return res.json({ authenticated: false, user: null });
  let { data } = accessToken ? await publicSupabase.auth.getUser(accessToken) : { data: {} };
  if (!data?.user && refreshToken) {
    const refreshed = await publicSupabase.auth.refreshSession({ refresh_token: refreshToken });
    if (refreshed.data?.session) {
      setSessionCookies(res, refreshed.data.session);
      data = { user: refreshed.data.user };
    }
  }
  if (!data?.user) {
    clearSessionCookies(res);
    return res.json({ authenticated: false, user: null });
  }
  const profile = await loadProfile(data.user);
  return res.json({ authenticated: true, user: safeProfile(profile, data.user) });
}));

export default router;
