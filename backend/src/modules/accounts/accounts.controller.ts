import type { Request, Response, NextFunction } from 'express';
import { connectImapSmtpSchema } from '../../types';
import { AccountsService } from './accounts.service';
import { SubUsersService } from './sub-users.service';
import { GoogleOAuthService } from './google-oauth';
import { MicrosoftOAuthService } from './microsoft-oauth';
import { AccountProvider, prisma } from '../../db';
import { env } from '../../config/env';
import { DomainAssignmentService } from '../admin/domain-assignment.service';
import { AdminHostingerService } from '../admin/admin-hostinger.service';
import { UserNotificationService } from '../admin/user-notification.service';
import { createOAuthState, consumeOAuthState } from './oauth-state';
import { AuditService } from '../audit/audit.service';

const ASSIGNED_SYNC_INTERVAL_MS = 60 * 1000;
const lastAssignedSync = new Map<string, number>();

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
      const accounts = await AccountsService.listUserAccounts(req.user!.id, req.user!.mailboxId);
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

  public static async getDnsRecords(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AccountsService.getDnsRecords(req.user!.id, String(req.query.domain || ''));
      res.status(200).json({ success: true, data });
    } catch (err) { next(err); }
  }

  public static async addDnsRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain, ...input } = req.body || {};
      const data = await AccountsService.addDnsRecord(req.user!.id, String(domain || ''), input);
      await AuditService.log({
        actorId: req.user!.id,
        action: 'DNS_RECORD_ADDED',
        targetUserId: req.user!.id,
        targetType: 'DOMAIN',
        targetId: String(domain || ''),
        metadata: { domain: String(domain || ''), type: input?.type, name: input?.name },
        req
      });
      res.status(200).json({ success: true, message: 'DNS record added', data });
    } catch (err) { next(err); }
  }

  public static async updateDnsRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain, ...input } = req.body || {};
      const data = await AccountsService.updateDnsRecord(req.user!.id, String(domain || ''), input);
      await AuditService.log({
        actorId: req.user!.id,
        action: 'DNS_RECORD_UPDATED',
        targetUserId: req.user!.id,
        targetType: 'DOMAIN',
        targetId: String(domain || ''),
        metadata: { domain: String(domain || ''), type: input?.type, name: input?.name },
        req
      });
      res.status(200).json({ success: true, message: 'DNS record updated', data });
    } catch (err) { next(err); }
  }

  public static async deleteDnsRecord(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain, ...input } = req.body || {};
      const data = await AccountsService.deleteDnsRecord(req.user!.id, String(domain || ''), input);
      await AuditService.log({
        actorId: req.user!.id,
        action: 'DNS_RECORD_DELETED',
        targetUserId: req.user!.id,
        targetType: 'DOMAIN',
        targetId: String(domain || ''),
        metadata: { domain: String(domain || ''), type: input?.type, name: input?.name },
        req
      });
      res.status(200).json({ success: true, message: 'DNS record deleted', data });
    } catch (err) { next(err); }
  }

  public static async updateRestrictions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { receive, send, login } = req.body || {};
      const updated = await AccountsService.updateRestrictions(req.user!.id, req.params.id, { receive, send, login });
      await AuditService.log({
        actorId: req.user!.id,
        action: 'MAILBOX_RESTRICTIONS_UPDATED',
        targetUserId: req.user!.id,
        targetType: 'EMAIL_ACCOUNT',
        targetId: req.params.id,
        metadata: { email: (updated as any)?.email, receive, send, login },
        req
      });
      res.status(200).json({ success: true, message: 'Restrictions updated', data: updated });
    } catch (err) { next(err); }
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
      const removeFromHostinger = req.query.removeFromHostinger === 'true';
      const result = await AccountsService.disconnectAccount(req.user!.id, req.params.id, removeFromHostinger);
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
      const state = createOAuthState(req, res, 'google');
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

      const userId = await consumeOAuthState(req, res, 'google', state);
      const tokenData = await GoogleOAuthService.exchangeCode(code);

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
      const state = createOAuthState(req, res, 'microsoft');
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

      const userId = await consumeOAuthState(req, res, 'microsoft', state);
      const tokenData = await MicrosoftOAuthService.exchangeCode(code);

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
        message: account.domainRequest
          ? `Request sent! Our team will add ${account.domainRequest.domain} to the mail server and create ${account.email} for you.`
          : account.status === 'ACTIVE'
          ? `${account.email} is ready.`
          : 'Mailbox setup request submitted successfully.',
        data: account
      });
    } catch (error) {
      next(error);
    }
  }

  public static async requestDomainOnly(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain, notes, requestType, authCode, contactDetails } = req.body || {};
      if (!domain) {
        res.status(400).json({ success: false, error: 'Domain is required' });
        return;
      }

      const result = await AccountsService.requestDomainOnly(req.user!.id, String(domain), notes, requestType, authCode, contactDetails);
      res.status(result.alreadyAssigned ? 200 : 201).json({
        success: true,
        message: result.alreadyAssigned
          ? `${result.domain} is already registered on your account.`
          : requestType === 'TRANSFER'
            ? `Domain transfer request sent for ${result.domain}!`
            : `Domain registration request sent for ${result.domain}!`,
        data: result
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

  public static async getMyDomains(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const [domains, cache] = await Promise.all([
        DomainAssignmentService.listDomainsForUser(req.user!.id),
        AdminHostingerService.getCachedDomains()
      ]);
      res.status(200).json({
        success: true,
        data: domains.map((domain) => {
          const hostinger = cache.domains.find((c) => c.domain === domain);
          return { domain, onHostinger: Boolean(hostinger), hostingerStatus: hostinger?.status || null };
        })
      });
    } catch (error) {
      next(error);
    }
  }

  public static async searchDomains(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = String(req.body?.query || '');
      const result = await AccountsService.searchDomains(query);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async requestDomainBuy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { domain } = req.body || {};
      if (!domain) {
        res.status(400).json({ success: false, error: 'Domain is required' });
        return;
      }
      const result = await AccountsService.requestDomainBuy(req.user!.id, String(domain));
      res.status(result.alreadyAssigned ? 200 : 201).json({
        success: true,
        message: result.alreadyAssigned
          ? `${result.domain} is already registered on your account.`
          : `Buy request sent for ${result.domain}! We will confirm the price and payment with you.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getSubUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.listSubUsers(req.user!.id);
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  public static async createSubUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, email, password, domains, accessLevel } = req.body || {};
      const result = await SubUsersService.createSubUser(req.user!.id, { name, email, password, domains, accessLevel });
      res.status(201).json({
        success: true,
        message: result.invitationSent
          ? `Sub-user ${result.email} created${result.domains.length ? ` with access to ${result.domains.join(', ')} (${result.mailboxes.length} mailbox(es))` : ''}. Invitation email sent — they must accept it before they can sign in.`
          : `Sub-user ${result.email} created, but the invitation email could NOT be sent (${result.invitationError || 'SMTP not configured'}). They cannot sign in until they accept an invitation — configure SMTP, then use Resend Invitation.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async resendSubUserInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.resendInvitation(req.user!.id, req.params.id);
      res.status(200).json({
        success: true,
        message: result.invitationSent
          ? `Invitation resent to ${result.email}. The new link is valid for 7 days.`
          : `Invitation email could NOT be sent to ${result.email} (${result.invitationError || 'SMTP not configured'}). Configure SMTP and try again.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async setSubUserDomains(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.setSubUserDomains(req.user!.id, req.params.id, req.body?.domains);
      res.status(200).json({
        success: true,
        message: result.domains.length
          ? `Access updated: ${result.domains.join(', ')} with ${result.mailboxes.length} mailbox(es).`
          : 'All domain access removed.',
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async setSubUserAccessLevel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.setSubUserAccessLevel(req.user!.id, req.params.id, req.body?.accessLevel);
      res.status(200).json({
        success: true,
        message: `Access level for ${result.email} is now ${result.accessLevel}.`,
        data: result
      });
    } catch (error) {
      next(error);
    }
  }

  public static async resetSubUserPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.resetSubUserPassword(req.user!.id, req.params.id, String(req.body?.password || ''));
      res.status(200).json({
        success: true,
        message: `Password reset for ${result.email}. Their existing sessions were signed out.`
      });
    } catch (error) {
      next(error);
    }
  }

  public static async deleteSubUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SubUsersService.deleteSubUser(req.user!.id, req.params.id);
      res.status(200).json({
        success: true,
        message: `Sub-user ${result.email} removed. Their mailbox access is gone; the mailboxes themselves are untouched.`
      });
    } catch (error) {
      next(error);
    }
  }

  public static async getMyDomainRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requests = await prisma.domainRequest.findMany({
        where: { userId: req.user!.id, status: { not: 'DELETED' } },
        orderBy: { updatedAt: 'desc' }
      });

      const dnsKeys = requests.map((r) => `domain_dns_override:${r.domain}`);
      const dnsRows = dnsKeys.length
        ? await prisma.systemSetting.findMany({ where: { key: { in: dnsKeys } } })
        : [];

      const data = requests.map((r) => {
        const dnsRow = dnsRows.find((d) => d.key === `domain_dns_override:${r.domain}`);
        const dnsVal = (dnsRow?.value as Record<string, any> | undefined) || null;
        return {
          id: r.id,
          domain: r.domain,
          status: r.status,
          requestType: (r as any).requestType || 'NEW',
          transferStatus: (r as any).transferStatus || null,
          adminNote: r.adminNote,
          updatedAt: r.updatedAt,
          dnsReady: Boolean(dnsVal && ((Array.isArray(dnsVal.records) && dnsVal.records.length > 0) || dnsVal.verificationTxt)),
          dnsRecordCount: Array.isArray(dnsVal?.records) ? dnsVal.records.length : dnsVal?.verificationTxt ? 1 : 0,
          dnsUpdatedAt: dnsVal?.updatedAt || null
        };
      });

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async getMyNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await UserNotificationService.listForUser(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async markNotificationRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await UserNotificationService.markRead(req.user!.id, req.params.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  public static async markAllNotificationsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await UserNotificationService.markAllRead(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Pulls any new Hostinger mailboxes of the user's assigned domains into their dashboard.
   * Throttled per user so dashboard refreshes don't hammer the Hostinger API.
   */
  public static async syncAssignedMailboxes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.user!.id;
      const force = req.query.force === 'true' || req.body?.force === true;
      const now = Date.now();
      const last = lastAssignedSync.get(userId) || 0;
      if (!force && now - last < ASSIGNED_SYNC_INTERVAL_MS) {
        res.status(200).json({ success: true, data: { linked: 0, removed: 0, removedDomains: [], throttled: true } });
        return;
      }
      lastAssignedSync.set(userId, now);

      const domains = await DomainAssignmentService.listDomainsForUser(userId);
      const result = await AdminHostingerService.linkDomainMailboxes(userId, domains);
      // Also create any requested mailboxes whose domain has since been added on Hostinger
      const activated = await AccountsService.autoActivatePendingHostingerAccounts(userId);
      res.status(200).json({
        success: true,
        data: {
          linked: result.linked + activated,
          removed: result.removed,
          removedDomains: result.removedDomains,
          linkedEmails: result.linkedEmails,
          activated,
          throttled: false
        }
      });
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
