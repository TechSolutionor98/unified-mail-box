import { Router } from 'express';
import { prisma } from '../../db';
import { authenticate } from '../rbac/guards';
import { AdminNotificationService } from '../admin/admin-notification.service';
import { SuperSettingsService } from '../admin/super-settings.service';
import { PusherService } from '../admin/pusher.service';

/**
 * User-facing packages: businesses see the packages the admin created
 * (active + not private + onlyForUsers honoured) and can request one.
 * There is no payment gateway — a request is recorded in the audit log
 * (action PACKAGE_REQUESTED) and the admin is alerted in-app + by email;
 * the admin then assigns the package from All Businesses after collecting
 * payment manually. A request counts as pending until the admin assigns
 * any package to the business (ADMIN_PACKAGE_ASSIGNED audit after it).
 *
 * Mailbox-scope (webmail login) sessions are blocked automatically:
 * authorizeMailboxSession only allows its allowlisted routes, and
 * /api/packages is not one of them.
 */

const router = Router();

type PackageRow = {
  id: string;
  name: string;
  description: string | null;
  storageGB: number;
  price: number;
  currency: string;
  maxDomains: number;
  maxSubUsers: number;
  mailboxesPerDomain: number;
  priceInterval: string;
  intervalCount: number;
  trialDays: number;
  sortOrder: number;
  customSubscriptionLink: boolean;
  oneTimeOnly: boolean;
  isPopular: boolean;
  modules: unknown;
  onlyForUsers: string | null;
  isActive: boolean;
  isPrivate: boolean;
};

/** Fields safe to show a business — no admin-only data (onlyForUsers etc.). */
function publicPackage(pkg: PackageRow) {
  return {
    id: pkg.id,
    name: pkg.name,
    description: pkg.description,
    storageGB: pkg.storageGB,
    storageBytes: Math.round(pkg.storageGB * 1024 * 1024 * 1024),
    price: pkg.price,
    currency: pkg.currency,
    priceInterval: pkg.priceInterval,
    intervalCount: pkg.intervalCount,
    trialDays: pkg.trialDays,
    maxDomains: pkg.maxDomains,
    maxSubUsers: pkg.maxSubUsers,
    mailboxesPerDomain: pkg.mailboxesPerDomain,
    modules: pkg.modules && typeof pkg.modules === 'object' ? pkg.modules : null,
    isPopular: pkg.isPopular,
    oneTimeOnly: pkg.oneTimeOnly,
    customSubscriptionLink: pkg.customSubscriptionLink
  };
}

function visibleTo(pkg: PackageRow, businessEmail: string): boolean {
  if (!pkg.isActive || pkg.isPrivate) return false;
  if (pkg.onlyForUsers) {
    const allowed = pkg.onlyForUsers.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(businessEmail.toLowerCase())) return false;
  }
  return true;
}

/** The business account behind the caller (sub-users resolve to their owner). */
async function resolveBusiness(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, parentId: true, businessName: true }
  });
  if (!user) return null;
  if (!user.parentId) return { caller: user, business: user };
  const owner = await prisma.user.findUnique({
    where: { id: user.parentId },
    select: { id: true, email: true, name: true, role: true, parentId: true, businessName: true }
  });
  return owner ? { caller: user, business: owner } : null;
}

/** Latest subscription of the business, with computed EXPIRED status. */
async function currentSubscription(businessId: string) {
  const sub = await prisma.userPackage.findFirst({
    where: { userId: businessId, status: 'ACTIVE' },
    orderBy: { startedAt: 'desc' },
    include: { package: true }
  });
  if (!sub) return null;
  const expired = Boolean(sub.expiresAt && sub.expiresAt < new Date());
  return {
    package: publicPackage(sub.package as PackageRow),
    startedAt: sub.startedAt,
    expiresAt: sub.expiresAt,
    status: expired ? 'EXPIRED' : 'ACTIVE'
  };
}

/** Pending package requests: requested after the last admin assignment. */
async function pendingRequests(businessId: string) {
  const [requests, lastAssigned] = await Promise.all([
    prisma.auditLog.findMany({
      where: { actorId: businessId, action: 'PACKAGE_REQUESTED', targetType: 'PACKAGE' },
      orderBy: { createdAt: 'desc' },
      select: { targetId: true, createdAt: true }
    }),
    prisma.auditLog.findFirst({
      where: { targetUserId: businessId, action: 'ADMIN_PACKAGE_ASSIGNED' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true }
    })
  ]);
  const handledBefore = lastAssigned?.createdAt ?? null;
  const seen = new Set<string>();
  const pending: { packageId: string; requestedAt: Date; status: 'PENDING' }[] = [];
  for (const r of requests) {
    if (!r.targetId || seen.has(r.targetId)) continue;
    seen.add(r.targetId);
    if (handledBefore && r.createdAt <= handledBefore) continue;
    pending.push({ packageId: r.targetId, requestedAt: r.createdAt, status: 'PENDING' });
  }
  return pending;
}

/**
 * Public packages for logged-out visitors (landing page pricing).
 * Only packages meant for everyone: active, not private, and NOT
 * targeted at specific users (onlyForUsers must be empty). Cached
 * in memory for 60s so landing traffic does not hammer the DB.
 */
let publicCache: { at: number; packages: ReturnType<typeof publicPackage>[] } | null = null;
const PUBLIC_CACHE_MS = 60_000;

