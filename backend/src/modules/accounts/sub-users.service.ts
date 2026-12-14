import bcrypt from 'bcryptjs';
import { prisma, Role, UserStatus, AccountStatus, FolderType } from '../../db';
import { AuditService } from '../audit/audit.service';

function httpError(message: string, statusCode: number) {
  const error: any = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Sub-users: a regular client-portal user creates sub-users under
 * themselves and shares access to their mailboxes. Sharing creates a
 * linked EmailAccount row for the sub-user (same mailbox, same stored
 * credentials, marked serverConfig.sharedBy = parent id), so inbox,
 * webmail and sync work for the sub-user unchanged. Unsharing deletes
 * only the sub-user's linked row — the mailbox itself stays untouched.
 */
export class SubUsersService {
  private static async requireParent(parentId: string) {
    const parent = await prisma.user.findUnique({
      where: { id: parentId },
      select: { id: true, email: true, role: true, parentId: true }
    });
    if (!parent) throw httpError('User not found', 404);
    if (parent.parentId) {
      throw httpError('Sub-users cannot create their own sub-users.', 403);
    }
    return parent;
  }

  private static async requireSubUser(parentId: string, subUserId: string) {
    const sub = await prisma.user.findUnique({
      where: { id: subUserId },
      select: { id: true, name: true, email: true, parentId: true, createdAt: true }
    });
    if (!sub || sub.parentId !== parentId) throw httpError('Sub-user not found', 404);
    return sub;
  }

  /** Mailboxes shared with a sub-user by this parent (linked rows only). */
  private static async sharedMailboxes(parentId: string, subUserId: string) {
    const accounts = await prisma.emailAccount.findMany({
      where: { userId: subUserId },
      select: { id: true, email: true, status: true, serverConfig: true },
      orderBy: { email: 'asc' }
    });
    return accounts.filter((a) => (a.serverConfig as any)?.sharedBy === parentId);
  }

  public static async listSubUsers(parentId: string) {
    await this.requireParent(parentId);
    const subs = await prisma.user.findMany({
      where: { parentId },
      select: { id: true, name: true, email: true, status: true, createdAt: true, lastLoginAt: true },
      orderBy: { createdAt: 'desc' }
    });
    const result = [];
    for (const sub of subs) {
      const shared = await this.sharedMailboxes(parentId, sub.id);
      result.push({
        ...sub,
        mailboxes: shared.map((a) => ({ id: a.id, email: a.email, status: a.status }))
      });
    }
    return result;
  }

  public static async createSubUser(
    parentId: string,
    input: { name?: string; email?: string; password?: string; mailboxIds?: string[] }
  ) {
    const parent = await this.requireParent(parentId);
    const name = String(input.name || '').trim();
    const email = String(input.email || '').trim().toLowerCase();
    const password = String(input.password || '');

    if (!name) throw httpError('Name is required', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError('A valid email address is required', 400);
    if (password.length < 8) throw httpError('Password must be at least 8 characters', 400);

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) throw httpError('An account with this email address already exists', 409);

    const sub = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        name,
        role: Role.USER,
        status: UserStatus.ACTIVE,
        parentId,
        maxAccounts: 5,
        dailySendLimit: 500,
        storageQuotaBytes: BigInt(10737418240)
      },
      select: { id: true, name: true, email: true, createdAt: true }
    });

    let shared: string[] = [];
    if (Array.isArray(input.mailboxIds) && input.mailboxIds.length) {
      const result = await this.setSubUserMailboxes(parentId, sub.id, input.mailboxIds);
      shared = result.shared;
    }

    await AuditService.log({
      actorId: parentId,
      action: 'SUB_USER_CREATED',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email, parentEmail: parent.email, sharedMailboxes: shared }
    });

    return { ...sub, mailboxes: shared };
  }

  /**
   * Sets exactly which of the parent's mailboxes the sub-user can
   * access. Adds linked rows for new shares, deletes linked rows for
   * removed shares. The sub-user's own accounts are never touched.
   */
  public static async setSubUserMailboxes(parentId: string, subUserId: string, mailboxIds: unknown) {
    const parent = await this.requireParent(parentId);
    const sub = await this.requireSubUser(parentId, subUserId);
    if (!Array.isArray(mailboxIds)) throw httpError('mailboxIds must be an array', 400);

    const wanted = await prisma.emailAccount.findMany({
      where: { id: { in: mailboxIds.map(String) }, userId: parentId }
    });
    const wantedEmails = new Set(wanted.map((a) => a.email.toLowerCase()));
    const current = await this.sharedMailboxes(parentId, subUserId);
    const currentEmails = new Set(current.map((a) => a.email.toLowerCase()));

    // Remove shares that are no longer wanted.
    const toRemove = current.filter((a) => !wantedEmails.has(a.email.toLowerCase()));
    if (toRemove.length) {
      await prisma.emailAccount.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } });
    }

    // Add newly shared mailboxes as linked rows with the same credentials.
    const added: string[] = [];
    for (const acc of wanted) {
      const email = acc.email.toLowerCase();
      if (currentEmails.has(email)) continue;
      const existingRow = await prisma.emailAccount.findUnique({
        where: { userId_email: { userId: subUserId, email } },
        select: { id: true }
      });
      if (existingRow) continue; // sub-user already has this mailbox their own way
      const linked = await prisma.emailAccount.create({
        data: {
          userId: subUserId,
          email,
          displayName: acc.displayName || email,
          provider: acc.provider,
          encryptedCredentials: acc.encryptedCredentials,
          initialPassword: acc.initialPassword,
          status: AccountStatus.ACTIVE,
          storageQuotaBytes: acc.storageQuotaBytes,
          adminNotes: `Shared by ${parent.email}.`,
          serverConfig: {
            ...((acc.serverConfig as Record<string, any>) || {}),
            sharedBy: parentId,
            sharedMailbox: true
          }
        }
      });
      const folders = [
        { name: 'INBOX', type: FolderType.INBOX },
        { name: 'SENT', type: FolderType.SENT },
        { name: 'DRAFTS', type: FolderType.DRAFTS },
        { name: 'TRASH', type: FolderType.TRASH },
        { name: 'ARCHIVE', type: FolderType.ARCHIVE }
      ];
      await prisma.folder.createMany({
        data: folders.map((f) => ({ accountId: linked.id, name: f.name, type: f.type })),
        skipDuplicates: true
      });
      added.push(email);
    }

    const sharedNow = await this.sharedMailboxes(parentId, subUserId);
    await AuditService.log({
      actorId: parentId,
      action: 'SUB_USER_MAILBOX_ACCESS_UPDATED',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: {
        email: sub.email,
        added,
        removed: toRemove.map((a) => a.email)
      }
    });

    return {
      shared: sharedNow.map((a) => a.email),
      added,
      removed: toRemove.map((a) => a.email)
    };
  }

  public static async resetSubUserPassword(parentId: string, subUserId: string, password: string) {
    await this.requireParent(parentId);
    const sub = await this.requireSubUser(parentId, subUserId);
    if (!password || password.length < 8) throw httpError('Password must be at least 8 characters', 400);

    await prisma.user.update({
      where: { id: sub.id },
      data: { passwordHash: await bcrypt.hash(password, 12) }
    });
    await prisma.session.deleteMany({ where: { userId: sub.id } });

    await AuditService.log({
      actorId: parentId,
      action: 'SUB_USER_PASSWORD_RESET',
      targetUserId: sub.id,
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email }
    });

    return { email: sub.email };
  }

  public static async deleteSubUser(parentId: string, subUserId: string) {
    await this.requireParent(parentId);
    const sub = await this.requireSubUser(parentId, subUserId);

    // Audit rows block user deletion (no cascade); they belong to the
    // sub-account being removed.
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: sub.id }, { targetUserId: sub.id }] }
    });
    // Sessions, email accounts, assignments and requests cascade.
    await prisma.user.delete({ where: { id: sub.id } });

    await AuditService.log({
      actorId: parentId,
      action: 'SUB_USER_DELETED',
      targetType: 'USER',
      targetId: sub.id,
      metadata: { email: sub.email }
    });

    return { email: sub.email };
  }
}
