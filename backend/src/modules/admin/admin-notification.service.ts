import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { prisma, AccountProvider, AccountStatus, Role } from '../../db';
import { env } from '../../config/env';
import { defaultVault } from '../../crypto/vault';
import { AuditService } from '../audit/audit.service';
import { UserNotificationService } from './user-notification.service';

const NOTIFICATIONS_KEY = 'admin_notifications';
const NOTIFICATION_CONFIG_KEY = 'admin_notification_config';
const DOMAIN_DNS_PREFIX = 'domain_dns_override:';
const MAX_NOTIFICATIONS = 100;

export interface DnsRecordEntry {
  type: 'TXT' | 'MX' | 'CNAME' | 'A' | 'NS';
  name: string;
  value: string;
  priority?: number | null;
  ttl?: number;
  required?: boolean;
  label?: string;
}

export interface AdminProvidedDomainDns {
  domain: string;
  verificationTxt: string;
  verificationHost: string;
  records: DnsRecordEntry[];
  adminNote: string | null;
  sentByAdminId: string;
  sentToEmail: string | null;
  emailSent: boolean;
  emailError: string | null;
  updatedAt: string;
}

export interface AdminNotificationItem {
  id: string;
  type: 'NEW_DOMAIN_REQUEST' | 'PACKAGE_REQUEST';
  title: string;
  message: string;
  domain: string | null;
  packageId?: string | null;
  packageName?: string | null;
  requestedEmail: string | null;
  userId: string;
  userEmail: string;
  userName: string | null;
  requestId: string;
  isRead: boolean;
  emailSent: boolean;
  emailRecipients: string[];
  emailError: string | null;
  createdAt: string;
}

export interface StoredNotificationConfig {
  adminNotificationEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassEncrypted: string | null;
  fromEmail: string;
}

export interface PublicNotificationConfig {
  adminNotificationEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPass: boolean;
  fromEmail: string;
  detectedFallbackEmail: string | null;
}

const DEFAULT_CONFIG: StoredNotificationConfig = {
  adminNotificationEmail: '',
  smtpHost: '',
  smtpPort: 465,
  smtpSecure: true,
  smtpUser: '',
  smtpPassEncrypted: null,
  fromEmail: ''
};

const escHtml = (val: string) =>
  val.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

export class AdminNotificationService {
  private static async readNotifications(): Promise<AdminNotificationItem[]> {
    const row = await prisma.systemSetting.findUnique({ where: { key: NOTIFICATIONS_KEY } });
    const list = row?.value as unknown;
    return Array.isArray(list) ? (list as AdminNotificationItem[]) : [];
  }

  private static async writeNotifications(items: AdminNotificationItem[]): Promise<void> {
    const trimmed = items.slice(0, MAX_NOTIFICATIONS);
    await prisma.systemSetting.upsert({
      where: { key: NOTIFICATIONS_KEY },
      create: { key: NOTIFICATIONS_KEY, value: trimmed as any },
      update: { value: trimmed as any }
    });
  }

  private static async readStoredConfig(): Promise<StoredNotificationConfig> {
    const row = await prisma.systemSetting.findUnique({ where: { key: NOTIFICATION_CONFIG_KEY } });
    const val = (row?.value as unknown as Partial<StoredNotificationConfig> | null) || null;
    return {
      ...DEFAULT_CONFIG,
      ...(val || {})
    };
  }

  private static async findFallbackSmtpAccount() {
    const accounts = await prisma.emailAccount.findMany({
      where: {
        provider: AccountProvider.IMAP_SMTP,
        status: AccountStatus.ACTIVE,
        encryptedCredentials: { not: null }
      },
      include: { user: { select: { role: true } } },
      orderBy: { createdAt: 'asc' },
      take: 10
    });

    // Prefer an admin-owned mailbox first
    const sorted = [...accounts].sort((a, b) => {
      const aAdmin = a.user.role === Role.SUPER_ADMIN || a.user.role === Role.ADMIN ? 0 : 1;
      const bAdmin = b.user.role === Role.SUPER_ADMIN || b.user.role === Role.ADMIN ? 0 : 1;
      return aAdmin - bAdmin;
    });

    for (const acc of sorted) {
      if (!acc.encryptedCredentials) continue;
      try {
        const creds = defaultVault.decrypt<any>(acc.encryptedCredentials);
        if (creds?.smtpHost && creds?.smtpUser && creds?.smtpPassword) {
          return { email: acc.email, creds };
        }
      } catch {}
    }

    return null;
  }

