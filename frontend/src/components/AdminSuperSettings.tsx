'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Settings,
  AppWindow,
  Mail,
  CreditCard,
  DatabaseBackup,
  Clock,
  Radio,
  Code2,
  RefreshCw,
  Save,
  Send,
  Download,
  Info
} from 'lucide-react';
import { api } from '@/lib/api';

type ToastFn = (type: 'success' | 'error', message: string) => void;
type Values = Record<string, any>;

const MENU = [
  { id: 'overview', label: 'Super Admin Settings', Icon: Settings },
  { id: 'application', label: 'Application Settings', Icon: AppWindow },
  { id: 'emailSmtp', label: 'Email/SMTP Settings', Icon: Mail },
  { id: 'paymentGateways', label: 'Payment Gateways', Icon: CreditCard },
  { id: 'backup', label: 'Backup', Icon: DatabaseBackup },
  { id: 'cronJobs', label: 'Cron Jobs', Icon: Clock },
  { id: 'pusher', label: 'Pusher Settings', Icon: Radio },
  { id: 'additionalCode', label: 'Additional Javascript and CSS', Icon: Code2 }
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
              {section === 'application' && (
                <div className="space-y-4">
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <Field label="Business Name:">
                      <input {...textProps('businessName', 'Business Name')} />
                    </Field>
                    <Field label="Email:">
                      <input {...textProps('email', 'superadmin@example.com')} />
                    </Field>
                    <Field label="Currency:">
                      <select
                        value={v.defaultCurrency || 'AED'}
                        onChange={(e) => set('defaultCurrency', e.target.value)}
                        className={inputCls}
                      >
                        {['AED', 'USD', 'PKR', 'GBP', 'EUR', 'SAR', 'INR', 'CAD', 'AUD', 'JPY'].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Landmark:">
                      <input {...textProps('landmark', 'Landmark')} />
                    </Field>
                    <Field label="Zip Code:">
                      <input {...textProps('zipCode', 'Zip')} />
                    </Field>
                    <Field label="State:">
                      <input {...textProps('state', 'State')} />
                    </Field>
                    <Field label="City:">
                      <input {...textProps('city', 'City')} />
                    </Field>
                    <Field label="Country:">
                      <input {...textProps('country', 'Country')} />
                    </Field>
                    <Field label="Min days for subscription expiry alert:">
                      <input
                        type="number"
                        min={0}
                        value={v.minSubscriptionExpiryAlertDays ?? 5}
                        onChange={(e) => set('minSubscriptionExpiryAlertDays', Number(e.target.value))}
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  <Toggle
                    label="Enable business based username"
                    hint="If enabled business ID will be suffixed to username. This will only be applied to newly created users & not existing users."
                    checked={Boolean(v.businessBasedUsername)}
                    onChange={(val) => set('businessBasedUsername', val)}
                  />
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Field label="App Name:">
                      <input {...textProps('appName', 'App Name')} />
                    </Field>
                    <Field label="App Title:">
                      <input {...textProps('appTitle', 'App Title')} />
                    </Field>
                    <Field label="App Default Language:">
                      <select
                        value={v.defaultLanguage || 'English'}
                        onChange={(e) => set('defaultLanguage', e.target.value)}
                        className={inputCls}
                      >
                        {['English', 'Urdu', 'Arabic', 'Hindi'].map((l) => (
                          <option key={l} value={l}>{l}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Toggle
                      label="Allow Registration"
                      hint="When off, new business registration is blocked immediately."
                      checked={v.registrationOpen !== false}
                      onChange={(val) => set('registrationOpen', val)}
                    />
                    <Toggle
                      label="Enable Terms & Conditions in Registration"
                      checked={Boolean(v.termsInRegistration)}
                      onChange={(val) => set('termsInRegistration', val)}
                    />
                  </div>
                  <Field label="Registration Terms & Conditions:">
                    <textarea
                      value={v.registrationTerms || ''}
                      onChange={(e) => set('registrationTerms', e.target.value)}
                      rows={5}
                      placeholder="Write registration terms & conditions?"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Google map api key:">
                    <input {...textProps('googleMapApiKey', 'Google map api key')} />
                  </Field>
                  <Toggle
                    label="Maintenance mode"
                    hint="Saved setting ? the maintenance page is not enforced yet."
                    checked={Boolean(v.maintenanceMode)}
                    onChange={(val) => set('maintenanceMode', val)}
                  />
                </div>
              )}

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
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <Toggle
                      label="Allow businesses to use Superadmin email configuration"
                      checked={Boolean(v.allowBusinessUseSuperadminSmtp)}
                      onChange={(val) => set('allowBusinessUseSuperadminSmtp', val)}
                    />
                    <Toggle
                      label="Enable new business registration email"
                      checked={Boolean(v.enableNewBusinessRegistrationEmail)}
                      onChange={(val) => set('enableNewBusinessRegistrationEmail', val)}
                    />
                    <Toggle
                      label="Enable new subscription email"
                      checked={Boolean(v.enableNewSubscriptionEmail)}
                      onChange={(val) => set('enableNewSubscriptionEmail', val)}
                    />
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
                        <input {...textProps('testRecipient', 'you@example.com')} />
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
                    Backup preferences are saved here. The automatic backup runner is not active yet — use
                    Export settings below for a real copy of these settings today.
                  </Note>
                  <Toggle
                    label="Enable auto-backup"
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
                  <button
                    type="button"
                    onClick={exportSettings}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 transition shadow-sm flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Export settings (JSON)
                  </button>
                </div>
              )}

              {section === 'cronJobs' && (
                <div className="space-y-4">
                  <Note>
                    To send subscription expiry alert &amp; automated application backup process you must set up
                    a cron job with this command:
                  </Note>
                  <div className="rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 p-4">
                    <code className="block text-[11px] font-mono text-slate-700 dark:text-slate-200 break-all">
                      * * * * * php /home/USERNAME/domains/DOMAIN/public_html/artisan schedule:run &gt;&gt; /dev/null 2&gt;&amp;1
                    </code>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Set it in cron jobs tab in cpanel or directadmin, or similar panel.
                    <br />
                    Or edit crontab if using cloud/dedicated hosting.
                    <br />
                    Or contact hosting for help with cron job settings.
                  </p>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <Toggle
                      label="Mail sync job"
                      hint="Periodically sync previous mails for mailboxes into the database."
                      checked={v.mailSyncEnabled !== false}
                      onChange={(val) => set('mailSyncEnabled', val)}
                    />
                    <Toggle
                      label="Package expiry check"
                      hint="Check subscriptions and expire packages past their end date."
                      checked={v.packageExpiryEnabled !== false}
                      onChange={(val) => set('packageExpiryEnabled', val)}
                    />
                  </div>
                </div>
              )}

              {section === 'pusher' && (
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
                    <input {...textProps('cluster', 'PUSHER APP CLUSTER')} />
                  </Field>
                </div>
              )}

              {section === 'additionalCode' && (
                <div className="space-y-4">
                  <Note>
                    Code is saved only — it is not injected into pages yet. Injection needs a security
                    review first, because custom Javascript runs in every visitor&apos;s browser.
                  </Note>
                  <Field label="Additional Javascript">
                    <textarea
                      value={v.customJs || ''}
                      onChange={(e) => set('customJs', e.target.value)}
                      rows={8}
                      spellCheck={false}
                      placeholder="// Custom Javascript"
                      className={`${inputCls} font-mono`}
                    />
                  </Field>
                  <Field label="Additional CSS">
                    <textarea
                      value={v.customCss || ''}
                      onChange={(e) => set('customCss', e.target.value)}
                      rows={8}
                      spellCheck={false}
                      placeholder="/* Custom CSS */"
                      className={`${inputCls} font-mono`}
                    />
                  </Field>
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
