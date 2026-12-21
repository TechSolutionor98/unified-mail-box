import type { Request, Response, NextFunction } from 'express';
import { loginSchema, registerSchema, reauthSchema } from '../../types';
import { AuthService } from './auth.service';

export class AuthController {
  public static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = registerSchema.parse(req.body);
      const result = await AuthService.register(validated, req);
      res.status(201).json({
        success: true,
        message: 'Account registered successfully',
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

  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (req.sessionRecord?.id) {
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
        : await AuthService.getProfile(req.user!.id);
      res.status(200).json({
        success: true,
        data: profile
      });
    } catch (error) {
      next(error);
    }
  }
}
