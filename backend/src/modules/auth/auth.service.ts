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
import { getPackageState } from '../admin/package-limits';
import { ConnectionTester } from '../accounts/connection-tester';
import { AdminNotificationService } from '../admin/admin-notification.service';
import { SyncService } from '../emails/sync.service';
import { PusherService } from '../admin/pusher.service';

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

    const clean = (v?: string) => (v && v.trim() ? v.trim() : null);
    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        name: input.name,
        // Public registration is business registration: the top-level
        // account is the business, name above is the contact person.
        isBusiness: true,
        businessName: clean(input.businessName) || input.name.trim(),
        ownerPhone: clean(input.ownerPhone),
        businessPhone: clean(input.businessPhone),
        businessAddress: clean(input.businessAddress),
        businessCity: clean(input.businessCity),
        businessCountry: clean(input.businessCountry),
        businessWebsite: clean(input.businessWebsite),
        createdByLabel: 'Self registered',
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

    PusherService.notify('business-registered', {
      title: 'New business registered',
      message: `${user.businessName || user.name} (${user.email}) just registered`,
      email: user.email,
      at: new Date().toISOString()
    });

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

    // Sub-users must accept the emailed invitation before first login.
    if (user.status === UserStatus.PENDING_INVITE) {
      const error = new Error(
        'Your invitation has not been accepted yet. Please open the invitation email we sent you and accept it, then sign in.'
      );
      (error as any).statusCode = 403;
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

    {
      await AuditService.log({
        actorId: user.id,
        action: isAdmin ? 'ADMIN_LOGIN_SUCCESS' : 'USER_LOGIN_SUCCESS',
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


  /**
   * Dual-OTP login-email change, step 1: the user types their full current
   * login email plus the new email. One 6-digit OTP is emailed to the
   * current address and a different one to the new address; the email only
   * changes when BOTH codes verify (step 2). Codes are stored SHA-256
   * hashed, expire in 10 minutes, allow 5 attempts, resend cooldown 60s.
   */
  public static async requestEmailChangeOtp(userId: string, currentEmailRaw: string, newEmailRaw: string) {
    const fail = (message: string, statusCode: number): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    const currentEmail = String(currentEmailRaw || '').trim().toLowerCase();
    const newEmail = String(newEmailRaw || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail)) fail('Please enter your full current login email', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) fail('Please enter a valid new email address', 400);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) fail('User not found', 404);
    if (currentEmail !== user!.email.toLowerCase()) {
      fail('The current email you entered does not match your login email', 400);
    }
    if (newEmail === user!.email.toLowerCase()) fail('This is already your login email', 400);
    const existing = await prisma.user.findUnique({ where: { email: newEmail } });
    if (existing) fail('This email is already used by another account', 409);

    const pending = await prisma.emailChangeOtp.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    if (pending && Date.now() - pending.lastSentAt.getTime() < 60 * 1000) {
      const wait = Math.ceil((60 * 1000 - (Date.now() - pending.lastSentAt.getTime())) / 1000);
      fail(`Please wait ${wait} seconds before requesting new codes`, 429);
    }

    const makeOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const hashOtp = (otp: string) => crypto.createHash('sha256').update(otp).digest('hex');
    const currentOtp = makeOtp();
    let newOtp = makeOtp();
    while (newOtp === currentOtp) newOtp = makeOtp();

    const otpEmail = (to: string, otp: string, which: string) => ({
      to,
      subject: `[Unified Mail] Your email-change code: ${otp}`,
      text: [
        `Hello ${user!.name},`,
        ``,
        `Use this code to confirm changing your Unified Mail login email from ${user!.email} to ${newEmail}.`,
        `This code was sent to your ${which} email address.`,
        ``,
        `Code: ${otp}`,
        ``,
        `It expires in 10 minutes. If you did not request this change, ignore this email — your login email will not change.`
      ].join('\n'),
      html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px;">
        <h2 style="margin: 0 0 10px; color: #1e293b; font-size: 18px;">Confirm your login email change</h2>
        <p style="margin: 0 0 6px; color: #334155; font-size: 14px; line-height: 1.6;">Hello ${user!.name}, use this code to confirm changing your Unified Mail login email from <strong>${user!.email}</strong> to <strong>${newEmail}</strong>. This code was sent to your ${which} email address.</p>
        <p style="margin: 16px 0; text-align: center;"><span style="display: inline-block; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #4f46e5; background: #eef2ff; border-radius: 12px; padding: 10px 22px;">${otp}</span></p>
        <p style="margin: 0; color: #64748b; font-size: 13px; line-height: 1.6;">It expires in 10 minutes. If you did not request this change, ignore this email — your login email will not change.</p>
      </div>`
    });

    const sentCurrent = await AdminNotificationService.sendSystemEmail(otpEmail(user!.email, currentOtp, 'current'));
    if (!sentCurrent.sent) {
      fail(`Could not send the code to your current email: ${sentCurrent.error || 'SMTP is not configured'}`, 409);
    }
    const sentNew = await AdminNotificationService.sendSystemEmail(otpEmail(newEmail, newOtp, 'new'));
    if (!sentNew.sent) {
      fail(`Could not send the code to the new email: ${sentNew.error || 'SMTP is not configured'}`, 409);
    }

    await prisma.emailChangeOtp.deleteMany({ where: { userId } });
    await prisma.emailChangeOtp.create({
      data: {
        userId,
        currentEmail: user!.email.toLowerCase(),
        newEmail,
        currentOtpHash: hashOtp(currentOtp),
        newOtpHash: hashOtp(newOtp),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        lastSentAt: new Date()
      }
    });

    return { currentEmail: user!.email, newEmail, expiresInSeconds: 600, resendCooldownSeconds: 60 };
  }

  /**
   * Dual-OTP login-email change, step 2: both codes must match the pending
   * request. Wrong codes count towards a 5-attempt lock. On success only
   * User.email changes — mailboxes/domains and the current session stay.
   */
  public static async verifyEmailChangeOtp(userId: string, currentOtpRaw: string, newOtpRaw: string, req?: Request) {
    const fail = (message: string, statusCode: number): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    const currentOtp = String(currentOtpRaw || '').trim();
    const newOtp = String(newOtpRaw || '').trim();
    if (!/^\d{6}$/.test(currentOtp) || !/^\d{6}$/.test(newOtp)) {
      fail('Enter both 6-digit codes', 400);
    }

    const pending = await prisma.emailChangeOtp.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    if (!pending) fail('No email change is in progress. Request new codes first.', 400);
    if (pending!.expiresAt.getTime() < Date.now()) {
      await prisma.emailChangeOtp.deleteMany({ where: { userId } });
      fail('These codes have expired. Request new codes.', 400);
    }
    if (pending!.attempts >= 5) {
      await prisma.emailChangeOtp.deleteMany({ where: { userId } });
      fail('Too many wrong attempts. Request new codes.', 429);
    }

    const hashOtp = (otp: string) => crypto.createHash('sha256').update(otp).digest('hex');
    const match = (otp: string, hash: string) =>
      crypto.timingSafeEqual(Buffer.from(hashOtp(otp)), Buffer.from(hash));
    const currentOk = match(currentOtp, pending!.currentOtpHash);
    const newOk = match(newOtp, pending!.newOtpHash);

    if (!currentOk || !newOk) {
      const updated = await prisma.emailChangeOtp.update({
        where: { id: pending!.id },
        data: { attempts: { increment: 1 } }
      });
      const left = Math.max(0, 5 - updated.attempts);
      if (left === 0) await prisma.emailChangeOtp.deleteMany({ where: { userId } });
      const which = !currentOk && !newOk
        ? 'Both codes are incorrect'
        : !currentOk
          ? 'The code sent to your current email is incorrect'
          : 'The code sent to your new email is incorrect';
      fail(`${which}. ${left} attempt(s) left.`, 400);
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) fail('User not found', 404);
    if (user!.email.toLowerCase() !== pending!.currentEmail) {
      await prisma.emailChangeOtp.deleteMany({ where: { userId } });
      fail('Your login email has already changed. Request new codes.', 409);
    }
    const existing = await prisma.user.findUnique({ where: { email: pending!.newEmail } });
    if (existing && existing.id !== userId) {
      await prisma.emailChangeOtp.deleteMany({ where: { userId } });
      fail('This email is now used by another account', 409);
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { email: pending!.newEmail }
    });
    await prisma.emailChangeOtp.deleteMany({ where: { userId } });
    await AuditService.log({
      actorId: userId,
      action: 'USER_EMAIL_CHANGED_OTP',
      targetUserId: userId,
      targetType: 'USER',
      targetId: userId,
      metadata: { from: pending!.currentEmail, to: pending!.newEmail },
      req
    });
    return this.sanitizeUser(updatedUser);
  }

  /**
   * Update own profile: contact name and (for business accounts) the
   * business details. Only fields present in the input are changed;
   * empty strings clear optional business fields. Email changes go
   * through the OTP flow, never here.
   */
  public static async updateProfile(
    userId: string,
    input: {
      name?: string;
      businessName?: string;
      ownerPhone?: string;
      businessPhone?: string;
      businessAddress?: string;
      businessCity?: string;
      businessCountry?: string;
      businessWebsite?: string;
    }
  ) {
    const data: Record<string, string | boolean | null> = {};
    if (input.name !== undefined) {
      const name = String(input.name || '').trim();
      if (name.length < 2 || name.length > 80) {
        throw Object.assign(new Error('Please enter a name (2–80 characters)'), { statusCode: 400 });
      }
      data.name = name;
    }
    const limits: Record<string, number> = {
      businessName: 160,
      ownerPhone: 40,
      businessPhone: 120,
      businessAddress: 300,
      businessCity: 100,
      businessCountry: 100,
      businessWebsite: 300
    };
    for (const field of Object.keys(limits)) {
      const raw = (input as Record<string, unknown>)[field];
      if (raw === undefined) continue;
      const value = String(raw || '').trim();
      if (value.length > limits[field]) {
        throw Object.assign(new Error(`${field} is too long (max ${limits[field]} characters)`), { statusCode: 400 });
      }
      if (field === 'businessName' && value && value.length < 2) {
        throw Object.assign(new Error('Business name must be at least 2 characters'), { statusCode: 400 });
      }
      data[field] = value || null;
    }
    if (Object.keys(data).length === 0) {
      throw Object.assign(new Error('Nothing to update'), { statusCode: 400 });
    }
    // Saving business details marks a top-level account as a business
    // (legacy accounts become explicit). Sub-users keep parent's business.
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { parentId: true, role: true }
    });
    if (!existing) throw Object.assign(new Error('User not found'), { statusCode: 404 });
    if (!existing.parentId && existing.role === Role.USER && data.businessName) {
      data.isBusiness = true;
    }
    const updated = await prisma.user.update({ where: { id: userId }, data });
    return this.sanitizeUser(updated);
  }

  /** Change own password; current session stays valid. */
  public static async changePassword(userId: string, currentPassword: string, newPassword: string, req?: Request) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });
    const isValid = await bcrypt.compare(currentPassword || '', user!.passwordHash);
    if (!isValid) throw Object.assign(new Error('Current password is incorrect'), { statusCode: 401 });
    if (!newPassword || newPassword.length < 8) {
      throw Object.assign(new Error('New password must be at least 8 characters'), { statusCode: 400 });
    }
    if (newPassword === currentPassword) {
      throw Object.assign(new Error('New password must be different from the current password'), { statusCode: 400 });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    await AuditService.log({
      actorId: userId,
      action: 'USER_PASSWORD_CHANGED',
      targetUserId: userId,
      targetType: 'USER',
      targetId: userId,
      metadata: {},
      req
    });
    return { changed: true };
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

    // Package state of the business (users resolve to their owner);
    // platform admins have no package and are never gated.
    const pkgState =
      user.role === Role.USER ? await getPackageState(user.parentId || user.id) : null;
    return {
      ...this.sanitizeUser(user),
      connectedAccountsCount: user._count.emailAccounts,
      packageStatus: pkgState ? pkgState.status : 'active',
      packageExpiresAt: pkgState?.expiresAt ? pkgState.expiresAt.toISOString() : null,
      packageName: pkgState?.packageName ?? null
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

    let credentialsJustSaved = false;
    // Fallback: stored password may be old/missing (e.g. changed on
    // Hostinger). Verify directly against IMAP; on success refresh the
    // stored credentials so login + sync use the current password.
    if (!isValid && env.NODE_ENV !== 'test') {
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
          credentialsJustSaved = true;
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

    await AuditService.log({
      actorId: account.userId,
      action: 'WEBMAIL_LOGIN_SUCCESS',
      targetUserId: account.userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email: account.email, ip, userAgent },
      req
    });

    // Previous-mail guarantee: every successful webmail login kicks off a
    // FULL background sync (all INBOX + Sent, deduped by Message-ID) so
    // old mail lands in our database without the user pressing Sync.
    // Fire-and-forget: the login response never waits for IMAP and a sync
    // failure never fails the login. The frontend's login auto-sync asks
    // for the same syncAll run, so both share one in-flight IMAP session
    // (SyncService in-flight dedupe). Storage quota can still pause the
    // import part-way; that is logged, not hidden.
    if (
      env.NODE_ENV !== 'test' &&
      (account.encryptedCredentials || credentialsJustSaved) &&
      !(account as any).receiveSuspended
    ) {
      SyncService.syncAccount(account.userId, account.id, 0, true)
        .then((r) => {
          console.log(
            `[WebmailLoginSync] ${account.email}: ${r.synced} new mail(s) saved to DB, ` +
              `${r.skipped} already stored${r.quotaExceeded ? ', paused: storage quota reached' : ''}.`
          );
        })
        .catch((err) => {
          console.warn(`[WebmailLoginSync] ${account.email} background sync failed:`, err?.message || err);
        });
    }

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


  /**
   * Admin "Manage" → enter the business owner's panel. Issues a normal
   * portal session for the business user (2h) carrying an
   * impersonationId claim; guards validate the ImpersonationSession row
   * on every request and force role USER, so the admin can do anything
   * the business can do in the portal — except change login credentials
   * (blockWhileImpersonating) or reach admin endpoints.
   * Suspended businesses may be entered (to fix things); banned may not.
   */
  public static async startImpersonation(
    admin: AuthenticatedUser,
    businessId: string,
    req?: Request
  ) {
    const fail = (message: string, statusCode: number): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    if (admin.impersonatedBy) fail('You are already inside a business panel. Go back to Admin first.', 403);
    if (admin.role !== Role.SUPER_ADMIN && admin.role !== Role.ADMIN) {
      fail('Only an admin can enter a business panel', 403);
    }

    const target = await prisma.user.findUnique({ where: { id: businessId } });
    if (!target) fail('Business not found', 404);
    if (target!.role !== Role.USER) {
      fail('Only a business account panel can be entered', 400);
    }
    if (target!.status === UserStatus.PENDING_INVITE) {
      fail('This user has not accepted their invitation yet, so their panel cannot be entered', 403);
    }
    if (target!.id === admin.id) fail('You cannot enter your own panel this way', 400);
    if (target!.status === UserStatus.BANNED) {
      fail('This business account is banned and its panel cannot be entered', 403);
    }

    const ip = req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req?.socket.remoteAddress || null;
    const userAgent = req?.headers['user-agent'] || null;
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

    const session = await prisma.session.create({
      data: {
        userId: target!.id,
        token: crypto.randomBytes(32).toString('hex'),
        ipAddress: ip,
        userAgent,
        device: 'admin-impersonation',
        expiresAt
      }
    });

    const impersonation = await prisma.impersonationSession.create({
      data: {
        adminId: admin.id,
        targetUserId: target!.id,
        token: crypto.randomBytes(32).toString('hex'),
        expiresAt,
        reason: 'Admin entered business panel from All Businesses (Manage)',
        ipAddress: ip
      }
    });

    const payload: JwtTokenPayload = {
      userId: target!.id,
      email: target!.email,
      role: Role.USER,
      sessionId: session.id,
      impersonationId: impersonation.id
    };
    const token = jwt.sign(payload, env.JWT_SECRET, { expiresIn: '2h' });

    // Cross-domain handoff: live admin (superadminpanel.*) and client
    // portal (tpanel.*) are different origins, so the portal token kept
    // in localStorage on the admin origin never reaches the portal, and
    // /dashboard on the admin host bounces back to /admin (middleware).
    // Issue a 60s single-use code instead: only its SHA-256 hash is kept
    // (in the otherwise-unused ImpersonationSession.token column, so no
    // schema change), and exchanging it rotates that hash, so the same
    // code can never be replayed. The raw session JWT never goes in a URL.
    const handoffCode = jwt.sign(
      {
        purpose: 'impersonation-handoff',
        impersonationId: impersonation.id,
        sessionId: session.id,
        userId: target!.id
      },
      env.JWT_SECRET,
      { expiresIn: '60s' }
    );
    await prisma.impersonationSession.update({
      where: { id: impersonation.id },
      data: { token: crypto.createHash('sha256').update(handoffCode).digest('hex') }
    });

    await AuditService.log({
      actorId: admin.id,
      action: 'ADMIN_IMPERSONATION_START',
      targetUserId: target!.id,
      targetType: 'USER',
      targetId: target!.id,
      metadata: {
        businessName: target!.businessName,
        businessEmail: target!.email,
        businessStatus: target!.status,
        impersonationId: impersonation.id,
        expiresAt: expiresAt.toISOString()
      },
      req
    });

    return {
      token,
      handoffCode,
      clientUrl: env.CLIENT_URL.replace(/\/$/, ''),
      expiresAt,
      user: {
        ...this.sanitizeUser(target),
        role: Role.USER,
        impersonatedBy: {
          adminId: admin.id,
          adminName: admin.name,
          adminEmail: admin.email,
          sessionId: impersonation.id,
          expiresAt: expiresAt.toISOString()
        }
      }
    };
  }

  /**
   * Public: exchange the 60s single-use handoff code (see
   * startImpersonation) for the impersonation portal session. Called by
   * the /impersonate page on the client-portal origin, where the token
   * is then stored in that origin's localStorage. Single-use is enforced
   * by atomically rotating the stored code hash.
   */
  public static async exchangeImpersonationHandoff(code: string, req?: Request) {
    const fail = (message: string, statusCode: number): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    let decoded: any;
    try {
      decoded = jwt.verify(String(code || ''), env.JWT_SECRET);
    } catch {
      fail('This login link has expired. Go back to Admin and click Login as Business again.', 401);
    }
    if (decoded?.purpose !== 'impersonation-handoff' || !decoded.impersonationId || !decoded.sessionId) {
      fail('Invalid login link. Go back to Admin and click Login as Business again.', 401);
    }
    const codeHash = crypto.createHash('sha256').update(String(code)).digest('hex');
    const claimed = await prisma.impersonationSession.updateMany({
      where: { id: decoded.impersonationId, token: codeHash, endedAt: null, expiresAt: { gt: new Date() } },
      data: { token: crypto.randomBytes(32).toString('hex') }
    });
    if (claimed.count !== 1) {
      fail('This login link was already used or has expired. Go back to Admin and click Login as Business again.', 401);
    }
    const impersonation = await prisma.impersonationSession.findUnique({
      where: { id: decoded.impersonationId },
      include: { admin: true, targetUser: true }
    });
    const session = await prisma.session.findUnique({ where: { id: decoded.sessionId } });
    if (
      !impersonation || !session || session.isRevoked || session.expiresAt < new Date() ||
      session.userId !== impersonation.targetUserId ||
      (impersonation.admin.role !== Role.SUPER_ADMIN && impersonation.admin.role !== Role.ADMIN) ||
      impersonation.admin.status !== UserStatus.ACTIVE ||
      impersonation.targetUser.status === UserStatus.BANNED
    ) {
      fail('This admin panel session is no longer valid. Go back to Admin and try again.', 401);
    }
    const remainingSeconds = Math.max(
      60,
      Math.floor((impersonation!.expiresAt.getTime() - Date.now()) / 1000)
    );
    const token = jwt.sign(
      {
        userId: impersonation!.targetUserId,
        email: impersonation!.targetUser.email,
        role: Role.USER,
        sessionId: session!.id,
        impersonationId: impersonation!.id
      } as JwtTokenPayload,
      env.JWT_SECRET,
      { expiresIn: remainingSeconds }
    );
    await AuditService.log({
      actorId: impersonation!.adminId,
      action: 'ADMIN_IMPERSONATION_HANDOFF_EXCHANGED',
      targetUserId: impersonation!.targetUserId,
      targetType: 'USER',
      targetId: impersonation!.targetUserId,
      metadata: { impersonationId: impersonation!.id },
      req
    });
    return {
      token,
      expiresAt: impersonation!.expiresAt,
      user: {
        ...this.sanitizeUser(impersonation!.targetUser),
        role: Role.USER,
        impersonatedBy: {
          adminId: impersonation!.adminId,
          adminName: impersonation!.admin.name,
          adminEmail: impersonation!.admin.email,
          sessionId: impersonation!.id,
          expiresAt: impersonation!.expiresAt.toISOString()
        }
      }
    };
  }

  /** End an impersonation session: mark it ended and revoke its portal session. */
  public static async stopImpersonation(user: AuthenticatedUser, sessionRecordId?: string, req?: Request) {
    if (!user.impersonatedBy) {
      throw Object.assign(new Error('This session is not an admin panel session'), { statusCode: 400 });
    }
    await prisma.impersonationSession.updateMany({
      where: { id: user.impersonatedBy.sessionId, endedAt: null },
      data: { endedAt: new Date() }
    });
    if (sessionRecordId) {
      await prisma.session.updateMany({
        where: { id: sessionRecordId },
        data: { isRevoked: true }
      });
    }
    await AuditService.log({
      actorId: user.impersonatedBy.adminId,
      action: 'ADMIN_IMPERSONATION_STOP',
      targetUserId: user.id,
      targetType: 'USER',
      targetId: user.id,
      metadata: { impersonationId: user.impersonatedBy.sessionId },
      req
    });
    return { stopped: true };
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
      forcePasswordReset: user.forcePasswordReset,
      parentId: user.parentId ?? null,
      accessLevel: user.accessLevel ?? null,
      isBusiness: user.isBusiness ?? false,
      businessName: user.businessName ?? null,
      ownerPhone: user.ownerPhone ?? null,
      businessPhone: user.businessPhone ?? null,
      businessAddress: user.businessAddress ?? null,
      businessCity: user.businessCity ?? null,
      businessCountry: user.businessCountry ?? null,
      businessWebsite: user.businessWebsite ?? null,
      createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : undefined
    };
  }
}
