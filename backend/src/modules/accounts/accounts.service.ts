import { prisma, AccountProvider, AccountStatus, FolderType } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { ConnectionTester } from './connection-tester';
import { ProviderDetector } from './provider-detector';
import { AuditService } from '../audit/audit.service';
import { HostingerService, type TransferContactDetails } from '../hostinger/hostinger.service';
import { HostingerMailboxService } from '../hostinger/hostinger-mailbox.service';
import { HostingerApiError } from '../hostinger/hostinger-mail.client';
import { DomainAssignmentService, normalizeDomain } from '../admin/domain-assignment.service';
import { DomainRequestService } from '../admin/domain-request.service';
import { getCurrentPackage, moduleEnabled } from '../admin/package-limits';

const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com'
]);
import type { ConnectImapSmtpInput } from '../../types';

export class AccountsService {
  private static async assertDomainMailboxLimit(email: string): Promise<void> {
    const domain = email.toLowerCase().split('@')[1] || '';
    if (!domain) return;
    // Limit comes only from the domain owner's current package
    // (0 = infinite). There is no platform default limit: an owner
    // with no active package cannot create mailboxes at all.
    let limit: number | null = null;
    const assignment = await prisma.domainAssignment.findFirst({
      where: { domain },
      select: { userId: true },
      orderBy: { createdAt: 'asc' }
    });
    let ownerId = assignment?.userId || null;
    if (!ownerId) {
      const mailbox = await prisma.emailAccount.findFirst({
        where: { email: { endsWith: `@${domain}` } },
        select: { user: { select: { id: true, parentId: true } } }
      });
      ownerId = mailbox ? mailbox.user.parentId || mailbox.user.id : null;
    }
    if (ownerId) {
      const pkg = await getCurrentPackage(ownerId);
      if (!pkg) {
        const error: any = new Error('Your package has expired. Please contact your administrator to renew.');
        error.statusCode = 403;
        throw error;
      }
      if (pkg.mailboxesPerDomain === 0) return; // infinite on this package
      limit = pkg.mailboxesPerDomain;
    }
    if (limit === null) return; // owner unknown — portal guard already gates the caller
    const rows = await prisma.emailAccount.findMany({
      where: { email: { endsWith: `@${domain}` } },
      select: { email: true },
      distinct: ['email']
    });
    if (rows.length >= limit) {
      const error = new Error(
        `Mailbox limit reached for ${domain}. Maximum ${limit} mailboxes per domain on the current package.`
      );
      (error as any).statusCode = 403;
      throw error;
    }
  }

