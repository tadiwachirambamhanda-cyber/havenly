import { supabase } from '@/lib/supabase';
import { RateLimitError, rateLimitMessage } from '@/lib/rateLimit';

export type ReportTargetType = 'post' | 'user' | 'message' | 'community';

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  const { error } = await supabase.from('blocked_users').insert({ blocker_id: blockerId, blocked_id: blockedId });
  if (error) throw error;
}

export async function submitReport(
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
  reason: string
): Promise<void> {
  const { error } = await supabase.from('reports').insert({ reporter_id: reporterId, target_type: targetType, target_id: targetId, reason });
  if (!error) return;
  // Already reported by you: the first report stands, so this one is done too.
  if (error.code === '23505') return;
  const limited = rateLimitMessage(error);
  if (limited) throw new RateLimitError(limited);
  throw error;
}
