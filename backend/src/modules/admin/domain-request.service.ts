import { prisma, AccountStatus } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { AuditService } from '../audit/audit.service';
import { HostingerService, type TransferContactDetails } from '../hostinger/hostinger.service';
import { AdminHostingerService } from './admin-hostinger.service';
import { AdminNotificationService } from './admin-notification.service';
import { UserNotificationService } from './user-notification.service';
import { DomainAssignmentService } from './domain-assignment.service';

export type DomainRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DELETED';

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Requests from users who want business email on a domain that is not assigned to them yet.
 * Enforced order: admin sends the DNS records to the client first,
 * then adds the domain in Hostinger hPanel (and presses Sync Domains),
 * and only then approves. Approval is blocked until both are done.
 */
export class DomainRequestService {
  /** Creates (or re-opens) the user's request for this domain and alerts the admin via notification + email. */
  public static async upsertPending(
    userId: string,
    domain: string,
    userNote?: string | null,
    requestedEmail?: string | null,
    requestType?: string | null,
    authCode?: string | null,
    contactDetails?: TransferContactDetails | null
  ) {
    const clean = domain.trim().toLowerCase();
    const isTransfer = String(requestType || '').toUpperCase() === 'TRANSFER';
    const encryptedCode = (authCode || '').trim() ? defaultVault.encrypt((authCode || '').trim()) : null;
    // WHOIS contact details from the transfer popup — stored encrypted as JSON, like the EPP code.
    const cleanContacts = contactDetails && contactDetails.firstName?.trim() && contactDetails.lastName?.trim() && contactDetails.email?.trim()
      ? {
          firstName: contactDetails.firstName.trim(),
          lastName: contactDetails.lastName.trim(),
          email: contactDetails.email.trim().toLowerCase(),
          phone: (contactDetails.phone || '').trim() || undefined,
          address: (contactDetails.address || '').trim() || undefined,
          city: (contactDetails.city || '').trim() || undefined,
          state: (contactDetails.state || '').trim() || undefined,
          zip: (contactDetails.zip || '').trim() || undefined,
          country: (contactDetails.country || '').trim().toUpperCase() || undefined
        }
      : null;
    const encryptedContacts = isTransfer && cleanContacts ? defaultVault.encrypt(JSON.stringify(cleanContacts)) : null;
    const existing = await prisma.domainRequest.findUnique({ where: { userId_domain: { userId, domain: clean } } });

    if (existing && existing.status === 'PENDING') {
      // Re-submitting a pending transfer with a (corrected) code replaces the stored code.
      if (isTransfer && (encryptedCode || encryptedContacts)) {
        const patch: Record<string, any> = {};
        if (encryptedCode) patch.authCode = encryptedCode;
        if (encryptedContacts) patch.contactDetails = encryptedContacts;
        await prisma.domainRequest.update({ where: { id: existing.id }, data: patch });
      }
      if (requestedEmail) {
        try {
          await AdminNotificationService.notifyNewDomainRequest({
            requestId: existing.id,
            userId,
            domain: clean,
            requestedEmail,
            userNote
          });
        } catch (err: any) {
          console.warn('[DomainRequestService] Notification warning:', err.message);
        }
      }
      return existing;
    }

    // Clear stale DNS overrides when reopening a previously deleted/rejected request so old TXT records do not make it look "DNS Active"
    if (existing && existing.status !== 'PENDING') {
      await prisma.systemSetting.deleteMany({ where: { key: `domain_dns_override:${clean}` } }).catch(() => {});
    }

    const transferFields = isTransfer
      ? { requestType: 'TRANSFER', authCode: encryptedCode, contactDetails: encryptedContacts, transferStatus: 'NOT_STARTED', transferStartedAt: null }
      : { requestType: 'NEW', authCode: null, contactDetails: null, transferStatus: null, transferStartedAt: null };

    const row = existing
      ? await prisma.domainRequest.update({
          where: { id: existing.id },
          data: { status: 'PENDING', userNote: userNote || existing.userNote, adminNote: null, resolvedAt: null, resolvedById: null, ...transferFields }
        })
      : await prisma.domainRequest.create({ data: { userId, domain: clean, userNote: userNote || null, ...transferFields } });

    await AuditService.log({
      actorId: userId,
      action: 'DOMAIN_REQUEST_CREATED',
      targetUserId: userId,
      targetType: 'DOMAIN_REQUEST',
      targetId: row.id,
      metadata: { domain: clean, requestedEmail: requestedEmail || null, requestType: isTransfer ? 'TRANSFER' : 'NEW' }
    });

    try {
      await AdminNotificationService.notifyNewDomainRequest({
        requestId: row.id,
        userId,
        domain: clean,
        requestedEmail,
        userNote
      });
    } catch (err: any) {
      console.warn('[DomainRequestService] Notification warning:', err.message);
    }

    return row;
  }

