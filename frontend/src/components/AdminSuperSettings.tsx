'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Settings,
  Mail,
  CreditCard,
  DatabaseBackup,
  Clock,
  Radio,
  Trash2,
  Play,
  RefreshCw,
  Save,
  Send,
  Download,
  Upload,
  History,
  Info
} from 'lucide-react';
import { api } from '@/lib/api';

type ToastFn = (type: 'success' | 'error', message: string) => void;
type Values = Record<string, any>;

const MENU = [
  { id: 'overview', label: 'Super Admin Settings', Icon: Settings },
  { id: 'emailSmtp', label: 'Email/SMTP Settings', Icon: Mail },
  { id: 'paymentGateways', label: 'Payment Gateways', Icon: CreditCard },
  { id: 'backup', label: 'Backup', Icon: DatabaseBackup },
  // CRON JOBS PAGE COMMENTED OUT for now (2026-12-23, Muhammad) - uncomment to restore
  // { id: 'cronJobs', label: 'Cron Jobs', Icon: Clock },
  { id: 'pusher', label: 'Pusher Settings', Icon: Radio }
] as const;

const inputCls =
  'w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-sm';
const labelCls = 'block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5';

function Field({
  label,
  children,
  hint
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-emerald-600"
      />
      <span>
        <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{label}</span>
        {hint && <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{hint}</span>}
      </span>
    </label>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 p-3.5 rounded-xl border border-sky-200 dark:border-sky-500/25 bg-sky-50 dark:bg-sky-500/10 text-xs text-sky-800 dark:text-sky-200">
      <Info className="w-4 h-4 shrink-0 mt-px" />
      <span>{children}</span>
    </div>
  );
}

