import axios from 'axios';
import { prisma, Role } from '../../db';
import { env } from '../../config/env';
import { AuditService } from '../audit/audit.service';
import { DomainAssignmentService } from '../admin/domain-assignment.service';
import { HostingerService } from './hostinger.service';
import type { HostingerMailOrder, HostingerOrderPlan, HostingerCatchall, HostingerMailbox } from './hostinger-mail.client';

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/** Handles Domain Settings (plan details, catch-all, DNS summary) and Cancel/Disconnect flow synced with Hostinger. */
export class HostingerDomainSettingsService {
  private static async assertDomainAccess(userId: string, role: Role | string, cleanDomain: string) {
    if (await DomainAssignmentService.canUseDomain(userId, role, cleanDomain)) return;

    const [hasMailbox, hasRequest] = await Promise.all([
      prisma.emailAccount.count({ where: { userId, email: { endsWith: `@${cleanDomain}` } } }),
      prisma.domainRequest.count({
        where: { userId, domain: cleanDomain, status: { notIn: ['DELETED', 'REJECTED'] } }
      })
    ]);

    if (hasMailbox === 0 && hasRequest === 0) {
      throw httpError(`You do not have permission to manage ${cleanDomain}.`, 403);
    }
  }

  public static async getDomainSettings(userId: string, role: Role | string, domainInput: string) {
    const cleanDomain = domainInput.trim().toLowerCase();
    await this.assertDomainAccess(userId, role, cleanDomain);

    const [localAccounts, dnsStatus, client] = await Promise.all([
      prisma.emailAccount.findMany({
        where: { userId, email: { endsWith: `@${cleanDomain}` } },
        select: { id: true, email: true, status: true, serverConfig: true }
      }),
      HostingerService.getDomainDnsStatus(cleanDomain),
      HostingerService.getMailClient()
    ]);

    let order: HostingerMailOrder | null = null;
    let plan: HostingerOrderPlan | null = null;
    let catchalls: HostingerCatchall[] = [];
    let hostingerMailboxes: HostingerMailbox[] = [];
    let hostingerError: string | null = null;

    if (client && env.NODE_ENV !== 'test') {
      try {
        order = await client.findOrderForDomain(cleanDomain);
        if (order) {
          const [p, c, m] = await Promise.all([
            client.getOrderPlan(order.id).catch(() => null),
            client.listCatchalls(order.id).catch(() => []),
            client.listMailboxes(order.id).catch(() => [])
          ]);
          plan = p;
          catchalls = c;
          hostingerMailboxes = m;
        }
      } catch (err: any) {
        hostingerError = err.message;
      }
    }

    return {
      domain: cleanDomain,
      onHostinger: Boolean(order),
      order: order
        ? {
            id: order.id,
            status: order.status,
            isTrial: order.is_trial,
            seats: order.seats,
            planName: plan?.title || order.plan?.name || 'Business Email',
            createdAt: order.created_at,
            expiresAt: order.expires_at
          }
        : null,
      plan,
      catchalls,
      hostingerMailboxes: hostingerMailboxes.map((m) => ({
        id: m.id,
        address: m.address,
        status: m.status,
        isCatchall: m.is_catchall
      })),
      localMailboxCount: localAccounts.length,
      dnsSummary: {
        isConfigured: dnsStatus.isConfigured,
        pendingCount: dnsStatus.pendingCount,
        totalCount: dnsStatus.records.length,
        dnsSource: dnsStatus.dnsSource
      },
      hostingerError,
      hPanelUrl: 'https://hpanel.hostinger.com/emails'
    };
  }