  public static async getPublicConfig(): Promise<PublicNotificationConfig> {
    const cfg = await this.readStoredConfig();
    const fallback = await this.findFallbackSmtpAccount();

    return {
      adminNotificationEmail: cfg.adminNotificationEmail || env.ADMIN_NOTIFICATION_EMAIL || '',
      smtpHost: cfg.smtpHost || env.SMTP_HOST || '',
      smtpPort: cfg.smtpPort || env.SMTP_PORT || 465,
      smtpSecure: cfg.smtpHost ? cfg.smtpSecure : env.SMTP_SECURE !== 'false',
      smtpUser: cfg.smtpUser || env.SMTP_USER || '',
      hasSmtpPass: Boolean(cfg.smtpPassEncrypted || env.SMTP_PASS),
      fromEmail: cfg.fromEmail || env.SMTP_FROM || '',
      detectedFallbackEmail: fallback?.email || null
    };
  }

  public static async saveConfig(
    adminId: string,
    input: {
      adminNotificationEmail?: string;
      smtpHost?: string;
      smtpPort?: number;
      smtpSecure?: boolean;
      smtpUser?: string;
      smtpPass?: string;
      fromEmail?: string;
    }
  ): Promise<PublicNotificationConfig> {
    const current = await this.readStoredConfig();
    let smtpPassEncrypted = current.smtpPassEncrypted;
    if (typeof input.smtpPass === 'string' && input.smtpPass.trim().length > 0) {
      smtpPassEncrypted = defaultVault.encrypt(input.smtpPass.trim());
    }

    const updated: StoredNotificationConfig = {
      adminNotificationEmail:
        input.adminNotificationEmail !== undefined ? input.adminNotificationEmail.trim() : current.adminNotificationEmail,
      smtpHost: input.smtpHost !== undefined ? input.smtpHost.trim() : current.smtpHost,
      smtpPort: input.smtpPort !== undefined ? Number(input.smtpPort) || 465 : current.smtpPort,
      smtpSecure: input.smtpSecure !== undefined ? Boolean(input.smtpSecure) : current.smtpSecure,
      smtpUser: input.smtpUser !== undefined ? input.smtpUser.trim() : current.smtpUser,
      smtpPassEncrypted,
      fromEmail: input.fromEmail !== undefined ? input.fromEmail.trim() : current.fromEmail
    };

    await prisma.systemSetting.upsert({
      where: { key: NOTIFICATION_CONFIG_KEY },
      create: { key: NOTIFICATION_CONFIG_KEY, value: updated as any, updatedByUserId: adminId },
      update: { value: updated as any, updatedByUserId: adminId }
    });

    return this.getPublicConfig();
  }

  public static async listNotifications() {
    const items = await this.readNotifications();
    const unreadCount = items.filter((n) => !n.isRead).length;
    return { unreadCount, notifications: items };
  }

  public static async markRead(id: string) {
    const items = await this.readNotifications();
    const updated = items.map((item) => (item.id === id ? { ...item, isRead: true } : item));
    await this.writeNotifications(updated);
    return { unreadCount: updated.filter((n) => !n.isRead).length };
  }

  public static async markAllRead() {
    const items = await this.readNotifications();
    const updated = items.map((item) => ({ ...item, isRead: true }));
    await this.writeNotifications(updated);
    return { unreadCount: 0 };
  }

  public static async markDomainRequestRead(domain: string) {
    try {
      const clean = domain.trim().toLowerCase();
      const items = await this.readNotifications();
      let changed = false;
      const updated = items.map((item) => {
        if (item.domain === clean && !item.isRead) {
          changed = true;
          return { ...item, isRead: true };
        }
        return item;
      });
      if (changed) {
        await this.writeNotifications(updated);
      }
    } catch {}
  }

  /** Resolves target recipient emails for admin alerts (custom configured email + non-local admins). */
  private static async resolveRecipients(): Promise<string[]> {
    const cfg = await this.readStoredConfig();
    const rawList = (cfg.adminNotificationEmail || env.ADMIN_NOTIFICATION_EMAIL || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));

    if (rawList.length > 0) {
      return Array.from(new Set(rawList));
    }

    const admins = await prisma.user.findMany({
      where: { role: { in: [Role.SUPER_ADMIN, Role.ADMIN] }, status: 'ACTIVE' },
      select: { email: true }
    });

