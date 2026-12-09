import { prisma, type EmailAccount } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { env } from '../../config/env';
import { AuditService } from '../audit/audit.service';
import { ConnectionTester } from '../accounts/connection-tester';
import { HostingerService } from './hostinger.service';
import {
  HostingerApiError,
  validateMailboxPassword,
  type AutoreplyInput,
  type HostingerMailClient
} from './hostinger-mail.client';

interface ResolvedMailbox {
  account: EmailAccount;
  client: HostingerMailClient;
  orderId: string;
  mailboxId: string;
}

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Manages real Hostinger mailboxes (password, aliases, forwarders, autoreplies, deletion)
 * for EmailAccount rows owned by the requesting user.
 */
export class HostingerMailboxService {
  /**
   * Loads the account (enforcing ownership) and resolves its Hostinger order + mailbox IDs.
   * IDs are cached in EmailAccount.serverConfig after the first lookup.
   */
  public static async resolve(userId: string, accountId: string): Promise<ResolvedMailbox> {
    const account = await prisma.emailAccount.findFirst({ where: { id: accountId, userId } });
    if (!account) throw httpError('Email account not found', 404);

    const cfg = (account.serverConfig as Record<string, any> | null) || {};
    const isHostingerManaged =
      cfg.provider === 'HOSTINGER' && Boolean(cfg.isLiveHostinger || cfg.hostingerMailboxId || cfg.hostingerOrderId || cfg.orderId);
    if (!isHostingerManaged) {
      throw httpError('This mailbox is not managed as a cloud business mailbox, so these settings are not available for it.', 400);
    }

    const client = await HostingerService.getMailClient();
    if (!client) throw httpError('Mail provisioning service is not configured. Ask the administrator to enable it.', 503);

    const domain = account.email.split('@')[1]?.toLowerCase() || '';
    let orderId: string | undefined = cfg.hostingerOrderId || cfg.orderId;
    let mailboxId: string | undefined = cfg.hostingerMailboxId;

    if (!orderId) {
      const order = await client.findOrderForDomain(domain);
      if (!order) throw httpError(`${domain} has no active email plan yet.`, 404);
      orderId = order.id;
    }

    if (!mailboxId) {
      const mailbox = await client.findMailboxByAddress(orderId, account.email);
      if (!mailbox) throw httpError(`Mailbox ${account.email} was not found on the mail server.`, 404);
      mailboxId = mailbox.id;
    }

    if (cfg.hostingerOrderId !== orderId || cfg.hostingerMailboxId !== mailboxId) {
      await prisma.emailAccount.update({
        where: { id: account.id },
        data: { serverConfig: { ...cfg, hostingerOrderId: orderId, hostingerMailboxId: mailboxId } }
      });
    }

    return { account, client, orderId, mailboxId };
  }

  /** Full mailbox details + aliases/forwarders/autoreplies attached to it. */
  public static async getOverview(userId: string, accountId: string) {
    const { account, client, orderId, mailboxId } = await this.resolve(userId, accountId);

    const [mailbox, plan, aliases, forwarders, autoreplies] = await Promise.all([
      client.findMailboxByAddress(orderId, account.email),
      client.getOrderPlan(orderId).catch(() => null),
      client.listAliases(orderId),
      client.listForwarders(orderId),
      client.listAutoreplies(orderId)
    ]);

    return {
      accountId: account.id,
      email: account.email,
      mailbox,
      limits: plan
        ? {
            planName: plan.title || plan.name,
            aliasQuota: plan.mailbox?.alias_quota ?? null,
            forwarderQuota: plan.mailbox?.forwarder_quota ?? null,
            storageQuotaKb: plan.mailbox?.storage_quota ?? null
          }
        : null,
      aliases: aliases.filter((a) => a.mailbox?.id === mailboxId),
      forwarders: forwarders.filter((f) => f.mailbox?.id === mailboxId),
      autoreplies: autoreplies.filter((r) => r.mailbox?.id === mailboxId)
    };
  }

