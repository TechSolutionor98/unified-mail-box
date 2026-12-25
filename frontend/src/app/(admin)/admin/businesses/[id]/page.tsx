'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Globe,
  KeyRound,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  User,
  Users,
  Menu,
  X
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatStorage } from '@/components/StorageInput';
import { AssignDomainsModal, type CachedHostingerDomain } from '@/components/AssignDomainsModal';
import { AssignPackageModal } from '@/components/AdminSuperSections';
import { AdminBusinessLogs } from '@/components/AdminBusinessLogs';
import { AdminSidebar } from '@/components/AdminSidebar';
import { clientPortalOrigin } from '@/lib/portal-origins';

interface BusinessDetails {
  id: string;
  name?: string | null;
  email: string;
  status?: string;
  isBusiness?: boolean;
  businessName?: string | null;
  ownerPhone?: string | null;
  businessPhone?: string | null;
  businessAddress?: string | null;
  businessCity?: string | null;
  businessCountry?: string | null;
  businessWebsite?: string | null;
  createdBy?: string | null;
  storageQuotaBytes: string;
  storageUsedBytes?: string;
  subUsersCount?: number;
  mailboxesCount?: number;
  createdAt: string;
  lastLoginAt?: string | null;
  domainAssignments?: Array<{ id: string; domain: string; createdAt: string }>;
}

interface BusinessUser {
  id: string;
  name?: string | null;
  email: string;
  status?: string;
  accessLevel?: string | null;
  createdAt: string;
  lastLoginAt?: string | null;
  inviteDeclinedAt?: string | null;
  isOwner?: boolean;
}

interface Subscription {
  id: string;
  status: string;
  couponCode: string | null;
  discountPercent: number | null;
  startedAt: string;
  expiresAt: string | null;
  trialEndsAt: string | null;
  paidVia: string;
  assignedBy: string | null;
  createdAt: string;
  package: {
    id: string;
    name: string;
    storageGB: number;
    price: number;
    currency: string;
    priceInterval: string;
    intervalCount: number;
    trialDays: number;
  };
}

const inputClass =
  'w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition';
const labelClass = 'block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5';
const cardClass =
  'rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 shadow-sm shadow-slate-900/[0.03]';
const greenBtn =
  'press px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white text-xs font-bold shadow-sm shadow-emerald-600/25 transition inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50';

const fmtDate = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) : '-';
const fmtDateTime = (v?: string | null) =>
  v
    ? `${fmtDate(v)} ${new Date(v).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}`
    : '-';

const roleLabel = (u: BusinessUser) => {
  if (u.isOwner) return 'Owner';
  if (u.accessLevel === 'ADMIN') return 'Admin';
  if (u.accessLevel === 'READ_ONLY') return 'Read-only';
  return 'Edit';
};

