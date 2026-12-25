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
import { SuperSettingsService } from './super-settings.service';
import { BackupService } from './backup.service';
import { CronService } from './cron.service';
import { PusherService } from './pusher.service';
import { AuthService } from '../auth/auth.service';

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
      const quotaBytes = Number(storageQuotaBytes);
      if (!Number.isFinite(quotaBytes) || quotaBytes < 1024) {
        res.status(400).json({ success: false, error: 'storageQuotaBytes must be at least 1024 (1 KB)' });
        return;
      }
      const updated = await AccountsService.adminUpdateUserStorage(req.user!.id, req.params.id, Math.round(quotaBytes));
      res.status(200).json({
        success: true,
        message: `Business storage for ${updated.businessName || updated.name || updated.email} updated to ${(quotaBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`,
        data: updated
      });
    } catch (error: any) {
      if (error?.statusCode) { res.status(error.statusCode).json({ success: false, error: error.message }); return; }
      next(error);
    }
  }
);

// Shared enrichment for All Users and All Businesses lists.
const listEnrichedUsers = async (where: Record<string, unknown> = {}) => {
  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      parentId: true,
      isBusiness: true,
      businessName: true,
      ownerPhone: true,
      businessPhone: true,
      createdById: true,
      createdByLabel: true,
      businessAddress: true,
      businessCity: true,
      businessCountry: true,
      businessWebsite: true,
      storageQuotaBytes: true,
      createdAt: true,
      _count: {
        select: { emailAccounts: true, subUsers: true }
      },
      emailAccounts: { select: { storageUsedBytes: true } },
      userPackages: {
        where: { status: 'ACTIVE' },
        orderBy: { startedAt: 'desc' },
        take: 1,
        select: {
          id: true,
          startedAt: true,
          expiresAt: true,
          couponCode: true,
          discountPercent: true,
          package: { select: { id: true, name: true, storageGB: true } }
        }
      },
      domainAssignments: {
        select: { id: true, domain: true },
        orderBy: { domain: 'asc' }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  return users.map((u) => {
    const { emailAccounts, userPackages, ...rest } = u;
    const current = userPackages[0] || null;
    return {
      ...rest,
      // Display value for the Created By column; null = legacy row whose
      // creator is unknown (frontend shows "—", never a guess).
      createdBy: u.createdByLabel || null,
      storageQuotaBytes: u.storageQuotaBytes.toString(),
      storageUsedBytes: emailAccounts
        .reduce((sum, a) => sum + BigInt(a.storageUsedBytes || 0), BigInt(0))
        .toString(),
      subUsersCount: u._count.subUsers,
      currentPackage: current
        ? {
            id: current.id,
            packageId: current.package.id,
            name: current.package.name,
            storageGB: current.package.storageGB,
            startedAt: current.startedAt,
            expiresAt: current.expiresAt,
            couponCode: current.couponCode,
            discountPercent: current.discountPercent
          }
        : null
    };
  });
};

// List all registered users for admin management
router.get(
  '/users',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (_req, res, next) => {
    try {
      res.status(200).json({ success: true, data: await listEnrichedUsers() });
    } catch (error) {
      next(error);
    }
  }
);

// All Businesses: every top-level USER account is a business account
// (registered as a business or added by admin). Legacy top-level users
// created before business fields existed are included too — they are
// businesses, just without isBusiness/businessName filled in yet.
// Sub-users and admins are not businesses.
router.get(
  '/businesses',
  authenticate,
  requireRole(Role.SUPER_ADMIN, Role.ADMIN),
  async (_req, res, next) => {
    try {
      const data = await listEnrichedUsers({ parentId: null, role: Role.USER });
      res.status(200).json({ success: true, data });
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
        // A top-level account is a business account; details can be
        // filled in later from All Businesses / the profile page.
        isBusiness: true,
        businessName: name,
        createdById: req.user!.id,
        createdByLabel: req.user!.name || req.user!.email,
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

// ---- Businesses (top-level USER accounts) ----

const BUSINESS_FIELD_LIMITS: Record<string, number> = {
  businessName: 160,
  ownerPhone: 40,
  // Business contact numbers — may hold several, comma-separated.
  businessPhone: 120,
  businessAddress: 300,
  businessCity: 100,
  businessCountry: 100,
  businessWebsite: 300
};

// Parse business detail fields; only present keys are returned so PATCH
// can update a subset. Empty string clears an optional field.
const parseBusinessFields = (body: any, requireBusinessName: boolean) => {
  const data: Record<string, string | null> = {};
  for (const field of Object.keys(BUSINESS_FIELD_LIMITS)) {
    if (body?.[field] === undefined) continue;
    const value = String(body[field] || '').trim();
    if (value.length > BUSINESS_FIELD_LIMITS[field]) {
      return { error: `${field} is too long (max ${BUSINESS_FIELD_LIMITS[field]} characters)` };
    }
    data[field] = value || null;
  }
  if (requireBusinessName && (!data.businessName || data.businessName.length < 2)) {
    return { error: 'Business name is required (at least 2 characters)' };
  }
  if (data.businessName && data.businessName.length < 2) {
    return { error: 'Business name must be at least 2 characters' };
  }
  return { data };
};

// Admin adds a business: creates the top-level business account (contact
// person name + login email/password set by admin), optionally assigns
// domains and a package right away.
router.post('/businesses', ...adminOnly, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const domains = Array.isArray(req.body?.domains) ? req.body.domains : [];
    const packageId = String(req.body?.packageId || '').trim();
    const couponCode = String(req.body?.couponCode || '');
    // Optional initial business storage; a selected package's storage wins
    // (assignPackageToUser overwrites the quota with the package size).
    const initialStorageRaw = req.body?.storageQuotaBytes;
    const initialStorageBytes =
      initialStorageRaw === undefined || initialStorageRaw === null || initialStorageRaw === ''
        ? null
        : Number(initialStorageRaw);
    if (initialStorageBytes !== null && (!Number.isFinite(initialStorageBytes) || initialStorageBytes < 1024)) {
      res.status(400).json({ success: false, error: 'storageQuotaBytes must be at least 1024 (1 KB)' });
      return;
    }

    const parsed = parseBusinessFields(req.body, true);
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    if (!name) { res.status(400).json({ success: false, error: 'Contact person name is required' }); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, error: 'A valid email address is required' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
      return;
    }
    // Validate the package before creating anything, so a bad package
    // does not leave a half-set-up business behind.
    if (packageId) {
      const pkg = await prisma.package.findUnique({ where: { id: packageId }, select: { id: true, name: true, isActive: true, onlyForUsers: true } });
      if (!pkg) { res.status(404).json({ success: false, error: 'Package not found' }); return; }
      if (!pkg.isActive) { res.status(400).json({ success: false, error: `Package "${pkg.name}" is inactive` }); return; }
      if (pkg.onlyForUsers) {
        const allowed = pkg.onlyForUsers.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
        if (allowed.length && !allowed.includes(email)) {
          res.status(409).json({ success: false, error: `Package "${pkg.name}" is only for specific users and ${email} is not one of them.` });
          return;
        }
      }
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      res.status(409).json({ success: false, error: 'An account with this email address already exists' });
      return;
    }

    const business = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        name,
        isBusiness: true,
        ...parsed.data,
        createdById: req.user!.id,
        createdByLabel: req.user!.name || req.user!.email,
        role: Role.USER,
        status: UserStatus.ACTIVE,
        maxAccounts: 5,
        dailySendLimit: 500,
        storageQuotaBytes: BigInt(Math.round(initialStorageBytes ?? 10737418240))
      },
      select: {
        id: true, name: true, email: true, role: true, isBusiness: true,
        storageQuotaBytes: true,
        businessName: true, ownerPhone: true, businessPhone: true, businessAddress: true,
        businessCity: true, businessCountry: true, businessWebsite: true,
        createdById: true, createdByLabel: true,
        createdAt: true
      }
    });

    const warnings: string[] = [];
    let assigned: string[] = [];
    // Package first, so its maxDomains limit is enforced when the
    // selected domains are assigned right after.
    let assignedPackage: string | null = null;
    if (packageId) {
      try {
        const { pkg } = await assignPackageToUser(req.user!.id, business, packageId, couponCode, req);
        assignedPackage = pkg.name;
      } catch (err: any) {
        warnings.push(`business created, but package could not be assigned: ${err.message}`);
      }
    }
    if (domains.length) {
      try {
        const result = await DomainAssignmentService.setUserDomains(req.user!.id, business.id, domains);
        assigned = result.added;
        if (result.linkErrors.length) warnings.push(`Hostinger warning: ${result.linkErrors.join('; ')}`);
      } catch (err: any) {
        warnings.push(`business created, but domains could not be assigned: ${err.message}`);
      }
    }

    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_BUSINESS_CREATED',
      targetUserId: business.id,
      targetType: 'USER',
      targetId: business.id,
      metadata: { email: business.email, businessName: business.businessName, assignedDomains: assigned, package: assignedPackage, initialStorageBytes: initialStorageBytes !== null ? Math.round(initialStorageBytes) : null },
      req
    });

    res.status(201).json({
      success: true,
      message:
        `Business "${business.businessName}" created (${business.email})` +
        (assigned.length ? ` with ${assigned.length} domain(s) assigned` : '') +
        (assignedPackage ? ` · package "${assignedPackage}" assigned` : '') +
        (warnings.length ? ` — ${warnings.join(' · ')}` : ''),
      data: { ...business, storageQuotaBytes: business.storageQuotaBytes.toString(), assignedDomains: assigned, assignedPackage, warnings }
    });
  } catch (error) {
    next(error);
  }
});

