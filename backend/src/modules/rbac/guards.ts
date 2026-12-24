import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma, Role, UserStatus } from '../../db';
import type { JwtTokenPayload, AuthenticatedUser } from '../../types';
import { env } from '../../config/env';
import { RbacService } from './rbac.service';
import { authorizeMailboxSession } from './mailbox-scope';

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

    req.sessionRecord = {
      id: session.id,
      token: session.token
    };

    next();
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
