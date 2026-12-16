import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Role, UserStatus, prisma } from '../../db';
import { PermissionName } from '../../types';
import { authenticate, requireRole, requirePermission, requireReAuth } from '../rbac/guards';
import { AuditService } from '../audit/audit.service';
import { AccountsService } from '../accounts/accounts.service';
import { AdminHostingerService } from './admin-hostinger.service';
import { DomainAssignmentService } from './domain-assignment.service';
import { DomainRequestService } from './domain-request.service';
import { AdminNotificationService } from './admin-notification.service';

const router = Router();

// Health check
router.get('/health', authenticate, requireRole(Role.SUPER_ADMIN, Role.ADMIN), (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Admin health status: OK',
    adminRole: req.user?.role
  });
});

// Email Provisioning & DNS Management Endpoints
router.get(
  '/mail-requests',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const statusFilter = req.query.status as string;
      const requests = await AccountsService.adminListRequests(statusFilter);
      res.status(200).json({ success: true, data: requests });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/mail-requests/:id/provision',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const account = await AccountsService.adminProvisionRequest(req.user!.id, req.params.id, req.body);
      res.status(200).json({
        success: true,
        message: `Email account ${account.email} provisioned, DNS verified, and activated successfully!`,
        data: account
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/mail-requests/:id/reject',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const { reason } = req.body;
      const account = await AccountsService.adminRejectRequest(req.user!.id, req.params.id, reason);
      res.status(200).json({
        success: true,
        message: 'Email request has been declined.',
        data: account
      });
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  '/users/:id/storage',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const { storageQuotaBytes } = req.body;
      if (!storageQuotaBytes) {
        res.status(400).json({ success: false, error: 'storageQuotaBytes is required' });
        return;
      }
      const updated = await AccountsService.adminUpdateUserStorage(req.user!.id, req.params.id, storageQuotaBytes);
      res.status(200).json({
        success: true,
        message: `User storage quota updated to ${(Number(storageQuotaBytes) / (1024 * 1024 * 1024)).toFixed(1)} GB`,
        data: updated
      });
    } catch (error) {
      next(error);
    }
  }
);

// List all registered users for admin management
router.get(
  '/users',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (_req, res, next) => {
    try {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          storageQuotaBytes: true,
          createdAt: true,
          _count: {
            select: { emailAccounts: true }
          },
          domainAssignments: {
            select: { id: true, domain: true },
            orderBy: { domain: 'asc' }
          }
        },
        orderBy: { createdAt: 'desc' }
      });

      res.status(200).json({
        success: true,
        data: users.map((u) => ({
          ...u,
          storageQuotaBytes: u.storageQuotaBytes.toString()
        }))
      });
    } catch (error) {
      next(error);
    }
  }
);

// ---- Hostinger mailboxes overview & domain assignments ----
const adminOnly = [authenticate, requireRole(Role.SUPER_ADMIN, Role.ADMIN)];

router.get('/hostinger/domains', ...adminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await AdminHostingerService.getCachedDomains() });
  } catch (error) {
    next(error);
  }
});

router.post('/hostinger/sync-domains', ...adminOnly, async (req, res, next) => {
  try {
    const data = await AdminHostingerService.syncDomains(req.user!.id);
    const linkedMsg = data.linkedMailboxes ? ` · ${data.linkedMailboxes} mailboxes linked to assigned users` : '';
    const removedMsg = data.removedDomains?.length ? ` · ${data.removedDomains.length} cancelled domain(s) removed (${data.removedDomains.join(', ')})` : '';
    res.status(200).json({ success: true, message: `${data.domains.length} domains synced from Hostinger${linkedMsg}${removedMsg}`, data });
  } catch (error) {
    next(error);
  }
});

