import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from './db';
export type User = {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'FINANCE' | 'VIEWER';
};
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get('schoolledger_session')?.value;
  if (!token || token.length !== 64) return null;
  const session = await db().findOne('sessions', {
    token_hash: hash(token),
    expires_at: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await db().findOne(
    'users',
    { id: String(session.user_id), active: true },
    { projection: { id: 1, name: 1, email: 1, role: 1 } },
  );
  return user ? (user as User) : null;
}
export async function requireUser(roles?: User['role'][]) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (roles && !roles.includes(user.role))
    throw new Error('You do not have permission to perform this action.');
  return user;
}
export const requireFinance = () => requireUser(['ADMIN', 'FINANCE']);
export async function authenticate(
  email: string,
  password: string,
): Promise<{ error: string } | { user: User }> {
  const normalized = email.toLowerCase().trim();
  const allowed = await db()
    .transaction(async (tx) => {
      const now = new Date();
      const attempt = await tx.findOne('login_attempts', { email: normalized });
      if (attempt && attempt.locked_until instanceof Date && attempt.locked_until > now)
        return false;
      const expired =
        !attempt ||
        new Date(String(attempt.window_start)).getTime() < now.getTime() - 15 * 60 * 1000;
      const failures = expired ? 1 : Number(attempt?.failures) + 1;
      const data = {
        email: normalized,
        failures,
        window_start: expired ? now : attempt!.window_start,
        locked_until: failures > 5 ? new Date(now.getTime() + 15 * 60 * 1000) : null,
      };
      if (attempt) await tx.update('login_attempts', { id: attempt.id }, { $set: data });
      else await tx.insert('login_attempts', data);
      return failures <= 5;
    })
    .catch((error: unknown) => {
      // Concurrent first attempts can race on the unique email index; fail closed.
      if ((error as { code?: number })?.code === 11000) return false;
      throw error;
    });
  if (!allowed) return { error: 'Too many sign-in attempts. Please try again in 15 minutes.' };
  const user = await db().findOne('users', { email: normalized, active: true });
  const valid = await bcrypt.compare(
    password,
    user
      ? String(user.password_hash)
      : '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW',
  );
  if (!user || !valid) return { error: 'Incorrect email or password.' };
  const token = randomBytes(32).toString('hex');
  await db().transaction(async (tx) => {
    // Coordinate session issuance with password changes and account disabling.
    const active = await tx.update(
      'users',
      { id: user.id, active: true, password_hash: user.password_hash },
      { $inc: { session_version: 1 } },
    );
    if (!active) throw new Error('Account credentials changed. Please sign in again.');
    await tx.remove('login_attempts', { email: normalized });
    await tx.insert('sessions', {
      token_hash: hash(token),
      user_id: user.id,
      expires_at: new Date(Date.now() + 12 * 60 * 60 * 1000),
    });
  });
  (await cookies()).set('schoolledger_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 12 * 60 * 60,
  });
  return {
    user: {
      id: user.id,
      name: String(user.name),
      email: String(user.email),
      role: user.role as User['role'],
    },
  };
}
export async function endSession() {
  const jar = await cookies();
  const token = jar.get('schoolledger_session')?.value;
  if (token) await db().remove('sessions', { token_hash: hash(token) });
  jar.delete('schoolledger_session');
}
