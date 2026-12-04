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
const KNOWN_DOMAINS_KEY = 'hostinger_known_domains';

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

  /** Persists every domain seen active/present on Hostinger so we can detect later hPanel removals. */
  private static async getKnownHostingerDomains(): Promise<Set<string>> {
    const [knownRow, cache] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: KNOWN_DOMAINS_KEY } }),
      this.getCachedDomains()
    ]);
    const list = Array.isArray(knownRow?.value) ? (knownRow!.value as unknown as string[]) : [];
    const set = new Set<string>();
    for (const d of list) {
      if (typeof d === 'string' && d.trim()) set.add(d.trim().toLowerCase());
    }
    for (const c of cache.domains) {
      if (c.domain) set.add(c.domain.toLowerCase());
    }
    return set;
  }

  private static async saveKnownHostingerDomains(domainsSet: Set<string>, adminId?: string) {
    const sorted = Array.from(domainsSet).filter(Boolean).sort();
    await prisma.systemSetting.upsert({
      where: { key: KNOWN_DOMAINS_KEY },
      create: { key: KNOWN_DOMAINS_KEY, value: sorted as any, updatedByUserId: adminId || null },
      update: { value: sorted as any, ...(adminId ? { updatedByUserId: adminId } : {}) }
    });
  }

  /**
   * Checks assigned domains against live Hostinger Mail orders.
   * Any domain previously present on Hostinger (known/cached/has live Hostinger mailbox) that is no longer
   * returned by Hostinger `listOrders()` was cancelled or deleted in hPanel and is automatically removed here.
   */
  public static async reconcileRemovedFromHostinger(
    userId: string | undefined,
    orders: HostingerMailOrder[],
    knownBefore?: Set<string>
  ): Promise<{ removedDomains: string[]; removedMailboxes: number }> {
    const liveDomains = new Set(
      orders
        .map((o) => o.domain?.name?.toLowerCase())
        .filter((d): d is string => Boolean(d))
    );

    const knownSet = knownBefore ? new Set(knownBefore) : await this.getKnownHostingerDomains();

    // Also include any domains that currently have live Hostinger mailboxes in our DB
    const assignments = await prisma.domainAssignment.findMany({
      where: userId ? { userId } : {},
      select: { id: true, userId: true, domain: true }
    });

    if (assignments.length === 0) {
      // Still merge current live domains into knownSet
      let changed = false;
      for (const d of liveDomains) {
        if (!knownSet.has(d)) {
          knownSet.add(d);
          changed = true;
        }
      }
      if (changed) await this.saveKnownHostingerDomains(knownSet).catch(() => {});
      return { removedDomains: [], removedMailboxes: 0 };
    }

    const candidateDomains = Array.from(
      new Set(assignments.map((a) => a.domain.toLowerCase()).filter((d) => !liveDomains.has(d)))
    );

    const domainsToRemove = new Set<string>();

    if (candidateDomains.length > 0) {
      const [liveAccounts, pastAuditLogs] = await Promise.all([
        prisma.emailAccount.findMany({
          where: {
            ...(userId ? { userId } : {}),
            OR: candidateDomains.map((d) => ({ email: { endsWith: `@${d}` } }))
          },
          select: { email: true, serverConfig: true }
        }),
        prisma.auditLog.findMany({
          where: {
            action: { in: ['USER_DOMAIN_CANCELLED', 'ADMIN_DOMAIN_REQUEST_APPROVED'] },
            ...(userId ? { targetUserId: userId } : {})
          },
          select: { action: true, targetId: true, metadata: true },
          orderBy: { createdAt: 'desc' },
          take: 200
        })
      ]);

      for (const dom of candidateDomains) {
        const wasKnown = knownSet.has(dom);
        const hasLiveHostingerAccount = liveAccounts.some((acc) => {
          if (!acc.email.toLowerCase().endsWith(`@${dom}`)) return false;
          const cfg = (acc.serverConfig as Record<string, any> | null) || {};
          return Boolean(cfg.isLiveHostinger || cfg.hostingerOrderId || cfg.orderId);
        });
        const hadHostingerApprovalOrCancel = pastAuditLogs.some((log) => {
          const meta = (log.metadata as Record<string, any> | null) || {};
          if (meta.domain?.toLowerCase() !== dom && log.targetId?.toLowerCase() !== dom) return false;
          return log.action === 'USER_DOMAIN_CANCELLED' || Boolean(meta.onHostinger);
        });

        if (wasKnown || hasLiveHostingerAccount || hadHostingerApprovalOrCancel) {
          domainsToRemove.add(dom);
        }
      }
    }

    const removedDomains: string[] = [];
    let removedMailboxes = 0;

    for (const dom of domainsToRemove) {
      const affectedUsers = Array.from(
        new Set(assignments.filter((a) => a.domain.toLowerCase() === dom).map((a) => a.userId))
      );

      for (const uid of affectedUsers) {
        const userAccs = await prisma.emailAccount.findMany({
          where: { userId: uid, email: { endsWith: `@${dom}` } },
          select: { id: true, serverConfig: true }
        });
        const hostingerAccIds = userAccs
          .filter((a) => {
            const cfg = (a.serverConfig as Record<string, any> | null) || {};
            return cfg.provider === 'HOSTINGER' || Boolean(cfg.isLiveHostinger || cfg.linkedViaDomainAssignment);
          })
          .map((a) => a.id);

        const [delAcc] = await prisma.$transaction([
          prisma.emailAccount.deleteMany({ where: { id: { in: hostingerAccIds } } }),
          prisma.domainAssignment.deleteMany({ where: { userId: uid, domain: dom } }),
          prisma.domainRequest.upsert({
            where: { userId_domain: { userId: uid, domain: dom } },
            create: {
              userId: uid,
              domain: dom,
              status: 'DELETED',
              adminNote: 'Domain plan cancelled / removed from mail server',
              resolvedById: uid,
              resolvedAt: new Date()
            },
            update: {
              status: 'DELETED',
              adminNote: 'Domain plan cancelled / removed from mail server',
              resolvedById: uid,
              resolvedAt: new Date()
            }
          })
        ]);
        removedMailboxes += delAcc.count;

        // Strip stale unread notifications for this domain
        try {
          const notifRow = await prisma.systemSetting.findUnique({ where: { key: `user_notifications:${uid}` } });
          if (notifRow && Array.isArray(notifRow.value)) {
            const filtered = (notifRow.value as any[]).filter((n) => n.domain !== dom);
            if (filtered.length !== notifRow.value.length) {
              await prisma.systemSetting.update({
                where: { key: `user_notifications:${uid}` },
                data: { value: filtered as any }
              });
            }
          }
        } catch {}

        await AuditService.log({
          actorId: uid,
          action: 'HOSTINGER_DOMAIN_REMOVED_SYNC',
          targetUserId: uid,
          targetType: 'DOMAIN',
          targetId: dom,
          metadata: { domain: dom, removedMailboxes: delAcc.count }
        });
      }

      removedDomains.push(dom);
      // If no assignments remain globally for this domain, forget it from knownSet until re-added
      const remainingGlobal = await prisma.domainAssignment.count({ where: { domain: dom } });
      if (remainingGlobal === 0) {
        knownSet.delete(dom);
        await prisma.systemSetting.deleteMany({ where: { key: `domain_dns_override:${dom}` } }).catch(() => {});
      }
    }

    // Record currently live domains into knownSet
    for (const d of liveDomains) {
      knownSet.add(d);
    }
    await this.saveKnownHostingerDomains(knownSet).catch(() => {});

    return { removedDomains, removedMailboxes };
  }

  /** Fetches every email domain (mail order) from Hostinger and stores it locally. */
  public static async syncDomains(adminId: string): Promise<HostingerDomainsCache & { linkedMailboxes: number; removedDomains: string[] }> {
    const knownBefore = await this.getKnownHostingerDomains();
    const client = await this.requireClient();
    const orders = await client.listOrders();

    // First remove any domains that were previously on Hostinger but cancelled/deleted in hPanel
    const reconciled = await this.reconcileRemovedFromHostinger(undefined, orders, knownBefore);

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
      metadata: { domainCount: domains.length, linkedMailboxes, removedDomains: reconciled.removedDomains }
    });

    return { ...cache, linkedMailboxes, removedDomains: reconciled.removedDomains };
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
  ): Promise<{ linked: number; removed: number; removedDomains: string[]; linkedEmails: string[]; errors: string[] }> {
    const result = { linked: 0, removed: 0, removedDomains: [] as string[], linkedEmails: [] as string[], errors: [] as string[] };
    const wanted = Array.from(new Set(domains.map((d) => d.toLowerCase()))).filter(Boolean);
    if (wanted.length === 0) return result;

    const client = await HostingerService.getMailClient();
    if (!client) {
      result.errors.push('Mail server integration is not configured');
      return result;
    }

    let orders: HostingerMailOrder[];
    try {
      orders = preloaded?.orders || (await client.listOrders());
    } catch (err: any) {
      result.errors.push(err.message);
      return result;
    }

    // Detect & remove domains cancelled/deleted in Hostinger hPanel (skip if called with preloaded from syncDomains)
    if (!preloaded?.orders) {
      const reconciled = await this.reconcileRemovedFromHostinger(userId, orders);
      result.removed += reconciled.removedMailboxes;
      result.removedDomains.push(...reconciled.removedDomains);
    }

    const config = await HostingerService.getConfig();
    const removedSet = new Set(result.removedDomains);

    for (const domain of wanted) {
      if (removedSet.has(domain)) continue;
      const matching = orders.filter((o) => o.domain?.name?.toLowerCase() === domain);
      const order = matching.find((o) => o.status === 'active') || matching[0];
      if (!order) continue; // domain not on Hostinger (yet)

      try {
        const mailboxes = await client.listMailboxes(order.id);
        const liveEmails = new Set(mailboxes.map((m) => m.address.toLowerCase()));

        for (const mb of mailboxes) {
          const created = await this.createLinkedAccount(userId, order.id, mb, config, true);
          if (created) {
            result.linked++;
            result.linkedEmails.push(created.email);
          }
        }

        // Remove local mailboxes that were synced from Hostinger (have hostingerMailboxId) but deleted on hPanel
        if (order.status === 'active') {
          const localActive = await prisma.emailAccount.findMany({
            where: { userId, email: { endsWith: `@${domain}` }, status: AccountStatus.ACTIVE },
            select: { id: true, email: true, serverConfig: true }
          });
          const orphanIds = localActive
            .filter((acc) => {
              const cfg = (acc.serverConfig as Record<string, any> | null) || {};
              return (
                cfg.provider === 'HOSTINGER' &&
                Boolean(cfg.isLiveHostinger) &&
                Boolean(cfg.hostingerMailboxId) &&
                !liveEmails.has(acc.email.toLowerCase())
              );
            })
            .map((a) => a.id);
          if (orphanIds.length > 0) {
            const del = await prisma.emailAccount.deleteMany({ where: { id: { in: orphanIds } } });
            result.removed += del.count;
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
