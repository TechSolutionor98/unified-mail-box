'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Search,
  RefreshCw,
  Plus,
  Globe,
  Sliders,
  KeyRound,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Trash2,
  Users,
  Mail,
  X,
  Eye,
  Pencil,
  Check,
  Package,
  Ban
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StorageInput, formatStorage } from '@/components/StorageInput';
import type { AdminPackage } from '@/components/AdminSuperSections';
import type { CachedHostingerDomain } from '@/components/AssignDomainsModal';

export interface BusinessItem {
  id: string;
  name?: string | null;
  email: string;
  role: string;
  status?: string;
  parentId?: string | null;
  isBusiness?: boolean;
  businessName?: string | null;
  ownerPhone?: string | null;
  businessPhone?: string | null;
  createdBy?: string | null;
  createdByLabel?: string | null;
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
// Reference actions are solid green buttons.
const greenBtn =
  'press w-full px-3 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white font-bold shadow-sm shadow-emerald-600/25 transition whitespace-nowrap text-xs leading-tight disabled:opacity-50 inline-flex items-center justify-center gap-1.5';
const summaryBtn =
  'px-3 py-1.5 rounded-xl font-bold border transition press flex items-center gap-1.5 whitespace-nowrap text-xs';

interface BusinessForm {
  businessName: string;
  name: string;
  email: string;
  password: string;
  ownerPhone: string;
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
  ownerPhone: '',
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
          <label className={labelClass}>Owner name *</label>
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
          <label className={labelClass}>Owner number</label>
          <input
            type="tel"
            value={form.ownerPhone}
            onChange={set('ownerPhone')}
            placeholder="+971 50 000 0000"
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label className={labelClass}>Business contact numbers</label>
        <input
          type="tel"
          value={form.businessPhone}
          onChange={set('businessPhone')}
          placeholder="0300 0000000, 0300 0000002"
          className={inputClass}
        />
        <p className="text-[11px] text-slate-400 mt-1">More than one? Separate with commas.</p>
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

type SortKey =
  | 'createdAt'
  | 'businessName'
  | 'name'
  | 'email'
  | 'ownerPhone'
  | 'businessPhone'
  | 'address'
  | 'status'
  | 'subscription'
  | 'createdBy';

const addressOf = (b: BusinessItem) =>
  [b.businessAddress, b.businessCity, b.businessCountry].filter(Boolean).join(', ');

const sortValue = (b: BusinessItem, key: SortKey): string | number => {
  switch (key) {
    case 'createdAt':
      return new Date(b.createdAt).getTime() || 0;
    case 'businessName':
      return (b.businessName || b.name || '').toLowerCase();
    case 'name':
      return (b.name || '').toLowerCase();
    case 'email':
      return b.email.toLowerCase();
    case 'ownerPhone':
      return b.ownerPhone || '';
    case 'businessPhone':
      return b.businessPhone || '';
    case 'address':
      return addressOf(b).toLowerCase();
    case 'status':
      return b.status || 'ACTIVE';
    case 'subscription':
      return (b.currentPackage?.name || '').toLowerCase();
    case 'createdBy':
      return (b.createdBy || '').toLowerCase();
  }
};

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
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [deleting, setDeleting] = useState<BusinessItem | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { startImpersonation } = useAuth();
  const [entering, setEntering] = useState<BusinessItem | null>(null);
  const [enterBusy, setEnterBusy] = useState(false);
  const [enterError, setEnterError] = useState<string | null>(null);

  // Row Actions dropdown â€” fixed-position portal so the table's
  // overflow container can never clip it. Opens downward below the button.
  const [openMenu, setOpenMenu] = useState<{ id: string; top: number; left: number; maxHeight: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [openMenu]);

