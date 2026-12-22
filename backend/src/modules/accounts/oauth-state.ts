import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { prisma } from '../../db';
import { env } from '../../config/env';

type Provider = 'google' | 'microsoft';
const pending = new Map<string, { userId: string; sessionId: string; provider: Provider; expiresAt: number }>();
const lifetime = 10 * 60 * 1000;
const cookieName = (provider: Provider) => `emailhub_oauth_${provider}`;
const cookieOptions = (provider: Provider) => ({
  httpOnly: true, sameSite: 'lax' as const, secure: env.NODE_ENV === 'production',
  path: `/api/accounts/oauth/${provider}/callback`
});

export function createOAuthState(req: Request, res: Response, provider: Provider): string {
  for (const [key, value] of pending) {
    if (value.expiresAt <= Date.now()) pending.delete(key);
  }
  const state = crypto.randomBytes(32).toString('hex');
  pending.set(state, { userId: req.user!.id, sessionId: req.sessionRecord!.id, provider, expiresAt: Date.now() + lifetime });
  res.cookie(cookieName(provider), state, { ...cookieOptions(provider), maxAge: lifetime });
  return state;
}

export async function consumeOAuthState(req: Request, res: Response, provider: Provider, state?: string): Promise<string> {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName(provider)}=`))?.slice(cookieName(provider).length + 1);
  const record = state ? pending.get(state) : undefined;
  if (!state || !cookie || cookie !== state || !record || record.provider !== provider || record.expiresAt <= Date.now()) {
    throw new Error('Invalid or expired OAuth request. Start connecting your account again.');
  }
  pending.delete(state);
  res.clearCookie(cookieName(provider), cookieOptions(provider));
  const session = await prisma.session.findUnique({ where: { id: record.sessionId } });
  if (!session || session.userId !== record.userId || session.isRevoked || session.expiresAt <= new Date()) {
    throw new Error('Your login session expired. Sign in and start connecting your account again.');
  }
  return record.userId;
}