router.put('/users/:id/domains', ...adminOnly, async (req, res, next) => {
  try {
    const data = await DomainAssignmentService.setUserDomains(req.user!.id, req.params.id, req.body?.domains);
    const parts = [
      data.added.length ? `${data.added.length} domain(s) added` : '',
      data.removed.length ? `${data.removed.length} removed` : '',
      data.linkedMailboxes ? `${data.linkedMailboxes} mailbox(es) linked from Hostinger` : '',
      data.unlinkedMailboxes ? `${data.unlinkedMailboxes} mailbox(es) unlinked` : ''
    ].filter(Boolean);
    const warn = data.linkErrors.length ? ` — Hostinger warning: ${data.linkErrors.join('; ')}` : '';
    res.status(200).json({
      success: true,
      message: (parts.length ? `Updated: ${parts.join(', ')}` : 'No changes') + warn,
      data
    });
  } catch (error) {
    next(error);
  }
});

// Admin creates a client-portal user, optionally assigning domains right
// away. Assigned domains are fully the user's to use: they can create
// mailboxes on them themselves from the client portal.
router.post('/users', ...adminOnly, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const domains = Array.isArray(req.body?.domains) ? req.body.domains : [];

    if (!name) {
      res.status(400).json({ success: false, error: 'Name is required' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, error: 'A valid email address is required' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email address already exists' });
      return;
    }

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        name,
        role: Role.USER,
        status: UserStatus.ACTIVE,
        maxAccounts: 5,
        dailySendLimit: 500,
        storageQuotaBytes: BigInt(10737418240)
      },
      select: { id: true, name: true, email: true, role: true, createdAt: true }
    });

    let assigned: string[] = [];
    let assignWarning = '';
    if (domains.length) {
      try {
        const result = await DomainAssignmentService.setUserDomains(req.user!.id, user.id, domains);
        assigned = result.added;
        if (result.linkErrors.length) assignWarning = ` — Hostinger warning: ${result.linkErrors.join('; ')}`;
      } catch (err: any) {
        assignWarning = ` — user created, but domains could not be assigned: ${err.message}`;
      }
    }

    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_USER_CREATED',
      targetUserId: user.id,
      targetType: 'USER',
      targetId: user.id,
      metadata: { email: user.email, assignedDomains: assigned },
      req
    });

    res.status(201).json({
      success: true,
      message: `User ${user.email} created${assigned.length ? ` with ${assigned.length} domain(s) assigned` : ''}${assignWarning}`,
      data: { ...user, assignedDomains: assigned }
    });
  } catch (error) {
    next(error);
  }
});

// Admin resets a user's password and signs out their existing sessions.
// Only a super admin may reset another admin's password.
router.post('/users/:id/reset-password', ...adminOnly, async (req, res, next) => {
  try {
    const password = String(req.body?.password || '');
    if (password.length < 8) {
      res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
      return;
    }
    const target = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, email: true, role: true }
    });
    if (!target) {
      res.status(404).json({ success: false, error: 'User not found' });
      return;
    }
    if (target.role !== Role.USER && req.user!.role !== Role.SUPER_ADMIN) {
      res.status(403).json({ success: false, error: 'Only a super admin can reset an admin password' });
      return;
    }

    await prisma.user.update({
      where: { id: target.id },
      data: { passwordHash: await bcrypt.hash(password, 12) }
    });
    await prisma.session.deleteMany({ where: { userId: target.id } });

    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_USER_PASSWORD_RESET',
      targetUserId: target.id,
      targetType: 'USER',
      targetId: target.id,
      metadata: { email: target.email },
      req
    });

    res.status(200).json({
      success: true,
      message: `Password reset for ${target.email}. Their existing sessions were signed out.`
    });
  } catch (error) {
    next(error);
  }
});

router.get('/hostinger/mailboxes', ...adminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await AdminHostingerService.getOverview() });
  } catch (error) {
    next(error);
  }
});

router.post('/hostinger/mailboxes/assign', ...adminOnly, async (req, res, next) => {
  try {
    const data = await AdminHostingerService.assignMailbox(req.user!.id, req.body);
    res.status(201).json({ success: true, message: `${data.email} assigned successfully`, data });
  } catch (error) {
    next(error);
  }
});