// Admin edits a business's details (business fields + contact name).
// Login email/password are not changed here (OTP flow / reset password).
router.patch('/businesses/:id', ...adminOnly, async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, email: true, role: true, parentId: true }
    });
    if (!target) { res.status(404).json({ success: false, error: 'Business not found' }); return; }
    if (target.role !== Role.USER || target.parentId) {
      res.status(400).json({ success: false, error: 'This account is not a top-level business account' });
      return;
    }
    const parsed = parseBusinessFields(req.body, false);
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    const data: Record<string, string | boolean | null> = { ...parsed.data, isBusiness: true };
    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (name.length < 2 || name.length > 80) {
        res.status(400).json({ success: false, error: 'Contact person name must be 2–80 characters' });
        return;
      }
      data.name = name;
    }
    const updated = await prisma.user.update({
      where: { id: target.id },
      data,
      select: {
        id: true, name: true, email: true, isBusiness: true,
        businessName: true, ownerPhone: true, businessPhone: true, businessAddress: true,
        businessCity: true, businessCountry: true, businessWebsite: true
      }
    });
    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_BUSINESS_UPDATED',
      targetUserId: target.id,
      targetType: 'USER',
      targetId: target.id,
      metadata: { email: target.email, businessName: updated.businessName },
      req
    });
    res.status(200).json({ success: true, message: `Business "${updated.businessName || updated.name}" updated`, data: updated });
  } catch (error) {
    next(error);
  }
});

