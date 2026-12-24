'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronDown, Menu, RefreshCw, UsersRound, Users, ReceiptText, Package as PackageIcon, TicketPercent, Shield, Megaphone, Check } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StorageInput } from '@/components/StorageInput';
import { AdminSidebar } from '@/components/AdminSidebar';

const inputClass =
  'w-full bg-slate-50/60 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white placeholder:font-normal placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 focus:bg-white dark:focus:bg-[#070b14] transition';
const labelClass = 'block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5';
const hintClass = 'text-[11px] font-medium text-slate-400 mt-1.5';
const sectionHeadingClass =
  'flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-indigo-600 dark:text-indigo-400';
const sectionCardClass =
  'rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/20 p-5 space-y-5';

const INTERVALS = [
  { value: 'days', label: 'Days' },
  { value: 'months', label: 'Months' },
  { value: 'years', label: 'Years' }
];
const CURRENCIES = ['AED', 'USD', 'PKR', 'GBP'];

interface FormState {
  name: string;
  description: string;
  maxDomains: string;
  maxSubUsers: string;
  storageGB: string;
  mailboxesPerDomain: string;
  priceInterval: string;
  intervalCount: string;
  trialDays: string;
  price: string;
  currency: string;
  sortOrder: string;
  isPrivate: boolean;
  customSubscriptionLink: boolean;
  oneTimeOnly: boolean;
  isPopular: boolean;
  isActive: boolean;
  onlyForUsers: string;
  modules: { dnsManager: boolean; subUsers: boolean; forwarders: boolean; communicator: boolean };
}

const emptyForm: FormState = {
  name: '',
  description: '',
  maxDomains: '0',
  maxSubUsers: '0',
  storageGB: '50',
  mailboxesPerDomain: '100',
  priceInterval: 'months',
  intervalCount: '1',
  trialDays: '0',
  price: '0',
  currency: 'AED',
  sortOrder: '1',
  isPrivate: false,
  customSubscriptionLink: false,
  oneTimeOnly: false,
  isPopular: false,
  isActive: true,
  onlyForUsers: '',
  modules: { dnsManager: true, subUsers: true, forwarders: true, communicator: true }
};

function DownwardSelect({
  value,
  options,
  onChange,
  placeholder
}: {
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`${inputClass} flex items-center justify-between text-left ${selected ? '' : 'text-slate-400'}`}
      >
        <span>{selected ? selected.label : placeholder || 'Please Select'}</span>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-pop absolute left-0 right-0 top-full mt-1.5 z-50 max-h-56 overflow-y-auto rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl shadow-slate-900/10 p-1.5 space-y-0.5">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-sm transition ${
                  o.value === value
                    ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-extrabold'
                    : 'font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function CheckboxField({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label
      className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer select-none transition ${
        checked
          ? 'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40 text-indigo-800 dark:text-indigo-200'
          : 'bg-white dark:bg-[#0c121e] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded border-slate-300 accent-indigo-600 shrink-0"
      />
      {label}
    </label>
  );
}

function PackageFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('id');
  const { user, loading: authLoading } = useAuth();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [loading, setLoading] = useState(Boolean(editId));
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN'))) {
      router.push('/admin/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!editId) return;
    api
      .get('/admin/packages')
      .then((res) => {
        const pkg = (Array.isArray(res.data?.data) ? res.data.data : []).find((p: any) => p.id === editId);
        if (!pkg) {
          setToast({ ok: false, text: 'Package not found' });
          return;
        }
        setForm({
          name: pkg.name || '',
          description: pkg.description || '',
          maxDomains: String(pkg.maxDomains ?? 0),
          maxSubUsers: String(pkg.maxSubUsers ?? 0),
          storageGB: String(pkg.storageGB ?? 50),
          mailboxesPerDomain: String(pkg.mailboxesPerDomain ?? 100),
          priceInterval: pkg.priceInterval || 'months',
          intervalCount: String(pkg.intervalCount ?? 1),
          trialDays: String(pkg.trialDays ?? 0),
          price: String(pkg.price ?? 0),
          currency: pkg.currency || 'AED',
          sortOrder: String(pkg.sortOrder ?? 1),
          isPrivate: Boolean(pkg.isPrivate),
          customSubscriptionLink: Boolean(pkg.customSubscriptionLink),
          oneTimeOnly: Boolean(pkg.oneTimeOnly),
          isPopular: Boolean(pkg.isPopular),
          isActive: pkg.isActive !== false,
          onlyForUsers: pkg.onlyForUsers || '',
          modules: {
            dnsManager: pkg.modules?.dnsManager !== false,
            subUsers: pkg.modules?.subUsers !== false,
            forwarders: pkg.modules?.forwarders !== false,
            communicator: pkg.modules?.communicator !== false
          }
        });
      })
      .catch((err: any) => setToast({ ok: false, text: err.response?.data?.error || 'Failed to load package' }))
      .finally(() => setLoading(false));
  }, [editId]);

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const setModule = (key: keyof FormState['modules'], v: boolean) =>
    setForm((f) => ({ ...f, modules: { ...f.modules, [key]: v } }));

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setToast(null);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      maxDomains: Number(form.maxDomains),
      maxSubUsers: Number(form.maxSubUsers),
      storageGB: Number(form.storageGB),
      mailboxesPerDomain: Number(form.mailboxesPerDomain),
      priceInterval: form.priceInterval,
      intervalCount: Number(form.intervalCount),
      trialDays: Number(form.trialDays),
      price: Number(form.price),
      currency: form.currency,
      sortOrder: Number(form.sortOrder),
      isPrivate: form.isPrivate,
      customSubscriptionLink: form.customSubscriptionLink,
      oneTimeOnly: form.oneTimeOnly,
      isPopular: form.isPopular,
      isActive: form.isActive,
      onlyForUsers: form.onlyForUsers.trim() || null,
      modules: form.modules
    };
    try {
      const res = editId
        ? await api.patch(`/admin/packages/${editId}`, payload)
        : await api.post('/admin/packages', payload);
      setToast({ ok: true, text: res.data?.message || 'Package saved' });
      setTimeout(() => router.push('/admin?tab=packages'), 900);
    } catch (err: any) {
      setToast({ ok: false, text: err.response?.data?.error || 'Failed to save package' });
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-[#070a13]">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="ambient-mesh h-screen h-[100dvh] bg-slate-100 dark:bg-[#070a13] text-slate-800 dark:text-slate-100 flex relative overflow-hidden">
      <AdminSidebar activeTab="packages" open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 min-w-0 overflow-y-auto">
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop max-w-[92vw] px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl border ${
            toast.ok ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* SUPERADMIN TOP BAR COMMENTED OUT (2026-12-21, Muhammad) — uncomment to restore
      <header className="sticky top-0 z-30 bg-white/85 dark:bg-[#0b1120]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max rounded-2xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 p-1.5">
            <span className="flex items-center gap-2 pl-3 pr-2 py-2 text-sm font-extrabold text-slate-700 dark:text-slate-200">
              <span className="w-7 h-7 rounded-lg bg-white dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-sm">
                <UsersRound className="w-4 h-4" />
              </span>
              Superadmin
            </span>
            <span className="w-px h-6 bg-slate-200 dark:bg-slate-800 mx-1 shrink-0" />
            {([
              { href: '/admin?tab=users', label: 'All Users', Icon: Users, active: false },
              { href: '/admin?tab=subscriptions', label: 'Package Subscription', Icon: ReceiptText, active: false },
              { href: '/admin?tab=packages', label: 'Packages', Icon: PackageIcon, active: true },
              { href: '/admin?tab=coupons', label: 'Coupons', Icon: TicketPercent, active: false },
              { href: '/admin?tab=system', label: 'Super Admin Settings', Icon: Shield, active: false },
              { href: '/admin?tab=communicator', label: 'Communicator', Icon: Megaphone, active: false }
            ] as const).map(({ href, label, Icon, active }) => (
              <Link
                key={href}
                href={href}
                className={`press inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-[13px] whitespace-nowrap transition-all duration-200 ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-extrabold shadow-md shadow-indigo-600/25'
                    : 'font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </Link>
            ))}
          </div>
        </div>
      </header>
      */}

      <main className="max-w-6xl mx-auto px-4 py-6 sm:px-6 sm:py-8 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <button type="button" onClick={() => setSidebarOpen(true)} className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Open menu">
              <Menu className="w-5 h-5" />
            </button>
            <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">Packages</h1>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1">{editId ? 'Edit package details and limits.' : 'Add a new package with its limits, pricing and modules.'}</p>
            </div>
          </div>
          <Link href="/admin?tab=packages" className="press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-200 hover:text-indigo-700 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300 shadow-sm transition shrink-0">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Packages
          </Link>
        </div>

        {loading ? (
          <div className="py-16 text-center text-slate-400 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
            <p className="text-xs">Loading package...</p>
          </div>
        ) : (
          <div className="animate-rise bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-sm shadow-slate-900/[0.03] p-5 sm:p-7">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {/* Left column */}
              <div className="space-y-5">
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><PackageIcon className="w-4 h-4" /> Basic &amp; Limits</p>
                <div>
                  <label className={labelClass}>Name:</label>
                  <input value={form.name} onChange={(e) => set({ name: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Number of Domains:</label>
                  <input type="number" min="0" value={form.maxDomains} onChange={(e) => set({ maxDomains: e.target.value })} className={inputClass} />
                  <p className={hintClass}>0 = infinite</p>
                </div>
                <div>
                  <label className={labelClass}>Storage:</label>
                  <StorageInput
                    valueBytes={Math.round((Number(form.storageGB) || 0) * 1024 * 1024 * 1024)}
                    onChangeBytes={(bytes) => set({ storageGB: String(bytes / (1024 * 1024 * 1024)) })}
                    inputClassName={inputClass}
                  />
                </div>
                </div>
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><ReceiptText className="w-4 h-4" /> Pricing &amp; Display</p>
                <div>
                  <label className={labelClass}>Price Interval:</label>
                  <div>
                    <DownwardSelect value={form.priceInterval} options={INTERVALS} onChange={(v) => set({ priceInterval: v })} />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Trial Days:</label>
                  <input type="number" min="0" value={form.trialDays} onChange={(e) => set({ trialDays: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Sort Order:</label>
                  <input type="number" min="0" value={form.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} className={inputClass} />
                </div>
                </div>
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><Shield className="w-4 h-4" /> Options &amp; Modules</p>
                <div className="space-y-2.5">
                  <CheckboxField label="Show to users" checked={!form.isPrivate} onChange={(v) => set({ isPrivate: !v })} />
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 -mt-1 px-1">On: package landing page aur user dashboard mein dikhega. Off: sirf admin ko dikhega, users ko nahi.</p>
                  <CheckboxField label="Enable custom subscription link" checked={form.customSubscriptionLink} onChange={(v) => set({ customSubscriptionLink: v })} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <CheckboxField label="DNS Manager Module" checked={form.modules.dnsManager} onChange={(v) => setModule('dnsManager', v)} />
                    <CheckboxField label="Sub-Users Module" checked={form.modules.subUsers} onChange={(v) => setModule('subUsers', v)} />
                  </div>
                  <CheckboxField label="Is active" checked={form.isActive} onChange={(v) => set({ isActive: v })} />
                </div>
                </div>
              </div>

              {/* Right column */}
              <div className="space-y-5">
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><PackageIcon className="w-4 h-4" /> Description &amp; Limits</p>
                <div>
                  <label className={labelClass}>Package Description:</label>
                  <input value={form.description} onChange={(e) => set({ description: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Number of Sub-Users:</label>
                  <input type="number" min="0" value={form.maxSubUsers} onChange={(e) => set({ maxSubUsers: e.target.value })} className={inputClass} />
                  <p className={hintClass}>0 = infinite</p>
                </div>
                <div>
                  <label className={labelClass}>Mailboxes per Domain:</label>
                  <input type="number" min="0" value={form.mailboxesPerDomain} onChange={(e) => set({ mailboxesPerDomain: e.target.value })} className={inputClass} />
                  <p className={hintClass}>0 = infinite</p>
                </div>
                </div>
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><ReceiptText className="w-4 h-4" /> Pricing</p>
                <div>
                  <label className={labelClass}>Interval:</label>
                  <input type="number" min="1" value={form.intervalCount} onChange={(e) => set({ intervalCount: e.target.value })} className={inputClass} />
                  <p className={hintClass}>e.g. 1 = every 1 {form.priceInterval.replace(/s$/, '')}</p>
                </div>
                <div>
                  <label className={labelClass}>Price:</label>
                  <div className="flex">
                    <div className="w-28 shrink-0">
                      <DownwardSelect
                        value={form.currency}
                        options={CURRENCIES.map((c) => ({ value: c, label: c }))}
                        onChange={(v) => set({ currency: v })}
                      />
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      onChange={(e) => set({ price: e.target.value })}
                      className={`${inputClass} rounded-l-none border-l-0 -ml-px`}
                    />
                  </div>
                  <p className={hintClass}>0 = Free Package</p>
                </div>
                </div>
                <div className={sectionCardClass}>
                  <p className={sectionHeadingClass}><Megaphone className="w-4 h-4" /> Options &amp; Modules</p>
                <div className="space-y-2.5">
                  <CheckboxField label="One time only subscription" checked={form.oneTimeOnly} onChange={(v) => set({ oneTimeOnly: v })} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <CheckboxField label="Forwarders & Autoresponder Module" checked={form.modules.forwarders} onChange={(v) => setModule('forwarders', v)} />
                    <CheckboxField label="Communicator Module" checked={form.modules.communicator} onChange={(v) => setModule('communicator', v)} />
                  </div>
                  <CheckboxField label="Mark Package as Popular" checked={form.isPopular} onChange={(v) => set({ isPopular: v })} />
                </div>
                <div>
                  <label className={labelClass}>Only for Users:</label>
                  <input
                    value={form.onlyForUsers}
                    onChange={(e) => set({ onlyForUsers: e.target.value })}
                    placeholder="user1@example.com, user2@example.com"
                    className={inputClass}
                  />
                  <p className={hintClass}>Comma-separated login emails. Leave empty for everyone.</p>
                </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-7 mt-7 border-t border-slate-100 dark:border-slate-800/80">
              <Link
                href="/admin?tab=packages"
                className="press w-full sm:w-auto px-6 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-transparent text-sm font-extrabold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-center"
              >
                Cancel
              </Link>
              <button
                type="button"
                onClick={save}
                disabled={saving || !form.name.trim()}
                className="press w-full sm:w-auto px-12 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-extrabold transition shadow-lg shadow-emerald-600/25 disabled:opacity-50 disabled:shadow-none inline-flex items-center justify-center gap-2"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {saving ? 'Saving...' : editId ? 'Save Changes' : 'Save Package'}
              </button>
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}

export default function AddPackagePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-[#070a13]">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
        </div>
      }
    >
      <PackageFormPage />
    </Suspense>
  );
}
