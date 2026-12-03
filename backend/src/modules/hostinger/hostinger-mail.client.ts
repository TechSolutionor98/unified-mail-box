import axios, { type AxiosError, type Method } from 'axios';

/**
 * Typed client for the official Hostinger Mail API (v1).
 * Reference: https://developers.hostinger.com/openapi/openapi.json  (paths under /api/mail/v1)
 *
 * Note: Hostinger's API cannot create mail orders or attach new domains — orders are read-only.
 * Mailboxes can only be created inside a domain that already has a mail order (added via hPanel).
 */
const MAIL_API_BASE = 'https://developers.hostinger.com/api/mail/v1';
const MAX_PAGES = 50;

export type HostingerOrderStatus = 'pending_setup' | 'active' | 'suspended';

export interface HostingerMailOrder {
  id: string;
  status: HostingerOrderStatus;
  is_trial: boolean;
  seats: number;
  domain: { id: string; name: string } | null;
  plan: { name?: string } | null;
  created_at: string;
  expires_at: string | null;
}

export interface HostingerOrderPlan {
  name: string;
  title?: string;
  domain: {
    mailbox_quota: number;
    forwarder_quota: number;
    alias_quota: number;
    is_catchall_enabled: boolean;
    is_imap_enabled: boolean;
    is_pop3_enabled: boolean;
  };
  mailbox: {
    storage_quota: number;
    messages_quota: number;
    forwarder_quota: number;
    alias_quota: number;
    max_outbound_message_size: number;
    max_outbound_attachment_size: number;
    max_outbound_recipient_limit: number;
    rate_limit_inbound: string;
    rate_limit_outbound: string;
  };
}

export interface HostingerMailbox {
  id: string;
  address: string;
  status: 'active' | 'suspended';
  status_reason: string | null;
  protocols: {
    is_imap_enabled: boolean;
    is_pop3_enabled: boolean;
    is_smtp_in_enabled: boolean;
    is_smtp_out_enabled: boolean;
  };
  counts: { forwarders: number; aliases: number; autoreplies: number };
  is_catchall: boolean;
  usage: {
    /** kilobytes */
    storage_used: number;
    /** kilobytes */
    storage_quota: number;
    messages_used: number;
    messages_quota: number;
    synced_at: string | null;
  };
  created_at: string;
  updated_at: string;
}

interface MailboxRef {
  id: string;
  address: string;
}

export interface HostingerAlias {
  id: string;
  address: string;
  mailbox: MailboxRef;
  is_active: boolean;
  created_at: string | null;
  updated_at: string;
}

export interface HostingerForwarder {
  id: string;
  mailbox: MailboxRef;
  destination: string;
  is_keep_copy_enabled: boolean;
  is_active: boolean;
  is_confirmed: boolean;
  created_at: string;
  updated_at: string;
}