  /**
   * Returns live IMAP / POP3 / SMTP connection details + live Hostinger protocol status
   * for connecting mobile apps (Gmail, Apple Mail, Outlook, etc.) and desktop clients.
   */
  public static async getConnectionInfo(userId: string, accountId: string) {
    const account = await prisma.emailAccount.findFirst({ where: { id: accountId, userId } });
    if (!account) throw httpError('Email account not found', 404);

    const cfg = (account.serverConfig as Record<string, any> | null) || {};
    const hostingerCfg = await HostingerService.getConfig();
    const isHostingerManaged =
      cfg.provider === 'HOSTINGER' ||
      Boolean(cfg.isLiveHostinger || cfg.hostingerMailboxId || cfg.hostingerOrderId || cfg.orderId);

    const imapHost = String(cfg.imapHost || hostingerCfg.imapHost || 'imap.hostinger.com');
    const imapPort = Number(cfg.imapPort || hostingerCfg.imapPort || 993);
    const imapSecure = cfg.imapSecure !== undefined ? Boolean(cfg.imapSecure) : Boolean(hostingerCfg.imapSecure ?? true);

    const pop3Host = isHostingerManaged
      ? imapHost.replace(/^imap\./i, 'pop.')
      : imapHost.replace(/^imap\./i, 'pop.');
    const pop3Port = 995;

    const smtpHost = String(cfg.smtpHost || hostingerCfg.smtpHost || 'smtp.hostinger.com');
    const smtpPort = Number(cfg.smtpPort || hostingerCfg.smtpPort || 465);
    const smtpSecure = cfg.smtpSecure !== undefined ? Boolean(cfg.smtpSecure) : Boolean(hostingerCfg.smtpSecure ?? true);

    let protocols = {
      imap: true,
      pop3: true,
      smtpIn: true,
      smtpOut: true
    };
    let liveFetched = false;
    let planName: string | null = null;
    let mailboxStatus: string = account.status;
    let usage: { storageUsedKb: number; storageQuotaKb: number; messagesUsed: number; messagesQuota: number } | null = null;
    let liveError: string | null = null;

    if (isHostingerManaged && env.NODE_ENV !== 'test') {
      const client = await HostingerService.getMailClient();
      if (client) {
        try {
          const domain = account.email.split('@')[1]?.toLowerCase() || '';
          let orderId: string | undefined = cfg.hostingerOrderId || cfg.orderId;
          if (!orderId && domain) {
            const order = await client.findOrderForDomain(domain);
            orderId = order?.id;
          }
          if (orderId) {
            const [mailbox, plan] = await Promise.all([
              client.findMailboxByAddress(orderId, account.email),
              client.getOrderPlan(orderId).catch(() => null)
            ]);
            if (plan) {
              planName = plan.title || plan.name || null;
              protocols = {
                ...protocols,
                imap: plan.domain?.is_imap_enabled ?? true,
                pop3: plan.domain?.is_pop3_enabled ?? true
              };
            }
            if (mailbox) {
              liveFetched = true;
              mailboxStatus = mailbox.status;
              if (mailbox.protocols) {
                protocols = {
                  imap: Boolean(mailbox.protocols.is_imap_enabled),
                  pop3: Boolean(mailbox.protocols.is_pop3_enabled),
                  smtpIn: Boolean(mailbox.protocols.is_smtp_in_enabled),
                  smtpOut: Boolean(mailbox.protocols.is_smtp_out_enabled)
                };
              }
              if (mailbox.usage) {
                usage = {
                  storageUsedKb: mailbox.usage.storage_used,
                  storageQuotaKb: mailbox.usage.storage_quota,
                  messagesUsed: mailbox.usage.messages_used,
                  messagesQuota: mailbox.usage.messages_quota
                };
              }
            }
          }
        } catch (err: any) {
          liveError = err.message;
        }
      }
    }

    return {
      accountId: account.id,
      email: account.email,
      username: account.email,
      provider: isHostingerManaged ? 'HOSTINGER' : account.provider,
      isHostingerManaged,
      liveFetched,
      liveError,
      planName,
      mailboxStatus,
      protocols,
      usage,
      imap: {
        host: imapHost,
        port: imapPort,
        encryption: imapSecure ? 'SSL/TLS' : 'STARTTLS',
        enabled: protocols.imap
      },
      pop3: {
        host: pop3Host,
        port: pop3Port,
        encryption: 'SSL/TLS',
        enabled: protocols.pop3
      },
      smtp: {
        host: smtpHost,
        port: smtpPort,
        altPort: 587,
        encryption: smtpSecure ? 'SSL/TLS' : 'STARTTLS',
        altEncryption: 'STARTTLS',
        enabled: protocols.smtpOut
      },
      webmailUrl: 'https://mail.hostinger.com'
    };
  }

  /** Changes the password on Hostinger and keeps our stored IMAP/SMTP credentials in sync. */
  public static async changePassword(userId: string, accountId: string, password: string) {
    validateMailboxPassword(password);
    const { account, client, mailboxId } = await this.resolve(userId, accountId);

    await client.changeMailboxPassword(mailboxId, password);

    const config = await HostingerService.getConfig();
    let creds: Record<string, any> = {};
    if (account.encryptedCredentials) {
      try {
        creds = defaultVault.decrypt<Record<string, any>>(account.encryptedCredentials) || {};
      } catch {
        creds = {};
      }
    }

    const updatedCreds = {
      imapHost: creds.imapHost || config.imapHost,
      imapPort: creds.imapPort || config.imapPort,
      imapSecure: creds.imapSecure ?? config.imapSecure,
      imapUser: creds.imapUser || account.email,
      smtpHost: creds.smtpHost || config.smtpHost,
      smtpPort: creds.smtpPort || config.smtpPort,
      smtpSecure: creds.smtpSecure ?? config.smtpSecure,
      smtpUser: creds.smtpUser || account.email,
      imapPassword: password,
      smtpPassword: password
    };

    await prisma.emailAccount.update({
      where: { id: account.id },
      data: {
        encryptedCredentials: defaultVault.encrypt(updatedCreds),
        initialPassword: defaultVault.encrypt(password),
        errorMessage: null
      }
    });

    await this.audit(userId, account, 'HOSTINGER_MAILBOX_PASSWORD_CHANGED');
    return { success: true, message: `Password updated for ${account.email}.` };
  }