  const toggleMenu = (b: BusinessItem, btn: HTMLButtonElement) => {
    if (openMenu?.id === b.id) {
      setOpenMenu(null);
      return;
    }
    const rect = btn.getBoundingClientRect();
    const menuWidth = 224;
    const top = rect.bottom + 6;
    setOpenMenu({
      id: b.id,
      top,
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
      maxHeight: Math.max(160, window.innerHeight - top - 8)
    });
  };

  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState<BusinessForm>(emptyForm);
  const [creating, setCreating] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addStorageBytes, setAddStorageBytes] = useState(10 * 1024 * 1024 * 1024);
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [hostingerDomains, setHostingerDomains] = useState<CachedHostingerDomain[]>([]);
  const [selectedDomains, setSelectedDomains] = useState<Set<string>>(new Set());
  const [domainSearch, setDomainSearch] = useState('');
  const [domainPickerOpen, setDomainPickerOpen] = useState(false);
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
    setSelectedDomains(new Set());
    setDomainSearch('');
    setDomainPickerOpen(false);
    setShowAdd(true);
    api
      .get('/admin/hostinger/domains')
      .then((res) => setHostingerDomains(res.data?.data?.domains || []))
      .catch(() => setHostingerDomains([]));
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
    const pkgForLimit = packages.find((pk) => pk.id === addForm.packageId);
    if (pkgForLimit && (pkgForLimit.maxDomains || 0) > 0 && selectedDomains.size > (pkgForLimit.maxDomains || 0)) {
      setAddError(
        `Package "${pkgForLimit.name}" allows ${pkgForLimit.maxDomains} domain(s), but ${selectedDomains.size} are selected. Remove some domains or choose another package.`
      );
      return;
    }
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
        ownerPhone: addForm.ownerPhone.trim() || undefined,
        businessPhone: addForm.businessPhone.trim() || undefined,
        businessAddress: addForm.businessAddress.trim() || undefined,
        businessCity: addForm.businessCity.trim() || undefined,
        businessCountry: addForm.businessCountry.trim() || undefined,
        businessWebsite: addForm.businessWebsite.trim() || undefined,
        packageId: addForm.packageId || undefined,
        couponCode: addForm.couponCode.trim() || undefined,
        storageQuotaBytes: Math.max(1024, Math.round(addStorageBytes)),
        domains: Array.from(selectedDomains)
      });
      const warnings: string[] = res.data?.data?.warnings || [];
      showToast(warnings.length ? 'error' : 'success', res.data?.message || 'Business created');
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
      ownerPhone: b.ownerPhone || '',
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
        ownerPhone: editForm.ownerPhone.trim(),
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

  const openDelete = (b: BusinessItem) => {
    setDeleting(b);
    setDeleteConfirmName('');
    setDeleteError(null);
  };

  const confirmDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await api.delete(`/admin/businesses/${deleting.id}`);
      showToast('success', res.data?.message || 'Business deleted');
      setDeleting(null);
      await fetchBusinesses();
      onChanged();
    } catch (err: any) {
      setDeleteError(err.response?.data?.error || 'Failed to delete the business');
    } finally {
      setDeleteBusy(false);
    }
  };

  // Manage = enter the business owner's panel as admin (impersonation).
  const confirmEnterPanel = async () => {
    if (!entering || enterBusy) return;
    setEnterBusy(true);
    setEnterError(null);
    try {
      const res = await api.post(`/admin/businesses/${entering.id}/impersonate`);
      const { token, user } = res.data.data;
      startImpersonation(token, user);
      window.location.href = '/dashboard';
    } catch (err: any) {
      setEnterError(err.response?.data?.error || 'Failed to enter the business panel');
      setEnterBusy(false);
    }
  };

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filtered = businesses.filter((b) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (b.businessName || '').toLowerCase().includes(q) ||
      (b.name || '').toLowerCase().includes(q) ||
      b.email.toLowerCase().includes(q) ||
      (b.ownerPhone || '').toLowerCase().includes(q) ||
      (b.businessPhone || '').toLowerCase().includes(q) ||
      addressOf(b).toLowerCase().includes(q) ||
      (b.createdBy || '').toLowerCase().includes(q) ||
      (b.currentPackage?.name || '').toLowerCase().includes(q) ||
      (b.domainAssignments || []).some((a) => a.domain.includes(q))
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    const va = sortValue(a, sortKey);
    const vb = sortValue(b, sortKey);
    const cmp =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const SortHeader = ({ label, sortKeyName, className = '' }: { label: string; sortKeyName: SortKey; className?: string }) => (
    <th className={`py-3 px-3 align-bottom ${className}`}>
      <button
        type="button"
        onClick={() => toggleSort(sortKeyName)}
        title={`Sort by ${label}`}
        className={`inline-flex items-start gap-1 text-left uppercase tracking-wide text-[11px] leading-tight font-extrabold transition hover:text-indigo-600 dark:hover:text-indigo-300 ${
          sortKey === sortKeyName ? 'text-indigo-600 dark:text-indigo-300' : ''
        }`}
      >
        <span>{label}</span>
        {sortKey === sortKeyName ? (
          sortDir === 'asc' ? (
            <ArrowUp className="w-3 h-3 shrink-0 mt-px" />
          ) : (
            <ArrowDown className="w-3 h-3 shrink-0 mt-px" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 shrink-0 mt-px opacity-50" />
        )}
        className={`block text-left uppercase tracking-wide text-[11px] leading-tight font-extrabold transition hover:text-indigo-600 dark:hover:text-indigo-300 ${
          sortKey === sortKeyName ? 'text-indigo-600 dark:text-indigo-300' : ''
        }`}
      >
        <span>
          {label}
          {sortKey === sortKeyName ? (
            sortDir === 'asc' ? (
              <ArrowUp className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle" />
            ) : (
              <ArrowDown className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle" />
            )
          ) : (
            <ArrowUpDown className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle opacity-50" />
          )}
        </span>
      </button>
    </th>
  );

  const selectedPackage = packages.find((p) => p.id === addForm.packageId) || null;

  return (
    <div className="space-y-4">
      <div className="animate-rise p-4 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
            <Building2 className="w-5 h-5" />
          </span>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white tracking-tight">All Businesses</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every business account â€” self-registered or added by admin. Storage and packages belong to the
              business, shared by its mailboxes and sub-users.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search business, contact or domainâ€¦"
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
              : 'Businesses that register themselves will appear here â€” or add the first one now.'}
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
          <div className="overflow-x-auto max-h-[calc(100dvh-15.5rem)] overflow-y-auto">
            <table className="w-full min-w-[1575px] text-left text-[13px]">
              <colgroup>
                <col style={{ width: 105 }} />
                <col style={{ width: 180 }} />
                <col style={{ width: 135 }} />
                <col style={{ width: 200 }} />
                <col style={{ width: 125 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 180 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 130 }} />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#090d16] border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <SortHeader label="Registered on" sortKeyName="createdAt" />
                  <SortHeader label="Registered on" sortKeyName="createdAt" className="sticky left-0 z-20 bg-slate-50 dark:bg-[#090d16] shadow-[8px_0_12px_-8px_rgba(15,23,42,0.18)]" />
                  <SortHeader label="Business Name" sortKeyName="businessName" />
                  <SortHeader label="Owner" sortKeyName="name" />
                  <SortHeader label="Email" sortKeyName="email" />
                  <SortHeader label="Owner number" sortKeyName="ownerPhone" />
                  <SortHeader label="Business contact numbers" sortKeyName="businessPhone" />
                  <SortHeader label="Address" sortKeyName="address" />
                  <SortHeader label="Status" sortKeyName="status" />
                  <SortHeader label="Current Subscription" sortKeyName="subscription" />
                  <SortHeader label="Created By" sortKeyName="createdBy" />
                  <th className="py-3 px-3 align-bottom uppercase tracking-wide text-[11px] leading-tight font-extrabold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sorted.map((b) => {
                  <th className="py-3 px-3 align-bottom uppercase tracking-wide text-[11px] leading-tight font-extrabold sticky right-0 z-20 bg-slate-50 dark:bg-[#090d16] shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.18)]">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sorted.map((b, rowIndex) => {
                  const displayName = b.businessName || b.name || 'Unnamed Business';
                  const registered = new Date(b.createdAt);
                  const address = addressOf(b);
                  const contactNumbers = (b.businessPhone || '')
                    .split(',')
                    .map((n) => n.trim())
                    .filter(Boolean);
                  const suspended = b.status === 'SUSPENDED';
                  return (
                    <tr
                      key={b.id}
                      className="odd:bg-white even:bg-slate-50/60 dark:odd:bg-transparent dark:even:bg-slate-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/[0.06] transition-colors align-top"
                    >
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                  // Opaque background for sticky first/last cells, matching
                  // the row zebra + hover so scrolling content passes under.
                  const stickyBg =
                    rowIndex % 2 === 0
                      ? 'bg-white dark:bg-[#0c121e] group-hover:bg-[#f7f9ff] dark:group-hover:bg-[#11172b]'
                      : 'bg-[#fbfcfe] dark:bg-[#111622] group-hover:bg-[#f7f9ff] dark:group-hover:bg-[#12182c]';
                  return (
                    <tr
                      key={b.id}
                      className="group odd:bg-white even:bg-slate-50/60 dark:odd:bg-transparent dark:even:bg-slate-900/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/[0.06] transition-colors align-top"
                    >
                      <td className={`py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300 sticky left-0 z-[5] shadow-[8px_0_12px_-8px_rgba(15,23,42,0.18)] ${stickyBg}`}>
                        <div className="font-bold">
                          {registered.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {registered.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm shadow-indigo-600/20">
                            {displayName.trim().slice(0, 1).toUpperCase()}
                          </span>
                          <span className="font-extrabold text-slate-900 dark:text-white break-words" title={displayName}>{displayName}</span>
                        </div>
                        {(b.domainAssignments || []).length > 0 ? (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {(b.domainAssignments || []).slice(0, 2).map((a) => (
                              <span
                                key={a.id}
                                className="px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold font-mono text-purple-700 dark:text-purple-300"
                              >
                                {a.domain}
                              </span>
                            ))}
                            {(b.domainAssignments || []).length > 2 && (
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-extrabold text-slate-500 dark:text-slate-400">
                                +{(b.domainAssignments || []).length - 2} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[11px] font-semibold text-slate-400">No domains</p>
                        )}
                        {!b.isBusiness && (
                          <span
                            className="inline-block mt-1.5 px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30"
                            title="Created before business details existed â€” Edit Details to fill them in"
                          >
                            Details pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-800 dark:text-slate-100 break-words">{b.name || 'â€”'}</td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 break-all">{b.email}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{b.ownerPhone || 'â€”'}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {contactNumbers.length ? (
                          contactNumbers.map((n) => <div key={n}>{n}</div>)
                        ) : (
                          'â€”'
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        <span className="break-words" title={address || undefined}>{address || 'â€”'}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-extrabold text-white shadow-sm ${
                            suspended
                              ? 'bg-gradient-to-r from-rose-500 to-red-600 shadow-rose-600/25'
                              : 'bg-gradient-to-r from-emerald-500 to-green-600 shadow-emerald-600/25'
                          }`}
                        >
                          {suspended ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {b.currentPackage ? (
                          <div>
                            <span className="block font-extrabold text-slate-800 dark:text-slate-100 break-words" title={b.currentPackage.name}>{b.currentPackage.name}</span>
                            <div className="text-[11px] text-slate-400">
                              {b.currentPackage.expiresAt
                                ? `Expires ${new Date(b.currentPackage.expiresAt).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })}`
                                : 'No expiry'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">â€”</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300 break-words">{b.createdBy || 'â€”'}</td>
                      <td className="py-3 px-3">
                      <td className={`py-3 px-3 sticky right-0 z-[5] shadow-[-8px_0_12px_-8px_rgba(15,23,42,0.18)] ${stickyBg}`}>
                        <button
                          type="button"
                          onClick={(e) => toggleMenu(b, e.currentTarget)}
                          className={`${greenBtn} ${openMenu?.id === b.id ? 'ring-4 ring-emerald-500/25' : ''}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenu?.id === b.id}
                          title={`Actions for ${displayName}`}
                        >
                          Actions
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openMenu?.id === b.id ? 'rotate-180' : ''}`} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row Actions dropdown (portal, fixed â€” never clipped by table) */}
      {openMenu &&
        (() => {
          const b = businesses.find((x) => x.id === openMenu.id);
          if (!b) return null;
          const displayName = b.businessName || b.name || 'Unnamed Business';
          const suspended = b.status === 'SUSPENDED';
          const itemClass =
            'w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300 transition text-left';
          const run = (fn: () => void) => () => {
            setOpenMenu(null);
            fn();
          };
          return createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="fixed z-[90] w-56 overflow-y-auto rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl shadow-slate-900/20 py-1.5 animate-pop"
              style={{ top: openMenu.top, left: openMenu.left, maxHeight: openMenu.maxHeight }}
            >
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                title={`Enter ${displayName} panel as admin`}
                onClick={run(() => {
                  setEntering(b);
                  setEnterError(null);
                })}
              >
                <Eye className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> Manage
              </button>
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                title={`Edit ${displayName} details`}
                onClick={run(() => openEdit(b))}
              >
                <Pencil className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> Edit Details
              </button>
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                title={`Add subscription for ${displayName}`}
                onClick={run(() => onAssignPackage(b))}
              >
                <Package className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> Add Subscription
              </button>
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                title={`Assign domains to ${displayName}`}
                onClick={run(() => onAssignDomains(b))}
              >
                <Globe className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> Assign Domains
              </button>
              {b.id !== currentUserId && (
                <button type="button" role="menuitem" className={itemClass} onClick={run(() => onToggleStatus(b))}>
                  {suspended ? (
                    <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Ban className="w-4 h-4 shrink-0 text-amber-500" />
                  )}
                  {suspended ? 'Activate' : 'Deactivate'}
                </button>
              )}
              <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                role="menuitem"
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition text-left"
                title={`Delete ${displayName}`}
                onClick={run(() => openDelete(b))}
              >
                <Trash2 className="w-4 h-4 shrink-0" /> Delete
              </button>
            </div>,
            document.body
          );
        })()}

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
                        ? `${selectedPackage.name} آ· ${formatStorage(selectedPackage.storageGB * 1024 * 1024 * 1024)}`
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
                            آ· {formatStorage(p.storageGB * 1024 * 1024 * 1024)} آ· {p.currency} {Number(p.price).toFixed(2)}
                          </span>
                        </button>
                      ))}
                      {packages.length === 0 && (
                        <p className="px-4 py-2.5 text-xs text-slate-400">No active packages yet â€” create one in Packages.</p>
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
              <div className="relative">
                <label className={labelClass}>Assign domains (optional)</label>
                <button
                  type="button"
                  onClick={() => setDomainPickerOpen((o) => !o)}
                  className={`${inputClass} flex items-center justify-between gap-2 text-left`}
                >
                  <span className="truncate flex items-center gap-2">
                    <Globe className="w-4 h-4 shrink-0 text-purple-500" />
                    {selectedDomains.size
                      ? `${selectedDomains.size} domain(s) selected: ${Array.from(selectedDomains).join(', ')}`
                      : 'Select domains for this business'}
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${domainPickerOpen ? 'rotate-180' : ''}`} />
                </button>
                {domainPickerOpen && (
                  <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          value={domainSearch}
                          onChange={(e) => setDomainSearch(e.target.value)}
                          placeholder="Search domainsâ€¦"
                          className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                      {hostingerDomains
                        .filter((d) => d.domain.includes(domainSearch.trim().toLowerCase()))
                        .map((d) => {
                          const checked = selectedDomains.has(d.domain);
                          const owners = businesses
                            .filter((bb) => (bb.domainAssignments || []).some((a) => a.domain === d.domain))
                            .map((bb) => bb.businessName || bb.name || bb.email);
                          return (
                            <label
                              key={d.domain}
                              className={`px-3 py-2 flex items-center gap-3 cursor-pointer transition ${
                                checked ? 'bg-indigo-50/60 dark:bg-indigo-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  checked ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={checked}
                                onChange={() =>
                                  setSelectedDomains((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(d.domain)) next.delete(d.domain);
                                    else next.add(d.domain);
                                    return next;
                                  })
                                }
                              />
                              <span className="flex-1 min-w-0">
                                <span className="block font-mono text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {d.domain}
                                </span>
                                <span className="block text-[11px] text-slate-400">
                                  {d.status.replace('_', ' ')}
                                  {d.mailboxCount != null ? ` آ· ${d.mailboxCount} mailboxes` : ''}
                                  {owners.length ? (
                                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                      {' '}آ· already assigned to {owners.join(', ')} â€” assigning here shares it with this business too
                                    </span>
                                  ) : (
                                    ' آ· not assigned yet'
                                  )}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      {hostingerDomains.length === 0 && (
                        <p className="px-3 py-3 text-[11px] text-amber-600 dark:text-amber-400">
                          No Hostinger domains synced yet. Sync domains from Hostinger Mailboxes, or create the
                          business now and assign domains later from All Businesses.
                        </p>
                      )}
                      {hostingerDomains.length > 0 &&
                        hostingerDomains.filter((d) => d.domain.includes(domainSearch.trim().toLowerCase())).length === 0 && (
                          <p className="px-3 py-3 text-[11px] text-slate-400">No domains match your search.</p>
                        )}
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Tick the domains this business will use â€” their Hostinger mailboxes will appear in the
                  business panel.
                  {selectedPackage && (selectedPackage.maxDomains || 0) > 0
                    ? ` Package "${selectedPackage.name}" allows ${selectedPackage.maxDomains} domain(s).`
                    : ''}
                </p>
                {selectedPackage &&
                  (selectedPackage.maxDomains || 0) > 0 &&
                  selectedDomains.size > (selectedPackage.maxDomains || 0) && (
                    <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                      Too many domains for this package â€” remove {selectedDomains.size - (selectedPackage.maxDomains || 0)}{' '}
                      or choose another package.
                    </p>
                  )}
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
                    ? `Package selected â€” the package storage (${formatStorage(selectedPackage.storageGB * 1024 * 1024 * 1024)}) will be used instead.`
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

      {/* EDIT BUSINESS DETAILS MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Edit Business Details</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Login email: {editing.email} â€” email changes go through the business&apos;s profile OTP flow.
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

            {/* Compact summary â€” domains/mailboxes/storage/sub-users live
                here now that the table matches the reference columns. */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                    <Globe className="w-3 h-3" /> Domains
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
                    {(editing.domainAssignments || []).length}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                    <Mail className="w-3 h-3" /> Mailboxes
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
                    {editing._count?.emailAccounts || 0}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                    <Users className="w-3 h-3" /> Sub-users
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
                    {editing.subUsersCount || 0}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Subscription</p>
                  <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {editing.currentPackage ? editing.currentPackage.name : 'None'}
                  </p>
                </div>
              </div>
              {(editing.domainAssignments || []).length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {(editing.domainAssignments || []).map((a) => (
                    <span
                      key={a.id}
                      className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold font-mono text-purple-700 dark:text-purple-300"
                    >
                      {a.domain}
                    </span>
                  ))}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span>Business storage</span>
                  <span>
                    {formatStorage(Number(editing.storageUsedBytes || 0))} /{' '}
                    {formatStorage(Number(editing.storageQuotaBytes || 0))}
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                    style={{
                      width: `${Math.min(100, Number(editing.storageQuotaBytes || 0) > 0 ? Math.round((Number(editing.storageUsedBytes || 0) / Number(editing.storageQuotaBytes)) * 100) : 0)}%`
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const b = editing;
                    setEditing(null);
                    onAssignDomains(b);
                  }}
                  className={`${summaryBtn} bg-purple-50 hover:bg-purple-100 dark:bg-purple-600/20 dark:hover:bg-purple-600/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30`}
                >
                  <Globe className="w-3.5 h-3.5" /> Assign Domains
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const b = editing;
                    setEditing(null);
                    onAdjustStorage(b);
                  }}
                  className={`${summaryBtn} bg-sky-50 hover:bg-sky-100 dark:bg-sky-600/20 dark:hover:bg-sky-600/30 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30`}
                >
                  <Sliders className="w-3.5 h-3.5" /> Adjust Storage
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const b = editing;
                    setEditing(null);
                    onResetPassword(b);
                  }}
                  className={`${summaryBtn} bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700`}
                >
                  <KeyRound className="w-3.5 h-3.5" /> Reset Password
                </button>
              </div>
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

      {/* ENTER BUSINESS PANEL CONFIRM */}
      {entering && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-amber-200 dark:border-amber-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                <Eye className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Enter {entering.businessName || entering.name} panel?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You will go into this business&apos;s panel as {entering.name || 'the owner'} ({entering.email})
                  and can do everything there â€” domains, mailboxes, users, packages. A banner will stay on top
                  with a <span className="font-bold">Back to Admin</span> button. The session lasts 2 hours and
                  is recorded in the audit log.
                </p>
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                  Login email and password cannot be changed from inside the panel.
                </p>
                {(entering.status || '').toUpperCase() === 'SUSPENDED' && (
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl px-3 py-2 mt-2">
                    This business is currently deactivated â€” you can still enter to fix things, but the owner
                    cannot sign in until you Activate it.
                  </p>
                )}
              </div>
            </div>
            {enterError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">
                {enterError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEntering(null)}
                disabled={enterBusy}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmEnterPanel}
                disabled={enterBusy}
                className="press px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-bold transition shadow-md shadow-amber-600/25 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                {enterBusy ? 'Entering...' : 'Enter Panel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE BUSINESS CONFIRM */}
      {deleting && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-rose-200 dark:border-rose-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Delete {deleting.businessName || deleting.name}?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  This permanently deletes the business account ({deleting.email}), its sub-users, mailboxes,
                  synced mails, domain assignments, requests and subscriptions. This cannot be undone.
                </p>
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-2">
                  Domains and mailboxes on Hostinger itself will NOT be touched.
                </p>
              </div>
            </div>
            <div>
              <label className={labelClass}>
                Type the business name to confirm: {deleting.businessName || deleting.name}
              </label>
              <input
                type="text"
                value={deleteConfirmName}
                onChange={(e) => setDeleteConfirmName(e.target.value)}
                placeholder={deleting.businessName || deleting.name || ''}
                className={inputClass}
                autoFocus
              />
            </div>
            {deleteError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">
                {deleteError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                disabled={deleteBusy}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={
                  deleteBusy ||
                  deleteConfirmName.trim() !== (deleting.businessName || deleting.name || '').trim()
                }
                className="press px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-bold transition shadow-md shadow-rose-600/25 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleteBusy ? 'Deleting...' : 'Delete Business'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