export interface HostingerAutoreply {
  id: string;
  mailbox: MailboxRef;
  subject: string;
  body: string;
  display_name: string | null;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutoreplyInput {
  subject: string;
  body: string;
  display_name?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
}

export interface HostingerCatchall {
  id: string;
  mailbox: MailboxRef;
  is_active: boolean;
  is_confirmed?: boolean;
  created_at?: string;
  updated_at?: string;
}

interface PaginatedResponse<T> {
  data: T[];
  meta?: { current_page?: number; per_page?: number; total?: number };
}

/** Hostinger's local_part rule from the OpenAPI spec. */
export const HOSTINGER_LOCAL_PART_PATTERN = /^(?=[a-z0-9])(?=.*[a-z0-9]$)[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/;

export class HostingerApiError extends Error {
  /** HTTP status we return to our own API clients. */
  public readonly statusCode: number;
  /** Raw status returned by Hostinger (0 for network failures). */
  public readonly hostingerStatus: number;

  constructor(message: string, statusCode: number, hostingerStatus: number) {
    super(message);
    this.name = 'HostingerApiError';
    this.statusCode = statusCode;
    this.hostingerStatus = hostingerStatus;
  }
}

const badRequest = (message: string) => new HostingerApiError(message, 400, 0);

export const validateLocalPart = (localPart: string): string => {
  const clean = localPart.trim().toLowerCase();
  if (!clean || clean.length > 50 || !HOSTINGER_LOCAL_PART_PATTERN.test(clean)) {
    throw badRequest(
      'Invalid mailbox name. Use lowercase letters, numbers, dots, dashes or underscores (max 50 characters), starting and ending with a letter or number.'
    );
  }
  return clean;
};

export const validateMailboxPassword = (password: string): string => {
  if (typeof password !== 'string' || password.length < 8 || password.length > 50) {
    throw badRequest('Mailbox password must be between 8 and 50 characters.');
  }
  return password;
};

export class HostingerMailClient {
  constructor(private readonly apiToken: string) {}

  // ---------- Orders ----------

  public listOrders(filters: { domain?: string; status?: HostingerOrderStatus } = {}) {
    return this.listAll<HostingerMailOrder>('/orders', filters);
  }

  /** Returns the mail order attached to a domain, preferring an active one. */
  public async findOrderForDomain(domain: string): Promise<HostingerMailOrder | null> {
    const clean = domain.trim().toLowerCase();
    const orders = await this.listOrders({ domain: clean });
    const matching = orders.filter((o) => o.domain?.name?.toLowerCase() === clean);
    return matching.find((o) => o.status === 'active') || matching[0] || null;
  }

  public getOrderPlan(orderId: string) {
    return this.request<HostingerOrderPlan>('GET', `/orders/${encodeURIComponent(orderId)}/plan`);
  }

  // ---------- Mailboxes ----------

  public listMailboxes(orderId: string, search?: string) {
    return this.listAll<HostingerMailbox>(`/orders/${encodeURIComponent(orderId)}/mailboxes`, search ? { search } : {});
  }

  public async findMailboxByAddress(orderId: string, address: string): Promise<HostingerMailbox | null> {
    const clean = address.trim().toLowerCase();
    const results = await this.listMailboxes(orderId, clean);
    return results.find((m) => m.address.toLowerCase() === clean) || null;
  }

  public async createMailbox(orderId: string, localPart: string, password: string) {
    return this.request<HostingerMailbox>('POST', `/orders/${encodeURIComponent(orderId)}/mailboxes`, {
      local_part: validateLocalPart(localPart),
      password: validateMailboxPassword(password)
    });
  }

  public deleteMailbox(mailboxId: string) {
    return this.request<{ message: string }>('DELETE', `/mailboxes/${encodeURIComponent(mailboxId)}`);
  }

  public async changeMailboxPassword(mailboxId: string, password: string) {
    return this.request<{ message: string }>('PATCH', `/mailboxes/${encodeURIComponent(mailboxId)}/password`, {
      password: validateMailboxPassword(password)
    });
  }

  // ---------- Aliases ----------

  public listAliases(orderId: string) {
    return this.listAll<HostingerAlias>(`/orders/${encodeURIComponent(orderId)}/aliases`);
  }

  public async createAlias(mailboxId: string, localPart: string) {
    return this.request<HostingerAlias>('POST', `/mailboxes/${encodeURIComponent(mailboxId)}/aliases`, {
      local_part: validateLocalPart(localPart)
    });
  }

  public deleteAlias(aliasId: string) {
    return this.request<{ message: string }>('DELETE', `/aliases/${encodeURIComponent(aliasId)}`);
  }

  // ---------- Forwarders ----------

  public listForwarders(orderId: string) {
    return this.listAll<HostingerForwarder>(`/orders/${encodeURIComponent(orderId)}/forwarders`);
  }

  public createForwarder(mailboxId: string, destination: string, keepCopy: boolean) {
    return this.request<HostingerForwarder>('POST', `/mailboxes/${encodeURIComponent(mailboxId)}/forwarders`, {
      destination: destination.trim().toLowerCase(),
      is_keep_copy_enabled: keepCopy
    });
  }

  public deleteForwarder(forwarderId: string) {
    return this.request<{ message: string }>('DELETE', `/forwarders/${encodeURIComponent(forwarderId)}`);
  }

  public setForwarderKeepCopy(forwarderId: string, enabled: boolean) {
    return this.request<{ message: string }>('PATCH', `/forwarders/${encodeURIComponent(forwarderId)}/keep-copy`, {
      is_keep_copy_enabled: enabled
    });
  }

  public resendForwarderConfirmation(forwarderId: string) {
    return this.request<{ message: string }>('POST', `/forwarders/${encodeURIComponent(forwarderId)}/confirmation/resend`);
  }

  // ---------- Autoreplies ----------

  public listAutoreplies(orderId: string) {
    return this.listAll<HostingerAutoreply>(`/orders/${encodeURIComponent(orderId)}/autoreplies`);
  }

  public createAutoreply(mailboxId: string, input: AutoreplyInput) {
    return this.request<HostingerAutoreply>('POST', `/mailboxes/${encodeURIComponent(mailboxId)}/autoreplies`, input);
  }

  public updateAutoreply(autoreplyId: string, input: AutoreplyInput) {
    return this.request<HostingerAutoreply>('PUT', `/autoreplies/${encodeURIComponent(autoreplyId)}`, input);
  }

  public deleteAutoreply(autoreplyId: string) {
    return this.request<{ message: string }>('DELETE', `/autoreplies/${encodeURIComponent(autoreplyId)}`);
  }

  // ---------- Catch-All ----------

  public listCatchalls(orderId: string) {
    return this.listAll<HostingerCatchall>(`/orders/${encodeURIComponent(orderId)}/catchalls`);
  }

  public createCatchall(mailboxId: string) {
    return this.request<HostingerCatchall>('POST', `/mailboxes/${encodeURIComponent(mailboxId)}/catchalls`, {});
  }

  public deleteCatchall(catchallId: string) {
    return this.request<{ message: string }>('DELETE', `/catchalls/${encodeURIComponent(catchallId)}`);
  }

  // ---------- Internals ----------

  private async listAll<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T[]> {
    const perPage = 100;
    const items: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await this.request<PaginatedResponse<T>>('GET', path, undefined, {
        ...params,
        page: String(page),
        per_page: String(perPage)
      });
      const batch = Array.isArray(res?.data) ? res.data : [];
      items.push(...batch);
      const total = res?.meta?.total;
      if (batch.length < perPage || (typeof total === 'number' && items.length >= total)) break;
    }
    return items;
  }

  private async request<T>(
    method: Method,
    path: string,
    data?: unknown,
    params?: Record<string, string | undefined>
  ): Promise<T> {
    try {
      const res = await axios.request<T>({
        method,
        url: `${MAIL_API_BASE}${path}`,
        data,
        params,
        timeout: 15000,
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        }
      });
      return res.data;
    } catch (err) {
      throw HostingerMailClient.toApiError(err as AxiosError<any>);
    }
  }

