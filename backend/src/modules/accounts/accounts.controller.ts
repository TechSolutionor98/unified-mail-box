import type { Request, Response, NextFunction } from 'express';
import { connectImapSmtpSchema } from '../../types';
import { AccountsService } from './accounts.service';
import { GoogleOAuthService } from './google-oauth';
import { MicrosoftOAuthService } from './microsoft-oauth';
import { AccountProvider } from '../../db';
import { env } from '../../config/env';

export class AccountsController {
  public static async detect(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const email = req.query.email as string;
      if (!email) {
        res.status(400).json({ success: false, error: 'Email query parameter is required' });
        return;
      }
      const detection = await AccountsService.detectProvider(email);
      res.status(200).json({ success: true, data: detection });
    } catch (error) {
      next(error);
    }
  }

  public static async testConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = connectImapSmtpSchema.parse(req.body);
      const result = await AccountsService.testConnection(validated);
      res.status(200).json({ success: result.success, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async connectImap(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = connectImapSmtpSchema.parse(req.body);
      const account = await AccountsService.connectImap(req.user!.id, validated);
      res.status(201).json({
        success: true,
        message: 'Email account connected successfully',
        data: account
      });
    } catch (error) {
      next(error);
    }
  }

  public static async listAccounts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const accounts = await AccountsService.listUserAccounts(req.user!.id);
      res.status(200).json({ success: true, data: accounts });
    } catch (error) {
      next(error);
    }
  }

  public static async getAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const account = await AccountsService.getAccount(req.user!.id, req.params.id);
      res.status(200).json({ success: true, data: account });
    } catch (error) {
      next(error);
    }
  }

  public static async pauseSync(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await AccountsService.pauseSync(req.user!.id, req.params.id);
      res.status(200).json({ success: true, message: 'Sync paused', data: updated });
    } catch (error) {
      next(error);
    }
  }

  public static async resumeSync(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await AccountsService.resumeSync(req.user!.id, req.params.id);
      res.status(200).json({ success: true, message: 'Sync resumed', data: updated });
    } catch (error) {
      next(error);
    }
  }

  public static async disconnect(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AccountsService.disconnectAccount(req.user!.id, req.params.id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  // Google OAuth Handlers
  public static async getGoogleUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!GoogleOAuthService.isConfigured()) {
        res.status(400).json({
          success: false,
          code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
          error: 'Google OAuth is not configured in backend/.env. Please configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or connect directly using the "Any Provider (IMAP / SMTP)" tab with a Gmail App Password.'
        });
        return;
      }
      const state = req.user!.id;
      const url = GoogleOAuthService.getAuthUrl(state);
      res.status(200).json({ success: true, data: { url } });
    } catch (error) {
      next(error);
    }
  }

  public static async googleCallback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code, state, error: oauthError } = req.query as { code?: string; state?: string; error?: string };
      if (oauthError) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=${encodeURIComponent(oauthError)}`);
        return;
      }
      if (!code) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=missing_code`);
        return;
      }

      const tokenData = await GoogleOAuthService.exchangeCode(code);
      const userId = state || req.user?.id;

      if (!userId) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=user_session_not_found`);
        return;
      }

      await AccountsService.connectOAuth(userId, AccountProvider.GMAIL, {
        email: tokenData.email,
        displayName: tokenData.name,
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiresIn: tokenData.expiresIn
      });

      res.redirect(`${env.CLIENT_URL}/inbox?connected=${encodeURIComponent(tokenData.email)}`);
    } catch (error: any) {
      const msg = error?.response?.data?.error_description || error?.message || 'Failed to authenticate with Google';
      res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=${encodeURIComponent(msg)}`);
    }
  }

  // Microsoft OAuth Handlers
  public static async getMicrosoftUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!MicrosoftOAuthService.isConfigured()) {
        res.status(400).json({
          success: false,
          code: 'MICROSOFT_OAUTH_NOT_CONFIGURED',
          error: 'Microsoft OAuth is not configured in backend/.env. Please configure MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET, or connect directly using the "Any Provider (IMAP / SMTP)" tab.'
        });
        return;
      }
      const state = req.user!.id;
      const url = MicrosoftOAuthService.getAuthUrl(state);
      res.status(200).json({ success: true, data: { url } });
    } catch (error) {
      next(error);
    }
  }

  public static async microsoftCallback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code, state, error: oauthError } = req.query as { code?: string; state?: string; error?: string };
      if (oauthError) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=${encodeURIComponent(oauthError)}`);
        return;
      }
      if (!code) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=missing_code`);
        return;
      }

      const tokenData = await MicrosoftOAuthService.exchangeCode(code);
      const userId = state || req.user?.id;

      if (!userId) {
        res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=user_session_not_found`);
        return;
      }

      await AccountsService.connectOAuth(userId, AccountProvider.OUTLOOK, {
        email: tokenData.email,
        displayName: tokenData.name,
        accessToken: tokenData.accessToken,
        refreshToken: tokenData.refreshToken,
        expiresIn: tokenData.expiresIn
      });

      res.redirect(`${env.CLIENT_URL}/inbox?connected=${encodeURIComponent(tokenData.email)}`);
    } catch (error: any) {
      const msg = error?.response?.data?.error_description || error?.message || 'Failed to authenticate with Microsoft';
      res.redirect(`${env.CLIENT_URL}/inbox?oauth_error=${encodeURIComponent(msg)}`);
    }
  }

  // --- New User Email Request & Storage Quota Handlers ---

  public static async requestMail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password, displayName, storageQuotaBytes, notes } = req.body;
      if (!email || typeof email !== 'string') {
        res.status(400).json({ success: false, error: 'Valid email address is required' });
        return;
      }
      if (!password || typeof password !== 'string') {
        res.status(400).json({ success: false, error: 'Mailbox password is required for setup' });
        return;
      }

      const account = await AccountsService.requestEmailAccount(req.user!.id, {
        email,
        password,
        displayName,
        storageQuotaBytes,
        notes
      });

      res.status(201).json({
        success: true,
        message: 'Mailbox setup request submitted successfully! An administrator will configure DNS and server connectivity.',
        data: account
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMyRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AccountsService.getUserRequestsWithStats(req.user!.id);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async updateQuota(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { storageQuotaBytes } = req.body;
      if (!storageQuotaBytes) {
        res.status(400).json({ success: false, error: 'storageQuotaBytes is required' });
        return;
      }
      const updated = await AccountsService.updateMailStorageQuota(req.user!.id, req.params.id, storageQuotaBytes);
      res.status(200).json({ success: true, message: 'Mail storage quota updated successfully', data: updated });
    } catch (error) {
      next(error);
    }
  }
}