const statusBadge = (u: BusinessUser) => {
  if (u.status === 'PENDING_INVITE') {
    return u.inviteDeclinedAt
      ? { text: 'Invitation Cancelled', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30' }
      : { text: 'Invitation Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30' };
  }
  if (u.status === 'SUSPENDED' || u.status === 'BANNED') {
    return { text: u.status === 'BANNED' ? 'Banned' : 'Suspended', cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30' };
  }
  return { text: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30' };
};

export default function ViewBusinessPage() {
  const params = useParams();
  const businessId = String(params?.id || '');
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [business, setBusiness] = useState<BusinessDetails | null>(null);
  const [subUsers, setSubUsers] = useState<BusinessUser[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    businessName: '', name: '', ownerPhone: '', businessPhone: '',
    businessAddress: '', businessCity: '', businessCountry: '', businessWebsite: ''
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [assignPackageOpen, setAssignPackageOpen] = useState(false);
  const [assignDomainsOpen, setAssignDomainsOpen] = useState(false);
  const [hostingerDomains, setHostingerDomains] = useState<CachedHostingerDomain[]>([]);
  const [domainUserCounts, setDomainUserCounts] = useState<Record<string, number>>({});

  const [resetFor, setResetFor] = useState<BusinessUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const [loginAs, setLoginAs] = useState<BusinessUser | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const fetchDetails = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/admin/businesses/${businessId}/details`);
      if (res.data?.success) {
        setBusiness(res.data.data.business);
        setSubUsers(res.data.data.subUsers || []);
        setSubscriptions(res.data.data.subscriptions || []);
        setLoadError(null);
      }
    } catch (err: any) {
      setLoadError(err.response?.data?.error || 'Failed to load business details');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
      router.push('/admin/login');
      return;
    }
    fetchDetails();
  }, [user, authLoading, router, fetchDetails]);

  const allUsers: BusinessUser[] = useMemo(() => {
    if (!business) return [];
    return [
      {
        id: business.id,
        name: business.name,
        email: business.email,
        status: business.status,
        createdAt: business.createdAt,
        lastLoginAt: business.lastLoginAt,
        isOwner: true
      },
      ...subUsers
    ];
  }, [business, subUsers]);

  const filteredUsers = allUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.name || '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      roleLabel(u).toLowerCase().includes(q)
    );
  });

  const displayName = business?.businessName || business?.name || 'Business';
  const currentSub = subscriptions.find((s) => s.status === 'ACTIVE') || null;
  const address = [business?.businessAddress, business?.businessCity, business?.businessCountry]
    .filter(Boolean)
    .join(', ');

  const openEdit = () => {
    if (!business) return;
    setEditError(null);
    setEditForm({
      businessName: business.businessName || '',
      name: business.name || '',
      ownerPhone: business.ownerPhone || '',
      businessPhone: business.businessPhone || '',
      businessAddress: business.businessAddress || '',
      businessCity: business.businessCity || '',
      businessCountry: business.businessCountry || '',
      businessWebsite: business.businessWebsite || ''
    });
    setEditing(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await api.patch(`/admin/businesses/${businessId}`, {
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
      setEditing(false);
      await fetchDetails();
    } catch (err: any) {
      setEditError(err.response?.data?.error || 'Failed to update the business');
    } finally {
      setSavingEdit(false);
    }
  };

  const openAssignDomains = async () => {
    setAssignDomainsOpen(true);
    api
      .get('/admin/hostinger/domains')
      .then((res) => setHostingerDomains(res.data?.data?.domains || []))
      .catch(() => setHostingerDomains([]));
    api
      .get('/admin/businesses')
      .then((res) => {
        const counts: Record<string, number> = {};
        (res.data?.data || []).forEach((b: any) =>
          (b.domainAssignments || []).forEach((a: any) => {
            counts[a.domain] = (counts[a.domain] || 0) + 1;
          })
        );
        setDomainUserCounts(counts);
      })
      .catch(() => setDomainUserCounts({}));
  };

  const confirmResetPassword = async () => {
    if (!resetFor || resetBusy) return;
    if (resetPassword.length < 8) {
      setResetError('Password must be at least 8 characters');
      return;
    }
    setResetBusy(true);
    setResetError(null);
    try {
      const res = await api.post(`/admin/users/${resetFor.id}/reset-password`, { password: resetPassword });
      showToast('success', res.data?.message || `Password reset for ${resetFor.email}`);
      setResetFor(null);
      setResetPassword('');
    } catch (err: any) {
      setResetError(err.response?.data?.error || 'Failed to reset password');
    } finally {
      setResetBusy(false);
    }
  };

  const confirmLoginAs = async () => {
    if (!loginAs || loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const res = await api.post(`/admin/businesses/${businessId}/users/${loginAs.id}/impersonate`);
      const { handoffCode } = res.data.data;
      // Live: admin and client portal are different subdomains and the
      // session token lives in per-origin localStorage, so /dashboard
      // here would bounce back to /admin. Hop to the portal origin with
      // the 60s single-use handoff code; /impersonate exchanges it and
      // lands on /dashboard there. Locally this is the same origin.
      window.location.href = `${clientPortalOrigin()}/impersonate?code=${encodeURIComponent(handoffCode)}`;
    } catch (err: any) {
      setLoginError(err.response?.data?.error || 'Failed to login as this user');
      setLoginBusy(false);
    }
  };

  const exportUsersCsv = () => {
    const rows = [
      ['Username', 'Name', 'Role', 'Email', 'Status'],
      ...filteredUsers.map((u) => [
        u.email.split('@')[0],
        u.name || '',
        roleLabel(u),
        u.email,
        statusBadge(u).text
      ])
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${displayName.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-users.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-[#070a13]">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="ambient-mesh h-screen h-[100dvh] bg-slate-100 dark:bg-[#070a13] text-slate-800 dark:text-slate-100 flex relative overflow-hidden">
      <AdminSidebar activeTab="businesses" open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 min-w-0 overflow-y-auto">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-4 py-2.5 rounded-xl shadow-2xl text-xs font-bold text-white bg-slate-900 dark:bg-slate-800 border border-white/10 max-w-[92vw] text-center">
          {toast.message}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
            <Link
              href="/admin?tab=businesses"
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All Businesses
            </Link>
            <h1 className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
              View Business <span className="text-indigo-600 dark:text-indigo-400">{displayName}</span>
            </h1>
            </div>
          </div>
          {business && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={openEdit} className={greenBtn}>
                <Pencil className="w-3.5 h-3.5" /> Edit Details
              </button>
              <button type="button" onClick={() => setAssignPackageOpen(true)} className={greenBtn}>
                <Package className="w-3.5 h-3.5" /> Assign Package
              </button>
              <button type="button" onClick={openAssignDomains} className={greenBtn}>
                <Globe className="w-3.5 h-3.5" /> Assign Domains
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginError(null);
                  setLoginAs(allUsers[0] || null);
                }}
                className="press px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-bold shadow-sm transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" /> Login as Business
              </button>
            </div>
          )}
        </div>

        {loadError || !business ? (
          <div className={`${cardClass} p-10 text-center`}>
            <Building2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
              {loadError || 'Business not found'}
            </p>
            <Link href="/admin?tab=businesses" className="mt-2 inline-block text-xs font-bold text-indigo-600 hover:underline">
              Back to All Businesses
            </Link>
          </div>
        ) : (
          <>
            {/* Business info cards */}
            <section className={`${cardClass} p-5`}>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Building2 className="w-4 h-4 text-indigo-500" /> {displayName}
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Business Name</span><span className="font-bold text-slate-900 dark:text-white">{business.businessName || '-'}</span></p>
                  {currentSub && (
                    <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Currency</span><span className="font-bold text-slate-900 dark:text-white">{currentSub.package.currency}</span></p>
                  )}
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Website</span><span className="font-bold text-slate-900 dark:text-white break-all">{business.businessWebsite || '-'}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Registered On</span><span className="font-bold text-slate-900 dark:text-white">{fmtDateTime(business.createdAt)}</span></p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <p>
                    <span className="font-extrabold text-slate-500 dark:text-slate-400 block">Status</span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold text-white ${business.status === 'SUSPENDED' || business.status === 'BANNED' ? 'bg-gradient-to-r from-rose-500 to-red-600' : 'bg-gradient-to-r from-emerald-500 to-green-600'}`}>
                      <CheckCircle2 className="w-3 h-3" /> {business.status === 'SUSPENDED' ? 'Suspended' : business.status === 'BANNED' ? 'Banned' : 'Active'}
                    </span>
                  </p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Created By</span><span className="font-bold text-slate-900 dark:text-white">{business.createdBy || '-'}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Storage</span><span className="font-bold text-slate-900 dark:text-white">{formatStorage(business.storageUsedBytes)} used of {formatStorage(business.storageQuotaBytes)}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 block">Mailboxes / Users</span><span className="font-bold text-slate-900 dark:text-white">{business.mailboxesCount ?? 0} mailboxes · {allUsers.length} users</span></p>
                </div>
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 flex items-center gap-1"><User className="w-3.5 h-3.5" /> Owner</span><span className="font-bold text-slate-900 dark:text-white">{business.name || '-'}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> Email</span><span className="font-bold text-slate-900 dark:text-white break-all">{business.email}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> Mobile</span><span className="font-bold text-slate-900 dark:text-white">{business.ownerPhone || business.businessPhone || '-'}</span></p>
                  <p><span className="font-extrabold text-slate-500 dark:text-slate-400 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Address</span><span className="font-bold text-slate-900 dark:text-white">{address || '-'}</span></p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">Domains:</span>
                {(business.domainAssignments || []).length === 0 ? (
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">No domain assigned yet</span>
                ) : (
                  (business.domainAssignments || []).map((d) => (
                    <span key={d.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-500/20">
                      <Globe className="w-3 h-3" /> {d.domain}
                    </span>
                  ))
                )}
              </div>
            </section>

            {/* Package subscription details */}
            <section className={`${cardClass} p-5`}>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Package className="w-4 h-4 text-indigo-500" /> Package Subscription Details
              </h2>
              {subscriptions.length === 0 ? (
                <p className="mt-4 text-xs font-bold text-slate-400">
                  No package subscription yet — use Assign Package above.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wide">
                        <th className="py-2.5 px-3 font-extrabold">Package Name</th>
                        <th className="py-2.5 px-3 font-extrabold">Start Date</th>
                        <th className="py-2.5 px-3 font-extrabold">Trial End Date</th>
                        <th className="py-2.5 px-3 font-extrabold">End Date</th>
                        <th className="py-2.5 px-3 font-extrabold">Paid Via</th>
                        <th className="py-2.5 px-3 font-extrabold">Status</th>
                        <th className="py-2.5 px-3 font-extrabold">Created At</th>
                        <th className="py-2.5 px-3 font-extrabold">Created By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {subscriptions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                          <td className="py-3 px-3">
                            <span className="font-extrabold text-slate-900 dark:text-white">{sub.package.name}</span>
                            <span className="block text-[11px] text-slate-400">
                              {sub.package.price > 0
                                ? `${sub.package.currency} ${Number(sub.package.price).toLocaleString()} / ${sub.package.intervalCount} ${sub.package.priceInterval}`
                                : 'Free'}{' '}
                              · {sub.package.storageGB} GB
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{fmtDate(sub.startedAt)}</td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{fmtDate(sub.trialEndsAt)}</td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{sub.expiresAt ? fmtDate(sub.expiresAt) : 'No expiry'}</td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{sub.paidVia}</td>
                          <td className="py-3 px-3">
                            <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-extrabold ${sub.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                              {sub.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{fmtDateTime(sub.createdAt)}</td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{sub.assignedBy || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* All users */}
            <section className={`${cardClass} p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                  <Users className="w-4 h-4 text-indigo-500" /> All Users
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-400">
                    Showing {filteredUsers.length} of {allUsers.length} entries
                  </span>
                  <button type="button" onClick={exportUsersCsv} className={greenBtn}>
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search ..."
                      className="w-52 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder:font-normal focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition"
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[1080px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wide">
                      <th className="py-2.5 px-3 font-extrabold">Username</th>
                      <th className="py-2.5 px-3 font-extrabold">Name</th>
                      <th className="py-2.5 px-3 font-extrabold">Role</th>
                      <th className="py-2.5 px-3 font-extrabold">Email</th>
                      <th className="py-2.5 px-3 font-extrabold">Status</th>
                      <th className="py-2.5 px-3 font-extrabold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs font-bold text-slate-400">
                          No users match your search.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const badge = statusBadge(u);
                        const pending = u.status === 'PENDING_INVITE';
                        return (
                          <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition align-middle">
                            <td className="py-3 px-3 font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{u.email.split('@')[0]}</td>
                            <td className="py-3 px-3 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">{u.name || '-'}</td>
                            <td className="py-3 px-3">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold border whitespace-nowrap ${u.isOwner ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30' : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}`}>
                                <ShieldCheck className="w-3 h-3" /> {roleLabel(u)}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">{u.email}</td>
                            <td className="py-3 px-3">
                              <span className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-extrabold border whitespace-nowrap ${badge.cls}`}>{badge.text}</span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-nowrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetError(null);
                                    setResetPassword('');
                                    setResetFor(u);
                                  }}
                                  className={greenBtn}
                                >
                                  <KeyRound className="w-3.5 h-3.5" /> Update Password
                                </button>
                                <button
                                  type="button"
                                  disabled={pending}
                                  title={pending ? 'Invitation not accepted yet — login as is not available' : `Login as ${u.name || u.email}`}
                                  onClick={() => {
                                    setLoginError(null);
                                    setLoginAs(u);
                                  }}
                                  className={`${greenBtn} disabled:opacity-40`}
                                >
                                  <Eye className="w-3.5 h-3.5" /> Login as {u.name || u.email.split('@')[0]}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Clock className="w-3.5 h-3.5" /> Login as opens that user&apos;s panel for 2 hours with a Back to Admin banner; it is recorded in the audit log.
              </p>
            </section>

            {/* Activity logs */}
            <section className={`${cardClass} p-5`}>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white mb-4">
                <ScrollText className="w-4 h-4 text-indigo-500" /> Activity Logs
              </h2>
              <AdminBusinessLogs businessId={params.id as string} />
            </section>
          </>
        )}
      </div>

      {/* EDIT DETAILS MODAL */}
      {editing && business && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <form onSubmit={saveEdit} className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Edit Details — {displayName}</h3>
              <button type="button" onClick={() => setEditing(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={labelClass}>Business Name</label><input value={editForm.businessName} onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>Owner Name</label><input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>Owner Mobile</label><input value={editForm.ownerPhone} onChange={(e) => setEditForm({ ...editForm, ownerPhone: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>Business Contact Numbers</label><input value={editForm.businessPhone} onChange={(e) => setEditForm({ ...editForm, businessPhone: e.target.value })} className={inputClass} /></div>
              <div className="sm:col-span-2"><label className={labelClass}>Address</label><input value={editForm.businessAddress} onChange={(e) => setEditForm({ ...editForm, businessAddress: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>City</label><input value={editForm.businessCity} onChange={(e) => setEditForm({ ...editForm, businessCity: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>Country</label><input value={editForm.businessCountry} onChange={(e) => setEditForm({ ...editForm, businessCountry: e.target.value })} className={inputClass} /></div>
              <div className="sm:col-span-2"><label className={labelClass}>Website</label><input value={editForm.businessWebsite} onChange={(e) => setEditForm({ ...editForm, businessWebsite: e.target.value })} className={inputClass} /></div>
            </div>
            {editError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{editError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} disabled={savingEdit} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={savingEdit} className={greenBtn}>{savingEdit ? 'Saving...' : 'Save Details'}</button>
            </div>
          </form>
        </div>
      )}

      {/* UPDATE PASSWORD MODAL */}
      {resetFor && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Update Password — {resetFor.name || resetFor.email}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              New password for {resetFor.email}. Their current sessions will be signed out.
            </p>
            <div>
              <label className={labelClass}>New Password (min 8 characters)</label>
              <input
                type="text"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Type the new password"
                className={inputClass}
              />
            </div>
            {resetError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{resetError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setResetFor(null)} disabled={resetBusy} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 disabled:opacity-50">Cancel</button>
              <button type="button" onClick={confirmResetPassword} disabled={resetBusy} className={greenBtn}>
                <KeyRound className="w-3.5 h-3.5" /> {resetBusy ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LOGIN AS CONFIRM */}
      {loginAs && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-amber-200 dark:border-amber-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-pop">
            <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
              Login as {loginAs.name || loginAs.email}?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You will go into this user&apos;s panel ({loginAs.email}) as {roleLabel(loginAs)}. A banner will
              stay on top with a <span className="font-bold">Back to Admin</span> button. The session lasts 2
              hours and is recorded in the audit log. Login email and password cannot be changed from inside
              the panel.
            </p>
            {loginError && (
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{loginError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setLoginAs(null)} disabled={loginBusy} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 disabled:opacity-50">Cancel</button>
              <button
                type="button"
                onClick={confirmLoginAs}
                disabled={loginBusy}
                className="press px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-bold transition shadow-md shadow-amber-600/25 disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" /> {loginBusy ? 'Entering...' : 'Enter Panel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {business && (
        <>
          <AssignPackageModal
            user={assignPackageOpen ? { id: business.id, name: business.name, businessName: business.businessName, email: business.email } : null}
            onClose={() => setAssignPackageOpen(false)}
            onAssigned={fetchDetails}
            showToast={showToast}
          />
          <AssignDomainsModal
            isOpen={assignDomainsOpen}
            onClose={() => setAssignDomainsOpen(false)}
            user={{
              id: business.id,
              name: business.name,
              email: business.email,
              domains: (business.domainAssignments || []).map((d) => d.domain)
            }}
            hostingerDomains={hostingerDomains}
            domainUserCounts={domainUserCounts}
            onSaved={(message) => {
              showToast('success', message);
              fetchDetails();
            }}
          />
        </>
      )}
          </div>
    </div>
  );
}
