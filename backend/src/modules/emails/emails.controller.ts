import type { Request, Response, NextFunction } from 'express';
import { sendEmailSchema, listEmailsQuerySchema, draftEmailSchema } from '../../types';
import { EmailSenderService } from './email-sender.service';
import { EmailsService } from './emails.service';
import { SyncService } from './sync.service';
import { FolderType } from '../../db';
import { z } from 'zod';
import * as fs from 'fs';

export class EmailsController {
  public static async send(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = sendEmailSchema.parse(req.body);
      const email = await EmailSenderService.sendEmail(req.user!.id, validated);
      res.status(201).json({
        success: true,
        message: 'Email queued for transmission',
        data: email
      });
    } catch (error) {
      next(error);
    }
  }

  public static async saveDraft(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = draftEmailSchema.parse(req.body);
      const draft = await EmailsService.saveDraft(req.user!.id, validated);
      res.status(201).json({
        success: true,
        message: 'Draft saved',
        data: draft
      });
    } catch (error) {
      next(error);
    }
  }

  public static async checkRecipient(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = (req.query.email as string | undefined)?.trim();
      if (!email) {
        res.status(400).json({ success: false, error: 'email query parameter is required' });
        return;
      }
      const result = await EmailsService.checkRecipient(req.user!.id, email);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = listEmailsQuerySchema.parse(req.query);
      const result = await EmailsService.listEmails(req.user!.id, validated);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async folderCounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const accountId = req.query.accountId as string;
      if (!accountId) {
        res.status(400).json({ success: false, error: 'accountId is required' });
        return;
      }
      const counts = await EmailsService.getFolderCounts(req.user!.id, accountId);
      res.status(200).json({ success: true, data: counts });
    } catch (error) {
      next(error);
    }
  }

  public static async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = await EmailsService.getEmail(req.user!.id, req.params.id);
      res.status(200).json({ success: true, data: email });
    } catch (error) {
      next(error);
    }
  }

  public static async moveToFolder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { folder } = z.object({ folder: z.nativeEnum(FolderType) }).parse(req.body);
      const updated = await EmailsService.moveToFolder(req.user!.id, req.params.id, folder);
      res.status(200).json({ success: true, message: `Moved to ${folder}`, data: updated });
    } catch (error) {
      next(error);
    }
  }

  public static async toggleStar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await EmailsService.toggleStar(req.user!.id, req.params.id);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  }

  public static async toggleRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await EmailsService.toggleRead(req.user!.id, req.params.id);
      res.status(200).json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  }

  public static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await EmailsService.deleteEmail(req.user!.id, req.params.id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  public static async triggerSync(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { accountId, limit, syncAll } = req.body as { accountId: string; limit?: number; syncAll?: boolean };
      if (!accountId) {
        res.status(400).json({ success: false, error: 'accountId is required' });
        return;
      }
      const syncResult = await SyncService.syncAccount(
        req.user!.id,
        accountId,
        limit !== undefined ? limit : 250,
        Boolean(syncAll)
      );
      if (syncResult.quotaExceeded && syncResult.synced === 0) {
        res.status(413).json({
          success: false,
          error: 'Account storage limit reached. Cannot receive or save new emails until storage is freed or upgraded.',
          data: syncResult
        });
        return;
      }
      res.status(200).json({
        success: true,
        message: syncResult.quotaExceeded
          ? `Synced ${syncResult.synced} emails, then paused: Total account storage limit reached.`
          : `Sync completed: ${syncResult.synced} new emails saved (${syncResult.skipped} already in DB).`,
        data: syncResult
      });
    } catch (error) {
      next(error);
    }
  }

  public static async downloadAttachment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const found = await EmailsService.getAttachmentForDownload(
        req.user!.id,
        req.params.attachmentId,
        (req.user as any)?.mailboxId
      );
      if (!found) {
        res.status(404).json({ success: false, error: 'Attachment not found' });
        return;
      }
      const { attachment, absolutePath } = found;
      const safeName = attachment.filename.replace(/["\r\n]/g, '_');
      res.setHeader('Content-Type', attachment.contentType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`);
      res.setHeader('Content-Length', String(attachment.sizeBytes));
      fs.createReadStream(absolutePath).pipe(res);
    } catch (error) {
      next(error);
    }
  }
}