  /**
   * Saves the mailbox's CURRENT password so its mail can sync — verifies it
   * against IMAP first and stores the encrypted credentials. Unlike
   * changePassword, this does NOT change anything on Hostinger. It is the
   * missing step for mailboxes the admin linked via domain assignment: the
   * app links the mailbox but never knew its password, so sync cannot run
   * until the user enters it once here (or logs into webmail with it).
   */
  public static async savePassword(userId: string, accountId: string, password: string) {
    const clean = String(password || '').trim();
    if (!clean) throw httpError('Mailbox password is required.', 400);
    const account = await prisma.emailAccount.findFirst({ where: { id: accountId, userId } });
    if (!account) throw httpError('Email account not found', 404);

    const sc = (account.serverConfig as Record<string, any> | null) || {};
    const probe = await ConnectionTester.testImap({
      host: String(sc.imapHost || 'imap.hostinger.com'),
      port: Number(sc.imapPort || 993),
      secure: sc.imapSecure !== undefined ? Boolean(sc.imapSecure) : true,
      user: account.email,
      pass: clean
    });
    if (!probe.success) {
      throw httpError(
        'Could not sign in to this mailbox with that password. Check the password, or ask the admin to set a new one from Manage → Password.',
        401
      );
    }

    const creds = {
      imapHost: String(sc.imapHost || 'imap.hostinger.com'),
      imapPort: Number(sc.imapPort || 993),
      imapSecure: sc.imapSecure !== undefined ? Boolean(sc.imapSecure) : true,
      imapUser: account.email,
      imapPassword: clean,
      smtpHost: String(sc.smtpHost || 'smtp.hostinger.com'),
      smtpPort: Number(sc.smtpPort || 465),
      smtpSecure: sc.smtpSecure !== undefined ? Boolean(sc.smtpSecure) : true,
      smtpUser: account.email,
      smtpPassword: clean
    };
    await prisma.emailAccount.update({
      where: { id: account.id },
      data: { encryptedCredentials: defaultVault.encrypt(creds), errorMessage: null }
    });

    await this.audit(userId, account, 'HOSTINGER_MAILBOX_PASSWORD_SAVED');
    return { success: true, message: `Password saved for ${account.email}. Mail will now sync.` };
  }

  /** Permanently deletes the mailbox (and all its mail) from Hostinger. */
  public static async deleteFromHostinger(userId: string, accountId: string) {
    const { account, client, mailboxId } = await this.resolve(userId, accountId);
    try {
      await client.deleteMailbox(mailboxId);
    } catch (err) {
      // Already gone on Hostinger — treat as deleted.
      if (!(err instanceof HostingerApiError && err.hostingerStatus === 404)) throw err;
    }
    await this.audit(userId, account, 'HOSTINGER_MAILBOX_DELETED', { mailboxId });
  }

  // ---------- Aliases ----------

  public static async createAlias(userId: string, accountId: string, localPart: string) {
    const { account, client, mailboxId } = await this.resolve(userId, accountId);
    const alias = await client.createAlias(mailboxId, localPart || '');
    await this.audit(userId, account, 'HOSTINGER_ALIAS_CREATED', { alias: alias.address });
    return alias;
  }

  public static async deleteAlias(userId: string, accountId: string, aliasId: string) {
    const { account, client, orderId, mailboxId } = await this.resolve(userId, accountId);
    const aliases = await client.listAliases(orderId);
    const alias = aliases.find((a) => a.id === aliasId && a.mailbox?.id === mailboxId);
    if (!alias) throw httpError('Alias not found for this mailbox', 404);
    await client.deleteAlias(aliasId);
    await this.audit(userId, account, 'HOSTINGER_ALIAS_DELETED', { alias: alias.address });
  }

  // ---------- Forwarders ----------

  public static async createForwarder(userId: string, accountId: string, destination: string, keepCopy: boolean) {
    const dest = (destination || '').trim().toLowerCase();
    if (!EMAIL_PATTERN.test(dest)) throw httpError('Please enter a valid destination email address.', 400);

    const { account, client, mailboxId } = await this.resolve(userId, accountId);
    if (dest === account.email.toLowerCase()) throw httpError('A mailbox cannot forward to itself.', 400);

    const forwarder = await client.createForwarder(mailboxId, dest, keepCopy);
    await this.audit(userId, account, 'HOSTINGER_FORWARDER_CREATED', { destination: dest, keepCopy });
    return forwarder;
  }

