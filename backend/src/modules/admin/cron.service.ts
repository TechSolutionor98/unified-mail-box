import { prisma } from '../../db';
import { SuperSettingsService } from './super-settings.service';
import { BackupService } from './backup.service';
import { AdminNotificationService } from './admin-notification.service';
import { SyncService } from '../emails/sync.service';

/**
 * Built-in cron scheduler (no external crontab needed). Ticks every 60s,
 * reads Super Admin Settings each tick so toggles/intervals apply without
 * a restart:
 *  - mail auto-sync (cronJobs.mailSyncEnabled, every mailSyncIntervalMinutes)
 *  - package expiry alerts (cronJobs.packageExpiryEnabled, daily, deduped)
 *  - auto-backup (backup.autoBackupEnabled, daily/weekly/monthly)
 * Last run + result per job is stored in SystemSetting `cron_status` and
 * shown in the Cron Jobs settings UI. Overlapping runs are guarded.
 */

const STATUS_KEY = 'cron_status';
const EXPIRY_SENT_KEY = 'cron_expiry_alerts_sent';

type JobName = 'mailSync' | 'packageExpiry' | 'autoBackup';
interface JobStatus {
  lastRunAt: string | null;
  lastResult: string | null;
  running: boolean;
}
type CronStatus = Record<JobName, JobStatus>;

const emptyStatus = (): CronStatus => ({
  mailSync: { lastRunAt: null, lastResult: null, running: false },
  packageExpiry: { lastRunAt: null, lastResult: null, running: false },
  autoBackup: { lastRunAt: null, lastResult: null, running: false }
});

export class CronService {
  private static timer: NodeJS.Timeout | null = null;
  private static running = new Set<JobName>();

