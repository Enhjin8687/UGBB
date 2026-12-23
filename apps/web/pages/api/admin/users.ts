import type { NextApiRequest, NextApiResponse } from 'next';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '../../../lib/server/supabase-admin';
import {
  getRequestUser,
  requireSystemAdmin,
  SYSTEM_ADMIN_EMAIL,
} from '../../../lib/server/require-user';
import { writeAdminLog, writeErrorNotification } from '../../../lib/server/admin-log';

const roles = ['owner', 'admin', 'manager', 'accountant', 'worker', 'viewer'] as const;
type ManagedRole = (typeof roles)[number];

function isManagedRole(role: unknown): role is ManagedRole {
  return typeof role === 'string' && roles.includes(role as ManagedRole);
}

function displayRole(user: User, profileRole?: string) {
  if (user.email?.toLowerCase() === SYSTEM_ADMIN_EMAIL) {
    return 'system_admin';
  }
  if (isManagedRole(profileRole)) {
    return profileRole;
  }
  if (isManagedRole(user.app_metadata.role)) {
    return user.app_metadata.role;
  }
  return 'unassigned';
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, POST, PATCH');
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
      const users: User[] = [];
      let page = 1;
      const perPage = 100;

      while (true) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
        if (error) {
          throw new Error(`Хэрэглэгчдийн жагсаалт уншиж чадсангүй: ${error.message}`);
        }
        users.push(...data.users);
        if (data.users.length < perPage) {
          break;
        }
        page += 1;
      }

      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, role');
      if (profilesError) {
        throw new Error(`Хэрэглэгчийн эрх уншиж чадсангүй: ${profilesError.message}`);
      }

      const roleById = new Map(
        (profiles ?? []).map((profile) => [profile.id as string, profile.role as string]),
      );
      res.status(200).json({
        users: users.map((user) => ({
          id: user.id,
          email: user.email ?? '',
          username: String(user.user_metadata.username ?? ''),
          role: displayRole(user, roleById.get(user.id)),
          createdAt: user.created_at,
          lastSignInAt: user.last_sign_in_at,
        })),
      });
      return;
    }

    if (req.method === 'POST') {
      const { email, username, password, role } = req.body ?? {};
      if (
        typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof username !== 'string' ||
        username.trim().length < 2 ||
        username.trim().length > 80 ||
        typeof password !== 'string' ||
        password.length < 12 ||
        !isManagedRole(role)
      ) {
        res.status(400).json({
          error: 'Имэйл зөв, хэрэглэгчийн нэр 2–80 тэмдэгт, нууц үг 12-аас доошгүй тэмдэгт байх ёстой. Эрхээ сонгоно уу.',
        });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const normalizedUsername = username.trim();
      if (normalizedEmail === SYSTEM_ADMIN_EMAIL) {
        res.status(409).json({ error: 'Системийн админы имэйлээр нэмэлт бүртгэл үүсгэхгүй.' });
        return;
      }

      const { data, error } = await supabase.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { username: normalizedUsername, display_name: normalizedUsername },
        app_metadata: { role },
      });
      if (error || !data.user) {
        res.status(409).json({ error: error?.message ?? 'Хэрэглэгч үүсгэж чадсангүй.' });
        return;
      }

      const { error: profileError } = await supabase.from('profiles').insert({
        id: data.user.id,
        username: normalizedUsername,
        display_name: normalizedUsername,
        role,
      });
      if (profileError) {
        const { error: rollbackError } = await supabase.auth.admin.deleteUser(data.user.id);
        console.error('Profile хадгалаагүй тул хэрэглэгчийг буцаан устгах оролдлого:', {
          profileError: profileError.message,
          rollbackError: rollbackError?.message,
        });
        res.status(409).json({ error: 'Хэрэглэгчийн бүртгэл хадгалагдсангүй. Нэр давхардсан эсэхийг шалгана уу.' });
        return;
      }

      try {
        await writeAdminLog(supabase, actor, 'user.created', 'user', data.user.id, {
          email: normalizedEmail,
          role,
        });
      } catch (error) {
        const { error: rollbackError } = await supabase.auth.admin.deleteUser(data.user.id);
        console.error('Бүртгэлийн лог үүсээгүй; хэрэглэгчийг буцаан цэвэрлэх оролдлого:', {
          error,
          rollbackError: rollbackError?.message,
        });
        res.status(500).json({ error: 'Бүртгэл үүсгэлээ, харин audit log хадгалагдсангүй. Админ логийг шалгана уу.' });
        return;
      }

      res.status(201).json({
        user: { id: data.user.id, email: normalizedEmail, username: normalizedUsername, role },
      });
      return;
    }

    const { id, role } = req.body ?? {};
    if (typeof id !== 'string' || !isManagedRole(role)) {
      res.status(400).json({ error: 'Хэрэглэгчийн ID болон зөв эрх шаардлагатай.' });
      return;
    }

    const { data: targetResult, error: targetError } = await supabase.auth.admin.getUserById(id);
    if (targetError || !targetResult.user) {
      res.status(404).json({ error: 'Хэрэглэгч олдсонгүй.' });
      return;
    }
    const target = targetResult.user;
    if (target.email?.toLowerCase() === SYSTEM_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Системийн админы эрхийг өөрчлөх боломжгүй.' });
      return;
    }

    const { data: previousProfile, error: previousProfileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', id)
      .maybeSingle();
    if (previousProfileError) {
      throw new Error(`Өмнөх хэрэглэгчийн эрхийг уншиж чадсангүй: ${previousProfileError.message}`);
    }
    const previousRole = displayRole(target, previousProfile?.role);
    const previousAppMetadata = { ...target.app_metadata };
    const { error: authError } = await supabase.auth.admin.updateUserById(id, {
      app_metadata: { ...target.app_metadata, role },
    });
    if (authError) {
      throw new Error(`Хэрэглэгчийн эрх шинэчилж чадсангүй: ${authError.message}`);
    }

    const username =
      typeof target.user_metadata.username === 'string'
        ? target.user_metadata.username
        : target.email?.split('@')[0] ?? id;
    const { error: profileError } = await supabase.from('profiles').upsert(
      { id, username, display_name: username, role },
      { onConflict: 'id' },
    );
    if (profileError) {
      const { error: rollbackError } = await supabase.auth.admin.updateUserById(id, {
        app_metadata: previousAppMetadata,
      });
      if (rollbackError) {
        console.error('Өөрчилсөн эрхийг буцаах оролдлого амжилтгүй:', rollbackError.message);
      }
      throw new Error(`Эрхийн бүртгэл хадгалж чадсангүй: ${profileError.message}`);
    }

    try {
      await writeAdminLog(supabase, actor, 'user.role_changed', 'user', id, {
        email: target.email ?? '',
        oldRole: previousRole,
        newRole: role,
      });
    } catch (error) {
      const { error: authRollbackError } = await supabase.auth.admin.updateUserById(id, {
        app_metadata: previousAppMetadata,
      });
      const { error: profileRollbackError } = previousProfile
        ? await supabase.from('profiles').update({ role: previousProfile.role }).eq('id', id)
        : await supabase.from('profiles').delete().eq('id', id);
      console.error('Role log хадгалагдаагүй тул өөрчлөлтийг буцаах оролдлого:', {
        error,
        authRollbackError: authRollbackError?.message,
        profileRollbackError: profileRollbackError?.message,
      });
      throw new Error('Эрхийн өөрчлөлтийн audit log хадгалагдаагүй тул эрхийг буцаахыг оролдлоо.');
    }
    res.status(200).json({ id, role });
  } catch (error) {
    console.error('Админ хэрэглэгчийн API алдаа:', error);
    if (supabase) {
      await writeErrorNotification(supabase, actor.id, 'api:admin/users', error, '/api/admin/users');
    }
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Хүсэлтийг боловсруулахад алдаа гарлаа.',
    });
  }
}
