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

export class AuditService {
  public static async log(options: LogAuditOptions): Promise<void> {
    try {
      const ip =
        options.req?.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
        options.req?.socket.remoteAddress ||
        null;
      const userAgent = options.req?.headers['user-agent'] || null;

      await prisma.auditLog.create({
        data: {
          actorId: options.actorId,
          action: options.action,
          targetUserId: options.targetUserId || null,
          targetType: options.targetType || null,
          targetId: options.targetId || null,
          metadata: (options.metadata as object) || {},
          ip,
          userAgent
        }
      });
    } catch (err) {
      console.error('[AUDIT LOGGING ERROR]: Failed to record audit log entry:', err);
    }
  }
}
