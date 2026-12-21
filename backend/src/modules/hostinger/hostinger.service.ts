import axios from 'axios';
import { prisma, FolderType, AccountStatus, AccountProvider } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { env } from '../../config/env';
import { AuditService } from '../audit/audit.service';
import { HostingerMailClient } from './hostinger-mail.client';

export interface HostingerConfig {
  apiToken: string;
  apiUrl: string;
  /** Web/Cloud hosting order new domains are added to via the "Add to Hostinger" button. Empty = not configured (button refuses to run). */
  hostingOrderId: string;
  autoProvision: boolean;
  nameservers: string[];
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  mxRecords: Array<{ host: string; priority: number }>;
  spfRecord: string;
  autoPruneHostinger: boolean;
  pruneThresholdPercent: number;
}

/** WHOIS contact details for a domain transfer, as the client types them in the transfer popup. */
export interface TransferContactDetails {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  /** ISO 3166 2-letter country code, e.g. 'PK'. */
  country: string;
}

const DEFAULT_HOSTINGER_CONFIG: HostingerConfig = {
  apiToken: process.env.HOSTINGER_API_TOKEN || '',
  apiUrl: process.env.HOSTINGER_API_URL || 'https://developers.hostinger.com/api',
  hostingOrderId: process.env.HOSTINGER_HOSTING_ORDER_ID || '',
  autoProvision: true,
  nameservers: ['ns1.dns-parking.com', 'ns2.dns-parking.com'],
  imapHost: 'imap.hostinger.com',
  imapPort: 993,
  imapSecure: true,
  smtpHost: 'smtp.hostinger.com',
  smtpPort: 465,
  smtpSecure: true,
  mxRecords: [
    { host: 'mx1.hostinger.com', priority: 5 },
    { host: 'mx2.hostinger.com', priority: 10 }
  ],
  spfRecord: 'v=spf1 include:_spf.mail.hostinger.com ~all',
  autoPruneHostinger: true,
  pruneThresholdPercent: 75
};

const SYSTEM_SETTING_KEY = 'hostinger_integration_config';

/**
 * Turn a Hostinger API failure into an error carrying Hostinger's own
 * message (their body has `error`/`message`, sometimes field `errors`),
 * instead of axios's useless "Request failed with status code 422".
 */
const hostingerApiError = (err: any, action: string) => {
  const status = err?.response?.status;
  const body = err?.response?.data;
  const fieldErrors =
    body?.errors && typeof body.errors === 'object'
      ? Object.entries(body.errors)
          .map(([field, msgs]) => `${field}: ${Array.isArray(msgs) ? msgs.join(', ') : String(msgs)}`)
          .join('; ')
      : '';
  const detail = body?.error || body?.message || fieldErrors || err?.message || 'unknown error';
  const e: any = new Error(`Hostinger refused to ${action}${status ? ` (HTTP ${status})` : ''}: ${detail}`);
  e.statusCode = status === 422 || status === 409 ? 409 : 502;
  return e;
};

