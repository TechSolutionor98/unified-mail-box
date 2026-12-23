import dns from 'dns';
import * as fs from 'fs';
import * as path from 'path';
import { prisma, FolderType, EmailDirection, EmailStatus } from '../../db';
import { StorageService } from './storage.service';
import { sanitizeString, safeSnippet, sanitizeStringArray } from '../../utils/sanitize';
import type { ListEmailsQuery, DraftEmailInput } from '../../types';

export type RecipientCheckStatus = 'internal' | 'valid' | 'no-mx' | 'invalid' | 'unknown';

export interface RecipientCheckResult {
  email: string;
  status: RecipientCheckStatus;
  message: string;
}

export class EmailsService {
  /**
   * Save a compose draft without sending it. The row lives in the DRAFTS
   * folder so it shows up under Drafts and can be reopened for editing.
   * NOTE: status QUEUED here only means "not sent yet" — no send job is
   * enqueued for a draft, so it is never transmitted on its own.
   */
  public static async saveDraft(userId: string, input: DraftEmailInput) {
    const account = await prisma.emailAccount.findFirst({
      where: { id: input.accountId, userId }
    });

    if (!account) {
      const err = new Error('Email account not found or access denied');
      (err as any).statusCode = 404;
      throw err;
    }

    const domain = account.email.split('@')[1] || 'emailhub.local';
    const messageId = `<draft.${Date.now()}.${Math.random().toString(36).substring(2, 10)}@${domain}>`;
    const fromString = sanitizeString(account.displayName
      ? `"${account.displayName}" <${account.email}>`
      : account.email);
    const subjectClean = sanitizeString(input.subject || '(No Subject)');
    const bodyTextClean = sanitizeString(input.bodyText || '');
    const bodyHtmlClean = sanitizeString(input.bodyHtml || input.bodyText || '');
    const snippetClean = safeSnippet(bodyTextClean || subjectClean, 150);
    const estimatedSizeBytes =
      Buffer.byteLength(bodyHtmlClean || bodyTextClean || '', 'utf8') +
      Buffer.byteLength(subjectClean, 'utf8') + 1024;

    const draft = await prisma.email.create({
      data: {
        accountId: account.id,
        messageId,
        from: fromString,
        to: sanitizeStringArray(input.to || []),
        cc: sanitizeStringArray(input.cc || []),
        bcc: sanitizeStringArray(input.bcc || []),
        subject: subjectClean,
        bodyText: bodyTextClean,
        bodyHtml: bodyHtmlClean,
        snippet: snippetClean,
        direction: EmailDirection.OUTBOUND,
        status: EmailStatus.QUEUED,
        folder: FolderType.DRAFTS,
        isRead: true,
        sizeBytes: estimatedSizeBytes
      }
    });

    await StorageService.incrementAccountStorage(account.id, estimatedSizeBytes);

    return draft;
  }

  /**
   * Check whether a recipient email address can receive mail, shown while
   * typing in the compose To field.
   *
   * - 'internal': the address is one of the user's own mailboxes.
   * - 'valid': the domain has mail servers (MX records) — mail can be delivered.
   * - 'no-mx': the domain exists but has no mail server — delivery will likely fail.
   * - 'invalid': bad format, or the domain does not exist at all.
   * - 'unknown': the DNS check timed out / could not be completed.
   *
   * NOTE: this is a domain-level check. Only the receiving server knows
   * whether one specific mailbox name exists, so 'valid' means the domain
   * accepts mail, not a guarantee for that exact address.
   */
  public static async checkRecipient(userId: string, email: string): Promise<RecipientCheckResult> {
    const normalized = email.trim().toLowerCase();
    const invalid = (message: string): RecipientCheckResult => ({ email: normalized, status: 'invalid', message });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
      return invalid('Invalid email address format.');
    }

    const domain = normalized.split('@')[1];

    // 1. One of the user's own mailboxes?
    const ownAccount = await prisma.emailAccount.findFirst({
      where: { userId, email: normalized }
    });
    if (ownAccount) {
      return {
        email: normalized,
        status: 'internal',
        message: 'This is one of your own mailboxes on this platform.'
      };
    }

    // 2. Does the domain accept mail? (MX records, 5s timeout)
    const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
      Promise.race([
        promise,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), ms))
      ]);

    let timedOut = false;
    try {
      const mx = await withTimeout(dns.promises.resolveMx(domain), 5000);
      if (mx && mx.length > 0) {
        return {
          email: normalized,
          status: 'valid',
          message: `Mail server found for ${domain} — this email can receive mail.`
        };
      }
    } catch (err: any) {
      // No MX records (or lookup failed) — fall through to the A-record check.
      if (err?.message === 'DNS timeout') timedOut = true;
    }

    try {
      const aRecords = await withTimeout(dns.promises.resolve4(domain), 5000);
      if (aRecords && aRecords.length > 0) {
        return {
          email: normalized,
          status: 'no-mx',
          message: `${domain} exists but has no mail server (MX record) — delivery will likely fail.`
        };
      }
    } catch (err: any) {
      if (err?.message === 'DNS timeout') timedOut = true;
      // Domain does not resolve at all.
    }

    if (timedOut) {
      return {
        email: normalized,
        status: 'unknown',
        message: 'Could not verify this email right now (DNS check timed out).'
      };
    }

    return invalid(`Domain ${domain} does not exist — this email cannot receive mail.`);
  }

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

  /**
   * Resolve an attachment for download. Access mirrors getEmail: the
   * mailbox must belong to the signed-in user; a mailbox-scope session
   * (webmail login) is additionally pinned to its own mailbox.
   * Returns null when the row or the file on disk is missing.
   */
  public static async getAttachmentForDownload(userId: string, attachmentId: string, mailboxId?: string) {
    const attachment = await prisma.attachment.findFirst({
      where: {
        id: attachmentId,
        email: {
          account: { userId },
          ...(mailboxId ? { accountId: mailboxId } : {})
        }
      }
    });
    if (!attachment) return null;

    const uploadsRoot = path.resolve(__dirname, '../../../uploads');
    const absolute = path.resolve(__dirname, '../../../', attachment.storagePath);
    if (!absolute.startsWith(uploadsRoot + path.sep)) return null;
    try {
      const stat = await fs.promises.stat(absolute);
      if (!stat.isFile()) return null;
    } catch {
      return null;
    }
    return { attachment, absolutePath: absolute };
  }
}
