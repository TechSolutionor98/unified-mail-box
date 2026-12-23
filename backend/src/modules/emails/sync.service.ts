import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { prisma, EmailDirection, EmailStatus, FolderType } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { sanitizeString, safeSnippet } from '../../utils/sanitize';
import { StorageService } from './storage.service';

type SyncResult = {
  synced: number;
  skipped: number;
  skippedDueToQuota: number;
  quotaExceeded: boolean;
  foldersChecked: string[];
};

export class SyncService {
  /**
   * In-flight syncs per account. Webmail now auto-syncs on login and every
   * few minutes, so an auto-sync can overlap a manual Sync click — share
   * the running sync instead of opening a second IMAP session.
   */
  private static inFlight = new Map<string, Promise<SyncResult>>();

  /**
   * Sync an account's emails from IMAP into our database, deduped by
   * Message-ID (envelope-first, so stored mail is not re-downloaded).
   * Recent = latest 250 INBOX + latest 125 Sent. syncAll = the mailbox's
   * full previous history; webmail login triggers it in the background
   * so old mail is saved to our DB automatically. Storage quota can
   * pause either run part-way (quotaExceeded in the result).
   */
  public static syncAccount(
    userId: string,
    accountId: string,
    limitMessages = 250,
    syncAll = false
  ): Promise<SyncResult> {
    const key = `${userId}:${accountId}:${syncAll ? 'all' : 'recent'}`;
    // A running FULL sync already covers a recent request (login trigger
    // + frontend auto-sync + periodic check must not open parallel IMAP
    // sessions for the same mailbox).
    const runningAll = this.inFlight.get(`${userId}:${accountId}:all`);
    if (runningAll) return runningAll;
    const running = this.inFlight.get(key);
    if (running) return running;
    // Full requested while a recent sync is mid-flight: queue the full
    // run right behind it instead of running both at once. Registered
    // under the 'all' key immediately so later callers share it.
    const start = () => this.syncAccountInternal(userId, accountId, limitMessages, syncAll);
    const runningRecent = syncAll ? this.inFlight.get(`${userId}:${accountId}:recent`) : undefined;
    const promise = (runningRecent ? runningRecent.catch(() => undefined).then(start) : start())
      .finally(() => {
        if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
      });
    this.inFlight.set(key, promise);
    return promise;
  }

