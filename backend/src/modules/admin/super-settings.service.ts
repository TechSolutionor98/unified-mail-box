import { prisma } from '../../db';
import { defaultVault } from '../../crypto/vault';
import { AdminNotificationService } from './admin-notification.service';

/**
 * Super Admin Settings sections (client reference layout).
 * Stored in SystemSetting key `super_settings_<section>` (Json) — no schema
 * change. Secret fields are vault-encrypted at rest (`<field>Encrypted`)
 * and never returned raw: GET returns '' + has<Field> + <field>Masked.
 * Email/SMTP reuses the existing Admin Alert SMTP config storage
 * (AdminNotificationService) so there is exactly one SMTP config.
 */

type FieldType = 'string' | 'boolean' | 'number' | 'secret' | 'enum';
interface FieldDef {
  type: FieldType;
  def: string | boolean | number;
  options?: string[];
  maxLength?: number;
}

export const SUPER_SETTINGS_SECTIONS: Record<string, Record<string, FieldDef>> = {
  application: {
    appName: { type: 'string', def: '' },
    supportEmail: { type: 'string', def: '' },
    defaultCurrency: { type: 'string', def: 'AED' },
    timezone: { type: 'string', def: 'Asia/Dubai' },
    maintenanceMode: { type: 'boolean', def: false },
    registrationOpen: { type: 'boolean', def: true }
  },
  emailSmtp: {
    // Backed by AdminNotificationService config (see get/save below).
    smtpHost: { type: 'string', def: '' },
    smtpPort: { type: 'number', def: 465 },
    smtpSecure: { type: 'boolean', def: true },
    smtpUser: { type: 'string', def: '' },
    smtpPass: { type: 'secret', def: '' },
    fromName: { type: 'string', def: '' },
    fromEmail: { type: 'string', def: '' },
    adminNotificationEmail: { type: 'string', def: '' }
  },
  paymentGateways: {
    offlineEnabled: { type: 'boolean', def: false },
    offlineDetails: { type: 'string', def: '', maxLength: 4000 },
    stripePubKey: { type: 'string', def: '' },
    stripeSecretKey: { type: 'secret', def: '' },
    paypalMode: { type: 'enum', def: 'sandbox', options: ['sandbox', 'live'] },
    paypalClientId: { type: 'string', def: '' },
    paypalAppSecret: { type: 'secret', def: '' },
    razorpayKeyId: { type: 'string', def: '' },
    razorpayKeySecret: { type: 'secret', def: '' },
    pesapalConsumerKey: { type: 'string', def: '' },
    pesapalConsumerSecret: { type: 'secret', def: '' },
    pesapalIsLive: { type: 'boolean', def: false },
    paystackPublicKey: { type: 'string', def: '' },
    paystackSecretKey: { type: 'secret', def: '' }
  },
  backup: {
    autoBackupEnabled: { type: 'boolean', def: false },
    frequency: { type: 'enum', def: 'daily', options: ['daily', 'weekly', 'monthly'] },
    retentionDays: { type: 'number', def: 14 }
  },
  cronJobs: {
    mailSyncEnabled: { type: 'boolean', def: true },
    packageExpiryEnabled: { type: 'boolean', def: true }
  },
  pusher: {
    appId: { type: 'string', def: '' },
    key: { type: 'string', def: '' },
    secret: { type: 'secret', def: '' },
    cluster: { type: 'string', def: '' }
  },
  additionalCode: {
    customJs: { type: 'string', def: '', maxLength: 50000 },
    customCss: { type: 'string', def: '', maxLength: 50000 }
  }
};

const keyFor = (section: string) => `super_settings_${section}`;
const MASK = '••••••••';
const isMasked = (v: string) => !v.trim() || /^[•*]+$/.test(v.trim());
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function readRaw(section: string): Promise<Record<string, any>> {
  const row = await prisma.systemSetting.findUnique({ where: { key: keyFor(section) } });
  const val = row?.value as unknown;
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, any>) : {};
}

function publicView(section: string, raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [field, def] of Object.entries(SUPER_SETTINGS_SECTIONS[section])) {
    if (def.type === 'secret') {
      const has = Boolean(raw[`${field}Encrypted`]);
      out[field] = '';
      out[`has${cap(field)}`] = has;
      out[`${field}Masked`] = has ? MASK : '';
    } else {
      out[field] = raw[field] !== undefined ? raw[field] : def.def;
    }
  }
  return out;
}

export class SuperSettingsService {
  public static isSection(section: string): boolean {
    return Object.prototype.hasOwnProperty.call(SUPER_SETTINGS_SECTIONS, section);
  }