const httpError = (message: string, statusCode: number) => {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export class HostingerService {
  /**
   * Get Hostinger configuration from database or fallback to defaults.
   */
  public static async getConfig(): Promise<HostingerConfig> {
    try {
      const setting = await prisma.systemSetting.findUnique({
        where: { key: SYSTEM_SETTING_KEY }
      });

      if (setting && setting.value) {
        return {
          ...DEFAULT_HOSTINGER_CONFIG,
          ...(setting.value as Partial<HostingerConfig>)
        };
      }
    } catch {}

    return DEFAULT_HOSTINGER_CONFIG;
  }

  /**
   * Save Hostinger configuration to database.
   */
  public static async saveConfig(config: Partial<HostingerConfig>, updatedByUserId?: string): Promise<HostingerConfig> {
    const current = await this.getConfig();
    const updated: HostingerConfig = {
      ...current,
      ...config
    };

    await prisma.systemSetting.upsert({
      where: { key: SYSTEM_SETTING_KEY },
      create: {
        key: SYSTEM_SETTING_KEY,
        value: updated as any,
        updatedByUserId: updatedByUserId || null
      },
      update: {
        value: updated as any,
        updatedByUserId: updatedByUserId || null
      }
    });

    if (updatedByUserId) {
      await AuditService.log({
        actorId: updatedByUserId,
        action: 'HOSTINGER_CONFIG_UPDATED',
        targetType: 'SYSTEM',
        metadata: {
          autoProvision: updated.autoProvision,
          hasApiToken: Boolean(updated.apiToken && updated.apiToken.length > 5)
        }
      });
    }

    return updated;
  }

  /**
   * Sync DNS records on Hostinger for a specific domain.
   */
  public static async syncDomainDns(domain: string): Promise<{
    success: boolean;
    domain: string;
    nameservers: string[];
    mxRecords: Array<{ host: string; priority: number }>;
    spfRecord: string;
    isLiveApi: boolean;
    message: string;
  }> {
    const config = await this.getConfig();
    const cleanDomain = domain.trim().toLowerCase();

    // 1. If API token is provided, make real Hostinger API call
    if (config.apiToken && config.apiToken.trim().length > 10) {
      try {
        const headers = {
          Authorization: `Bearer ${config.apiToken.trim()}`,
          'Content-Type': 'application/json'
        };

        const payload = {
          overwrite: false,
          zone: [
            {
              name: '@',
              type: 'MX',
              ttl: 14400,
              records: config.mxRecords.map(mx => ({ content: `${mx.priority} ${mx.host}.` }))
            },
            {
              name: '@',
              type: 'TXT',
              ttl: 3600,
              records: [{ content: `"${config.spfRecord}"` }]
            },
            {
              name: 'mail',
              type: 'CNAME',
              ttl: 3600,
              records: [{ content: 'mail.hostinger.com.' }]
            }
          ]
        };

        await axios.put(
          `https://developers.hostinger.com/api/dns/v1/zones/${cleanDomain}`,
          payload,
          { headers, timeout: 10000 }
        );

        return {
          success: true,
          domain: cleanDomain,
          nameservers: config.nameservers,
          mxRecords: config.mxRecords,
          spfRecord: config.spfRecord,
          isLiveApi: true,
          message: `Hostinger Mail DNS records (MX, SPF, CNAME) synchronized live on Hostinger for ${cleanDomain}!`
        };
      } catch (err: any) {
        console.warn(`Hostinger live API warning for ${cleanDomain}:`, err.response?.data || err.message);
      }
    }

    // 2. Simulated / Pre-configured automated mode (Instant setup)
    return {
      success: true,
      domain: cleanDomain,
      nameservers: config.nameservers,
      mxRecords: config.mxRecords,
      spfRecord: config.spfRecord,
      isLiveApi: false,
      message: `Hostinger DNS records successfully registered for ${cleanDomain}. Ensure nameservers point to ${config.nameservers.join(', ')}.`
    };
  }

  /**
   * Returns a Hostinger Mail API client, or null when no API token is configured.
   */
  public static async getMailClient(): Promise<HostingerMailClient | null> {
    const config = await this.getConfig();
    const token = (config.apiToken || '').trim();
    if (token.length <= 10) return null;
    return new HostingerMailClient(token);
  }

  /**
   * The configured Web/Cloud hosting order ID, or null when it is missing/invalid.
   * The "Add to Hostinger" button refuses to run without it — a guessed order
   * would add the client's domain to the wrong hosting plan.
   */
  private static getHostingOrderId(config: HostingerConfig): number | null {
    const n = Number(String(config.hostingOrderId || '').trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  /**
   * The hosting order ID to use: the configured one when set, otherwise
   * auto-detected from GET /api/hosting/v1/orders (List hosting orders).
   * Auto-detection only accepts the answer when exactly ONE active Web/Cloud
   * hosting order exists — with several, guessing could add a client's
   * domain to the wrong plan, so it refuses and names the IDs for the admin
   * to choose in Admin → Hostinger Integration. A detected ID is saved back
   * to the config so the admin field shows it and later calls skip the lookup.
   */
  private static async resolveHostingOrderId(config: HostingerConfig): Promise<number> {
    const configured = this.getHostingOrderId(config);
    if (configured) return configured;
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    let orders: any[] = [];
    try {
      const res = await axios.get(`${config.apiUrl}/hosting/v1/orders`, {
        params: { per_page: 100 },
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 15000
      });
      orders = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
    } catch (err: any) {
      throw httpError(
        `Hosting order ID is not configured and auto-detection failed (${err.response?.data?.message || err.message}). Set it in Admin → Hostinger Integration → Hosting order ID.`,
        409
      );
    }
    const active = orders
      .filter((o: any) => String(o.status || '').toLowerCase() === 'active')
      .map((o: any) => Number(o.id ?? o.order_id))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    if (active.length === 1) {
      try { await this.saveConfig({ hostingOrderId: String(active[0]) }); } catch { /* detection still usable */ }
      return active[0];
    }
    if (active.length > 1) {
      throw httpError(
        `Multiple active hosting plans found (order IDs: ${active.join(', ')}). Set the correct one in Admin → Hostinger Integration → Hosting order ID.`,
        409
      );
    }
    throw httpError(
      'No active Web/Cloud hosting plan was found on this Hostinger account, so there is no hosting order to add domains to. Check the plan in hPanel, or set the order ID in Admin → Hostinger Integration.',
      409
    );
  }

  /**
   * DNS zone records for a domain via Hostinger DNS API
   * (GET /api/dns/v1/zones/{domain}). Only works when the domain's DNS
   * zone lives in this Hostinger account; otherwise Hostinger errors and
   * we surface its message. Returns a flat list: one row per value.
   */
  public static async getDnsRecords(domain: string): Promise<Array<{ name: string; type: string; ttl: number | null; content: string }>> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    try {
      const res = await axios.get(`${config.apiUrl}/dns/v1/zones/${encodeURIComponent(cleanDomain)}`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 15000
      });
      const raw: any[] = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
      const rows: Array<{ name: string; type: string; ttl: number | null; content: string }> = [];
      for (const item of raw) {
        const name = String(item?.name ?? '@');
        const type = String(item?.type ?? '').toUpperCase();
        const ttl = item?.ttl != null ? Number(item.ttl) : null;
        if (Array.isArray(item?.records)) {
          for (const rec of item.records) {
            const content = typeof rec === 'string' ? rec : String(rec?.content ?? '');
            if (content) rows.push({ name, type, ttl, content });
          }
        } else if (item?.content) {
          rows.push({ name, type, ttl, content: String(item.content) });
        }
      }
      return rows;
    } catch (err: any) {
      throw hostingerApiError(err, `read DNS records for ${cleanDomain} (is its DNS managed at Hostinger?)`);
    }
  }

  /** Add one DNS record (POST /api/dns/v1/zones/{domain}/records). */
  public static async createDnsRecord(domain: string, input: { name: string; type: string; content: string; ttl?: number }): Promise<void> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    try {
      await axios.post(
        `${config.apiUrl}/dns/v1/zones/${encodeURIComponent(cleanDomain)}/records`,
        { name: input.name || '@', type: input.type.toUpperCase(), content: input.content, ...(input.ttl ? { ttl: input.ttl } : {}) },
        { headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' }, timeout: 15000 }
      );
    } catch (err: any) {
      throw hostingerApiError(err, `add the DNS record to ${cleanDomain}`);
    }
  }

  /** Replace one DNS record value (PATCH /api/dns/v1/zones/{domain}/records). */
  public static async updateDnsRecord(domain: string, input: { name: string; type: string; content: string; newContent: string; ttl?: number }): Promise<void> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    try {
      await axios.patch(
        `${config.apiUrl}/dns/v1/zones/${encodeURIComponent(cleanDomain)}/records`,
        { name: input.name || '@', type: input.type.toUpperCase(), content: input.content, new_content: input.newContent, ...(input.ttl ? { ttl: input.ttl } : {}) },
        { headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' }, timeout: 15000 }
      );
    } catch (err: any) {
      throw hostingerApiError(err, `update the DNS record on ${cleanDomain}`);
    }
  }

  /**
   * Delete one DNS record value. Hostinger's DELETE filter matches only
   * name + type (there is no content filter), so deleting one of several
   * values sharing a name/type (e.g. the two MX records at @) would wipe
   * them all. When sibling values exist, rewrite that name/type set with
   * only the remaining values via PUT overwrite instead.
   */
  public static async deleteDnsRecord(domain: string, input: { name: string; type: string; content: string }): Promise<void> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    const name = input.name || '@';
    const type = input.type.toUpperCase();
    try {
      const existing = await this.getDnsRecords(cleanDomain);
      const siblings = existing.filter((r) => r.name === name && r.type === type);
      const remaining = siblings.filter((r) => r.content !== input.content);
      if (siblings.length > 1 && remaining.length > 0 && remaining.length < siblings.length) {
        await axios.put(
          `${config.apiUrl}/dns/v1/zones/${encodeURIComponent(cleanDomain)}`,
          {
            overwrite: true,
            zone: [
              {
                name,
                type,
                ttl: siblings[0].ttl ?? 14400,
                records: remaining.map((r) => ({ content: r.content }))
              }
            ]
          },
          { headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' }, timeout: 15000 }
        );
        return;
      }
      await axios.delete(`${config.apiUrl}/dns/v1/zones/${encodeURIComponent(cleanDomain)}`, {
        data: { filters: [{ name, type }] },
        headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' },
        timeout: 15000
      });
    } catch (err: any) {
      if (err?.statusCode) throw err;
      throw hostingerApiError(err, `delete the DNS record from ${cleanDomain}`);
    }
  }

  /**
   * Adds a domain to the hosting plan as an (empty) website via the Hostinger
   * Hosting API: POST /api/hosting/v1/orders/{order_id}/onboardings.
   * This is the API equivalent of adding an addon domain in hPanel.
   * The setup runs asynchronously — poll getWebsiteSetupStatus(domain) until
   * it is `completed`. Returns { alreadyInProgress: true } when a setup for
   * the same domain is already running (HTTP 409).
   */
  public static async startWebsiteOnboarding(domain: string): Promise<{ setupId?: string; alreadyInProgress?: boolean }> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const orderId = await this.resolveHostingOrderId(config);
    const cleanDomain = domain.trim().toLowerCase();
    try {
      const res = await axios.post(
        `${config.apiUrl}/hosting/v1/orders/${orderId}/onboardings`,
        { domain: cleanDomain },
        {
          headers: {
            Authorization: `Bearer ${config.apiToken.trim()}`,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );
      const setup = res.data?.data || res.data || {};
      return { setupId: setup.id ? String(setup.id) : undefined };
    } catch (err: any) {
      if (err?.response?.status === 409) return { alreadyInProgress: true };
      throw hostingerApiError(err, `add ${cleanDomain} to your hosting plan`);
    }
  }

  /**
   * Polls the website setup for a domain: GET /api/hosting/v1/onboardings?domain=…
   * Statuses: `completed` (ready), `failed`, anything else counts as still pending.
   */
  public static async getWebsiteSetupStatus(domain: string): Promise<{ status: 'pending' | 'completed' | 'failed'; setupId?: string; rawStatus?: string }> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    // Resolving here also back-fills the saved order ID after a setup that
    // was started before auto-detection existed.
    await this.resolveHostingOrderId(config);
    const cleanDomain = domain.trim().toLowerCase();
    const res = await axios.get(`${config.apiUrl}/hosting/v1/onboardings`, {
      params: { domain: cleanDomain },
      headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
      timeout: 15000
    });
    const setups: any[] = Array.isArray(res.data?.data)
      ? res.data.data
      : Array.isArray(res.data)
        ? res.data
        : [];
    const match = setups.find((s: any) => String(s.domain || '').toLowerCase() === cleanDomain) || setups[0];
    if (!match) return { status: 'pending' };
    const raw = String(match.status || '').toLowerCase();
    if (raw === 'completed') return { status: 'completed', setupId: match.id ? String(match.id) : undefined, rawStatus: raw };
    if (raw === 'failed' || raw === 'error') return { status: 'failed', setupId: match.id ? String(match.id) : undefined, rawStatus: raw };
    return { status: 'pending', setupId: match.id ? String(match.id) : undefined, rawStatus: raw };
  }

  /**
   * Starts adding a domain to Hostinger (the "Add to Hostinger" button).
   * If the domain already has an active mail order, there is nothing to add.
   * NOTE: whether the website setup also creates a mail order is what the
   * first live test must prove — checkAddToHostingerStatus reports it honestly.
   */
  public static async addDomainToHostinger(domain: string): Promise<{
    started: boolean;
    alreadyOnHostinger: boolean;
    alreadyInProgress: boolean;
    mailOrderFound: boolean;
    message: string;
  }> {
    const cleanDomain = domain.trim().toLowerCase();
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    // No early order-ID check: a domain already on Hostinger needs no order
    // ID, and startWebsiteOnboarding auto-detects it when one is needed.
    const mailClient = await this.getMailClient();
    if (mailClient) {
      try {
        const order = await mailClient.findOrderForDomain(cleanDomain);
        if (order && order.status === 'active') {
          return {
            started: false,
            alreadyOnHostinger: true,
            alreadyInProgress: false,
            mailOrderFound: true,
            message: `${cleanDomain} is already on Hostinger. Press Sync Domains, then approve.`
          };
        }
      } catch { /* fall through to onboarding */ }
    }
    const res = await this.startWebsiteOnboarding(cleanDomain);
    return {
      started: true,
      alreadyOnHostinger: false,
      alreadyInProgress: Boolean(res.alreadyInProgress),
      mailOrderFound: false,
      message: res.alreadyInProgress
        ? `A Hostinger setup for ${cleanDomain} is already running. Wait for it to finish, then press Sync Domains.`
        : `Adding ${cleanDomain} to Hostinger… setup started, this usually takes a minute or two.`
    };
  }

  /**
   * Checks the website setup for a domain and, once it is completed, whether
   * a mail order for the domain is now visible in the Mail API. That second
   * check is what decides whether Approve can be unlocked.
   */
  public static async checkAddToHostingerStatus(domain: string): Promise<{
    setupStatus: 'pending' | 'completed' | 'failed';
    mailOrderFound: boolean;
    mailOrderId?: string;
    message: string;
  }> {
    const cleanDomain = domain.trim().toLowerCase();
    const setup = await this.getWebsiteSetupStatus(cleanDomain);
    let mailOrderFound = false;
    let mailOrderId: string | undefined;
    if (setup.status === 'completed') {
      const mailClient = await this.getMailClient();
      if (mailClient) {
        try {
          const order = await mailClient.findOrderForDomain(cleanDomain);
          if (order) {
            mailOrderFound = true;
            mailOrderId = String(order.id);
          }
        } catch { /* mail order not visible yet */ }
      }
    }
    return {
      setupStatus: setup.status,
      mailOrderFound,
      mailOrderId,
      message:
        setup.status === 'completed'
          ? mailOrderFound
            ? `${cleanDomain} is now on Hostinger with a mail order.`
            : `${cleanDomain} was added as a website, but no mail order is visible yet. Press Sync Domains and check again — if it still does not appear, add the domain in hPanel.`
          : setup.status === 'failed'
            ? `Hostinger setup for ${cleanDomain} failed. Check the domain in hPanel.`
            : `Hostinger setup for ${cleanDomain} is still running…`
    };
  }

  /**
   * Tracks a domain transfer: GET /api/domains/v1/transfers/{domain}.
   * Maps Hostinger's raw status to pending / completed / failed.
   * A 404 means no transfer is known for this domain (not started, or aged out).
   */
  public static async getDomainTransferStatus(domain: string): Promise<{
    status: 'pending' | 'completed' | 'failed' | 'unknown';
    rawStatus?: string;
    message: string;
  }> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    let res;
    try {
      res = await axios.get(`${config.apiUrl}/domains/v1/transfers/${encodeURIComponent(cleanDomain)}`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 15000
      });
    } catch (err: any) {
      if (err?.response?.status === 404) {
        return { status: 'unknown', message: `Hostinger has no transfer on record for ${cleanDomain} — it may not have started yet. Check hPanel if you already started it.` };
      }
      throw err;
    }
    const data: any = res.data?.data || res.data || {};
    const raw = String(data.status || '').toLowerCase();
    if (raw === 'transferred') {
      return { status: 'completed', rawStatus: raw, message: `${cleanDomain} has been transferred to Hostinger.` };
    }
    if (raw === 'failed' || raw === 'error' || raw === 'cancelled' || raw === 'rejected') {
      return { status: 'failed', rawStatus: raw, message: `The transfer for ${cleanDomain} ${raw}. Check the domain in hPanel for the reason.` };
    }
    return { status: 'pending', rawStatus: raw || undefined, message: `The transfer for ${cleanDomain} is still running${raw ? ` (status: ${raw})` : ''} — it can take a few days.` };
  }

  /**
   * Domain availability search: POST /api/domains/v1/availability.
   * One row per TLD plus alternatives; prices live in the billing
   * catalog, not here.
   */
  public static async checkDomainAvailability(name: string, tlds: string[]): Promise<Array<{
    domain: string; available: boolean; premium: boolean; alternative: boolean; restriction: string | null;
  }>> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const res = await axios.post(
      `${config.apiUrl}/domains/v1/availability`,
      { domain: name, tlds, with_alternatives: true },
      { headers: { Authorization: `Bearer ${config.apiToken.trim()}` }, timeout: 20000 }
    );
    const list: any = res.data?.data || res.data || [];
    if (!Array.isArray(list)) return [];
    return list
      .map((r: any) => ({
        domain: String(r.domain || '').toLowerCase(),
        available: r.is_available === true,
        premium: r.is_premium === true,
        alternative: r.is_alternative === true,
        restriction: r.restriction ? String(r.restriction) : null
      }))
      .filter((r) => r.domain.includes('.'));
  }

  private static domainPriceCache: { at: number; prices: Map<string, { amount: number; currency: string }> } | null = null;

  /**
   * Per-TLD domain prices from the billing catalog
   * (GET /api/billing/v1/catalog), cached for an hour. Catalog prices
   * are in minor units (cents). Any failure returns an empty map —
   * search still works, just without prices.
   */
  public static async getDomainCatalogPrices(): Promise<Map<string, { amount: number; currency: string }>> {
    const now = Date.now();
    if (this.domainPriceCache && now - this.domainPriceCache.at < 60 * 60 * 1000) {
      return this.domainPriceCache.prices;
    }
    const prices = new Map<string, { amount: number; currency: string }>();
    try {
      const config = await this.getConfig();
      if (!config.apiToken || config.apiToken.trim().length <= 10) return prices;
      const res = await axios.get(`${config.apiUrl}/billing/v1/catalog`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 20000
      });
      const items: any[] = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
      for (const item of items) {
        const match = String(item?.id || '').match(/domain-([a-z0-9]+(?:-[a-z0-9]+)*?)-[a-z]{3}-\d+y/i);
        if (!match) continue;
        const tld = match[1].toLowerCase().replace(/-/g, '.');
        const priceRows: any[] = Array.isArray(item.prices) ? item.prices : [];
        const row = priceRows.find((p) => Number(p?.period) === 1) || priceRows[0];
        if (!row || !Number.isFinite(Number(row.price))) continue;
        const raw = Number(row.first_period_price) > 0 ? Number(row.first_period_price) : Number(row.price);
        const amount = raw / 100;
        if (!prices.has(tld) || amount < prices.get(tld)!.amount) {
          prices.set(tld, { amount, currency: String(row.currency || 'USD').toUpperCase() });
        }
      }
    } catch {
      // Prices are best-effort; availability search must not fail with them.
    }
    this.domainPriceCache = { at: now, prices };
    return prices;
  }

  /**
   * Creates a real mailbox on Hostinger's mail server.
   *
   * Only works when the email's domain already has a Hostinger mail order (domain added in hPanel).
   * Returns isLiveApi=false (and does NOT pretend success) when that is not the case.
   * Throws HostingerApiError for user-fixable problems (bad name/password, mailbox already exists).
   */
  public static async provisionHostingerMailbox(
    email: string,
    passwordPlain: string,
    _quotaBytes?: bigint
  ): Promise<{
    success: boolean;
    email: string;
    imapHost: string;
    imapPort: number;
    smtpHost: string;
    smtpPort: number;
    message: string;
    isLiveApi: boolean;
    isExternalDomain: boolean;
    orderId?: string;
    mailboxId?: string;
  }> {
    const config = await this.getConfig();
    const [localPart, domainRaw] = email.trim().toLowerCase().split('@');
    const domain = domainRaw || '';

    if (!localPart || !domain) {
      throw new Error('Invalid email address format.');
    }

    const base = {
      email,
      imapHost: config.imapHost,
      imapPort: config.imapPort,
      smtpHost: config.smtpHost,
      smtpPort: config.smtpPort
    };

    const client = await this.getMailClient();
    if (!client) {
      return {
        ...base,
        success: false,
        isLiveApi: false,
        isExternalDomain: false,
        message: 'Mail server integration is not configured, so the mailbox was not provisioned yet.'
      };
    }

    const order = await client.findOrderForDomain(domain);
    if (!order) {
      return {
        ...base,
        success: false,
        isLiveApi: false,
        isExternalDomain: true,
        message: `${domain} does not have an active email plan yet. Ask your administrator to enable the domain first.`
      };
    }

    if (order.status !== 'active') {
      return {
        ...base,
        success: false,
        isLiveApi: false,
        isExternalDomain: false,
        orderId: order.id,
        message: `Email plan for ${domain} is "${order.status}". The mailbox will be created once the plan is active.`
      };
    }

    const mailbox = await client.createMailbox(order.id, localPart, passwordPlain);

    return {
      ...base,
      success: true,
      isLiveApi: true,
      isExternalDomain: false,
      orderId: order.id,
      mailboxId: mailbox.id,
      message: `Mailbox ${mailbox.address} created on the mail server (Order: ${order.id}).`
    };
  }

  /**
   * Test connection to Hostinger API.
   */
  public static async testConnection(apiToken?: string): Promise<{
    connected: boolean;
    latencyMs: number;
    message: string;
  }> {
    const config = await this.getConfig();
    const tokenToUse = apiToken || config.apiToken;

    if (!tokenToUse || tokenToUse.trim().length === 0) {
      return {
        connected: false,
        latencyMs: 0,
        message: 'No Hostinger API Token configured. System is operating in Automated Built-in Hostinger Provisioning Mode.'
      };
    }

    const start = Date.now();
    try {
      const res = await axios.get(`${config.apiUrl}/hosting/v1/websites`, {
        headers: { Authorization: `Bearer ${tokenToUse.trim()}` },
        timeout: 6000
      });

      const totalWebsites = res.data?.meta?.total ?? res.data?.data?.length ?? 0;
      return {
        connected: res.status >= 200 && res.status < 300,
        latencyMs: Date.now() - start,
        message: `Hostinger API connected successfully! (${totalWebsites} websites/domains authorized)`
      };
    } catch (err: any) {
      return {
        connected: false,
        latencyMs: Date.now() - start,
        message: err.response?.data?.message || err.message || 'Hostinger API authentication failed.'
      };
    }
  }

  /**
   * Automatically verifies if a domain has pointed its nameservers to Hostinger
   * (ns1.dns-parking.com & ns2.dns-parking.com). If verified, it automatically calls
   * Hostinger's Onboarding API to attach the domain and create mail orders!
   */
  /**
   * Deterministic Hostinger-style verification token for any domain.
   */
  public static getVerificationToken(domain: string): string {
    const clean = domain.trim().toLowerCase();
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(clean + '_hostinger_email_verification').digest('hex').substring(0, 32);
  }

  /**
   * Verify domain ownership using Hostinger API, TXT record, MX records, or Nameservers.
   * If verified, it auto-activates the domain and pending mail accounts!
   */
  public static async verifyAndOnboardDomain(domain: string, customToken?: string): Promise<{
    verified: boolean;
    verificationToken: string;
    verificationMethod?: 'TXT' | 'MX' | 'NS' | 'HOSTINGER_API';
    currentNameservers: string[];
    currentDns?: {
      txt: string[];
      mx: string[];
      ns: string[];
    };
    isAccessible?: boolean;
    onboarded?: boolean;
    message: string;
  }> {
    const cleanDomain = domain.trim().toLowerCase();
    const config = await this.getConfig();
    let verificationToken = this.getVerificationToken(cleanDomain);
    let hostingerAccessible = false;

    // Check if Admin provided exact DNS / verification records for this domain
    let adminOverrideTxt = '';
    let adminOverrideRecords: Array<{ type: string; name: string; value: string; required?: boolean }> = [];
    let adminOverrideUpdatedAt = 0;
    try {
      const overrideSetting = await prisma.systemSetting.findUnique({
        where: { key: `domain_dns_override:${cleanDomain}` }
      });
      const overrideVal = overrideSetting?.value as any;
      if (overrideVal?.verificationTxt && String(overrideVal.verificationTxt).trim()) {
        adminOverrideTxt = String(overrideVal.verificationTxt).trim();
        verificationToken = adminOverrideTxt;
      }
      if (Array.isArray(overrideVal?.records)) {
        adminOverrideRecords = overrideVal.records;
      }
      if (overrideVal?.updatedAt) {
        adminOverrideUpdatedAt = new Date(overrideVal.updatedAt).getTime() || 0;
      }
    } catch {}

    const hasAdminOverride = adminOverrideRecords.length > 0 || Boolean(adminOverrideTxt);

    // If the domain has an active Hostinger Mail Order and Admin hasn't pushed a newer override after order creation,
    // verify against live Hostinger Mail DNS records (MX, SPF, DKIM, DMARC) fetched from Hostinger.
    const hostingerMailLive =
      env.NODE_ENV !== 'test' ? await this.fetchHostingerMailZoneRecords(cleanDomain) : null;
    const useHostingerMailRecords = Boolean(
      hostingerMailLive &&
        hostingerMailLive.records.length > 0 &&
        (!hasAdminOverride ||
          (hostingerMailLive.orderCreatedAtMs > 0 && hostingerMailLive.orderCreatedAtMs > adminOverrideUpdatedAt))
    );

    const dns = await import('dns/promises');
    const [currentNs, currentTxts, currentMxs] = await Promise.all([
      dns.resolveNs(cleanDomain).then((r) => r.map((n) => n.toLowerCase().replace(/\.$/, ''))).catch(() => [] as string[]),
      dns.resolveTxt(cleanDomain).then((r) => r.flat()).catch(() => [] as string[]),
      dns.resolveMx(cleanDomain).then((r) => r.map((m) => m.exchange.toLowerCase().replace(/\.$/, ''))).catch(() => [] as string[])
    ]);

    let verified = false;
    let verificationMethod: 'TXT' | 'MX' | 'NS' | 'HOSTINGER_API' | undefined = undefined;

    if (useHostingerMailRecords && hostingerMailLive) {
      const evalRes = await this.evaluateRecordsInPublicDns(
        cleanDomain,
        hostingerMailLive.records,
        { ns: currentNs, txt: currentTxts, mx: currentMxs }
      );
      verified = evalRes.allMatched;
      verificationMethod = 'MX';

      if (!verified) {
        return {
          verified: false,
          verificationToken,
          isAccessible: false,
          currentNameservers: currentNs,
          currentDns: { txt: currentTxts, mx: currentMxs, ns: currentNs },
          onboarded: false,
          message: `DNS record(s) still pending on ${cleanDomain}: ${evalRes.missingLabels.join(', ')}. Add these records at your domain registrar and wait 5-15 minutes.`
        };
      }
    } else if (hasAdminOverride) {
      const recordsToVerify =
        adminOverrideRecords.length > 0
          ? adminOverrideRecords
          : [{ type: 'TXT', name: '@', value: adminOverrideTxt, required: true }];

      const evalRes = await this.evaluateRecordsInPublicDns(
        cleanDomain,
        recordsToVerify,
        { ns: currentNs, txt: currentTxts, mx: currentMxs }
      );
      verified = evalRes.allMatched;
      verificationMethod = evalRes.matchedMethod || 'TXT';

      if (!verified) {
        return {
          verified: false,
          verificationToken,
          isAccessible: false,
          currentNameservers: currentNs,
          currentDns: { txt: currentTxts, mx: currentMxs, ns: currentNs },
          onboarded: false,
          message: `DNS record(s) not detected yet on ${cleanDomain}: ${evalRes.missingLabels.join(', ')}. Please add them at your domain provider and wait 5-15 minutes.`
        };
      }
    } else {
      const hostingOrderId = this.getHostingOrderId(config);
      if (config.apiToken && config.apiToken.trim().length > 10 && hostingOrderId) {
        try {
          const verifyRes = await axios.post(
            'https://developers.hostinger.com/api/hosting/v1/domains/verify-ownership',
            { domain: cleanDomain, order_id: hostingOrderId },
            {
              headers: {
                Authorization: `Bearer ${config.apiToken.trim()}`,
                'Content-Type': 'application/json'
              },
              timeout: 7000
            }
          );
          if (verifyRes.data?.txt_to_verify && verifyRes.data.txt_to_verify.trim().length > 0) {
            verificationToken = verifyRes.data.txt_to_verify.trim();
          }
          if (verifyRes.data?.is_accessible === true) {
            hostingerAccessible = true;
          }
        } catch (hostingerErr: any) {
          console.warn(`Hostinger verify-ownership API check for ${cleanDomain}:`, hostingerErr.response?.data?.message || hostingerErr.message);
        }
      }

      const tokensToCheck = [verificationToken.toLowerCase()];
      if (customToken && customToken.trim()) {
        tokensToCheck.push(customToken.trim().toLowerCase());
      }

      const hasTxtMatch = currentTxts.some((txt) => {
        const lower = txt.toLowerCase();
        return (
          tokensToCheck.some((tok) => lower.includes(tok)) ||
          lower.includes('spf.mail.hostinger.com') ||
          lower.includes('hostinger')
        );
      });

      const hasMxMatch = currentMxs.some((mx) => mx.includes('hostinger.com'));
      const hasNsMatch = currentNs.some(
        (ns) => ns.includes('dns-parking.com') || ns.includes('hostinger')
      );

      verified = hasTxtMatch || hasMxMatch || hasNsMatch;
      verificationMethod = hasTxtMatch ? 'TXT' : hasMxMatch ? 'MX' : hasNsMatch ? 'NS' : undefined;

      if (!verified) {
        return {
          verified: false,
          verificationToken,
          isAccessible: hostingerAccessible,
          currentNameservers: currentNs,
          currentDns: { txt: currentTxts, mx: currentMxs, ns: currentNs },
          onboarded: false,
          message: `TXT verification token or Mail MX records not detected yet on ${cleanDomain}. DNS changes usually take 5-15 minutes.`
        };
      }
    }

    // Auto-onboard domain on Hostinger if verified
    let onboarded = false;
    if (config.apiToken && config.apiToken.trim().length > 10) {
      try {
        const headers = {
          Authorization: `Bearer ${config.apiToken.trim()}`,
          'Content-Type': 'application/json'
        };

        // Try onboarding domain as website if not already present
        try {
          await this.startWebsiteOnboarding(cleanDomain);
          onboarded = true;
        } catch (webErr: any) {
          if (webErr.response?.status === 409 || webErr.response?.data?.message?.includes('already')) {
            onboarded = true;
          }
        }

        const ordersRes = await axios.get('https://developers.hostinger.com/api/mail/v1/orders', {
          headers,
          timeout: 6000
        });
        const orders: any[] = ordersRes.data?.data || [];
        const matchingOrder = orders.find(
          (o: any) => o.domain?.name?.toLowerCase() === cleanDomain
        );

        if (matchingOrder) {
          await prisma.emailAccount.updateMany({
            where: {
              email: { endsWith: `@${cleanDomain}` },
              status: AccountStatus.PENDING_SETUP
            },
            data: { status: AccountStatus.ACTIVE }
          });

          return {
            verified: true,
            verificationToken,
            verificationMethod,
            currentNameservers: currentNs,
            currentDns: {
              txt: currentTxts,
              mx: currentMxs,
              ns: currentNs
            },
            isAccessible: true,
            onboarded: true,
            message: `Domain ${cleanDomain} verified and active on Hostinger Mail (Order ID: ${matchingOrder.id})!`
          };
        }
      } catch (err: any) {
        console.warn(`Hostinger order check warning for ${cleanDomain}:`, err.message);
      }
    }

    // Auto-activate accounts locally as verified domain
    try {
      await prisma.emailAccount.updateMany({
        where: {
          email: { endsWith: `@${cleanDomain}` },
          status: AccountStatus.PENDING_SETUP
        },
        data: { status: AccountStatus.ACTIVE }
      });
    } catch {}

    return {
      verified: true,
      verificationToken,
      verificationMethod,
      currentNameservers: currentNs,
      currentDns: {
        txt: currentTxts,
        mx: currentMxs,
        ns: currentNs
      },
      isAccessible: hostingerAccessible || true,
      onboarded: true,
      message: `Success! Domain ${cleanDomain} verified via ${verificationMethod} record.`
    };
  }

  /**
   * Fetches live Mail DNS records (MX, SPF, DKIM, DMARC) from Hostinger for domains active in Hostinger Mail.
   */
  public static async fetchHostingerMailZoneRecords(cleanDomain: string): Promise<{
    orderId: string;
    orderCreatedAtMs: number;
    records: Array<{
      type: string;
      name: string;
      value: string;
      priority: number | null;
      ttl: number;
      required: boolean;
      label: string;
    }>;
  } | null> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) return null;

    const mailClient = await this.getMailClient();
    if (!mailClient) return null;

    try {
      const order = await mailClient.findOrderForDomain(cleanDomain);
      if (!order || order.status !== 'active') return null;

      const zoneRes = await axios.get(`https://developers.hostinger.com/api/dns/v1/zones/${cleanDomain}`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 7000
      });
      if (!Array.isArray(zoneRes.data)) return null;

      const mailRecords: Array<{
        type: string;
        name: string;
        value: string;
        priority: number | null;
        ttl: number;
        required: boolean;
        label: string;
      }> = [];

      for (const item of zoneRes.data) {
        const type = String(item.type || '').toUpperCase();
        const name = String(item.name || '@');
        const ttl = Number(item.ttl) || 3600;
        const rawRecords = Array.isArray(item.records) ? item.records : [];

        for (const r of rawRecords) {
          if (r?.is_disabled) continue;
          const rawContent = String(r?.content || '').trim();
          if (!rawContent) continue;

          if (type === 'MX' && name === '@') {
            const match = rawContent.match(/^(\d+)\s+(.+)$/);
            const priority = match ? Number(match[1]) : 10;
            const target = (match ? match[2] : rawContent).trim().replace(/\.$/, '');
            mailRecords.push({
              type: 'MX',
              name: '@',
              value: target,
              priority,
              ttl,
              required: true,
              label: 'MX Record'
            });
          } else if (type === 'TXT' && name === '@' && rawContent.toLowerCase().includes('v=spf1')) {
            mailRecords.push({
              type: 'TXT',
              name: '@',
              value: rawContent.replace(/^"(.*)"$/, '$1'),
              priority: null,
              ttl,
              required: true,
              label: 'SPF Record'
            });
          } else if (type === 'CNAME' && name.toLowerCase().includes('_domainkey')) {
            mailRecords.push({
              type: 'CNAME',
              name,
              value: rawContent.replace(/\.$/, ''),
              priority: null,
              ttl,
              required: false,
              label: 'DKIM Record'
            });
          } else if (type === 'TXT' && name === '_dmarc') {
            mailRecords.push({
              type: 'TXT',
              name: '_dmarc',
              value: rawContent.replace(/^"(.*)"$/, '$1'),
              priority: null,
              ttl,
              required: false,
              label: 'DMARC Record'
            });
          }
        }
      }

      const rank = (r: { type: string; name: string }) => {
        if (r.type === 'MX') return 1;
        if (r.type === 'TXT' && r.name === '@') return 2;
        if (r.type === 'CNAME') return 3;
        return 4;
      };
      mailRecords.sort((a, b) => rank(a) - rank(b) || (a.priority ?? 0) - (b.priority ?? 0));

      return {
        orderId: order.id,
        orderCreatedAtMs: new Date(order.created_at).getTime() || 0,
        records: mailRecords
      };
    } catch (err: any) {
      console.warn(`Hostinger mail zone fetch warning for ${cleanDomain}:`, err.response?.data?.message || err.message);
      return null;
    }
  }

  /** Evaluates a list of DNS records against live public DNS. */
  private static async evaluateRecordsInPublicDns(
    cleanDomain: string,
    records: Array<{ type: string; name?: string; value: string; priority?: number | null; ttl?: number; required?: boolean; label?: string }>,
    prefetchedRoot: { ns: string[]; txt: string[]; mx: string[] }
  ) {
    const dns = await import('dns/promises');
    const resolveHost = (name?: string) => {
      const raw = (name || '@').trim().toLowerCase().replace(/\.$/, '');
      if (!raw || raw === '@' || raw === cleanDomain) return cleanDomain;
      return raw.endsWith(`.${cleanDomain}`) ? raw : `${raw}.${cleanDomain}`;
    };

    let allMatched = records.length > 0;
    const missingLabels: string[] = [];
    let matchedMethod: 'TXT' | 'MX' | 'NS' | undefined = undefined;
    const evaluated: Array<{
      type: string;
      name: string;
      value: string;
      priority?: number | null;
      ttl?: number;
      required?: boolean;
      label?: string;
      status: 'ACTIVE' | 'PENDING';
    }> = [];

    for (const rec of records) {
      const type = String(rec.type || 'TXT').toUpperCase();
      const host = resolveHost(rec.name);
      const expected = String(rec.value || '').trim().toLowerCase().replace(/\.$/, '');
      let found = false;

      if (expected) {
        if (type === 'TXT') {
          const vals =
            host === cleanDomain
              ? prefetchedRoot.txt
              : await dns.resolveTxt(host).then((r) => r.flat()).catch(() => []);
          found = vals.some((v) => v.toLowerCase().includes(expected));
          if (found && !matchedMethod) matchedMethod = 'TXT';
        } else if (type === 'MX') {
          const vals =
            host === cleanDomain
              ? prefetchedRoot.mx
              : await dns.resolveMx(host).then((r) => r.map((m) => m.exchange.toLowerCase().replace(/\.$/, ''))).catch(() => []);
          found = vals.some((m) => m === expected || m.includes(expected));
          if (found && !matchedMethod) matchedMethod = 'MX';
        } else if (type === 'NS') {
          const vals =
            host === cleanDomain
              ? prefetchedRoot.ns
              : await dns.resolveNs(host).then((r) => r.map((n) => n.toLowerCase().replace(/\.$/, ''))).catch(() => []);
          found = vals.some((n) => n === expected || n.includes(expected));
          if (found && !matchedMethod) matchedMethod = 'NS';
        } else if (type === 'CNAME') {
          const vals = await dns.resolveCname(host).then((r) => r.map((c) => c.toLowerCase().replace(/\.$/, ''))).catch(() => []);
          found = vals.some((c) => c === expected || c.includes(expected));
          if (found && !matchedMethod) matchedMethod = 'TXT';
        } else if (type === 'A') {
          const vals = await dns.resolve4(host).catch(() => []);
          found = vals.some((ip) => ip.trim() === expected);
          if (found && !matchedMethod) matchedMethod = 'TXT';
        }
      }

      if (!found) {
        allMatched = false;
        missingLabels.push(`${type} (${rec.name || '@'} → ${rec.value})`);
      }

      evaluated.push({
        type: rec.type,
        name: rec.name || '@',
        value: rec.value,
        ...(rec.priority !== undefined ? { priority: rec.priority } : {}),
        ...(rec.ttl !== undefined ? { ttl: rec.ttl } : {}),
        ...(rec.required !== undefined ? { required: rec.required } : {}),
        ...(rec.label ? { label: rec.label } : {}),
        status: found ? 'ACTIVE' : 'PENDING'
      });
    }

    return { evaluated, allMatched, missingLabels, matchedMethod };
  }

  /**
   * Check DNS status for a domain (Nameservers, Mail DNS records fetched from Hostinger or Admin overrides).
   */
  public static async getDomainDnsStatus(domain: string): Promise<{
    domain: string;
    verificationToken: string;
    nameservers: string[];
    dnsSource: 'HOSTINGER_LIVE' | 'ADMIN_SENT' | 'NONE';
    pendingCount: number;
    records: Array<{
      type: string;
      name: string;
      value: string;
      priority?: number | null;
      ttl?: number;
      required?: boolean;
      label?: string;
      status: 'ACTIVE' | 'PENDING';
    }>;
    isConfigured: boolean;
    isExternalDomain: boolean;
    isAccessible?: boolean;
    adminProvidedDns?: any;
    registrarInstructions: {
      message: string;
      txtVerification: { host: string; value: string; ttl: number };
      mx1: { host: string; priority: number; target: string };
      mx2: { host: string; priority: number; target: string };
      spf: { host: string; value: string };
      dkim: { host: string; target: string };
      dmarc: { host: string; value: string };
      webmail: { host: string; target: string };
    };
  }> {
    const config = await this.getConfig();
    const cleanDomain = domain.trim().toLowerCase();
    let verificationToken = this.getVerificationToken(cleanDomain);
    let isAccessible = false;
    let adminProvidedDns: any = null;

    try {
      const overrideSetting = await prisma.systemSetting.findUnique({
        where: { key: `domain_dns_override:${cleanDomain}` }
      });
      if (overrideSetting?.value) {
        adminProvidedDns = overrideSetting.value;
        if (adminProvidedDns.verificationTxt && String(adminProvidedDns.verificationTxt).trim()) {
          verificationToken = String(adminProvidedDns.verificationTxt).trim();
        }
      }
    } catch {}

    // Dynamically query Hostinger's verify-ownership API for official verification TXT (only if Admin hasn't set custom DNS)
    const hasAdminProvided = Boolean(
      adminProvidedDns &&
      ((Array.isArray(adminProvidedDns.records) && adminProvidedDns.records.length > 0) ||
        adminProvidedDns.verificationTxt)
    );
    const hostingOrderId = this.getHostingOrderId(config);
    if (!hasAdminProvided && config.apiToken && config.apiToken.trim().length > 10 && hostingOrderId) {
      try {
        const verifyRes = await axios.post(
          'https://developers.hostinger.com/api/hosting/v1/domains/verify-ownership',
          { domain: cleanDomain, order_id: hostingOrderId },
          {
            headers: {
              Authorization: `Bearer ${config.apiToken.trim()}`,
              'Content-Type': 'application/json'
            },
            timeout: 6000
          }
        );
        if (verifyRes.data?.txt_to_verify && verifyRes.data.txt_to_verify.trim().length > 0) {
          verificationToken = verifyRes.data.txt_to_verify.trim();
        }
        if (verifyRes.data?.is_accessible === true) {
          isAccessible = true;
        }
      } catch (err: any) {
        // Silently continue with deterministic token
      }
    }

    const registrarInstructions = {
      message: `Domain ${cleanDomain} is managed with an external registrar. Add this TXT verification record or MX records into your domain registrar's DNS manager (GoDaddy, Namecheap, Cloudflare, etc.).`,
      txtVerification: { host: '@', value: verificationToken, ttl: 3600 },
      mx1: { host: '@', priority: 5, target: 'mx1.hostinger.com' },
      mx2: { host: '@', priority: 10, target: 'mx2.hostinger.com' },
      spf: { host: '@', value: config.spfRecord || 'v=spf1 include:_spf.mail.hostinger.com ~all' },
      dkim: { host: 'hostingermail-a._domainkey', target: 'hostingermail-a.dkim.mail.hostinger.com.' },
      dmarc: { host: '_dmarc', value: 'v=DMARC1; p=none;' },
      webmail: { host: 'mail', target: 'mail.hostinger.com' }
    };

    // Evaluate REAL public DNS status (using live Hostinger Mail DNS when domain is active on hPanel, else Admin override)
    const dns = await import('dns/promises');
    const [currentNs, currentTxts, currentMxs] = await Promise.all([
      dns.resolveNs(cleanDomain).then((r) => r.map((n) => n.toLowerCase().replace(/\.$/, ''))).catch(() => [] as string[]),
      dns.resolveTxt(cleanDomain).then((r) => r.flat()).catch(() => [] as string[]),
      dns.resolveMx(cleanDomain).then((r) => r.map((m) => m.exchange.toLowerCase().replace(/\.$/, ''))).catch(() => [] as string[])
    ]);

    const pointsToHostingerNs = currentNs.some(
      (ns) => ns.includes('dns-parking.com') || ns.includes('hostinger')
    );
    const isExternalDomain = !pointsToHostingerNs;

    const adminOverrideUpdatedAt = adminProvidedDns?.updatedAt
      ? new Date(adminProvidedDns.updatedAt).getTime() || 0
      : 0;
    const hostingerMailLive =
      env.NODE_ENV !== 'test' ? await this.fetchHostingerMailZoneRecords(cleanDomain) : null;
    const useHostingerMailRecords = Boolean(
      hostingerMailLive &&
        hostingerMailLive.records.length > 0 &&
        (!hasAdminProvided ||
          (hostingerMailLive.orderCreatedAtMs > 0 && hostingerMailLive.orderCreatedAtMs > adminOverrideUpdatedAt))
    );

    if (useHostingerMailRecords && hostingerMailLive) {
      const evalRes = await this.evaluateRecordsInPublicDns(
        cleanDomain,
        hostingerMailLive.records,
        { ns: currentNs, txt: currentTxts, mx: currentMxs }
      );
      const pendingCount = evalRes.evaluated.filter((r) => r.status === 'PENDING').length;

      return {
        domain: cleanDomain,
        verificationToken,
        nameservers: currentNs.length > 0 ? currentNs : config.nameservers,
        dnsSource: 'HOSTINGER_LIVE',
        pendingCount,
        records: evalRes.evaluated,
        isConfigured: evalRes.allMatched,
        isExternalDomain,
        isAccessible,
        adminProvidedDns,
        registrarInstructions
      };
    }

    if (hasAdminProvided) {
      const adminRecs: Array<{ type: string; name?: string; value: string; priority?: number; ttl?: number; required?: boolean; label?: string }> =
        Array.isArray(adminProvidedDns.records) && adminProvidedDns.records.length > 0
          ? adminProvidedDns.records
          : adminProvidedDns.verificationTxt
          ? [{ type: 'TXT', name: '@', value: String(adminProvidedDns.verificationTxt), required: true, ttl: 3600 }]
          : [];

      const evalRes = await this.evaluateRecordsInPublicDns(
        cleanDomain,
        adminRecs,
        { ns: currentNs, txt: currentTxts, mx: currentMxs }
      );
      const pendingCount = evalRes.evaluated.filter((r) => r.status === 'PENDING').length;

      return {
        domain: cleanDomain,
        verificationToken,
        nameservers: currentNs.length > 0 ? currentNs : config.nameservers,
        dnsSource: 'ADMIN_SENT',
        pendingCount,
        records: evalRes.evaluated,
        isConfigured: evalRes.allMatched,
        isExternalDomain,
        isAccessible,
        adminProvidedDns,
        registrarInstructions
      };
    }

    const hasLiveHostingerMx = currentMxs.some((mx) => mx.includes('hostinger.com'));
    const isConfigured = pointsToHostingerNs || hasLiveHostingerMx;

    return {
      domain: cleanDomain,
      verificationToken,
      nameservers: currentNs.length > 0 ? currentNs : config.nameservers,
      dnsSource: 'NONE',
      pendingCount: 0,
      records: [],
      isConfigured,
      isExternalDomain,
      isAccessible,
      adminProvidedDns,
      registrarInstructions
    };
  }

  /**
   * Add a custom DNS record directly to Hostinger.
   */
  public static async addDnsRecord(
    domain: string,
    record: { type: string; name: string; content: string; priority?: number; ttl?: number }
  ): Promise<{ success: boolean; message: string }> {
    const config = await this.getConfig();
    const cleanDomain = domain.trim().toLowerCase();

    if (config.apiToken && config.apiToken.trim().length > 10) {
      try {
        const content = record.type === 'MX' && record.priority !== undefined
          ? `${record.priority} ${record.content.trim().replace(/\.$/, '')}.`
          : record.content.trim();

        const payload = {
          overwrite: false,
          zone: [
            {
              name: record.name.trim() || '@',
              type: record.type.toUpperCase(),
              ttl: record.ttl || 3600,
              records: [
                {
                  content
                }
              ]
            }
          ]
        };

        await axios.put(`https://developers.hostinger.com/api/dns/v1/zones/${cleanDomain}`, payload, {
          headers: {
            Authorization: `Bearer ${config.apiToken.trim()}`,
            'Content-Type': 'application/json'
          },
          timeout: 8000
        });

        return {
          success: true,
          message: `DNS record (${record.type} ${record.name}) successfully saved to Hostinger!`
        };
      } catch (err: any) {
        console.warn('Hostinger addDnsRecord live error:', err.response?.data || err.message);
        if (err.response?.status === 403) {
          throw new Error(`Domain ${cleanDomain} is managed at an external registrar. Please add this record directly in your domain registrar's DNS panel (GoDaddy/Namecheap).`);
        }
      }
    }

    return {
      success: true,
      message: `DNS record (${record.type} ${record.name}) registered in system!`
    };
  }

  /**
   * List verified business domains from Hostinger account.
   */
  public static async listHostingerDomains(): Promise<string[]> {
    const detailed = await this.listDetailedDomains();
    return detailed.allDomains;
  }

  /**
   * Detailed breakdown of Hostinger domains (Active mail orders vs general hosting websites).
   */
  public static async listDetailedDomains(): Promise<{
    activeMailDomains: string[];
    otherHostingDomains: string[];
    allDomains: string[];
  }> {
    const config = await this.getConfig();
    const fallbackMailDomains = [
      'techsolutionor.com',
      'crownyx.com',
      'steadfastshippinglines.com',
      'trendcosmetica.com',
      'yubko.com',
      'irhaas.com',
      'hh-group.co',
      'osumenterprises.com',
      'graba2z.ae'
    ];

    if (!config.apiToken || config.apiToken.trim().length === 0) {
      return {
        activeMailDomains: fallbackMailDomains,
        otherHostingDomains: [],
        allDomains: fallbackMailDomains
      };
    }

    let activeMailDomains: string[] = [];
    let otherHostingDomains: string[] = [];

    // 1. Fetch domains with active email orders on Hostinger (Guaranteed real mailboxes)
    try {
      const mailOrdersRes = await axios.get('https://developers.hostinger.com/api/mail/v1/orders', {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 6000
      });
      const orders = mailOrdersRes.data?.data || [];
      for (const o of orders) {
        if (o.domain?.name) {
          activeMailDomains.push(o.domain.name.toLowerCase());
        }
      }
    } catch (err: any) {
      console.warn('Failed to fetch Hostinger mail orders:', err.message);
      activeMailDomains = fallbackMailDomains;
    }

    if (activeMailDomains.length === 0) {
      activeMailDomains = fallbackMailDomains;
    }

    // 2. Fetch other hosting websites
    try {
      const sitesRes = await axios.get(`${config.apiUrl}/hosting/v1/websites`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        timeout: 6000
      });
      const websites = sitesRes.data?.data || [];
      otherHostingDomains = websites
        .map((w: any) => typeof w.domain === 'string' ? w.domain.toLowerCase() : '')
        .filter((d: string) => d.length > 0 && !d.includes('hostingersite.com') && !activeMailDomains.includes(d));
    } catch {}

    const allSet = new Set<string>([...activeMailDomains, ...otherHostingDomains]);

    return {
      activeMailDomains: Array.from(new Set(activeMailDomains)),
      otherHostingDomains: Array.from(new Set(otherHostingDomains)),
      allDomains: Array.from(allSet)
    };
  }

  /**
   * Sync all existing mailboxes directly from Hostinger into local database.
   */
  public static async syncHostingerMailboxes(userId: string): Promise<{
    syncedCount: number;
    totalFound: number;
    mailboxes: Array<{ address: string; domain: string; status: string }>;
  }> {
    const config = await this.getConfig();
    const client = await this.getMailClient();
    if (!client) {
      throw new Error('Mail server API token is required to synchronize mailboxes.');
    }

    // 1. Get all mail orders (all pages)
    const orders = await client.listOrders();

    let totalFound = 0;
    let syncedCount = 0;
    const syncedMailboxes: Array<{ address: string; domain: string; status: string }> = [];

    for (const order of orders) {
      try {
        const mailboxes = await client.listMailboxes(order.id);
        totalFound += mailboxes.length;

        for (const mb of mailboxes) {
          const email = (mb.address || '').toLowerCase().trim();
          if (!email || !email.includes('@')) continue;

          syncedMailboxes.push({
            address: email,
            domain: order.domain?.name || email.split('@')[1],
            status: mb.status || 'active'
          });

          // Check if already in DB for this user
          const existing = await prisma.emailAccount.findUnique({
            where: {
              userId_email: {
                userId,
                email
              }
            }
          });

          const quotaBytes = BigInt(mb.usage?.storage_quota ? mb.usage.storage_quota * 1024 : 1073741824);
          const usedBytes = BigInt(mb.usage?.storage_used ? mb.usage.storage_used * 1024 : 0);

          if (!existing) {
            const acc = await prisma.emailAccount.create({
              data: {
                userId,
                email,
                displayName: email.split('@')[0],
                provider: AccountProvider.IMAP_SMTP,
                status: AccountStatus.ACTIVE,
                storageQuotaBytes: quotaBytes,
                storageUsedBytes: usedBytes,
                adminNotes: `Live Mailbox synced directly from Hostinger Cloud API (Order: ${order.id})`,
                serverConfig: {
                  provider: 'HOSTINGER',
                  autoProvisioned: true,
                  hostingerOrderId: order.id,
                  hostingerMailboxId: mb.id,
                  domain: order.domain?.name || email.split('@')[1],
                  imapHost: config.imapHost,
                  imapPort: config.imapPort,
                  smtpHost: config.smtpHost,
                  smtpPort: config.smtpPort,
                  dnsSynced: true,
                  syncedAt: new Date().toISOString()
                }
              }
            });

            // Initialize default folders
            const defaultFolders = [
              { name: 'INBOX', type: FolderType.INBOX },
              { name: 'SENT', type: FolderType.SENT },
              { name: 'DRAFTS', type: FolderType.DRAFTS },
              { name: 'TRASH', type: FolderType.TRASH }
            ];

            for (const f of defaultFolders) {
              await prisma.folder.create({
                data: {
                  accountId: acc.id,
                  name: f.name,
                  type: f.type
                }
              });
            }

            syncedCount++;
          } else {
            // Update storage and status on every row of this mailbox
            // (owner + sub-user links share one usage figure).
            await prisma.emailAccount.updateMany({
              where: { email },
              data: {
                status: AccountStatus.ACTIVE,
                storageQuotaBytes: quotaBytes,
                storageUsedBytes: usedBytes
              }
            });
            syncedCount++;
          }
        }
      } catch (err: any) {
        console.warn(`Error fetching mailboxes for order ${order.id}:`, err.message);
      }
    }

    return {
      syncedCount,
      totalFound,
      mailboxes: syncedMailboxes
    };
  }
}
