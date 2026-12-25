import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma, Role, UserStatus, AccessLevel } from '../../db';
import type { JwtTokenPayload, AuthenticatedUser } from '../../types';
import { env } from '../../config/env';
import { RbacService } from './rbac.service';
import { authorizeMailboxSession } from './mailbox-scope';
import { getPackageState, PACKAGE_EXPIRED_MESSAGE, PACKAGE_NONE_MESSAGE } from '../admin/package-limits';
import { runWithAuditContext } from '../audit/audit.service';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionRecord?: {
        id: string;
        token: string;
      };
    }
  }
}

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: Missing or malformed authorization header'
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    let decoded: JwtTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as JwtTokenPayload;
    } catch {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: Invalid or expired access token'
      });
      return;
    }

    // The 60s Login-as handoff code is a signed JWT too, but it is NOT
    // a session token — it may only be exchanged once at
    // /auth/impersonation/exchange, never used as a Bearer token.
    if ((decoded as any).purpose) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: Invalid access token'
      });
      return;
    }

    const session = await prisma.session.findUnique({
      where: { id: decoded.sessionId }
    });

    if (!session || session.userId !== decoded.userId || session.isRevoked || session.expiresAt < new Date()) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: Session has been revoked or expired'
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId }
    });

    if (!user) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: User account not found'
      });
      return;
    }

    // Admin impersonation ("Manage" in All Businesses): the token acts as
    // the business owner, but only while the ImpersonationSession row is
    // live and the admin behind it is still an active admin. A suspended
    // business can still be entered this way so the admin can fix things;
    // the business itself stays locked out of its own login.
    let impersonation: {
      id: string;
      expiresAt: Date;
      admin: { id: string; name: string; email: string };
    } | null = null;
    if (decoded.impersonationId) {
      const row = await prisma.impersonationSession.findUnique({
        where: { id: decoded.impersonationId },
        include: { admin: { select: { id: true, name: true, email: true, role: true, status: true } } }
      });
      const adminOk =
        row &&
        (row.admin.role === Role.SUPER_ADMIN || row.admin.role === Role.ADMIN) &&
        row.admin.status === UserStatus.ACTIVE;
      if (!row || row.targetUserId !== user.id || row.endedAt || row.expiresAt < new Date() || !adminOk) {
        res.status(401).json({
          success: false,
          error: 'Unauthorized: Admin panel session has ended or expired'
        });
        return;
      }
      impersonation = row;
    }

    if (user.status === UserStatus.SUSPENDED && !impersonation) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Account has been suspended. Please contact support.'
      });
      return;
    }

    if (user.status === UserStatus.PENDING_INVITE && !impersonation) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Invitation not accepted yet. Please accept the invitation email first.'
      });
      return;
    }

    if (user.status === UserStatus.BANNED) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Account has been permanently banned.'
      });
      return;
    }

    if (decoded.mailboxId) {
      await authorizeMailboxSession(req, user.id, decoded.mailboxId);
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      // Impersonated sessions always act as the business (USER), so admin
      // endpoints stay unreachable — no nested impersonation.
      role: decoded.mailboxId || impersonation ? Role.USER : user.role,
      mailboxId: decoded.mailboxId,
      status: user.status,
      twoFactorEnabled: user.twoFactorEnabled,
      maxAccounts: user.maxAccounts,
      dailySendLimit: user.dailySendLimit,
      storageQuotaBytes: user.storageQuotaBytes.toString(),
      forcePasswordReset: user.forcePasswordReset,
      parentId: user.parentId ?? null,
      accessLevel: user.accessLevel ?? null,
      isBusiness: user.isBusiness ?? false,
      businessName: user.businessName ?? null,
      ownerPhone: user.ownerPhone ?? null,
      businessPhone: user.businessPhone ?? null,
      businessAddress: user.businessAddress ?? null,
      businessCity: user.businessCity ?? null,
      businessCountry: user.businessCountry ?? null,
      businessWebsite: user.businessWebsite ?? null,
      impersonatedBy: impersonation
        ? {
            adminId: impersonation.admin.id,
            adminName: impersonation.admin.name,
            adminEmail: impersonation.admin.email,
            sessionId: impersonation.id,
            expiresAt: impersonation.expiresAt.toISOString()
          }
        : undefined
    };

    // Package gate: there are no platform default limits. A business
    // with no active package (never assigned, or expired) can still
    // log in, but no functionality works — every business route is
    // blocked until the admin assigns/renews a package. Applies to
    // the owner and all their users (parent package), including
    // mailbox-scope webmail sessions. Platform admins and admin
    // impersonation are exempt so the admin can enter and fix things.
    // Package state is read fresh per request, so renewal restores
    // access immediately without re-login.
    if (user.role === Role.USER && !impersonation) {
      const pkgState = await getPackageState(user.parentId || user.id);
      if (pkgState.status !== 'active') {
        const method = req.method.toUpperCase();
        const path = (req.originalUrl || req.url || '')
          .split('?')[0]
          .toLowerCase()
          .replace(/\/{2,}/g, '/')
          .replace(/\/+$/, '');
        // Only the renew path stays open: own profile, packages list
        // + request, notifications, logout.
        const allowed =
          (method === 'GET' && path === '/api/auth/me') ||
          (method === 'PATCH' && path === '/api/auth/profile') ||
          /^\/api\/auth\/(logout|reauth|change-password)$/.test(path) ||
          (method === 'GET' && path === '/api/packages') ||
          (method === 'POST' && /^\/api\/packages\/[^/]+\/request$/.test(path)) ||
          (method === 'GET' && path === '/api/accounts/notifications') ||
          /^\/api\/accounts\/notifications\/(read-all|[^/]+\/read)$/.test(path);
        if (!allowed) {
          res.status(403).json({
            success: false,
            error: pkgState.status === 'expired' ? PACKAGE_EXPIRED_MESSAGE : PACKAGE_NONE_MESSAGE,
            packageStatus: pkgState.status,
            packageExpiresAt: pkgState.expiresAt ? pkgState.expiresAt.toISOString() : null
          });
          return;
        }
      }
    }

    // Sub-user access levels (READ_ONLY / EDIT / ADMIN). Only applies to
    // sub-users (parentId set) on a normal portal session: the owner,
    // platform admins, impersonation and mailbox-scope webmail sessions
    // are never restricted here. Level is read from the DB on every
    // request, so the owner changing it takes effect immediately.
    if (user.parentId && !impersonation && !decoded.mailboxId && user.role === Role.USER) {
      const level = user.accessLevel ?? AccessLevel.ADMIN;
      const method = req.method.toUpperCase();
      // Express routing is case-insensitive and ignores a trailing
      // slash, so /API/ACCOUNTS/<id>/QUOTA and .../quota/ reach the
      // same handler as .../quota. Normalize before matching, or an
      // EDIT sub-user could spell owner-only routes past these checks.
      const path = (req.originalUrl || req.url || '')
        .split('?')[0]
        .toLowerCase()
        .replace(/\/{2,}/g, '/')
        .replace(/\/+$/, '');
      const deny = (message: string) => {
        res.status(403).json({ success: false, error: message, accessLevel: level });
      };
      if (level === AccessLevel.READ_ONLY && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        // Own-account actions stay allowed; everything else that changes
        // shared data (send mail, edit DNS/mailboxes, delete, sync,
        // mark read, ...) is blocked. Domain search is a read in POST
        // clothing; marking own notifications read is personal.
        const allowed =
          /^\/api\/auth\/(logout|reauth|change-password)$/.test(path) ||
          (method === 'PATCH' && path === '/api/auth/profile') ||
          path === '/api/accounts/domain-search' ||
          /^\/api\/accounts\/notifications\/(read-all|[^/]+\/read)$/.test(path);
        if (!allowed) {
          deny('Forbidden: You have read-only access. You can view everything, but you cannot make changes. Ask the account owner to upgrade your access level.');
          return;
        }
      }
      if (level === AccessLevel.EDIT) {
        // Edit = day-to-day work (mail, mailboxes, DNS, forwarders) but
        // not owner-level control: sub-user management, packages,
        // domain purchase/transfer/cancel, storage quotas, mailbox
        // restrictions/passwords, deleting mailboxes.
        const ownerOnly =
          path.startsWith('/api/accounts/sub-users') ||
          /^\/api\/packages\/[^/]+\/request$/.test(path) ||
          path === '/api/accounts/domain-request' ||
          path === '/api/accounts/domain-buy-request' ||
          /^\/api\/hostinger\/domain-settings\/[^/]+\/cancel-plan$/.test(path) ||
          /^\/api\/accounts\/[^/]+\/(quota|restrictions|password|save-password)$/.test(path) ||
          (method === 'DELETE' && /^\/api\/accounts\/(?!dns-records$|notifications$)[^/]+$/.test(path));
        if (ownerOnly) {
          deny('Forbidden: This action needs admin access. Your access level is Edit — ask the account owner to upgrade your access level.');
          return;
        }
      }
      // ADMIN sub-users: full owner-like access within the shared
      // account (platform admin routes still require a platform role).
    }

    req.sessionRecord = {
      id: session.id,
      token: session.token
    };

    // Audit context: lets AuditService stamp the real Super Admin on
    // anything done through Login as, plus IP/user-agent, without every
    // call site having to pass req.
    runWithAuditContext(
      {
        impersonatedBy: impersonation
          ? {
              adminId: impersonation.admin.id,
              adminName: impersonation.admin.name,
              adminEmail: impersonation.admin.email,
              sessionId: impersonation.id
            }
          : undefined,
        ip:
          req.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
          req.socket.remoteAddress ||
          null,
        userAgent: req.headers['user-agent'] || null
      },
      () => next()
    );
  } catch (error) {
    next(error);
  }
};