  private static toApiError(err: AxiosError<any>): HostingerApiError {
    const status = err.response?.status ?? 0;
    const body = err.response?.data;
    let detail: string = (body && typeof body.message === 'string' && body.message) || err.message || 'Unknown error';

    // Laravel-style validation errors: { errors: { field: ["msg"] } }
    if (body && body.errors && typeof body.errors === 'object') {
      const msgs = Object.values(body.errors as Record<string, unknown>)
        .flat()
        .filter((m): m is string => typeof m === 'string');
      if (msgs.length > 0) detail = msgs.join(' ');
    }

    // Never pass 401 through: our frontend treats 401 as "log the user out".
    if (status === 401 || status === 403) {
      return new HostingerApiError(`Hostinger rejected the API token (${status}). Check the token in Admin → Hostinger settings.`, 502, status);
    }
    if (status === 404) return new HostingerApiError(`Hostinger: ${detail}`, 404, status);
    if (status === 409) return new HostingerApiError(`Hostinger: ${detail}`, 409, status);
    if (status === 422 || status === 400) return new HostingerApiError(`Hostinger: ${detail}`, 400, status);
    if (status === 429) return new HostingerApiError('Hostinger API rate limit reached. Please try again in a minute.', 429, status);
    if (status === 0) return new HostingerApiError(`Could not reach Hostinger API: ${detail}`, 502, status);
    return new HostingerApiError(`Hostinger API error (${status}): ${detail}`, 502, status);
  }
}