// Admin deletes a business completely: the top-level account plus its
// sub-users, mailboxes, synced mails, domain assignments/requests,
// package subscriptions and sessions (all cascade). Audit-log and
// impersonation rows pointing at those users have no cascade, so they
// are cleaned first (same as backend/delete-all-users-keep-admin.cjs).
// Domains/mailboxes on Hostinger itself are NOT touched.
router.delete('/businesses/:id', ...adminOnly, async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, email: true, name: true, businessName: true, role: true, parentId: true }
    });
    if (!target) { res.status(404).json({ success: false, error: 'Business not found' }); return; }
    if (target.role !== Role.USER || target.parentId) {
      res.status(400).json({ success: false, error: 'This account is not a top-level business account' });
      return;
    }
    if (target.id === req.user!.id) {
      res.status(400).json({ success: false, error: 'You cannot delete your own account' });
      return;
    }

    const subUsers = await prisma.user.findMany({
      where: { parentId: target.id },
      select: { id: true }
    });
    const ids = [target.id, ...subUsers.map((u) => u.id)];
    const ip =
      req.headers['x-forwarded-for']?.toString().split(',')[0].trim() || req.socket.remoteAddress || null;

    await prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany({
        where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] }
      });
      await tx.impersonationSession.deleteMany({
        where: { OR: [{ adminId: { in: ids } }, { targetUserId: { in: ids } }] }
      });
      // Recorded before the delete, with targetUserId null so the row
      // itself survives the cascade (targetId keeps the business id).
      await tx.auditLog.create({
        data: {
          actorId: req.user!.id,
          action: 'ADMIN_BUSINESS_DELETED',
          targetUserId: null,
          targetType: 'USER',
          targetId: target.id,
          metadata: {
            email: target.email,
            businessName: target.businessName,
            ownerName: target.name,
            subUsersDeleted: subUsers.length
          },
          ip,
          userAgent: req.headers['user-agent'] || null
        }
      });
      await tx.user.delete({ where: { id: target.id } });
    });

    res.status(200).json({
      success: true,
      message: `Business "${target.businessName || target.name}" deleted (${target.email})${subUsers.length ? ` with ${subUsers.length} sub-user(s)` : ''}. Hostinger domains/mailboxes were not touched.`
    });
  } catch (error) {
    next(error);
  }
});


// View Business page (Super Admin > All Businesses > Manage): business
// details, package subscription history, owner + sub-users, domains.
// Real data only — fields with no source are simply not returned.
router.get('/businesses/:id/details', ...adminOnly, async (req, res, next) => {
  try {
    const business = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true, name: true, email: true, role: true, status: true, parentId: true,
        isBusiness: true, businessName: true, ownerPhone: true, businessPhone: true,
        businessAddress: true, businessCity: true, businessCountry: true,
        businessWebsite: true, createdById: true, createdByLabel: true,
        storageQuotaBytes: true, createdAt: true, lastLoginAt: true,
        _count: { select: { emailAccounts: true, subUsers: true } },
        emailAccounts: { select: { storageUsedBytes: true } },
        domainAssignments: { select: { id: true, domain: true, createdAt: true }, orderBy: { domain: 'asc' } }
      }
    });
    if (!business) { res.status(404).json({ success: false, error: 'Business not found' }); return; }
    if (business.role !== Role.USER || business.parentId) {
      res.status(400).json({ success: false, error: 'This account is not a top-level business account' });
      return;
    }

    const [subUsers, subscriptions, assignAudits] = await Promise.all([
      prisma.user.findMany({
        where: { parentId: business.id },
        select: {
          id: true, name: true, email: true, role: true, status: true,
          accessLevel: true, createdAt: true, lastLoginAt: true,
          inviteExpiresAt: true, inviteAcceptedAt: true, inviteDeclinedAt: true,
          domainAssignments: { select: { domain: true }, orderBy: { domain: 'asc' } }
        },
        orderBy: { createdAt: 'asc' }
      }),
      prisma.userPackage.findMany({
        where: { userId: business.id },
        orderBy: { startedAt: 'desc' },
        select: {
          id: true, status: true, couponCode: true, discountPercent: true,
          startedAt: true, expiresAt: true, createdAt: true,
          package: {
            select: {
              id: true, name: true, storageGB: true, price: true, currency: true,
              priceInterval: true, intervalCount: true, trialDays: true
            }
          }
        }
      }),
      // Who assigned each package (audit trail); matched by package name
      // + nearest time in the frontend is overkill — return raw list and
      // match server-side below by createdAt proximity.
      prisma.auditLog.findMany({
        where: { action: 'ADMIN_PACKAGE_ASSIGNED', targetUserId: business.id },
        select: { createdAt: true, metadata: true, actor: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50
      })
    ]);

    const { emailAccounts, ...businessRest } = business;
    res.status(200).json({
      success: true,
      data: {
        business: {
          ...businessRest,
          createdBy: business.createdByLabel || null,
          storageQuotaBytes: business.storageQuotaBytes.toString(),
          storageUsedBytes: emailAccounts
            .reduce((sum, a) => sum + BigInt(a.storageUsedBytes || 0), BigInt(0))
            .toString(),
          subUsersCount: business._count.subUsers,
          mailboxesCount: business._count.emailAccounts
        },
        subUsers,
        subscriptions: subscriptions.map((sub) => {
          const audit = assignAudits.find(
            (a) =>
              Math.abs(new Date(a.createdAt).getTime() - new Date(sub.createdAt).getTime()) < 5 * 60 * 1000 &&
              (a.metadata as any)?.package === sub.package.name
          );
          return {
            ...sub,
            trialEndsAt:
              sub.package.trialDays > 0
                ? new Date(new Date(sub.startedAt).getTime() + sub.package.trialDays * 24 * 60 * 60 * 1000)
                : null,
            paidVia: sub.couponCode
              ? `Coupon ${sub.couponCode}${sub.discountPercent ? ` (-${sub.discountPercent}%)` : ''}`
              : sub.package.price > 0
                ? 'Manual / Offline'
                : 'FREE',
            assignedBy: audit ? audit.actor.name || audit.actor.email : null
          };
        })
      }
    });
  } catch (error) {
    next(error);
  }
});


