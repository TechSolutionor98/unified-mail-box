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

    if (user.status === UserStatus.SUSPENDED) {
      res.status(403).json({
        success: false,
        error: 'Forbidden: Account has been suspended. Please contact support.'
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
      role: decoded.mailboxId ? Role.USER : user.role,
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
      impersonatedBy: decoded.impersonationId
        ? { adminId: decoded.userId, sessionId: decoded.sessionId }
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