  /** Admin list with requester details, requested mailboxes and Hostinger status. */
  public static async list(status?: string) {
    const where = status && status !== 'ALL' ? { status } : {};
    const rows = await prisma.domainRequest.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ status: 'desc' }, { createdAt: 'desc' }]
    });
    if (rows.length === 0) return [];

    const domains = Array.from(new Set(rows.map((r) => r.domain)));
    const [cache, mailboxes, assignments, dnsOverrides] = await Promise.all([
      AdminHostingerService.getCachedDomains(),
      prisma.emailAccount.findMany({
        where: {
          userId: { in: Array.from(new Set(rows.map((r) => r.userId))) },
          OR: domains.map((d) => ({ email: { endsWith: `@${d}` } }))
        },
        select: { userId: true, email: true, displayName: true, status: true, createdAt: true }
      }),
      prisma.domainAssignment.findMany({
        where: { domain: { in: domains } },
        include: { user: { select: { id: true, email: true } } }
      }),
      prisma.systemSetting.findMany({
        where: { key: { in: domains.map((d) => `domain_dns_override:${d}`) } }
      })
    ]);

    return rows.map((r) => {
      const hostinger = cache.domains.find((d) => d.domain === r.domain);
      const dnsRow = dnsOverrides.find((o) => o.key === `domain_dns_override:${r.domain}`);
      const dnsVal = (dnsRow?.value as Record<string, any> | undefined) || null;
      // Transfer details are shown to the admin only, so a transfer can be
      // done by hand in hPanel: the EPP code and the WHOIS contact details
      // the client gave in the popup. A decrypt failure degrades to null
      // and never breaks the list.
      let transferAuthCode: string | null = null;
      let transferContacts: TransferContactDetails | null = null;
      if ((r as any).requestType === 'TRANSFER') {
        if ((r as any).authCode) {
          try { transferAuthCode = defaultVault.decrypt<string>((r as any).authCode); } catch { transferAuthCode = null; }
        }
        if ((r as any).contactDetails) {
          try {
            const raw = defaultVault.decrypt<any>((r as any).contactDetails);
            transferContacts = typeof raw === 'string' ? JSON.parse(raw) : raw;
          } catch { transferContacts = null; }
        }
      }
      return {
        id: r.id,
        domain: r.domain,
        status: r.status as DomainRequestStatus,
        requestType: (r as any).requestType || 'NEW',
        // The EPP code and contact details are sent back to the ADMIN ONLY
        // (never to the client) so the transfer can be done by hand in hPanel.
        transferAuthCode,
        transferContacts,
        transferStatus: (r as any).transferStatus || null,
        transferStartedAt: (r as any).transferStartedAt || null,
        userNote: r.userNote,
        adminNote: r.adminNote,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        user: r.user,
        requestedMailboxes: mailboxes
          .filter((m) => m.userId === r.userId && m.email.endsWith(`@${r.domain}`))
          .map((m) => ({ email: m.email, displayName: m.displayName, status: m.status, createdAt: m.createdAt })),
        hostinger: {
          onHostinger: Boolean(hostinger),
          status: hostinger?.status || null,
          syncedAt: cache.syncedAt
        },
        dnsSent: dnsVal
          ? {
              updatedAt: dnsVal.updatedAt,
              verificationTxt: dnsVal.verificationTxt || '',
              emailSent: Boolean(dnsVal.emailSent),
              sentToEmail: dnsVal.sentToEmail || null,
              records: Array.isArray(dnsVal.records) ? dnsVal.records : []
            }
          : null,
        alreadyAssignedTo: assignments.filter((a) => a.domain === r.domain && a.userId !== r.userId).map((a) => a.user.email)
      };
    });
  }

  public static async pendingCount(): Promise<number> {
    return prisma.domainRequest.count({ where: { status: 'PENDING' } });
  }

  public static async deletedCount(): Promise<number> {
    return prisma.domainRequest.count({ where: { status: 'DELETED' } });
  }

  /**
   * Approves: assigns the domain to the user (linking its existing Hostinger mailboxes)
   * and creates the user's requested mailboxes on Hostinger.
   * Enforced order — approval is blocked until both are true:
   *   1. the DNS records were sent to the client (Send DNS to Client), and
   *   2. the domain is live on Hostinger (checked live, not from the sync cache).
   */
  public static async approve(adminId: string, requestId: string, adminNote?: string) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId }, include: { user: { select: { email: true } } } });
    if (!req) throw httpError('Domain request not found', 404);
    if (req.status !== 'PENDING' && req.status !== 'DELETED') {
      throw httpError(`This request is already ${req.status.toLowerCase()}.`, 409);
    }

    // Is the domain on Hostinger now? (live check so the admin gets an accurate answer)
    let onHostinger = false;
    const client = await HostingerService.getMailClient();
    if (client) {
      try {
        const order = await client.findOrderForDomain(req.domain);
        onHostinger = Boolean(order && order.status === 'active');
      } catch {
        onHostinger = false;
      }
    }

    // Gate 1 — DNS must be sent to the client first.
    const dnsOverride = await prisma.systemSetting.findUnique({ where: { key: `domain_dns_override:${req.domain}` } });
    if (!dnsOverride) {
      throw httpError('Send the DNS records to the client first (Send DNS to Client), then approve.', 409);
    }

    // Gate 2 — the domain must be on Hostinger before it can be approved.
    if (!onHostinger) {
      throw httpError(`${req.domain} is not on Hostinger yet. Add it in Hostinger hPanel, press Sync Domains, then approve.`, 409);
    }

    let linkedMailboxes = 0;
    if (!(await DomainAssignmentService.isAssigned(req.userId, req.domain))) {
      const assigned = await DomainAssignmentService.assign(adminId, req.userId, req.domain);
      linkedMailboxes = assigned.linkedMailboxes;
    }

    // Create the mailboxes the user asked for (only possible once the domain is on Hostinger)
    const { AccountsService } = await import('../accounts/accounts.service');
    const createdMailboxes = onHostinger ? await AccountsService.autoActivatePendingHostingerAccounts(req.userId) : 0;

    const stillPending = await prisma.emailAccount.count({
      where: { userId: req.userId, email: { endsWith: `@${req.domain}` }, status: AccountStatus.PENDING_SETUP }
    });

    await prisma.domainRequest.update({
      where: { id: req.id },
      data: { status: 'APPROVED', adminNote: adminNote || null, resolvedById: adminId, resolvedAt: new Date() }
    });

    await AdminNotificationService.markDomainRequestRead(req.domain);
    await UserNotificationService.pushForUser(req.userId, {
      type: 'DOMAIN_APPROVED',
      title: `Domain Approved: ${req.domain}`,
      message: adminNote?.trim()
        ? `Your domain ${req.domain} was approved (${adminNote.trim()}). Open DNS Records to verify your domain settings.`
        : `Your domain ${req.domain} has been approved and added to your account.`,
      domain: req.domain
    }).catch((err: any) => console.warn('[UserNotification] Approve warning:', err?.message));

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_REQUEST_APPROVED',
      targetUserId: req.userId,
      targetType: 'DOMAIN_REQUEST',
      targetId: req.id,
      metadata: { domain: req.domain, onHostinger, createdMailboxes, linkedMailboxes, stillPending }
    });

    return { domain: req.domain, userEmail: req.user.email, onHostinger, createdMailboxes, linkedMailboxes, stillPending };
  }

  /**
   * Adds the requested domain to Hostinger via the API (website setup on the
   * configured hosting order) — the "Add to Hostinger" button.
   * Same DNS gate as approve: the DNS records must have been sent to the
   * client first, so the enforced order (DNS → Hostinger → Approve) stays intact.
   */
  public static async addToHostinger(adminId: string, requestId: string) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId }, include: { user: { select: { email: true } } } });
    if (!req) throw httpError('Domain request not found', 404);
    if (req.status !== 'PENDING' && req.status !== 'DELETED') {
      throw httpError(`This request is already ${req.status.toLowerCase()}.`, 409);
    }
    const dnsOverride = await prisma.systemSetting.findUnique({ where: { key: `domain_dns_override:${req.domain}` } });
    if (!dnsOverride) {
      throw httpError('Send the DNS records to the client first (Send DNS to Client), then add the domain to Hostinger.', 409);
    }
    const result = await HostingerService.addDomainToHostinger(req.domain);
    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_ADD_TO_HOSTINGER',
      targetUserId: req.userId,
      targetType: 'DOMAIN_REQUEST',
      targetId: req.id,
      metadata: { domain: req.domain, started: result.started, alreadyOnHostinger: result.alreadyOnHostinger, alreadyInProgress: result.alreadyInProgress }
    });
    return { domain: req.domain, userEmail: req.user.email, ...result };
  }

  /** Polls the Hostinger website setup for a domain request and whether its mail order is visible yet. */
  public static async hostingerSetupStatus(requestId: string) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId } });
    if (!req) throw httpError('Domain request not found', 404);
    const result = await HostingerService.checkAddToHostingerStatus(req.domain);
    return { domain: req.domain, ...result };
  }

  /**
   * Starts the domain transfer for a TRANSFER request (the "Start Transfer"
   * button). The client must already have unlocked the domain at its current
   * registrar and given the EPP code. No DNS gate here — the transfer comes
   * FIRST in the order (Transfer → DNS → Add to Hostinger → Approve).
   */
  public static async startTransfer(adminId: string, requestId: string, useFreeTransfer = false) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId }, include: { user: { select: { email: true } } } });
    if (!req) throw httpError('Domain request not found', 404);
    if (req.status !== 'PENDING' && req.status !== 'DELETED') {
      throw httpError(`This request is already ${req.status.toLowerCase()}.`, 409);
    }
    if ((req as any).requestType !== 'TRANSFER') {
      throw httpError('This is not a transfer request — only transfer requests can be started here.', 409);
    }
    if ((req as any).transferStatus === 'IN_PROGRESS') {
      throw httpError(`The transfer for ${req.domain} is already running. Check its status instead of starting it again.`, 409);
    }
    if ((req as any).transferStatus === 'COMPLETED') {
      throw httpError(`${req.domain} has already been transferred to Hostinger.`, 409);
    }
    let authCode: string | null = null;
    if ((req as any).authCode) {
      try {
        authCode = defaultVault.decrypt<string>((req as any).authCode);
      } catch {
        throw httpError('The stored authorization code could not be read. Ask the client to submit the transfer request again with the code.', 500);
      }
    }
    let contacts: TransferContactDetails | null = null;
    if ((req as any).contactDetails) {
      try {
        // The vault's decrypt already JSON-parses the plaintext, so a stored
        // JSON object comes back as an object, not a string — parse only if
        // it is still a string.
        const raw = defaultVault.decrypt<any>((req as any).contactDetails);
        contacts = typeof raw === 'string' ? JSON.parse(raw) : raw;
      } catch {
        throw httpError('The stored transfer contact details could not be read. Ask the client to submit the transfer request again.', 500);
      }
    }
    const result = await HostingerService.startDomainTransfer(req.domain, authCode, useFreeTransfer, contacts);
    await prisma.domainRequest.update({
      where: { id: req.id },
      data: { transferStatus: 'IN_PROGRESS', transferStartedAt: new Date() }
    });
    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_TRANSFER_STARTED',
      targetUserId: req.userId,
      targetType: 'DOMAIN_REQUEST',
      targetId: req.id,
      metadata: { domain: req.domain, freeTransfer: useFreeTransfer }
    });
    return { domain: req.domain, userEmail: req.user.email, ...result };
  }

  /** Checks the transfer status on Hostinger and records it; notifies the user when it completes. */
  public static async transferStatus(requestId: string) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId } });
    if (!req) throw httpError('Domain request not found', 404);
    if ((req as any).requestType !== 'TRANSFER') {
      throw httpError('This is not a transfer request.', 409);
    }
    const result = await HostingerService.getDomainTransferStatus(req.domain);
    if (result.status === 'completed' && (req as any).transferStatus !== 'COMPLETED') {
      await prisma.domainRequest.update({ where: { id: req.id }, data: { transferStatus: 'COMPLETED' } });
      await UserNotificationService.pushForUser(req.userId, {
        type: 'DOMAIN_TRANSFER_COMPLETED',
        title: `Domain Transfer Completed: ${req.domain}`,
        message: `Your domain ${req.domain} has been transferred to our Hostinger account. We will now set up your mailboxes.`,
        domain: req.domain
      }).catch((err: any) => console.warn('[UserNotification] Transfer-completed warning:', err?.message));
    } else if (result.status === 'failed' && (req as any).transferStatus !== 'FAILED') {
      await prisma.domainRequest.update({ where: { id: req.id }, data: { transferStatus: 'FAILED' } });
    } else if (result.status === 'pending' && (req as any).transferStatus !== 'IN_PROGRESS') {
      // A transfer started manually (e.g. in hPanel) is picked up here, so the
      // admin can track it from this panel without starting it via the API.
      await prisma.domainRequest.update({ where: { id: req.id }, data: { transferStatus: 'IN_PROGRESS', transferStartedAt: (req as any).transferStartedAt || new Date() } });
    }
    const nextStatus = result.status === 'completed' ? 'COMPLETED' : result.status === 'failed' ? 'FAILED' : result.status === 'pending' ? 'IN_PROGRESS' : (req as any).transferStatus || 'NOT_STARTED';
    return { domain: req.domain, transferStatus: nextStatus, ...result };
  }

  /** Rejects the request and marks the user's pending mailboxes on that domain as rejected. */
  public static async reject(adminId: string, requestId: string, reason?: string) {
    const req = await prisma.domainRequest.findUnique({ where: { id: requestId } });
    if (!req) throw httpError('Domain request not found', 404);
    if (req.status !== 'PENDING') throw httpError(`This request is already ${req.status.toLowerCase()}.`, 409);

    const note = (reason || '').trim() || 'Domain request was declined by the administrator.';

    await prisma.$transaction([
      prisma.domainRequest.update({
        where: { id: req.id },
        data: { status: 'REJECTED', adminNote: note, resolvedById: adminId, resolvedAt: new Date() }
      }),
      prisma.emailAccount.updateMany({
        where: { userId: req.userId, email: { endsWith: `@${req.domain}` }, status: AccountStatus.PENDING_SETUP },
        data: { status: AccountStatus.REJECTED, adminNotes: note }
      })
    ]);

    await AdminNotificationService.markDomainRequestRead(req.domain);
    await UserNotificationService.pushForUser(req.userId, {
      type: 'DOMAIN_REJECTED',
      title: `Domain Request Declined: ${req.domain}`,
      message: note,
      domain: req.domain
    }).catch((err: any) => console.warn('[UserNotification] Reject warning:', err?.message));

    await AuditService.log({
      actorId: adminId,
      action: 'ADMIN_DOMAIN_REQUEST_REJECTED',
      targetUserId: req.userId,
      targetType: 'DOMAIN_REQUEST',
      targetId: req.id,
      metadata: { domain: req.domain, reason: note }
    });
  }
}