  public static async deleteForwarder(userId: string, accountId: string, forwarderId: string) {
    const { account, client, forwarder } = await this.findOwnedForwarder(userId, accountId, forwarderId);
    await client.deleteForwarder(forwarderId);
    await this.audit(userId, account, 'HOSTINGER_FORWARDER_DELETED', { destination: forwarder.destination });
  }

  public static async setForwarderKeepCopy(userId: string, accountId: string, forwarderId: string, enabled: boolean) {
    const { account, client } = await this.findOwnedForwarder(userId, accountId, forwarderId);
    await client.setForwarderKeepCopy(forwarderId, enabled);
    await this.audit(userId, account, 'HOSTINGER_FORWARDER_UPDATED', { forwarderId, keepCopy: enabled });
  }

  public static async resendForwarderConfirmation(userId: string, accountId: string, forwarderId: string) {
    const { client, forwarder } = await this.findOwnedForwarder(userId, accountId, forwarderId);
    await client.resendForwarderConfirmation(forwarderId);
    return { message: `Confirmation email re-sent to ${forwarder.destination}.` };
  }

  // ---------- Autoreplies ----------

  public static async createAutoreply(userId: string, accountId: string, input: AutoreplyInput) {
    const payload = this.validateAutoreply(input);
    const { account, client, mailboxId } = await this.resolve(userId, accountId);
    const reply = await client.createAutoreply(mailboxId, payload);
    await this.audit(userId, account, 'HOSTINGER_AUTOREPLY_CREATED', { autoreplyId: reply.id });
    return reply;
  }

  public static async updateAutoreply(userId: string, accountId: string, autoreplyId: string, input: AutoreplyInput) {
    const payload = this.validateAutoreply(input);
    const { account, client } = await this.findOwnedAutoreply(userId, accountId, autoreplyId);
    const reply = await client.updateAutoreply(autoreplyId, payload);
    await this.audit(userId, account, 'HOSTINGER_AUTOREPLY_UPDATED', { autoreplyId });
    return reply;
  }

  public static async deleteAutoreply(userId: string, accountId: string, autoreplyId: string) {
    const { account, client } = await this.findOwnedAutoreply(userId, accountId, autoreplyId);
    await client.deleteAutoreply(autoreplyId);
    await this.audit(userId, account, 'HOSTINGER_AUTOREPLY_DELETED', { autoreplyId });
  }

  // ---------- Helpers ----------

  private static async findOwnedForwarder(userId: string, accountId: string, forwarderId: string) {
    const resolved = await this.resolve(userId, accountId);
    const all = await resolved.client.listForwarders(resolved.orderId);
    const forwarder = all.find((f) => f.id === forwarderId && f.mailbox?.id === resolved.mailboxId);
    if (!forwarder) throw httpError('Forwarder not found for this mailbox', 404);
    return { ...resolved, forwarder };
  }

  private static async findOwnedAutoreply(userId: string, accountId: string, autoreplyId: string) {
    const resolved = await this.resolve(userId, accountId);
    const all = await resolved.client.listAutoreplies(resolved.orderId);
    const reply = all.find((r) => r.id === autoreplyId && r.mailbox?.id === resolved.mailboxId);
    if (!reply) throw httpError('Auto-reply not found for this mailbox', 404);
    return { ...resolved, reply };
  }

  private static validateAutoreply(input: AutoreplyInput): AutoreplyInput {
    const subject = (input?.subject || '').trim();
    const body = (input?.body || '').trim();
    if (!subject) throw httpError('Auto-reply subject is required.', 400);
    if (!body) throw httpError('Auto-reply message is required.', 400);

    const toIso = (v?: string | null) => {
      if (!v) return null;
      const d = new Date(v);
      if (isNaN(d.getTime())) throw httpError('Invalid auto-reply date.', 400);
      return d.toISOString();
    };
    const starts_at = toIso(input.starts_at);
    const ends_at = toIso(input.ends_at);
    if (starts_at && ends_at && new Date(ends_at) <= new Date(starts_at)) {
      throw httpError('Auto-reply end date must be after the start date.', 400);
    }

    const display_name = input.display_name ? String(input.display_name).trim().slice(0, 255) : null;
    return { subject, body, display_name, starts_at, ends_at };
  }

  private static audit(userId: string, account: EmailAccount, action: string, metadata: Record<string, unknown> = {}) {
    return AuditService.log({
      actorId: userId,
      action,
      targetUserId: account.userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email: account.email, ...metadata }
    });
  }
}
