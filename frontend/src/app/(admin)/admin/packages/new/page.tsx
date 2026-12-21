'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronDown, RefreshCw, UsersRound } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StorageInput } from '@/components/StorageInput';

const inputClass =
  'w-full bg-white dark:bg-[#070b14] border border-slate-300 dark:border-slate-700 rounded-md px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500';
const labelClass = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1';
const hintClass = 'text-[11px] text-slate-400 mt-1';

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
          <div className="animate-pop absolute left-0 right-0 top-full mt-1 z-50 max-h-56 overflow-y-auto rounded-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-700 shadow-2xl p-1">
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded text-sm transition ${
                  o.value === value
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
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

function Check({
  label,
  checked,
  onChange
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded border-slate-300 accent-emerald-600"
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
        <RefreshCw className="w-6 h-6 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#070a13] text-slate-800 dark:text-slate-100">
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop max-w-[92vw] px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-2xl border ${
            toast.ok ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          {toast.text}
        </div>
      )}

      <header className="bg-white dark:bg-[#0a0e17] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 py-3 flex items-center gap-4 overflow-x-auto whitespace-nowrap">
        <span className="flex items-center gap-2 font-extrabold text-slate-700 dark:text-slate-200">
          <UsersRound className="w-5 h-5 text-slate-500" /> Superadmin
        </span>
        <Link href="/admin?tab=users" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">All Users</Link>
        <Link href="/admin?tab=subscriptions" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">Package Subscription</Link>
        <Link href="/admin?tab=packages" className="text-sm font-extrabold text-slate-900 dark:text-white">Packages</Link>
        <Link href="/admin?tab=coupons" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">Coupons</Link>
        <Link href="/admin?tab=system" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">Super Admin Settings</Link>
        <Link href="/admin?tab=communicator" className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white">Communicator</Link>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">Packages</h1>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{editId ? 'Edit package' : 'Add New package'}</p>
          </div>
          <Link href="/admin?tab=packages" className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 mt-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Packages
          </Link>
        </div>

        {loading ? (
          <div className="py-16 text-center text-slate-400 flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
            <p className="text-xs">Loading package...</p>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm p-5 sm:p-7">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-5">
              {/* Left column */}
              <div className="space-y-5">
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
                <div className="flex items-center gap-3">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">Price Interval:</label>
                  <div className="flex-1 max-w-xs">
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
                <div className="space-y-3 pt-1">
                  <Check label="Private Superadmin only" checked={form.isPrivate} onChange={(v) => set({ isPrivate: v })} />
                  <Check label="Enable custom subscription link" checked={form.customSubscriptionLink} onChange={(v) => set({ customSubscriptionLink: v })} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Check label="DNS Manager Module" checked={form.modules.dnsManager} onChange={(v) => setModule('dnsManager', v)} />
                    <Check label="Sub-Users Module" checked={form.modules.subUsers} onChange={(v) => setModule('subUsers', v)} />
                  </div>
                  <Check label="Is active" checked={form.isActive} onChange={(v) => set({ isActive: v })} />
                </div>
              </div>

              {/* Right column */}
              <div className="space-y-5">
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
                        options={CURRENCIES.map((c) => ({ value: c, label: `${c} ${c}` }))}
                        onChange={(v) => set({ currency: v })}
                      />
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      onChange={(e) => set({ price: e.target.value })}
                      className={`${inputClass} rounded-l-none border-l-0`}
                    />
                  </div>
                  <p className={hintClass}>0 = Free Package</p>
                </div>
                <div className="space-y-3 pt-1">
                  <Check label="One time only subscription" checked={form.oneTimeOnly} onChange={(v) => set({ oneTimeOnly: v })} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Check label="Forwarders & Autoresponder Module" checked={form.modules.forwarders} onChange={(v) => setModule('forwarders', v)} />
                    <Check label="Communicator Module" checked={form.modules.communicator} onChange={(v) => setModule('communicator', v)} />
                  </div>
                  <Check label="Mark Package as Popular" checked={form.isPopular} onChange={(v) => set({ isPopular: v })} />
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

            <div className="flex justify-center pt-8">
              <button
                type="button"
                onClick={save}
                disabled={saving || !form.name.trim()}
                className="px-10 py-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-extrabold transition shadow-md disabled:opacity-50 inline-flex items-center gap-2"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function AddPackagePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-[#070a13]">
          <RefreshCw className="w-6 h-6 animate-spin text-emerald-600" />
        </div>
      }
    >
      <PackageFormPage />
    </Suspense>
  );
}
