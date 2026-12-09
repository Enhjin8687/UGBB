import type { SupabaseClient, User } from '@supabase/supabase-js';

export async function writeAdminLog(
  supabase: SupabaseClient,
  actor: User,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, string>,
) {
  const { error } = await supabase.from('system_logs').insert({
    actor_id: actor.id,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
  });

  if (error) {
    throw new Error(`Системийн лог хадгалж чадсангүй: ${error.message}`);
  }
}

export async function writeErrorNotification(
  supabase: SupabaseClient,
  actorId: string,
  source: string,
  error: unknown,
  route: string,
) {
  const message = error instanceof Error ? error.message : 'Тодорхойгүй серверийн алдаа.';
  const stack = error instanceof Error ? error.stack : null;

  try {
    const { error: insertError } = await supabase.from('error_notifications').insert({
      actor_id: actorId,
      source,
      message: message.slice(0, 1000),
      stack: stack?.slice(0, 4000) ?? null,
      route,
    });
    if (insertError) {
      console.error('Серверийн алдааны мэдэгдэл DB-д хадгалагдсангүй:', insertError.message);
    }
  } catch (writeError) {
    console.error('Серверийн алдааны мэдэгдэл хадгалах хүсэлт бүтэлгүй:', writeError);
  }
}