router.get('/public', async (_req, res, next) => {
  try {
    if (!publicCache || Date.now() - publicCache.at > PUBLIC_CACHE_MS) {
      const all = (await prisma.package.findMany({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
      })) as PackageRow[];
      const packages = all
        .filter((pkg) => {
          if (!pkg.isActive || pkg.isPrivate) return false;
          const targeted = (pkg.onlyForUsers || '')
            .split(',')
            .map((e) => e.trim())
            .filter(Boolean);
          return targeted.length === 0;
        })
        .map(publicPackage);
      publicCache = { at: Date.now(), packages };
    }
    res.status(200).json({ success: true, data: { packages: publicCache.packages } });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req, res, next) => {
  try {
    const resolved = await resolveBusiness(req.user!.id);
    if (!resolved) {
      res.status(404).json({ success: false, error: 'Account not found' });
      return;
    }
    const { caller, business } = resolved;
    const isSubUser = Boolean(caller.parentId);

    const [all, current, myRequests, usedSubs, offlinePayment] = await Promise.all([
      prisma.package.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      currentSubscription(business.id),
      pendingRequests(business.id),
      prisma.userPackage.findMany({
        where: { userId: business.id },
        select: { packageId: true }
      }),
      SuperSettingsService.getOfflinePayment()
    ]);

    const usedPackageIds = new Set(usedSubs.map((s) => s.packageId));
    const requestedIds = new Set(myRequests.map((r) => r.packageId));
    const currentId = current && current.status === 'ACTIVE' ? current.package.id : null;

    const packages = (all as PackageRow[])
      .filter((pkg) => visibleTo(pkg, business.email))
      .map((pkg) => ({
        ...publicPackage(pkg),
        isCurrent: pkg.id === currentId,
        requested: requestedIds.has(pkg.id),
        alreadyUsed: pkg.oneTimeOnly && usedPackageIds.has(pkg.id) && pkg.id !== currentId
      }));

    res.status(200).json({
      success: true,
      data: {
        packages,
        currentPackage: current,
        myRequests,
        isSubUser,
        offlinePayment,
        canRequest: !isSubUser && caller.role === 'USER'
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/request', authenticate, async (req, res, next) => {
  try {
    const resolved = await resolveBusiness(req.user!.id);
    if (!resolved) {
      res.status(404).json({ success: false, error: 'Account not found' });
      return;
    }
    const { caller, business } = resolved;
    if (caller.parentId) {
      res.status(403).json({
        success: false,
        error: 'Only the business owner can request a package. Please ask your business admin.'
      });
      return;
    }
    if (caller.role !== 'USER') {
      res.status(403).json({ success: false, error: 'Packages are requested by business accounts.' });
      return;
    }

    const pkg = (await prisma.package.findUnique({ where: { id: req.params.id } })) as PackageRow | null;
    if (!pkg || !visibleTo(pkg, business.email)) {
      res.status(404).json({ success: false, error: 'Package not found' });
      return;
    }

    const current = await currentSubscription(business.id);
    if (current && current.status === 'ACTIVE' && current.package.id === pkg.id) {
      res.status(409).json({ success: false, error: `"${pkg.name}" is already your current package.` });
      return;
    }
    if (pkg.oneTimeOnly) {
      const previous = await prisma.userPackage.findFirst({
        where: { userId: business.id, packageId: pkg.id }
      });
      if (previous) {
        res.status(409).json({
          success: false,
          error: `"${pkg.name}" is a one-time only package and your business has already taken it.`
        });
        return;
      }
    }

    const pending = await pendingRequests(business.id);
    if (pending.some((r) => r.packageId === pkg.id)) {
      res.status(200).json({
        success: true,
        alreadyRequested: true,
        message: `Your request for "${pkg.name}" is already with our team.`
      });
      return;
    }

    // Record first (direct create so a failure is honest, not swallowed),
    // then alert the admin in-app + email.
    const ip =
      req.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
      req.socket.remoteAddress ||
      null;
    await prisma.auditLog.create({
      data: {
        actorId: business.id,
        action: 'PACKAGE_REQUESTED',
        targetUserId: business.id,
        targetType: 'PACKAGE',
        targetId: pkg.id,
        metadata: {
          packageName: pkg.name,
          price: pkg.price,
          currency: pkg.currency,
          priceInterval: pkg.priceInterval,
          intervalCount: pkg.intervalCount,
          businessName: business.businessName,
          email: business.email
        },
        ip,
        userAgent: req.headers['user-agent'] || null
      }
    });

    PusherService.notify('package-request', {
      title: 'Package request',
      message: `${business.businessName || business.email} requested "${pkg.name}"`,
      email: business.email,
      packageName: pkg.name,
      at: new Date().toISOString()
    });

    let emailSent = false;
    let emailError: string | null = null;
    try {
      const item = await AdminNotificationService.notifyPackageRequest({
        userId: business.id,
        businessName: business.businessName,
        packageId: pkg.id,
        packageName: pkg.name,
        priceLabel:
          pkg.price > 0
            ? `${pkg.currency} ${pkg.price} / ${pkg.intervalCount} ${pkg.priceInterval}`
            : 'Free'
      });
      emailSent = item.emailSent;
      emailError = item.emailError;
    } catch (err: any) {
      emailError = err?.message || 'Admin alert could not be sent';
      console.warn('[Packages] Admin notification failed:', emailError);
    }

    res.status(201).json({
      success: true,
      emailSent,
      message: emailSent
        ? `Request for "${pkg.name}" sent. Our team will contact you to activate it.`
        : `Request for "${pkg.name}" recorded. Our team will contact you to activate it.` +
          (emailError ? ' (Admin email alert could not be sent, but the request is saved.)' : '')
    });
  } catch (error) {
    next(error);
  }
});

export const packageRoutes = router;