// Business activity logs: everything the owner + their users did, plus
// anything an admin did to/for this business (package/domain assign,
// password reset, Login as start/stop, and actions taken while logged
// in as them — those carry metadata.impersonatedBy, stamped by
// AuditService from the request context). Paginated + filterable.
router.get('/businesses/:id/logs', ...adminOnly, async (req, res, next) => {
  try {
    const business = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, role: true, parentId: true, name: true, email: true, businessName: true }
    });
    if (!business) { res.status(404).json({ success: false, error: 'Business not found' }); return; }
    if (business.role !== Role.USER || business.parentId) {
      res.status(400).json({ success: false, error: 'This account is not a top-level business account' });
      return;
    }

    const subUsers = await prisma.user.findMany({
      where: { parentId: business.id },
      select: { id: true, name: true, email: true, accessLevel: true, status: true },
      orderBy: { createdAt: 'asc' }
    });
    const memberIds = [business.id, ...subUsers.map((u) => u.id)];

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize || '25'), 10) || 25));
    const userId = String(req.query.userId || '').trim();
    const search = String(req.query.search || '').trim();
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;

    const where: any = {
      OR: [{ actorId: { in: memberIds } }, { targetUserId: { in: memberIds } }]
    };
    if (userId && memberIds.includes(userId)) {
      where.OR = [{ actorId: userId }, { targetUserId: userId }];
    }
    if (search) {
      where.action = { contains: search.toUpperCase().replace(/\s+/g, '_') };
    }
    if ((from && !isNaN(from.getTime())) || (to && !isNaN(to.getTime()))) {
      where.createdAt = {};
      if (from && !isNaN(from.getTime())) where.createdAt.gte = from;
      if (to && !isNaN(to.getTime())) where.createdAt.lte = to;
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true, action: true, targetType: true, targetId: true,
          metadata: true, ip: true, createdAt: true,
          actor: { select: { id: true, name: true, email: true, role: true, parentId: true, accessLevel: true } },
          targetUser: { select: { id: true, name: true, email: true } }
        }
      })
    ]);

    res.status(200).json({
      success: true,
      data: {
        business: { id: business.id, name: business.businessName || business.name, email: business.email },
        users: [
          { id: business.id, name: business.name, email: business.email, roleLabel: 'Owner' },
          ...subUsers.map((u) => ({
            id: u.id, name: u.name, email: u.email,
            roleLabel: u.accessLevel === 'READ_ONLY' ? 'Read-only' : u.accessLevel === 'EDIT' ? 'Edit' : 'Admin'
          }))
        ],
        logs: logs.map((log) => {
          const meta = (log.metadata || {}) as Record<string, any>;
          const impersonatedBy = meta.impersonatedBy || null;
          const { impersonatedBy: _drop, ...restMeta } = meta;
          return {
            id: log.id,
            action: log.action,
            targetType: log.targetType,
            targetId: log.targetId,
            metadata: restMeta,
            ip: log.ip,
            createdAt: log.createdAt,
            actor: log.actor,
            targetUser: log.targetUser,
            impersonatedBy
          };
        }),
        pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
      }
    });
  } catch (error) {
    next(error);
  }
});

// Login as a specific user of a business (owner or sub-user) from the
// View Business page. Same impersonation session/banner/audit as Manage.
router.post('/businesses/:id/users/:userId/impersonate', ...adminOnly, async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({
      where: { id: req.params.userId },
      select: { id: true, parentId: true, name: true, email: true }
    });
    if (!target || (target.id !== req.params.id && target.parentId !== req.params.id)) {
      res.status(404).json({ success: false, error: 'User not found in this business' });
      return;
    }
    const result = await AuthService.startImpersonation(req.user!, target.id, req);
    res.status(200).json({
      success: true,
      message: `Entering ${result.user.name} (${result.user.email}) panel`,
      data: result
    });
  } catch (error: any) {
    if (error?.statusCode) { res.status(error.statusCode).json({ success: false, error: error.message }); return; }
    next(error);
  }
});

