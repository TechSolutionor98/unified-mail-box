import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { prisma, EmailDirection, EmailStatus, FolderType, AccountProvider } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { AuditService } from '../audit/audit.service';
import { EmailQueueService } from './email-queue.service';
import { sanitizeString, safeSnippet, sanitizeStringArray } from '../../utils/sanitize';
import { StorageService } from './storage.service';
import type { SendEmailInput } from '../../types';

export class EmailSenderService {
  /**
   * Enqueue email for transmission.
   */
  public static async sendEmail(userId: string, input: SendEmailInput) {
    // 1. Verify user account ownership and fetch account
    const account = await prisma.emailAccount.findFirst({
      where: {
        id: input.accountId,
        userId
      },
      include: {
        user: true
      }
    });

    if (!account) {
      const err = new Error('Email account not found or access denied');
      (err as any).statusCode = 404;
      throw err;
    }

    if ((account as any).sendRestriction === 'SUSPEND') {
      const err = new Error('Sending outgoing email is suspended for this account by the administrator.');
      (err as any).statusCode = 403;
      throw err;
    }
    if ((account as any).sendRestriction === 'HOLD') {
      const err = new Error('Outgoing email for this account is on hold by the administrator. Your message was not sent.');
      (err as any).statusCode = 403;
      throw err;
    }

    if (account.status !== 'ACTIVE') {
      const err = new Error(`Email account is currently ${account.status}. Please resume or reconnect.`);
      (err as any).statusCode = 400;
      throw err;
    }

    // 2. Check user's daily send limit
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const sentTodayCount = await prisma.email.count({
      where: {
        account: { userId },
        direction: EmailDirection.OUTBOUND,
        sentAt: { gte: today }
      }
    });

    if (sentTodayCount >= account.user.dailySendLimit) {
      const err = new Error(`Daily sending limit reached (${account.user.dailySendLimit} emails/day)`);
      (err as any).statusCode = 429;
      throw err;
    }

    // 3. Generate Message-ID
    const domain = account.email.split('@')[1] || 'emailhub.local';
    const messageId = `<${Date.now()}.${Math.random().toString(36).substring(2, 10)}@${domain}>`;
    const fromString = sanitizeString(account.displayName
      ? `"${account.displayName}" <${account.email}>`
      : account.email);
    const subjectClean = sanitizeString(input.subject || '(No Subject)');
    const bodyTextClean = sanitizeString(input.bodyText || '');
    const bodyHtmlClean = sanitizeString(input.bodyHtml || input.bodyText || '');
    const snippetClean = safeSnippet(bodyTextClean || subjectClean, 150);

    // Compute message byte size
    const bodyBytes = Buffer.byteLength(bodyHtmlClean || bodyTextClean || '', 'utf8');
    const subjectBytes = Buffer.byteLength(subjectClean, 'utf8');
    const estimatedSizeBytes = bodyBytes + subjectBytes + 1024;

    // Check user's total storage quota (actual used vs total allowed)
    const hasStorage = await StorageService.hasAvailableStorage(account.userId, account.id, estimatedSizeBytes);
    if (!hasStorage) {
      const summary = await StorageService.getUserStorageSummary(account.userId);
      const usedFmt = summary ? StorageService.formatBytes(summary.totalUsedBytes) : 'Full';
      const totalFmt = summary ? StorageService.formatBytes(summary.totalQuotaBytes) : 'Limit';
      const err = new Error(
        `Storage limit reached (${usedFmt} / ${totalFmt} used). Cannot send or save emails until storage is freed or your plan is upgraded.`
      );
      (err as any).statusCode = 413;
      throw err;
    }

    // 4. Save outbound email with status QUEUED
    const emailRecord = await prisma.email.create({
      data: {
        accountId: account.id,
        messageId,
        from: fromString,
        to: sanitizeStringArray(input.to),
        cc: sanitizeStringArray(input.cc || []),
        bcc: sanitizeStringArray(input.bcc || []),
        subject: subjectClean,
        bodyText: bodyTextClean,
        bodyHtml: bodyHtmlClean,
        snippet: snippetClean,
        direction: EmailDirection.OUTBOUND,
        status: EmailStatus.QUEUED,
        folder: FolderType.SENT,
        isRead: true,
        sizeBytes: estimatedSizeBytes
      }
    });

    // Increment account storage in local platform database
    await StorageService.incrementAccountStorage(account.id, estimatedSizeBytes);

    // 5. Enqueue sending job
    await EmailQueueService.enqueueSend({ emailId: emailRecord.id });

    return emailRecord;
  }

