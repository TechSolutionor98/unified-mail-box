'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Shield,
  Users,
  Mail,
  ArrowLeft,
  KeyRound,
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
  Copy,
  Eye,
  EyeOff,
  Sliders,
  HardDrive,
  Clock,
  Search,
  Filter,
  ArrowUpRight,
  XCircle,
  FileText,
  ExternalLink,
  Globe,
  Bell,
  Menu,
  X
} from 'lucide-react';
import { api } from '@/lib/api';
import { AdminHostingerMailboxes } from '@/components/AdminHostingerMailboxes';
import { AdminDomainRequests } from '@/components/AdminDomainRequests';
import { AssignDomainsModal, type CachedHostingerDomain } from '@/components/AssignDomainsModal';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';

interface MailRequest {
  id: string;
  email: string;
  displayName?: string | null;
  provider: string;
  status: 'PENDING_SETUP' | 'ACTIVE' | 'REJECTED' | 'SYNCING' | 'ERROR' | 'NEEDS_RECONNECT' | 'PAUSED';
  initialPassword?: string | null;
  storageQuotaBytes: string;
  storageUsedBytes: string;
  adminNotes?: string | null;
  serverConfig?: any;
  createdAt: string;
  emailCount: number;
  user: {
    id: string;
    name?: string | null;
    email: string;
    storageQuotaBytes: string;
  };
}

interface UserItem {
  id: string;
  name?: string | null;
  email: string;
  role: string;
  storageQuotaBytes: string;
  createdAt: string;
  _count: {
    emailAccounts: number;
  };
  domainAssignments?: Array<{ id: string; domain: string }>;
}