// Admin "Manage" → enter the business owner's panel (impersonation).
// Returns a 2h portal session for the business user; the frontend swaps
// tokens, shows a persistent banner, and restores the admin session on
// "Back to Admin". Audit-logged start/stop (ADMIN_IMPERSONATION_*).
router.post('/businesses/:id/impersonate', ...adminOnly, async (req, res, next) => {
  try {
    const result = await AuthService.startImpersonation(req.user!, req.params.id, req);
    res.status(200).json({
      success: true,
      message: `Entering ${result.user.businessName || result.user.name} panel`,
      data: result
    });
  } catch (error: any) {
    if (error?.statusCode) { res.status(error.statusCode).json({ success: false, error: error.message }); return; }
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

// ---- Super Admin Settings sections (reference layout) ----
const superAdminOnly = [authenticate, requireRole(Role.SUPER_ADMIN)];

router.get('/super-settings/:section', ...superAdminOnly, async (req, res, next) => {
  try {
    if (!SuperSettingsService.isSection(req.params.section)) {
      res.status(404).json({ success: false, error: 'Unknown settings section' });
      return;
    }
    res.status(200).json({ success: true, data: await SuperSettingsService.getSection(req.params.section) });
  } catch (error) {
    next(error);
  }
});

router.put('/super-settings/:section', ...superAdminOnly, async (req, res, next) => {
  try {
    if (!SuperSettingsService.isSection(req.params.section)) {
      res.status(404).json({ success: false, error: 'Unknown settings section' });
      return;
    }
    const data = await SuperSettingsService.saveSection(req.user!.id, req.params.section, req.body || {});
    await AuditService.log({
      actorId: req.user!.id,
      action: 'SUPER_SETTINGS_UPDATED',
      targetType: 'SYSTEM_SETTING',
      targetId: req.params.section,
      metadata: { section: req.params.section }
    }).catch(() => {});
    res.status(200).json({ success: true, message: 'Settings saved', data });
  } catch (error) {
    next(error);
  }
});

// ---- Backup (real data-export files, super admin only) ----
router.get('/backups', ...superAdminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: BackupService.listBackups() });
  } catch (error) { next(error); }
});

router.post('/backups/run', ...superAdminOnly, async (req, res, next) => {
  try {
    const backup = await BackupService.createBackup('manual');
    await AuditService.log({ actorId: req.user!.id, action: 'BACKUP_CREATED', targetType: 'BACKUP', targetId: backup.name, metadata: { sizeBytes: backup.sizeBytes } }).catch(() => {});
    res.status(201).json({ success: true, message: `Backup created: ${backup.name}`, data: backup });
  } catch (error) { next(error); }
});

router.get('/backups/:name/download', ...superAdminOnly, async (req, res, next) => {
  try {
    res.download(BackupService.backupPath(req.params.name), req.params.name);
  } catch (error: any) {
    res.status(404).json({ success: false, error: error.message || 'Backup not found' });
  }
});

router.post('/backups/upload', ...superAdminOnly, async (req, res, next) => {
  try {
    const backup = BackupService.uploadBackup(String(req.body?.filename || ''), String(req.body?.content || ''));
    await AuditService.log({ actorId: req.user!.id, action: 'BACKUP_UPLOADED', targetType: 'BACKUP', targetId: backup.name, metadata: { counts: backup.counts } }).catch(() => {});
    res.status(201).json({ success: true, message: `Backup uploaded: ${backup.name}`, data: backup });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || 'Backup upload failed' });
  }
});

router.post('/backups/:name/restore', ...superAdminOnly, async (req, res, next) => {
  try {
    if (req.body?.confirm !== 'RESTORE') {
      res.status(400).json({ success: false, error: 'Type RESTORE to confirm restore' });
      return;
    }
    const result = await BackupService.restoreBackup(req.params.name, req.user!.id);
    await AuditService.log({ actorId: req.user!.id, action: 'BACKUP_RESTORED', targetType: 'BACKUP', targetId: req.params.name, metadata: { report: result.report, safetyBackup: result.safetyBackup } }).catch(() => {});
    res.status(200).json({ success: true, message: 'Backup restored (merge/upsert, existing data not wiped)', data: result });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || 'Restore failed' });
  }
});

router.delete('/backups/:name', ...superAdminOnly, async (req, res, next) => {
  try {
    BackupService.deleteBackup(req.params.name);
    res.status(200).json({ success: true, message: 'Backup deleted' });
  } catch (error: any) {
    res.status(404).json({ success: false, error: error.message || 'Backup not found' });
  }
});

// ---- Cron jobs (built-in scheduler status + manual run) ----
router.get('/cron/status', ...superAdminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await CronService.getStatus() });
  } catch (error) { next(error); }
});

router.post('/cron/run/:job', ...superAdminOnly, async (req, res, next) => {
  try {
    const job = req.params.job;
    if (!['mailSync', 'packageExpiry', 'autoBackup'].includes(job)) {
      res.status(404).json({ success: false, error: 'Unknown cron job' });
      return;
    }
    const result = await CronService.runNow(job as any);
    res.status(200).json({ success: true, message: result, data: await CronService.getStatus() });
  } catch (error) { next(error); }
});

// ---- Pusher (real-time admin notifications) ----
router.get('/pusher-config', ...adminOnly, async (_req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await PusherService.getPublicConfig() });
  } catch (error) { next(error); }
});

