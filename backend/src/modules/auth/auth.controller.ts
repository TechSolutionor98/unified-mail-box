import type { Request, Response, NextFunction } from 'express';
import { loginSchema, registerSchema, reauthSchema } from '../../types';
import { AuthService } from './auth.service';
import { SubUsersService } from '../accounts/sub-users.service';

export class AuthController {
  public static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = registerSchema.parse(req.body);
      const result = await AuthService.register(validated, req);
      res.status(201).json({
        success: true,
        message: 'Business account registered successfully',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = loginSchema.parse(req.body);
      const result = await AuthService.login(validated, req);
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async webmailLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password, accountId } = req.body;
      if (!email || !password) {
        res.status(400).json({ success: false, error: 'Email address and mailbox password are required' });
        return;
      }
      const result = await AuthService.webmailLogin(email, password, req, accountId);
      res.status(200).json({
        success: true,
        message: 'Webmail login successful',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async validateInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.validateInvitation(String(req.query.token || ''));
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async acceptInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.acceptInvitation(
        String(req.body?.token || ''),
        req.body?.password ? String(req.body.password) : undefined
      );
      res.status(200).json({
        success: true,
        message: 'Invitation accepted. Your account is now active — please sign in.',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async declineInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.declineInvitation(String(req.body?.token || ''));
      res.status(200).json({
        success: true,
        message: 'Invitation cancelled. This link no longer works — the account owner will have to send a new invitation.',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async reauthenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = reauthSchema.parse(req.body);
      const reauthToken = await AuthService.reauthenticate(req.user!.id, validated.password);
      res.status(200).json({
        success: true,
        message: 'Re-authentication verified',
        data: {
          reauthToken,
          expiresInSeconds: 300
        }
      });
    } catch (error) {
      next(error);
    }
  }

  public static async changeEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { newEmail, password } = req.body || {};
      const profile = await AuthService.changeEmail(req.user!.id, newEmail, password);
      res.status(200).json({
        success: true,
        message: 'Login email updated. Use the new email next time you sign in.',
        data: profile
      });
    } catch (error) {
      next(error);
    }
  }

  public static async requestEmailChangeOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { currentEmail, newEmail } = req.body || {};
      const result = await AuthService.requestEmailChangeOtp(req.user!.id, currentEmail, newEmail);
      res.status(200).json({
        success: true,
        message: 'Codes sent to both email addresses. Enter both to confirm the change.',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async verifyEmailChangeOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { currentOtp, newOtp } = req.body || {};
      const profile = await AuthService.verifyEmailChangeOtp(req.user!.id, currentOtp, newOtp, req);
      res.status(200).json({
        success: true,
        message: 'Login email updated. Use the new email next time you sign in.',
        data: profile
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, businessName, ownerPhone, businessPhone, businessAddress, businessCity, businessCountry, businessWebsite } =
        req.body || {};
      const profile = await AuthService.updateProfile(req.user!.id, {
        name,
        businessName,
        ownerPhone,
        businessPhone,
        businessAddress,
        businessCity,
        businessCountry,
        businessWebsite
      });
      res.status(200).json({ success: true, message: 'Profile updated', data: profile });
    } catch (error) {
      next(error);
    }
  }

  public static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { currentPassword, newPassword } = req.body || {};
      await AuthService.changePassword(req.user!.id, currentPassword, newPassword, req);
      res.status(200).json({ success: true, message: 'Password changed' });
    } catch (error) {
      next(error);
    }
  }

  public static async exchangeImpersonationHandoff(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.exchangeImpersonationHandoff(req.body?.code, req);
      res.status(200).json({ success: true, message: 'Entering business panel', data: result });
    } catch (error: any) {
      if (error?.statusCode) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return;
      }
      next(error);
    }
  }

  public static async stopImpersonation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.stopImpersonation(req.user!, req.sessionRecord?.id, req);
      res.status(200).json({ success: true, message: 'Returned to admin', data: result });
    } catch (error: any) {
      if (error?.statusCode) {
        res.status(error.statusCode).json({ success: false, error: error.message });
        return;
      }
      next(error);
    }
  }

  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.user?.impersonatedBy) {
        // Logging out of a business panel ends the impersonation cleanly.
        await AuthService.stopImpersonation(req.user, req.sessionRecord?.id, req);
      } else if (req.sessionRecord?.id) {
        await AuthService.logout(req.sessionRecord.id);
      }
      res.status(200).json({
        success: true,
        message: 'Logged out successfully'
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const profile = req.user!.mailboxId
        ? { ...req.user!, connectedAccountsCount: 1 }
        : {
            ...(await AuthService.getProfile(req.user!.id)),
            // Surface the admin behind an impersonated panel session so the
            // frontend can show the "viewing as admin" banner.
            impersonatedBy: req.user!.impersonatedBy
          };
      res.status(200).json({
        success: true,
        data: profile
      });
    } catch (error) {
      next(error);
    }
  }
}
