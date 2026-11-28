'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  Shield,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Inbox,
  Send,
  FileText,
  Archive,
  Star,
  Search,
  CornerUpLeft,
  CornerUpRight,
  LogOut,
  Paperclip,
  ChevronDown,
  ChevronRight,
  Check,
  Menu,
  X,
  ArrowLeft,
  ArrowRight,
  Sun,
  Moon,
  Sparkles,
  ExternalLink,
  HardDrive,
  Clock,
  Sliders,
  AlertCircle,
  Database,
  ArrowUpRight,
  KeyRound,
  Lock,
  Server,
  Globe,
  Gift,
  Zap
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { ConnectAccountModal } from '@/components/ConnectAccountModal';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { UserStorageModal } from '@/components/UserStorageModal';
import { ComposeModal } from '@/components/ComposeModal';
import { DomainDnsModal } from '@/components/DomainDnsModal';

interface ConnectedAccount {
  id: string;
  email: string;
  displayName?: string | null;
  provider: 'GMAIL' | 'OUTLOOK' | 'IMAP_SMTP';
  status: 'PENDING_SETUP' | 'ACTIVE' | 'REJECTED' | 'SYNCING' | 'ERROR' | 'NEEDS_RECONNECT' | 'PAUSED';
  lastSyncAt?: string | null;
  storageQuotaBytes?: string;
  storageUsedBytes?: string;
  adminNotes?: string | null;
  emailCount: number;
}

interface UserQuotaInfo {
  totalBytes: string;
  allocatedBytes: string;
  usedBytes: string;
  remainingBytes: string;
}

interface EmailItem {
  id: string;
  messageId: string;
  from: string;
  to: string[] | string | null;
  cc?: string[] | string | null;
  subject: string;
  snippet?: string | null;
  bodyText?: string | null;
  bodyHtml?: string | null;
  direction: 'INBOUND' | 'OUTBOUND';
  status: string;
  folder: string;
  isRead: boolean;
  isStarred: boolean;
  receivedAt: string;
  sentAt?: string | null;
  attachments?: any[];
  _count?: { attachments: number };
}

type FolderName = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'TRASH';