export default function AdminPage() {
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // Active Admin Sub-tab
  const [activeTab, setActiveTab] = useState<'requests' | 'domainRequests' | 'mailboxes' | 'users' | 'system' | 'hostinger'>('requests');
  const [pendingDomainRequests, setPendingDomainRequests] = useState(0);
  // Mobile sidebar drawer
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Hostinger Cloud Integration State
  const [hostingerConfig, setHostingerConfig] = useState<any>(null);
  const [hostingerApiTokenInput, setHostingerApiTokenInput] = useState('');
  const [hostingerAutoProvision, setHostingerAutoProvision] = useState(true);
  const [hostingerAutoPrune, setHostingerAutoPrune] = useState(true);
  const [loadingHostinger, setLoadingHostinger] = useState(false);
  const [savingHostinger, setSavingHostinger] = useState(false);
  const [testingHostinger, setTestingHostinger] = useState(false);
  const [hostingerTestResult, setHostingerTestResult] = useState<any>(null);

  // Mail Requests State
  const [requests, setRequests] = useState<MailRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_SETUP' | 'ACTIVE' | 'REJECTED'>('PENDING_SETUP');
  const [searchQuery, setSearchQuery] = useState('');

  // Password Visibility & Copy states
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Provisioning Modal State
  const [selectedReq, setSelectedReq] = useState<MailRequest | null>(null);
  const [isProvisionModalOpen, setIsProvisionModalOpen] = useState(false);
  const [provImapHost, setProvImapHost] = useState('');
  const [provImapPort, setProvImapPort] = useState(993);
  const [provImapSecure, setProvImapSecure] = useState(true);
  const [provSmtpHost, setProvSmtpHost] = useState('');
  const [provSmtpPort, setProvSmtpPort] = useState(465);
  const [provSmtpSecure, setProvSmtpSecure] = useState(true);
  const [provPassword, setProvPassword] = useState('');
  const [provStorageGB, setProvStorageGB] = useState(1);
  const [provAdminNotes, setProvAdminNotes] = useState('');
  const [provisioning, setProvisioning] = useState(false);

  // Reject Modal State
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  // User Management State
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [editingUser, setEditingUser] = useState<UserItem | null>(null);
  const [newUserStorageGB, setNewUserStorageGB] = useState(10);
  const [updatingUserStorage, setUpdatingUserStorage] = useState(false);

  // Domain assignment state
  const [hostingerDomains, setHostingerDomains] = useState<{ syncedAt: string | null; domains: CachedHostingerDomain[] }>({
    syncedAt: null,
    domains: []
  });
  const [syncingDomains, setSyncingDomains] = useState(false);
  const [domainsUser, setDomainsUser] = useState<UserItem | null>(null);
  const [userSearch, setUserSearch] = useState('');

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
    } catch {}
  };

  useEffect(() => {
    if (!authLoading) {
      if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
        router.push('/admin/login');
        return;
      }
      fetchRequests();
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
        // The backend never returns the raw token; leave the input empty so the saved token is kept.
        setHostingerApiTokenInput('');
      }
    } catch {}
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

  const fetchRequests = async () => {
    try {
      setLoadingRequests(true);
      const res = await api.get('/admin/mail-requests?status=ALL');
      if (res.data?.success) {
        setRequests(res.data.data);
      }
    } catch (err: any) {
      setToast({
        type: 'error',
        message: err.response?.data?.error || 'Failed to fetch email requests'
      });
    } finally {
      setLoadingRequests(false);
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

  const togglePasswordVisibility = (id: string) => {
    setVisiblePasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Open Provisioning Modal
  const openProvisionModal = (req: MailRequest) => {
    setSelectedReq(req);
    const domain = req.email.includes('@') ? req.email.split('@')[1] : 'yourdomain.com';

    // Heuristics: if Hostinger/Spaceship was mentioned in notes
    const notesLower = (req.adminNotes || '').toLowerCase();
    if (notesLower.includes('hostinger')) {
      setProvImapHost('imap.hostinger.com');
      setProvSmtpHost('smtp.hostinger.com');
    } else if (notesLower.includes('spaceship')) {
      setProvImapHost('mail.spacemail.com');
      setProvSmtpHost('mail.spacemail.com');
    } else {
      setProvImapHost(`mail.${domain}`);
      setProvSmtpHost(`mail.${domain}`);
    }

    setProvImapPort(993);
    setProvImapSecure(true);
    setProvSmtpPort(465);
    setProvSmtpSecure(true);
    setProvPassword(req.initialPassword || '');
    setProvStorageGB(Math.max(1, Math.round(toGB(req.storageQuotaBytes))));
    setProvAdminNotes(`DNS configured & active. Connected via ${req.adminNotes || 'Custom Mail Host'}.`);
    setIsProvisionModalOpen(true);
  };

  // Quick Preset Provider in Modal
  const applyPresetToModal = (type: 'hostinger' | 'spaceship' | 'cpanel' | 'custom') => {
    if (!selectedReq) return;
    const domain = selectedReq.email.split('@')[1] || 'domain.com';
    if (type === 'hostinger') {
      setProvImapHost('imap.hostinger.com');
      setProvSmtpHost('smtp.hostinger.com');
      setProvImapPort(993);
      setProvSmtpPort(465);
    } else if (type === 'spaceship') {
      setProvImapHost('mail.spacemail.com');
      setProvSmtpHost('mail.spacemail.com');
      setProvImapPort(993);
      setProvSmtpPort(465);
    } else if (type === 'cpanel' || type === 'custom') {
      setProvImapHost(`mail.${domain}`);
      setProvSmtpHost(`mail.${domain}`);
      setProvImapPort(993);
      setProvSmtpPort(465);
    }
  };

  // Submit Provisioning
  const handleApproveProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq) return;
    setProvisioning(true);
    setToast(null);

    try {
      const storageBytes = Math.round(provStorageGB * 1024 * 1024 * 1024);
      const res = await api.post(`/admin/mail-requests/${selectedReq.id}/provision`, {
        imapHost: provImapHost.trim(),
        imapPort: Number(provImapPort),
        imapSecure: provImapSecure,
        smtpHost: provSmtpHost.trim(),
        smtpPort: Number(provSmtpPort),
        smtpSecure: provSmtpSecure,
        password: provPassword || undefined,
        storageQuotaBytes: storageBytes,
        adminNotes: provAdminNotes || undefined
      });

      if (res.data?.success) {
        setToast({
          type: 'success',
          message: `Mailbox ${selectedReq.email} provisioned and activated successfully!`
        });
        setIsProvisionModalOpen(false);
        await fetchRequests();
      }
    } catch (err: any) {
      setToast({
        type: 'error',
        message: err.response?.data?.error || 'Failed to provision mailbox'
      });
    } finally {
      setProvisioning(false);
    }
  };

  // Open Reject Modal
  const openRejectModal = (req: MailRequest) => {
    setSelectedReq(req);
    setRejectReason('Domain MX records not found or incorrect mailbox password. Please verify your domain settings.');
    setIsRejectModalOpen(true);
  };

  // Submit Rejection
  const handleRejectRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReq) return;
    setRejecting(true);
    setToast(null);

    try {
      const res = await api.post(`/admin/mail-requests/${selectedReq.id}/reject`, {
        reason: rejectReason.trim()
      });

      if (res.data?.success) {
        setToast({
          type: 'success',
          message: `Request for ${selectedReq.email} has been rejected.`
        });
        setIsRejectModalOpen(false);
        await fetchRequests();
      }
    } catch (err: any) {
      setToast({
        type: 'error',
        message: err.response?.data?.error || 'Failed to decline request'
      });
    } finally {
      setRejecting(false);
    }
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

  const handleAdminLogout = async () => {
    await logout();
    router.push('/admin/login');
  };

  // Filtered requests
  const filteredRequests = requests.filter((r) => {
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchEmail = r.email.toLowerCase().includes(query);
      const matchUser = (r.user?.name || '').toLowerCase().includes(query) || r.user?.email.toLowerCase().includes(query);
      return matchEmail || matchUser;
    }
    return true;
  });

  const pendingCount = requests.filter((r) => r.status === 'PENDING_SETUP').length;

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
  const activeCount = requests.filter((r) => r.status === 'ACTIVE').length;

  // Sidebar / top-bar titles for the current section
  const tabMeta = {
    requests: { title: 'Email Requests', subtitle: 'Review, provision and manage mailbox requests' },
    domainRequests: { title: 'Domain Requests', subtitle: 'Approve new business domains' },
    mailboxes: { title: 'Hostinger Mailboxes', subtitle: 'Synced mailboxes and domain assignments' },
    users: { title: 'Users & Storage', subtitle: 'Storage quotas and domain assignments' },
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
    <div className="min-h-screen bg-slate-50 dark:bg-[#070a13] text-slate-900 dark:text-slate-100 flex relative overflow-hidden transition-colors duration-200">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — same pattern as the webmail sidebar in inbox */}
      <aside
        className={`fixed md:relative z-50 inset-y-0 left-0 w-64 bg-white dark:bg-[#0c121e] border-r border-slate-200 dark:border-slate-800/80 flex flex-col shrink-0 shadow-sm transition-transform duration-200 ease-in-out ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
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
                onClick={() => { setActiveTab('requests'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'requests'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Mail className={`w-4 h-4 ${activeTab === 'requests' ? 'text-white' : 'text-slate-400'}`} />
                  <span>Email Requests</span>
                </span>
                {pendingCount > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${activeTab === 'requests' ? 'bg-white/20 text-white' : 'bg-red-500 text-white'}`}>
                    {pendingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('domainRequests'); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'domainRequests'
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
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'mailboxes'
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
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'users'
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
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'hostinger'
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
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  activeTab === 'system'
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
          <Link
            href="/dashboard"
            className="w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Client Dashboard
          </Link>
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
                        await api.post('/admin/notifications/read-all').catch(() => {});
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
                            await api.post(`/admin/notifications/${n.id}/read`).catch(() => {});
                            fetchNotifications();
                          }
                        }}
                        className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition space-y-1 ${
                          !n.isRead ? 'bg-amber-50/60 dark:bg-amber-500/5' : ''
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

        {/* Toast Alert */}
        {toast && (
          <div
            className={`p-4 rounded-2xl border text-xs flex items-center justify-between shadow-lg ${
              toast.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertTriangle className="w-5 h-5 text-red-500" />}
              <span className="font-bold">{toast.message}</span>
            </div>
            <button onClick={() => setToast(null)} className="font-bold text-slate-400 hover:text-slate-700 dark:hover:text-white">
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

        {/* Overview stats — only the counts an admin acts on */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm text-left hover:border-indigo-300 dark:hover:border-indigo-500/40 transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
              <span>Pending Provisioning</span>
              <Clock className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {pendingCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Awaiting DNS &amp; server connection</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm text-left hover:border-indigo-300 dark:hover:border-indigo-500/40 transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
              <span>Active Mailboxes</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {activeCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Live synchronized inboxes</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm text-left hover:border-indigo-300 dark:hover:border-indigo-500/40 transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
              <span>Registered Users</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {usersList.length}
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Accounts with storage quotas</p>
          </button>
        </div>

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

        {/* TAB 1: MAIL REQUESTS & DNS PROVISIONING */}
        {activeTab === 'requests' && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {[
                  { key: 'PENDING_SETUP', label: 'Pending Setup', count: pendingCount },
                  { key: 'ACTIVE', label: 'Active', count: activeCount },
                  { key: 'REJECTED', label: 'Rejected', count: requests.filter((r) => r.status === 'REJECTED').length },
                  { key: 'ALL', label: 'All Requests', count: requests.length }
                ].map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setStatusFilter(item.key as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                      statusFilter === item.key
                        ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-slate-800 font-mono">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="relative min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by email, domain, or user..."
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Requests Table / Cards */}
            {loadingRequests ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                <p className="text-xs">Loading email provisioning requests...</p>
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#0c121e] border border-dashed border-slate-300 dark:border-slate-800 text-slate-400 text-xs">
                No email requests found for status &ldquo;{statusFilter}&rdquo;.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5">
                {filteredRequests.map((req) => {
                  const reqQuotaGB = toGB(req.storageQuotaBytes);
                  const showPass = visiblePasswords[req.id];
                  const isPending = req.status === 'PENDING_SETUP';

                  return (
                    <div
                      key={req.id}
                      className={`p-5 rounded-2xl bg-white dark:bg-[#0c121e] border transition shadow-sm ${
                        isPending
                          ? 'border-amber-300 dark:border-amber-500/30 hover:border-amber-500'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                        {/* Mailbox Details */}
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white font-mono">
                              {req.email}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                                req.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                                  : req.status === 'PENDING_SETUP'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                  : req.status === 'REJECTED'
                                  ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30'
                                  : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {req.status === 'PENDING_SETUP' ? '⏳ Pending DNS Setup' : req.status}
                            </span>
                            <span className="text-xs text-indigo-600 dark:text-indigo-400 font-bold font-mono">
                              Storage: {reqQuotaGB} GB
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span>
                              Requested by: <strong className="text-slate-800 dark:text-slate-200">{req.user?.name || req.user?.email}</strong> ({req.user?.email})
                            </span>
                            <span>&bull;</span>
                            <span>Submitted: {new Date(req.createdAt).toLocaleString()}</span>
                          </div>

                          {/* Decrypted Password Viewer for Admin */}
                          <div className="pt-1 flex items-center gap-2 text-xs">
                            <span className="font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                              Mailbox Password:
                            </span>
                            {req.initialPassword ? (
                              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1">
                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-amber-300">
                                  {showPass ? req.initialPassword : '••••••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => togglePasswordVisibility(req.id)}
                                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 ml-1"
                                  title={showPass ? 'Hide Password' : 'Show Password'}
                                >
                                  {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(req.initialPassword!, req.id)}
                                  className="text-slate-400 hover:text-indigo-600 ml-1"
                                  title="Copy Password"
                                >
                                  {copiedId === req.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">(No password submitted)</span>
                            )}
                          </div>

                          {/* Notes from user or admin */}
                          {req.adminNotes && (
                            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                              <strong className="text-slate-700 dark:text-slate-200">Notes / Provider Info:</strong> {req.adminNotes}
                            </div>
                          )}
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                          {isPending ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openRejectModal(req)}
                                className="px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-500/25 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-bold transition"
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() => openProvisionModal(req)}
                                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 text-xs font-extrabold transition shadow-md shadow-amber-500/20 flex items-center gap-1.5"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                Provision &amp; Activate
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openProvisionModal(req)}
                              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1.5"
                            >
                              <Server className="w-3.5 h-3.5" /> Re-configure
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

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
                        <th className="py-3 px-4">Assigned Domains</th>
                        <th className="py-3 px-4">Total Storage Quota</th>
                        <th className="py-3 px-4">Mailboxes</th>
                        <th className="py-3 px-4">Joined</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {filteredUsers.map((u) => {
                        const quotaGB = toGB(u.storageQuotaBytes);
                        const userDomains = u.domainAssignments || [];
                        return (
                          <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-slate-900 dark:text-white">
                                {u.name || 'Unnamed User'}
                              </div>
                              <div className="text-[11px] text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-md font-extrabold text-[10px] uppercase border ${
                                  u.role === 'SUPER_ADMIN'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {u.role}
                              </span>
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
                            <td className="py-3.5 px-4">
                              <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-sm">
                                {quotaGB} GB
                              </span>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold">
                              {u._count?.emailAccounts || 0}
                            </td>
                            <td className="py-3.5 px-4 text-slate-400">
                              {new Date(u.createdAt).toLocaleDateString()}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-2">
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

                {/* Test Result Feedback */}
                {hostingerTestResult && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
                      hostingerTestResult.connected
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

      {/* PROVISIONING MODAL */}
      {isProvisionModalOpen && selectedReq && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl bg-white dark:bg-[#0c121e] border border-amber-300 dark:border-amber-500/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in-50 zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="h-16 px-6 border-b border-amber-200 dark:border-amber-500/20 flex items-center justify-between shrink-0 bg-amber-50/50 dark:bg-[#0a0e17]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-500 border border-amber-500/30 flex items-center justify-center">
                  <Server className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                    Configure &amp; Provision Mailbox
                  </h3>
                  <p className="text-xs text-amber-600 dark:text-amber-400 font-bold">
                    Target: {selectedReq.email} (User: {selectedReq.user?.email})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsProvisionModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg"
              >
                &times;
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleApproveProvision} className="p-6 overflow-y-auto space-y-4">
              {/* Quick Provider Presets */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Auto-fill Preset Provider Hosts:
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyPresetToModal('hostinger')}
                    className="px-3 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 dark:bg-purple-500/20 dark:hover:bg-purple-500/30 text-purple-700 dark:text-purple-300 font-bold text-xs border border-purple-200 dark:border-purple-500/30"
                  >
                    Hostinger (imap.hostinger.com)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetToModal('spaceship')}
                    className="px-3 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-500/20 dark:hover:bg-cyan-500/30 text-cyan-700 dark:text-cyan-300 font-bold text-xs border border-cyan-200 dark:border-cyan-500/30"
                  >
                    Spaceship (mail.spacemail.com)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetToModal('cpanel')}
                    className="px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 font-bold text-xs border border-amber-200 dark:border-amber-500/30"
                  >
                    cPanel (mail.domain.com)
                  </button>
                </div>
              </div>

              {/* IMAP Settings */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-indigo-500" /> Incoming Mail Server (IMAP)
                  </span>
                  <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={provImapSecure}
                      onChange={(e) => setProvImapSecure(e.target.checked)}
                      className="rounded text-amber-500"
                    />
                    SSL / TLS Enabled
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">IMAP Host</label>
                    <input
                      type="text"
                      required
                      value={provImapHost}
                      onChange={(e) => setProvImapHost(e.target.value)}
                      placeholder="e.g. imap.hostinger.com"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">Port</label>
                    <input
                      type="number"
                      required
                      value={provImapPort}
                      onChange={(e) => setProvImapPort(Number(e.target.value))}
                      placeholder="993"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* SMTP Settings */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-sky-500" /> Outgoing Mail Server (SMTP)
                  </span>
                  <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={provSmtpSecure}
                      onChange={(e) => setProvSmtpSecure(e.target.checked)}
                      className="rounded text-amber-500"
                    />
                    SSL / TLS Enabled
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">SMTP Host</label>
                    <input
                      type="text"
                      required
                      value={provSmtpHost}
                      onChange={(e) => setProvSmtpHost(e.target.value)}
                      placeholder="e.g. smtp.hostinger.com"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">Port</label>
                    <input
                      type="number"
                      required
                      value={provSmtpPort}
                      onChange={(e) => setProvSmtpPort(Number(e.target.value))}
                      placeholder="465"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Password Confirmation */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Mailbox Password (Submitted by User)
                </label>
                <input
                  type="text"
                  required
                  value={provPassword}
                  onChange={(e) => setProvPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 dark:text-amber-300"
                />
              </div>

              {/* Storage Quota Assignment */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Storage Quota Allocation (GB)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={provStorageGB}
                    onChange={(e) => setProvStorageGB(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Admin Provisioning Note
                  </label>
                  <input
                    type="text"
                    value={provAdminNotes}
                    onChange={(e) => setProvAdminNotes(e.target.value)}
                    placeholder="e.g. DNS verified, mailbox active"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* DNS Helper Reference Guide */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-500/20 text-xs space-y-1.5">
                <span className="font-bold text-indigo-900 dark:text-indigo-300 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-indigo-500" />
                  Recommended Domain DNS Records:
                </span>
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 space-y-1 bg-white dark:bg-[#070b14] p-2.5 rounded-xl border border-indigo-100 dark:border-indigo-950">
                  <div><strong>MX:</strong> @ &rarr; mail.{selectedReq.email.split('@')[1] || 'domain.com'} (Priority: 10)</div>
                  <div><strong>SPF (TXT):</strong> v=spf1 include:_spf.{selectedReq.email.split('@')[1] || 'domain.com'} ~all</div>
                  <div><strong>DKIM (TXT):</strong> default._domainkey.{selectedReq.email.split('@')[1] || 'domain.com'}</div>
                </div>
              </div>

              {/* Submit Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProvisionModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={provisioning || !provImapHost || !provSmtpHost || !provPassword}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold transition shadow-lg shadow-emerald-600/20 flex items-center gap-2"
                >
                  {provisioning ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Provisioning &amp; Syncing...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve &amp; Activate Mailbox
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {isRejectModalOpen && selectedReq && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0c121e] border border-red-300 dark:border-red-500/30 rounded-3xl shadow-2xl p-6 space-y-4 animate-in fade-in-50 zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/30 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Decline Mailbox Request
                </h3>
                <p className="text-xs text-red-600 dark:text-red-400">
                  {selectedReq.email}
                </p>
              </div>
            </div>

            <form onSubmit={handleRejectRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for Rejection / Instructions for User
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRejectModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rejecting || !rejectReason.trim()}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition shadow-md shadow-red-600/20"
                >
                  {rejecting ? 'Declining...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER STORAGE MODAL */}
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
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition ${
                      newUserStorageGB === gb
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