router.delete('/hostinger/linked-accounts/:accountId', ...adminOnly, async (req, res, next) => {
  try {
    await AdminHostingerService.unlinkMailbox(req.user!.id, req.params.accountId);
    res.status(200).json({ success: true, message: 'Mailbox removed from user dashboard' });
  } catch (error) {
    next(error);
  }
});

// ---- Domain requests (users asking to use a new domain) ----
router.get('/domain-requests', ...adminOnly, async (req, res, next) => {
  try {
    const [data, pending, deleted] = await Promise.all([
      DomainRequestService.list(req.query.status as string | undefined),
      DomainRequestService.pendingCount(),
      DomainRequestService.deletedCount()
    ]);
    res.status(200).json({ success: true, data, meta: { pending, deleted } });
  } catch (error) {
    next(error);
  }
});

router.post('/domain-requests/:id/approve', ...adminOnly, async (req, res, next) => {
  try {
    const r = await DomainRequestService.approve(req.user!.id, req.params.id, req.body?.adminNote);
    const parts = [`${r.domain} approved for ${r.userEmail}`];
    if (r.createdMailboxes) parts.push(`${r.createdMailboxes} mailbox(es) created on Hostinger`);
    if (r.linkedMailboxes) parts.push(`${r.linkedMailboxes} existing mailbox(es) linked`);
    res.status(200).json({ success: true, message: parts.join(' · '), data: r });
  } catch (error) {
    next(error);
  }
});

router.post('/domain-requests/:id/add-to-hostinger', ...adminOnly, async (req, res, next) => {
  try {
    const r = await DomainRequestService.addToHostinger(req.user!.id, req.params.id);
    res.status(200).json({ success: true, message: r.message, data: r });
  } catch (error) {
    next(error);
  }
});

router.get('/domain-requests/:id/hostinger-setup-status', ...adminOnly, async (req, res, next) => {
  try {
    const r = await DomainRequestService.hostingerSetupStatus(req.params.id);
    res.status(200).json({ success: true, data: r });
  } catch (error) {
    next(error);
  }
});

/* TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable
router.get('/domain-requests/:id/transfer-status', ...adminOnly, async (req, res, next) => {
  try {
    const r = await DomainRequestService.transferStatus(req.params.id);
    res.status(200).json({ success: true, data: r });
  } catch (error) {
    next(error);
  }
});
*/

router.post('/domain-requests/:id/reject', ...adminOnly, async (req, res, next) => {
  try {
    await DomainRequestService.reject(req.user!.id, req.params.id, req.body?.reason);
    res.status(200).json({ success: true, message: 'Domain request rejected' });
  } catch (error) {
    next(error);
  }
});

router.post('/domain-requests/:id/send-dns', ...adminOnly, async (req, res, next) => {
  try {
    const reqRow = await prisma.domainRequest.findUnique({
      where: { id: req.params.id },
      include: { user: { select: { id: true, email: true } } }
    });
    if (!reqRow) {
      res.status(404).json({ success: false, error: 'Domain request not found' });
      return;
    }

    const result = await AdminNotificationService.sendDomainDnsToClient({
      adminId: req.user!.id,
      domain: reqRow.domain,
      clientEmail: req.body?.clientEmail || reqRow.user.email,
      clientUserId: reqRow.user.id,
      requestId: reqRow.id,
      verificationTxt: req.body?.verificationTxt,
      verificationHost: req.body?.verificationHost,
      records: req.body?.records,
      adminNote: req.body?.adminNote,
      sendEmail: req.body?.sendEmail !== false
    });

    const msg = result.emailSent
      ? `DNS records published to client dashboard & website notifications + emailed to ${result.sentToEmail}`
      : `DNS records published to client dashboard & website notifications${result.emailError ? ` (Email not sent: ${result.emailError})` : ''}`;

    res.status(200).json({ success: true, message: msg, data: result });
  } catch (error) {
    next(error);
  }
});