export default function InboxPage() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // View Mode: 'manager' (Default Mailbox & Storage Hub) | 'webmail' (Full Webmail Inbox)
  const [viewMode, setViewMode] = useState<'manager' | 'webmail'>('manager');

  // Domain View: null = Show All Domains list (Hostinger style) | string = Show specific domain's mailboxes
  const [selectedDomainView, setSelectedDomainView] = useState<string | null>(null);

  // Accounts & Quota State
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [userQuota, setUserQuota] = useState<UserQuotaInfo | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<FolderName>('INBOX');
  const [folderCounts, setFolderCounts] = useState<Record<string, { total: number; unread: number }>>({});
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  // Per-mailbox Quota Inline Editing
  const [editingMailboxId, setEditingMailboxId] = useState<string | null>(null);
  const [newQuotaGB, setNewQuotaGB] = useState<number>(1);
  const [savingQuota, setSavingQuota] = useState(false);

  // Webmail Inbox State
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [totalEmails, setTotalEmails] = useState<number>(0);
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncType, setSyncType] = useState<'recent' | 'all'>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [mailboxSearch, setMailboxSearch] = useState('');

  // UI State
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Modals
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [isStorageModalOpen, setIsStorageModalOpen] = useState(false);
  const [isDnsModalOpen, setIsDnsModalOpen] = useState(false);
  const [selectedDnsDomain, setSelectedDnsDomain] = useState<string>('');
  const [isSyncingHostinger, setIsSyncingHostinger] = useState(false);

  const handleSyncHostingerMailboxes = async () => {
    try {
      setIsSyncingHostinger(true);
      const res = await api.post('/hostinger/sync-mailboxes');
      if (res.data?.success) {
        setNotification({
          type: 'success',
          message: res.data.message || 'Hostinger mailboxes synchronized successfully!'
        });
        await fetchAccounts();
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to sync Hostinger mailboxes.'
      });
    } finally {
      setIsSyncingHostinger(false);
    }
  };
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');

  // Notification Banner
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetchAccounts();

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const connected = params.get('connected');
      const oauthError = params.get('oauth_error');
      if (connected) {
        setNotification({
          type: 'success',
          message: `Account ${connected} connected successfully!`
        });
        window.history.replaceState({}, '', '/inbox');
      } else if (oauthError) {
        setNotification({
          type: 'error',
          message: `OAuth error: ${oauthError}`
        });
        window.history.replaceState({}, '', '/inbox');
      }
    }
  }, []);

  const activeAccount = useMemo(() => {
    return accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;
  }, [accounts, selectedAccountId]);

  useEffect(() => {
    if (viewMode === 'webmail' && selectedAccountId && activeAccount?.status === 'ACTIVE') {
      fetchFolderCounts(selectedAccountId);
      fetchEmails(selectedAccountId, selectedFolder, searchQuery);
    }
  }, [viewMode, selectedAccountId, selectedFolder, activeAccount?.status]);

  const toGB = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return 0;
    const num = Number(bytesStr);
    return Number((num / (1024 * 1024 * 1024)).toFixed(2));
  };

  const formatStorage = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return '0 MB';
    const num = Number(bytesStr);
    if (isNaN(num) || num <= 0) return '0 MB';
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(0)} KB`;
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const fetchAccounts = async () => {
    try {
      setLoadingAccounts(true);
      const res = await api.get('/accounts/my-requests');
      if (res.data?.success) {
        const uq = res.data.data.userQuota;
        const accList: ConnectedAccount[] = res.data.data.accounts;
        setUserQuota(uq);
        setAccounts(accList);
        if (accList.length > 0 && !selectedAccountId) {
          const activeAcc = accList.find((a) => a.status === 'ACTIVE') || accList[0];
          setSelectedAccountId(activeAcc.id);
        }
      }
    } catch (err) {
      console.error('Failed to load email accounts:', err);
    } finally {
      setLoadingAccounts(false);
    }
  };

  const fetchFolderCounts = async (accountId: string) => {
    try {
      const res = await api.get(`/emails/folder-counts?accountId=${accountId}`);
      if (res.data?.success) {
        setFolderCounts(res.data.data);
      }
    } catch (err) {
      console.error('Failed to load folder counts:', err);
    }
  };

  const fetchEmails = async (accountId: string, folder: FolderName, search = '') => {
    try {
      setLoadingEmails(true);
      const url = `/emails?accountId=${accountId}&folder=${folder}&limit=100${
        search ? `&search=${encodeURIComponent(search)}` : ''
      }`;
      const res = await api.get(url);
      if (res.data?.success) {
        setEmails(res.data.data.emails);
        setTotalEmails(res.data.data.total || 0);
        if (selectedEmail && !res.data.data.emails.some((e: EmailItem) => e.id === selectedEmail.id)) {
          setSelectedEmail(null);
        }
      }
    } catch (err) {
      console.error('Failed to load emails:', err);
    } finally {
      setLoadingEmails(false);
    }
  };

  const handleSelectEmail = async (email: EmailItem) => {
    try {
      const res = await api.get(`/emails/${email.id}`);
      if (res.data?.success) {
        setSelectedEmail(res.data.data);
        setEmails((prev) =>
          prev.map((e) => (e.id === email.id ? { ...e, isRead: true } : e))
        );
        if (selectedAccountId) fetchFolderCounts(selectedAccountId);
      }
    } catch (err) {
      console.error('Failed to load full email:', err);
    }
  };

  const handleSyncMailbox = async (fullSync = false) => {
    if (!selectedAccountId || syncing) return;
    setSyncing(true);
    setSyncType(fullSync ? 'all' : 'recent');
    setNotification(null);

    try {
      const res = await api.post('/emails/sync', {
        accountId: selectedAccountId,
        limit: fullSync ? 0 : 250,
        syncAll: fullSync
      });
      if (res.data?.success) {
        setNotification({
          type: 'success',
          message: res.data.message || (fullSync ? 'Full mailbox synchronized.' : 'Recent emails refreshed.')
        });
        fetchFolderCounts(selectedAccountId);
        fetchEmails(selectedAccountId, selectedFolder, searchQuery);
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to sync emails from provider.'
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleStar = async (emailId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const res = await api.patch(`/emails/${emailId}/star`);
      if (res.data?.success) {
        const isStarred = res.data.data.isStarred;
        setEmails((prev) =>
          prev.map((item) => (item.id === emailId ? { ...item, isStarred } : item))
        );
        if (selectedEmail?.id === emailId) {
          setSelectedEmail((prev) => (prev ? { ...prev, isStarred } : null));
        }
      }
    } catch (err) {
      console.error('Failed to toggle star:', err);
    }
  };

  const handleMoveFolder = async (emailId: string, targetFolder: FolderName, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await api.patch(`/emails/${emailId}/folder`, { folder: targetFolder });
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(null);
      }
      if (selectedAccountId) {
        fetchFolderCounts(selectedAccountId);
        fetchEmails(selectedAccountId, selectedFolder, searchQuery);
      }
    } catch (err) {
      console.error(`Failed to move to ${targetFolder}:`, err);
    }
  };

  const handleDeleteEmail = async (emailId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await api.delete(`/emails/${emailId}`);
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(null);
      }
      if (selectedAccountId) {
        fetchFolderCounts(selectedAccountId);
        fetchEmails(selectedAccountId, selectedFolder, searchQuery);
      }
    } catch (err) {
      console.error('Failed to delete email:', err);
    }
  };

  const handleReply = (email: EmailItem) => {
    setComposeTo(email.from);
    setComposeSubject(email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`);
    setComposeBody(`\n\n--- On ${new Date(email.receivedAt).toLocaleString()}, ${email.from} wrote:\n> ${email.bodyText || ''}`);
    setIsComposeOpen(true);
  };

  const handleForward = (email: EmailItem) => {
    setComposeTo('');
    setComposeSubject(email.subject.startsWith('Fwd:') ? email.subject : `Fwd: ${email.subject}`);
    setComposeBody(`\n\n--- Forwarded Message ---\nFrom: ${email.from}\nDate: ${new Date(email.receivedAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.bodyText || ''}`);
    setIsComposeOpen(true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAccountId && activeAccount?.status === 'ACTIVE') {
      fetchEmails(selectedAccountId, selectedFolder, searchQuery);
    }
  };

  // Inline Quota Save
  const handleSaveMailboxQuota = async (accountId: string) => {
    try {
      setSavingQuota(true);
      setNotification(null);
      const newQuotaBytes = Math.round(newQuotaGB * 1024 * 1024 * 1024);
      const res = await api.patch(`/accounts/${accountId}/quota`, {
        storageQuotaBytes: newQuotaBytes
      });
      if (res.data?.success) {
        setNotification({
          type: 'success',
          message: `Storage quota updated to ${newQuotaGB} GB!`
        });
        setEditingMailboxId(null);
        await fetchAccounts();
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to update storage quota'
      });
    } finally {
      setSavingQuota(false);
    }
  };

  // Launch Webmail for specific account
  const openWebmailForAccount = (acc: ConnectedAccount) => {
    setSelectedAccountId(acc.id);
    setViewMode('webmail');
  };

  // Helper for sender initials
  const getInitials = (fromText: string) => {
    const clean = fromText.replace(/<.*?>/, '').replace(/"/g, '').trim();
    const parts = clean.split(' ').filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (clean[0] || 'M').toUpperCase();
  };

  const getAvatarGradient = (str: string) => {
    const gradients = [
      'from-blue-500 to-indigo-600',
      'from-emerald-500 to-teal-600',
      'from-purple-500 to-violet-600',
      'from-amber-500 to-orange-600',
      'from-rose-500 to-pink-600',
      'from-cyan-500 to-blue-600',
      'from-fuchsia-500 to-purple-600'
    ];
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return gradients[Math.abs(hash) % gradients.length];
  };

  const folderNavItems = [
    { key: 'INBOX', label: 'Inbox', icon: Inbox },
    { key: 'SENT', label: 'Sent', icon: Send },
    { key: 'DRAFTS', label: 'Drafts', icon: FileText },
    { key: 'ARCHIVE', label: 'Archive', icon: Archive },
    { key: 'TRASH', label: 'Trash', icon: Trash2 }
  ];

  // Storage metrics
  const totalCapacityGB = toGB(userQuota?.totalBytes);
  const totalAllocatedGB = toGB(userQuota?.allocatedBytes);
  const totalUsedGB = toGB(userQuota?.usedBytes);
  const remainingFreeGB = Math.max(0, Number((totalCapacityGB - totalAllocatedGB).toFixed(2)));
  const allocatedPercent = totalCapacityGB > 0 ? Math.min(100, Math.round((totalAllocatedGB / totalCapacityGB) * 100)) : 0;

  // Filtered mailboxes
  const filteredMailboxes = accounts.filter((acc) => {
    if (!mailboxSearch) return true;
    const q = mailboxSearch.toLowerCase();
    return acc.email.toLowerCase().includes(q) || (acc.displayName || '').toLowerCase().includes(q);
  });

  const userDomains = useMemo(() => {
    return Array.from(new Set(accounts.map((a) => a.email.split('@')[1]?.toLowerCase()).filter(Boolean)));
  }, [accounts]);

  const domainFilteredMailboxes = useMemo(() => {
    if (!selectedDomainView) return accounts;
    return accounts.filter((acc) => {
      const dom = acc.email.split('@')[1]?.toLowerCase();
      if (dom !== selectedDomainView.toLowerCase()) return false;
      if (!mailboxSearch) return true;
      const q = mailboxSearch.toLowerCase();
      return acc.email.toLowerCase().includes(q) || (acc.displayName || '').toLowerCase().includes(q);
    });
  }, [accounts, selectedDomainView, mailboxSearch]);

  const primaryDomain = selectedDomainView || userDomains[0] || (user?.email?.split('@')[1]) || 'yourdomain.com';

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-50 dark:bg-[#070a13] text-slate-800 dark:text-slate-100 overflow-hidden font-sans select-none transition-colors duration-200">
      {/* GLOBAL NAVBAR */}
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0e17]/95 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between shrink-0 z-30 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white block leading-none">
              Unified Mail Hub
            </span>
            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold tracking-wide uppercase">
              Cloud Mailbox &amp; Storage Portal
            </span>
          </div>
        </div>

        {/* Right Nav Actions */}
        <div className="flex items-center gap-2.5">
          {/* Switch View Toggle (If in Webmail mode, show back button) */}
          {viewMode === 'webmail' && (
            <button
              onClick={() => setViewMode('manager')}
              className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition flex items-center gap-1.5 shadow-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Mailboxes
            </button>
          )}

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'Dark Mode' : 'Light Mode'}`}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4 text-indigo-600" />
            ) : (
              <Sun className="w-4 h-4 text-amber-400" />
            )}
          </button>

          {/* Admin link (if admin) */}
          {(user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN') && (
            <Link
              href="/admin"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400 dark:hover:bg-amber-500/20 transition shadow-sm"
            >
              <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Admin Console
            </Link>
          )}

          {/* User Profile Badge */}
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs shadow-sm">
            <div className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center">
              {getInitials(user?.name || user?.email || 'User')}
            </div>
            <span className="font-bold text-slate-800 dark:text-slate-200">{user?.email}</span>
          </div>

          <button
            onClick={() => logout()}
            title="Sign Out"
            className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 text-xs font-bold transition flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* GLOBAL NOTIFICATION BANNER */}
      {notification && (
        <div
          className={`px-6 py-2.5 text-xs flex items-center justify-between border-b shrink-0 ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20 text-red-800 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white px-2 font-bold"
          >
            &times;
          </button>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {viewMode === 'manager' ? (
          /* ========================================================================= */
          /* 1. HOSTINGER EMAIL ACCOUNTS & STORAGE MANAGEMENT DASHBOARD               */
          /* ========================================================================= */
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 max-w-7xl mx-auto w-full space-y-6">
            {/* Hostinger Breadcrumbs */}
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {selectedDomainView ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSelectedDomainView(null)}
                    className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
                  >
                    <Globe className="w-3.5 h-3.5" /> All Domains
                  </button>
                  <span>&gt;</span>
                  <span className="text-slate-800 dark:text-slate-200 font-extrabold font-mono">{selectedDomainView}</span>
                  <span>&gt;</span>
                  <span>Mailboxes</span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-bold">
                    <Globe className="w-3.5 h-3.5" /> Emails
                  </span>
                  <span>&gt;</span>
                  <span className="text-slate-800 dark:text-slate-200 font-bold">Domains Overview</span>
                </>
              )}
            </div>

            {/* Hostinger Domain Management Hero Card */}
            <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-purple-900 via-indigo-950 to-slate-950 text-white shadow-2xl relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-6 border border-indigo-500/20">
              <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

              <div className="space-y-2 z-10">
                {selectedDomainView && (
                  <button
                    type="button"
                    onClick={() => setSelectedDomainView(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition flex items-center gap-1.5 w-fit mb-2"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to All Domains
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {selectedDomainView ? selectedDomainView : 'Hostinger Cloud Mail'}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-extrabold inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    {selectedDomainView ? 'Domain Active' : `${userDomains.length} Active Domain${userDomains.length === 1 ? '' : 's'}`}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight font-mono">
                  {selectedDomainView ? selectedDomainView : 'Your Email Domains'}
                </h1>
                <p className="text-xs sm:text-sm text-indigo-200/80 max-w-xl leading-relaxed">
                  {selectedDomainView
                    ? `Business mailboxes configured for @${selectedDomainView}.`
                    : 'Manage your connected business domains. Click "Mailboxes" on any domain to view and configure its email accounts.'}
                </p>
              </div>

              {/* PRIMARY ACTION BUTTONS */}
              <div className="flex flex-wrap items-center gap-2.5 z-10 shrink-0">
                {selectedDomainView && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDnsDomain(selectedDomainView);
                      setIsDnsModalOpen(true);
                    }}
                    className="px-4 py-3.5 rounded-2xl border border-white/20 hover:bg-white/10 text-white text-xs font-bold transition flex items-center gap-2"
                  >
                    <Globe className="w-4 h-4 text-sky-400" />
                    <span>DNS Settings</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsClaimModalOpen(true)}
                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-extrabold transition shadow-xl shadow-purple-600/30 flex items-center gap-2.5 active:scale-[0.98]"
                >
                  <Plus className="w-5 h-5 fill-white" />
                  <span>{selectedDomainView ? `+ Create Mailbox (@${selectedDomainView})` : 'Claim Free Email / Add Domain'}</span>
                </button>
              </div>
            </div>

            {/* STORAGE OVERVIEW METRIC CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span>Total Account Storage</span>
                  <Database className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
                  {totalCapacityGB} GB
                </div>
                <p className="text-[10px] text-slate-400 mt-1">Full account allotment</p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span>Assigned Storage</span>
                  <HardDrive className="w-4 h-4 text-indigo-500" />
                </div>
                <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                  {totalAllocatedGB} GB
                </div>
                <p className="text-[10px] text-slate-400 mt-1">{allocatedPercent}% of total capacity</p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span>Storage Used</span>
                  <Layers className="w-4 h-4 text-sky-500" />
                </div>
                <div className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 font-mono">
                  {totalUsedGB} GB
                </div>
                <p className="text-[10px] text-slate-400 mt-1">Actual email data stored</p>
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1">
                  <span>Available Free to Assign</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                  {remainingFreeGB} GB
                </div>
                <p className="text-[10px] text-slate-400 mt-1">Free to allocate to emails</p>
              </div>
            </div>

            {/* STORAGE PROGRESS BAR CARD */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-indigo-500" />
                  Account Storage Allotment Breakdown
                </span>
                <span className="font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                  {totalAllocatedGB} GB Assigned of {totalCapacityGB} GB Total
                </span>
              </div>

              <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <div
                  style={{ width: `${allocatedPercent}%` }}
                  className="h-full bg-gradient-to-r from-indigo-500 to-violet-600 transition-all duration-300"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" />
                  Allocated: <strong>{totalAllocatedGB} GB</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" />
                  Used Data: <strong>{totalUsedGB} GB</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  Available: <strong>{remainingFreeGB} GB</strong>
                </span>
              </div>
            </div>

            {/* 1. HOSTINGER-STYLE VIEW: DOMAINS VIEW VS SPECIFIC DOMAIN MAILBOXES VIEW */}
            {!selectedDomainView ? (
              /* DOMAINS LIST VIEW (Hostinger style: user sees their domains first) */
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Globe className="w-5 h-5 text-indigo-500" />
                      <span>Connected Domains ({userDomains.length})</span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Manage your domains. Click &quot;Mailboxes&quot; on any domain to view and configure its email accounts.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={handleSyncHostingerMailboxes}
                      disabled={isSyncingHostinger}
                      className="px-3.5 py-1.5 rounded-xl border border-purple-200 dark:border-purple-500/30 bg-purple-50 hover:bg-purple-100 dark:bg-purple-600/20 dark:hover:bg-purple-600/30 text-purple-700 dark:text-purple-300 text-xs font-bold transition flex items-center gap-1.5 shadow-sm whitespace-nowrap disabled:opacity-50"
                      title="Import & synchronize all active mailboxes directly from Hostinger"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingHostinger ? 'animate-spin' : ''}`} />
                      <span>{isSyncingHostinger ? 'Syncing...' : 'Sync Hostinger'}</span>
                    </button>

                    <button
                      onClick={fetchAccounts}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-sm"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => setIsClaimModalOpen(true)}
                      className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Domain / Email</span>
                    </button>
                  </div>
                </div>

                {loadingAccounts ? (
                  <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                    <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
                    <p className="text-xs">Loading your domains...</p>
                  </div>
                ) : userDomains.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#0c121e] border border-dashed border-slate-300 dark:border-slate-800 space-y-4 shadow-sm">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                      <Globe className="w-7 h-7" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                        No Domains Added Yet
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
                        Claim your free business email or connect your domain to get started.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsClaimModalOpen(true)}
                      className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-purple-600/25 inline-flex items-center gap-2"
                    >
                      <Gift className="w-4 h-4" /> Claim Free Email
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {userDomains.map((domain) => {
                      const domainAccounts = accounts.filter(
                        (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
                      );
                      const activeCount = domainAccounts.filter((a) => a.status === 'ACTIVE').length;
                      const hasPending = domainAccounts.some((a) => a.status === 'PENDING_SETUP');
                      const totalDomainQuotaGB = domainAccounts.reduce(
                        (sum, a) => sum + toGB(a.storageQuotaBytes),
                        0
                      );

                      return (
                        <div
                          key={domain}
                          onClick={() => setSelectedDomainView(domain)}
                          className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 hover:border-indigo-500/50 hover:shadow-lg transition-all duration-200 cursor-pointer group flex flex-col md:flex-row items-start md:items-center justify-between gap-5"
                        >
                          <div className="flex items-center gap-4 min-w-0">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 text-white flex items-center justify-center font-bold text-lg shadow-md shrink-0">
                              <Globe className="w-6 h-6" />
                            </div>

                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <h3 className="font-mono font-extrabold text-base text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition truncate">
                                  {domain}
                                </h3>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                                    activeCount > 0
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                                      : hasPending
                                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {activeCount > 0
                                    ? '✓ Active & Connected'
                                    : hasPending
                                    ? '⏳ DNS Setup Pending'
                                    : 'Inactive'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                                <span className="flex items-center gap-1 font-medium">
                                  <Mail className="w-3.5 h-3.5 text-indigo-500" />
                                  <strong>{domainAccounts.length}</strong> {domainAccounts.length === 1 ? 'Mailbox' : 'Mailboxes'}
                                </span>
                                <span>&bull;</span>
                                <span className="flex items-center gap-1 font-medium">
                                  <HardDrive className="w-3.5 h-3.5 text-purple-500" />
                                  <strong>{totalDomainQuotaGB} GB</strong> Assigned
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 w-full md:w-auto justify-end" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDnsDomain(domain);
                                setIsDnsModalOpen(true);
                              }}
                              className="px-3.5 py-2 rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50/50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-xs font-bold text-sky-700 dark:text-sky-300 transition flex items-center gap-1.5"
                              title="View DNS Records for this domain"
                            >
                              <Globe className="w-3.5 h-3.5 text-sky-500" />
                              <span>DNS Records</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDomainView(domain);
                                setIsClaimModalOpen(true);
                              }}
                              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5 text-indigo-500" />
                              <span>+ Add Mailbox</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setSelectedDomainView(domain)}
                              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/25 flex items-center gap-1.5 active:scale-95"
                            >
                              <span>Mailboxes</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* 2. MAILBOXES FOR SELECTED DOMAIN */
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <button
                        onClick={() => setSelectedDomainView(null)}
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" /> All Domains
                      </button>
                      <span className="text-slate-400 text-xs">/</span>
                      <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                        {selectedDomainView}
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      Mailboxes for {selectedDomainView} ({domainFilteredMailboxes.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Manage mailboxes, storage allocation, and open webmail for @{selectedDomainView}.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={mailboxSearch}
                        onChange={(e) => setMailboxSearch(e.target.value)}
                        placeholder={`Search @${selectedDomainView}...`}
                        className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm"
                      />
                    </div>

                    <button
                      onClick={() => {
                        setSelectedDnsDomain(selectedDomainView);
                        setIsDnsModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-bold transition flex items-center gap-1.5 shadow-sm whitespace-nowrap"
                    >
                      <Globe className="w-3.5 h-3.5 text-sky-500" />
                      <span>DNS</span>
                    </button>

                    <button
                      onClick={() => setIsClaimModalOpen(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Create Mailbox</span>
                    </button>
                  </div>
                </div>

                {loadingAccounts ? (
                  <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
                    <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
                    <p className="text-xs">Loading mailboxes...</p>
                  </div>
                ) : domainFilteredMailboxes.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl bg-white dark:bg-[#0c121e] border border-dashed border-slate-300 dark:border-slate-800 space-y-4 shadow-sm">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                      <Mail className="w-7 h-7" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                        No Mailboxes for @{selectedDomainView}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
                        Click below to create your first email address on @{selectedDomainView}.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsClaimModalOpen(true)}
                      className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-purple-600/25 inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Create Mailbox (@{selectedDomainView})
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {domainFilteredMailboxes.map((acc) => {
                    const accQuotaGB = toGB(acc.storageQuotaBytes);
                    const accUsedGB = toGB(acc.storageUsedBytes);
                    const usagePercent = accQuotaGB > 0 ? Math.min(100, Math.round((accUsedGB / accQuotaGB) * 100)) : 0;
                    const isEditing = editingMailboxId === acc.id;
                    const maxAllowed = accQuotaGB + remainingFreeGB;

                    return (
                      <div
                        key={acc.id}
                        onClick={() => {
                          if (acc.status === 'ACTIVE') {
                            openWebmailForAccount(acc);
                          }
                        }}
                        className={`p-5 rounded-2xl bg-white dark:bg-[#0c121e] border transition-all duration-200 shadow-sm cursor-pointer group hover:border-indigo-500/50 hover:shadow-lg ${
                          acc.status === 'PENDING_SETUP'
                            ? 'border-amber-200 dark:border-amber-500/25'
                            : acc.status === 'REJECTED'
                            ? 'border-red-200 dark:border-red-500/25'
                            : 'border-slate-200 dark:border-slate-800/80 hover:bg-slate-50/50 dark:hover:bg-[#0e1626]/50'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
                          {/* Left: Email Details & Status */}
                          <div className="flex items-start gap-3.5 flex-1 min-w-0">
                            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-md font-extrabold text-sm uppercase mt-0.5">
                              {acc.email.substring(0, 2).toUpperCase()}
                            </div>

                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white font-mono truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                                  {acc.email}
                                </h3>

                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border ${
                                    acc.status === 'ACTIVE'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30'
                                      : acc.status === 'PENDING_SETUP'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30'
                                      : acc.status === 'REJECTED'
                                      ? 'bg-red-50 text-red-700 border-red-200 dark:border-red-500/10 dark:text-red-400 dark:border-red-500/30'
                                      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {acc.status === 'ACTIVE'
                                    ? '✓ Active & Live'
                                    : acc.status === 'PENDING_SETUP'
                                    ? '⏳ Awaiting Admin DNS Setup'
                                    : acc.status === 'REJECTED'
                                    ? '✗ Setup Declined'
                                    : acc.status}
                                </span>

                                {(acc.adminNotes?.includes('External Domain') || acc.email.includes('tanabanafabrics.com')) ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const dom = acc.email.split('@')[1];
                                      setSelectedDnsDomain(dom);
                                      setIsDnsModalOpen(true);
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 flex items-center gap-1 hover:bg-amber-100 transition"
                                    title="Click to view DNS MX & SPF records to add at your domain registrar"
                                  >
                                    <AlertCircle className="w-3 h-3 text-amber-600" />
                                    <span>External Registrar DNS</span>
                                  </button>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-50 text-purple-700 dark:bg-purple-600/10 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 flex items-center gap-1">
                                    <Zap className="w-3 h-3 text-purple-600" />
                                    <span>Hostinger Cloud</span>
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {acc.displayName || acc.email} &bull; {acc.emailCount || 0} messages synced
                              </p>

                              {/* Admin notes if pending or rejected */}
                              {acc.adminNotes && (
                                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2 mt-2">
                                  <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                                  <div className="leading-relaxed">
                                    <strong className="font-bold">Admin Status Note:</strong> {acc.adminNotes}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Center: Storage Assigned & Used */}
                          <div className="w-full lg:w-72 p-3.5 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800/80 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-700 dark:text-slate-300">
                                Storage Assigned:
                              </span>
                              <span className="font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                                {accQuotaGB} GB
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                              <div
                                style={{ width: `${Math.max(3, usagePercent)}%` }}
                                className="h-full bg-gradient-to-r from-indigo-500 to-sky-500"
                              />
                            </div>

                            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                              <span>Used: <strong className="text-slate-700 dark:text-slate-300">{formatStorage(acc.storageUsedBytes)}</strong></span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Local Platform Vault</span>
                            </div>
                          </div>

                          {/* Right: Actions */}
                          <div className="flex items-center gap-2 w-full lg:w-auto justify-end" onClick={(e) => e.stopPropagation()}>
                            {/* Adjust Storage Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isEditing) {
                                  setEditingMailboxId(null);
                                } else {
                                  setEditingMailboxId(acc.id);
                                  setNewQuotaGB(Math.max(1, Math.round(accQuotaGB)));
                                }
                              }}
                              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1.5"
                            >
                              <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                              <span>{isEditing ? 'Cancel' : 'Adjust Storage'}</span>
                            </button>

                            {/* Domain DNS Records Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const dom = acc.email.split('@')[1];
                                setSelectedDnsDomain(dom);
                                setIsDnsModalOpen(true);
                              }}
                              className="px-3 py-2 rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50/50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-xs font-bold text-sky-700 dark:text-sky-300 transition flex items-center gap-1.5"
                              title="View & Add DNS Records for this Domain"
                            >
                              <Globe className="w-3.5 h-3.5 text-sky-500" />
                              <span>DNS Records</span>
                            </button>

                            {/* Open Webmail or Check Status */}
                            {acc.status === 'ACTIVE' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openWebmailForAccount(acc);
                                }}
                                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/25 flex items-center gap-1.5 active:scale-95"
                              >
                                <span>Webmail</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </button>
                            ) : acc.status === 'PENDING_SETUP' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  fetchAccounts();
                                }}
                                className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-xs font-bold transition flex items-center gap-1.5"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Check Status</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsConnectModalOpen(true);
                                }}
                                className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30 text-xs font-bold transition"
                              >
                                Re-submit Request
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline Quota Adjustment Box */}
                        {isEditing && (
                          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3 bg-slate-50 dark:bg-[#070b14] p-4 rounded-xl">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                Set Storage Quota for {acc.email}:
                              </span>
                              <span className="font-extrabold text-indigo-600 dark:text-indigo-400 font-mono text-sm">
                                {newQuotaGB} GB
                              </span>
                            </div>

                            <input
                              type="range"
                              min={1}
                              max={Math.max(1, Math.floor(maxAllowed))}
                              step={1}
                              value={newQuotaGB}
                              onChange={(e) => setNewQuotaGB(Number(e.target.value))}
                              className="w-full accent-indigo-600 cursor-pointer"
                            />

                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span>Min: 1 GB</span>
                              <span>Max Available: {Math.floor(maxAllowed)} GB</span>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingMailboxId(null)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingQuota}
                                onClick={() => handleSaveMailboxQuota(acc.id)}
                                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/20"
                              >
                                {savingQuota ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                Save New Quota
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </div>
        ) : (
          /* ========================================================================= */
          /* 2. FULL WEBMAIL INBOX VIEW (ACTIVE WHEN USER CLICKS "OPEN WEBMAIL")       */
          /* ========================================================================= */
          <div className="flex-1 flex overflow-hidden">
            {/* MOBILE BACKDROP OVERLAY */}
            {isMobileSidebarOpen && (
              <div
                onClick={() => setIsMobileSidebarOpen(false)}
                className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
              />
            )}

            {/* WEBMAIL SIDEBAR */}
            <aside
              className={`fixed md:relative z-50 inset-y-0 left-0 w-64 bg-white dark:bg-[#0c121e] border-r border-slate-200 dark:border-slate-800/80 flex flex-col justify-between shrink-0 shadow-sm transition-transform duration-200 ease-in-out ${
                isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
              }`}
            >
              <div className="flex flex-col h-full overflow-hidden">
                {/* Back to Manager Button */}
                <div className="p-3 border-b border-slate-200 dark:border-slate-800">
                  <button
                    onClick={() => setViewMode('manager')}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition flex items-center gap-2 shadow-sm"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back to My Mailboxes
                  </button>
                </div>

                {/* Account Switcher */}
                <div className="p-3 border-b border-slate-200 dark:border-slate-800/60 bg-slate-50/70 dark:bg-[#090d16] relative space-y-2">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1">
                    Active Webmail Account
                  </div>

                  <button
                    onClick={() => setIsAccountMenuOpen(!isAccountMenuOpen)}
                    className="w-full flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 text-left transition shadow-sm"
                  >
                    <div className="flex items-center gap-2 overflow-hidden pr-1">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                      <div className="overflow-hidden">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {activeAccount?.email}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono truncate">
                          {toGB(activeAccount?.storageQuotaBytes)} GB Assigned
                        </p>
                      </div>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>

                  {/* Dropdown */}
                  {isAccountMenuOpen && (
                    <div className="absolute top-full left-3 right-3 mt-1 bg-white dark:bg-[#0e1524] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1 z-50">
                      {accounts.filter((a) => a.status === 'ACTIVE').map((acc) => (
                        <button
                          key={acc.id}
                          onClick={() => {
                            setSelectedAccountId(acc.id);
                            setIsAccountMenuOpen(false);
                          }}
                          className={`w-full p-2 text-left text-xs rounded-lg truncate flex items-center justify-between ${
                            activeAccount?.id === acc.id ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-600/20 dark:text-white font-bold' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate">{acc.email}</span>
                          {activeAccount?.id === acc.id && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Primary Compose Action */}
                <div className="p-3">
                  <button
                    onClick={() => {
                      setComposeTo('');
                      setComposeSubject('');
                      setComposeBody('');
                      setIsComposeOpen(true);
                    }}
                    className="w-full py-2.5 px-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition shadow-md shadow-indigo-500/25 active:scale-[0.98]"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>Compose Email</span>
                  </button>
                </div>

                {/* Folders List */}
                <div className="px-3 flex-1 overflow-y-auto space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 py-1">
                    Mailboxes
                  </div>

                  {folderNavItems.map((f) => {
                    const Icon = f.icon;
                    const isCurrent = selectedFolder === f.key;
                    const counts = folderCounts[f.key];
                    const total = counts?.total || 0;
                    const unread = counts?.unread || 0;

                    return (
                      <button
                        key={f.key}
                        onClick={() => {
                          setSelectedFolder(f.key as FolderName);
                          setSelectedEmail(null);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition ${
                          isCurrent
                            ? 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className={`w-4 h-4 ${isCurrent ? 'text-white' : 'text-slate-400'}`} />
                          <span>{f.label}</span>
                        </div>
                        {total > 0 && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${isCurrent ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}>
                            {unread > 0 ? `${unread} / ${total}` : total}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            {/* WEBMAIL WORKSPACE: EMAIL LIST + READER */}
            <div className="flex-1 flex overflow-hidden">
              {/* Email List Column */}
              <section className={`border-r border-slate-200 dark:border-slate-800/80 flex flex-col shrink-0 bg-slate-50/50 dark:bg-[#0b101b] transition-all ${selectedEmail ? 'hidden md:flex md:w-80 lg:w-96' : 'w-full md:w-80 lg:w-96'}`}>
                {/* Search Bar */}
                <form onSubmit={handleSearchSubmit} className="p-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search messages..."
                      className="w-full bg-slate-100 dark:bg-[#0d131f] border border-slate-200 dark:border-slate-800 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                </form>

                {/* Emails */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
                  {loadingEmails ? (
                    <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-indigo-500" />
                      <span>Loading messages...</span>
                    </div>
                  ) : emails.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      No emails found in {selectedFolder}.
                    </div>
                  ) : (
                    emails.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => handleSelectEmail(item)}
                        className={`p-3.5 cursor-pointer transition ${
                          selectedEmail?.id === item.id
                            ? 'bg-indigo-50/80 dark:bg-indigo-600/15 border-l-4 border-l-indigo-600'
                            : !item.isRead
                            ? 'bg-white dark:bg-[#0c121e] font-bold'
                            : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="text-xs truncate font-bold text-slate-900 dark:text-white">
                            {item.from.replace(/<.*?>/, '').replace(/"/g, '') || item.from}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(item.receivedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        </div>
                        <h4 className="text-xs truncate mb-0.5 font-medium text-slate-800 dark:text-slate-200">
                          {item.subject || '(No Subject)'}
                        </h4>
                        <p className="text-[11px] text-slate-400 truncate">
                          {item.snippet || item.bodyText || ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Email Reader Column */}
              <main className="flex-1 flex flex-col bg-white dark:bg-[#070a13] overflow-hidden">
                {selectedEmail ? (
                  <div className="flex-1 flex flex-col h-full overflow-hidden">
                    {/* Toolbar */}
                    <div className="h-12 border-b border-slate-200 dark:border-slate-800 px-4 flex items-center justify-between shrink-0 bg-white dark:bg-[#0a0e17]">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedEmail(null)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 md:hidden"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleReply(selectedEmail)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg flex items-center gap-1.5"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5 text-indigo-500" /> Reply
                        </button>
                        <button
                          onClick={() => handleForward(selectedEmail)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg flex items-center gap-1.5"
                        >
                          <CornerUpRight className="w-3.5 h-3.5 text-indigo-500" /> Forward
                        </button>
                        <button
                          onClick={() => handleDeleteEmail(selectedEmail.id)}
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Email Content */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                      <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
                        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                          {selectedEmail.subject || '(No Subject)'}
                        </h2>
                        <div className="text-xs text-slate-500 mt-1">
                          From: <strong className="text-slate-800 dark:text-slate-200">{selectedEmail.from}</strong>
                        </div>
                      </div>

                      <div className="text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                        {selectedEmail.bodyHtml ? (
                          <div dangerouslySetInnerHTML={{ __html: selectedEmail.bodyHtml }} />
                        ) : (
                          <pre className="font-sans whitespace-pre-wrap">{selectedEmail.bodyText || ''}</pre>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col justify-center items-center text-center p-8 text-slate-400">
                    <Mail className="w-8 h-8 mb-2" />
                    <p className="text-xs">Select an email to read</p>
                  </div>
                )}
              </main>
            </div>
          </div>
        )}
      </div>

      {/* MODALS */}
      <ClaimFreeEmailModal
        isOpen={isClaimModalOpen}
        onClose={() => setIsClaimModalOpen(false)}
        onAccountClaimed={fetchAccounts}
        domainsList={userDomains.length > 0 ? userDomains : ['techsolutionor.com']}
        remainingFreeGB={remainingFreeGB}
        preselectedDomain={selectedDomainView || undefined}
        onOpenWebmailForAccount={(email) => {
          const matched = accounts.find((a) => a.email === email);
          if (matched) {
            openWebmailForAccount(matched);
          }
        }}
        onOpenDnsForDomain={(dom) => {
          setSelectedDnsDomain(dom);
          setIsDnsModalOpen(true);
        }}
      />

      <ConnectAccountModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onAccountConnected={fetchAccounts}
        existingDomains={userDomains}
        remainingFreeGB={remainingFreeGB}
        onOpenWebmailForAccount={(email) => {
          const matched = accounts.find((a) => a.email === email);
          if (matched) {
            openWebmailForAccount(matched);
          }
        }}
        onOpenDnsForDomain={(dom) => {
          setIsConnectModalOpen(false);
          setSelectedDnsDomain(dom);
          setIsDnsModalOpen(true);
        }}
      />

      <DomainDnsModal
        isOpen={isDnsModalOpen}
        onClose={() => setIsDnsModalOpen(false)}
        defaultDomain={selectedDnsDomain || primaryDomain}
        domainsList={userDomains.length > 0 ? userDomains : ['techsolutionor.com']}
      />

      <UserStorageModal
        isOpen={isStorageModalOpen}
        onClose={() => setIsStorageModalOpen(false)}
        onQuotaUpdated={fetchAccounts}
      />

      <ComposeModal
        isOpen={isComposeOpen}
        onClose={() => setIsComposeOpen(false)}
        accounts={accounts.filter((a) => a.status === 'ACTIVE') as any}
        defaultAccountId={activeAccount?.status === 'ACTIVE' ? selectedAccountId : undefined}
        initialTo={composeTo}
        initialSubject={composeSubject}
        initialBody={composeBody}
        onEmailSent={() => {
          if (selectedAccountId) {
            fetchFolderCounts(selectedAccountId);
            fetchEmails(selectedAccountId, selectedFolder, searchQuery);
          }
        }}
      />
    </div>
  );
}
