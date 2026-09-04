import crypto from 'node:crypto';
import { serviceSupabase } from '../db.js';

export const safeProfile = (profile, user) => ({
  id: user.id, email: user.email || '',
  name: profile?.display_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Usuário',
  role: profile?.role || 'member', plan: profile?.plan || 'free',
});

export const loadProfile = async (user) => {
  if (!serviceSupabase || !user?.id) return null;
  const { data, error } = await serviceSupabase.from('profiles').select('id, display_name, role, plan').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return data;
};

const timingSafeMatch = (received, expected) => {
  const left = Buffer.from(String(received || ''));
  const right = Buffer.from(String(expected || ''));
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
};

export const claimLegacyWorkspace = async (userId, workspaceCode) => {
  if (!serviceSupabase || !timingSafeMatch(workspaceCode, process.env.ADMIN_API_KEY || '')) return false;
  const { data: owner } = await serviceSupabase.from('profiles').select('id').eq('role', 'owner').limit(1).maybeSingle();
  if (owner?.id && owner.id !== userId) return false;
  const { error } = await serviceSupabase.rpc('claim_legacy_workspace', { claimant_id: userId });
  if (error) throw error;
  return true;
};