  /**
   * Process send job in background queue worker.
   */
  public static async processSendJob(emailId: string): Promise<void> {
    const email = await prisma.email.findUnique({
      where: { id: emailId },
      include: {
        account: {
          include: {
            user: true
          }
        }
      }
    });

    if (!email) {
      console.error(`[EmailSender] Email ${emailId} not found for sending.`);
      return;
    }

    if (email.status === EmailStatus.SENT || email.folder === FolderType.DRAFTS) return;

    // Update status to SENDING
    await prisma.email.update({
      where: { id: emailId },
      data: { status: EmailStatus.SENDING }
    });

    try {
      if (!email.account.encryptedCredentials) {
        throw new Error(`Email account ${email.account.email} has no credentials configured (status: ${email.account.status})`);
      }

      const credentials = defaultVault.decrypt<any>(email.account.encryptedCredentials);

      if (email.account.provider === AccountProvider.IMAP_SMTP) {
        // Build SMTP transporter
        const transporter = nodemailer.createTransport({
          host: credentials.smtpHost,
          port: credentials.smtpPort,
          secure: credentials.smtpSecure,
          auth: {
            user: credentials.smtpUser,
            pass: credentials.smtpPassword
          },
          tls: {
            rejectUnauthorized: false
          },
          connectionTimeout: 15000,
          greetingTimeout: 15000
        });

        // Transmit via SMTP
        const recipientsTo = Array.isArray(email.to) ? email.to : [email.to as string];
        const recipientsCc = Array.isArray(email.cc) ? email.cc : [];
        const recipientsBcc = Array.isArray(email.bcc) ? email.bcc : [];

        const sendResult = await transporter.sendMail({
          from: email.from,
          to: recipientsTo as string[],
          cc: recipientsCc.length > 0 ? (recipientsCc as string[]) : undefined,
          bcc: recipientsBcc.length > 0 ? (recipientsBcc as string[]) : undefined,
          subject: email.subject,
          text: email.bodyText || undefined,
          html: email.bodyHtml || undefined,
          messageId: email.messageId
        });

        // Update database record to SENT
        await prisma.email.update({
          where: { id: email.id },
          data: {
            status: EmailStatus.SENT,
            sentAt: new Date(),
            messageId: sendResult.messageId || email.messageId
          }
        });

        // Optional IMAP APPEND to provider's Sent folder (for non-Gmail accounts)
        if (!credentials.smtpHost.toLowerCase().includes('gmail.com')) {
          this.appendSentFolder(credentials, email).catch((err) => {
            console.warn(`[IMAP APPEND] Could not append to sent folder: ${err.message}`);
          });
        }
      } else {
        throw new Error(`Provider ${email.account.provider} outbound sending not implemented`);
      }

      // Audit Log
      await AuditService.log({
        actorId: email.account.userId,
        action: 'EMAIL_SENT',
        targetUserId: email.account.userId,
        targetType: 'EMAIL',
        targetId: email.id,
        metadata: {
          accountId: email.accountId,
          recipientCount: (Array.isArray(email.to) ? email.to.length : 1),
          subject: email.subject
        }
      }).catch((err) => {
        console.error(`[EmailSender] Could not audit sent email ${email.id}:`, err.message);
      });
    } catch (err: any) {
      console.error(`[EmailSender] Failed transmitting email ${email.id}:`, err.message);

      await prisma.email.update({
        where: { id: email.id },
        data: {
          status: EmailStatus.FAILED
        }
      });
      await prisma.emailAccount.update({
        where: { id: email.accountId },
        data: {
          errorMessage: err.message || 'SMTP transmission failed.'
        }
      });

      throw err;
    }
  }

  /**
   * Append sent email to provider's Sent mailbox via IMAP APPEND.
   */
  private static async appendSentFolder(credentials: any, email: any): Promise<void> {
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
      logger: false
    });

    try {
      await client.connect();
      // Locate Sent mailbox
      const mailboxes = await client.list();
      const sentBox = mailboxes.find(
        (m) =>
          m.specialUse === '\\Sent' ||
          m.name.toLowerCase() === 'sent' ||
          m.name.toLowerCase().includes('sent')
      );

      const targetPath = sentBox ? sentBox.path : 'Sent';

      const rawMessage = [
        `From: ${email.from}`,
        `To: ${(Array.isArray(email.to) ? email.to : [email.to]).join(', ')}`,
        `Subject: ${email.subject}`,
        `Message-ID: ${email.messageId}`,
        `Date: ${new Date().toUTCString()}`,
        `Content-Type: text/html; charset=utf-8`,
        '',
        email.bodyHtml || email.bodyText || ''
      ].join('\r\n');

      await client.append(targetPath, Buffer.from(rawMessage), ['\\Seen'], new Date());
      await client.logout();
    } catch (appendErr: any) {
      // If Hostinger's Sent folder or mailbox quota is full, safely catch and ignore.
      // The email was already dispatched over SMTP and is permanently vaulted in our local platform database.
      console.warn(`[Hostinger IMAP Append] Sent folder append bypassed (${appendErr.message}). Outbound transmission succeeded and email is preserved in local vault.`);
    }
  }
}
