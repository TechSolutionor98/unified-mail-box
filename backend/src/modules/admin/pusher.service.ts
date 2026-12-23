import crypto from 'node:crypto';
import { SuperSettingsService } from './super-settings.service';

/**
 * Pusher real-time admin notifications via the Pusher HTTP API (signed
 * request, no SDK dependency). Active only when the super admin has saved
 * appId/key/secret/cluster in Super Admin Settings > Pusher Settings.
 * Failures are logged and never break the main flow.
 */

export const ADMIN_CHANNEL = 'admin-notifications';

interface PusherConfig {
  appId: string;
  key: string;
  secret: string;
  cluster: string;
}

export class PusherService {
  public static async getConfig(): Promise<PusherConfig | null> {
    const v = await SuperSettingsService.getInternalValues('pusher');
    const cfg: PusherConfig = {
      appId: String(v.appId || '').trim(),
      key: String(v.key || '').trim(),
      secret: String(v.secret || '').trim(),
      cluster: String(v.cluster || '').trim()
    };
    return cfg.appId && cfg.key && cfg.secret && cfg.cluster ? cfg : null;
  }

  /** Public config for the admin frontend — key/cluster only, never secret. */
  public static async getPublicConfig(): Promise<{ enabled: boolean; key?: string; cluster?: string; channel?: string }> {
    const cfg = await this.getConfig();
    if (!cfg) return { enabled: false };
    return { enabled: true, key: cfg.key, cluster: cfg.cluster, channel: ADMIN_CHANNEL };
  }

  public static async trigger(event: string, data: Record<string, any>): Promise<{ sent: boolean; error: string | null }> {
    try {
      const cfg = await this.getConfig();
      if (!cfg) return { sent: false, error: 'Pusher keys are not saved yet (Super Admin Settings > Pusher Settings)' };

      const body = JSON.stringify({ name: event, channel: ADMIN_CHANNEL, data: JSON.stringify(data) });
      const bodyMd5 = crypto.createHash('md5').update(body).digest('hex');
      const timestamp = Math.floor(Date.now() / 1000);
      const path = `/apps/${cfg.appId}/events`;
      const query = `auth_key=${cfg.key}&auth_timestamp=${timestamp}&auth_version=1.0&body_md5=${bodyMd5}`;
      const signature = crypto
        .createHmac('sha256', cfg.secret)
        .update(`POST\n${path}\n${query}`)
        .digest('hex');
      const url = `https://api-${cfg.cluster}.pusher.com${path}?${query}&auth_signature=${signature}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const error = `Pusher rejected the event (HTTP ${res.status}) ${text.slice(0, 200)}`.trim();
        console.warn(`[Pusher] ${event} failed:`, error);
        return { sent: false, error };
      }
      console.log(`[Pusher] Event sent: ${event}`);
      return { sent: true, error: null };
    } catch (err: any) {
      console.warn('[Pusher] Trigger notice:', err.message);
      return { sent: false, error: err.message || 'Pusher request failed' };
    }
  }

  /** Fire-and-forget variant for hooks inside other flows. */
  public static notify(event: string, data: Record<string, any>): void {
    this.trigger(event, data).catch(() => {});
  }
}