router.post('/pusher/test', ...superAdminOnly, async (_req, res) => {
  const result = await PusherService.trigger('test-event', {
    title: 'Pusher test',
    message: 'Pusher is working — this is a test notification.',
    at: new Date().toISOString()
  });
  if (!result.sent) {
    res.status(400).json({ success: false, error: result.error || 'Pusher test failed' });
    return;
  }
  res.status(200).json({ success: true, message: 'Test event sent — check the admin panel toast' });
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


// ---- Super Admin: Packages / Subscriptions / Coupons / Communicator ----

const PACKAGE_MODULE_KEYS = ['dnsManager', 'subUsers', 'forwarders', 'communicator'] as const;

const parsePackageInput = (body: any) => {
  const name = String(body?.name || '').trim();
  const description = String(body?.description || '').trim() || null;
  const storageGB = Number(body?.storageGB);
  const price = Number(body?.price ?? 0);
  const currency = String(body?.currency || 'AED').trim().toUpperCase().slice(0, 8) || 'AED';
  const priceInterval = ['days', 'months', 'years'].includes(String(body?.priceInterval || '').toLowerCase())
    ? String(body.priceInterval).toLowerCase()
    : 'months';
  const intervalCount = Math.floor(Number(body?.intervalCount ?? 1));
  const trialDays = Math.floor(Number(body?.trialDays ?? 0));
  const sortOrder = Math.floor(Number(body?.sortOrder ?? 1));
  const maxDomains = Math.floor(Number(body?.maxDomains ?? 0));
  const maxSubUsers = Math.floor(Number(body?.maxSubUsers ?? 0));
  const mailboxesPerDomain = Math.floor(Number(body?.mailboxesPerDomain ?? 100));
  const onlyForUsers = String(body?.onlyForUsers || '')
    .split(',')
    .map((e: string) => e.trim().toLowerCase())
    .filter(Boolean)
    .join(', ') || null;
  const rawModules = body?.modules && typeof body.modules === 'object' ? body.modules : {};
  const modules: Record<string, boolean> = {};
  for (const key of PACKAGE_MODULE_KEYS) modules[key] = rawModules[key] !== false;
  // durationDays kept in sync for older displays: interval length in days.
  const durationDays =
    priceInterval === 'years' ? intervalCount * 365 : priceInterval === 'months' ? intervalCount * 30 : intervalCount;
  if (!name) return { error: 'Package name is required' };
  if (!Number.isFinite(storageGB) || storageGB * 1024 * 1024 * 1024 < 1024) return { error: 'Storage must be at least 1 KB' };
  if (!Number.isFinite(price) || price < 0) return { error: 'Price cannot be negative' };
  if (!Number.isFinite(intervalCount) || intervalCount <= 0) return { error: 'Interval must be greater than 0' };
  if (!Number.isFinite(trialDays) || trialDays < 0) return { error: 'Trial days cannot be negative' };
  if (!Number.isFinite(sortOrder) || sortOrder < 0) return { error: 'Sort order cannot be negative' };
  if (!Number.isFinite(maxDomains) || maxDomains < 0) return { error: 'Number of domains cannot be negative (0 = infinite)' };
  if (!Number.isFinite(maxSubUsers) || maxSubUsers < 0) return { error: 'Number of sub-users cannot be negative (0 = infinite)' };
  if (!Number.isFinite(mailboxesPerDomain) || mailboxesPerDomain < 0) return { error: 'Mailboxes per domain cannot be negative (0 = infinite)' };
  return {
    data: {
      name,
      description,
      storageGB,
      price,
      currency,
      durationDays,
      maxDomains,
      maxSubUsers,
      mailboxesPerDomain,
      priceInterval,
      intervalCount,
      trialDays,
      sortOrder,
      isPrivate: body?.isPrivate === true,
      customSubscriptionLink: body?.customSubscriptionLink === true,
      oneTimeOnly: body?.oneTimeOnly === true,
      isPopular: body?.isPopular === true,
      modules,
      onlyForUsers,
      isActive: body?.isActive !== false
    }
  };
};

router.get('/packages', ...adminOnly, async (_req, res, next) => {
  try {
    const packages = await prisma.package.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { subscriptions: true } } }
    });
    res.status(200).json({ success: true, data: packages });
  } catch (error) { next(error); }
});

router.post('/packages', ...adminOnly, async (req, res, next) => {
  try {
    const parsed = parsePackageInput(req.body);
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    const pkg = await prisma.package.create({ data: parsed.data! });
    await AuditService.log({ actorId: req.user!.id, action: 'ADMIN_PACKAGE_CREATED', targetType: 'PACKAGE', targetId: pkg.id, metadata: { name: pkg.name, storageGB: pkg.storageGB }, req });
    res.status(201).json({ success: true, message: `Package "${pkg.name}" created`, data: pkg });
  } catch (error) { next(error); }
});

router.patch('/packages/:id', ...adminOnly, async (req, res, next) => {
  try {
    const existing = await prisma.package.findUnique({ where: { id: req.params.id } });
    if (!existing) { res.status(404).json({ success: false, error: 'Package not found' }); return; }
    // Allow activate/deactivate alone without resending every field.
    const parsed = parsePackageInput({ ...existing, ...req.body });
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    const pkg = await prisma.package.update({ where: { id: existing.id }, data: parsed.data! });
    res.status(200).json({ success: true, message: `Package "${pkg.name}" updated`, data: pkg });
  } catch (error) { next(error); }
});

router.delete('/packages/:id', ...adminOnly, async (req, res, next) => {
  try {
    const existing = await prisma.package.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { subscriptions: true } } }
    });
    if (!existing) { res.status(404).json({ success: false, error: 'Package not found' }); return; }
    if (existing._count.subscriptions > 0) {
      res.status(409).json({
        success: false,
        error: `Cannot delete "${existing.name}": ${existing._count.subscriptions} subscription(s) use it. Deactivate it instead.`
      });
      return;
    }
    await prisma.package.delete({ where: { id: existing.id } });
    res.status(200).json({ success: true, message: `Package "${existing.name}" deleted` });
  } catch (error) { next(error); }
});

