import { prisma, FolderType } from '../../db';
import { StorageService } from './storage.service';
import type { ListEmailsQuery } from '../../types';

export class EmailsService {
  /**
   * List paginated emails for a user and account folder.
   */
  public static async listEmails(userId: string, query: ListEmailsQuery) {
    // 1. Verify account ownership
    const account = await prisma.emailAccount.findFirst({
      where: { id: query.accountId, userId }
    });

    if (!account) {
      const err = new Error('Email account not found or access denied');
      (err as any).statusCode = 404;
      throw err;
    }

    // 2. Build where filter
    const folderType = query.folder as FolderType;
    const where: any = {
      accountId: query.accountId,
      folder: folderType
    };

    if (folderType === FolderType.TRASH) {
      where.deletedAt = { not: null };
    } else {
      where.deletedAt = null;
    }

    if (query.search && query.search.trim().length > 0) {
      const term = query.search.trim();
      where.OR = [
        { subject: { contains: term } },
        { from: { contains: term } },
        { snippet: { contains: term } },
        { bodyText: { contains: term } }
      ];
    }

    const page = Math.max(1, query.page);
    const limit = Math.max(1, Math.min(500, query.limit));
    const skip = (page - 1) * limit;

    const [total, emails] = await Promise.all([
      prisma.email.count({ where }),
      prisma.email.findMany({
        where,
        select: {
          id: true,
          messageId: true,
          from: true,
          to: true,
          cc: true,
          subject: true,
          snippet: true,
          direction: true,
          status: true,
          folder: true,
          isRead: true,
          isStarred: true,
          receivedAt: true,
          sentAt: true,
          createdAt: true,
          _count: {
            select: { attachments: true }
          }
        },
        orderBy: [
          { receivedAt: 'desc' },
          { createdAt: 'desc' }
        ],
        skip,
        take: limit
      })
    ]);

    return {
      emails,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Get unread and total email counts for all folders.
   */
  public static async getFolderCounts(userId: string, accountId: string) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId }
    });

    if (!account) {
      throw new Error('Account not found');
    }

    const counts: Record<string, { total: number; unread: number }> = {
      INBOX: { total: 0, unread: 0 },
      SENT: { total: 0, unread: 0 },
      DRAFTS: { total: 0, unread: 0 },
      TRASH: { total: 0, unread: 0 },
      ARCHIVE: { total: 0, unread: 0 },
      SPAM: { total: 0, unread: 0 }
    };

    const folders = [
      FolderType.INBOX,
      FolderType.SENT,
      FolderType.DRAFTS,
      FolderType.TRASH,
      FolderType.ARCHIVE,
      FolderType.SPAM
    ];

    for (const f of folders) {
      const isTrash = f === FolderType.TRASH;
      const [total, unread] = await Promise.all([
        prisma.email.count({
          where: {
            accountId,
            folder: f,
            deletedAt: isTrash ? { not: null } : null
          }
        }),
        prisma.email.count({
          where: {
            accountId,
            folder: f,
            isRead: false,
            deletedAt: isTrash ? { not: null } : null
          }
        })
      ]);

      counts[f] = { total, unread };
    }

    return counts;
  }

  /**
   * Get single email detail and mark as read.
   */
  public static async getEmail(userId: string, emailId: string) {
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        account: { userId }
      },
      include: {
        attachments: true,
        account: {
          select: {
            id: true,
            email: true,
            displayName: true,
            provider: true
          }
        }
      }
    });

    if (!email) {
      const err = new Error('Email not found');
      (err as any).statusCode = 404;
      throw err;
    }

    // Mark as read
    if (!email.isRead) {
      await prisma.email.update({
        where: { id: email.id },
        data: { isRead: true }
      });
      email.isRead = true;
    }

    return email;
  }

  /**
   * Move email to folder (INBOX, SENT, TRASH, ARCHIVE, etc.).
   */
  public static async moveToFolder(userId: string, emailId: string, targetFolder: FolderType) {
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        account: { userId }
      }
    });

    if (!email) {
      const err = new Error('Email not found');
      (err as any).statusCode = 404;
      throw err;
    }

    const isTrash = targetFolder === FolderType.TRASH;

    return prisma.email.update({
      where: { id: emailId },
      data: {
        folder: targetFolder,
        deletedAt: isTrash ? new Date() : null
      }
    });
  }

  /**
   * Permanently delete or trash an email.
   */
  public static async deleteEmail(userId: string, emailId: string) {
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        account: { userId }
      }
    });

    if (!email) {
      const err = new Error('Email not found');
      (err as any).statusCode = 404;
      throw err;
    }

    // If already in TRASH, permanently delete
    if (email.folder === FolderType.TRASH || email.deletedAt !== null) {
      await prisma.email.delete({
        where: { id: emailId }
      });
      // Recalculate local storage for account
      await StorageService.recalculateAccountStorage(email.accountId).catch(() => {});
      return { success: true, message: 'Email permanently deleted' };
    }

    // Soft delete to TRASH
    await prisma.email.update({
      where: { id: emailId },
      data: {
        folder: FolderType.TRASH,
        deletedAt: new Date()
      }
    });

    return { success: true, message: 'Email moved to Trash' };
  }

  /**
   * Toggle star status.
   */
  public static async toggleStar(userId: string, emailId: string) {
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        account: { userId }
      }
    });

    if (!email) {
      throw new Error('Email not found');
    }

    return prisma.email.update({
      where: { id: emailId },
      data: { isStarred: !email.isStarred }
    });
  }

  /**
   * Toggle read status.
   */
  public static async toggleRead(userId: string, emailId: string) {
    const email = await prisma.email.findFirst({
      where: {
        id: emailId,
        account: { userId }
      }
    });

    if (!email) {
      throw new Error('Email not found');
    }

    return prisma.email.update({
      where: { id: emailId },
      data: { isRead: !email.isRead }
    });
  }
}
