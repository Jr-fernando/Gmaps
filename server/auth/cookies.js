const isProduction = () => ['production', 'prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase()) || Boolean(process.env.VERCEL);

export const parseCookies = (header = '') => Object.fromEntries(
  header.split(';').map((part) => {
    const separator = part.indexOf('=');
    if (separator < 0) return ['', ''];
    return [decodeURIComponent(part.slice(0, separator).trim()), decodeURIComponent(part.slice(separator + 1).trim())];
  }).filter(([key]) => key)
);

const cookie = (name, value, maxAge) => [
  `${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
  isProduction() ? 'Secure' : '', `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
].filter(Boolean).join('; ');

export const setSessionCookies = (res, session) => res.setHeader('Set-Cookie', [
  cookie('leadmap_access', session.access_token, Math.max(60, Number(session?.expires_in || 3600))),
  cookie('leadmap_refresh', session.refresh_token, 60 * 60 * 24 * 30),
]);

export const clearSessionCookies = (res) => res.setHeader('Set-Cookie', [
  cookie('leadmap_access', '', 0), cookie('leadmap_refresh', '', 0), cookie('leadmap_session', '', 0), cookie('agentic_session', '', 0),
]);

export const setD1SessionCookie = (res, token) => res.setHeader('Set-Cookie', cookie('leadmap_session', token, 60 * 60 * 24 * 30));

export const getSessionCookies = (req) => {
  const cookies = parseCookies(req.headers.cookie || '');
  return { accessToken: cookies.leadmap_access || '', refreshToken: cookies.leadmap_refresh || '', sessionToken: cookies.leadmap_session || '' };
};
