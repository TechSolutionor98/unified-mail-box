import fs from 'node:fs';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import { prisma } from '../../db';
import { SuperSettingsService } from './super-settings.service';

/**
 * Real data-export backups: a timestamped JSON file in backend/backups/
 * with the platform's key tables. Secrets are NEVER included (no password
 * hashes, no encrypted mailbox credentials, no vault-encrypted setting
 * secrets) — so this is a data export for recovery/reference, not a full
 * MySQL dump, and restore merges/upserts (existing data is NOT wiped).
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
        note: 'Key tables as JSON. Password hashes, mailbox credentials and secret keys are NOT included. This is not a full MySQL dump; restore merges/upserts and does not wipe existing data.'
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

  /** Validate a parsed backup object; returns counts or throws honest error. */
  public static validateBackup(data: any): Record<string, number> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid backup: file is not a backup JSON object');
    if (!data.meta || data.meta.type !== 'data-export') throw new Error('Invalid backup: missing data-export marker (meta.type). Only backups created by this platform can be restored.');
    const tables = ['users','packages','coupons','userPackages','domainRequests','domainAssignments','emailAccounts','systemSettings','announcements'];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      if (data[t] !== undefined && !Array.isArray(data[t])) throw new Error(`Invalid backup: ${t} is not a list`);
      counts[t] = Array.isArray(data[t]) ? data[t].length : 0;
    }
    if (tables.every((t) => counts[t] === 0)) throw new Error('Invalid backup: file contains no data rows');
    return counts;
  }

  /** Upload a backup JSON (frontend reads file text; no multipart dep). */
  public static uploadBackup(filename: string, content: string): BackupInfo & { counts: Record<string, number> } {
    if (typeof content !== 'string' || !content.trim()) throw new Error('No backup content received');
    if (Buffer.byteLength(content, 'utf8') > 9 * 1024 * 1024) throw new Error('Backup file too large (max 9 MB upload)');
    let data: any;
    try { data = JSON.parse(content); } catch { throw new Error('Invalid backup: file is not valid JSON'); }
    const counts = this.validateBackup(data);
    ensureDir();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `backup-${stamp}.json`;
    fs.writeFileSync(path.join(BACKUP_DIR, name), JSON.stringify(data, null, 2), 'utf8');
    const stat = fs.statSync(path.join(BACKUP_DIR, name));
    console.log(`[Backup] Uploaded ${filename || 'backup'} saved as ${name} (${stat.size} bytes)`);
    return { name, sizeBytes: stat.size, createdAt: stat.mtime.toISOString(), counts };
  }

  /**
   * Restore = MERGE/UPSERT into current DB. Existing data is NOT wiped.
   * Password hashes/credentials/secrets are not in the backup: new users get
   * an unusable random password + forcePasswordReset; mailbox credentials
   * must be re-saved (webmail login / save-password); masked setting secrets
   * never overwrite existing values.
   */
  public static async restoreBackup(name: string, actorId: string): Promise<any> {
    const file = this.backupPath(name);
    let data: any;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('Backup file is not valid JSON'); }
    this.validateBackup(data);
    const safety = await this.createBackup('manual');
    const report: Record<string, { inserted: number; updated: number; skipped: number }> = {};
    const bump = (t: string, k: 'inserted' | 'updated' | 'skipped') => {
      report[t] = report[t] || { inserted: 0, updated: 0, skipped: 0 };
      report[t][k]++;
    };
    const pick = (row: any, fields: string[]) => {
      const out: any = {};
      for (const f of fields) if (row[f] !== undefined) out[f] = row[f];
      return out;
    };
    const big = (v: any) => { try { return v === undefined || v === null ? undefined : BigInt(v); } catch { return undefined; } };
    const date = (v: any) => { const d = v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d : undefined; };
    const userIdMap = new Map<string, string>();
    const packageIdMap = new Map<string, string>();

    await prisma.$transaction(async (tx: any) => {
      // Users first (parents in second pass)
      for (const u of data.users || []) {
        try {
          if (!u.email || !u.name) { bump('users', 'skipped'); continue; }
          const fields = pick(u, ['name','role','status','isBusiness','businessName','ownerPhone','businessPhone','businessAddress','businessCity','businessCountry','businessWebsite','maxAccounts','dailySendLimit','createdById','createdByLabel']);
          if (big(u.storageQuotaBytes) !== undefined) fields.storageQuotaBytes = big(u.storageQuotaBytes);
          const existing = await tx.user.findUnique({ where: { email: String(u.email).toLowerCase() } });
          if (existing) {
            await tx.user.update({ where: { id: existing.id }, data: fields });
            userIdMap.set(u.id, existing.id); bump('users', 'updated');
          } else {
            const idTaken = u.id ? await tx.user.findUnique({ where: { id: u.id } }) : null;
            const created = await tx.user.create({ data: {
              ...(u.id && !idTaken ? { id: u.id } : {}),
              email: String(u.email).toLowerCase(), ...fields,
              passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12),
              forcePasswordReset: true,
              ...(date(u.createdAt) ? { createdAt: date(u.createdAt) } : {})
            }});
            userIdMap.set(u.id, created.id); bump('users', 'inserted');
          }
        } catch (e: any) { console.warn('[Backup] restore user skipped:', u.email, e.message); bump('users', 'skipped'); }
      }
      for (const u of data.users || []) {
        if (u.parentId && userIdMap.has(u.id) && userIdMap.has(u.parentId)) {
          await tx.user.update({ where: { id: userIdMap.get(u.id) }, data: { parentId: userIdMap.get(u.parentId) } }).catch(() => {});
        }
      }
      // Packages / coupons
      for (const p of data.packages || []) {
        try {
          const fields = pick(p, ['name','description','storageGB','price','currency','durationDays','maxDomains','maxSubUsers','mailboxesPerDomain','priceInterval','intervalCount','trialDays','sortOrder','isPrivate','customSubscriptionLink','oneTimeOnly','isPopular','modules','onlyForUsers','isActive']);
          const existing = p.id ? await tx.package.findUnique({ where: { id: p.id } }) : null;
          if (existing) { await tx.package.update({ where: { id: p.id }, data: fields }); packageIdMap.set(p.id, p.id); bump('packages', 'updated'); }
          else { const c = await tx.package.create({ data: { ...(p.id ? { id: p.id } : {}), ...fields } }); packageIdMap.set(p.id, c.id); bump('packages', 'inserted'); }
        } catch (e: any) { console.warn('[Backup] restore package skipped:', p.name, e.message); bump('packages', 'skipped'); }
      }
      for (const c of data.coupons || []) {
        try {
          if (!c.code) { bump('coupons', 'skipped'); continue; }
          const fields = pick(c, ['discountPercent','maxUses','usedCount','isActive']);
          if (date(c.expiresAt)) fields.expiresAt = date(c.expiresAt);
          const existing = await tx.coupon.findUnique({ where: { code: c.code } });
          if (existing) { await tx.coupon.update({ where: { id: existing.id }, data: fields }); bump('coupons', 'updated'); }
          else { await tx.coupon.create({ data: { ...(c.id && !(await tx.coupon.findUnique({ where: { id: c.id } })) ? { id: c.id } : {}), code: c.code, ...fields } }); bump('coupons', 'inserted'); }
        } catch (e: any) { bump('coupons', 'skipped'); }
      }
      // Subscriptions
      for (const up of data.userPackages || []) {
        try {
          const userId = userIdMap.get(up.userId); const packageId = packageIdMap.get(up.packageId);
          if (!userId || !packageId) { bump('userPackages', 'skipped'); continue; }
          const fields: any = { userId, packageId, ...pick(up, ['couponCode','discountPercent','status']) };
          if (date(up.startedAt)) fields.startedAt = date(up.startedAt);
          if (date(up.expiresAt)) fields.expiresAt = date(up.expiresAt);
          const existing = up.id ? await tx.userPackage.findUnique({ where: { id: up.id } }) : null;
          if (existing) { await tx.userPackage.update({ where: { id: up.id }, data: fields }); bump('userPackages', 'updated'); }
          else { await tx.userPackage.create({ data: { ...(up.id ? { id: up.id } : {}), ...fields } }); bump('userPackages', 'inserted'); }
        } catch { bump('userPackages', 'skipped'); }
      }
      // Domain requests / assignments
      for (const d of data.domainRequests || []) {
        try {
          const userId = userIdMap.get(d.userId);
          if (!userId || !d.domain) { bump('domainRequests', 'skipped'); continue; }
          const fields: any = { ...pick(d, ['status','requestType','transferStatus','userNote','adminNote','resolvedById']) };
          if (date(d.resolvedAt)) fields.resolvedAt = date(d.resolvedAt);
          const existing = await tx.domainRequest.findUnique({ where: { userId_domain: { userId, domain: d.domain } } });
          if (existing) { await tx.domainRequest.update({ where: { id: existing.id }, data: fields }); bump('domainRequests', 'updated'); }
          else { await tx.domainRequest.create({ data: { ...(d.id && !(await tx.domainRequest.findUnique({ where: { id: d.id } })) ? { id: d.id } : {}), userId, domain: d.domain, ...fields } }); bump('domainRequests', 'inserted'); }
        } catch { bump('domainRequests', 'skipped'); }
      }
      for (const d of data.domainAssignments || []) {
        try {
          const userId = userIdMap.get(d.userId);
          if (!userId || !d.domain) { bump('domainAssignments', 'skipped'); continue; }
          const existing = await tx.domainAssignment.findUnique({ where: { userId_domain: { userId, domain: d.domain } } });
          if (existing) bump('domainAssignments', 'skipped');
          else { await tx.domainAssignment.create({ data: { ...(d.id && !(await tx.domainAssignment.findUnique({ where: { id: d.id } })) ? { id: d.id } : {}), userId, domain: d.domain, assignedById: d.assignedById || null } }); bump('domainAssignments', 'inserted'); }
        } catch { bump('domainAssignments', 'skipped'); }
      }
      // Email accounts metadata (no credentials in backup)
      for (const a of data.emailAccounts || []) {
        try {
          const userId = userIdMap.get(a.userId);
          if (!userId || !a.email) { bump('emailAccounts', 'skipped'); continue; }
          const fields: any = { ...pick(a, ['displayName','provider','status','adminNotes','serverConfig','receiveSuspended','sendRestriction','loginSuspended']) };
          if (big(a.storageQuotaBytes) !== undefined) fields.storageQuotaBytes = big(a.storageQuotaBytes);
          if (big(a.storageUsedBytes) !== undefined) fields.storageUsedBytes = big(a.storageUsedBytes);
          if (date(a.lastSyncAt)) fields.lastSyncAt = date(a.lastSyncAt);
          const existing = await tx.emailAccount.findUnique({ where: { userId_email: { userId, email: a.email } } });
          if (existing) { await tx.emailAccount.update({ where: { id: existing.id }, data: fields }); bump('emailAccounts', 'updated'); }
          else { await tx.emailAccount.create({ data: { ...(a.id && !(await tx.emailAccount.findUnique({ where: { id: a.id } })) ? { id: a.id } : {}), userId, email: a.email, ...fields } }); bump('emailAccounts', 'inserted'); }
        } catch (e: any) { console.warn('[Backup] restore mailbox skipped:', a.email, e.message); bump('emailAccounts', 'skipped'); }
      }
      // System settings: merge, never overwrite secrets with masked/absent values
      for (const s of data.systemSettings || []) {
        try {
          if (!s.key) { bump('systemSettings', 'skipped'); continue; }
          const existing = await tx.systemSetting.findUnique({ where: { key: s.key } });
          const incoming = maskSettings(s.value);
          const merged = existing && existing.value && typeof existing.value === 'object' && incoming && typeof incoming === 'object' && !Array.isArray(incoming)
            ? { ...(existing.value as any), ...incoming } : incoming;
          if (existing) { await tx.systemSetting.update({ where: { key: s.key }, data: { value: merged, updatedByUserId: actorId } }); bump('systemSettings', 'updated'); }
          else { await tx.systemSetting.create({ data: { key: s.key, value: merged, updatedByUserId: actorId } }); bump('systemSettings', 'inserted'); }
        } catch { bump('systemSettings', 'skipped'); }
      }
      // Announcements
      for (const a of data.announcements || []) {
        try {
          const createdByUserId = userIdMap.get(a.createdByUserId) || actorId;
          const fields: any = { ...pick(a, ['title','content','type','targetRole']), createdByUserId };
          if (date(a.publishedAt)) fields.publishedAt = date(a.publishedAt);
          if (date(a.expiresAt)) fields.expiresAt = date(a.expiresAt);
          const existing = a.id ? await tx.announcement.findUnique({ where: { id: a.id } }) : null;
          if (existing) { await tx.announcement.update({ where: { id: a.id }, data: fields }); bump('announcements', 'updated'); }
          else { await tx.announcement.create({ data: { ...(a.id ? { id: a.id } : {}), ...fields } }); bump('announcements', 'inserted'); }
        } catch { bump('announcements', 'skipped'); }
      }
    }, { timeout: 120000 });

    console.log(`[Backup] Restored ${name} (merge/upsert):`, JSON.stringify(report));
    return { restoredFrom: name, safetyBackup: safety.name, report,
      note: 'Existing data was NOT wiped (merge/upsert). New users have an unusable random password and must reset it. Mailbox credentials and secret keys were not in the backup and must be re-entered/re-saved.' };
  }
}
