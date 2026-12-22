import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { prisma } from '../../db';
import { HostingerService } from '../hostinger/hostinger.service';

export interface StorageBreakdown {
  storageQuotaBytes: string;
  storageUsedBytes: string;
  availableBytes: string;
  usagePercent: number;
  emailCount: number;
  formattedUsed: string;
  formattedQuota: string;
}

export class StorageService {
  /**
   * Storage belongs to the main domain owner. A sub-user (created via
   * User Management and assigned a domain) shares the owner's storage
   * pool: their mailboxes' usage counts against the owner's quota, and
   * the sub-user sees the owner's pool — never a separate one.
   */
  public static async resolveStorageOwnerId(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { parentId: true } });
    return user?.parentId || userId;
  }

  /** Keep every row of the same mailbox (owner + sub-user links) on one usage figure. */
  private static async propagateUsedBytes(accountId: string, totalBytes: bigint): Promise<void> {
    const account = await prisma.emailAccount.findUnique({ where: { id: accountId }, select: { email: true } });
    if (!account) return;
    await prisma.emailAccount.updateMany({
      where: { email: account.email },
      data: { storageUsedBytes: totalBytes }
    });
  }

  /**
   * Recalculate exact storage used by an email account by summing sizeBytes of active emails in local database.
   */
  public static async recalculateAccountStorage(accountId: string): Promise<bigint> {
    const agg = await prisma.email.aggregate({
      where: {
        accountId,
        deletedAt: null
      },
      _sum: {
        sizeBytes: true
      }
    });

    const totalBytes = BigInt(agg._sum.sizeBytes || 0);

    await this.propagateUsedBytes(accountId, totalBytes);

    return totalBytes;
  }

  /**
   * Recalculate storage for all active email accounts across the entire platform.
   */
  public static async recalculateAllAccounts(): Promise<void> {
    const accounts = await prisma.emailAccount.findMany({
      select: { id: true, email: true }
    });

    for (const acc of accounts) {
      try {
        const used = await this.recalculateAccountStorage(acc.id);
        console.log(`[StorageService] Initialized storage for ${acc.email}: ${this.formatBytes(used)}`);
      } catch (err: any) {
        console.warn(`[StorageService] Failed recalculating storage for ${acc.email}:`, err.message);
      }
    }
  }

  /**
   * Increment account storage when an email is created or sent locally.
   */
  public static async incrementAccountStorage(accountId: string, sizeBytes: number): Promise<void> {
    if (sizeBytes <= 0) return;
    const account = await prisma.emailAccount.findUnique({ where: { id: accountId }, select: { email: true } });
    if (!account) return;
    await prisma.emailAccount.updateMany({
      where: { email: account.email },
      data: {
        storageUsedBytes: {
          increment: BigInt(sizeBytes)
        }
      }
    });
  }

  /**
   * Returns overall user storage usage against user.storageQuotaBytes.
   * Individual per-mailbox assigned quotas are NOT counted against total storage.
   */
  public static async getUserStorageSummary(userId: string): Promise<{
    totalQuotaBytes: bigint;
    totalUsedBytes: bigint;
    availableBytes: bigint;
    isQuotaFull: boolean;
  } | null> {
    const ownerId = await this.resolveStorageOwnerId(userId);
    const user = await prisma.user.findUnique({
      where: { id: ownerId },
      include: {
        emailAccounts: {
          select: { storageUsedBytes: true }
        }
      }
    });

    if (!user) return null;

    const totalQuotaBytes = BigInt(user.storageQuotaBytes || 0);
    const totalUsedBytes = user.emailAccounts.reduce(
      (sum, a) => sum + BigInt(a.storageUsedBytes || 0),
      BigInt(0)
    );
    const availableBytes = totalQuotaBytes > totalUsedBytes ? totalQuotaBytes - totalUsedBytes : BigInt(0);
    const isQuotaFull = totalUsedBytes >= totalQuotaBytes;

    return {
      totalQuotaBytes,
      totalUsedBytes,
      availableBytes,
      isQuotaFull
    };
  }

  /**
   * Check if user has sufficient total storage capacity remaining (actual used vs total account storage).
   * Assigned storage per mailbox is NOT enforced or counted against total capacity.
   */
  public static async hasAvailableStorage(userId: string, accountId: string, additionalBytes: number): Promise<boolean> {
    const ownerId = await this.resolveStorageOwnerId(userId);
    const user = await prisma.user.findUnique({
      where: { id: ownerId },
      include: {
        emailAccounts: {
          select: { id: true, email: true, storageUsedBytes: true }
        }
      }
    });

    if (!user) return false;

    // The mailbox may be the sub-user's linked row; its owner row is what
    // counts against the pool, so match by mailbox email either way.
    const ownAccount = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId },
      select: { email: true }
    });
    if (!ownAccount) return false;
    const account = user.emailAccounts.find((a) => a.email === ownAccount.email);
    if (!account) return false;

    const totalQuotaBytes = BigInt(user.storageQuotaBytes || 0);
    const totalUsedAcrossAccounts = user.emailAccounts.reduce(
      (sum, a) => sum + BigInt(a.storageUsedBytes || 0),
      BigInt(0)
    );

    if (totalUsedAcrossAccounts >= totalQuotaBytes) {
      return false;
    }

    if (totalUsedAcrossAccounts + BigInt(Math.max(0, additionalBytes)) > totalQuotaBytes) {
      return false;
    }

    return true;
  }

  /**
   * Format bytes into clean human readable string (B, KB, MB, GB).
   */
  public static formatBytes(bytes: bigint | number | string): string {
    const n = typeof bytes === 'bigint' ? Number(bytes) : Number(bytes);
    if (isNaN(n) || n <= 0) return '0 MB';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  /**
   * Get detailed storage breakdown for an email account.
   */
  public static async getAccountStorageBreakdown(accountId: string): Promise<StorageBreakdown | null> {
    const account = await prisma.emailAccount.findUnique({
      where: { id: accountId },
      include: {
        _count: {
          select: {
            emails: {
              where: { deletedAt: null }
            }
          }
        }
      }
    });

    if (!account) return null;

    const used = BigInt(account.storageUsedBytes || 0);
    const quota = BigInt(account.storageQuotaBytes || 1073741824);
    const avail = quota > used ? quota - used : BigInt(0);
    const percent = quota > 0 ? Math.min(100, Math.round((Number(used) / Number(quota)) * 100)) : 0;

    return {
      storageQuotaBytes: quota.toString(),
      storageUsedBytes: used.toString(),
      availableBytes: avail.toString(),
      usagePercent: percent,
      emailCount: account._count.emails,
      formattedUsed: this.formatBytes(used),
      formattedQuota: this.formatBytes(quota)
    };
  }

  /**
   * Hostinger Zero-Bounce Engine:
   * Inspects Hostinger IMAP server mailbox and auto-prunes already-vaulted emails
   * so Hostinger mailbox quota never fills up and inbound mail never bounces!
   */
  public static async checkAndPruneHostingerMailbox(
    client: ImapFlow,
    accountId: string
  ): Promise<{ prunedCount: number; freedBytes: number; quotaStatus: string }> {
    const config = await HostingerService.getConfig();

    if (!config.autoPruneHostinger) {
      return { prunedCount: 0, freedBytes: 0, quotaStatus: 'Auto-prune disabled' };
    }

    let isNearQuota = false;
    let quotaSummary = 'Hostinger IMAP quota unconstrained';

    // 1. Try querying IMAP QUOTA extension
    try {
      const quota = await client.getQuota('INBOX');
      if (quota && quota.storage && quota.storage.limit > 0) {
        const usageRatio = quota.storage.used / quota.storage.limit;
        const usagePercent = Math.round(usageRatio * 100);
        quotaSummary = `Hostinger IMAP Quota: ${usagePercent}% used (${quota.storage.used}/${quota.storage.limit})`;
        if (usagePercent >= (config.pruneThresholdPercent || 75)) {
          isNearQuota = true;
          console.log(`[StorageService] Hostinger quota threshold exceeded (${usagePercent}% >= ${config.pruneThresholdPercent}%). Initiating zero-bounce offload pruning.`);
        }
      }
    } catch {
      // Server does not support GETQUOTA or QUOTA extension
    }

    let prunedCount = 0;
    let freedBytes = 0;

    // Check INBOX for emails already safely preserved in our local database
    const lock = await client.getMailboxLock('INBOX');
    try {
      const status = client.mailbox;
      if (!status || status.exists === 0) {
        return { prunedCount: 0, freedBytes: 0, quotaStatus: quotaSummary };
      }

      // If near quota threshold or mailbox has more than 100 messages, prune vaulted emails
      if (isNearQuota || status.exists > 100) {
        const candidates: Array<{ uid: number; size: number }> = [];
        for await (const msg of client.fetch('1:*', { envelope: true, uid: true, size: true, source: true })) {
          if (!msg.envelope || !msg.uid || !msg.source) continue;

          const rawId = msg.envelope.messageId || '';
          if (!rawId) continue;

          // Check if this email exists safely in our local database
          const vaultedEmail = await prisma.email.findFirst({
            where: {
              accountId,
              messageId: rawId
            }
          });

          // If safely vaulted and stored on our platform:
          if (vaultedEmail) {
            // Sync currently stores message bodies only. Keep the server's copy
            // when it contains attachments, including inline images.
            const parsed = await simpleParser(msg.source);
            if (parsed.attachments.length > 0) continue;
            candidates.push({ uid: msg.uid, size: msg.size || 0 });
            if (candidates.length >= 50) break;
          }
        }

        // ImapFlow cannot issue another command while a FETCH iterator is open.
        for (const candidate of candidates) {
          try {
            await client.messageDelete(String(candidate.uid), { uid: true });
            prunedCount++;
            freedBytes += candidate.size;
          } catch (delErr: any) {
            console.warn(`[StorageService] Could not prune UID ${candidate.uid} from Hostinger:`, delErr.message);
          }
        }

        if (prunedCount > 0) {
          console.log(`[StorageService] Zero-Bounce Active: Offloaded ${prunedCount} emails (~${this.formatBytes(freedBytes)}) from Hostinger server to Local Platform Vault for account ${accountId}.`);
        }
      }
    } catch (err: any) {
      console.warn(`[StorageService] Hostinger pruning lock warning:`, err.message);
    } finally {
      lock.release();
    }

    return {
      prunedCount,
      freedBytes,
      quotaStatus: quotaSummary
    };
  }
}