  private static async syncAccountInternal(
    userId: string,
    accountId: string,
    limitMessages = 250,
    syncAll = false
  ): Promise<SyncResult> {
    const account = await prisma.emailAccount.findFirst({
      where: { id: accountId, userId }
    });

    if (!account) {
      throw new Error('Account not found or access denied');
    }

    if ((account as any).receiveSuspended) {
      // Receiving suspended by administrator: do not pull new mail in.
      // Mail keeps arriving at Hostinger and syncs when set back to Allow.
      return { synced: 0, skipped: 0, skippedDueToQuota: 0, quotaExceeded: false, foldersChecked: [] };
    }

    if (!account.encryptedCredentials) {
      throw new Error(`Account ${account.email} has no credentials configured yet (status: ${account.status})`);
    }

    const credentials = defaultVault.decrypt<any>(account.encryptedCredentials);

    const client = new ImapFlow({
      host: credentials.imapHost,
      port: credentials.imapPort,
      secure: credentials.imapSecure,
      auth: {
        user: credentials.imapUser,
        pass: credentials.imapPassword
      },
      tls: {
        rejectUnauthorized: false
      },
      logger: false,
      emitLogs: false
    });

    let synced = 0;
    let skipped = 0;
    let skippedDueToQuota = 0;
    let quotaExceeded = false;

    const userSummary = await StorageService.getUserStorageSummary(userId);
    const quotaState = {
      totalQuotaBytes: userSummary ? userSummary.totalQuotaBytes : BigInt(10737418240),
      runningUsedBytes: userSummary ? userSummary.totalUsedBytes : BigInt(0),
      quotaExceeded: userSummary ? userSummary.isQuotaFull : false,
      skippedDueToQuota: 0
    };

    const foldersChecked: string[] = [];

    if (quotaState.quotaExceeded) {
      const usedFmt = StorageService.formatBytes(quotaState.runningUsedBytes);
      const totalFmt = StorageService.formatBytes(quotaState.totalQuotaBytes);
      const msg = `Storage limit reached (${usedFmt} / ${totalFmt} used). Cannot receive or save new emails until storage is freed.`;
      await prisma.emailAccount.update({
        where: { id: account.id },
        data: { errorMessage: msg }
      });
      return {
        synced: 0,
        skipped: 0,
        skippedDueToQuota: 1,
        quotaExceeded: true,
        foldersChecked
      };
    }

    try {
      await client.connect();

      // Check INBOX
      const inboxLimit = syncAll ? 0 : limitMessages;
      const inboxResult = await this.syncMailbox(client, account.id, 'INBOX', FolderType.INBOX, EmailDirection.INBOUND, inboxLimit, quotaState);
      synced += inboxResult.synced;
      skipped += inboxResult.skipped;
      foldersChecked.push('INBOX');

      // Check Sent (only if quota still has room)
      if (!quotaState.quotaExceeded) {
        const mailboxes = await client.list();
        const sentBox = mailboxes.find(
          (m) =>
            m.specialUse === '\\Sent' ||
            m.name.toLowerCase() === 'sent' ||
            m.name.toLowerCase().includes('sent')
        );

        if (sentBox) {
          const sentLimit = syncAll ? 0 : Math.max(50, Math.floor(limitMessages / 2));
          const sentResult = await this.syncMailbox(client, account.id, sentBox.path, FolderType.SENT, EmailDirection.OUTBOUND, sentLimit, quotaState);
          synced += sentResult.synced;
          skipped += sentResult.skipped;
          foldersChecked.push(sentBox.name);
        }
      }

      skippedDueToQuota = quotaState.skippedDueToQuota;
      quotaExceeded = quotaState.quotaExceeded;

      // Check Hostinger IMAP quota & execute Auto-Offload buffer pruning before logging out
      await StorageService.checkAndPruneHostingerMailbox(client, account.id).catch((pruneErr) => {
        console.warn(`[SyncService] Hostinger zero-bounce check notice:`, pruneErr.message);
      });

      await client.logout();

      // Recalculate storage used on local platform vault
      const totalUsedBytes = await StorageService.recalculateAccountStorage(account.id);

      const quotaErrorMessage = quotaExceeded
        ? `Storage limit reached (${StorageService.formatBytes(quotaState.runningUsedBytes)} / ${StorageService.formatBytes(quotaState.totalQuotaBytes)} used). Some new emails could not be saved.`
        : null;

      // Update account sync state
      await prisma.emailAccount.update({
        where: { id: account.id },
        data: {
          storageUsedBytes: totalUsedBytes,
          lastSyncAt: new Date(),
          errorMessage: quotaErrorMessage,
          status: 'ACTIVE'
        }
      });

      // Write sync log
      await prisma.syncLog.create({
        data: {
          accountId: account.id,
          status: quotaExceeded && synced === 0 ? 'FAILED' : 'SUCCESS',
          itemsSynced: synced,
          error: quotaErrorMessage,
          completedAt: new Date()
        }
      });

      if (synced > 0) {
        // Real-time admin notification (no-op unless Pusher keys saved).
        import('../admin/pusher.service')
          .then(({ PusherService }) => PusherService.notify('new-mail', {
            title: 'New mail synced',
            message: `${synced} new mail(s) saved for ${account.email}`,
            email: account.email,
            count: synced,
            at: new Date().toISOString()
          }))
          .catch(() => {});
      }

      return { synced, skipped, skippedDueToQuota, quotaExceeded, foldersChecked };
    } catch (err: any) {
      await prisma.emailAccount.update({
        where: { id: account.id },
        data: {
          errorMessage: err.message
        }
      });

      await prisma.syncLog.create({
        data: {
          accountId: account.id,
          status: 'FAILED',
          itemsSynced: synced,
          error: err.message,
          completedAt: new Date()
        }
      });

      throw err;
    }
  }