export const requireRole = (...roles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized: Authentication required' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: `Forbidden: Access restricted to roles [${roles.join(', ')}]. Your role is ${req.user.role}`
      });
      return;
    }

    next();
  };
};

export const requirePermission = (...permissions: string[]) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Unauthorized: Authentication required' });
      return;
    }

    for (const perm of permissions) {
      const allowed = await RbacService.hasPermission(req.user.role, perm);
      if (!allowed) {
        res.status(403).json({
          success: false,
          error: `Forbidden: Missing required permission '${perm}'`
        });
        return;
      }
    }

    next();
  };
};

export const requireReAuth = (req: Request, res: Response, next: NextFunction): void => {
  const reauthToken = req.headers['x-reauth-token'] as string;
  if (!reauthToken) {
    res.status(401).json({
      success: false,
      reauthRequired: true,
      error: 'Re-authentication required: Please confirm your password before performing this action.'
    });
    return;
  }

  try {
    const payload = jwt.verify(reauthToken, env.JWT_SECRET) as {
      userId: string;
      type: string;
    };

    if (payload.type !== 'REAUTH' || payload.userId !== req.user?.id) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'Invalid or expired re-authentication token'
      });
      return;
    }

    next();
  } catch {
    res.status(401).json({
      success: false,
      reauthRequired: true,
      error: 'Invalid or expired re-authentication token'
    });
  }
};

/**
 * Credential changes are the one thing an admin may not do from inside a
 * business panel: silently changing the owner's login email/password
 * would lock the real owner out. Everything else in the portal is open.
 */
export const blockWhileImpersonating = (req: Request, res: Response, next: NextFunction): void => {
  if (req.user?.impersonatedBy) {
    res.status(403).json({
      success: false,
      error:
        'Login email and password cannot be changed from the admin panel session. Ask the business owner to change them, or reset the password from All Businesses.'
    });
    return;
  }
  next();
};
