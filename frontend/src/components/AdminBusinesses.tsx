'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Search,
  RefreshCw,
  Plus,
  Pencil,
  Globe,
  Sliders,
  KeyRound,
  Package as PackageIcon,
  Ban,
  CheckCircle2,
  ChevronDown,
  Phone,
  MapPin,
  X
} from 'lucide-react';
import { api } from '@/lib/api';
import { StorageInput, formatStorage } from '@/components/StorageInput';
import type { AdminPackage } from '@/components/AdminSuperSections';

export interface BusinessItem {
  id: string;
  name?: string | null;
  email: string;
  role: string;
  status?: string;
  parentId?: string | null;
  isBusiness?: boolean;
  businessName?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessCity?: string | null;
  businessCountry?: string | null;
  businessWebsite?: string | null;
  storageQuotaBytes: string;
  storageUsedBytes?: string;
  subUsersCount?: number;
  currentPackage?: {
    id: string;
    packageId: string;
    name: string;
    storageGB: number;
    startedAt: string;
    expiresAt: string | null;
    couponCode: string | null;
    discountPercent: number | null;
  } | null;
  createdAt: string;
  _count: {
    emailAccounts: number;
    subUsers?: number;
  };
  domainAssignments?: Array<{ id: string; domain: string }>;
}

type ToastFn = (type: 'success' | 'error', message: string) => void;

const inputClass =
  'w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition';
const labelClass = 'block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5';
const actionBtn =
  'px-3 py-1.5 rounded-xl font-bold border transition press flex items-center gap-1.5 whitespace-nowrap text-xs';

interface BusinessForm {
  businessName: string;
  name: string;
  email: string;
  password: string;
  businessPhone: string;
  businessAddress: string;
  businessCity: string;
  businessCountry: string;
  businessWebsite: string;
  packageId: string;
  couponCode: string;
}

const emptyForm: BusinessForm = {
  businessName: '',
  name: '',
  email: '',
  password: '',
  businessPhone: '',
  businessAddress: '',
  businessCity: '',
  businessCountry: '',
  businessWebsite: '',
  packageId: '',
  couponCode: ''
};

function BusinessFields({
  form,
  setForm,
  showLoginFields
}: {
  form: BusinessForm;
  setForm: React.Dispatch<React.SetStateAction<BusinessForm>>;
  showLoginFields: boolean;
}) {
  const set = (key: keyof BusinessForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));
  return (
    <>
      <div>
        <label className={labelClass}>Business name *</label>
        <input
          type="text"
          required
          value={form.businessName}
          onChange={set('businessName')}
          placeholder="Acme Trading LLC"
          className={inputClass}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Contact person name *</label>
          <input
            type="text"
            required
            value={form.name}
            onChange={set('name')}
            placeholder="Jane Doe"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Business phone</label>
          <input
            type="tel"
            value={form.businessPhone}
            onChange={set('businessPhone')}
            placeholder="+971 50 000 0000"
            className={inputClass}
          />
        </div>
      </div>
      {showLoginFields && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Login email *</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={set('email')}
              placeholder="client@example.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Password (min 8 characters) *</label>
            <input
              type="text"
              required
              minLength={8}
              value={form.password}
              onChange={set('password')}
              placeholder="Set a password to share with the business"
              className={inputClass}
            />
          </div>
        </div>
      )}
      <div>
        <label className={labelClass}>Business address</label>
        <input
          type="text"
          value={form.businessAddress}
          onChange={set('businessAddress')}
          placeholder="Street, building, area"
          className={inputClass}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className={labelClass}>City</label>
          <input type="text" value={form.businessCity} onChange={set('businessCity')} placeholder="Dubai" className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Country</label>
          <input
            type="text"
            value={form.businessCountry}
            onChange={set('businessCountry')}
            placeholder="United Arab Emirates"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Website</label>
          <input
            type="text"
            value={form.businessWebsite}
            onChange={set('businessWebsite')}
            placeholder="www.example.com"
            className={inputClass}
          />
        </div>
      </div>
    </>
  );
}