export function AdminSuperSettings({
  showToast,
  children
}: {
  showToast: ToastFn;
  /** Existing Health & Access content, shown under the first menu item. */
  children?: React.ReactNode;
}) {
  const [section, setSection] = useState<string>('paymentGateways');
  const [values, setValues] = useState<Record<string, Values>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [backups, setBackups] = useState<any[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [cronStatus, setCronStatus] = useState<any>(null);
  const [cronBusy, setCronBusy] = useState<string | null>(null);
  const [pusherBusy, setPusherBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreResult, setRestoreResult] = useState<any>(null);
  const [uploadSummary, setUploadSummary] = useState<any>(null);

  const v: Values = values[section] || {};
  const set = (field: string, value: any) =>
    setValues((prev) => ({ ...prev, [section]: { ...(prev[section] || {}), [field]: value } }));

  const load = useCallback(
    async (id: string) => {
      if (id === 'overview') return;
      setLoading(true);
      try {
        const res = await api.get(`/admin/super-settings/${id}`);
        setValues((prev) => ({ ...prev, [id]: res.data?.data || {} }));
      } catch (err: any) {
        showToast('error', err.response?.data?.error || 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (section !== 'overview' && !values[section]) load(section);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put(`/admin/super-settings/${section}`, v);
      setValues((prev) => ({ ...prev, [section]: res.data?.data || v }));
      showToast('success', 'Settings saved');
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setSendingTest(true);
    try {
      const res = await api.post('/admin/notifications/test-email', {
        recipient: testRecipient.trim() || undefined
      });
      showToast('success', res.data?.message || 'Test email sent');
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Could not send test email');
    } finally {
      setSendingTest(false);
    }
  };

  const exportSettings = async () => {
    // Real export: current saved values of every section (secrets masked).
    try {
      const ids = MENU.map((m) => m.id).filter((id) => id !== 'overview');
      const entries = await Promise.all(
        ids.map(async (id) => [id, (await api.get(`/admin/super-settings/${id}`)).data?.data || {}])
      );
      const blob = new Blob([JSON.stringify(Object.fromEntries(entries), null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'super-admin-settings.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('success', 'Settings exported (secret keys are not included)');
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Export failed');
    }
  };


  const loadBackups = useCallback(async () => {
    try {
      const res = await api.get('/admin/backups');
      setBackups(res.data?.data || []);
    } catch { /* list stays empty, run button still works */ }
  }, []);

  const loadCronStatus = useCallback(async () => {
    try {
      const res = await api.get('/admin/cron/status');
      setCronStatus(res.data?.data || null);
    } catch { /* status optional */ }
  }, []);

  useEffect(() => {
    if (section === 'backup') loadBackups();
    if (section === 'cronJobs') loadCronStatus();
  }, [section, loadBackups, loadCronStatus]);

  const runBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await api.post('/admin/backups/run');
      showToast('success', res.data?.message || 'Backup created');
      await loadBackups();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Backup failed');
    } finally { setBackupBusy(false); }
  };

  const downloadBackup = async (name: string) => {
    try {
      const res = await api.get(`/admin/backups/${encodeURIComponent(name)}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast('error', 'Download failed');
    }
  };

  const deleteBackup = async (name: string) => {
    try {
      await api.delete(`/admin/backups/${encodeURIComponent(name)}`);
      showToast('success', 'Backup deleted');
      await loadBackups();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Delete failed');
    }
  };


  const uploadBackup = async (file: File | null) => {
    if (!file) return;
    if (file.size > 9 * 1024 * 1024) { showToast('error', 'Backup file too large (max 9 MB)'); return; }
    setBackupBusy(true);
    try {
      const content = await file.text();
      const res = await api.post('/admin/backups/upload', { filename: file.name, content });
      setUploadSummary(res.data?.data);
      showToast('success', res.data?.message || 'Backup uploaded');
      await loadBackups();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Backup upload failed — is this a backup file from this platform?');
    } finally { setBackupBusy(false); }
  };

  const restoreBackup = async () => {
    if (!restoreTarget || restoreConfirm !== 'RESTORE') return;
    setRestoreBusy(true);
    try {
      const res = await api.post(`/admin/backups/${encodeURIComponent(restoreTarget)}/restore`, { confirm: 'RESTORE' });
      setRestoreResult(res.data?.data);
      setRestoreTarget(null); setRestoreConfirm('');
      showToast('success', res.data?.message || 'Backup restored');
      await loadBackups();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Restore failed');
    } finally { setRestoreBusy(false); }
  };

  const runCronJob = async (job: string) => {
    setCronBusy(job);
    try {
      const res = await api.post(`/admin/cron/run/${job}`);
      showToast('success', res.data?.message || 'Job finished');
      setCronStatus(res.data?.data || cronStatus);
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Job failed');
      loadCronStatus();
    } finally { setCronBusy(null); }
  };

  const sendPusherTest = async () => {
    setPusherBusy(true);
    try {
      const res = await api.post('/admin/pusher/test');
      showToast('success', res.data?.message || 'Test event sent');
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Pusher test failed — save valid keys first');
    } finally { setPusherBusy(false); }
  };

  const fmtSize = (bytes: number) => bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const jobStatusLine = (job: string) => {
    const st = cronStatus?.[job];
    if (!st?.lastRunAt) return 'Not run yet';
    return `Last run: ${new Date(st.lastRunAt).toLocaleString()} — ${st.lastResult || ''}`;
  };

  const secretProps = (field: string, placeholder: string) => ({
    type: 'password' as const,
    autoComplete: 'new-password',
    value: v[field] || '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(field, e.target.value),
    placeholder: v[`has${field.charAt(0).toUpperCase() + field.slice(1)}`]
      ? `Saved ${v[`${field}Masked`] || '••••••••'} — leave blank to keep, type to replace`
      : placeholder,
    className: `${inputCls} font-mono`
  });

  const textProps = (field: string, placeholder = '') => ({
    type: 'text' as const,
    value: v[field] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(field, e.target.value),
    placeholder,
    className: inputCls
  });

  return (
    <div className="animate-rise rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] overflow-hidden">
      <div className="grid md:grid-cols-[240px_1fr]">
        {/* Left menu (reference layout, green active) */}
        <nav className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-3 space-y-1 bg-slate-50/60 dark:bg-[#070a13]">
          {MENU.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-bold text-left transition ${
                section === id
                  ? 'bg-gradient-to-r from-emerald-600 to-green-600 text-white shadow-md shadow-emerald-600/25'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="p-5 sm:p-6 space-y-5 min-w-0">
          {section === 'overview' ? (
            children
          ) : loading && !values[section] ? (
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
              <RefreshCw className="w-4 h-4 animate-spin" /> Loading settings…
            </div>
          ) : (
            <>
              {section === 'emailSmtp' && (
                <div className="space-y-4">
                  <Note>
                    This is the same SMTP config used for admin alerts and system emails (OTP, package
                    requests). Saving here updates that config ? there is only one.
                    {v.detectedFallbackEmail
                      ? ` Currently falling back to mailbox ${v.detectedFallbackEmail} if SMTP is empty.`
                      : ''}
                  </Note>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <Field label="Mail Driver:">
                      <select
                        value={v.mailDriver || 'smtp'}
                        onChange={(e) => set('mailDriver', e.target.value)}
                        className={inputCls}
                      >
                        {['smtp', 'sendmail', 'mailgun', 'mandrill', 'postmark', 'ses', 'smtp2go'].map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Host:">
                      <input {...textProps('smtpHost', 'smtp.mailtrap.io')} />
                    </Field>
                    <Field label="Port:">
                      <input
                        type="number"
                        value={v.smtpPort ?? 2525}
                        onChange={(e) => set('smtpPort', Number(e.target.value))}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Username:">
                      <input {...textProps('smtpUser', 'Username')} />
                    </Field>
                    <Field label="Password:">
                      <input {...secretProps('smtpPass', 'Password')} />
                    </Field>
                    <Field label="Encryption:">
                      <select
                        value={v.smtpSecure === false ? 'none' : 'tls'}
                        onChange={(e) => set('smtpSecure', e.target.value !== 'none')}
                        className={inputCls}
                      >
                        <option value="tls">tls / ssl</option>
                        <option value="none">none</option>
                      </select>
                    </Field>
                    <Field label="From Address:">
                      <input {...textProps('fromEmail', 'techsolutionor@gmail.com')} />
                    </Field>
                    <Field label="From Name:">
                      <input {...textProps('fromName', 'techsolutionor@gmail.com')} />
                    </Field>
                    <Field label="Admin notification email:">
                      <input {...textProps('adminNotificationEmail', 'admin@example.com')} />
                    </Field>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
                    <Toggle
                      label="Enable welcome email to new business"
                      checked={v.enableWelcomeEmail !== false}
                      onChange={(val) => set('enableWelcomeEmail', val)}
                    />
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-extrabold">Welcome email template:</span>
                      <span className="ml-2 text-slate-400">Available Tags: {'{business_name}'}, {'{owner_name}'}</span>
                    </p>
                    <Field label="Welcome email subject:">
                      <input {...textProps('welcomeEmailSubject', 'Welcome to Tech Solutionor')} />
                    </Field>
                    <Field label="Welcome email body:">
                      <textarea
                        value={v.welcomeEmailBody || ''}
                        onChange={(e) => set('welcomeEmailBody', e.target.value)}
                        rows={6}
                        placeholder="Welcome email body?"
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 max-w-sm">
                      <Field label="Test email recipient (optional)">
                        <input
                          value={testRecipient}
                          onChange={(e) => setTestRecipient(e.target.value)}
                          placeholder="you@example.com"
                          className={inputCls}
                        />
                      </Field>
                    </div>
                    <button
                      type="button"
                      onClick={sendTest}
                      disabled={sendingTest}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 transition shadow-sm flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                    >
                      {sendingTest ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      Send test email
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400">Save first, then send the test email.</p>
                </div>
              )}

              {section === 'paymentGateways' && (
                <div className="space-y-6">
                  <Note>
                    Gateway keys are saved encrypted and never shown again. Online package checkout
                    integration is the next step — for now, offline payment details below are shown to
                    businesses on their Packages page.
                  </Note>

                  <div className="grid lg:grid-cols-2 gap-4 items-start">
                    <Toggle
                      label="Enable Offline Payment"
                      checked={Boolean(v.offlineEnabled)}
                      onChange={(val) => set('offlineEnabled', val)}
                    />
                    <Field label="Offline payment details">
                      <textarea
                        value={v.offlineDetails || ''}
                        onChange={(e) => set('offlineDetails', e.target.value)}
                        placeholder="Bank name, account title, IBAN / account number…"
                        rows={3}
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">Stripe:</h4>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <Field label="Stripe Pub Key:">
                        <input {...textProps('stripePubKey', 'Stripe Pub Key')} />
                      </Field>
                      <Field label="Stripe Secret Key:">
                        <input {...secretProps('stripeSecretKey', 'Stripe Secret Key')} />
                      </Field>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">Paypal:</h4>
                    <Field label="Mode:">
                      <select
                        value={v.paypalMode || 'sandbox'}
                        onChange={(e) => set('paypalMode', e.target.value)}
                        className={`${inputCls} sm:max-w-md`}
                      >
                        <option value="sandbox">Sandbox</option>
                        <option value="live">Live</option>
                      </select>
                    </Field>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-extrabold text-red-600 dark:text-red-400">IMPORTANT</span> Set mode
                      to Live for actual payment, sandbox is only for testing. Also after changing to live you
                      should provide live client id &amp; app secret.
                    </p>
                    <div className="grid lg:grid-cols-[1fr_1fr_260px] gap-4 items-start">
                      <Field label="Paypal client id:">
                        <input {...textProps('paypalClientId', 'Paypal client id')} />
                      </Field>
                      <Field label="Paypal app secret:">
                        <input {...secretProps('paypalAppSecret', 'Paypal app secret')} />
                      </Field>
                      <div className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        <p className="font-extrabold text-slate-800 dark:text-slate-100">
                          Steps for paypal client id/secret :
                        </p>
                        <ol className="list-decimal ml-4 mt-1 space-y-0.5">
                          <li>Login to Developer account.</li>
                          <li>Click on &quot;Apps &amp; Credentials.&quot;</li>
                          <li>Click on the blue &quot;Create App&quot; button to proceed</li>
                          <li>Select App Type as Merchant.</li>
                          <li>Click on blue color &quot;Create App&quot; button to submit the form.</li>
                          <li>Copy the Client ID and Secret Key</li>
                        </ol>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Razorpay: <span className="text-xs font-bold text-slate-400">(For INR India)</span>
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <Field label="Key ID:">
                        <input {...textProps('razorpayKeyId')} />
                      </Field>
                      <Field label="Key Secret:">
                        <input {...secretProps('razorpayKeySecret', 'Key Secret')} />
                      </Field>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Pesapal: <span className="text-xs font-bold text-slate-400">(For KES currency)</span>
                    </h4>
                    <div className="grid sm:grid-cols-3 gap-4">
                      <Field label="Consumer Key:">
                        <input {...textProps('pesapalConsumerKey')} />
                      </Field>
                      <Field label="Consumer Secret:">
                        <input {...secretProps('pesapalConsumerSecret', 'Consumer Secret')} />
                      </Field>
                      <Field label="Is Live?">
                        <select
                          value={v.pesapalIsLive ? 'true' : 'false'}
                          onChange={(e) => set('pesapalIsLive', e.target.value === 'true')}
                          className={inputCls}
                        >
                          <option value="false">False</option>
                          <option value="true">True</option>
                        </select>
                      </Field>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Paystack: <span className="text-xs font-bold text-slate-400">(For NGN Nigeria, GHS Ghana)</span>
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <Field label="Public key:">
                        <input {...textProps('paystackPublicKey')} />
                      </Field>
                      <Field label="Secret key:">
                        <input {...secretProps('paystackSecretKey', 'Secret key')} />
                      </Field>
                    </div>
                  </div>
                </div>
              )}

              {section === 'backup' && (
                <div className="space-y-4">
                  <Note>
                    Backups are real data-export files (businesses, packages, coupons, subscriptions,
                    domain requests, mailbox list, settings) saved on the server in backend/backups.
                    Password hashes, mailbox passwords and secret keys are NOT included, and this is
                    not a full MySQL dump. Restore merges/upserts into the current database and does NOT wipe existing data; a safety backup is created automatically before restore. Auto-backup runs on the schedule below;
                    old backups past the retention days are deleted automatically.
                  </Note>
                  <Toggle
                    label="Enable auto-backup"
                    hint="The built-in scheduler creates backups automatically on the chosen frequency."
                    checked={Boolean(v.autoBackupEnabled)}
                    onChange={(val) => set('autoBackupEnabled', val)}
                  />
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Frequency">
                      <select
                        value={v.frequency || 'daily'}
                        onChange={(e) => set('frequency', e.target.value)}
                        className={inputCls}
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </Field>
                    <Field label="Retention (days)">
                      <input
                        type="number"
                        min={1}
                        value={v.retentionDays ?? 14}
                        onChange={(e) => set('retentionDays', Number(e.target.value))}
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={runBackup}
                      disabled={backupBusy}
                      className="press px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {backupBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      {backupBusy ? 'Creating backup…' : 'Run Backup Now'}
                    </button>
                    <label className="press px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> Upload Backup
                      <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => { uploadBackup(e.target.files?.[0] || null); e.target.value = ''; }} />
                    </label>
                    <button
                      type="button"
                      onClick={exportSettings}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 transition shadow-sm flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Export settings (JSON)
                    </button>
                  </div>
                  {uploadSummary && (
                    <Note>
                      Uploaded {uploadSummary.name}: {Object.entries(uploadSummary.counts || {}).map(([k, n]) => `${k} ${n}`).join(' · ')}.
                      Use Restore on it below to merge this data into the current database.
                    </Note>
                  )}
                  {restoreResult && (
                    <Note>
                      Restore complete from {restoreResult.restoredFrom} (safety backup: {restoreResult.safetyBackup}).{' '}
                      {Object.entries(restoreResult.report || {}).map(([k, r]: any) => `${k}: +${r.inserted} new, ${r.updated} updated, ${r.skipped} skipped`).join(' · ')}.{' '}
                      {restoreResult.note}
                    </Note>
                  )}
                  {restoreTarget && (
                    <div className="p-4 rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 space-y-3">
                      <p className="text-xs font-extrabold text-amber-800 dark:text-amber-200">Restore {restoreTarget}?</p>
                      <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                        This merges/upserts the backup into the current database — existing data is NOT wiped.
                        A safety backup of the current data is created first. Passwords, mailbox credentials and
                        secret keys are not in the backup: new users must reset their password and mailbox
                        passwords must be re-saved. Type RESTORE to confirm.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input value={restoreConfirm} onChange={(e) => setRestoreConfirm(e.target.value)} placeholder="Type RESTORE" className={`${inputCls} max-w-[180px]`} />
                        <button type="button" disabled={restoreBusy || restoreConfirm !== 'RESTORE'} onClick={restoreBackup} className="press px-4 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-extrabold disabled:opacity-50 flex items-center gap-1.5">
                          {restoreBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <History className="w-3.5 h-3.5" />}
                          {restoreBusy ? 'Restoring…' : 'Restore now'}
                        </button>
                        <button type="button" onClick={() => { setRestoreTarget(null); setRestoreConfirm(''); }} className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold">Cancel</button>
                      </div>
                    </div>
                  )}
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">Saved backups</h4>
                    {backups.length === 0 ? (
                      <p className="text-xs text-slate-400">No backups yet — click Run Backup Now to create the first one.</p>
                    ) : backups.map((b) => (
                      <div key={b.name} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{b.name}</p>
                          <p className="text-[11px] text-slate-400">{new Date(b.createdAt).toLocaleString()} · {fmtSize(b.sizeBytes)}</p>
                        </div>
                        <button type="button" onClick={() => downloadBackup(b.name)} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold flex items-center gap-1">
                          <Download className="w-3 h-3" /> Download
                        </button>
                        <button type="button" onClick={() => { setRestoreTarget(b.name); setRestoreConfirm(''); setRestoreResult(null); }} className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1">
                          <History className="w-3 h-3" /> Restore
                        </button>
                        <button type="button" onClick={() => deleteBackup(b.name)} className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 text-[11px] font-bold flex items-center gap-1">
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {section === 'cronJobs' && (
                <div className="space-y-4">
                  <Note>
                    These jobs run automatically inside the backend — no cPanel/crontab setup needed.
                    Changes apply within a minute of saving. Use Run now to test a job immediately.
                  </Note>
                  <div className="space-y-3">
                    <Toggle
                      label="Mail sync job"
                      hint="Periodically sync previous mails for mailboxes into the database."
                      checked={v.mailSyncEnabled !== false}
                      onChange={(val) => set('mailSyncEnabled', val)}
                    />
                    <div className="grid sm:grid-cols-2 gap-4">
                      <Field label="Sync every (minutes)">
                        <input
                          type="number"
                          min={1}
                          value={v.mailSyncIntervalMinutes ?? 15}
                          onChange={(e) => set('mailSyncIntervalMinutes', Number(e.target.value))}
                          className={inputCls}
                        />
                      </Field>
                      <Field label="Expiry alert before (days)">
                        <input
                          type="number"
                          min={0}
                          value={v.expiryAlertDays ?? 5}
                          onChange={(e) => set('expiryAlertDays', Number(e.target.value))}
                          className={inputCls}
                        />
                      </Field>
                    </div>
                    <Toggle
                      label="Package expiry check"
                      hint="Daily check: email the business and admin before a package expires (once per expiry)."
                      checked={v.packageExpiryEnabled !== false}
                      onChange={(val) => set('packageExpiryEnabled', val)}
                    />
                  </div>
                  <div className="space-y-2">
                    {[
                      { job: 'mailSync', label: 'Mail sync' },
                      { job: 'packageExpiry', label: 'Package expiry alerts' },
                      { job: 'autoBackup', label: 'Auto-backup' }
                    ].map(({ job, label }) => (
                      <div key={job} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{label}</p>
                          <p className="text-[11px] text-slate-400 break-words">{jobStatusLine(job)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => runCronJob(job)}
                          disabled={cronBusy === job}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                        >
                          {cronBusy === job ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                          Run now
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {section === 'pusher' && (
                <div className="space-y-4">
                  <Note>
                    Add your Pusher app keys (from pusher.com) and save — the admin panel will then
                    show live toast notifications for new package requests, new business registrations
                    and newly synced mail. Without keys, nothing loads and no notifications are sent.
                  </Note>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="PUSHER APP ID:">
                      <input {...textProps('appId', 'PUSHER APP ID')} />
                    </Field>
                    <Field label="PUSHER APP KEY:">
                      <input {...textProps('key', 'PUSHER APP KEY')} />
                    </Field>
                    <Field label="PUSHER APP SECRET:">
                      <input {...secretProps('secret', 'PUSHER APP SECRET')} />
                    </Field>
                    <Field label="PUSHER APP CLUSTER:">
                      <input {...textProps('cluster', 'e.g. ap2')} />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={sendPusherTest}
                    disabled={pusherBusy}
                    className="press px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {pusherBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {pusherBusy ? 'Sending…' : 'Send Test Event'}
                  </button>
                  <p className="text-[11px] text-slate-400">Save the keys first, then send the test — a toast should appear in this admin panel.</p>
                </div>
              )}


              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  className="press inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white text-xs font-extrabold shadow-md shadow-emerald-600/25 transition disabled:opacity-50"
                >
                  {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {saving ? 'Saving…' : 'Save settings'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
