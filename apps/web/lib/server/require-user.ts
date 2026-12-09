import { createClient, type User } from '@supabase/supabase-js';
import type { NextApiRequest, NextApiResponse } from 'next';

export const SYSTEM_ADMIN_EMAIL = 'enkhjin.u1@gmail.com';

export async function getRequestUser(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<User | null> {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    res.status(503).json({ error: 'Supabase client тохиргоо дутуу байна.' });
    return null;
  }

  if (!token) {
    res.status(401).json({ error: 'Нэвтрэх шаардлагатай.' });
    return null;
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    res.status(401).json({ error: 'Нэвтрэх эрх хүчингүй эсвэл хугацаа дууссан байна.' });
    return null;
  }

  return data.user;
}

export function requireSystemAdmin(
  user: User,
  res: NextApiResponse,
): boolean {
  if (user.email?.toLowerCase() !== SYSTEM_ADMIN_EMAIL) {
    res.status(403).json({ error: 'Энэ үйлдлийг зөвхөн системийн админ хийж болно.' });
    return false;
  }
  return true;
}