router.get('/subscriptions', ...adminOnly, async (_req, res, next) => {
  try {
    const subs = await prisma.userPackage.findMany({
      orderBy: { startedAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        package: { select: { id: true, name: true, storageGB: true, price: true, currency: true } }
      }
    });
    res.status(200).json({ success: true, data: subs });
  } catch (error) { next(error); }
});

// Assign a package to a business: sets the business storage quota to the package size.
// Coupon (optional) is validated and consumed; discount is recorded only
// (no payment gateway — admin collects payment manually). Shared by the
// assign-package route and Add Business (optional package on create).
const assignPackageToUser = async (
  actorId: string,
  target: { id: string; email: string },
  packageId: string,
  couponCodeRaw: string,
  req: any
) => {
  const fail = (statusCode: number, message: string): never => {
    throw Object.assign(new Error(message), { statusCode });
  };
  const couponCode = String(couponCodeRaw || '').trim().toUpperCase();
  const pkg = await prisma.package.findUnique({ where: { id: packageId } });
  if (!pkg) fail(404, 'Package not found');
  if (!pkg!.isActive) fail(400, `Package "${pkg!.name}" is inactive`);
  if (pkg!.onlyForUsers) {
    const allowed = pkg!.onlyForUsers.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(target.email.toLowerCase())) {
      fail(409, `Package "${pkg!.name}" is only for specific users and ${target.email} is not one of them.`);
    }
  }
  if (pkg!.oneTimeOnly) {
    const previous = await prisma.userPackage.findFirst({ where: { userId: target.id, packageId: pkg!.id } });
    if (previous) {
      fail(409, `Package "${pkg!.name}" is a one-time only subscription and ${target.email} has already taken it.`);
    }
  }

  let coupon: { id: string; code: string; discountPercent: number } | null = null;
  if (couponCode) {
    const found = await prisma.coupon.findUnique({ where: { code: couponCode } });
    if (!found || !found.isActive) fail(400, 'Coupon is not valid or inactive');
    if (found!.expiresAt && found!.expiresAt < new Date()) fail(400, 'Coupon has expired');
    if (found!.maxUses !== null && found!.usedCount >= found!.maxUses) fail(400, 'Coupon usage limit reached');
    coupon = found;
  }

  const expiresAt = new Date();
  if (pkg!.priceInterval === 'years') expiresAt.setFullYear(expiresAt.getFullYear() + pkg!.intervalCount);
  else if (pkg!.priceInterval === 'months') expiresAt.setMonth(expiresAt.getMonth() + pkg!.intervalCount);
  else expiresAt.setDate(expiresAt.getDate() + pkg!.intervalCount);
  if (pkg!.trialDays > 0) expiresAt.setDate(expiresAt.getDate() + pkg!.trialDays);
  const subscription = await prisma.$transaction(async (tx) => {
    // Previous active subscription is superseded by the new one.
    await tx.userPackage.updateMany({
      where: { userId: target.id, status: 'ACTIVE' },
      data: { status: 'CANCELLED' }
    });
    const sub = await tx.userPackage.create({
      data: {
        userId: target.id,
        packageId: pkg!.id,
        couponCode: coupon ? coupon.code : null,
        discountPercent: coupon ? coupon.discountPercent : null,
        expiresAt,
        status: 'ACTIVE'
      }
    });
    await tx.user.update({
      where: { id: target.id },
      data: { storageQuotaBytes: BigInt(Math.round(pkg!.storageGB * 1024 * 1024 * 1024)) }
    });
    if (coupon) {
      await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
    }
    return sub;
  });

  await AuditService.log({
    actorId,
    action: 'ADMIN_PACKAGE_ASSIGNED',
    targetUserId: target.id,
    targetType: 'USER',
    targetId: target.id,
    metadata: { email: target.email, package: pkg!.name, storageGB: pkg!.storageGB, couponCode: coupon?.code || null, discountPercent: coupon?.discountPercent || null },
    req
  });

  return { subscription, pkg: pkg!, coupon };
};

router.post('/users/:id/package', ...adminOnly, async (req, res, next) => {
  try {
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, email: true, role: true, parentId: true } });
    if (!target) { res.status(404).json({ success: false, error: 'User not found' }); return; }
    // Packages carry the storage quota, so they belong to the business
    // account — sub-users share the business package/storage pool.
    if (target.parentId || target.role !== Role.USER) {
      res.status(400).json({ success: false, error: 'Storage is assigned to the business, not individual users. Assign the package to the business from All Businesses.' });
      return;
    }
    const { subscription, pkg, coupon } = await assignPackageToUser(
      req.user!.id,
      target,
      String(req.body?.packageId || ''),
      String(req.body?.couponCode || ''),
      req
    );
    res.status(201).json({
      success: true,
      message: `Package "${pkg.name}" (${pkg.storageGB} GB) assigned to ${target.email}${coupon ? ` with coupon ${coupon.code} (${coupon.discountPercent}% off)` : ''}. Storage quota updated.`,
      data: subscription
    });
  } catch (error: any) {
    if (error?.statusCode) { res.status(error.statusCode).json({ success: false, error: error.message }); return; }
    next(error);
  }
});