export function AdminBusinesses({
  showToast,
  refreshKey,
  currentUserId,
  onChanged,
  onAssignPackage,
  onAssignDomains,
  onAdjustStorage,
  onResetPassword,
  onToggleStatus
}: {
  showToast: ToastFn;
  refreshKey: number;
  currentUserId?: string;
  onChanged: () => void;
  onAssignPackage: (b: BusinessItem) => void;
  onAssignDomains: (b: BusinessItem) => void;
  onAdjustStorage: (b: BusinessItem) => void;
  onResetPassword: (b: BusinessItem) => void;
  onToggleStatus: (b: BusinessItem) => void;
}) {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState<BusinessForm>(emptyForm);
  const [creating, setCreating] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addStorageBytes, setAddStorageBytes] = useState(10 * 1024 * 1024 * 1024);
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [packagePickerOpen, setPackagePickerOpen] = useState(false);

  const [editing, setEditing] = useState<BusinessItem | null>(null);
  const [editForm, setEditForm] = useState<BusinessForm>(emptyForm);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const fetchBusinesses = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/admin/businesses');
      if (res.data?.success) setBusinesses(res.data.data);
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to load businesses');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchBusinesses();
  }, [fetchBusinesses, refreshKey]);

  const openAdd = async () => {
    setAddForm(emptyForm);
    setAddStorageBytes(10 * 1024 * 1024 * 1024);
    setAddError(null);
    setPackagePickerOpen(false);
    setShowAdd(true);
    try {
      const res = await api.get('/admin/packages');
      const list: AdminPackage[] = (Array.isArray(res.data?.data) ? res.data.data : []).filter(
        (p: AdminPackage) => p.isActive
      );
      setPackages(list);
    } catch {
      setPackages([]);
    }
  };

  const createBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addForm.packageId && addStorageBytes < 1024) {
      setAddError('Business storage must be at least 1 KB');
      return;
    }
    setCreating(true);
    setAddError(null);
    try {
      const res = await api.post('/admin/businesses', {
        businessName: addForm.businessName.trim(),
        name: addForm.name.trim(),
        email: addForm.email.trim(),
        password: addForm.password,
        businessPhone: addForm.businessPhone.trim() || undefined,
        businessAddress: addForm.businessAddress.trim() || undefined,
        businessCity: addForm.businessCity.trim() || undefined,
        businessCountry: addForm.businessCountry.trim() || undefined,
        businessWebsite: addForm.businessWebsite.trim() || undefined,
        packageId: addForm.packageId || undefined,
        couponCode: addForm.couponCode.trim() || undefined,
        storageQuotaBytes: Math.max(1024, Math.round(addStorageBytes))
      });
      showToast('success', res.data?.message || 'Business created');
      setShowAdd(false);
      await fetchBusinesses();
      onChanged();
    } catch (err: any) {
      setAddError(err.response?.data?.error || 'Failed to create the business');
    } finally {
      setCreating(false);
    }
  };

  const openEdit = (b: BusinessItem) => {
    setEditing(b);
    setEditError(null);
    setEditForm({
      ...emptyForm,
      businessName: b.businessName || '',
      name: b.name || '',
      businessPhone: b.businessPhone || '',
      businessAddress: b.businessAddress || '',
      businessCity: b.businessCity || '',
      businessCountry: b.businessCountry || '',
      businessWebsite: b.businessWebsite || ''
    });
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await api.patch(`/admin/businesses/${editing.id}`, {
        businessName: editForm.businessName.trim(),
        name: editForm.name.trim(),
        businessPhone: editForm.businessPhone.trim(),
        businessAddress: editForm.businessAddress.trim(),
        businessCity: editForm.businessCity.trim(),
        businessCountry: editForm.businessCountry.trim(),
        businessWebsite: editForm.businessWebsite.trim()
      });
      showToast('success', res.data?.message || 'Business updated');
      setEditing(null);
      await fetchBusinesses();
      onChanged();
    } catch (err: any) {
      setEditError(err.response?.data?.error || 'Failed to update the business');
    } finally {
      setSavingEdit(false);
    }
  };

  const filtered = businesses.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (b.businessName || '').toLowerCase().includes(q) ||
      (b.name || '').toLowerCase().includes(q) ||
      b.email.toLowerCase().includes(q) ||
      (b.businessPhone || '').toLowerCase().includes(q) ||
      (b.businessCity || '').toLowerCase().includes(q) ||
      (b.businessCountry || '').toLowerCase().includes(q) ||
      (b.domainAssignments || []).some((a) => a.domain.includes(q))
    );
  });

  const selectedPackage = packages.find((p) => p.id === addForm.packageId) || null;

  return (
    <div className="space-y-4">
      <div className="animate-rise p-5 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
            <Building2 className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white tracking-tight">All Businesses</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every business account — registered by the business itself or added here by admin. Storage and packages
              belong to the business and are shared by its mailboxes and sub-users.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, contact or domain…"
              className="w-full sm:w-64 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder:font-normal focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
            />
          </div>
          <button
            onClick={openAdd}
            className="press px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            title="Add a business account"
          >
            <Plus className="w-3.5 h-3.5" /> Add Business
          </button>
          <button
            onClick={fetchBusinesses}
            className="press px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-transparent text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {loading && businesses.length === 0 ? (
        <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
          <p className="text-xs">Loading businesses...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="animate-rise rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-[#0c121e]/60 py-14 px-6 text-center">
          <span className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </span>
          <p className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
            {search ? 'No businesses match your search' : 'No businesses yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {search
              ? 'Try a different business name, contact, email or domain.'
              : 'Businesses that register themselves will appear here — or add the first one now.'}
          </p>
          {!search && (
            <button
              onClick={openAdd}
              className="press mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Add Business
            </button>
          )}
        </div>
      ) : (
        <div className="animate-rise bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm shadow-slate-900/[0.03]">
          <div className="overflow-x-auto max-h-[calc(100dvh-19rem)] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50/95 dark:bg-[#090d16]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] font-extrabold">
                <tr>
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Domains</th>
                  <th className="py-3 px-4">Mailboxes</th>
                  <th className="py-3 px-4">Business Storage Used / Quota</th>
                  <th className="py-3 px-4">Package</th>
                  <th className="py-3 px-4">Sub-users</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((b) => {
                  const displayName = b.businessName || b.name || 'Unnamed Business';
                  const quota = Number(b.storageQuotaBytes || 0);
                  const used = Number(b.storageUsedBytes || 0);
                  const usedPct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
                  const domains = b.domainAssignments || [];
                  const location = [b.businessCity, b.businessCountry].filter(Boolean).join(', ');
                  return (
                    <tr
                      key={b.id}
                      className="odd:bg-white even:bg-slate-50/60 dark:odd:bg-transparent dark:even:bg-slate-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/[0.06] transition-colors"
                    >
                      <td className="py-3.5 px-4 min-w-[190px]">
                        <div className="flex items-center gap-3">
                          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm shadow-indigo-600/20">
                            {displayName.trim().slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-extrabold text-slate-900 dark:text-white truncate">{displayName}</div>
                            {location && (
                              <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                                <MapPin className="w-3 h-3 shrink-0" /> {location}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border ${
                              b.status === 'SUSPENDED'
                                ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                            }`}
                          >
                            {b.status === 'SUSPENDED' ? 'Disabled' : 'Active'}
                          </span>
                          {b.isBusiness ? (
                            <span className="px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30">
                              Business
                            </span>
                          ) : (
                            <span
                              className="px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30"
                              title="Created before business details existed — edit to fill them in"
                            >
                              Details pending
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 min-w-[170px]">
                        <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{b.name || '—'}</div>
                        <div className="text-[11px] text-slate-400 truncate">{b.email}</div>
                        {b.businessPhone && (
                          <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                            <Phone className="w-3 h-3 shrink-0" /> {b.businessPhone}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 max-w-[190px]">
                        {domains.length === 0 ? (
                          <span className="text-[11px] text-slate-400 italic">None</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {domains.slice(0, 3).map((a) => (
                              <span
                                key={a.id}
                                className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold font-mono text-purple-700 dark:text-purple-300"
                              >
                                {a.domain}
                              </span>
                            ))}
                            {domains.length > 3 && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                +{domains.length - 3} more
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400 mt-1">
                          {domains.length} domain{domains.length === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold">{b._count?.emailAccounts || 0}</td>
                      <td className="py-3.5 px-4 min-w-[150px]">
                        <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {formatStorage(used)} / {formatStorage(quota)} · {usedPct}%
                        </p>
                        <div className="mt-1 h-1.5 w-32 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${usedPct >= 90 ? 'bg-gradient-to-r from-red-500 to-rose-400' : usedPct >= 70 ? 'bg-gradient-to-r from-amber-500 to-orange-400' : 'bg-gradient-to-r from-emerald-500 to-teal-400'}`}
                            style={{ width: `${Math.max(usedPct, used > 0 ? 2 : 0)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 min-w-[130px]">
                        {b.currentPackage ? (
                          <div>
                            <span className="font-extrabold text-slate-800 dark:text-slate-100">{b.currentPackage.name}</span>
                            <span className="text-slate-400"> · {formatStorage(b.currentPackage.storageGB * 1024 * 1024 * 1024)}</span>
                            <div className="text-[11px] text-slate-400">
                              {b.currentPackage.expiresAt
                                ? `Expires ${new Date(b.currentPackage.expiresAt).toLocaleDateString()}`
                                : 'No expiry'}
                              {b.currentPackage.couponCode ? ` · ${b.currentPackage.couponCode}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">No package</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold">{b.subUsersCount || 0}</td>
                      <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                        {new Date(b.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            onClick={() => openEdit(b)}
                            className={`${actionBtn} bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-600/20 dark:hover:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30`}
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            onClick={() => onAssignPackage(b)}
                            className={`${actionBtn} bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30`}
                          >
                            <PackageIcon className="w-3.5 h-3.5" /> Assign Package
                          </button>
                          <button
                            onClick={() => onAssignDomains(b)}
                            className={`${actionBtn} bg-purple-50 hover:bg-purple-100 dark:bg-purple-600/20 dark:hover:bg-purple-600/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30`}
                          >
                            <Globe className="w-3.5 h-3.5" /> Assign Domains
                          </button>
                          <button
                            onClick={() => onAdjustStorage(b)}
                            title={`Adjust business storage for ${displayName}`}
                            className={`${actionBtn} bg-sky-50 hover:bg-sky-100 dark:bg-sky-600/20 dark:hover:bg-sky-600/30 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30`}
                          >
                            <Sliders className="w-3.5 h-3.5" /> Adjust Storage
                          </button>
                          <button
                            onClick={() => onResetPassword(b)}
                            className={`${actionBtn} bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700`}
                          >
                            <KeyRound className="w-3.5 h-3.5" /> Reset Password
                          </button>
                          {b.id !== currentUserId && (
                            <button
                              onClick={() => onToggleStatus(b)}
                              className={`${actionBtn} ${
                                b.status === 'SUSPENDED'
                                  ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                  : 'bg-red-50 hover:bg-red-100 dark:bg-red-600/20 dark:hover:bg-red-600/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30'
                              }`}
                            >
                              {b.status === 'SUSPENDED' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Ban className="w-3.5 h-3.5" />
                              )}
                              {b.status === 'SUSPENDED' ? 'Enable' : 'Disable'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADD BUSINESS MODAL */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0c121e] border border-emerald-200 dark:border-emerald-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Add Business</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Creates the business account with the login you set. Domains and package can be assigned right
                    away or later.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={createBusiness} className="space-y-3">
              <BusinessFields form={addForm} setForm={setAddForm} showLoginFields />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="relative">
                  <label className={labelClass}>Assign package now (optional)</label>
                  <button
                    type="button"
                    onClick={() => setPackagePickerOpen((o) => !o)}
                    className={`${inputClass} flex items-center justify-between gap-2 text-left`}
                  >
                    <span className="truncate">
                      {selectedPackage
                        ? `${selectedPackage.name} · ${formatStorage(selectedPackage.storageGB * 1024 * 1024 * 1024)}`
                        : 'No package'}
                    </span>
                    <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${packagePickerOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {packagePickerOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-20 max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] shadow-xl divide-y divide-slate-100 dark:divide-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setAddForm((p) => ({ ...p, packageId: '' }));
                          setPackagePickerOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                      >
                        No package
                      </button>
                      {packages.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setAddForm((prev) => ({ ...prev, packageId: p.id }));
                            setPackagePickerOpen(false);
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs hover:bg-indigo-50 dark:hover:bg-indigo-500/10"
                        >
                          <span className="font-extrabold text-slate-800 dark:text-slate-100">{p.name}</span>
                          <span className="text-slate-400">
                            {' '}
                            · {formatStorage(p.storageGB * 1024 * 1024 * 1024)} · {p.currency} {Number(p.price).toFixed(2)}
                          </span>
                        </button>
                      ))}
                      {packages.length === 0 && (
                        <p className="px-4 py-2.5 text-xs text-slate-400">No active packages yet — create one in Packages.</p>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelClass}>Coupon code (optional)</label>
                  <input
                    type="text"
                    value={addForm.couponCode}
                    onChange={(e) => setAddForm((p) => ({ ...p, couponCode: e.target.value.toUpperCase() }))}
                    placeholder="WELCOME10"
                    disabled={!addForm.packageId}
                    className={`${inputClass} disabled:opacity-50`}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Business storage</label>
                <StorageInput
                  valueBytes={addStorageBytes}
                  onChangeBytes={setAddStorageBytes}
                  inputClassName={inputClass}
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  {selectedPackage
                    ? `Package selected — the package storage (${formatStorage(selectedPackage.storageGB * 1024 * 1024 * 1024)}) will be used instead.`
                    : 'Total storage pool for this business, shared by all its mailboxes and sub-users.'}
                </p>
              </div>
              {addError && (
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">
                  {addError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="press px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition shadow-md shadow-emerald-600/20 disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT BUSINESS MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Edit Business</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Login email: {editing.email} — email changes go through the business&apos;s profile OTP flow.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveEdit} className="space-y-3">
              <BusinessFields form={editForm} setForm={setEditForm} showLoginFields={false} />
              {editError && (
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">
                  {editError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="press px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-md shadow-indigo-600/25 disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Business'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
