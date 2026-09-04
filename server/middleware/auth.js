import { createUserSupabase, isCloudflareDatabaseEnabled, publicSupabase, runWithDatabaseContext } from '../db.js';
import { getSessionCookies, setSessionCookies, clearSessionCookies } from '../auth/cookies.js';
import { loadProfile, safeProfile } from '../auth/account.js';
import { getD1Session } from '../auth/d1Auth.js';

export const requireApiAuth = async (req, res, next) => {
  try {
    const { accessToken, refreshToken, sessionToken } = getSessionCookies(req);
    if (isCloudflareDatabaseEnabled()) {
      const user = await getD1Session(sessionToken);
      if (!user) {
        clearSessionCookies(res);
        return res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' });
      }
      req.user = user;
      return runWithDatabaseContext({ user, profile: user }, () => next());
    }
    if (!publicSupabase) return res.status(503).json({ error: 'Autenticação não configurada.' });
    let token = accessToken;
    let user = null;
    if (token) ({ data: { user } } = await publicSupabase.auth.getUser(token));
    if (!user && refreshToken) {
      const { data } = await publicSupabase.auth.refreshSession({ refresh_token: refreshToken });
      if (data?.session) {
        token = data.session.access_token;
        user = data.user;
        setSessionCookies(res, data.session);
      }
    }
    if (!user) {
      clearSessionCookies(res);
      return res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' });
    }
    const profile = await loadProfile(user);
    req.user = safeProfile(profile, user);
    return runWithDatabaseContext({ user, profile, supabase: createUserSupabase(token) }, () => next());
  } catch (error) { return next(error); }
};

export const requireOperator = (req, res, next) => {
  if (!['owner', 'operator'].includes(req.user?.role)) return res.status(403).json({ error: 'Envio automático disponível somente para operadores autorizados.' });
  return next();
};
