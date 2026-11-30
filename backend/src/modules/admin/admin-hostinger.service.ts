import { prisma, AccountProvider, AccountStatus, FolderType } from '../../db';
import { AuditService } from '../audit/audit.service';
import { HostingerService } from '../hostinger/hostinger.service';
import type { HostingerMailbox, HostingerMailOrder } from '../hostinger/hostinger-mail.client';

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const ONE_GB = BigInt(1073741824);
const DOMAINS_CACHE_KEY = 'hostinger_domains_cache';

export interface CachedHostingerDomain {
  domain: string;
  orderId: string;
  status: 'pending_setup' | 'active' | 'suspended';
  planName: string | null;
  isTrial: boolean;
  expiresAt: string | null;
  mailboxCount: number | null;
}

export interface HostingerDomainsCache {
  syncedAt: string | null;
  domains: CachedHostingerDomain[];
}

/**
 * Admin view of everything registered on Hostinger Mail (orders → mailboxes),
 * cross-referenced with local users and domain assignments.
 */
export class AdminHostingerService {
  private static async requireClient() {
    const client = await HostingerService.getMailClient();
    if (!client) throw httpError('Hostinger API token is not configured. Add it in the Hostinger Cloud Integration tab.', 503);
    return client;
  }

  /** Last synced list of Hostinger email domains (no Hostinger API call). */
  public static async getCachedDomains(): Promise<HostingerDomainsCache> {
    const row = await prisma.systemSetting.findUnique({ where: { key: DOMAINS_CACHE_KEY } });
    const value = (row?.value as unknown as HostingerDomainsCache | null) || null;
    return { syncedAt: value?.syncedAt || null, domains: Array.isArray(value?.domains) ? value!.domains : [] };
  }

