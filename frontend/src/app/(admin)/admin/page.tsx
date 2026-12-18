'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Users,
  ArrowLeft,
  LogOut,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Server,
  Database,
  RefreshCw,
  Sun,
  Moon,
  Sparkles,
  Check,
  Sliders,
  HardDrive,
  Search,
  Filter,
  ArrowUpRight,
  XCircle,
  FileText,
  ExternalLink,
  Globe,
  Bell,
  Menu,
  X,
  UserPlus,
  KeyRound,
  UsersRound,
  Package as PackageIcon,
  Ban
} from 'lucide-react';
import { api } from '@/lib/api';
import { AdminHostingerMailboxes } from '@/components/AdminHostingerMailboxes';
import { AdminDomainRequests } from '@/components/AdminDomainRequests';
import { AssignDomainsModal, type CachedHostingerDomain } from '@/components/AssignDomainsModal';
import {
  PackagesSection,
  SubscriptionsSection,
  CouponsSection,
  CommunicatorSection,
  AssignPackageModal
} from '@/components/AdminSuperSections';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';

interface UserItem {
  id: string;
  name?: string | null;
  email: string;
  role: string;
  status?: string;
  parentId?: string | null;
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

export default function AdminPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // Active Admin Sub-tab
  const [activeTab, setActiveTab] = useState<'domainRequests' | 'mailboxes' | 'users' | 'system' | 'hostinger' | 'subscriptions' | 'packages' | 'coupons' | 'communicator'>('domainRequests');
  const [pendingDomainRequests, setPendingDomainRequests] = useState(0);
  // Mobile sidebar drawer
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Hostinger Cloud Integration State
  const [hostingerConfig, setHostingerConfig] = useState<any>(null);
  const [hostingerApiTokenInput, setHostingerApiTokenInput] = useState('');
  const [hostingerOrderIdInput, setHostingerOrderIdInput] = useState('');
  const [hostingerAutoProvision, setHostingerAutoProvision] = useState(true);
  const [hostingerAutoPrune, setHostingerAutoPrune] = useState(true);
  const [loadingHostinger, setLoadingHostinger] = useState(false);
  const [savingHostinger, setSavingHostinger] = useState(false);
  const [testingHostinger, setTestingHostinger] = useState(false);
  const [hostingerTestResult, setHostingerTestResult] = useState<any>(null);

  // User Management State
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [newUserStorageGB, setNewUserStorageGB] = useState(10);
  const [updatingUserStorage, setUpdatingUserStorage] = useState(false);

