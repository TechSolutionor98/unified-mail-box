'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { StorageInput } from '@/components/StorageInput';
import { api } from '@/lib/api';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Infinity as InfinityIcon,
  Loader2,
  Pencil,
  Plus,
  Wrench
} from 'lucide-react';

const inputClass =
  'w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 transition';
const labelClass = 'block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5';

function passwordStrength(pw: string): number {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  return Math.min(5, score);
}

function generatePassword(): string {
  const sets = ['abcdefghjkmnpqrstuvwxyz', 'ABCDEFGHJKMNPQRSTUVWXYZ', '23456789', '!@#$%^&*'];
  const all = sets.join('');
  const pick = (chars: string) => chars[Math.floor(Math.random() * chars.length)];
  const chars = sets.map(pick);
  while (chars.length < 16) chars.push(pick(all));
  return chars.sort(() => Math.random() - 0.5).join('');
}

/**
 * cPanel-style "Create an Email Account" PAGE (not a popup):
 * domain dropdown, username @domain, password + generate + strength,
 * optional settings, stay-on-page, right sidebar with real
 * Used / Available counts for the selected domain.
 */
export default function CreateEmailAccountPage() {
  const router = useRouter();
  const [domains, setDomains] = useState<string[]>([]);
  const [domain, setDomain] = useState('');
  const [domainMenuOpen, setDomainMenuOpen] = useState(false);
  const domainMenuRef = useRef<HTMLDivElement>(null);
  const [accounts, setAccounts] = useState<{ email: string }[]>([]);
  const [mailboxLimit, setMailboxLimit] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [showHelp, setShowHelp] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [quotaBytes, setQuotaBytes] = useState(1024 * 1024 * 1024);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [stayOnPage, setStayOnPage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    const param = (new URLSearchParams(window.location.search).get('domain') || '').toLowerCase();
    (async () => {
      try {
        const [accRes, domRes, pkgRes] = await Promise.all([
          api.get('/accounts/my-requests'),
          api.get('/accounts/my-domains').catch(() => ({ data: { data: [] } })),
          api.get('/packages').catch(() => ({ data: { data: null } }))
        ]);
        const loaded: { email: string }[] = Array.isArray(accRes.data?.data?.accounts)
          ? accRes.data.data.accounts
          : [];
        setAccounts(loaded);
        const assigned: string[] = Array.isArray(domRes.data?.data)
          ? domRes.data.data.map((d: { domain: string }) => d.domain.toLowerCase())
          : [];
        const fromAccounts = loaded
          .map((a) => a.email.split('@')[1]?.toLowerCase())
          .filter(Boolean) as string[];
        const all = Array.from(new Set([...assigned, ...fromAccounts])).sort();
        setDomains(all);
        setDomain(param && all.includes(param) ? param : param || all[0] || '');
        const current = pkgRes.data?.data?.currentPackage;
        if (current?.status === 'ACTIVE' && typeof current.package?.mailboxesPerDomain === 'number') {
          setMailboxLimit(current.package.mailboxesPerDomain);
        }
      } catch (err: any) {
        setFeedback({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to load domains' });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (domainMenuRef.current && !domainMenuRef.current.contains(e.target as Node)) setDomainMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const usedCount = useMemo(
    () => accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === domain).length,
    [accounts, domain]
  );
  const availableLabel =
    mailboxLimit === null ? null : mailboxLimit === 0 ? '∞' : String(Math.max(0, mailboxLimit - usedCount));
  const strength = passwordStrength(password);
  const backHref = domain ? `/email-accounts?domain=${encodeURIComponent(domain)}` : '/email-accounts';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanUsername = username.trim().toLowerCase();
    if (!domain) return setFeedback({ type: 'error', message: 'Select a domain first. If your domain is missing, add it from the Domains page.' });
    if (!cleanUsername) return setFeedback({ type: 'error', message: 'Username is required.' });
    if (password.length < 8) return setFeedback({ type: 'error', message: 'Password must be at least 8 characters.' });
    setBusy(true);
    try {
      const res = await api.post('/accounts/request', {
        email: `${cleanUsername}@${domain}`,
        password,
        displayName: displayName.trim() || cleanUsername,
        storageQuotaBytes: Math.max(1024, quotaBytes || 0)
      });
      const message = res.data?.message || `Email account ${cleanUsername}@${domain} created.`;
      if (stayOnPage) {
        setAccounts((prev) => [...prev, { email: `${cleanUsername}@${domain}` }]);
        setUsername('');
        setPassword('');
        setDisplayName('');
        setFeedback({ type: 'success', message });
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        router.push(backHref);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to create email account' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardShell mailboxCount={accounts.length}>
      <div className="space-y-4 animate-rise">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Email Accounts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            <Link href={backHref} className="text-indigo-600 dark:text-indigo-300 hover:underline font-bold">List Email Accounts</Link>
            {' / '}Create an Email Account
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Use this page to create new email addresses for any of the domains on your account.
          </p>
        </div>

        {feedback && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] max-w-[92vw] px-4 py-3 rounded-2xl shadow-2xl text-xs font-bold ${
              feedback.type === 'success'
                ? 'bg-emerald-600 text-white'
                : 'bg-red-600 text-white'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          <form onSubmit={submit} className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                Create an Email Account
              </h2>
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
              >
                {showHelp ? 'Hide Help' : 'Show Help'} <HelpCircle className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {showHelp && (
                <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-3">
                  Pick the domain, choose a username and a strong password. The new mailbox can sign in to webmail
                  with the full email address and this password.
                </p>
              )}

              <div>
                <label className={labelClass}>Domain</label>
                <div className="relative" ref={domainMenuRef}>
                  <button
                    type="button"
                    onClick={() => setDomainMenuOpen((v) => !v)}
                    aria-expanded={domainMenuOpen}
                    className={`${inputClass} flex items-center justify-between gap-2 text-left font-mono font-bold`}
                  >
                    <span className="truncate">{loading ? 'Loading domains…' : domain || 'No domain assigned'}</span>
                    <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition ${domainMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {domainMenuOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 max-h-64 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1 animate-pop">
                      {domains.length === 0 ? (
                        <p className="px-3.5 py-2.5 text-xs text-slate-400">No domains on your account yet.</p>
                      ) : (
                        domains.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => { setDomain(d); setDomainMenuOpen(false); }}
                            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-mono font-bold transition hover:bg-indigo-50 dark:hover:bg-indigo-500/10 ${
                              d === domain ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{d}</span>
                            {d === domain && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Missing a domain? Check the <span className="italic">Missing a domain?</span> section to find out how you can create one.
                </p>
              </div>

              <div>
                <label className={labelClass}>Username</label>
                <div className="flex items-stretch">
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, ''))}
                    placeholder="Enter your email address's username here."
                    autoComplete="off"
                    className={`${inputClass} rounded-r-none`}
                  />
                  <span className="inline-flex items-center px-3.5 rounded-r-xl bg-slate-100 dark:bg-slate-800 border border-l-0 border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-500 dark:text-slate-300 whitespace-nowrap">
                    @{domain || 'domain'}
                  </span>
                </div>
                <Link href="/domains" className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 hover:underline mt-1.5 inline-block">
                  Missing a domain?
                </Link>
              </div>

              <div>
                <label className={labelClass}>Password</label>
                <div className="flex items-stretch gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Password"
                      autoComplete="new-password"
                      className={`${inputClass} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => { setPassword(generatePassword()); setShowPassword(true); }}
                    className="px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap"
                  >
                    Generate
                  </button>
                </div>
                <div className="flex gap-1.5 mt-2.5" aria-label={`Password strength ${strength} of 5`}>
                  {[1, 2, 3, 4, 5].map((bar) => (
                    <span
                      key={bar}
                      className={`h-1 flex-1 rounded-full transition ${
                        bar <= strength
                          ? strength <= 2
                            ? 'bg-red-500'
                            : strength <= 3
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">At least 8 characters. Use Generate for a strong password.</p>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">Optional Settings</h3>
                  <button
                    type="button"
                    onClick={() => setOptionalOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    <Pencil className="w-3 h-3" /> {optionalOpen ? 'Hide Settings' : 'Edit Settings'}
                  </button>
                </div>
                {optionalOpen && (
                  <div className="grid gap-4 sm:grid-cols-2 mt-4 animate-pop">
                    <div>
                      <label className={labelClass}>Display name</label>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={username || 'e.g. Sales Team'}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Storage quota</label>
                      <StorageInput valueBytes={quotaBytes} onChangeBytes={setQuotaBytes} inputClassName={inputClass} />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stayOnPage}
                  onChange={(e) => setStayOnPage(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600"
                />
                Stay on this page after I click Create.
              </label>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={busy || loading}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-sm font-extrabold shadow-sm transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Create
                </button>
                <Link href={backHref} className="inline-flex items-center gap-1 text-xs font-extrabold text-indigo-600 dark:text-indigo-300 hover:underline">
                  <ArrowLeft className="w-3.5 h-3.5" /> Go Back
                </Link>
              </div>
            </div>
          </form>

          <aside className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm px-5 py-4 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400">
                <InfinityIcon className="w-4 h-4" /> Available
                <span className="text-base font-extrabold text-slate-900 dark:text-white ml-1">
                  {availableLabel === null ? '—' : availableLabel}
                </span>
              </span>
              <span className="text-xs font-bold text-slate-400">
                <span className="text-base font-extrabold text-slate-900 dark:text-white mr-1">{usedCount}</span> Used
              </span>
            </div>
            {mailboxLimit === null && (
              <p className="text-[11px] text-slate-400 px-1">
                Used is the mailbox count on {domain || 'the selected domain'}. Available shows once a package with a mailbox limit is active.
              </p>
            )}

            <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm px-5 py-4 space-y-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">Missing a domain?</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Navigate to a full list of the account&apos;s domains.</p>
              <Link href="/domains" className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-300 hover:underline">
                <Wrench className="w-3.5 h-3.5" /> Manage Domains
              </Link>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm px-5 py-4 space-y-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">Need help?</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-start gap-1.5">
                <Globe className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                After creating the mailbox, use Connect Devices on the Email Accounts list for Outlook / phone setup settings.
              </p>
              <Link href={backHref} className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-300 hover:underline">
                <HelpCircle className="w-3.5 h-3.5" /> About This Interface
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </DashboardShell>
  );
}
