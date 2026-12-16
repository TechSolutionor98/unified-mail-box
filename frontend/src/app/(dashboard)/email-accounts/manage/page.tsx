'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { MailboxSettingsModal } from '@/components/MailboxSettingsModal';
import { ConnectAppsModal } from '@/components/ConnectAppsModal';
import { api } from '@/lib/api';
import {
  ArrowLeft,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  Wrench,
  Smartphone,
  HardDrive,
  Reply,
  Info,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

interface AccountRow {
  id: string;
  email: string;
  status: string;
  storageUsedBytes?: string | number | null;
  storageQuotaBytes?: string | number | null;
  receiveSuspended?: boolean;
  sendRestriction?: string;
  loginSuspended?: boolean;
}

function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value || 0);
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
  return `${(mb / 1024).toFixed(mb / 1024 >= 10 ? 0 : 2)} GB`;
}

const sectionTitleClass =
  'text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500';
const sideLinkClass =
  'flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline text-left';

/**
 * cPanel-style "Manage an Email Account" page: security (new password),
 * storage (usage + allocated space), restrictions, update + delete,
 * with the "I want to / Configure / Need help" side column.
 */
export default function ManageEmailAccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [quotaMode, setQuotaMode] = useState<'custom' | 'unlimited'>('custom');
  const [quotaMb, setQuotaMb] = useState('2048');
  const [stayOnPage, setStayOnPage] = useState(false);
  const [receive, setReceive] = useState<'ALLOW' | 'SUSPEND'>('ALLOW');
  const [send, setSend] = useState<'ALLOW' | 'SUSPEND' | 'HOLD'>('ALLOW');
  const [login, setLogin] = useState<'ALLOW' | 'SUSPEND'>('ALLOW');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [showAutoreply, setShowAutoreply] = useState(false);
  const [showConnect, setShowConnect] = useState(false);

  const domain = account?.email.split('@')[1] || '';
  const backHref = domain ? `/email-accounts?domain=${encodeURIComponent(domain)}` : '/email-accounts';

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 8000);
  };

  useEffect(() => {
    const accountId = new URLSearchParams(window.location.search).get('accountId') || '';
    (async () => {
      try {
        const res = await api.get('/accounts/my-requests');
        const accounts: AccountRow[] = Array.isArray(res.data?.data?.accounts) ? res.data.data.accounts : [];
        const found = accounts.find((a) => a.id === accountId) || null;
        if (!found) {
          setNotFound(true);
        } else {
          setAccount(found);
          setReceive(found.receiveSuspended ? 'SUSPEND' : 'ALLOW');
          setSend(
            found.sendRestriction === 'SUSPEND' || found.sendRestriction === 'HOLD'
              ? found.sendRestriction
              : 'ALLOW'
          );
          setLogin(found.loginSuspended ? 'SUSPEND' : 'ALLOW');
          const quotaBytes = Number(found.storageQuotaBytes || 0);
          if (quotaBytes > 0) {
            setQuotaMode('custom');
            setQuotaMb(String(Math.round(quotaBytes / (1024 * 1024))));
          } else {
            setQuotaMode('unlimited');
          }
        }
      } catch (err: any) {
        showFeedback('error', err.response?.data?.error || err.message || 'Failed to load account');
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    const bytes = new Uint32Array(16);
    window.crypto.getRandomValues(bytes);
    setNewPassword(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
    setShowPassword(true);
  };

  const handleUpdate = async () => {
    if (!account) return;
    const changes: string[] = [];
    setSaving(true);
    try {
      if (newPassword.trim()) {
        if (newPassword.trim().length < 8) {
          showFeedback('error', 'Password must be at least 8 characters.');
          setSaving(false);
          return;
        }
        await api.patch(`/accounts/${account.id}/password`, { password: newPassword.trim() });
        changes.push('password updated');
        setNewPassword('');
      }
      const currentQuotaBytes = Number(account.storageQuotaBytes || 0);
      const nextQuotaBytes =
        quotaMode === 'unlimited' ? 0 : Math.max(1, parseInt(quotaMb, 10) || 0) * 1024 * 1024;
      if (nextQuotaBytes !== currentQuotaBytes) {
        await api.patch(`/accounts/${account.id}/quota`, { storageQuotaBytes: nextQuotaBytes });
        changes.push('storage updated');
        setAccount({ ...account, storageQuotaBytes: nextQuotaBytes });
      }
      const restrictionsChanged =
        (receive === 'SUSPEND') !== Boolean(account.receiveSuspended) ||
        send !== (account.sendRestriction || 'ALLOW') ||
        (login === 'SUSPEND') !== Boolean(account.loginSuspended);
      if (restrictionsChanged) {
        await api.patch(`/accounts/${account.id}/restrictions`, { receive, send, login });
        changes.push('restrictions updated');
        setAccount({
          ...account,
          receiveSuspended: receive === 'SUSPEND',
          sendRestriction: send,
          loginSuspended: login === 'SUSPEND'
        });
      }
      if (changes.length === 0) {
        showFeedback('success', 'No changes to save.');
        return;
      }
      showFeedback('success', `Email settings updated (${changes.join(', ')}).`);
      if (!stayOnPage) {
        setTimeout(() => router.push(backHref), 900);
      }
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to update email settings');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!account) return;
    if (
      !window.confirm(
        `Delete ${account.email} permanently? All of the account's data will be deleted. This cannot be undone.`
      )
    )
      return;
    setDeleting(true);
    try {
      await api.delete(`/accounts/${account.id}?removeFromHostinger=true`);
      router.push(backHref);
    } catch (err: any) {
      showFeedback('error', err.response?.data?.error || err.message || 'Failed to delete email account');
      setDeleting(false);
    }
  };

  const usedBytes = Number(account?.storageUsedBytes || 0);
  const quotaBytes = Number(account?.storageQuotaBytes || 0);
  const usedPercent = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;

  return (
    <DashboardShell>
      <div className="max-w-5xl mx-auto animate-fade-in">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Email Accounts
        </Link>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white uppercase">
          Manage an Email Account
        </h1>

        {feedback && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : notFound || !account ? (
          <div className="mt-6 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 p-8 text-center">
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              This email account was not found.
            </p>
            <Link href="/email-accounts" className="mt-3 inline-block text-xs font-extrabold text-indigo-600 hover:underline">
              Go to Email Accounts
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-6 items-start">
            {/* Main column */}
            <div className="min-w-0">
              <div className="rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-6 animate-rise">
                {/* Email account */}
                <div>
                  <p className={sectionTitleClass}>Email Account</p>
                  <p className="mt-2 text-sm font-extrabold text-slate-900 dark:text-white break-all">
                    {account.email}
                  </p>
                  <a
                    href={`/webmail/login?email=${encodeURIComponent(account.email)}&accountId=${account.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Check Email
                  </a>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Security */}
                <div>
                  <p className={sectionTitleClass}>Security</p>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mt-3 mb-1.5">
                    New Password
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter Password"
                        autoComplete="new-password"
                        className="w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:border-indigo-500 transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={generatePassword}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-300 transition"
                    >
                      Generate
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Leave blank to keep the current password.
                  </p>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Storage */}
                <div id="storage">
                  <p className={sectionTitleClass}>Storage</p>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-3">
                    Current Storage Usage
                  </p>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                    {formatBytes(usedBytes)}
                    {quotaBytes > 0 ? ` / ${formatBytes(quotaBytes)} ${usedPercent.toFixed(1)}%` : ' / Unlimited'}
                  </p>
                  <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedPercent >= 90 ? 'bg-rose-500' : usedPercent >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${quotaBytes > 0 ? Math.max(usedPercent, usedBytes > 0 ? 2 : 0) : 0}%` }}
                    />
                  </div>

                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-4 mb-2">
                    Allocated Storage Space
                  </p>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="quotaMode"
                      checked={quotaMode === 'custom'}
                      onChange={() => setQuotaMode('custom')}
                      className="accent-indigo-600 w-4 h-4"
                    />
                    <span className="flex items-center rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-900 focus-within:border-indigo-500 transition">
                      <input
                        type="number"
                        min={1}
                        value={quotaMb}
                        disabled={quotaMode !== 'custom'}
                        onChange={(e) => setQuotaMb(e.target.value)}
                        className="w-24 px-3 py-2 bg-transparent text-sm font-bold focus:outline-none disabled:opacity-50"
                      />
                      <span className="px-3 py-2 text-xs font-extrabold text-slate-500 bg-slate-100 dark:bg-slate-800 border-l border-slate-200 dark:border-slate-800">
                        MB
                      </span>
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer mt-2.5">
                    <input
                      type="radio"
                      name="quotaMode"
                      checked={quotaMode === 'unlimited'}
                      onChange={() => setQuotaMode('unlimited')}
                      className="accent-indigo-600 w-4 h-4"
                    />
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Unlimited</span>
                  </label>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                {/* Restrictions — enforced by this platform */}
                <div>
                  <p className={sectionTitleClass}>Restrictions</p>
                  {[
                    {
                      label: 'Receiving Incoming Mail',
                      value: receive,
                      set: (v: string) => setReceive(v as 'ALLOW' | 'SUSPEND'),
                      options: [
                        { value: 'ALLOW', label: 'Allow' },
                        { value: 'SUSPEND', label: 'Suspend' }
                      ]
                    },
                    {
                      label: 'Sending Outgoing Email',
                      value: send,
                      set: (v: string) => setSend(v as 'ALLOW' | 'SUSPEND' | 'HOLD'),
                      options: [
                        { value: 'ALLOW', label: 'Allow' },
                        { value: 'SUSPEND', label: 'Suspend' },
                        { value: 'HOLD', label: 'Hold' }
                      ]
                    },
                    {
                      label: 'Logging In',
                      value: login,
                      set: (v: string) => setLogin(v as 'ALLOW' | 'SUSPEND'),
                      options: [
                        { value: 'ALLOW', label: 'Allow' },
                        { value: 'SUSPEND', label: 'Suspend' }
                      ]
                    }
                  ].map((row) => (
                    <div key={row.label} className="mt-3">
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">{row.label}</p>
                      <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-1.5">
                        {row.options.map((opt) => (
                          <label key={opt.value} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="radio"
                              name={`restriction-${row.label}`}
                              checked={row.value === opt.value}
                              onChange={() => row.set(opt.value)}
                              className="accent-indigo-600 w-4 h-4"
                            />
                            <span
                              className={`text-sm font-semibold ${
                                row.value === opt.value && opt.value !== 'ALLOW'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  <p className="mt-3 text-[11px] text-slate-400 leading-relaxed">
                    Suspend receiving stops new mail appearing in this panel (mail still arrives at
                    Hostinger and shows when you Allow again). Suspend/Hold sending blocks outgoing
                    mail from webmail. Suspend login blocks webmail login for this mailbox.
                  </p>
                </div>

                <hr className="border-slate-100 dark:border-slate-800" />

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stayOnPage}
                    onChange={(e) => setStayOnPage(e.target.checked)}
                    className="accent-indigo-600 w-4 h-4 rounded"
                  />
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Stay on this page after I click Update Email Settings.
                  </span>
                </label>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleUpdate}
                    disabled={saving}
                    className="press inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-extrabold px-5 py-2.5 rounded-xl shadow-lg shadow-indigo-600/25 transition"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wrench className="w-4 h-4" />}
                    Update Email Settings
                  </button>
                  <Link href={backHref} className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline">
                    <ArrowLeft className="w-3.5 h-3.5" /> Go Back
                  </Link>
                </div>
              </div>

              {/* Delete */}
              <div className="mt-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-rose-300 dark:border-rose-500/40 shadow-sm p-5 sm:p-6 animate-rise">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-rose-600 dark:text-rose-400">
                  Delete Email Account
                </p>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300">
                  Are you sure? When you delete an email account, we permanently delete{' '}
                  <strong>all</strong> of the account&apos;s data.
                </p>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="press mt-4 inline-flex items-center gap-2 border border-rose-300 dark:border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-60 text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
                >
                  {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  Delete Email Account
                </button>
              </div>
            </div>

            {/* Side column */}
            <aside className="space-y-6 animate-rise">
              <div>
                <p className={sectionTitleClass}>I Want To …</p>
                <div className="mt-3 space-y-2.5">
                  <a href="#storage" className={sideLinkClass}>
                    <HardDrive className="w-3.5 h-3.5" /> Free up Email Storage
                  </a>
                  <button type="button" onClick={() => setShowAutoreply(true)} className={sideLinkClass}>
                    <Reply className="w-3.5 h-3.5" /> Send Automated Responses
                  </button>
                </div>
              </div>
              <hr className="border-slate-200 dark:border-slate-800" />
              <div>
                <p className={sectionTitleClass}>Configure</p>
                <div className="mt-3 space-y-2.5">
                  <button type="button" onClick={() => setShowConnect(true)} className={sideLinkClass}>
                    <Smartphone className="w-3.5 h-3.5" /> Connect Devices
                  </button>
                </div>
              </div>
              <hr className="border-slate-200 dark:border-slate-800" />
              <div>
                <p className={sectionTitleClass}>Need Help?</p>
                <p className="mt-3 flex items-start gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed">
                  <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-indigo-500" />
                  Change the password or storage here, then click Update Email Settings. Forwarders,
                  aliases and auto-replies are under Send Automated Responses and the mailbox settings.
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {account && showAutoreply && (
        <MailboxSettingsModal
          isOpen={showAutoreply}
          onClose={() => setShowAutoreply(false)}
          accountId={account.id}
          email={account.email}
          initialTab="autoreply"
        />
      )}
      {account && showConnect && (
        <ConnectAppsModal
          isOpen={showConnect}
          onClose={() => setShowConnect(false)}
          accountId={account.id}
          email={account.email}
        />
      )}
    </DashboardShell>
  );
}