    const externalAdmins = admins
      .map((a) => a.email.trim().toLowerCase())
      .filter((email) => !email.endsWith('.local') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

    if (externalAdmins.length > 0) {
      return Array.from(new Set(externalAdmins));
    }

    const fallback = await this.findFallbackSmtpAccount();
    if (fallback?.email) {
      return [fallback.email.toLowerCase()];
    }

    return [];
  }

  /** Resolves SMTP credentials (Admin config -> .env -> active Hostinger/IMAP_SMTP mailbox in DB). */
  private static async resolveSmtpConfig(): Promise<{
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  } | null> {
    const cfg = await this.readStoredConfig();
    let savedPass = '';
    if (cfg.smtpPassEncrypted) {
      try {
        savedPass = defaultVault.decrypt<string>(cfg.smtpPassEncrypted);
      } catch {}
    }

    if (cfg.smtpHost && cfg.smtpUser && savedPass) {
      return {
        host: cfg.smtpHost,
        port: cfg.smtpPort || 465,
        secure: cfg.smtpSecure,
        user: cfg.smtpUser,
        pass: savedPass,
        from: cfg.fromEmail || cfg.smtpUser
      };
    }

    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
      return {
        host: env.SMTP_HOST,
        port: env.SMTP_PORT || 465,
        secure: env.SMTP_SECURE !== 'false',
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: env.SMTP_FROM || env.SMTP_USER
      };
    }

    const fallback = await this.findFallbackSmtpAccount();
    if (fallback) {
      return {
        host: fallback.creds.smtpHost,
        port: Number(fallback.creds.smtpPort) || 465,
        secure: fallback.creds.smtpSecure !== undefined ? Boolean(fallback.creds.smtpSecure) : true,
        user: fallback.creds.smtpUser,
        pass: fallback.creds.smtpPassword,
        from: cfg.fromEmail || fallback.email
      };
    }

