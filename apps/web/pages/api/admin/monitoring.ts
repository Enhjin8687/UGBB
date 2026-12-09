import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAdminClient } from '../../../lib/server/supabase-admin';
import {
  getRequestUser,
  requireSystemAdmin,
} from '../../../lib/server/require-user';
import { writeAdminLog, writeErrorNotification } from '../../../lib/server/admin-log';
import type { SupabaseClient } from '@supabase/supabase-js';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    res.status(405).json({ error: 'Энэ HTTP үйлдлийг зөвшөөрөхгүй.' });
    return;
  }

  const actor = await getRequestUser(req, res);
  if (!actor || !requireSystemAdmin(actor, res)) {
    return;
  }

  let supabase: SupabaseClient | null = null;
  try {
    supabase = getSupabaseAdminClient();
    if (req.method === 'GET') {
      const [logsResult, errorsResult] = await Promise.all([
        supabase
          .from('system_logs')
          .select('id, actor_id, action, target_type, target_id, details, created_at')
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('error_notifications')
          .select('id, actor_id, source, message, stack, route, status, created_at, reviewed_at')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      if (logsResult.error || errorsResult.error) {
        const message = logsResult.error?.message ?? errorsResult.error?.message;
        throw new Error(`Системийн бүртгэл уншиж чадсангүй: ${message}`);
      }

      res.status(200).json({ logs: logsResult.data, errors: errorsResult.data });
      return;
    }

    const { id } = req.body ?? {};
    if (typeof id !== 'string') {
      res.status(400).json({ error: 'Алдааны бүртгэлийн ID шаардлагатай.' });
      return;
    }
    const { data, error } = await supabase
      .from('error_notifications')
      .update({ status: 'reviewed', reviewed_at: new Date().toISOString() })
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new Error(`Алдааны мэдэгдлийг шинэчилж чадсангүй: ${error.message}`);
    }
    if (!data) {
      res.status(404).json({ error: 'Алдааны мэдэгдэл олдсонгүй.' });
      return;
    }

    await writeAdminLog(supabase, actor, 'error.reviewed', 'error_notification', id, {});
    res.status(200).json({ id, status: 'reviewed' });
  } catch (error) {
    console.error('Админ monitoring API алдаа:', error);
    if (supabase) {
      await writeErrorNotification(supabase, actor.id, 'api:admin/monitoring', error, '/api/admin/monitoring');
    }
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Системийн бүртгэл уншихад алдаа гарлаа.',
    });
  }
}
