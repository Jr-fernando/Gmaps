import { dbGet, dbRun, getCurrentUserId, isCloudflareDatabaseEnabled, supabase } from '../db.js';

const PLAN_LIMITS = {
  free: { search: 5, ai: 30, maxSearchResults: 20 },
  pro: { search: 50, ai: 300, maxSearchResults: 100 },
};

export const getPlanLimits = (plan) => PLAN_LIMITS[plan] || PLAN_LIMITS.free;
export const clampSearchLimit = (requested, plan) => {
  const limits = getPlanLimits(plan);
  return Math.min(Math.max(Number(requested) || 20, 1), limits.maxSearchResults);
};

export const requireDailyQuota = (eventType) => async (req, res, next) => {
  const limits = getPlanLimits(req.user?.plan);
  const limit = limits[eventType];
  if (!limit) return next();
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  try {
    if (isCloudflareDatabaseEnabled()) {
      const row = await dbGet('SELECT COUNT(*) AS count FROM usage_events WHERE user_id = ? AND event_type = ? AND created_at >= ?', [getCurrentUserId(), eventType, start.toISOString()]);
      const count = Number(row?.count || 0);
      if (count >= limit) return res.status(429).json({ error: `Seu limite diário de ${limit} operações foi atingido. Tente novamente amanhã.` });
      await dbRun('INSERT INTO usage_events (user_id, event_type, metadata, created_at) VALUES (?, ?, ?, ?)', [getCurrentUserId(), eventType, JSON.stringify({ path: req.path }), new Date().toISOString()]);
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - count - 1)));
      return next();
    }
    const { count, error } = await supabase.from('usage_events').select('*', { count: 'exact', head: true })
      .eq('event_type', eventType).gte('created_at', start.toISOString());
    if (error) throw error;
    if ((count || 0) >= limit) return res.status(429).json({ error: `Seu limite diário de ${limit} operações foi atingido. Tente novamente amanhã.` });
    const { error: insertError } = await supabase.from('usage_events').insert({ event_type: eventType, metadata: { path: req.path } });
    if (insertError) throw insertError;
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit - (count || 0) - 1)));
    return next();
  } catch (error) { return next(error); }
};

export const applySearchPlanLimit = (req, _res, next) => {
  req.body.limit = clampSearchLimit(req.body.limit, req.user?.plan);
  return next();
};