  public static async setCatchall(userId: string, role: Role | string, domainInput: string, mailboxId: string) {
    const cleanDomain = domainInput.trim().toLowerCase();
    await this.assertDomainAccess(userId, role, cleanDomain);

    const client = await HostingerService.getMailClient();
    if (!client) throw httpError('Mail provisioning service is not configured.', 400);

    const order = await client.findOrderForDomain(cleanDomain);
    if (!order) throw httpError(`Domain ${cleanDomain} does not have an active email plan.`, 404);

    const mailboxes = await client.listMailboxes(order.id);
    const targetMailbox = mailboxes.find((m) => m.id === mailboxId);
    if (!targetMailbox) {
      throw httpError(`Mailbox does not belong to ${cleanDomain}.`, 404);
    }

    const existingCatchalls = await client.listCatchalls(order.id).catch(() => []);
    for (const prev of existingCatchalls) {
      if (prev.mailbox?.id !== mailboxId) {
        await client.deleteCatchall(prev.id).catch(() => {});
      } else {
        return prev;
      }
    }

    const created = await client.createCatchall(mailboxId);

    await AuditService.log({
      actorId: userId,
      action: 'HOSTINGER_CATCHALL_ENABLED',
      targetUserId: userId,
      targetType: 'DOMAIN',
      targetId: cleanDomain,
      metadata: { domain: cleanDomain, mailbox: targetMailbox.address }
    });

    return created;
  }

  public static async deleteCatchall(userId: string, role: Role | string, domainInput: string, catchallId: string) {
    const cleanDomain = domainInput.trim().toLowerCase();
    await this.assertDomainAccess(userId, role, cleanDomain);

    const client = await HostingerService.getMailClient();
    if (!client) throw httpError('Mail provisioning service is not configured.', 400);

    const order = await client.findOrderForDomain(cleanDomain);
    if (!order) throw httpError(`Domain ${cleanDomain} does not have an active email plan.`, 404);

    const existing = await client.listCatchalls(order.id);
    if (!existing.some((c) => c.id === catchallId)) {
      throw httpError(`Catch-all rule does not belong to ${cleanDomain}.`, 404);
    }

    await client.deleteCatchall(catchallId);

    await AuditService.log({
      actorId: userId,
      action: 'HOSTINGER_CATCHALL_DISABLED',
      targetUserId: userId,
      targetType: 'DOMAIN',
      targetId: cleanDomain,
      metadata: { domain: cleanDomain, catchallId }
    });
  }