const parseCouponInput = (body: any) => {
  const code = String(body?.code || '').trim().toUpperCase();
  const discountPercent = Math.floor(Number(body?.discountPercent));
  const maxUsesRaw = body?.maxUses;
  const maxUses = maxUsesRaw === null || maxUsesRaw === undefined || maxUsesRaw === '' ? null : Math.floor(Number(maxUsesRaw));
  const expiresAt = body?.expiresAt ? new Date(body.expiresAt) : null;
  if (!code) return { error: 'Coupon code is required' };
  if (!Number.isFinite(discountPercent) || discountPercent < 1 || discountPercent > 100) return { error: 'Discount must be between 1 and 100 percent' };
  if (maxUses !== null && (!Number.isFinite(maxUses) || maxUses <= 0)) return { error: 'Max uses must be greater than 0, or empty for unlimited' };
  if (expiresAt && isNaN(expiresAt.getTime())) return { error: 'Expiry date is invalid' };
  return { data: { code, discountPercent, maxUses, expiresAt, isActive: body?.isActive !== false } };
};

router.get('/coupons', ...adminOnly, async (_req, res, next) => {
  try {
    const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    res.status(200).json({ success: true, data: coupons });
  } catch (error) { next(error); }
});

router.post('/coupons', ...adminOnly, async (req, res, next) => {
  try {
    const parsed = parseCouponInput(req.body);
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    const existing = await prisma.coupon.findUnique({ where: { code: parsed.data!.code } });
    if (existing) { res.status(409).json({ success: false, error: `Coupon code ${parsed.data!.code} already exists` }); return; }
    const coupon = await prisma.coupon.create({ data: parsed.data! });
    res.status(201).json({ success: true, message: `Coupon ${coupon.code} created`, data: coupon });
  } catch (error) { next(error); }
});

router.patch('/coupons/:id', ...adminOnly, async (req, res, next) => {
  try {
    const existing = await prisma.coupon.findUnique({ where: { id: req.params.id } });
    if (!existing) { res.status(404).json({ success: false, error: 'Coupon not found' }); return; }
    const parsed = parseCouponInput({ ...existing, ...req.body });
    if (parsed.error) { res.status(400).json({ success: false, error: parsed.error }); return; }
    if (parsed.data!.code !== existing.code) {
      const clash = await prisma.coupon.findUnique({ where: { code: parsed.data!.code } });
      if (clash) { res.status(409).json({ success: false, error: `Coupon code ${parsed.data!.code} already exists` }); return; }
    }
    const coupon = await prisma.coupon.update({ where: { id: existing.id }, data: parsed.data! });
    res.status(200).json({ success: true, message: `Coupon ${coupon.code} updated`, data: coupon });
  } catch (error) { next(error); }
});

router.delete('/coupons/:id', ...adminOnly, async (req, res, next) => {
  try {
    const existing = await prisma.coupon.findUnique({ where: { id: req.params.id } });
    if (!existing) { res.status(404).json({ success: false, error: 'Coupon not found' }); return; }
    await prisma.coupon.delete({ where: { id: existing.id } });
    res.status(200).json({ success: true, message: `Coupon ${existing.code} deleted` });
  } catch (error) { next(error); }
});

// Disable / enable a user. Login already rejects SUSPENDED accounts.
router.patch('/users/:id/status', ...adminOnly, async (req, res, next) => {
  try {
    const status = String(req.body?.status || '').toUpperCase();
    if (status !== 'ACTIVE' && status !== 'SUSPENDED') {
      res.status(400).json({ success: false, error: 'Status must be ACTIVE or SUSPENDED' });
      return;
    }
    if (req.params.id === req.user!.id) {
      res.status(400).json({ success: false, error: 'You cannot change your own account status' });
      return;
    }
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, email: true, role: true } });
    if (!target) { res.status(404).json({ success: false, error: 'User not found' }); return; }
    if (target.role === Role.SUPER_ADMIN) {
      res.status(403).json({ success: false, error: 'A super admin account cannot be disabled' });
      return;
    }
    await prisma.user.update({ where: { id: target.id }, data: { status: status as UserStatus } });
    if (status === 'SUSPENDED') {
      await prisma.session.deleteMany({ where: { userId: target.id } });
    }
    await AuditService.log({
      actorId: req.user!.id,
      action: status === 'SUSPENDED' ? 'ADMIN_USER_DISABLED' : 'ADMIN_USER_ENABLED',
      targetUserId: target.id,
      targetType: 'USER',
      targetId: target.id,
      metadata: { email: target.email },
      req
    });
    res.status(200).json({
      success: true,
      message: status === 'SUSPENDED' ? `${target.email} disabled — they can no longer sign in.` : `${target.email} enabled.`
    });
  } catch (error) { next(error); }
});

router.post('/communicator', ...adminOnly, async (req, res, next) => {
  try {
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    const audience = ['all', 'users', 'admins'].includes(req.body?.audience) ? req.body.audience : 'all';
    if (!subject || !message) {
      res.status(400).json({ success: false, error: 'Subject and message are required' });
      return;
    }
    const result = await AdminNotificationService.sendAnnouncement({
      adminId: req.user!.id,
      subject,
      message,
      audience
    });
    await AuditService.log({
      actorId: req.user!.id,
      action: 'ADMIN_ANNOUNCEMENT_SENT',
      targetType: 'ANNOUNCEMENT',
      metadata: { subject, audience, sent: result.sent, failed: result.failed, total: result.total },
      req
    });
    if (result.sent === 0) {
      res.status(409).json({ success: false, error: result.error || 'Announcement could not be emailed', data: result });
      return;
    }
    res.status(200).json({
      success: true,
      message: `Announcement emailed to ${result.sent} of ${result.total} recipient(s)${result.failed ? ` — ${result.failed} failed` : ''}.`,
      data: result
    });
  } catch (error) { next(error); }
});

export const adminRoutes = router;