router.get('/domains/:domain/dns', ...adminOnly, async (req, res, next) => {
  try {
    const data = await AdminNotificationService.getDomainDnsOverride(req.params.domain);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.post('/domains/:domain/send-dns', ...adminOnly, async (req, res, next) => {
  try {
    const result = await AdminNotificationService.sendDomainDnsToClient({
      adminId: req.user!.id,
      domain: req.params.domain,
      clientEmail: req.body?.clientEmail,
      clientUserId: req.body?.clientUserId,
      verificationTxt: req.body?.verificationTxt,
      verificationHost: req.body?.verificationHost,
      records: req.body?.records,
      adminNote: req.body?.adminNote,
      sendEmail: req.body?.sendEmail !== false
    });
    res.status(200).json({
      success: true,
      message: result.emailSent
        ? `DNS records saved & emailed to ${result.sentToEmail}`
        : `DNS records saved for ${req.params.domain}`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.get('/domain-assignments', ...adminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await DomainAssignmentService.listAll() });
  } catch (error) {
    next(error);
  }
});

router.post('/domain-assignments', ...adminOnly, async (req, res, next) => {
  try {
    const { userId, domain } = req.body || {};
    if (!userId || !domain) {
      res.status(400).json({ success: false, error: 'userId and domain are required' });
      return;
    }
    const data = await DomainAssignmentService.assign(req.user!.id, userId, domain);
    const linked = data.linkedMailboxes ? ` · ${data.linkedMailboxes} mailbox(es) linked from Hostinger` : '';
    res.status(201).json({ success: true, message: `${data.domain} assigned to ${data.user.email}${linked}`, data });
  } catch (error) {
    next(error);
  }
});

router.delete('/domain-assignments/:id', ...adminOnly, async (req, res, next) => {
  try {
    await DomainAssignmentService.unassign(req.user!.id, req.params.id);
    res.status(200).json({ success: true, message: 'Domain assignment removed' });
  } catch (error) {
    next(error);
  }
});

// ---- Admin Notifications & Email Alert Configuration ----
router.get('/notifications', ...adminOnly, async (_req, res, next) => {
  try {
    const [list, pendingDomainRequests, config] = await Promise.all([
      AdminNotificationService.listNotifications(),
      DomainRequestService.pendingCount(),
      AdminNotificationService.getPublicConfig()
    ]);
    res.status(200).json({
      success: true,
      data: {
        ...list,
        pendingDomainRequests,
        config
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/notifications/:id/read', ...adminOnly, async (req, res, next) => {
  try {
    const data = await AdminNotificationService.markRead(req.params.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.post('/notifications/read-all', ...adminOnly, async (_req, res, next) => {
  try {
    const data = await AdminNotificationService.markAllRead();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.get('/notifications/config', ...adminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await AdminNotificationService.getPublicConfig() });
  } catch (error) {
    next(error);
  }
});

router.put('/notifications/config', ...adminOnly, async (req, res, next) => {
  try {
    const data = await AdminNotificationService.saveConfig(req.user!.id, req.body || {});
    res.status(200).json({ success: true, message: 'Admin notification email settings saved', data });
  } catch (error) {
    next(error);
  }
});

router.post('/notifications/test-email', ...adminOnly, async (req, res, next) => {
  try {
    const result = await AdminNotificationService.sendTestEmail(req.body?.recipient);
    if (!result.sent) {
      res.status(400).json({
        success: false,
        error: result.error || 'Could not dispatch test email.',
        data: result
      });
      return;
    }
    res.status(200).json({
      success: true,
      message: `Test alert email sent to ${result.recipients.join(', ')}`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.get('/stats', authenticate, requirePermission(PermissionName.AUDIT_LOGS_READ), (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Audit logs permission verified'
  });
});

router.post(
  '/users/test-destructive-action',
  authenticate,
  requirePermission(PermissionName.USERS_DELETE),
  requireReAuth,
  async (req, res) => {
    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_DESTRUCTIVE_ACTION_EXECUTED',
      targetType: 'TEST',
      targetId: 'verification_target_123',
      metadata: { initiatedBy: req.user?.email },
      req
    });

    res.status(200).json({
      success: true,
      message: 'Destructive action verified and successfully authorized with re-authentication'
    });
  }
);

export const adminRoutes = router;