  /**
   * Disconnects the domain & its mailboxes from the user's portal, optionally deleting its Hostinger mailboxes
   * and attempting to disable paid subscription auto-renewal when permitted by Hostinger Billing API.
   */
  public static async cancelDomainPlan(
    userId: string,
    role: Role | string,
    domainInput: string,
    options: { deleteMailboxesOnHostinger?: boolean } = {}
  ) {
    const cleanDomain = domainInput.trim().toLowerCase();
    await this.assertDomainAccess(userId, role, cleanDomain);

    let deletedHostingerMailboxes = 0;
    let autoRenewalDisabled = false;
    let hostingerWarning: string | null = null;
    let onHostinger = false;

    const otherAssignedUsers = await prisma.domainAssignment.count({
      where: { domain: cleanDomain, userId: { not: userId } }
    });

    const client = await HostingerService.getMailClient();
    if (client && env.NODE_ENV !== 'test') {
      try {
        const order = await client.findOrderForDomain(cleanDomain);
        if (order) {
          onHostinger = true;

          if (options.deleteMailboxesOnHostinger) {
            if (otherAssignedUsers > 0 && role !== Role.SUPER_ADMIN && role !== Role.ADMIN) {
              hostingerWarning = `Other users also share ${cleanDomain}; removed only from your account.`;
            } else {
              const [mailboxes, aliases, forwarders, catchalls, autoreplies] = await Promise.all([
                client.listMailboxes(order.id).catch(() => []),
                client.listAliases(order.id).catch(() => []),
                client.listForwarders(order.id).catch(() => []),
                client.listCatchalls(order.id).catch(() => []),
                client.listAutoreplies(order.id).catch(() => [])
              ]);
              for (const c of catchalls) {
                await client.deleteCatchall(c.id).catch(() => {});
              }
              for (const a of aliases) {
                await client.deleteAlias(a.id).catch(() => {});
              }
              for (const f of forwarders) {
                await client.deleteForwarder(f.id).catch(() => {});
              }
              for (const ar of autoreplies) {
                await client.deleteAutoreply(ar.id).catch(() => {});
              }
              for (const mb of mailboxes) {
                try {
                  await client.deleteMailbox(mb.id);
                  deletedHostingerMailboxes++;
                } catch {}
              }
            }
          }

          // Best-effort check: disable billing auto-renewal if a matching paid subscription exists
          try {
            const cfg = await HostingerService.getConfig();
            if (cfg.apiToken) {
              const subRes = await axios.get('https://developers.hostinger.com/api/billing/v1/subscriptions', {
                headers: { Authorization: `Bearer ${cfg.apiToken.trim()}` },
                timeout: 6000
              });
              const subs: any[] = Array.isArray(subRes.data) ? subRes.data : [];
              const matchingSub = subs.find(
                (s) =>
                  s.is_auto_renewed &&
                  (String(s.name || '').toLowerCase().includes(cleanDomain) || String(s.id) === String(order.id))
              );
              if (matchingSub?.id) {
                await axios.delete(
                  `https://developers.hostinger.com/api/billing/v1/subscriptions/${encodeURIComponent(matchingSub.id)}/auto-renewal/disable`,
                  { headers: { Authorization: `Bearer ${cfg.apiToken.trim()}` }, timeout: 6000 }
                );
                autoRenewalDisabled = true;
              }
            }
          } catch {}
        }
      } catch (err: any) {
        hostingerWarning = err.message;
      }
    }

    // Remove user's local accounts, assignment, requests & DNS notifications for this domain
    const userAccounts = await prisma.emailAccount.findMany({
      where: { userId, email: { endsWith: `@${cleanDomain}` } },
      select: { id: true }
    });
    const accIds = userAccounts.map((a) => a.id);

    const [removedAccounts] = await prisma.$transaction([
      prisma.emailAccount.deleteMany({ where: { id: { in: accIds } } }),
      prisma.domainAssignment.deleteMany({ where: { userId, domain: cleanDomain } }),
      prisma.domainRequest.upsert({
        where: { userId_domain: { userId, domain: cleanDomain } },
        create: {
          userId,
          domain: cleanDomain,
          status: 'DELETED',
          adminNote: 'Cancelled / deleted by user',
          resolvedById: userId,
          resolvedAt: new Date()
        },
        update: {
          status: 'DELETED',
          adminNote: 'Cancelled / deleted by user',
          resolvedById: userId,
          resolvedAt: new Date()
        }
      })
    ]);

    if (otherAssignedUsers === 0) {
      await prisma.systemSetting.deleteMany({ where: { key: `domain_dns_override:${cleanDomain}` } }).catch(() => {});
    }

    // Clean unread domain notifications for this user if present
    try {
      const notifRow = await prisma.systemSetting.findUnique({ where: { key: `user_notifications:${userId}` } });
      if (notifRow && Array.isArray(notifRow.value)) {
        const filtered = (notifRow.value as any[]).filter((n) => n.domain !== cleanDomain);
        if (filtered.length !== notifRow.value.length) {
          await prisma.systemSetting.update({
            where: { key: `user_notifications:${userId}` },
            data: { value: filtered as any }
          });
        }
      }
    } catch {}

    await AuditService.log({
      actorId: userId,
      action: 'USER_DOMAIN_CANCELLED',
      targetUserId: userId,
      targetType: 'DOMAIN',
      targetId: cleanDomain,
      metadata: {
        domain: cleanDomain,
        removedLocalAccounts: removedAccounts.count,
        deletedHostingerMailboxes,
        autoRenewalDisabled
      }
    });

    return {
      domain: cleanDomain,
      status: 'DELETED',
      removedFromPortal: true,
      removedLocalAccounts: removedAccounts.count,
      deletedHostingerMailboxes,
      autoRenewalDisabled,
      onHostinger,
      hPanelRequired: onHostinger,
      hPanelUrl: 'https://hpanel.hostinger.com/emails',
      hostingerWarning
    };
  }
}
