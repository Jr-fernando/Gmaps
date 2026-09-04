import { dbGet, dbRun } from '../db.js';

const encoder = new TextEncoder();
const PBKDF2_ITERATIONS = 100_000; // Maximum supported by the Workers Web Crypto runtime.
const toBase64Url = (bytes) => Buffer.from(bytes).toString('base64url');
const randomToken = (length = 32) => toBase64Url(crypto.getRandomValues(new Uint8Array(length)));
const sha256 = async (value) => toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

const derivePassword = async (password, salt) => {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: PBKDF2_ITERATIONS }, material, 256);
  return toBase64Url(new Uint8Array(bits));
};

const constantTimeEqual = async (left, right) => {
  const [leftHash, rightHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(left || ''))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(right || ''))),
  ]);
  const a = new Uint8Array(leftHash);
  const b = new Uint8Array(rightHash);
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(a, b);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
};

const publicUser = (row) => ({ id: row.id, email: row.email, name: row.display_name, role: row.role, plan: row.plan });
const defaultSettings = {
  agency_services: 'Social media, edição de conteúdo, tráfego pago, sites e automação',
  agency_offer: 'Diagnóstico gratuito de presença digital com oportunidades práticas',
  outreach_tone: 'Humano, consultivo, direto e sem pressão',
  outreach_approval_required: 'true',
  outreach_daily_limit: '20',
  fast_follow_up_mode: 'false',
  follow_up_day_2: 'Olá [Nome], tudo bem? Conseguiu ver o diagnóstico que preparei para a [Empresa]?',
  follow_up_day_5: 'Oi [Nome], posso mostrar em 10 minutos as oportunidades que encontrei para a [Empresa]?',
  follow_up_day_10: 'Olá [Nome], este será meu último contato por aqui. Se quiser estruturar a presença digital da [Empresa], fico à disposição.',
};

const createSession = async (userId) => {
  const token = randomToken();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await dbRun('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [tokenHash, userId, expiresAt, new Date().toISOString()]);
  return token;
};

export const createD1Account = async ({ email, password, name, workspaceCode = '' }) => {
  const existing = await dbGet('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) throw Object.assign(new Error('Este e-mail já está cadastrado.'), { status: 409 });
  const id = crypto.randomUUID();
  const salt = randomToken(18);
  const passwordHash = await derivePassword(password, salt);
  const hasOwner = await dbGet("SELECT id FROM users WHERE role = 'owner' LIMIT 1");
  const ownerEmail = String(process.env.BOOTSTRAP_OWNER_EMAIL || '').trim().toLowerCase();
  const codeMatches = Boolean(workspaceCode && process.env.ADMIN_API_KEY) && await constantTimeEqual(workspaceCode, process.env.ADMIN_API_KEY);
  const canClaim = !hasOwner && ((ownerEmail && email === ownerEmail) || codeMatches);
  await dbRun('INSERT INTO users (id, email, password_hash, password_salt, display_name, role, plan, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    id, email, passwordHash, salt, name, canClaim ? 'owner' : 'member', canClaim ? 'pro' : 'free', new Date().toISOString(), new Date().toISOString(),
  ]);
  for (const [key, value] of Object.entries(defaultSettings)) {
    await dbRun('INSERT INTO settings (user_id, key, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, key, value, new Date().toISOString(), new Date().toISOString()]);
  }
  return { user: { id, email, display_name: name, role: canClaim ? 'owner' : 'member', plan: canClaim ? 'pro' : 'free' }, token: await createSession(id) };
};

export const loginD1Account = async (email, password) => {
  const row = await dbGet('SELECT * FROM users WHERE email = ?', [email]);
  if (!row) return null;
  const derived = await derivePassword(password, row.password_salt);
  if (!await constantTimeEqual(derived, row.password_hash)) return null;
  return { user: row, token: await createSession(row.id) };
};

export const getD1Session = async (token) => {
  if (!token) return null;
  const tokenHash = await sha256(token);
  const row = await dbGet(`SELECT u.id, u.email, u.display_name, u.role, u.plan, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`, [tokenHash, new Date().toISOString()]);
  return row ? publicUser(row) : null;
};

export const logoutD1Session = async (token) => {
  if (token) await dbRun('DELETE FROM sessions WHERE token_hash = ?', [await sha256(token)]);
};

export const updateD1Password = async (userId, password) => {
  const salt = randomToken(18);
  const passwordHash = await derivePassword(password, salt);
  await dbRun('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?', [passwordHash, salt, new Date().toISOString(), userId]);
};

export const asSafeD1User = publicUser;