  // Add user (admin creates a client-portal account, domains optional)
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '' });
  const [newUserDomains, setNewUserDomains] = useState<string[]>([]);
  const [creatingUser, setCreatingUser] = useState(false);
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Admin password reset
  const [resetUser, setResetUser] = useState<UserItem | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Domain assignment state
  const [hostingerDomains, setHostingerDomains] = useState<{ syncedAt: string | null; domains: CachedHostingerDomain[] }>({
    syncedAt: null,
    domains: []
  });
  const [syncingDomains, setSyncingDomains] = useState(false);
  const [domainsUser, setDomainsUser] = useState<UserItem | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [packageUser, setPackageUser] = useState<UserItem | null>(null);

  // General Notification
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Live Admin Notifications (Bell + Dropdown)
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showNotifMenu, setShowNotifMenu] = useState(false);

  // Health Status
  const [healthStatus, setHealthStatus] = useState<string>('Checking...');
  const [auditPermission, setAuditPermission] = useState<boolean | null>(null);

  const fetchNotifications = async () => {
    try {
      const res = await api.get('/admin/notifications');
      if (res.data?.success) {
        setNotifications(res.data.data.notifications || []);
        setUnreadNotifications(res.data.data.unreadCount || 0);
        if (typeof res.data.data.pendingDomainRequests === 'number') {
          setPendingDomainRequests(res.data.data.pendingDomainRequests);
        }
      }
    } catch { }
  };

  useEffect(() => {
    if (!authLoading) {
      if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
        router.push('/admin/login');
        return;
      }
      // Deep link from the client portal (sidebar / profile dropdown):
      // /admin?tab=users opens User Management directly.
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'users' || tabParam === 'mailboxes' || tabParam === 'hostinger' || tabParam === 'system' || tabParam === 'domainRequests' || tabParam === 'subscriptions' || tabParam === 'packages' || tabParam === 'coupons' || tabParam === 'communicator') {
        setActiveTab(tabParam);
      }
      fetchUsers();
      fetchHostingerDomains();
      fetchNotifications();
      checkAdminAccess();
      fetchHostingerConfig();

      const interval = setInterval(() => {
        fetchNotifications();
      }, 15000);
      return () => clearInterval(interval);
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (activeTab === 'hostinger') {
      fetchHostingerConfig();
    }
  }, [activeTab]);

  const fetchHostingerConfig = async () => {
    setLoadingHostinger(true);
    try {
      const res = await api.get('/hostinger/config');
      if (res.data?.success) {
        setHostingerConfig(res.data.data);
        setHostingerAutoProvision(res.data.data.autoProvision ?? true);
        setHostingerAutoPrune(res.data.data.autoPruneHostinger ?? true);
        setHostingerOrderIdInput(res.data.data.hostingOrderId ? String(res.data.data.hostingOrderId) : '');
        // The backend never returns the raw token; leave the input empty so the saved token is kept.
        setHostingerApiTokenInput('');
      }
    } catch { }
    finally {
      setLoadingHostinger(false);
    }
  };

  const handleSaveHostingerConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHostinger(true);
    try {
      const newToken = hostingerApiTokenInput.trim();
      const res = await api.put('/hostinger/config', {
        ...(newToken ? { apiToken: newToken } : {}),
        hostingOrderId: hostingerOrderIdInput.trim(),
        autoProvision: hostingerAutoProvision,
        autoPruneHostinger: hostingerAutoPrune
      });
      if (res.data?.success) {
        setToast({ type: 'success', message: 'Hostinger Cloud settings updated successfully!' });
        await fetchHostingerConfig();
      }
    } catch (err: any) {
      setToast({ type: 'error', message: err.response?.data?.error || 'Failed to update Hostinger settings' });
    } finally {
      setSavingHostinger(false);
      setTimeout(() => setToast(null), 4000);
    }
  };

  const handleTestHostinger = async () => {
    setTestingHostinger(true);
    setHostingerTestResult(null);
    try {
      const res = await api.post('/hostinger/test-connection', {
        apiToken: hostingerApiTokenInput.trim()
      });
      setHostingerTestResult(res.data?.data);
    } catch (err: any) {
      setHostingerTestResult({ connected: false, message: err.message });
    } finally {
      setTestingHostinger(false);
    }
  };

  const checkAdminAccess = async () => {
    try {
      const res = await api.get('/admin/health');
      setHealthStatus(res.data?.message || 'Admin Status OK');
    } catch (err: any) {
      setHealthStatus(err.response?.data?.error || 'Access Denied');
    }
    try {
      const statsRes = await api.get('/admin/stats');
      setAuditPermission(statsRes.data?.success === true);
    } catch {
      setAuditPermission(false);
    }
  };

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchHostingerDomains = async () => {
    try {
      const res = await api.get('/admin/hostinger/domains');
      if (res.data?.success) setHostingerDomains(res.data.data);
    } catch (err) {
      console.error('Failed to load synced Hostinger domains:', err);
    }
  };

  const handleSyncDomains = async () => {
    setSyncingDomains(true);
    try {
      const res = await api.post('/admin/hostinger/sync-domains');
      if (res.data?.success) {
        setHostingerDomains(res.data.data);
        showToast('success', res.data.message || 'Domains synced from Hostinger');
        fetchUsers();
      }
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to sync domains from Hostinger');
    } finally {
      setSyncingDomains(false);
    }
  };

  const removeUserDomain = async (u: UserItem, domain: string) => {
    const remaining = (u.domainAssignments || []).map((a) => a.domain).filter((d) => d !== domain);
    try {
      const res = await api.put(`/admin/users/${u.id}/domains`, { domains: remaining });
      showToast('success', res.data?.message || `${domain} removed from ${u.email}`);
      fetchUsers();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to remove domain');
    }
  };

  const fetchUsers = async () => {
    try {
      setLoadingUsers(true);
      const res = await api.get('/admin/users');
      if (res.data?.success) {
        setUsersList(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const toGB = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return 0;
    const num = Number(bytesStr);
    return Number((num / (1024 * 1024 * 1024)).toFixed(2));
  };

  // Update User Storage Quota
  const handleSaveUserStorage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setUpdatingUserStorage(true);
    setToast(null);

    try {
      const bytes = Math.round(newUserStorageGB * 1024 * 1024 * 1024);
      const res = await api.patch(`/admin/users/${editingUser.id}/storage`, {
        storageQuotaBytes: bytes
      });

      if (res.data?.success) {
        setToast({
          type: 'success',
          message: `Storage for ${editingUser.email} updated to ${newUserStorageGB} GB!`
        });
        setEditingUser(null);
        await fetchUsers();
      }
    } catch (err: any) {
      setToast({
        type: 'error',
        message: err.response?.data?.error || 'Failed to update user storage'
      });
    } finally {
      setUpdatingUserStorage(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setAddUserError(null);
    try {
      const res = await api.post('/admin/users', {
        name: newUser.name.trim(),
        email: newUser.email.trim(),
        password: newUser.password,
        domains: newUserDomains
      });
      showToast('success', res.data?.message || `User ${newUser.email} created`);
      setShowAddUser(false);
      setNewUser({ name: '', email: '', password: '' });
      setNewUserDomains([]);
      await fetchUsers();
    } catch (err: any) {
      setAddUserError(err.response?.data?.error || 'Failed to create the user');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setResettingPassword(true);
    setResetError(null);
    try {
      const res = await api.post(`/admin/users/${resetUser.id}/reset-password`, { password: resetPassword });
      showToast('success', res.data?.message || `Password reset for ${resetUser.email}`);
      setResetUser(null);
      setResetPassword('');
    } catch (err: any) {
      setResetError(err.response?.data?.error || 'Failed to reset the password');
    } finally {
      setResettingPassword(false);
    }
  };

  const toggleUserStatus = async (u: UserItem) => {
    const disabling = u.status !== 'SUSPENDED';
    if (
      !window.confirm(
        disabling
          ? `Disable ${u.email}? They will be signed out and cannot sign in until you enable them again. Their mailboxes and data stay untouched.`
          : `Enable ${u.email}? They will be able to sign in again.`
      )
    )
      return;
    try {
      const res = await api.patch(`/admin/users/${u.id}/status`, { status: disabling ? 'SUSPENDED' : 'ACTIVE' });
      showToast('success', res.data?.message || 'User status updated');
      await fetchUsers();
    } catch (err: any) {
      showToast('error', err.response?.data?.error || 'Failed to update user status');
    }
  };

  const handleAdminLogout = async () => {
    await logout();
    router.push('/admin/login');
  };

  // Users tab: search by name, email or assigned domain
  const filteredUsers = usersList.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      (u.name || '').toLowerCase().includes(q) ||
      (u.domainAssignments || []).some((a) => a.domain.includes(q))
    );
  });

  // How many users each domain is assigned to (a domain can belong to many users)
  const domainUserCounts = usersList.reduce<Record<string, number>>((acc, u) => {
    (u.domainAssignments || []).forEach((a) => {
      acc[a.domain] = (acc[a.domain] || 0) + 1;
    });
    return acc;
  }, {});
  // Sidebar / top-bar titles for the current section
  const tabMeta = {
    domainRequests: { title: 'Domain Requests', subtitle: 'Approve new business domains' },
    mailboxes: { title: 'Hostinger Mailboxes', subtitle: 'Synced mailboxes and domain assignments' },
    users: { title: 'All Users', subtitle: 'Users, packages, storage quotas and domain assignments' },
    subscriptions: { title: 'Package Subscription', subtitle: 'Who has which package and when it expires' },
    packages: { title: 'Packages', subtitle: 'Storage plans you can assign to users' },
    coupons: { title: 'Coupons', subtitle: 'Discount codes for package assignment' },
    communicator: { title: 'Communicator', subtitle: 'Announcement email to users' },
    system: { title: 'Health & Access', subtitle: 'Role, health and audit permissions' },
    hostinger: { title: 'Hostinger Integration', subtitle: 'API token and auto-provisioning' }
  } as const;

  if (authLoading || (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN'))) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#070a13] flex flex-col items-center justify-center text-slate-500 gap-3">
        <Shield className="w-8 h-8 text-amber-500 animate-pulse" />
        <p className="text-xs font-mono font-bold">Verifying administrative security clearance...</p>
      </div>
    );
  }

  return (
    <div className="animate-page-fade min-h-screen bg-slate-50 dark:bg-[#070a13] text-slate-900 dark:text-slate-100 flex relative overflow-hidden transition-colors duration-200">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — same pattern as the webmail sidebar in inbox */}
      <aside
        className={`fixed md:relative z-50 inset-y-0 left-0 w-64 bg-white dark:bg-[#0c121e] border-r border-slate-200 dark:border-slate-800/80 flex flex-col shrink-0 shadow-sm transition-transform duration-200 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}
      >
        {/* Brand */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <p className="font-extrabold text-sm text-slate-900 dark:text-white tracking-tight leading-none">
                Unified Mail Box
              </p>
              <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold tracking-wide uppercase mt-1">
                Super Admin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 pb-1.5">Requests</p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => { setActiveTab('domainRequests'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${activeTab === 'domainRequests'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
              >
                <span className="flex items-center gap-2.5">
                  <Globe className={`w-4 h-4 ${activeTab === 'domainRequests' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Domain Requests</span>
                </span>
                {pendingDomainRequests > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === 'domainRequests' ? 'bg-white/20 text-white' : 'bg-red-500 text-white'}`}>
                    {pendingDomainRequests}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 pb-1.5">Management</p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => { setActiveTab('mailboxes'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${activeTab === 'mailboxes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
              >
                <span className="flex items-center gap-2.5">
                  <Server className={`w-4 h-4 ${activeTab === 'mailboxes' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Hostinger Mailboxes</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('users'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${activeTab === 'users'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
              >
                <span className="flex items-center gap-2.5">
                  <Users className={`w-4 h-4 ${activeTab === 'users' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Users &amp; Storage</span>
                </span>
                {usersList.length > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === 'users' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                    {usersList.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 pb-1.5">System</p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => { setActiveTab('hostinger'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${activeTab === 'hostinger'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
              >
                <span className="flex items-center gap-2.5">
                  <Globe className={`w-4 h-4 ${activeTab === 'hostinger' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Hostinger Integration</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('system'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${activeTab === 'system'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                  }`}
              >
                <span className="flex items-center gap-2.5">
                  <Shield className={`w-4 h-4 ${activeTab === 'system' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Health &amp; Access</span>
                </span>
              </button>
            </div>
          </div>
        </nav>

        {/* Sidebar footer: account + links */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 px-2 py-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
            <div className="overflow-hidden">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.email}</p>
              <p className="text-[10px] text-slate-400 font-bold uppercase">{user.role}</p>
            </div>
          </div>
          {/* <Link
            href="/dashboard"
            className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Client Dashboard
          </Link> */}
          <button
            onClick={handleAdminLogout}
            className="w-full px-3 py-2 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition flex items-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Header */}
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] px-4 md:px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm md:text-base text-slate-900 dark:text-white tracking-tight leading-none truncate">
                {tabMeta[activeTab].title}
              </h1>
              <p className="text-[11px] text-slate-400 mt-1 truncate">
                {tabMeta[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Admin Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifMenu(!showNotifMenu)}
                title="Domain Request Notifications"
                className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition shadow-sm"
              >
                <Bell className={`w-4 h-4 ${unreadNotifications > 0 ? 'text-amber-500' : ''}`} />
                {(unreadNotifications > 0 || pendingDomainRequests > 0) && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow">
                    {unreadNotifications > 0 ? unreadNotifications : pendingDomainRequests}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#090d16]">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-amber-500" />
                      Admin Notifications ({unreadNotifications} unread)
                    </span>
                    {unreadNotifications > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.post('/admin/notifications/read-all').catch(() => { });
                          setUnreadNotifications(0);
                          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                        }}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400">
                        No domain request notifications yet.
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            setShowNotifMenu(false);
                            setActiveTab('domainRequests');
                            if (!n.isRead) {
                              await api.post(`/admin/notifications/${n.id}/read`).catch(() => { });
                              fetchNotifications();
                            }
                          }}
                          className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition space-y-1 ${!n.isRead ? 'bg-amber-50/60 dark:bg-amber-500/5' : ''
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {n.title}
                            </span>
                            {!n.isRead && (
                              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {n.message}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                            <span>{new Date(n.createdAt).toLocaleString()}</span>
                            <span className={n.emailSent ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-amber-600 dark:text-amber-400'}>
                              {n.emailSent ? `✉ Emailed` : 'In-App Alert'}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle Button */}
            <button
              onClick={toggleTheme}
              title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5 text-indigo-600" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
            </button>

          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full p-6 md:p-8 space-y-6">
          {/* Superadmin top bar (client reference layout) */}
          <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm px-4 py-3 overflow-x-auto">
            <div className="flex items-center gap-5 min-w-max">
              <span className="flex items-center gap-2 text-sm font-extrabold text-slate-500 dark:text-slate-400">
                <UsersRound className="w-5 h-5" /> Superadmin
              </span>
              {(
                [
                  { tab: 'users', label: 'All Users' },
                  { tab: 'subscriptions', label: 'Package Subscription' },
                  { tab: 'packages', label: 'Packages' },
                  { tab: 'coupons', label: 'Coupons' },
                  { tab: 'system', label: 'Super Admin Settings' },
                  { tab: 'communicator', label: 'Communicator' }
                ] as const
              ).map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => setActiveTab(item.tab)}
                  className={`text-sm whitespace-nowrap transition ${
                    activeTab === item.tab
                      ? 'font-extrabold text-slate-900 dark:text-white'
                      : 'font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <AssignDomainsModal
            isOpen={Boolean(domainsUser)}
            onClose={() => setDomainsUser(null)}
            user={
              domainsUser
                ? {
                  id: domainsUser.id,
                  name: domainsUser.name,
                  email: domainsUser.email,
                  domains: (domainsUser.domainAssignments || []).map((a) => a.domain)
                }
                : null
            }
            hostingerDomains={hostingerDomains.domains}
            domainUserCounts={domainUserCounts}
            onSaved={(message) => {
              showToast('success', message);
              fetchUsers();
            }}
          />

          <AssignPackageModal
            user={packageUser}
            onClose={() => setPackageUser(null)}
            onAssigned={fetchUsers}
            showToast={showToast}
          />

          {/* Toast Alert */}
          {toast && (
            <div
              className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] animate-pop w-[min(92vw,560px)] p-4 rounded-2xl border text-xs flex items-center justify-between shadow-2xl ${toast.type === 'success'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : 'bg-rose-600 border-rose-500 text-white'
                }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-white shrink-0" /> : <AlertTriangle className="w-5 h-5 text-white shrink-0" />}
                <span className="font-bold">{toast.message}</span>
              </div>
              <button onClick={() => setToast(null)} className="font-bold text-white/80 hover:text-white shrink-0">
                &times;
              </button>
            </div>
          )}

          {/* Live New Domain Request Banner */}
          {pendingDomainRequests > 0 && activeTab !== 'domainRequests' && (
            <button
              type="button"
              onClick={() => setActiveTab('domainRequests')}
              className="w-full p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-left flex items-center justify-between gap-3 hover:shadow-md transition"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 animate-bounce" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {pendingDomainRequests} New Domain Request{pendingDomainRequests === 1 ? '' : 's'} Pending Approval
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    A client requested to add a new domain for business email. Click to review, add in Hostinger, and approve.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold shrink-0">
                Review Now &rarr;
              </span>
            </button>
          )}

          {/* TAB: NEW DOMAIN REQUESTS FROM USERS */}
          {activeTab === 'domainRequests' && (
            <AdminDomainRequests
              onPendingCountChange={(n) => {
                setPendingDomainRequests(n);
                fetchUsers();
              }}
            />
          )}

          {/* TAB: HOSTINGER MAILBOXES & DOMAIN ASSIGNMENTS */}
          {activeTab === 'mailboxes' && <AdminHostingerMailboxes />}

          {/* TAB 2: USER STORAGE MANAGEMENT */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    Registered Users, Domains &amp; Storage Quotas
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Assign business domains to users (one domain can go to many users) and manage storage (default 10 GB).
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    {hostingerDomains.syncedAt
                      ? `${hostingerDomains.domains.length} Hostinger domains · last synced ${new Date(hostingerDomains.syncedAt).toLocaleString()}`
                      : 'Hostinger domains not synced yet'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search user or domain…"
                      className="w-52 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <button
                    onClick={() => { setShowAddUser(true); setAddUserError(null); }}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    title="Create a client-portal user and assign domains"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add User
                  </button>
                  <button
                    onClick={handleSyncDomains}
                    disabled={syncingDomains}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    title="Fetch all email domains from your Hostinger account"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingDomains ? 'animate-spin' : ''}`} />
                    {syncingDomains ? 'Syncing…' : 'Sync Domains'}
                  </button>
                  <button
                    onClick={fetchUsers}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
              </div>

              {loadingUsers ? (
                <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
                  <p className="text-xs">Loading registered users...</p>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-[#090d16] border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider font-bold">
                        <tr>
                          <th className="py-3 px-4">User</th>
                          <th className="py-3 px-4">Role</th>
                          <th className="py-3 px-4">Package</th>
                          <th className="py-3 px-4">Assigned Domains</th>
                          <th className="py-3 px-4">Storage Used / Quota</th>
                          <th className="py-3 px-4">Mailboxes</th>
                          <th className="py-3 px-4">Joined</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {filteredUsers.map((u) => {
                          const quotaGB = toGB(u.storageQuotaBytes);
                          const usedGB = toGB(u.storageUsedBytes || '0');
                          const usedPct = quotaGB > 0 ? Math.min(100, Math.round((usedGB / quotaGB) * 100)) : 0;
                          const userDomains = u.domainAssignments || [];
                          return (
                            <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                              <td className="py-3.5 px-4">
                                <div className="font-extrabold text-slate-900 dark:text-white">
                                  {u.name || 'Unnamed User'}
                                </div>
                                <div className="text-[11px] text-slate-400">{u.email}</div>
                                <div className="flex flex-wrap gap-1 mt-1">
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border ${
                                      u.status === 'SUSPENDED'
                                        ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                                    }`}
                                  >
                                    {u.status === 'SUSPENDED' ? 'Disabled' : 'Active'}
                                  </span>
                                  {u.parentId && (
                                    <span className="px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                                      Sub-user
                                    </span>
                                  )}
                                  {(u.subUsersCount || 0) > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-md font-extrabold text-[9px] uppercase border bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/30">
                                      {u.subUsersCount} sub-user{(u.subUsersCount || 0) === 1 ? '' : 's'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] uppercase border ${u.role === 'SUPER_ADMIN'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                    }`}
                                >
                                  {u.role}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                {u.currentPackage ? (
                                  <div>
                                    <span className="font-extrabold text-slate-800 dark:text-slate-100">{u.currentPackage.name}</span>
                                    <span className="text-slate-400"> · {u.currentPackage.storageGB} GB</span>
                                    <div className="text-[11px] text-slate-400">
                                      {u.currentPackage.expiresAt
                                        ? `Expires ${new Date(u.currentPackage.expiresAt).toLocaleDateString()}`
                                        : 'No expiry'}
                                      {u.currentPackage.couponCode ? ` · ${u.currentPackage.couponCode}` : ''}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400 italic">No package</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 max-w-xs">
                                {userDomains.length === 0 ? (
                                  <span className="text-[11px] text-slate-400 italic">None</span>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {userDomains.slice(0, 4).map((a) => (
                                      <span
                                        key={a.id}
                                        className="pl-2 pr-0.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold font-mono text-purple-700 dark:text-purple-300 flex items-center gap-0.5"
                                      >
                                        {a.domain}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (
                                              window.confirm(
                                                `Remove ${a.domain} from ${u.email}?\n\nMailboxes of this domain that were linked automatically will be removed from their dashboard (they stay on Hostinger).`
                                              )
                                            )
                                              removeUserDomain(u, a.domain);
                                          }}
                                          className="p-0.5 rounded-full hover:bg-purple-200/60 dark:hover:bg-purple-500/30"
                                          aria-label={`Remove ${a.domain} from ${u.email}`}
                                        >
                                          <XCircle className="w-3 h-3" />
                                        </button>
                                      </span>
                                    ))}
                                    {userDomains.length > 4 && (
                                      <button
                                        type="button"
                                        onClick={() => setDomainsUser(u)}
                                        className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                                      >
                                        +{userDomains.length - 4} more
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 min-w-[140px]">
                                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                  {usedGB} / {quotaGB} GB · {usedPct}%
                                </p>
                                <div className="mt-1 h-1.5 w-32 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${usedPct >= 90 ? 'bg-red-500' : usedPct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${Math.max(usedPct, usedGB > 0 ? 2 : 0)}%` }}
                                  />
                                </div>
                              </td>
                              <td className="py-3.5 px-4 font-mono font-bold">
                                {u._count?.emailAccounts || 0}
                              </td>
                              <td className="py-3.5 px-4 text-slate-400">
                                {new Date(u.createdAt).toLocaleDateString()}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  <button
                                    onClick={() => setDomainsUser(u)}
                                    className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-600/20 dark:hover:bg-purple-600/30 text-purple-700 dark:text-purple-300 font-bold border border-purple-200 dark:border-purple-500/30 transition flex items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <Globe className="w-3.5 h-3.5" /> Assign Domains
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingUser(u);
                                      setNewUserStorageGB(Math.max(1, Math.round(quotaGB)));
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-600/20 dark:hover:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 font-bold border border-indigo-200 dark:border-indigo-500/30 transition flex items-center gap-1.5 whitespace-nowrap"
                                  >
                                    <Sliders className="w-3.5 h-3.5" /> Adjust Storage
                                  </button>
                                  <button
                                    onClick={() => { setResetUser(u); setResetPassword(''); setResetError(null); }}
                                    className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700 transition flex items-center gap-1.5 whitespace-nowrap"
                                    title={`Reset password for ${u.email}`}
                                  >
                                    <KeyRound className="w-3.5 h-3.5" /> Reset Password
                                  </button>
                                  <button
                                    onClick={() => setPackageUser(u)}
                                    className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-500/30 transition flex items-center gap-1.5 whitespace-nowrap"
                                    title={`Assign a package to ${u.email}`}
                                  >
                                    <PackageIcon className="w-3.5 h-3.5" /> Assign Package
                                  </button>
                                  {u.role !== 'SUPER_ADMIN' && u.id !== user.id && (
                                    <button
                                      onClick={() => toggleUserStatus(u)}
                                      className={`px-3 py-1.5 rounded-xl font-bold border transition flex items-center gap-1.5 whitespace-nowrap ${
                                        u.status === 'SUSPENDED'
                                          ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                          : 'bg-red-50 hover:bg-red-100 dark:bg-red-600/20 dark:hover:bg-red-600/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30'
                                      }`}
                                      title={u.status === 'SUSPENDED' ? `Enable ${u.email}` : `Disable ${u.email}`}
                                    >
                                      {u.status === 'SUSPENDED' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                                      {u.status === 'SUSPENDED' ? 'Enable' : 'Disable'}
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
            </div>
          )}

          {activeTab === 'subscriptions' && <SubscriptionsSection showToast={showToast} />}
          {activeTab === 'packages' && <PackagesSection showToast={showToast} />}
          {activeTab === 'coupons' && <CouponsSection showToast={showToast} />}
          {activeTab === 'communicator' && (
            <CommunicatorSection
              showToast={showToast}
              userCounts={{
                all: usersList.length,
                users: usersList.filter((u) => u.role === 'USER').length,
                admins: usersList.filter((u) => u.role === 'SUPER_ADMIN' || u.role === 'ADMIN').length
              }}
            />
          )}

          {/* TAB 3: SYSTEM HEALTH & RBAC */}
          {activeTab === 'system' && (
            <div className="space-y-4">
              <div className="p-6 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
                <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                  Cryptographic &amp; RBAC Verification
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070a13] border border-slate-200 dark:border-slate-800/80">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Active Role</span>
                    <p className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">{user?.role}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070a13] border border-slate-200 dark:border-slate-800/80">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Health Guard</span>
                    <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">{healthStatus}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070a13] border border-slate-200 dark:border-slate-800/80">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Audit Permissions</span>
                    <p className="text-xl font-extrabold text-indigo-600 dark:text-sky-400 mt-1">
                      {auditPermission ? 'Authorized (22 Permissions)' : 'Pending'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: HOSTINGER CLOUD INTEGRATION */}
          {activeTab === 'hostinger' && (
            <div className="space-y-5">
              <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-xl space-y-6">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/30">
                      <Globe className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-lg text-slate-900 dark:text-white">
                        Hostinger Cloud API &amp; Automated Provisioning
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Synchronize client domains, DNS zones, and automated mailbox creation with Hostinger.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 text-xs font-extrabold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Auto-Provision Active
                    </span>
                  </div>
                </div>

                {/* Hostinger API Settings Form */}
                <form onSubmit={handleSaveHostingerConfig} className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Hostinger API Token
                      </label>
                      <span className="text-[11px] text-slate-400">
                        Generate from Hostinger hPanel &gt; API Tokens
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={hostingerApiTokenInput}
                        onChange={(e) => setHostingerApiTokenInput(e.target.value)}
                        placeholder={
                          hostingerConfig?.hasApiToken
                            ? `Saved: ${hostingerConfig.apiTokenMasked} (paste a new token to replace it)`
                            : 'Paste your Hostinger API Token here (e.g. hst_sec_...)'
                        }
                        className="flex-1 bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-mono shadow-sm"
                      />
                      <button
                        type="button"
                        onClick={handleTestHostinger}
                        disabled={testingHostinger}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 transition shadow-sm flex items-center gap-1.5 shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${testingHostinger ? 'animate-spin' : ''}`} />
                        <span>{testingHostinger ? 'Testing...' : 'Test Connection'}</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      If no token is supplied, the system operates in <strong>Automated Built-in Hostinger Provisioning Mode</strong>, auto-configuring DNS and enabling instant Webmail access.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Hosting order ID
                      </label>
                      <span className="text-[11px] text-slate-400">
                        Used by “Add to Hostinger” — the plan new domains are added to
                      </span>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={hostingerOrderIdInput}
                      onChange={(e) => setHostingerOrderIdInput(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="e.g. 201569423"
                      className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-mono shadow-sm"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Find it in hPanel → your hosting plan (order details). Without it, “Add to Hostinger” will refuse to run instead of using a guessed order.
                    </p>
                  </div>

                  {/* Test Result Feedback */}
                  {hostingerTestResult && (
                    <div
                      className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${hostingerTestResult.connected
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                        }`}
                    >
                      {hostingerTestResult.connected ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span>{hostingerTestResult.message}</span>
                    </div>
                  )}

                  {/* Auto Provision Toggle */}
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="font-extrabold text-xs text-slate-900 dark:text-white">
                        Instant Auto-Provisioning on User Mail Creation
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Automatically registers DNS (MX, SPF) and sets mailbox status to ACTIVE immediately when a client creates an email.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hostingerAutoProvision}
                        onChange={(e) => setHostingerAutoProvision(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Local Platform Vault & Hostinger Zero-Bounce Engine */}
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <h4 className="font-extrabold text-xs text-slate-900 dark:text-white">
                          Local Platform Vault &amp; Zero-Bounce Overflow Protection
                        </h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                          Active Master
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 max-w-xl">
                        All mail is securely preserved in our database vault. If Hostinger mailbox disk quota becomes full, vaulted emails are safely offloaded from Hostinger IMAP so senders never receive bounce errors and webmail sending/receiving never halts.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
                      <input
                        type="checkbox"
                        checked={hostingerAutoPrune}
                        onChange={(e) => setHostingerAutoPrune(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Default Infrastructure Presets Preview */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                        <Server className="w-4 h-4 text-indigo-500" />
                        Hostinger Default Endpoints
                      </div>
                      <div className="font-mono text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                        <div>IMAP: <strong>imap.hostinger.com:993 (SSL)</strong></div>
                        <div>SMTP: <strong>smtp.hostinger.com:465 (SSL)</strong></div>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                        <Shield className="w-4 h-4 text-emerald-500" />
                        Hostinger Default Nameservers
                      </div>
                      <div className="font-mono text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                        <div>NS 1: <strong>ns1.dns-parking.com</strong></div>
                        <div>NS 2: <strong>ns2.dns-parking.com</strong></div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingHostinger}
                      className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white font-extrabold text-xs transition shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                    >
                      {savingHostinger ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving Settings...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Save Hostinger Integration Settings</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* EDIT USER STORAGE MODAL */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#0c121e] border border-emerald-200 dark:border-emerald-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Add User</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Creates a client-portal account. Assigned domains are fully theirs — they can create mailboxes on them.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Name</label>
                <input
                  type="text"
                  required
                  value={newUser.name}
                  onChange={(e) => setNewUser((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Client name"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Login email</label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                  placeholder="client@example.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Password (min 8 characters)</label>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={newUser.password}
                  onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                  placeholder="Set a password to share with the client"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Assign domains now (optional)
                </label>
                {hostingerDomains.domains.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No Hostinger domains synced yet — sync domains first, or assign later with Assign Domains.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {hostingerDomains.domains.map((d) => (
                      <label key={d.domain} className="flex items-center gap-2 px-3 py-2 text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <input
                          type="checkbox"
                          checked={newUserDomains.includes(d.domain)}
                          onChange={(e) =>
                            setNewUserDomains((prev) =>
                              e.target.checked ? [...prev, d.domain] : prev.filter((x) => x !== d.domain)
                            )
                          }
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer w-3.5 h-3.5"
                        />
                        {d.domain}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {addUserError && (
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{addUserError}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition shadow-md shadow-emerald-600/20 disabled:opacity-50"
                >
                  {creatingUser ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetUser && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">Reset Password</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  User: {resetUser.email} — their existing sessions will be signed out.
                </p>
              </div>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">New password (min 8 characters)</label>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Set a new password to share with the client"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
              {resetError && (
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2">{resetError}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white text-xs font-bold transition shadow-md disabled:opacity-50"
                >
                  {resettingPassword ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Update Total Storage Quota
                </h3>
                <p className="text-xs text-indigo-600 dark:text-indigo-400">
                  User: {editingUser.email}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveUserStorage} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Total Allowed Account Storage:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={newUserStorageGB}
                    onChange={(e) => setNewUserStorageGB(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm font-extrabold text-slate-900 dark:text-white"
                  />
                  <span className="text-sm font-bold text-slate-500 dark:text-slate-400 font-mono">GB</span>
                </div>
              </div>

              {/* Preset GB buttons */}
              <div className="flex gap-2">
                {[10, 25, 50, 100].map((gb) => (
                  <button
                    key={gb}
                    type="button"
                    onClick={() => setNewUserStorageGB(gb)}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition ${newUserStorageGB === gb
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                      }`}
                  >
                    {gb} GB
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingUserStorage}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-md shadow-indigo-600/20"
                >
                  {updatingUserStorage ? 'Saving...' : 'Save Storage Quota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
