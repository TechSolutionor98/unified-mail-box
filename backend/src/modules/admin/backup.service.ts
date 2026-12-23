import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../../db';
import { SuperSettingsService } from './super-settings.service';

/**
 * Real data-export backups: a timestamped JSON file in backend/backups/
 * with the platform's key tables. Secrets are NEVER included (no password
 * hashes, no encrypted mailbox credentials, no vault-encrypted setting
 * secrets) — so this is a data export for recovery/reference, not a full
 * MySQL dump, and restore is a manual process (no fake restore button).
 */

const BACKUP_DIR = path.resolve(__dirname, '../../../backups');
const NAME_RE = /^backup-[0-9TZ:.-]+\.json$/;

export interface BackupInfo {
  name: string;
  sizeBytes: number;
  createdAt: string;
}

function ensureDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function safeName(name: string): string {
  const base = path.basename(String(name || ''));
  if (!NAME_RE.test(base)) throw new Error('Invalid backup file name');
  return base;
}

/** Strip anything secret-shaped from a settings value before export. */
function maskSettings(value: any): any {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(maskSettings);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (/encrypted|password|secret|token|authcode|credentials/i.test(k)) continue;
    out[k] = maskSettings(v);
  }
  return out;
}

export class BackupService {
  public static async createBackup(reason: 'manual' | 'auto' = 'manual'): Promise<BackupInfo & { counts: Record<string, number> }> {
    ensureDir();
    const [users, packages, coupons, userPackages, domainRequests, domainAssignments, emailAccounts, systemSettings, announcements] =
      await Promise.all([
        prisma.user.findMany({
          select: {
            id: true, email: true, name: true, role: true, status: true, parentId: true,
            isBusiness: true, businessName: true, ownerPhone: true, businessPhone: true,
            businessAddress: true, businessCity: true, businessCountry: true, businessWebsite: true,
            maxAccounts: true, dailySendLimit: true, storageQuotaBytes: true,
            createdById: true, createdByLabel: true, createdAt: true, updatedAt: true
          }
        }),
        prisma.package.findMany(),
        prisma.coupon.findMany(),
        prisma.userPackage.findMany(),
        prisma.domainRequest.findMany({
          select: {
            id: true, userId: true, domain: true, status: true, requestType: true,
            transferStatus: true, userNote: true, adminNote: true, resolvedById: true,
            resolvedAt: true, createdAt: true, updatedAt: true
          }
        }),
        prisma.domainAssignment.findMany(),
        prisma.emailAccount.findMany({
          select: {
            id: true, userId: true, email: true, displayName: true, provider: true, status: true,
            storageQuotaBytes: true, storageUsedBytes: true, adminNotes: true, serverConfig: true,
            lastSyncAt: true, receiveSuspended: true, sendRestriction: true, loginSuspended: true,
            createdAt: true, updatedAt: true
          }
        }),
        prisma.systemSetting.findMany({ select: { key: true, value: true, updatedAt: true } }),
        prisma.announcement.findMany()
      ]);

    const data = {
      meta: {
        createdAt: new Date().toISOString(),
        reason,
        type: 'data-export',
        note: 'Key tables as JSON. Password hashes, mailbox credentials and secret keys are NOT included. This is not a full MySQL dump; restore is manual.'
      },
      users,
      packages,
      coupons,
      userPackages,
      domainRequests,
      domainAssignments,
      emailAccounts,
      systemSettings: systemSettings.map((s) => ({ key: s.key, value: maskSettings(s.value), updatedAt: s.updatedAt })),
      announcements
    };

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `backup-${stamp}.json`;
    const file = path.join(BACKUP_DIR, name);
    // BigInt (storage bytes) -> string
    fs.writeFileSync(file, JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2), 'utf8');
    const stat = fs.statSync(file);
    console.log(`[Backup] Created ${name} (${stat.size} bytes, ${reason})`);
    await this.cleanupRetention().catch((e) => console.warn('[Backup] Retention cleanup notice:', e.message));
    return {
      name,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      counts: {
        users: users.length, packages: packages.length, coupons: coupons.length,
        userPackages: userPackages.length, domainRequests: domainRequests.length,
        emailAccounts: emailAccounts.length
      }
    };
  }

  public static listBackups(): BackupInfo[] {
    ensureDir();
    return fs.readdirSync(BACKUP_DIR)
      .filter((n) => NAME_RE.test(n))
      .map((name) => {
        const stat = fs.statSync(path.join(BACKUP_DIR, name));
        return { name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public static backupPath(name: string): string {
    const file = path.join(BACKUP_DIR, safeName(name));
    if (!fs.existsSync(file)) throw new Error('Backup not found');
    return file;
  }

  public static deleteBackup(name: string): void {
    fs.unlinkSync(this.backupPath(name));
    console.log(`[Backup] Deleted ${safeName(name)}`);
  }

  /** Delete backups older than the retention days setting (0 = keep all). */
  public static async cleanupRetention(): Promise<number> {
    const settings = await SuperSettingsService.getInternalValues('backup');
    const days = Number(settings.retentionDays ?? 14);
    if (!days || days <= 0) return 0;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    let removed = 0;
    for (const b of this.listBackups()) {
      if (new Date(b.createdAt).getTime() < cutoff) {
        fs.unlinkSync(path.join(BACKUP_DIR, b.name));
        removed++;
      }
    }
    if (removed) console.log(`[Backup] Retention cleanup removed ${removed} old backup(s)`);
    return removed;
  }
}