  public static start() {
    if (this.timer || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.tick().catch((err) => console.warn('[Cron] Tick notice:', err.message));
    }, 60 * 1000);
    console.log('[Cron] Scheduler started (60s tick, settings-driven)');
  }

  public static async getStatus(): Promise<CronStatus> {
    const row = await prisma.systemSetting.findUnique({ where: { key: STATUS_KEY } });
    const val = (row?.value || {}) as Partial<CronStatus>;
    const base = emptyStatus();
    (Object.keys(base) as JobName[]).forEach((k) => {
      if (val[k]) base[k] = { ...base[k], ...val[k], running: this.running.has(k) };
    });
    return base;
  }

  private static async record(job: JobName, result: string) {
    const status = await this.getStatus();
    status[job] = { lastRunAt: new Date().toISOString(), lastResult: result, running: false };
    await prisma.systemSetting.upsert({
      where: { key: STATUS_KEY },
      create: { key: STATUS_KEY, value: status as any },
      update: { value: status as any }
    }).catch(() => {});
    console.log(`[Cron] ${job}: ${result}`);
  }

  private static async tick() {
    const [cron, backup] = await Promise.all([
      SuperSettingsService.getInternalValues('cronJobs'),
      SuperSettingsService.getInternalValues('backup')
    ]);
    const status = await this.getStatus();
    const now = Date.now();
    const due = (job: JobName, intervalMs: number) => {
      const last = status[job].lastRunAt ? new Date(status[job].lastRunAt as string).getTime() : 0;
      return now - last >= intervalMs;
    };

    if (cron.mailSyncEnabled !== false) {
      const mins = Math.max(1, Number(cron.mailSyncIntervalMinutes || 15));
      if (due('mailSync', mins * 60 * 1000)) await this.runJob('mailSync', () => this.mailSyncJob());
    }
    if (cron.packageExpiryEnabled !== false && due('packageExpiry', 24 * 60 * 60 * 1000)) {
      await this.runJob('packageExpiry', () => this.packageExpiryJob(Number(cron.expiryAlertDays ?? 5)));
    }
    if (backup.autoBackupEnabled) {
      const intervalMs = backup.frequency === 'weekly' ? 7 * 864e5 : backup.frequency === 'monthly' ? 30 * 864e5 : 864e5;
      if (due('autoBackup', intervalMs)) {
        await this.runJob('autoBackup', async () => {
          const b = await BackupService.createBackup('auto');
          return `Backup created: ${b.name} (${b.sizeBytes} bytes)`;
        });
      }
    }
  }

  /** Manual run from the Cron Jobs UI. */
  public static async runNow(job: JobName): Promise<string> {
    const cron = await SuperSettingsService.getInternalValues('cronJobs');
    if (job === 'mailSync') return this.runJob(job, () => this.mailSyncJob(), true);
    if (job === 'packageExpiry') return this.runJob(job, () => this.packageExpiryJob(Number(cron.expiryAlertDays ?? 5)), true);
    return this.runJob(job, async () => {
      const b = await BackupService.createBackup('manual');
      return `Backup created: ${b.name} (${b.sizeBytes} bytes)`;
    }, true);
  }

  private static async runJob(job: JobName, fn: () => Promise<string>, force = false): Promise<string> {
    if (this.running.has(job)) return `${job} is already running`;
    this.running.add(job);
    try {
      const result = await fn();
      await this.record(job, result);
      return result;
    } catch (err: any) {
      const result = `Failed: ${err.message || 'unknown error'}`;
      await this.record(job, result);
      if (force) throw err;
      return result;
    } finally {
      this.running.delete(job);
    }
  }

  private static async mailSyncJob(): Promise<string> {
    const accounts = await prisma.emailAccount.findMany({
      where: {
        status: 'ACTIVE',
        encryptedCredentials: { not: null },
        receiveSuspended: false,
        user: { status: 'ACTIVE' }
      },
      select: { id: true, userId: true, email: true },
      orderBy: { lastSyncAt: 'asc' },
      take: 50
    });
    let synced = 0;
    let failed = 0;
    for (const account of accounts) {
      try {
        const r = await SyncService.syncAccount(account.userId, account.id, 250, false);
        synced += r.synced;
      } catch (err: any) {
        failed++;
        console.warn(`[Cron] Mail sync failed for ${account.email}:`, err.message);
      }
    }
    return `Synced ${accounts.length} mailbox(es), ${synced} new mail(s) saved${failed ? `, ${failed} failed` : ''}`;
  }

  private static async packageExpiryJob(alertDays: number): Promise<string> {
    const days = Math.max(0, alertDays);
    const until = new Date(Date.now() + days * 864e5);
    const subs = await prisma.userPackage.findMany({
      where: { status: 'ACTIVE', expiresAt: { gt: new Date(), lte: until } },
      include: { user: { select: { email: true, businessName: true, name: true } }, package: { select: { name: true } } }
    });
    if (!subs.length) return `No packages expiring within ${days} day(s)`;

    const sentRow = await prisma.systemSetting.findUnique({ where: { key: EXPIRY_SENT_KEY } });
    const sent: Record<string, string> = (sentRow?.value as any) || {};
    const cfg = await AdminNotificationService.getPublicConfig();
    let emailed = 0;
    let skipped = 0;
    for (const sub of subs) {
      const key = `${sub.id}:${sub.expiresAt?.toISOString()}`;
      if (sent[key]) { skipped++; continue; }
      const expiry = sub.expiresAt?.toLocaleDateString('en-GB');
      const text = `Package "${sub.package.name}" for ${sub.user.businessName || sub.user.name} (${sub.user.email}) expires on ${expiry}. Please renew to avoid interruption.`;
      const recipients = [sub.user.email, cfg.adminNotificationEmail].filter(Boolean);
      let ok = false;
      for (const to of recipients) {
        const r = await AdminNotificationService.sendSystemEmail({
          to, subject: `Package expiring soon: ${sub.package.name}`, text, html: `<p>${text}</p>`
        });
        if (r.sent) ok = true;
      }
      if (ok) { sent[key] = new Date().toISOString(); emailed++; }
    }
    await prisma.systemSetting.upsert({
      where: { key: EXPIRY_SENT_KEY },
      create: { key: EXPIRY_SENT_KEY, value: sent as any },
      update: { value: sent as any }
    }).catch(() => {});
    return `${subs.length} package(s) expiring within ${days} day(s), ${emailed} alert(s) emailed, ${skipped} already alerted`;
  }
}
