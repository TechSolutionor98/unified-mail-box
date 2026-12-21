import type { Request, Response, NextFunction } from 'express';
import { HostingerService } from './hostinger.service';
import { HostingerDomainSettingsService } from './hostinger-domain-settings.service';
import { requireDomainAccess } from './domain-access';

export class HostingerController {
  public static async getDomainDns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const domain = req.params.domain;
      if (!domain) {
        res.status(400).json({ success: false, error: 'Domain parameter is required' });
        return;
      }
      const clean = await requireDomainAccess(req.user!.id, req.user!.role, domain, true);
      const data = await HostingerService.getDomainDnsStatus(clean);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async syncDns(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain } = req.body;
      if (!domain) {
        res.status(400).json({ success: false, error: 'Domain is required in request body' });
        return;
      }
      const clean = await requireDomainAccess(req.user!.id, req.user!.role, domain);
      const result = await HostingerService.syncDomainDns(clean);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async addDnsRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const domain = req.params.domain;
      const { type, name, content, priority, ttl } = req.body;
      if (!domain || !type || !content) {
        res.status(400).json({ success: false, error: 'Domain, record type, and content are required' });
        return;
      }
      const clean = await requireDomainAccess(req.user!.id, req.user!.role, domain);
      const result = await HostingerService.addDnsRecord(clean, {
        type,
        name: name || '@',
        content,
        priority: priority !== undefined ? Number(priority) : undefined,
        ttl: ttl !== undefined ? Number(ttl) : 3600
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async getConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { apiToken, ...config } = await HostingerService.getConfig();
      // Never send the raw API token to the browser — only a masked preview
      const maskedToken = apiToken ? `${apiToken.slice(0, 4)}••••••••${apiToken.slice(-4)}` : '';

      res.status(200).json({
        success: true,
        data: {
          ...config,
          apiToken: '',
          apiTokenMasked: maskedToken,
          hasApiToken: Boolean(apiToken && apiToken.length > 5)
        }
      });
    } catch (error) {
      next(error);
    }
  }

  public static async updateConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const body = { ...(req.body || {}) };
      // An empty token means "keep the saved one" (the UI never receives the raw token).
      if (typeof body.apiToken !== 'string' || body.apiToken.trim() === '') delete body.apiToken;

      const { apiToken, ...updated } = await HostingerService.saveConfig(body, req.user?.id);
      res.status(200).json({
        success: true,
        message: 'Hostinger configuration updated successfully',
        data: { ...updated, apiToken: '', hasApiToken: Boolean(apiToken && apiToken.length > 5) }
      });
    } catch (error) {
      next(error);
    }
  }

  public static async testConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { apiToken } = req.body;
      const result = await HostingerService.testConnection(apiToken);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async listDomains(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const domains = await HostingerService.listHostingerDomains();
      res.status(200).json({ success: true, data: domains });
    } catch (error) {
      next(error);
    }
  }

  public static async listDetailedDomains(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const detailed = await HostingerService.listDetailedDomains();
      res.status(200).json({ success: true, data: detailed });
    } catch (error) {
      next(error);
    }
  }

  public static async verifyAndOnboard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain, customToken } = req.body;
      if (!domain) {
        res.status(400).json({ success: false, error: 'Domain is required' });
        return;
      }
      const clean = await requireDomainAccess(req.user!.id, req.user!.role, domain, true);
      const result = await HostingerService.verifyAndOnboardDomain(clean, customToken);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async getDomainSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await HostingerDomainSettingsService.getDomainSettings(req.user!.id, req.user!.role, req.params.domain);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async setCatchall(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { mailboxId } = req.body || {};
      if (!mailboxId) {
        res.status(400).json({ success: false, error: 'mailboxId is required' });
        return;
      }
      const data = await HostingerDomainSettingsService.setCatchall(
        req.user!.id,
        req.user!.role,
        req.params.domain,
        String(mailboxId)
      );
      res.status(200).json({ success: true, message: 'Catch-All mailbox enabled.', data });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteCatchall(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await HostingerDomainSettingsService.deleteCatchall(
        req.user!.id,
        req.user!.role,
        req.params.domain,
        req.params.catchallId
      );
      res.status(200).json({ success: true, message: 'Catch-All rule removed.' });
    } catch (error) {
      next(error);
    }
  }

  public static async cancelDomainPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await HostingerDomainSettingsService.cancelDomainPlan(
        req.user!.id,
        req.user!.role,
        req.params.domain,
        { deleteMailboxesOnHostinger: Boolean(req.body?.deleteMailboxesOnHostinger) }
      );
      res.status(200).json({
        success: true,
        message: result.hPanelRequired
          ? `${result.domain} disconnected from portal${result.deletedHostingerMailboxes ? ` (${result.deletedHostingerMailboxes} Hostinger mailbox(es) deleted)` : ''}. Complete final plan cancellation in Hostinger hPanel.`
          : `${result.domain} removed from your account.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }
}