  /** DNS Manager module gate: owner's package can switch it off. */
  private static async assertDnsModule(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { parentId: true, role: true } });
    if (!user || user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return;
    const pkg = await getCurrentPackage(user.parentId || userId);
    if (!moduleEnabled(pkg, 'dnsManager')) {
      const error: any = new Error('DNS Manager is not included in your current package. Please contact your administrator to upgrade.');
      error.statusCode = 403;
      throw error;
    }
  }

  /**
   * Auto-detect provider settings based on email domain and DNS MX inspection.
   */
  public static async detectProvider(email: string) {
    return ProviderDetector.detectWithMx(email);
  }

  /**
   * Automatically populates missing server host, port, security and username fields
   * so users only have to provide email and password!
   */
  public static async populateMissingServerSettings(input: ConnectImapSmtpInput): Promise<any> {
    let imapHost = input.imapHost;
    let imapPort = input.imapPort || 993;
    let imapSecure = input.imapSecure !== undefined ? input.imapSecure : true;
    let smtpHost = input.smtpHost;
    let smtpPort = input.smtpPort || 465;
    let smtpSecure = input.smtpSecure !== undefined ? input.smtpSecure : true;

    if (!imapHost || !smtpHost) {
      const detected = await ProviderDetector.detectWithMx(input.email);
      const settings = (detected.preset || detected.fallbackSettings) as any;
      if (!imapHost) {
        imapHost = settings.imap.host;
        imapPort = settings.imap.port;
        imapSecure = settings.imap.secure;
      }
      if (!smtpHost) {
        smtpHost = settings.smtp.host;
        smtpPort = settings.smtp.port;
        smtpSecure = settings.smtp.secure;
      }
    }

    const imapUser = input.imapUser || input.email;
    const smtpUser = input.smtpUser || imapUser;
    const smtpPassword = input.smtpPassword || input.imapPassword;

    return {
      ...input,
      imapHost: (imapHost || '').trim(),
      imapPort,
      imapSecure,
      imapUser: imapUser.trim(),
      imapPassword: input.imapPassword,
      smtpHost: (smtpHost || '').trim(),
      smtpPort,
      smtpSecure,
      smtpUser: smtpUser.trim(),
      smtpPassword: smtpPassword.trim()
    };
  }

  /**
   * Test IMAP and SMTP connections without saving.
   */
  public static async testConnection(input: ConnectImapSmtpInput) {
    const config = await this.populateMissingServerSettings(input);
    return ConnectionTester.testFullConnection(config);
  }

  /**
   * Connect and securely save an IMAP/SMTP account.
   */
  public static async connectImap(userId: string, input: ConnectImapSmtpInput) {
    const populated = await this.populateMissingServerSettings(input);

    // 1. Verify user quotas
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { emailAccounts: true } } }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    await this.assertDomainMailboxLimit(populated.email);

    // 2. Check for duplicate account
    const existing = await prisma.emailAccount.findUnique({
      where: {
        userId_email: {
          userId,
          email: populated.email.toLowerCase()
        }
      }
    });

    if (existing) {
      const error = new Error('This email account is already connected to your profile');
      (error as any).statusCode = 409;
      throw error;
    }

    // 3. Test IMAP & SMTP connections before saving
    const testResult = await ConnectionTester.testFullConnection(populated);
    if (!testResult.success) {
      const error = new Error(testResult.message);
      (error as any).statusCode = 400;
      throw error;
    }

    // 4. Encrypt credentials with AES-256-GCM
    const imapAuth = ConnectionTester.normalizeAuth(populated.imapHost, populated.imapUser, populated.imapPassword);
    const smtpAuth = ConnectionTester.normalizeAuth(populated.smtpHost, populated.smtpUser, populated.smtpPassword);

    const credentialsPayload = {
      imapHost: populated.imapHost.trim(),
      imapPort: populated.imapPort,
      imapSecure: populated.imapSecure,
      imapUser: imapAuth.user,
      imapPassword: imapAuth.pass,
      smtpHost: populated.smtpHost.trim(),
      smtpPort: populated.smtpPort,
      smtpSecure: populated.smtpSecure,
      smtpUser: smtpAuth.user,
      smtpPassword: smtpAuth.pass
    };

    const encryptedCredentials = defaultVault.encrypt(credentialsPayload);

    // 5. Persist EmailAccount in database
    const account = await prisma.emailAccount.create({
      data: {
        userId,
        email: input.email.toLowerCase(),
        displayName: input.displayName || input.email,
        provider: AccountProvider.IMAP_SMTP,
        encryptedCredentials,
        status: AccountStatus.ACTIVE
      }
    });

    // 6. Initialize default system folders
    const defaultFolders = [
      { name: 'INBOX', type: FolderType.INBOX },
      { name: 'Sent', type: FolderType.SENT },
      { name: 'Drafts', type: FolderType.DRAFTS },
      { name: 'Trash', type: FolderType.TRASH }
    ];

    for (const f of defaultFolders) {
      await prisma.folder.create({
        data: {
          accountId: account.id,
          name: f.name,
          type: f.type
        }
      });
    }

    // 7. Audit Log
    await AuditService.log({
      actorId: userId,
      action: 'EMAIL_ACCOUNT_CONNECTED',
      targetUserId: userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: {
        email: account.email,
        provider: account.provider,
        imapHost: input.imapHost,
        smtpHost: input.smtpHost
      }
    });

    return this.sanitizeAccount(account);
  }

  /**
   * Connect or update OAuth-based email account (Gmail / Outlook).
   */
  public static async connectOAuth(
    userId: string,
    provider: AccountProvider,
    data: {
      email: string;
      displayName?: string;
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
    }
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { emailAccounts: true } } }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const existing = await prisma.emailAccount.findUnique({
      where: {
        userId_email: {
          userId,
          email: data.email.toLowerCase()
        }
      }
    });

    if (!existing) {
      await this.assertDomainMailboxLimit(data.email);
    }

    const credentialsPayload = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      tokenExpiresAt: Date.now() + data.expiresIn * 1000
    };

    const encryptedCredentials = defaultVault.encrypt(credentialsPayload);

    let account;
    if (existing) {
      account = await prisma.emailAccount.update({
        where: { id: existing.id },
        data: {
          encryptedCredentials,
          status: AccountStatus.ACTIVE,
          errorMessage: null
        }
      });
    } else {
      account = await prisma.emailAccount.create({
        data: {
          userId,
          email: data.email.toLowerCase(),
          displayName: data.displayName || data.email,
          provider,
          encryptedCredentials,
          status: AccountStatus.ACTIVE
        }
      });

      const defaultFolders = [
        { name: 'INBOX', type: FolderType.INBOX },
        { name: 'Sent', type: FolderType.SENT },
        { name: 'Drafts', type: FolderType.DRAFTS },
        { name: 'Trash', type: FolderType.TRASH }
      ];

      for (const f of defaultFolders) {
        await prisma.folder.create({
          data: {
            accountId: account.id,
            name: f.name,
            type: f.type
          }
        });
      }
    }

    await AuditService.log({
      actorId: userId,
      action: existing ? 'OAUTH_ACCOUNT_RECONNECTED' : 'OAUTH_ACCOUNT_CONNECTED',
      targetUserId: userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email: account.email, provider: account.provider }
    });

    return this.sanitizeAccount(account);
  }

  /**
   * Checks pending Hostinger email accounts and automatically activates & provisions
   * them on Hostinger mail server as soon as the domain is added to Hostinger hPanel!
   */
  public static async autoActivatePendingHostingerAccounts(userId: string): Promise<number> {
    let activated = 0;
    try {
      const pendingAccounts = await prisma.emailAccount.findMany({
        where: {
          userId,
          status: AccountStatus.PENDING_SETUP,
          initialPassword: { not: null }
        }
      });

      if (pendingAccounts.length === 0) return 0;

      const hostingerConfig = await HostingerService.getConfig();
      const client = await HostingerService.getMailClient();
      if (!client) return 0;

      const orders = await client.listOrders({ status: 'active' });
      const owner = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
      if (!owner) return 0;

      for (const acc of pendingAccounts) {
        const domain = acc.email.split('@')[1]?.toLowerCase() || '';
        const matchingOrder = orders.find((o) => o.domain?.name?.toLowerCase() === domain);

        if (matchingOrder && acc.initialPassword && !(await DomainAssignmentService.canUseDomain(userId, owner.role, domain))) {
          const waitingNote = `Waiting for the administrator to assign ${domain} to your account.`;
          if (acc.adminNotes !== waitingNote) {
            await prisma.emailAccount.update({ where: { id: acc.id }, data: { adminNotes: waitingNote } });
          }
          continue;
        }

        if (matchingOrder && acc.initialPassword) {
          const rawPassword = String(defaultVault.decrypt(acc.initialPassword));
          let provResult: Awaited<ReturnType<typeof HostingerService.provisionHostingerMailbox>>;
          try {
            provResult = await HostingerService.provisionHostingerMailbox(acc.email, rawPassword, acc.storageQuotaBytes);
          } catch (provErr: any) {
            // e.g. mailbox name/password rejected or mailbox already exists — show it on the account card
            await prisma.emailAccount.update({
              where: { id: acc.id },
              data: { adminNotes: `Hostinger could not create this mailbox: ${provErr.message}` }
            });
            continue;
          }

          if (provResult.isLiveApi) {
            const credentialsPayload = {
              imapHost: hostingerConfig.imapHost || 'imap.hostinger.com',
              imapPort: hostingerConfig.imapPort || 993,
              imapSecure: hostingerConfig.imapSecure !== undefined ? hostingerConfig.imapSecure : true,
              imapUser: acc.email,
              imapPassword: rawPassword,
              smtpHost: hostingerConfig.smtpHost || 'smtp.hostinger.com',
              smtpPort: hostingerConfig.smtpPort || 465,
              smtpSecure: hostingerConfig.smtpSecure !== undefined ? hostingerConfig.smtpSecure : true,
              smtpUser: acc.email,
              smtpPassword: rawPassword
            };

            await prisma.emailAccount.update({
              where: { id: acc.id },
              data: {
                status: AccountStatus.ACTIVE,
                encryptedCredentials: defaultVault.encrypt(credentialsPayload),
                adminNotes: `Live Hostinger Cloud Mailbox (Order: ${matchingOrder.id})`,
                serverConfig: {
                  provider: 'HOSTINGER',
                  autoProvisioned: true,
                  isLiveHostinger: true,
                  orderId: matchingOrder.id,
                  hostingerOrderId: matchingOrder.id,
                  hostingerMailboxId: provResult.mailboxId,
                  domain,
                  imapHost: hostingerConfig.imapHost || 'imap.hostinger.com',
                  imapPort: hostingerConfig.imapPort || 993,
                  smtpHost: hostingerConfig.smtpHost || 'smtp.hostinger.com',
                  smtpPort: hostingerConfig.smtpPort || 465,
                  syncedAt: new Date().toISOString()
                },
                errorMessage: null
              }
            });

            await prisma.folder.createMany({
              data: [
                { name: 'INBOX', type: FolderType.INBOX },
                { name: 'SENT', type: FolderType.SENT },
                { name: 'DRAFTS', type: FolderType.DRAFTS },
                { name: 'TRASH', type: FolderType.TRASH },
                { name: 'ARCHIVE', type: FolderType.ARCHIVE }
              ].map((f) => ({ accountId: acc.id, name: f.name, type: f.type })),
              skipDuplicates: true
            });
            activated++;
          }
        }
      }
    } catch (err: any) {
      console.warn('autoActivatePendingHostingerAccounts check warning:', err.message);
    }
    return activated;
  }

  /**
   * List all accounts for a specific user (stripped of secrets).
   */
  public static async listUserAccounts(userId: string, mailboxId?: string) {
    if (!mailboxId) await this.autoActivatePendingHostingerAccounts(userId);

    const accounts = await prisma.emailAccount.findMany({
      where: { userId, ...(mailboxId ? { id: mailboxId } : {}) },
      include: {
        _count: {
          select: { emails: true, folders: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return accounts.map((acc) => ({
      ...this.sanitizeAccount(acc),
      emailCount: acc._count.emails,
      folderCount: acc._count.folders
    }));
  }

  /**
   * Get single account details (stripped of secrets).
   */
  public static async getAccount(userId: string, accountId: string) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId },
      include: {
        folders: true,
        _count: {
          select: { emails: true }
        }
      }
    });

    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }

    return {
      ...this.sanitizeAccount(account),
      folders: account.folders,
      emailCount: account._count.emails
    };
  }

  /**
   * Pause account synchronization.
   */
  public static async pauseSync(userId: string, accountId: string) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId }
    });

    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: { status: AccountStatus.PAUSED }
    });

    return this.sanitizeAccount(updated);
  }

  /**
   * cPanel-style restrictions. Hostinger's API cannot suspend a mailbox,
   * so these are enforced by this platform: receiveSuspended stops new
   * mail syncing into the panel, sendRestriction blocks/holds outgoing
   * mail from webmail, loginSuspended blocks webmail login. Applied to
   * every row of the same mailbox (owner + sub-user linked rows).
   */
  public static async updateRestrictions(
    userId: string,
    accountId: string,
    input: { receive?: string; send?: string; login?: string }
  ) {
    const account = await prisma.emailAccount.findFirst({ where: { id: accountId, userId } });
    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }
    const data: Record<string, unknown> = {};
    if (input.receive !== undefined) data.receiveSuspended = input.receive === 'SUSPEND';
    if (input.login !== undefined) data.loginSuspended = input.login === 'SUSPEND';
    if (input.send !== undefined) {
      data.sendRestriction = ['ALLOW', 'SUSPEND', 'HOLD'].includes(input.send) ? input.send : 'ALLOW';
    }
    await prisma.emailAccount.updateMany({ where: { email: account.email }, data });
    const updated = await prisma.emailAccount.findUnique({ where: { id: accountId } });
    return this.sanitizeAccount(updated);
  }

  /**
   * Resume account synchronization.
   */
  public static async resumeSync(userId: string, accountId: string) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId }
    });

    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: { status: AccountStatus.ACTIVE, errorMessage: null }
    });

    return this.sanitizeAccount(updated);
  }

  /**
   * Permanently disconnect and delete account along with all its emails and attachments.
   */
  public static async disconnectAccount(userId: string, accountId: string, removeFromHostinger = false) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId }
    });

    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }

    // Delete the real mailbox on Hostinger first; if that fails, keep the local record.
    if (removeFromHostinger) {
      await HostingerMailboxService.deleteFromHostinger(userId, accountId);
    }

    await prisma.emailAccount.delete({
      where: { id: accountId }
    });

    await AuditService.log({
      actorId: userId,
      action: 'EMAIL_ACCOUNT_DISCONNECTED',
      targetUserId: userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: accountId,
      metadata: { email: account.email, provider: account.provider, removedFromHostinger: removeFromHostinger }
    });

    return {
      success: true,
      message: removeFromHostinger
        ? `${account.email} was deleted from Hostinger and removed from your dashboard`
        : 'Account and associated emails permanently deleted'
    };
  }

  /**
   * Internal helper: Decrypt credentials for background engine ONLY.
   */
  public static async getDecryptedCredentials<T = any>(accountId: string): Promise<T> {
    const account = await prisma.emailAccount.findUnique({
      where: { id: accountId }
    });

    if (!account) {
      throw new Error(`Account ${accountId} not found`);
    }

    if (!account.encryptedCredentials) {
      throw new Error(`Account ${accountId} has no credentials configured yet (status: ${account.status})`);
    }

    return defaultVault.decrypt<T>(account.encryptedCredentials);
  }

  /**
   * User requests connection of an email account (with initial password and optional quota).
   */
  public static async requestEmailAccount(
    userId: string,
    data: {
      email: string;
      password?: string;
      displayName?: string;
      storageQuotaBytes?: number | string;
      notes?: string;
    }
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { emailAccounts: true }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const email = data.email.toLowerCase().trim();
    const domain = email.split('@')[1] || '';
    const existing = await prisma.emailAccount.findUnique({
      where: {
        userId_email: {
          userId,
          email
        }
      }
    });

    if (existing) {
      if (existing.status === AccountStatus.PENDING_SETUP) {
        const error: any = new Error(`A setup request for ${email} is already pending. Please ensure ${domain} is added in your Hostinger hPanel.`);
        error.statusCode = 400;
        throw error;
      } else if (existing.status === AccountStatus.ACTIVE) {
        const error: any = new Error(`This email account (${email}) is already connected and active.`);
        error.statusCode = 400;
        throw error;
      }
    }

    if (!existing) {
      await this.assertDomainMailboxLimit(email);
    }

    // Default 1 GB per mail (display/reference only; assigned quota does NOT restrict total user storage)
    const requestedQuota = BigInt(data.storageQuotaBytes || 1073741824);

    if (PUBLIC_EMAIL_DOMAINS.has(domain)) {
      const error: any = new Error(`${domain} is a public email provider. Please use your own business domain.`);
      error.statusCode = 400;
      throw error;
    }
    normalizeDomain(domain); // validates the domain format (400 on invalid)

    // Users may only create mailboxes in domains the admin assigned to them.
    // For any other (new) domain we send a request to the admin instead of creating anything on Hostinger.
    const domainAllowed = await DomainAssignmentService.canUseDomain(userId, user.role, domain);

    const initialPasswordEncrypted = data.password ? defaultVault.encrypt(data.password) : null;

    // Check if Automated Hostinger Provisioning is enabled
    const hostingerConfig = await HostingerService.getConfig();
    const shouldAutoProvision = Boolean(hostingerConfig.autoProvision && data.password && domainAllowed);

    let initialStatus: AccountStatus = AccountStatus.PENDING_SETUP;
    let encryptedCredentials: string | null = null;
    let serverConfig: any = null;

    let isExternalDomain = false;
    let isLiveHostinger = false;
    let provisionMessage: string | null = null;

    if (shouldAutoProvision && domain) {
      // Problems the user can fix (invalid mailbox name, weak password, mailbox already exists)
      // are returned to the user instead of silently creating a PENDING record.
      let provResult: Awaited<ReturnType<typeof HostingerService.provisionHostingerMailbox>> | null = null;
      try {
        provResult = await HostingerService.provisionHostingerMailbox(email, data.password!, requestedQuota);
      } catch (err: any) {
        if (err instanceof HostingerApiError && err.statusCode < 500) throw err;
        console.warn(`Hostinger mailbox provisioning failed for ${email}: ${err.message}`);
        provisionMessage = `Hostinger could not be reached (${err.message}). The mailbox will be created automatically on the next status check.`;
      }

      try {
        // 1. Sync domain DNS on Hostinger (if the domain's DNS is managed there)
        const dnsResult = await HostingerService.syncDomainDns(domain);

        // 2. Result of mailbox creation on Hostinger mail server
        isExternalDomain = Boolean(provResult?.isExternalDomain);
        isLiveHostinger = Boolean(provResult?.isLiveApi);
        if (provResult && !provResult.isLiveApi) provisionMessage = provResult.message;

        // Prepare credentials
        const credentialsPayload = {
          imapHost: hostingerConfig.imapHost || 'imap.hostinger.com',
          imapPort: hostingerConfig.imapPort || 993,
          imapSecure: hostingerConfig.imapSecure !== undefined ? hostingerConfig.imapSecure : true,
          imapUser: email,
          imapPassword: data.password!,
          smtpHost: hostingerConfig.smtpHost || 'smtp.hostinger.com',
          smtpPort: hostingerConfig.smtpPort || 465,
          smtpSecure: hostingerConfig.smtpSecure !== undefined ? hostingerConfig.smtpSecure : true,
          smtpUser: email,
          smtpPassword: data.password!
        };

        encryptedCredentials = defaultVault.encrypt(credentialsPayload);
        initialStatus = isLiveHostinger ? AccountStatus.ACTIVE : AccountStatus.PENDING_SETUP;
        serverConfig = {
          provider: 'HOSTINGER',
          autoProvisioned: isLiveHostinger,
          isLiveHostinger,
          isExternalDomain,
          needsRegistrarDns: isExternalDomain,
          hostingerOrderId: provResult?.orderId,
          hostingerMailboxId: provResult?.mailboxId,
          domain,
          imapHost: hostingerConfig.imapHost || 'imap.hostinger.com',
          imapPort: hostingerConfig.imapPort || 993,
          smtpHost: hostingerConfig.smtpHost || 'smtp.hostinger.com',
          smtpPort: hostingerConfig.smtpPort || 465,
          dnsSynced: dnsResult.isLiveApi,
          nameservers: hostingerConfig.nameservers,
          syncedAt: new Date().toISOString()
        };
      } catch (err: any) {
        console.warn(`Hostinger automated provisioning encountered warning: ${err.message}`);
        initialStatus = AccountStatus.PENDING_SETUP;
      }
    }

    const noteText = isLiveHostinger
      ? 'Live Business Cloud Mailbox (Verified active on mail servers).'
      : !domainAllowed
      ? `Waiting for administrator approval of the domain ${domain}.`
      : provisionMessage ||
        `Domain Activation Required: Please complete domain setup for "${domain}" before activating mailboxes.`;

    let account;
    if (existing) {
      account = await prisma.emailAccount.update({
        where: { id: existing.id },
        data: {
          displayName: data.displayName || email,
          initialPassword: initialPasswordEncrypted,
          encryptedCredentials: encryptedCredentials || existing.encryptedCredentials,
          serverConfig: serverConfig || existing.serverConfig,
          status: initialStatus,
          storageQuotaBytes: requestedQuota,
          adminNotes: noteText,
          errorMessage: null
        }
      });
    } else {
      account = await prisma.emailAccount.create({
        data: {
          userId,
          email,
          displayName: data.displayName || email,
          provider: AccountProvider.IMAP_SMTP,
          initialPassword: initialPasswordEncrypted,
          encryptedCredentials,
          serverConfig,
          status: initialStatus,
          storageQuotaBytes: requestedQuota,
          adminNotes: noteText
        }
      });
    }

    // If auto-provisioned active, initialize default folders
    if (initialStatus === AccountStatus.ACTIVE) {
      const defaultFolders = [
        { name: 'INBOX', type: FolderType.INBOX },
        { name: 'SENT', type: FolderType.SENT },
        { name: 'DRAFTS', type: FolderType.DRAFTS },
        { name: 'TRASH', type: FolderType.TRASH },
        { name: 'ARCHIVE', type: FolderType.ARCHIVE }
      ];

      for (const f of defaultFolders) {
        await prisma.folder.upsert({
          where: {
            accountId_name: {
              accountId: account.id,
              name: f.name
            }
          },
          update: {},
          create: {
            accountId: account.id,
            name: f.name,
            type: f.type
          }
        });
      }
    }

    await AuditService.log({
      actorId: userId,
      action: 'EMAIL_CONNECTION_REQUESTED',
      targetUserId: userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email, requestedQuota: requestedQuota.toString(), notes: data.notes, domainRequested: !domainAllowed }
    });

    // New domain → the admin gets an in-app notification + email alert with the domain, user, and requested mailbox.
    // Assigned/allowed domain → if it was previously marked DELETED for this user, restore it to APPROVED so it shows again.
    let domainRequest = null;
    if (domainAllowed) {
      await prisma.domainRequest.updateMany({
        where: { userId, domain, status: 'DELETED' },
        data: { status: 'APPROVED', adminNote: 'Re-created by user', resolvedById: userId, resolvedAt: new Date() }
      });
    } else {
      domainRequest = await DomainRequestService.upsertPending(userId, domain, data.notes, email);
    }

    return {
      ...this.sanitizeAccount(account),
      domainRequest: domainRequest ? { id: domainRequest.id, status: domainRequest.status, domain } : null
    };
  }

  /**
   * DNS manager: the user may only manage DNS for a domain assigned to
   * them or one they have a mailbox on. Records live at Hostinger; if
   * the domain's DNS is managed elsewhere Hostinger's error is surfaced.
   */
  private static async assertOwnsDomain(userId: string, domainInput: string): Promise<string> {
    const domain = normalizeDomain(domainInput);
    if (await DomainAssignmentService.isAssigned(userId, domain)) return domain;
    const mailbox = await prisma.emailAccount.findFirst({
      where: { userId, email: { endsWith: `@${domain}` } },
      select: { id: true }
    });
    if (mailbox) return domain;
    const error: any = new Error('This domain is not assigned to your account.');
    error.statusCode = 403;
    throw error;
  }

  public static async getDnsRecords(userId: string, domainInput: string) {
    const domain = await this.assertOwnsDomain(userId, domainInput);
    await this.assertDnsModule(userId);
    return { domain, records: await HostingerService.getDnsRecords(domain) };
  }

  public static async addDnsRecord(userId: string, domainInput: string, input: { name?: string; type?: string; content?: string; ttl?: number }) {
    const domain = await this.assertOwnsDomain(userId, domainInput);
    await this.assertDnsModule(userId);
    if (!input.type || !input.content?.trim()) {
      const error: any = new Error('Record type and value are required.');
      error.statusCode = 400;
      throw error;
    }
    await HostingerService.createDnsRecord(domain, {
      name: (input.name || '@').trim() || '@',
      type: input.type,
      content: input.content.trim(),
      ttl: input.ttl ? Number(input.ttl) : undefined
    });
    return { domain, records: await HostingerService.getDnsRecords(domain) };
  }

  public static async updateDnsRecord(userId: string, domainInput: string, input: { name?: string; type?: string; content?: string; newContent?: string; ttl?: number }) {
    const domain = await this.assertOwnsDomain(userId, domainInput);
    await this.assertDnsModule(userId);
    if (!input.type || !input.content || !input.newContent?.trim()) {
      const error: any = new Error('Record type, current value and new value are required.');
      error.statusCode = 400;
      throw error;
    }
    await HostingerService.updateDnsRecord(domain, {
      name: (input.name || '@').trim() || '@',
      type: input.type,
      content: input.content,
      newContent: input.newContent.trim(),
      ttl: input.ttl ? Number(input.ttl) : undefined
    });
    return { domain, records: await HostingerService.getDnsRecords(domain) };
  }

  public static async deleteDnsRecord(userId: string, domainInput: string, input: { name?: string; type?: string; content?: string }) {
    const domain = await this.assertOwnsDomain(userId, domainInput);
    await this.assertDnsModule(userId);
    if (!input.type || !input.content) {
      const error: any = new Error('Record type and value are required.');
      error.statusCode = 400;
      throw error;
    }
    await HostingerService.deleteDnsRecord(domain, {
      name: (input.name || '@').trim() || '@',
      type: input.type,
      content: input.content
    });
    return { domain, records: await HostingerService.getDnsRecords(domain) };
  }

  /**
   * Registers/requests a new business domain for the user without creating any mailbox yet.
   * requestType 'TRANSFER' = move the domain's registration to our Hostinger account;
   * the EPP/authorization code and the WHOIS contact details from the popup are stored
   * encrypted and never returned.
   */
  public static async requestDomainOnly(userId: string, domainInput: string, notes?: string, requestType?: string, authCode?: string, contactDetails?: TransferContactDetails | null) {
    const domain = normalizeDomain(domainInput);
    if (PUBLIC_EMAIL_DOMAINS.has(domain)) {
      const error: any = new Error(`${domain} is a public email provider. Please use your own business domain.`);
      error.statusCode = 400;
      throw error;
    }

    const alreadyAssigned = await DomainAssignmentService.isAssigned(userId, domain);
    if (alreadyAssigned) {
      return { alreadyAssigned: true, domain, domainRequest: null };
    }

    // TRANSFER SETUP COMMENTED OUT (2026-12-16) — uncomment to re-enable: a TRANSFER request is stored as a normal NEW request.
    if (requestType === 'TRANSFER') { requestType = 'NEW'; authCode = undefined; contactDetails = null; }
    const domainRequest = await DomainRequestService.upsertPending(userId, domain, notes || null, null, requestType, authCode, contactDetails);
    return {
      alreadyAssigned: false,
      domain,
      domainRequest: { id: domainRequest.id, status: domainRequest.status, domain: domainRequest.domain }
    };
  }

  private static readonly SEARCH_TLDS = ['com', 'net', 'org', 'online', 'site', 'store', 'tech', 'info', 'xyz', 'co'];

  private static domainMarkupPercent(): number {
    const markup = Number(process.env.DOMAIN_MARKUP_PERCENT || 0);
    return Number.isFinite(markup) && markup > 0 ? markup : 0;
  }

  /**
   * Domain search for the Domains section: availability from Hostinger
   * plus catalog prices (with optional DOMAIN_MARKUP_PERCENT margin).
   */
  public static async searchDomains(queryInput: string) {
    const raw = String(queryInput || '').trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    const parts = raw.split('.').filter(Boolean);
    const name = (parts[0] || '').replace(/[^a-z0-9-]/g, '');
    if (!name || name.length < 2 || name.startsWith('-') || name.endsWith('-')) {
      const error: any = new Error('Type a domain name to search, for example mybusiness');
      error.statusCode = 400;
      throw error;
    }
    const wantedTld = parts.length > 1 ? parts.slice(1).join('.') : null;
    const tlds = Array.from(new Set([...(wantedTld ? [wantedTld] : []), ...this.SEARCH_TLDS]));
    const [results, prices] = await Promise.all([
      HostingerService.checkDomainAvailability(name, tlds),
      HostingerService.getDomainCatalogPrices()
    ]);
    const markup = this.domainMarkupPercent();
    const withPrices = results.map((r) => {
      const tld = r.domain.split('.').slice(1).join('.');
      const p = prices.get(tld);
      return {
        ...r,
        // Premium domains cost more than the standard TLD catalog price,
        // so never show that price for them — it would mislead the client.
        price: !r.premium && p ? Math.round(p.amount * (1 + markup / 100) * 100) / 100 : null,
        currency: !r.premium && p ? p.currency : null
      };
    });
    // Searched name first (not alternatives), available before taken.
    return withPrices.sort((a, b) =>
      Number(a.alternative) - Number(b.alternative) || Number(b.available) - Number(a.available));
  }

  /**
   * "Request to buy" from domain search: re-checks availability, then
   * files a BUY domain request for the admin. The admin takes payment
   * and buys the domain in hPanel (manual, like transfers — nothing is
   * charged automatically).
   */
  public static async requestDomainBuy(userId: string, domainInput: string) {
    const domain = normalizeDomain(domainInput);
    if (PUBLIC_EMAIL_DOMAINS.has(domain)) {
      const error: any = new Error(`${domain} is a public email provider. Please use your own business domain.`);
      error.statusCode = 400;
      throw error;
    }
    const alreadyAssigned = await DomainAssignmentService.isAssigned(userId, domain);
    if (alreadyAssigned) {
      return { alreadyAssigned: true, domain, domainRequest: null };
    }
    const name = domain.split('.')[0];
    const tld = domain.slice(name.length + 1);
    const results = await HostingerService.checkDomainAvailability(name, [tld]);
    const hit = results.find((r) => r.domain === domain);
    if (!hit || !hit.available) {
      const error: any = new Error(`${domain} is not available to buy. Search again for another name.`);
      error.statusCode = 409;
      throw error;
    }
    const prices = await HostingerService.getDomainCatalogPrices();
    const p = hit.premium ? undefined : prices.get(tld);
    const shown = p ? (p.amount * (1 + this.domainMarkupPercent() / 100)).toFixed(2) : null;
    const note = hit.premium
      ? 'Buy request — PREMIUM domain: no price shown to client, confirm the premium price with the client before buying'
      : shown
        ? `Buy request — price shown to client: ${p!.currency} ${shown}/year`
        : 'Buy request';
    const domainRequest = await DomainRequestService.upsertPending(userId, domain, note, null, 'BUY', null, null);
    return {
      alreadyAssigned: false,
      domain,
      domainRequest: { id: domainRequest.id, status: domainRequest.status, domain: domainRequest.domain }
    };
  }

  /**
   * Get all user requests with overall storage statistics.
   */
  public static async getUserRequestsWithStats(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        emailAccounts: {
          include: {
            _count: {
              select: { emails: true }
            }
          },
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    // Storage belongs to the main owner: a sub-user sees (and uses) the
    // owner's pool, so quota figures come from the owner's account rows.
    const owner = user.parentId
      ? await prisma.user.findUnique({
          where: { id: user.parentId },
          include: { emailAccounts: { select: { storageQuotaBytes: true, storageUsedBytes: true } } }
        })
      : null;
    const poolAccounts = owner ? owner.emailAccounts : user.emailAccounts;
    const poolQuota = owner ? owner.storageQuotaBytes : user.storageQuotaBytes;

    const totalAllocated = poolAccounts.reduce(
      (sum, acc) => sum + BigInt(acc.storageQuotaBytes || 1073741824),
      BigInt(0)
    );

    const totalUsed = poolAccounts.reduce(
      (sum, acc) => sum + BigInt(acc.storageUsedBytes || 0),
      BigInt(0)
    );

    return {
      userQuota: {
        totalBytes: poolQuota.toString(),
        allocatedBytes: totalAllocated.toString(),
        usedBytes: totalUsed.toString(),
        remainingBytes: (poolQuota > totalUsed ? poolQuota - totalUsed : BigInt(0)).toString(),
        sharedWithOwner: Boolean(owner)
      },
      accounts: user.emailAccounts.map((acc) => ({
        ...this.sanitizeAccount(acc),
        storageQuotaBytes: acc.storageQuotaBytes.toString(),
        storageUsedBytes: acc.storageUsedBytes.toString(),
        emailCount: acc._count.emails
      }))
    };
  }

  /**
   * User sets display quota on a mailbox (unrestricted against assigned sum; actual usage is enforced against total user storage).
   */
  public static async updateMailStorageQuota(userId: string, accountId: string, newQuotaBytes: number | string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { emailAccounts: true }
    });

    if (!user) {
      const error = new Error('User not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const account = user.emailAccounts.find((a) => a.id === accountId);
    if (!account) {
      const error = new Error('Email account not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const quotaBigInt = BigInt(newQuotaBytes);

    if (quotaBigInt < account.storageUsedBytes) {
      throw new Error(`Cannot reduce storage quota below current usage (${account.storageUsedBytes} bytes)`);
    }

    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: { storageQuotaBytes: quotaBigInt }
    });

    return this.sanitizeAccount(updated);
  }

  /**
   * Admin lists all requests across users.
   */
  public static async adminListRequests(statusFilter?: string) {
    const whereClause: any = {};
    if (statusFilter && statusFilter !== 'ALL') {
      whereClause.status = statusFilter;
    }

    const accounts = await prisma.emailAccount.findMany({
      where: whereClause,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            storageQuotaBytes: true
          }
        },
        _count: {
          select: { emails: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    return accounts.map((acc) => {
      let initialPasswordDecrypted: string | null = null;
      if (acc.initialPassword) {
        try {
          initialPasswordDecrypted = defaultVault.decrypt(acc.initialPassword);
        } catch {
          initialPasswordDecrypted = '(Encrypted)';
        }
      }

      return {
        ...this.sanitizeAccount(acc),
        initialPassword: initialPasswordDecrypted,
        user: {
          id: acc.user.id,
          name: acc.user.name,
          email: acc.user.email,
          storageQuotaBytes: acc.user.storageQuotaBytes.toString()
        },
        storageQuotaBytes: acc.storageQuotaBytes.toString(),
        storageUsedBytes: acc.storageUsedBytes.toString(),
        emailCount: acc._count.emails
      };
    });
  }

  /**
   * Admin provisions DNS, mail server, sets credentials and activates an email account.
   */
  public static async adminProvisionRequest(
    adminUserId: string,
    accountId: string,
    data: {
      imapHost: string;
      imapPort?: number;
      imapSecure?: boolean;
      smtpHost: string;
      smtpPort?: number;
      smtpSecure?: boolean;
      password?: string;
      storageQuotaBytes?: number | string;
      adminNotes?: string;
    }
  ) {
    const account = await prisma.emailAccount.findUnique({
      where: { id: accountId }
    });

    if (!account) {
      const error = new Error('Email request not found');
      (error as any).statusCode = 404;
      throw error;
    }

    let passToUse = data.password;
    if (!passToUse && account.initialPassword) {
      try {
        passToUse = defaultVault.decrypt(account.initialPassword);
      } catch {}
    }

    if (!passToUse) {
      throw new Error('A mailbox password is required to configure and activate the account.');
    }

    const domain = account.email.split('@')[1]?.toLowerCase() || '';
    const normalizedImapHost = data.imapHost.trim().toLowerCase();
    const isGenericBusinessTemplate =
      normalizedImapHost === `mail.${domain}` || normalizedImapHost.includes('hostinger.com');

    let effectiveImapHost = data.imapHost.trim();
    let effectiveSmtpHost = data.smtpHost.trim();
    let imapPort = Number(data.imapPort || 993);
    let imapSecure = data.imapSecure !== undefined ? Boolean(data.imapSecure) : true;
    let smtpPort = Number(data.smtpPort || 465);
    let smtpSecure = data.smtpSecure !== undefined ? Boolean(data.smtpSecure) : true;
    let hostingerServerMeta: Record<string, any> = {};

    const hostingerClient = await HostingerService.getMailClient();
    if (hostingerClient && domain) {
      let activeOrder: Awaited<ReturnType<typeof hostingerClient.findOrderForDomain>> = null;
      try {
        activeOrder = await hostingerClient.findOrderForDomain(domain);
      } catch {}

      if (activeOrder && activeOrder.status === 'active') {
        const hostingerCfg = await HostingerService.getConfig();
        let hostingerMailboxId: string | undefined;

        try {
          const prov = await HostingerService.provisionHostingerMailbox(
            account.email,
            passToUse,
            account.storageQuotaBytes
          );
          hostingerMailboxId = prov.mailboxId;
        } catch (provErr: any) {
          // If it already exists on Hostinger, link its mailbox ID; otherwise reject instead of faking ACTIVE locally
          const existingBoxes = await hostingerClient.listMailboxes(activeOrder.id).catch(() => []);
          const existingMb = existingBoxes.find((m) => m.address.toLowerCase() === account.email.toLowerCase());
          if (!existingMb) {
            const err: any = new Error(
              `Could not create mailbox on Hostinger hPanel (${provErr.message}). Website account was NOT activated.`
            );
            err.statusCode = 400;
            throw err;
          }
          hostingerMailboxId = existingMb.id;
        }

        effectiveImapHost = hostingerCfg.imapHost || 'imap.hostinger.com';
        imapPort = hostingerCfg.imapPort || 993;
        imapSecure = hostingerCfg.imapSecure !== undefined ? hostingerCfg.imapSecure : true;
        effectiveSmtpHost = hostingerCfg.smtpHost || 'smtp.hostinger.com';
        smtpPort = hostingerCfg.smtpPort || 465;
        smtpSecure = hostingerCfg.smtpSecure !== undefined ? hostingerCfg.smtpSecure : true;
        hostingerServerMeta = {
          provider: 'HOSTINGER',
          autoProvisioned: true,
          isLiveHostinger: true,
          orderId: activeOrder.id,
          hostingerOrderId: activeOrder.id,
          hostingerMailboxId,
          domain,
          syncedAt: new Date().toISOString()
        };
      } else if (isGenericBusinessTemplate) {
        const err: any = new Error(
          `Domain "${domain}" is not active on the mail server yet. Enable/activate "${domain}" first before activating mailboxes.`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const credentialsPayload = {
      imapHost: effectiveImapHost,
      imapPort,
      imapSecure,
      imapUser: account.email,
      imapPassword: passToUse,
      smtpHost: effectiveSmtpHost,
      smtpPort,
      smtpSecure,
      smtpUser: account.email,
      smtpPassword: passToUse
    };

    const encryptedCredentials = defaultVault.encrypt(credentialsPayload);

    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: {
        encryptedCredentials,
        status: AccountStatus.ACTIVE,
        storageQuotaBytes: data.storageQuotaBytes ? BigInt(data.storageQuotaBytes) : account.storageQuotaBytes,
        serverConfig: {
          ...hostingerServerMeta,
          imapHost: effectiveImapHost,
          imapPort,
          imapSecure,
          smtpHost: effectiveSmtpHost,
          smtpPort,
          smtpSecure
        },
        adminNotes:
          hostingerServerMeta.isLiveHostinger
            ? `Live Hostinger Cloud Mailbox (Order: ${hostingerServerMeta.hostingerOrderId})`
            : data.adminNotes || 'Approved and configured by administrator',
        errorMessage: null
      }
    });

    // Create default folders if they don't exist
    const defaultFolders = [
      { name: 'INBOX', type: FolderType.INBOX },
      { name: 'Sent', type: FolderType.SENT },
      { name: 'Drafts', type: FolderType.DRAFTS },
      { name: 'Trash', type: FolderType.TRASH }
    ];

    for (const f of defaultFolders) {
      await prisma.folder.upsert({
        where: {
          accountId_name: {
            accountId: account.id,
            name: f.name
          }
        },
        update: {},
        create: {
          accountId: account.id,
          name: f.name,
          type: f.type
        }
      });
    }

    // Trigger initial background sync
    try {
      const { SyncService } = await import('../emails/sync.service');
      SyncService.syncAccount(account.userId, accountId, 100, false).catch((err) => {
        console.warn(`[SyncService] Initial sync for provisioned ${account.email} notice:`, err.message);
      });
    } catch {}

    await AuditService.log({
      actorId: adminUserId,
      action: 'ADMIN_PROVISIONED_EMAIL_ACCOUNT',
      targetUserId: account.userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email: account.email, imapHost: data.imapHost, smtpHost: data.smtpHost }
    });

    return this.sanitizeAccount(updated);
  }

  /**
   * Admin rejects an email setup request.
   */
  public static async adminRejectRequest(adminUserId: string, accountId: string, reason: string) {
    const account = await prisma.emailAccount.findUnique({
      where: { id: accountId }
    });

    if (!account) {
      const error = new Error('Email request not found');
      (error as any).statusCode = 404;
      throw error;
    }

    const updated = await prisma.emailAccount.update({
      where: { id: accountId },
      data: {
        status: AccountStatus.REJECTED,
        adminNotes: reason || 'Setup request was declined by administrator'
      }
    });

    await AuditService.log({
      actorId: adminUserId,
      action: 'ADMIN_REJECTED_EMAIL_REQUEST',
      targetUserId: account.userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email: account.email, reason }
    });

    return this.sanitizeAccount(updated);
  }

  /**
   * Admin assigns/updates total storage quota for a business.
   * Storage belongs to the business (top-level account), never to an
   * individual sub-user or admin — sub-users share the business pool.
   */
  public static async adminUpdateUserStorage(adminUserId: string, targetUserId: string, storageQuotaBytes: number | string) {
    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, parentId: true }
    });
    if (!target) {
      const error = new Error('Business not found');
      (error as any).statusCode = 404;
      throw error;
    }
    if (target.parentId || target.role !== 'USER') {
      const error = new Error('Storage is assigned to the business, not individual users.');
      (error as any).statusCode = 400;
      throw error;
    }
    const user = await prisma.user.update({
      where: { id: targetUserId },
      data: { storageQuotaBytes: BigInt(storageQuotaBytes) }
    });

    await AuditService.log({
      actorId: adminUserId,
      action: 'ADMIN_UPDATED_USER_STORAGE',
      targetUserId,
      targetType: 'USER',
      targetId: targetUserId,
      metadata: { newQuotaBytes: storageQuotaBytes.toString() }
    });

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      businessName: user.businessName,
      storageQuotaBytes: user.storageQuotaBytes.toString()
    };
  }

  /**
   * Strip sensitive encryptedCredentials and initialPassword from output.
   */
  private static sanitizeAccount(account: any) {
    const { encryptedCredentials, initialPassword, ...safeAccount } = account;
    // Boolean only — never the secret itself. The UI needs it to prompt for a
    // mailbox password when an admin-linked mailbox has none saved yet.
    return { ...safeAccount, hasCredentials: Boolean(encryptedCredentials) };
  }
}