  /** Fetches every email domain (mail order) from Hostinger and stores it locally. */
  public static async syncDomains(adminId: string): Promise<HostingerDomainsCache & { linkedMailboxes: number }> {
    const client = await this.requireClient();
    const orders = await client.listOrders();

    const domains: CachedHostingerDomain[] = await Promise.all(
      orders
        .filter((o) => o.domain?.name)
        .map(async (o) => {
          let mailboxCount: number | null = null;
          try {
            mailboxCount = (await client.listMailboxes(o.id)).length;
          } catch {
            mailboxCount = null;
          }
          return {
            domain: o.domain!.name.toLowerCase(),
            orderId: o.id,
            status: o.status,
            planName: o.plan?.name || null,
            isTrial: Boolean(o.is_trial),
            expiresAt: o.expires_at,
            mailboxCount
          };
        })
    );
    domains.sort((a, b) => a.domain.localeCompare(b.domain));

    const cache: HostingerDomainsCache = { syncedAt: new Date().toISOString(), domains };
    await prisma.systemSetting.upsert({
      where: { key: DOMAINS_CACHE_KEY },
      create: { key: DOMAINS_CACHE_KEY, value: cache as any, updatedByUserId: adminId },
      update: { value: cache as any, updatedByUserId: adminId }
    });

    // Bring every assigned user's mailboxes up to date (new mailboxes created in hPanel, newly added domains)
    const linkedMailboxes = await this.linkAllAssignedMailboxes(orders);

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_HOSTINGER_DOMAINS_SYNCED',
      targetType: 'SYSTEM',
      metadata: { domainCount: domains.length, linkedMailboxes }
    });

    return { ...cache, linkedMailboxes };
  }

  public static async getOverview() {
    const client = await this.requireClient();
    const orders = await client.listOrders();

    const perOrder = await Promise.all(
      orders.map(async (order) => {
        try {
          return { order, mailboxes: await client.listMailboxes(order.id), error: null as string | null };
        } catch (err: any) {
          return { order, mailboxes: [] as HostingerMailbox[], error: err.message as string };
        }
      })
    );

    const addresses = perOrder.flatMap((o) => o.mailboxes.map((m) => m.address.toLowerCase()));
    const domains = orders.map((o) => o.domain?.name?.toLowerCase()).filter((d): d is string => Boolean(d));

    const [localAccounts, assignments] = await Promise.all([
      addresses.length
        ? prisma.emailAccount.findMany({
            where: { email: { in: addresses } },
            select: { id: true, email: true, status: true, user: { select: { id: true, name: true, email: true } } }
          })
        : Promise.resolve([]),
      domains.length
        ? prisma.domainAssignment.findMany({
            where: { domain: { in: domains } },
            include: { user: { select: { id: true, name: true, email: true } } },
            orderBy: { createdAt: 'asc' }
          })
        : Promise.resolve([])
    ]);

    const result = perOrder.map(({ order, mailboxes, error }) => {
      const domain = order.domain?.name?.toLowerCase() || '';
      return {
        orderId: order.id,
        domain,
        orderStatus: order.status,
        planName: order.plan?.name || null,
        isTrial: order.is_trial,
        seats: order.seats,
        expiresAt: order.expires_at,
        mailboxesError: error,
        assignedUsers: assignments
          .filter((a) => a.domain === domain)
          .map((a) => ({ assignmentId: a.id, ...a.user })),
        mailboxes: mailboxes
          .map((m) => ({
            id: m.id,
            address: m.address,
            status: m.status,
            statusReason: m.status_reason,
            storageUsedKb: m.usage?.storage_used ?? 0,
            storageQuotaKb: m.usage?.storage_quota ?? 0,
            createdAt: m.created_at,
            linkedTo: localAccounts
              .filter((a) => a.email.toLowerCase() === m.address.toLowerCase())
              .map((a) => ({ accountId: a.id, status: a.status, ...a.user }))
          }))
          .sort((a, b) => a.address.localeCompare(b.address))
      };
    });

    result.sort((a, b) => a.domain.localeCompare(b.domain));

    return {
      domains: result,
      totals: {
        domains: result.length,
        mailboxes: result.reduce((s, d) => s + d.mailboxes.length, 0),
        unlinkedMailboxes: result.reduce((s, d) => s + d.mailboxes.filter((m) => m.linkedTo.length === 0).length, 0)
      }
    };
  }

  /**
   * Links an existing Hostinger mailbox to a user's dashboard.
   * We do not know the mailbox password, so the user (or admin) sets it via Manage → Password.
   */
  public static async assignMailbox(adminId: string, input: { userId: string; orderId: string; mailboxId: string }) {
    const { userId, orderId, mailboxId } = input || ({} as any);
    if (!userId || !orderId || !mailboxId) throw httpError('userId, orderId and mailboxId are required', 400);

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true } });
    if (!user) throw httpError('User not found', 404);

    const client = await this.requireClient();
    const mailbox = (await client.listMailboxes(orderId)).find((m) => m.id === mailboxId);
    if (!mailbox) throw httpError('Mailbox not found on Hostinger for this order', 404);

    const email = mailbox.address.toLowerCase();
    const existing = await prisma.emailAccount.findUnique({ where: { userId_email: { userId, email } } });
    if (existing) throw httpError(`${email} is already linked to ${user.email}.`, 409);

    const config = await HostingerService.getConfig();
    const account = await this.createLinkedAccount(userId, orderId, mailbox, config, false);
    if (!account) throw httpError(`${email} is already linked to ${user.email}.`, 409);

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_MAILBOX_ASSIGNED',
      targetUserId: userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: account.id,
      metadata: { email, hostingerMailboxId: mailbox.id, orderId }
    });

    return { accountId: account.id, email, userId };
  }

  /**
   * Creates the local EmailAccount row that links a Hostinger mailbox to a user.
   * Returns null when the user already has this address (no duplicate is created).
   */
  private static async createLinkedAccount(
    userId: string,
    orderId: string,
    mailbox: HostingerMailbox,
    config: Awaited<ReturnType<typeof HostingerService.getConfig>>,
    viaDomainAssignment: boolean
  ) {
    const email = mailbox.address.toLowerCase();
    const existing = await prisma.emailAccount.findUnique({ where: { userId_email: { userId, email } } });
    if (existing) return null;

    const quotaKb = mailbox.usage?.storage_quota || 0;
    let account;
    try {
      account = await prisma.emailAccount.create({
        data: {
          userId,
          email,
          displayName: email,
          provider: AccountProvider.IMAP_SMTP,
          status: AccountStatus.ACTIVE,
          storageQuotaBytes: quotaKb > 0 ? BigInt(quotaKb) * BigInt(1024) : ONE_GB,
          adminNotes: 'Assigned by administrator. Set the mailbox password under Manage → Password to enable webmail and sync.',
          serverConfig: {
            provider: 'HOSTINGER',
            isLiveHostinger: true,
            autoProvisioned: false,
            assignedByAdmin: true,
            linkedViaDomainAssignment: viaDomainAssignment,
            hostingerOrderId: orderId,
            hostingerMailboxId: mailbox.id,
            domain: email.split('@')[1],
            imapHost: config.imapHost,
            imapPort: config.imapPort,
            smtpHost: config.smtpHost,
            smtpPort: config.smtpPort,
            syncedAt: new Date().toISOString()
          }
        }
      });
    } catch (err: any) {
      if (err?.code === 'P2002') return null; // created concurrently
      throw err;
    }

    const folders = [
      { name: 'INBOX', type: FolderType.INBOX },
      { name: 'SENT', type: FolderType.SENT },
      { name: 'DRAFTS', type: FolderType.DRAFTS },
      { name: 'TRASH', type: FolderType.TRASH },
      { name: 'ARCHIVE', type: FolderType.ARCHIVE }
    ];
    await prisma.folder.createMany({
      data: folders.map((f) => ({ accountId: account.id, name: f.name, type: f.type })),
      skipDuplicates: true
    });

    return account;
  }

  /**
   * Links every Hostinger mailbox of the given domains to the user's dashboard.
   * Already-linked mailboxes are skipped. Never throws for Hostinger problems — they are returned in `errors`.
   */
  public static async linkDomainMailboxes(
    userId: string,
    domains: string[],
    preloaded?: { orders: HostingerMailOrder[] }
  ): Promise<{ linked: number; linkedEmails: string[]; errors: string[] }> {
    const result = { linked: 0, linkedEmails: [] as string[], errors: [] as string[] };
    const wanted = Array.from(new Set(domains.map((d) => d.toLowerCase()))).filter(Boolean);
    if (wanted.length === 0) return result;

    const client = await HostingerService.getMailClient();
    if (!client) {
      result.errors.push('Hostinger API token is not configured');
      return result;
    }

    let orders: HostingerMailOrder[];
    try {
      orders = preloaded?.orders || (await client.listOrders());
    } catch (err: any) {
      result.errors.push(err.message);
      return result;
    }

    const config = await HostingerService.getConfig();

    for (const domain of wanted) {
      const matching = orders.filter((o) => o.domain?.name?.toLowerCase() === domain);
      const order = matching.find((o) => o.status === 'active') || matching[0];
      if (!order) continue; // domain not on Hostinger (yet)

      try {
        const mailboxes = await client.listMailboxes(order.id);
        for (const mb of mailboxes) {
          const created = await this.createLinkedAccount(userId, order.id, mb, config, true);
          if (created) {
            result.linked++;
            result.linkedEmails.push(created.email);
          }
        }
      } catch (err: any) {
        result.errors.push(`${domain}: ${err.message}`);
      }
    }

    return result;
  }

  /**
   * Removes mailboxes that were auto-linked through a domain assignment
   * (mailboxes the user created themselves are kept).
   */
  public static async unlinkDomainMailboxes(userId: string, domains: string[]): Promise<number> {
    let removed = 0;
    for (const domain of Array.from(new Set(domains.map((d) => d.toLowerCase())))) {
      const rows = await prisma.emailAccount.findMany({
        where: { userId, email: { endsWith: `@${domain}` } },
        select: { id: true, serverConfig: true }
      });
      const autoLinked = rows.filter((r) => (r.serverConfig as Record<string, any> | null)?.linkedViaDomainAssignment === true);
      if (autoLinked.length) {
        const res = await prisma.emailAccount.deleteMany({ where: { id: { in: autoLinked.map((r) => r.id) } } });
        removed += res.count;
      }
    }
    return removed;
  }

  /** Links mailboxes for every (user, domain) assignment — used after "Sync Domains". */
  public static async linkAllAssignedMailboxes(orders: HostingerMailOrder[]): Promise<number> {
    const hostingerDomains = new Set(orders.map((o) => o.domain?.name?.toLowerCase()).filter(Boolean) as string[]);
    const assignments = await prisma.domainAssignment.findMany({ select: { userId: true, domain: true } });

    const byUser = new Map<string, string[]>();
    for (const a of assignments) {
      if (!hostingerDomains.has(a.domain)) continue;
      byUser.set(a.userId, [...(byUser.get(a.userId) || []), a.domain]);
    }

    let total = 0;
    for (const [userId, domains] of byUser) {
      total += (await this.linkDomainMailboxes(userId, domains, { orders })).linked;
    }
    return total;
  }

  /** Removes a mailbox from a user's dashboard (does not touch Hostinger). */
  public static async unlinkMailbox(adminId: string, accountId: string) {
    const account = await prisma.emailAccount.findUnique({ where: { id: accountId } });
    if (!account) throw httpError('Linked account not found', 404);

    await prisma.emailAccount.delete({ where: { id: accountId } });

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_MAILBOX_UNLINKED',
      targetUserId: account.userId,
      targetType: 'EMAIL_ACCOUNT',
      targetId: accountId,
      metadata: { email: account.email }
    });
  }
}