    return null;
  }

  private static async sendEmailAlert(payload: {
    subject: string;
    text: string;
    html: string;
    overrideRecipient?: string;
  }): Promise<{ sent: boolean; recipients: string[]; error: string | null }> {
    const recipients = payload.overrideRecipient
      ? [payload.overrideRecipient.trim().toLowerCase()]
      : await this.resolveRecipients();

    if (recipients.length === 0) {
      return {
        sent: false,
        recipients: [],
        error: 'No Admin notification email configured. Set Admin Notification Email in Admin Console.'
      };
    }

    if (env.NODE_ENV === 'test') {
      return { sent: false, recipients, error: 'Skipped network SMTP in test environment' };
    }

    const smtp = await this.resolveSmtpConfig();
    if (!smtp) {
      return {
        sent: false,
        recipients,
        error: 'No SMTP sender configured yet (configure SMTP in Alerts Settings or connect an active mailbox).'
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: {
          user: smtp.user,
          pass: smtp.pass
        },
        tls: { rejectUnauthorized: false },
        connectionTimeout: 12000,
        greetingTimeout: 12000
      });

      await transporter.sendMail({
        from: `"Unified Mail Alerts" <${smtp.from}>`,
        to: recipients.join(', '),
        subject: payload.subject,
        text: payload.text,
        html: payload.html
      });

      return { sent: true, recipients, error: null };
    } catch (err: any) {
      console.warn('[AdminNotification] Failed sending email alert:', err.message);
      return { sent: false, recipients, error: err.message || 'SMTP send failed' };
    }
  }

  /**
   * Sends one system email (e.g. an OTP) through the configured SMTP
   * sender. Returns sent:false with an honest error when no SMTP sender
   * is configured — callers must not claim success in that case.
   */
  public static async sendSystemEmail(payload: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ sent: boolean; error: string | null }> {
    if (env.NODE_ENV === 'test') {
      return { sent: false, error: 'Skipped network SMTP in test environment' };
    }
    const smtp = await this.resolveSmtpConfig();
    if (!smtp) {
      return {
        sent: false,
        error: 'No SMTP sender configured yet (configure SMTP in Alerts Settings or connect an active mailbox).'
      };
    }
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.pass },
        tls: { rejectUnauthorized: false },
        connectionTimeout: 12000,
        greetingTimeout: 12000
      });
      await transporter.sendMail({
        from: `"Unified Mail" <${smtp.from}>`,
        to: payload.to.trim().toLowerCase(),
        subject: payload.subject,
        text: payload.text,
        html: payload.html
      });
      return { sent: true, error: null };
    } catch (err: any) {
      console.warn('[SystemEmail] Failed sending email:', err.message);
      return { sent: false, error: err.message || 'SMTP send failed' };
    }
  }

  /**
   * Saves an in-app Admin notification and sends an email alert when a user requests a new domain.
   */
  public static async notifyNewDomainRequest(params: {
    requestId: string;
    userId: string;
    domain: string;
    requestedEmail?: string | null;
    userNote?: string | null;
  }): Promise<AdminNotificationItem> {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { name: true, email: true }
    });

    const userEmail = user?.email || 'Unknown user';
    const userName = user?.name || null;
    const displayUser = userName ? `${userName} (${userEmail})` : userEmail;
    const requestedMailboxText = params.requestedEmail
      ? ` to create ${params.requestedEmail}`
      : '';

    const title = `New Domain Request: ${params.domain}`;
    const message = `${displayUser} requested to add "${params.domain}"${requestedMailboxText}.`;
    const adminPortalUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/admin`;

    const emailResult = await this.sendEmailAlert({
      subject: `[New Domain Request] ${params.domain} — requested by ${userEmail}`,
      text: [
        `New Domain Request Received`,
        ``,
        `Client: ${displayUser}`,
        `Domain Requested: ${params.domain}`,
        params.requestedEmail ? `Requested Mailbox: ${params.requestedEmail}` : null,
        params.userNote ? `Note: ${params.userNote}` : null,
        ``,
        `Next Step:`,
        `1. Add "${params.domain}" in Hostinger hPanel (Emails -> Add Domain).`,
        `2. Open Admin Console and approve the request: ${adminPortalUrl}`
      ]
        .filter((l) => l !== null)
        .join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #4f46e5, #7c3aed); padding: 20px 24px; color: #ffffff;">
            <p style="margin: 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.85;">Unified Mail Admin Alert</p>
            <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 700;">New Domain Request: ${escHtml(params.domain)}</h2>
          </div>
          <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">A client submitted a request to add a new business domain and create email accounts on it.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 12px; overflow: hidden;">
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b; width: 150px; border-bottom: 1px solid #e2e8f0;">Client</td>
                <td style="padding: 10px 14px; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${escHtml(displayUser)}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b; border-bottom: 1px solid #e2e8f0;">Domain</td>
                <td style="padding: 10px 14px; font-family: monospace; font-weight: 700; color: #4f46e5; border-bottom: 1px solid #e2e8f0;">${escHtml(params.domain)}</td>
              </tr>
              ${
                params.requestedEmail
                  ? `<tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b; border-bottom: 1px solid #e2e8f0;">Requested Mailbox</td>
                <td style="padding: 10px 14px; font-family: monospace; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${escHtml(params.requestedEmail)}</td>
              </tr>`
                  : ''
              }
              ${
                params.userNote
                  ? `<tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b;">Notes</td>
                <td style="padding: 10px 14px;">${escHtml(params.userNote)}</td>
              </tr>`
                  : ''
              }
            </table>
            <p style="margin-bottom: 20px;">Add <strong>${escHtml(params.domain)}</strong> in Hostinger hPanel and approve this request in the Admin Console so the client's mailbox goes live automatically.</p>
            <a href="${escHtml(adminPortalUrl)}" style="display: inline-block; padding: 12px 20px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 10px; font-size: 13px;">Review Request in Admin Console &rarr;</a>
          </div>
        </div>
      `
    });

    const item: AdminNotificationItem = {
      id: crypto.randomUUID(),
      type: 'NEW_DOMAIN_REQUEST',
      title,
      message,
      domain: params.domain,
      requestedEmail: params.requestedEmail || null,
      userId: params.userId,
      userEmail,
      userName,
      requestId: params.requestId,
      isRead: false,
      emailSent: emailResult.sent,
      emailRecipients: emailResult.recipients,
      emailError: emailResult.error,
      createdAt: new Date().toISOString()
    };

    const existing = await this.readNotifications();
    await this.writeNotifications([item, ...existing]);

    return item;
  }

  /**
   * Saves an in-app Admin notification and sends an email alert when a
   * business requests a package from the user Packages page. The admin
   * activates it from All Businesses after collecting payment manually.
   */
  public static async notifyPackageRequest(params: {
    userId: string;
    businessName?: string | null;
    packageId: string;
    packageName: string;
    priceLabel: string;
  }): Promise<AdminNotificationItem> {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { name: true, email: true }
    });
    const userEmail = user?.email || 'Unknown user';
    const userName = user?.name || null;
    const displayBusiness = params.businessName
      ? `${params.businessName} (${userEmail})`
      : userName
        ? `${userName} (${userEmail})`
        : userEmail;
    const title = `Package Request: ${params.packageName}`;
    const message = `${displayBusiness} requested the "${params.packageName}" package (${params.priceLabel}).`;
    const adminPortalUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/admin?tab=businesses`;

    const emailResult = await this.sendEmailAlert({
      subject: `[Package Request] ${params.packageName} — requested by ${userEmail}`,
      text: [
        `New Package Request Received`,
        ``,
        `Business: ${displayBusiness}`,
        `Package: ${params.packageName}`,
        `Price: ${params.priceLabel}`,
        ``,
        `Next Step:`,
        `Collect payment manually, then assign "${params.packageName}" to this business from All Businesses: ${adminPortalUrl}`
      ].join('\n'),
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #4f46e5, #7c3aed); padding: 20px 24px; color: #ffffff;">
            <p style="margin: 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.85;">Unified Mail Admin Alert</p>
            <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 700;">Package Request: ${escHtml(params.packageName)}</h2>
          </div>
          <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">A business requested a package from their Packages page. There is no online payment — collect payment manually, then assign the package.</p>
            <table style="width: 100%; border-collapse: collapse; margin: 16px 0; background: #f8fafc; border-radius: 12px; overflow: hidden;">
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b; width: 150px; border-bottom: 1px solid #e2e8f0;">Business</td>
                <td style="padding: 10px 14px; font-weight: 700; border-bottom: 1px solid #e2e8f0;">${escHtml(displayBusiness)}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b; border-bottom: 1px solid #e2e8f0;">Package</td>
                <td style="padding: 10px 14px; font-weight: 700; color: #4f46e5; border-bottom: 1px solid #e2e8f0;">${escHtml(params.packageName)}</td>
              </tr>
              <tr>
                <td style="padding: 10px 14px; font-weight: 600; color: #64748b;">Price</td>
                <td style="padding: 10px 14px; font-weight: 700;">${escHtml(params.priceLabel)}</td>
              </tr>
            </table>
            <a href="${escHtml(adminPortalUrl)}" style="display: inline-block; padding: 12px 20px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 10px; font-size: 13px;">Open All Businesses &rarr;</a>
          </div>
        </div>
      `
    });

    const item: AdminNotificationItem = {
      id: crypto.randomUUID(),
      type: 'PACKAGE_REQUEST',
      title,
      message,
      domain: null,
      packageId: params.packageId,
      packageName: params.packageName,
      requestedEmail: null,
      userId: params.userId,
      userEmail,
      userName,
      requestId: params.packageId,
      isRead: false,
      emailSent: emailResult.sent,
      emailRecipients: emailResult.recipients,
      emailError: emailResult.error,
      createdAt: new Date().toISOString()
    };

    const existing = await this.readNotifications();
    await this.writeNotifications([item, ...existing]);

    return item;
  }

  /**
   * Communicator: announcement email to users' login emails via the
   * configured SMTP sender. Sends individually (recipients never see each
   * other). Never fakes success: no SMTP -> error the caller surfaces.
   */
  public static async sendAnnouncement(params: {
    adminId: string;
    subject: string;
    message: string;
    audience: 'all' | 'users' | 'admins';
  }): Promise<{ sent: number; failed: number; total: number; error?: string }> {
    const roleFilter =
      params.audience === 'admins'
        ? { role: { in: [Role.SUPER_ADMIN, Role.ADMIN] } }
        : params.audience === 'users'
          ? { role: Role.USER }
          : {};
    const recipients = await prisma.user.findMany({
      where: { ...roleFilter, status: 'ACTIVE' },
      select: { email: true }
    });
    const emails = Array.from(
      new Set(
        recipients
          .map((r) => r.email.trim().toLowerCase())
          .filter((e) => !e.endsWith('.local') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      )
    );

    // Record the announcement regardless of delivery outcome.
    await prisma.announcement.create({
      data: {
        title: params.subject,
        content: params.message,
        type: 'INFO',
        targetRole: params.audience === 'admins' ? Role.ADMIN : params.audience === 'users' ? Role.USER : null,
        createdByUserId: params.adminId
      }
    });

    if (emails.length === 0) {
      return { sent: 0, failed: 0, total: 0, error: 'No active recipients with a deliverable login email for this audience.' };
    }
    if (env.NODE_ENV === 'test') {
      return { sent: 0, failed: emails.length, total: emails.length, error: 'Skipped network SMTP in test environment' };
    }
    const smtp = await this.resolveSmtpConfig();
    if (!smtp) {
      return {
        sent: 0,
        failed: emails.length,
        total: emails.length,
        error: 'No SMTP sender configured yet (configure SMTP in Alerts Settings or connect an active mailbox). Announcement was saved but not emailed.'
      };
    }

    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
      tls: { rejectUnauthorized: false },
      connectionTimeout: 12000,
      greetingTimeout: 12000
    });
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let sent = 0;
    let failed = 0;
    let firstError: string | undefined;
    for (const to of emails) {
      try {
        await transporter.sendMail({
          from: `"Unified Mail" <${smtp.from}>`,
          to,
          subject: params.subject,
          text: params.message,
          html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px;"><h2 style="margin: 0 0 10px; color: #1e293b; font-size: 18px;">${esc(params.subject)}</h2><p style="margin: 0; color: #334155; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${esc(params.message)}</p></div>`
        });
        sent++;
      } catch (err: any) {
        failed++;
        if (!firstError) firstError = err.message || 'SMTP send failed';
      }
    }
    return { sent, failed, total: emails.length, ...(failed > 0 && firstError ? { error: firstError } : {}) };
  }

  public static async sendTestEmail(overrideRecipient?: string) {
    const result = await this.sendEmailAlert({
      overrideRecipient,
      subject: '[Unified Mail] Admin Alert Email Test Successful',
      text: 'This is a test notification email from your Unified Mail Admin Console. New domain requests will be delivered here automatically.',
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px;">
          <h2 style="margin: 0 0 10px; color: #4f46e5;">Admin Email Alerts Working!</h2>
          <p style="margin: 0; color: #334155; font-size: 14px; line-height: 1.6;">
            Your Unified Mail Admin Console is properly configured to send email notifications whenever a user submits a new domain request.
          </p>
        </div>
      `
    });

    return result;
  }

  public static async getDomainDnsOverride(domain: string): Promise<AdminProvidedDomainDns | null> {
    const clean = domain.trim().toLowerCase();
    const row = await prisma.systemSetting.findUnique({ where: { key: `${DOMAIN_DNS_PREFIX}${clean}` } });
    return (row?.value as unknown as AdminProvidedDomainDns | null) || null;
  }

  public static async sendDomainDnsToClient(params: {
    adminId: string;
    domain: string;
    clientEmail?: string | null;
    clientUserId?: string | null;
    requestId?: string | null;
    verificationTxt?: string | null;
    verificationHost?: string | null;
    records?: DnsRecordEntry[];
    adminNote?: string | null;
    sendEmail?: boolean;
  }): Promise<AdminProvidedDomainDns> {
    const cleanDomain = params.domain.trim().toLowerCase();
    const verificationHost = (params.verificationHost || '@').trim() || '@';

    const cleanRecords: DnsRecordEntry[] = Array.isArray(params.records)
      ? params.records
          .filter((r) => r && r.type && r.name && r.value)
          .map((r) => ({
            type: r.type,
            name: String(r.name).trim(),
            value: String(r.value).trim(),
            priority:
              r.priority !== undefined && r.priority !== null && r.priority !== ('' as any)
                ? Number(r.priority)
                : null,
            ttl: Number(r.ttl) || 3600,
            required: r.required !== undefined ? Boolean(r.required) : true,
            label: r.label ? String(r.label).trim() : r.type
          }))
      : [];

    const explicitTxt = (params.verificationTxt || '').trim();
    const firstTxtFromRows = cleanRecords.find((r) => r.type === 'TXT')?.value || '';
    const verificationTxt = explicitTxt || firstTxtFromRows;

    if (!verificationTxt && cleanRecords.length === 0) {
      const err: any = new Error('Please add at least one DNS record (Type, Host, and Value) to send to the client.');
      err.statusCode = 400;
      throw err;
    }

    let emailSent = false;
    let emailError: string | null = null;

    // Resolve associated client users & fallback recipient email if caller omitted them
    const targetUserIds = new Set<string>();
    if (params.clientUserId) targetUserIds.add(params.clientUserId);

    const [domainReqs, domainAssignments] = await Promise.all([
      prisma.domainRequest.findMany({
        where: { domain: cleanDomain },
        include: { user: { select: { id: true, email: true } } }
      }),
      prisma.domainAssignment.findMany({
        where: { domain: cleanDomain },
        include: { user: { select: { id: true, email: true } } }
      })
    ]);

    for (const r of domainReqs) targetUserIds.add(r.user.id);
    for (const a of domainAssignments) targetUserIds.add(a.user.id);

    let recipient = (params.clientEmail || '').trim().toLowerCase() || null;
    if (!recipient) {
      recipient =
        domainReqs[0]?.user?.email?.trim().toLowerCase() ||
        domainAssignments[0]?.user?.email?.trim().toLowerCase() ||
        null;
    }
    if (recipient && targetUserIds.size === 0) {
      const matchedUser = await prisma.user.findUnique({ where: { email: recipient }, select: { id: true } });
      if (matchedUser) targetUserIds.add(matchedUser.id);
    }

    const emailRows: DnsRecordEntry[] =
      cleanRecords.length > 0
        ? cleanRecords
        : verificationTxt
        ? [{ type: 'TXT', name: verificationHost, value: verificationTxt, priority: null, ttl: 3600 }]
        : [];
    const includeSeparateExplicitTxt =
      Boolean(explicitTxt) &&
      cleanRecords.length > 0 &&
      !cleanRecords.some((r) => r.type === 'TXT' && r.value === explicitTxt);

    if (params.sendEmail !== false && recipient && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      const clientDashboardUrl = `${env.CLIENT_URL.replace(/\/$/, '')}/inbox`;
      const tableRowsHtml = [
        ...(includeSeparateExplicitTxt
          ? [
              `<tr style="background:#eef2ff;">
                <td style="padding:10px 12px;font-weight:700;color:#4338ca;border-bottom:1px solid #e2e8f0;">TXT (Verify)</td>
                <td style="padding:10px 12px;font-family:monospace;border-bottom:1px solid #e2e8f0;">${escHtml(verificationHost)}</td>
                <td style="padding:10px 12px;font-family:monospace;font-weight:700;word-break:break-all;border-bottom:1px solid #e2e8f0;">${escHtml(explicitTxt)}</td>
                <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #e2e8f0;">-</td>
                <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #e2e8f0;">3600</td>
              </tr>`
            ]
          : []),
        ...emailRows.map(
          (rec) => `<tr>
            <td style="padding:10px 12px;font-weight:700;border-bottom:1px solid #e2e8f0;">${escHtml(rec.type)}</td>
            <td style="padding:10px 12px;font-family:monospace;border-bottom:1px solid #e2e8f0;">${escHtml(rec.name)}</td>
            <td style="padding:10px 12px;font-family:monospace;word-break:break-all;border-bottom:1px solid #e2e8f0;">${escHtml(rec.value)}</td>
            <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #e2e8f0;">${rec.priority !== null && rec.priority !== undefined ? rec.priority : '-'}</td>
            <td style="padding:10px 12px;text-align:center;border-bottom:1px solid #e2e8f0;">${rec.ttl || 3600}</td>
          </tr>`
        )
      ].join('');

      const plainLines = [
        `DNS Setup Instructions for ${cleanDomain}`,
        ``,
        params.adminNote ? `Note from Admin: ${params.adminNote}\n` : null,
        includeSeparateExplicitTxt
          ? `Verification TXT Record:\n   Type: TXT | Name/Host: ${verificationHost} | Value: ${explicitTxt} | TTL: 3600\n`
          : null,
        `DNS Records to Add:`,
        ...emailRows.map(
          (r, idx) =>
            `${idx + 1}. Type: ${r.type} | Host: ${r.name} | Value: ${r.value}${r.priority !== null && r.priority !== undefined ? ` | Priority: ${r.priority}` : ''} | TTL: ${r.ttl || 3600}`
        ),
        ``,
        `How to add: Open your domain provider (GoDaddy, Namecheap, Cloudflare, etc.) -> DNS Management -> Add these records -> Wait 5-15 minutes -> Click "Check Status" on your dashboard: ${clientDashboardUrl}`
      ]
        .filter((l) => l !== null)
        .join('\n');

      const emailRes = await this.sendEmailAlert({
        overrideRecipient: recipient,
        subject: `[DNS Setup Required] Add these DNS records for ${cleanDomain}`,
        text: plainLines,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 660px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
            <div style="background: linear-gradient(135deg, #4f46e5, #7c3aed); padding: 22px 24px; color: #ffffff;">
              <p style="margin: 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.85;">Unified Mail DNS Setup</p>
              <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 700;">DNS Records for ${escHtml(cleanDomain)}</h2>
            </div>
            <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
              <p style="margin-top: 0;">Your domain <strong>${escHtml(cleanDomain)}</strong> has been configured on our mail server. Please add the DNS records below in your domain provider&apos;s DNS manager (GoDaddy, Namecheap, Cloudflare, etc.) so your email starts working.</p>
              ${
                params.adminNote
                  ? `<div style="margin: 14px 0; padding: 12px 14px; background: #f8fafc; border-left: 4px solid #4f46e5; border-radius: 6px; font-size: 13px;"><strong>Admin Note:</strong> ${escHtml(params.adminNote)}</div>`
                  : ''
              }
              <div style="overflow-x: auto; margin: 18px 0; border: 1px solid #e2e8f0; border-radius: 12px;">
                <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: left;">
                  <thead>
                    <tr style="background: #f1f5f9; color: #475569;">
                      <th style="padding: 10px 12px;">Type</th>
                      <th style="padding: 10px 12px;">Host / Name</th>
                      <th style="padding: 10px 12px;">Value / Points To</th>
                      <th style="padding: 10px 12px; text-align: center;">Priority</th>
                      <th style="padding: 10px 12px; text-align: center;">TTL</th>
                    </tr>
                  </thead>
                  <tbody>${tableRowsHtml}</tbody>
                </table>
              </div>
              <p style="font-size: 13px; color: #475569;">After saving these records, allow <strong>5&ndash;15 minutes</strong> for DNS propagation, then open your dashboard and click <strong>DNS Records &rarr; Check Status</strong>.</p>
              <a href="${escHtml(clientDashboardUrl)}" style="display: inline-block; margin-top: 8px; padding: 12px 20px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 10px; font-size: 13px;">Open Dashboard &rarr;</a>
            </div>
          </div>
        `
      });

      emailSent = emailRes.sent;
      emailError = emailRes.error;
    }

    const totalRecordCount = emailRows.length + (includeSeparateExplicitTxt ? 1 : 0);
    const stored: AdminProvidedDomainDns = {
      domain: cleanDomain,
      verificationTxt,
      verificationHost,
      records: cleanRecords,
      adminNote: params.adminNote?.trim() || null,
      sentByAdminId: params.adminId,
      sentToEmail: recipient,
      emailSent,
      emailError,
      updatedAt: new Date().toISOString()
    };

    await prisma.systemSetting.upsert({
      where: { key: `${DOMAIN_DNS_PREFIX}${cleanDomain}` },
      create: { key: `${DOMAIN_DNS_PREFIX}${cleanDomain}`, value: stored as any, updatedByUserId: params.adminId },
      update: { value: stored as any, updatedByUserId: params.adminId }
    });

    // Push in-app website notification to the client(s) so they see it immediately in their dashboard bell & banner
    const notePreview = params.adminNote?.trim() ? ` Note: "${params.adminNote.trim()}"` : '';
    for (const uid of targetUserIds) {
      await UserNotificationService.pushForUser(uid, {
        type: 'DNS_RECORDS_SENT',
        title: `DNS Records Ready for ${cleanDomain}`,
        message: `Admin sent ${totalRecordCount} DNS record${totalRecordCount === 1 ? '' : 's'} for ${cleanDomain}.${notePreview} Click "View DNS Records" to add them in your domain registrar.`,
        domain: cleanDomain,
        recordCount: totalRecordCount,
        emailSent
      }).catch((err: any) => console.warn('[UserNotification] Push warning:', err?.message));
    }

    if (params.requestId) {
      await prisma.domainRequest
        .update({
          where: { id: params.requestId },
          data: {
            adminNote:
              params.adminNote?.trim() ||
              `DNS records ${verificationTxt ? '(including hPanel verification TXT) ' : ''}sent to client on ${new Date().toLocaleDateString()}.`
          }
        })
        .catch(() => {});
    }

    await AuditService.log({
      actorId: params.adminId,
      action: 'ADMIN_DNS_SENT_TO_CLIENT',
      targetUserId: params.clientUserId || undefined,
      targetType: 'DOMAIN_DNS',
      targetId: cleanDomain,
      metadata: {
        domain: cleanDomain,
        hasVerificationTxt: Boolean(verificationTxt),
        recordCount: cleanRecords.length,
        recipient,
        emailSent
      }
    });

    return stored;
  }
}