  public static async getSection(section: string): Promise<Record<string, any>> {
    if (section === 'emailSmtp') {
      const [cfg, raw] = await Promise.all([AdminNotificationService.getPublicConfig(), readRaw(section)]);
      return {
        smtpHost: cfg.smtpHost,
        smtpPort: cfg.smtpPort,
        smtpSecure: cfg.smtpSecure,
        smtpUser: cfg.smtpUser,
        smtpPass: '',
        hasSmtpPass: cfg.hasSmtpPass,
        smtpPassMasked: cfg.hasSmtpPass ? MASK : '',
        fromName: raw.fromName || '',
        fromEmail: cfg.fromEmail,
        adminNotificationEmail: cfg.adminNotificationEmail,
        detectedFallbackEmail: cfg.detectedFallbackEmail
      };
    }
    return publicView(section, await readRaw(section));
  }

  public static async saveSection(
    adminId: string,
    section: string,
    input: Record<string, any>
  ): Promise<Record<string, any>> {
    const defs = SUPER_SETTINGS_SECTIONS[section];
    const body = input && typeof input === 'object' ? input : {};

    if (section === 'emailSmtp') {
      // Single SMTP storage: delegate to the existing alert config.
      await AdminNotificationService.saveConfig(adminId, {
        adminNotificationEmail: typeof body.adminNotificationEmail === 'string' ? body.adminNotificationEmail : undefined,
        smtpHost: typeof body.smtpHost === 'string' ? body.smtpHost : undefined,
        smtpPort: body.smtpPort !== undefined ? Number(body.smtpPort) || 465 : undefined,
        smtpSecure: body.smtpSecure !== undefined ? Boolean(body.smtpSecure) : undefined,
        smtpUser: typeof body.smtpUser === 'string' ? body.smtpUser : undefined,
        smtpPass:
          typeof body.smtpPass === 'string' && !isMasked(body.smtpPass) ? body.smtpPass : undefined,
        fromEmail: typeof body.fromEmail === 'string' ? body.fromEmail : undefined
      });
      if (typeof body.fromName === 'string') {
        const raw = await readRaw(section);
        raw.fromName = body.fromName.trim().slice(0, 200);
        await prisma.systemSetting.upsert({
          where: { key: keyFor(section) },
          create: { key: keyFor(section), value: raw as any, updatedByUserId: adminId },
          update: { value: raw as any, updatedByUserId: adminId }
        });
      }
      return this.getSection(section);
    }

    const raw = await readRaw(section);
    for (const [field, def] of Object.entries(defs)) {
      if (!(field in body)) continue;
      const v = body[field];
      if (def.type === 'secret') {
        if (typeof v === 'string' && !isMasked(v)) {
          raw[`${field}Encrypted`] = defaultVault.encrypt(v.trim());
        }
        // empty / masked = keep existing secret
      } else if (def.type === 'boolean') {
        raw[field] = Boolean(v);
      } else if (def.type === 'number') {
        const n = Number(v);
        raw[field] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : def.def;
      } else if (def.type === 'enum') {
        raw[field] = def.options!.includes(String(v)) ? String(v) : def.def;
      } else {
        raw[field] = typeof v === 'string' ? v.slice(0, def.maxLength || 500) : def.def;
      }
    }
    // Whitelist only: drop anything not defined (and stale secret plaintext).
    for (const k of Object.keys(raw)) {
      const base = k.replace(/Encrypted$/, '');
      if (!(base in defs)) delete raw[k];
    }

    await prisma.systemSetting.upsert({
      where: { key: keyFor(section) },
      create: { key: keyFor(section), value: raw as any, updatedByUserId: adminId },
      update: { value: raw as any, updatedByUserId: adminId }
    });

    // Wire registration toggle into the existing enforcement key read by
    // AuthService.register (`allow_public_signup`).
    if (section === 'application' && 'registrationOpen' in body) {
      await prisma.systemSetting.upsert({
        where: { key: 'allow_public_signup' },
        create: { key: 'allow_public_signup', value: { enabled: Boolean(body.registrationOpen) } as any, updatedByUserId: adminId },
        update: { value: { enabled: Boolean(body.registrationOpen) } as any, updatedByUserId: adminId }
      });
    }

    return publicView(section, raw);
  }

  /** Offline payment details for the user Packages page (non-secret). */
  public static async getOfflinePayment(): Promise<{ enabled: boolean; details: string }> {
    const raw = await readRaw('paymentGateways');
    return {
      enabled: Boolean(raw.offlineEnabled) && Boolean(String(raw.offlineDetails || '').trim()),
      details: String(raw.offlineDetails || '')
    };
  }
}
