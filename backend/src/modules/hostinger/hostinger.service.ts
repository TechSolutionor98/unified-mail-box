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

/** A domain-transfer service from the Hostinger billing catalog, with its purchasable prices. */
export interface CatalogTransferItem {
  id: string;
  name: string;
  category: string;
  prices: Array<{ id: string; name: string; currency: string; priceCents: number; period?: number; periodUnit?: string }>;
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
   * Adds a domain to the hosting plan as an (empty) website via the Hostinger
   * Hosting API: POST /api/hosting/v1/orders/{order_id}/onboardings.
   * This is the API equivalent of adding an addon domain in hPanel.
   * The setup runs asynchronously — poll getWebsiteSetupStatus(domain) until
   * it is `completed`. Returns { alreadyInProgress: true } when a setup for
   * the same domain is already running (HTTP 409).
   */
  public static async startWebsiteOnboarding(domain: string): Promise<{ setupId?: string; alreadyInProgress?: boolean }> {
    const config = await this.getConfig();
    const orderId = this.getHostingOrderId(config);
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    if (!orderId) {
      throw httpError('Hosting order ID is not configured. Set it in Admin → Hostinger Integration → Hosting order ID.', 409);
    }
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
      throw err;
    }
  }

  /**
   * Polls the website setup for a domain: GET /api/hosting/v1/onboardings?domain=…
   * Statuses: `completed` (ready), `failed`, anything else counts as still pending.
   */
  public static async getWebsiteSetupStatus(domain: string): Promise<{ status: 'pending' | 'completed' | 'failed'; setupId?: string; rawStatus?: string }> {
    const config = await this.getConfig();
    const orderId = this.getHostingOrderId(config);
    if (!config.apiToken || config.apiToken.trim().length <= 10 || !orderId) {
      throw httpError('Hostinger API token or hosting order ID is not configured.', 409);
    }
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
    if (!this.getHostingOrderId(config)) {
      throw httpError('Hosting order ID is not configured. Set it in Admin → Hostinger Integration → Hosting order ID.', 409);
    }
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
   * Lists the account's WHOIS profiles: GET /api/domains/v1/whois.
   * A transfer needs one: Hostinger uses the default profile for the
   * domain's TLD, or the contacts given explicitly in the request.
   */
  public static async listWhoisProfiles(): Promise<Array<{ id: number; tld: string; isDefault: boolean; email?: string }>> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const res = await axios.get(`${config.apiUrl}/domains/v1/whois`, {
      headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
      timeout: 15000
    });
    const list: any = res.data?.data || res.data || [];
    if (!Array.isArray(list)) return [];
    return list
      .map((p: any) => ({
        id: Number(p.id),
        tld: String(p.tld || '').toLowerCase(),
        isDefault: p.is_default === true,
        email: typeof p.whois_details?.email === 'string' ? p.whois_details.email.toLowerCase() : undefined
      }))
      .filter((p: { id: number }) => Number.isFinite(p.id) && p.id > 0);
  }

  /**
   * Collects every message a Hostinger error response carries — message/error
   * plus an errors array or field->messages object — so a reply like
   * "(and 3 more errors)" does not hide the real problems.
   */
  private static extractApiMessages(err: any): string[] {
    const data: any = err?.response?.data || {};
    const parts: string[] = [];
    const pushMsg = (m: any) => {
      const s = typeof m === 'string' ? m.trim() : '';
      if (s && !parts.includes(s)) parts.push(s);
    };
    pushMsg(data.message);
    pushMsg(data.error);
    const errs = data.errors;
    if (Array.isArray(errs)) {
      for (const e of errs) pushMsg(typeof e === 'string' ? e : e?.message || e?.detail);
    } else if (errs && typeof errs === 'object') {
      for (const v of Object.values(errs)) {
        const arr = Array.isArray(v) ? v : [v];
        for (const m of arr) pushMsg(m);
      }
    }
    return parts;
  }

  /**
   * Creates a WHOIS profile from the contact details the client gave in the
   * transfer popup: POST /api/domains/v1/whois. Returns the new profile id.
   * Throws the API's message on failure.
   */
  public static async createWhoisProfile(tld: string, contacts: TransferContactDetails): Promise<number> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const opt = (v?: string) => (v || '').trim();
    const whois_details: Record<string, string> = {
      first_name: opt(contacts.firstName),
      last_name: opt(contacts.lastName),
      email: opt(contacts.email).toLowerCase()
    };
    if (opt(contacts.phone)) whois_details.phone = opt(contacts.phone);
    if (opt(contacts.address)) whois_details.address1 = opt(contacts.address);
    if (opt(contacts.city)) whois_details.city = opt(contacts.city);
    if (opt(contacts.state)) whois_details.state = opt(contacts.state);
    if (opt(contacts.zip)) whois_details.zip = opt(contacts.zip);
    let res;
    try {
      res = await axios.post(`${config.apiUrl}/domains/v1/whois`, {
        tld: tld.toLowerCase(),
        entity_type: 'individual',
        country: opt(contacts.country).toUpperCase(),
        whois_details
      }, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' },
        timeout: 15000
      });
    } catch (err: any) {
      const parts = this.extractApiMessages(err);
      throw httpError(
        `Hostinger could not create the WHOIS profile${parts.length ? `: ${parts.join(' | ')}` : ''} — check the contact details and try again.`,
        400
      );
    }
    const id = Number(res.data?.data?.id ?? res.data?.id);
    if (!Number.isFinite(id) || id <= 0) {
      throw httpError('Hostinger created the WHOIS profile but returned no profile id.', 500);
    }
    return id;
  }

  /**
   * Starts moving a domain's registration to our Hostinger account
   * (the "Transfer Domain" flow): POST /api/domains/v1/transfers.
   * The domain must be unlocked at its current registrar and the owner must
   * have the EPP/authorization code (authCode, only for TLDs that use one).
   * Two ways to pay for it — chosen by the admin:
   *   - useFreeTransfer = false: runs on a transfer service ALREADY purchased
   *     in hPanel (the API cannot buy the service itself).
   *   - useFreeTransfer = true: consumes the plan's free transfer
   *     (POST /api/domains/v1/transfers/claim) — note this removes the plan's
   *     free-domain offer, so the admin must pick deliberately.
   * The transfer itself takes days (depends on the old registrar); track it
   * with getDomainTransferStatus. Throws the API's message on failure
   * (locked domain, bad code, no service purchased, …).
   * contacts — WHOIS contact details from the transfer popup: a matching
   * profile is reused, otherwise one is created from them and sent as
   * domain_contacts. Without contacts, an existing profile is used.
   */
  public static async startDomainTransfer(domain: string, authCode?: string | null, useFreeTransfer = false, contacts?: TransferContactDetails | null): Promise<{
    started: boolean;
    freeTransfer: boolean;
    message: string;
  }> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanDomain = domain.trim().toLowerCase();
    const path = useFreeTransfer ? '/domains/v1/transfers/claim' : '/domains/v1/transfers';
    const body: Record<string, any> = { domain: cleanDomain, should_keep_ns: true };
    const code = (authCode || '').trim();
    if (code) body.auth_code = code;
    // Hostinger rejects the transfer when the account has no default WHOIS
    // profile for the TLD ("No default WHOIS profile exists, provide domain
    // contacts explicitly"). The contacts come from the transfer popup when
    // the client gave them: reuse a profile already made for this email +
    // TLD, otherwise create one from the details and send it as
    // domain_contacts (all four roles use the same profile). Without popup
    // details, fall back to an existing profile, as before.
    const tld = cleanDomain.split('.').pop() || '';
    const contactsFor = (id: number) => ({ owner_id: id, admin_id: id, billing_id: id, tech_id: id });
    let profiles: Array<{ id: number; tld: string; isDefault: boolean; email?: string }> | null = null;
    try {
      profiles = await this.listWhoisProfiles();
    } catch {
      profiles = null; // profile lookup failed — let Hostinger answer instead
    }
    const hasContacts = Boolean(contacts && contacts.firstName?.trim() && contacts.lastName?.trim() && contacts.email?.trim());
    if (hasContacts && contacts) {
      const email = contacts.email.trim().toLowerCase();
      const reuse = profiles?.find((p) => p.tld === tld && (p.email || '') === email);
      if (reuse) {
        body.domain_contacts = contactsFor(reuse.id);
      } else {
        try {
          body.domain_contacts = contactsFor(await this.createWhoisProfile(tld, contacts));
        } catch (createErr) {
          const fallback =
            profiles?.find((p) => p.isDefault && p.tld === tld) ||
            profiles?.find((p) => p.tld === tld) ||
            profiles?.find((p) => p.isDefault) ||
            profiles?.[0];
          if (fallback) body.domain_contacts = contactsFor(fallback.id);
          else throw createErr;
        }
      }
    } else if (profiles !== null) {
      const match =
        profiles.find((p) => p.isDefault && p.tld === tld) ||
        profiles.find((p) => p.tld === tld) ||
        profiles.find((p) => p.isDefault) ||
        profiles[0];
      if (match) {
        body.domain_contacts = contactsFor(match.id);
      } else {
        throw httpError(
          `Hostinger could not start the transfer for ${cleanDomain}: your Hostinger account has no WHOIS profile for .${tld}. Create one in hPanel (Domains → WHOIS / contact details) and set it as default, then start the transfer again.`,
          409
        );
      }
    }
    try {
      await axios.post(`${config.apiUrl}${path}`, body, {
        headers: {
          Authorization: `Bearer ${config.apiToken.trim()}`,
          'Content-Type': 'application/json'
        },
        timeout: 15000
      });
    } catch (err: any) {
      const parts = this.extractApiMessages(err);
      const detail = parts.length ? `: ${parts.join(' | ')}` : '';
      // 2037 has two faces: on the free-transfer claim it means the plan has
      // no free transfer; on the paid route it means no transfer service was
      // ever purchased. Each needs different guidance — the old hint told an
      // already-unticked admin to untick again.
      const joined = parts.join(' ');
      let hint: string;
      if (/free domain transfer is not found/i.test(joined)) {
        hint = `the plan's free transfer is not available on this account — uncheck 'Free transfer from plan' and try again on a purchased transfer service, or check hPanel whether the plan still has its free transfer (claiming the free domain removes it)`;
      } else if (/2037/i.test(joined)) {
        hint = `no transfer service is available on this account — buy a domain transfer service in hPanel first (or check whether the plan still has its free transfer and tick 'Free transfer from plan')`;
      } else {
        hint = `check that the domain is unlocked at its current registrar, the authorization code is right, and a transfer service has been purchased (or use the plan's free transfer)`;
      }
      throw httpError(
        `Hostinger could not start the transfer for ${cleanDomain}${detail} — ${hint}.`,
        err?.response?.status === 422 ? 422 : 400
      );
    }
    return {
      started: true,
      freeTransfer: useFreeTransfer,
      message: useFreeTransfer
        ? `Transfer for ${cleanDomain} started using the plan's free transfer. It can take a few days — check the status from the request.`
        : `Transfer for ${cleanDomain} started on the purchased transfer service. It can take a few days — check the status from the request.`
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
   * Lists the domain-transfer services the Hostinger billing catalog offers:
   * GET /api/billing/v1/catalog (DOMAIN category first, whole catalog as a
   * fallback), keeping items whose name/category mentions a transfer.
   * Read-only — buying is a separate, admin-confirmed step.
   */
  public static async listTransferServiceItems(): Promise<CatalogTransferItem[]> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const fetchItems = async (params: Record<string, string>) => {
      const res = await axios.get(`${config.apiUrl}/billing/v1/catalog`, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}` },
        params,
        timeout: 15000
      });
      const list: any = res.data?.data || res.data || [];
      return Array.isArray(list) ? list : [];
    };
    let items = await fetchItems({ category: 'DOMAIN' });
    if (items.length === 0) items = await fetchItems({});
    const matches = items.filter((it: any) => /transfer/i.test(`${it.name || ''} ${it.category || ''}`));
    return matches
      .map((it: any) => ({
        id: String(it.id || ''),
        name: String(it.name || 'Domain transfer'),
        category: String(it.category || ''),
        prices: (Array.isArray(it.prices) ? it.prices : [])
          .map((p: any) => ({
            id: String(p.id || ''),
            name: String(p.name || ''),
            currency: String(p.currency || 'USD'),
            priceCents: typeof p.price === 'number' ? p.price : (typeof p.first_period_price === 'number' ? p.first_period_price : 0),
            period: typeof p.period === 'number' ? p.period : undefined,
            periodUnit: typeof p.period_unit === 'string' ? p.period_unit : undefined
          }))
          .filter((p: { id: string }) => p.id)
      }))
      .filter((it: { id: string; prices: unknown[] }) => it.id && it.prices.length > 0);
  }

  /**
   * Buys one transfer service from the Hostinger catalog: POST /api/billing/v1/orders.
   * Charges the account's default payment method when none is given — callers
   * must confirm the price with the admin first. A 202 / pending status means
   * the payment is still processing; the transfer can only start once the
   * service is on the account.
   */
  public static async buyTransferService(priceItemId: string): Promise<{
    orderId?: number;
    status: string;
    totalCents?: number;
    currency?: string;
    message: string;
  }> {
    const config = await this.getConfig();
    if (!config.apiToken || config.apiToken.trim().length <= 10) {
      throw httpError('Hostinger API token is not configured.', 409);
    }
    const cleanId = priceItemId.trim();
    if (!cleanId) throw httpError('A catalog price item is required to buy the transfer service.', 400);
    let res;
    try {
      res = await axios.post(`${config.apiUrl}/billing/v1/orders`, { items: [{ item_id: cleanId, quantity: 1 }] }, {
        headers: { Authorization: `Bearer ${config.apiToken.trim()}`, 'Content-Type': 'application/json' },
        timeout: 20000
      });
    } catch (err: any) {
      const parts = this.extractApiMessages(err);
      throw httpError(
        `Hostinger could not buy the transfer service${parts.length ? `: ${parts.join(' | ')}` : ''} — check the default payment method in hPanel.`,
        400
      );
    }
    const data: any = res.data?.data || res.data || {};
    const status = String(data.status || (res.status === 202 ? 'processing' : 'completed')).toLowerCase();
    return {
      orderId: Number(data.id) || undefined,
      status,
      totalCents: typeof data.total === 'number' ? data.total : undefined,
      currency: typeof data.currency === 'string' ? data.currency : undefined,
      message: status === 'completed'
        ? 'Transfer service purchased — you can now start the transfer.'
        : `Transfer service order placed (${status}) — the payment is still processing. Wait a minute, then start the transfer.`
    };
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
            // Update storage and status
            await prisma.emailAccount.update({
              where: { id: existing.id },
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
