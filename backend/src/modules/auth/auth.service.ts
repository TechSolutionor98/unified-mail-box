import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import type { Request } from 'express';
import { prisma, Role, UserStatus } from '../../db';
import type {
  RegisterInput,
  LoginInput,
  JwtTokenPayload,
  AuthenticatedUser
} from '../../types';
import { env } from '../../config/env';
import { defaultVault } from '../../crypto/vault';
import { AuditService } from '../audit/audit.service';
import { ConnectionTester } from '../accounts/connection-tester';

export class AuthService {
  public static async register(input: RegisterInput, req?: Request) {
    const signupSetting = await prisma.systemSetting.findUnique({
      where: { key: 'allow_public_signup' }
    });

    if (signupSetting) {
      const val = signupSetting.value as { enabled?: boolean };
      if (val.enabled === false) {
        const error = new Error('Public registration is currently disabled by administrator');
        (error as any).statusCode = 403;
        throw error;
      }
    }

    const existing = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() }
    });

    if (existing) {
      const error = new Error('An account with this email address already exists');
      (error as any).statusCode = 409;
      throw error;
    }

    const passwordHash = await bcrypt.hash(input.password, 12);

    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        name: input.name,
        role: Role.USER,
        status: UserStatus.ACTIVE,
        maxAccounts: 5,
        dailySendLimit: 500,
        storageQuotaBytes: BigInt(10737418240)
      }
    });

    const ip = req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req?.socket.remoteAddress || null;
    const userAgent = req?.headers['user-agent'] || null;
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        token: sessionToken,
        ipAddress: ip,
        userAgent,
        expiresAt
      }
    });

    const payload: JwtTokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id
    };

    const token = jwt.sign(payload, env.JWT_SECRET, { expiresIn: '7d' });

    return {
      user: this.sanitizeUser(user),
      token,
      expiresAt: session.expiresAt
    };
  }

  public static async login(input: LoginInput, req?: Request) {
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() }
    });

    if (!user) {
      const error = new Error('Invalid email or password');
      (error as any).statusCode = 401;
      throw error;
    }

    if (user.status === UserStatus.SUSPENDED) {
      const error = new Error('Account has been suspended. Please contact support.');
      (error as any).statusCode = 403;
      throw error;
    }

    if (user.status === UserStatus.BANNED) {
      const error = new Error('Account has been permanently banned.');
      (error as any).statusCode = 403;
      throw error;
    }

    const isValidPassword = await bcrypt.compare(input.password, user.passwordHash);
    if (!isValidPassword) {
      const error = new Error('Invalid email or password');
      (error as any).statusCode = 401;
      throw error;
    }

    const isAdmin = user.role === Role.SUPER_ADMIN || user.role === Role.ADMIN;
    const sessionDurationMs = isAdmin ? 2 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + sessionDurationMs);

    const ip = req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req?.socket.remoteAddress || null;
    const userAgent = req?.headers['user-agent'] || null;
    const sessionToken = crypto.randomBytes(32).toString('hex');

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        token: sessionToken,
        ipAddress: ip,
        userAgent,
        expiresAt
      }
    });

    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ip
      }
    });

    if (isAdmin) {
      await AuditService.log({
        actorId: user.id,
        action: 'ADMIN_LOGIN_SUCCESS',
        targetUserId: user.id,
        targetType: 'USER',
        targetId: user.id,
        metadata: { role: user.role, ip, userAgent },
        req
      });
    }

    const payload: JwtTokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      sessionId: session.id
    };

    const token = jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: isAdmin ? '2h' : '7d'
    });

    return {
      user: this.sanitizeUser(user),
      token,
      expiresAt: session.expiresAt
    };
  }

  /**
   * Change the login email. Requires the current password; the new email
   * must not belong to another account. Mailboxes/domains are untouched —
   * only the address used to sign in changes.
   */
  public static async changeEmail(userId: string, newEmailRaw: string, password: string) {
    const newEmail = String(newEmailRaw || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      const error = new Error('Please enter a valid email address');
      (error as any).statusCode = 400;
      throw error;
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }
    if (newEmail === user.email.toLowerCase()) {
      const error = new Error('This is already your login email');
      (error as any).statusCode = 400;
      throw error;
    }
    const isValid = await bcrypt.compare(password || '', user.passwordHash);
    if (!isValid) {
      const error = new Error('Incorrect password');
      (error as any).statusCode = 401;
      throw error;
    }
    const existing = await prisma.user.findUnique({ where: { email: newEmail } });
    if (existing) {
      const error = new Error('This email is already used by another account');
      (error as any).statusCode = 409;
      throw error;
    }
    const updated = await prisma.user.update({ where: { id: userId }, data: { email: newEmail } });
    return this.sanitizeUser(updated);
  }

  public static async reauthenticate(userId: string, password: string): Promise<string> {
    const user = await prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      const error = new Error('Incorrect password');
      (error as any).statusCode = 401;
      throw error;
    }

    return jwt.sign(
      {
        userId: user.id,
        type: 'REAUTH'
      },
      env.JWT_SECRET,
      { expiresIn: '5m' }
    );
  }

  public static async logout(sessionId: string): Promise<void> {
    await prisma.session.update({
      where: { id: sessionId },
      data: { isRevoked: true }
    });
  }

  public static async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        _count: {
          select: { emailAccounts: true }
        }
      }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    return {
      ...this.sanitizeUser(user),
      connectedAccountsCount: user._count.emailAccounts
    };
  }

  public static async webmailLogin(email: string, password: string, req?: Request, accountId?: string) {
    const emailLower = email.trim().toLowerCase();
    const account = accountId
      ? (await prisma.emailAccount.findFirst({
          where: { id: accountId, email: emailLower },
          include: { user: true }
        })) ||
        (await prisma.emailAccount.findFirst({
          where: { email: emailLower },
          include: { user: true }
        }))
      : await prisma.emailAccount.findFirst({
          where: { email: emailLower },
          include: { user: true }
        });

    if (!account) {
      const error = new Error('No mailbox account found matching this email address.');
      (error as any).statusCode = 404;
      throw error;
    }

    if (account.user.status === UserStatus.SUSPENDED || account.user.status === UserStatus.BANNED) {
      const error = new Error('This account has been suspended. Please contact support.');
      (error as any).statusCode = 403;
      throw error;
    }

    if ((account as any).loginSuspended) {
      const error = new Error('Login for this mailbox has been suspended by the administrator.');
      (error as any).statusCode = 403;
      throw error;
    }

    if (account.status !== 'ACTIVE') {
      const error = new Error('This mailbox is currently pending administrative approval or DNS setup.');
      (error as any).statusCode = 403;
      throw error;
    }

    let isValid = false;
    if (account.initialPassword) {
      try {
        const decrypted = defaultVault.decrypt(account.initialPassword);
        if (decrypted === password) isValid = true;
      } catch {}
    }

    if (!isValid && account.encryptedCredentials) {
      try {
        const creds: any = defaultVault.decrypt(account.encryptedCredentials);
        if (creds?.imapPassword === password || creds?.smtpPassword === password) {
          isValid = true;
        }
      } catch {}
    }

    // Fallback for linked Hostinger mailboxes whose password wasn't stored locally yet:
    // verify the password directly against IMAP and cache encrypted credentials on success.
    if (!isValid && !account.initialPassword && !account.encryptedCredentials && env.NODE_ENV !== 'test') {
      const sc = (account.serverConfig as Record<string, any> | null) || {};
      const imapHost = String(sc.imapHost || 'imap.hostinger.com');
      const imapPort = Number(sc.imapPort || 993);
      const imapSecure = sc.imapSecure !== undefined ? Boolean(sc.imapSecure) : true;
      const smtpHost = String(sc.smtpHost || 'smtp.hostinger.com');
      const smtpPort = Number(sc.smtpPort || 465);
      const smtpSecure = sc.smtpSecure !== undefined ? Boolean(sc.smtpSecure) : true;

      const probe = await ConnectionTester.testImap({
        host: imapHost,
        port: imapPort,
        secure: imapSecure,
        user: account.email,
        pass: password
      });

      if (probe.success) {
        isValid = true;
        try {
          const encryptedCredentials = defaultVault.encrypt({
            imapHost,
            imapPort,
            imapSecure,
            imapUser: account.email,
            imapPassword: password,
            smtpHost,
            smtpPort,
            smtpSecure,
            smtpUser: account.email,
            smtpPassword: password
          });
          await prisma.emailAccount.update({
            where: { id: account.id },
            data: { encryptedCredentials }
          });
        } catch {}
      }
    }

    if (!isValid) {
      const error = new Error('Invalid email address or mailbox password.');
      (error as any).statusCode = 401;
      throw error;
    }

    const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + sessionDurationMs);
    const ip = req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req?.socket.remoteAddress || null;
    const userAgent = req?.headers['user-agent'] || null;
    const sessionToken = crypto.randomBytes(32).toString('hex');

    const session = await prisma.session.create({
      data: {
        userId: account.userId,
        token: sessionToken,
        ipAddress: ip,
        userAgent,
        expiresAt
      }
    });

    const payload: JwtTokenPayload = {
      userId: account.userId,
      email: account.user.email,
      role: account.user.role,
      sessionId: session.id,
      mailboxId: account.id
    };

    const token = jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: '7d'
    });

    return {
      token,
      user: { ...this.sanitizeUser(account.user), role: Role.USER, mailboxId: account.id },
      mailbox: {
        id: account.id,
        email: account.email,
        displayName: account.displayName || account.email,
        provider: account.provider,
        status: account.status,
        storageQuotaBytes: account.storageQuotaBytes.toString(),
        storageUsedBytes: account.storageUsedBytes.toString()
      }
    };
  }

  private static sanitizeUser(user: any): AuthenticatedUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      twoFactorEnabled: user.twoFactorEnabled,
      maxAccounts: user.maxAccounts,
      dailySendLimit: user.dailySendLimit,
      storageQuotaBytes: user.storageQuotaBytes.toString(),
      forcePasswordReset: user.forcePasswordReset
    };
  }
}