  private static async syncMailbox(
    client: ImapFlow,
    accountId: string,
    mailboxPath: string,
    folderType: FolderType,
    direction: EmailDirection,
    limit: number,
    quotaState: {
      totalQuotaBytes: bigint;
      runningUsedBytes: bigint;
      quotaExceeded: boolean;
      skippedDueToQuota: number;
    }
  ): Promise<{ synced: number; skipped: number }> {
    let synced = 0;
    let skipped = 0;

    if (quotaState.runningUsedBytes >= quotaState.totalQuotaBytes) {
      quotaState.quotaExceeded = true;
      return { synced: 0, skipped: 0 };
    }

    const lock = await client.getMailboxLock(mailboxPath);
    try {
      const status = client.mailbox;
      if (!status || status.exists === 0) {
        return { synced: 0, skipped: 0 };
      }

      const totalMessages = status.exists;
      const startSeq = (limit > 0 && limit < totalMessages)
        ? Math.max(1, totalMessages - limit + 1)
        : 1;
      const sequence = `${startSeq}:*`;

      // Envelope-first pass: list Message-IDs without downloading bodies,
      // so a login auto-sync only fetches mail that is not stored yet
      // instead of re-downloading the whole recent window every time.
      const candidates: Array<{ uid: number; messageId: string | null }> = [];
      for await (const message of client.fetch(sequence, { envelope: true, uid: true })) {
        if (!message.uid) continue;
        const rawId = message.envelope?.messageId
          ? sanitizeString(message.envelope.messageId).substring(0, 450)
          : null;
        candidates.push({ uid: message.uid, messageId: rawId });
      }
      if (candidates.length === 0) {
        return { synced: 0, skipped: 0 };
      }

      const knownIds = candidates.map((c) => c.messageId).filter((id): id is string => Boolean(id));
      const existingRows = knownIds.length > 0
        ? await prisma.email.findMany({
            where: { accountId, messageId: { in: knownIds } },
            select: { messageId: true }
          })
        : [];
      const existingIds = new Set(existingRows.map((row) => row.messageId));
      const newUids = candidates
        .filter((c) => {
          if (c.messageId && existingIds.has(c.messageId)) {
            skipped++;
            return false;
          }
          return true;
        })
        .map((c) => c.uid);
      if (newUids.length === 0) {
        return { synced, skipped };
      }

      // Fetch new bodies in UID batches (full sync can be thousands).
      for (let offset = 0; offset < newUids.length && !quotaState.quotaExceeded; offset += 100) {
        const batch = newUids.slice(offset, offset + 100);
        for await (const message of client.fetch(batch.join(','), { source: true, flags: true, envelope: true, uid: true, size: true }, { uid: true })) {
          if (!message.source) continue;

          try {
            const parsed = await simpleParser(message.source);
            const rawMessageId = parsed.messageId || `<${message.uid || Date.now()}@synced.local>`;
            const messageId = sanitizeString(rawMessageId).substring(0, 450);

            // Envelope had no Message-ID (or it differed): dedupe again on
            // the parsed ID before inserting.
            if (existingIds.has(messageId)) {
              skipped++;
              continue;
            }
            const existing = await prisma.email.findFirst({
              where: {
                accountId,
                messageId
              }
            });

            if (existing) {
              existingIds.add(messageId);
              skipped++;
              continue;
            }

            const msgSizeBytes = message.source ? message.source.length : (message.size || 0);
            if (
              quotaState.runningUsedBytes >= quotaState.totalQuotaBytes ||
              quotaState.runningUsedBytes + BigInt(msgSizeBytes) > quotaState.totalQuotaBytes
            ) {
              quotaState.quotaExceeded = true;
              quotaState.skippedDueToQuota++;
              break;
            }

            const fromText = sanitizeString(parsed.from?.text || parsed.from?.value[0]?.address || 'Unknown Sender');
            const toArray = parsed.to
              ? Array.isArray(parsed.to)
                ? parsed.to.map((t) => sanitizeString(t.text))
                : [sanitizeString(parsed.to.text)]
              : [];
            const ccArray = parsed.cc
              ? Array.isArray(parsed.cc)
                ? parsed.cc.map((c) => sanitizeString(c.text))
                : [sanitizeString(parsed.cc.text)]
              : [];

            const subject = sanitizeString(parsed.subject || '(No Subject)');
            const bodyText = sanitizeString(parsed.text || '');
            const bodyHtml = sanitizeString(parsed.html || parsed.textAsHtml || parsed.text || '');
            const snippet = safeSnippet(bodyText || subject, 150);
            const isRead = message.flags ? message.flags.has('\\Seen') : false;
            const isStarred = message.flags ? message.flags.has('\\Flagged') : false;
            const receivedDate = parsed.date || new Date();

            await prisma.email.create({
              data: {
                accountId,
                messageId,
                from: fromText,
                to: toArray,
                cc: ccArray,
                subject,
                bodyText,
                bodyHtml,
                snippet,
                direction,
                status: EmailStatus.RECEIVED,
                folder: folderType,
                isRead,
                isStarred,
                receivedAt: receivedDate,
                sentAt: direction === EmailDirection.OUTBOUND ? receivedDate : null,
                sizeBytes: msgSizeBytes
              }
            });

            existingIds.add(messageId);
            quotaState.runningUsedBytes += BigInt(msgSizeBytes);
            synced++;
          } catch (parseErr) {
            console.warn(`[SyncService] Could not parse message UID ${message.uid}:`, parseErr);
          }
        }
      }
    } finally {
      lock.release();
    }

    return { synced, skipped };
  }
}
