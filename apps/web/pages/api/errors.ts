import type { NextApiRequest, NextApiResponse } from 'next';
import { getSupabaseAdminClient } from '../../lib/server/supabase-admin';
import { getRequestUser } from '../../lib/server/require-user';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Энэ HTTP үйлдлийг зөвшөөрөхгүй.' });
    return;
  }

  const actor = await getRequestUser(req, res);
  if (!actor) {
    return;
  }

  const { message, stack, route } = req.body ?? {};
  if (typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Алдааны тайлбар шаардлагатай.' });
    return;
  }

  try {
    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.from('error_notifications').insert({
      actor_id: actor.id,
      source: 'frontend',
      message: message.trim().slice(0, 1000),
      stack: typeof stack === 'string' ? stack.slice(0, 4000) : null,
      route: typeof route === 'string' ? route.slice(0, 300) : null,
    });

    if (error) {
      throw new Error(`Алдааны мэдэгдэл хадгалж чадсангүй: ${error.message}`);
    }
    res.status(201).json({ received: true });
  } catch (error) {
    console.error('Алдааны мэдэгдлийг хадгалах хүсэлт амжилтгүй:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Алдааны мэдэгдлийг хадгалж чадсангүй.',
    });
  }
}
