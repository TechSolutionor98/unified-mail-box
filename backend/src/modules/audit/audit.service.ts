import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma } from '../../db';
import type { Request } from 'express';

export interface LogAuditOptions {
  actorId: string;
  action: string;
  targetUserId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  req?: Request;
}

export interface AuditRequestContext {
  impersonatedBy?: {
    adminId: string;
    adminName: string | null;
    adminEmail: string;
    sessionId: string;
  };
  ip?: string | null;
  userAgent?: string | null;
}

// Request-scoped context set by the authenticate guard. This is how an
// action done through "Login as" (impersonation) records the real Super
// Admin behind it, even when the call site does not pass `req` — the
// actor stays the business user, metadata.impersonatedBy names the admin.
const auditContext = new AsyncLocalStorage<AuditRequestContext>();

export function runWithAuditContext<T>(context: AuditRequestContext, fn: () => T): T {
  return auditContext.run(context, fn);
}

export class AuditService {
  public static async log(options: LogAuditOptions): Promise<void> {
    try {
      const ctx = auditContext.getStore();
      const reqUser = (options.req as any)?.user;
      const impersonatedBy = ctx?.impersonatedBy || reqUser?.impersonatedBy || null;
      const ip =
        options.req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
        options.req?.socket.remoteAddress ||
        ctx?.ip ||
        null;
      const userAgent = options.req?.headers['user-agent'] || ctx?.userAgent || null;

      const metadata: Record<string, unknown> = { ...(options.metadata || {}) };
      // Only stamp impersonation when the admin acted AS someone else;
      // the admin's own direct actions already have the admin as actor.
      if (impersonatedBy && impersonatedBy.adminId !== options.actorId && !metadata.impersonatedBy) {
        metadata.impersonatedBy = {
          adminId: impersonatedBy.adminId,
          adminName: impersonatedBy.adminName ?? null,
          adminEmail: impersonatedBy.adminEmail,
          sessionId: impersonatedBy.sessionId
        };
      }

      await prisma.auditLog.create({
        data: {
          actorId: options.actorId,
          action: options.action,
          targetUserId: options.targetUserId || null,
          targetType: options.targetType || null,
          targetId: options.targetId || null,
          metadata: metadata as object,
          ip,
          userAgent
        }
      });
    } catch (err) {
      console.error('[AUDIT LOGGING ERROR]: Failed to record audit log entry:', err);
    }
  }
}
