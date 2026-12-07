'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Inbox,
  Send,
  FileText,
  Trash2,
  Star,
  Search,
  RefreshCw,
  LogOut,
  Sun,
  Moon,
  Mail,
  User,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ArrowLeft,
  X,
  Paperclip,
  Reply,
  Forward,
  HardDrive,
  Globe,
  Pencil,
  Save
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { DomainDnsModal } from '@/components/DomainDnsModal';
import { RichTextEditor, htmlToPlainText } from '@/components/RichTextEditor';
import { RecipientCheck } from '@/components/RecipientCheck';

interface ConnectedAccount {
  id: string;
  email: string;
  displayName?: string | null;
  status: string;
  storageQuotaBytes: string;
  storageUsedBytes: string;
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

type FolderName = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'TRASH' | 'SPAM';

export default function DedicatedWebmailPage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [activeAccount, setActiveAccount] = useState<ConnectedAccount | null>(null);
  const [loadingAccount, setLoadingAccount] = useState(true);

  const [selectedFolder, setSelectedFolder] = useState<FolderName>('INBOX');
  const [folderCounts, setFolderCounts] = useState<Record<string, { total: number; unread: number }>>({});
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [totalEmails, setTotalEmails] = useState<number>(0);
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Compose Modal State
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeDraftId, setComposeDraftId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  // Notification Banner & Domain DNS Status
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [domainDnsAlert, setDomainDnsAlert] = useState<{ domain: string; pendingCount: number; totalCount: number } | null>(null);
  const [isDnsModalOpen, setIsDnsModalOpen] = useState(false);

  const checkActiveDomainDns = async (emailAddr: string) => {
    const dom = emailAddr.split('@')[1]?.trim().toLowerCase();
    if (!dom) return;
    try {
      const dnsRes = await api.get(`/hostinger/dns/${dom}`);
      if (dnsRes.data?.success && dnsRes.data.data) {
        const d = dnsRes.data.data;
        const recs = Array.isArray(d.records) ? d.records : [];
        const pendingCount =
          typeof d.pendingCount === 'number'
            ? d.pendingCount
            : recs.filter((r: any) => r.status === 'PENDING').length;
        if (!d.isConfigured && recs.length > 0 && pendingCount > 0) {
          setDomainDnsAlert({ domain: dom, pendingCount, totalCount: recs.length });
        } else {
          setDomainDnsAlert(null);
        }
      }
    } catch {}
  };

  // 1. Initial Load: Retrieve Active Mailbox
  useEffect(() => {
    async function loadMailbox() {
      setLoadingAccount(true);
      try {
        const urlAccountId =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('accountId')
            : null;
        const storedAccountId =
          urlAccountId ||
          (typeof window !== 'undefined' ? localStorage.getItem('webmail_active_account_id') : null);

        // Fetch accounts
        const res = await api.get('/accounts');
        if (res.data?.success) {
          const accounts: ConnectedAccount[] = res.data.data;
          const activeAccounts = accounts.filter(a => a.status === 'ACTIVE');

          if (activeAccounts.length === 0) {
            router.push('/webmail/login');
            return;
          }

          let matched = activeAccounts.find(a => a.id === storedAccountId);
          if (!matched) {
            matched = activeAccounts[0];
          }
          if (typeof window !== 'undefined') {
            localStorage.setItem('webmail_active_account_id', matched.id);
            localStorage.setItem('webmail_mailbox_email', matched.email);
          }
          setActiveAccount(matched);
          checkActiveDomainDns(matched.email);
        } else {
          router.push('/webmail/login');
        }
      } catch {
        router.push('/webmail/login');
      } finally {
        setLoadingAccount(false);
      }
    }

    loadMailbox();
  }, [router]);

  // 2. Fetch folder counts and emails when activeAccount or selectedFolder changes
  useEffect(() => {
    if (activeAccount) {
      fetchFolderCounts(activeAccount.id);
      fetchEmails(activeAccount.id, selectedFolder, searchQuery);
    }
  }, [activeAccount, selectedFolder]);

  // ESC closes the open email (Hostinger-style) — but never while the
  // compose box or DNS modal is open, so a half-written mail is not lost.
  useEffect(() => {
    if (!selectedEmail || isComposeOpen || isDnsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      setSelectedEmail(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEmail, isComposeOpen, isDnsModalOpen]);

  const fetchFolderCounts = async (accountId: string) => {
    try {
      const res = await api.get('/emails/folder-counts', { params: { accountId } });
      if (res.data?.success) {
        setFolderCounts(res.data.data);
      }
    } catch {}
  };

  const fetchEmails = async (accountId: string, folder: FolderName, search?: string) => {
    setLoadingEmails(true);
    try {
      const params: any = { accountId, folder, page: 1, limit: 50 };
      if (search && search.trim()) params.search = search.trim();

      const res = await api.get('/emails', { params });
      if (res.data?.success) {
        setEmails(res.data.data.emails || []);
        setTotalEmails(res.data.data.total || 0);

        // Auto select first email on desktop if available
        if (res.data.data.emails?.length > 0 && !selectedEmail) {
          setSelectedEmail(res.data.data.emails[0]);
        }
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to fetch mailbox messages.'
      });
    } finally {
      setLoadingEmails(false);
    }
  };

  const handleSync = async () => {
    if (!activeAccount) return;
    setSyncing(true);
    try {
      await api.post('/emails/sync', { accountId: activeAccount.id, syncType: 'recent' });
      await fetchFolderCounts(activeAccount.id);
      await fetchEmails(activeAccount.id, selectedFolder, searchQuery);
      setNotification({ type: 'success', message: 'Mailbox synchronized with mail server.' });
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Sync request failed.'
      });
    } finally {
      setSyncing(false);
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const handleToggleRead = async (emailId: string, currentStatus: boolean) => {
    try {
      await api.patch(`/emails/${emailId}/read`, { isRead: !currentStatus });
      setEmails(prev => prev.map(e => (e.id === emailId ? { ...e, isRead: !currentStatus } : e)));
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(prev => (prev ? { ...prev, isRead: !currentStatus } : null));
      }
      if (activeAccount) fetchFolderCounts(activeAccount.id);
    } catch {}
  };

  const handleToggleStar = async (emailId: string, currentStatus: boolean) => {
    try {
      await api.patch(`/emails/${emailId}/star`, { isStarred: !currentStatus });
      setEmails(prev => prev.map(e => (e.id === emailId ? { ...e, isStarred: !currentStatus } : e)));
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(prev => (prev ? { ...prev, isStarred: !currentStatus } : null));
      }
    } catch {}
  };

  const handleMoveToTrash = async (emailId: string) => {
    try {
      await api.patch(`/emails/${emailId}/folder`, { targetFolder: 'TRASH' });
      setEmails(prev => prev.filter(e => e.id !== emailId));
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(null);
      }
      if (activeAccount) fetchFolderCounts(activeAccount.id);
      setNotification({ type: 'success', message: 'Message moved to Trash.' });
    } catch {
      setNotification({ type: 'error', message: 'Failed to move message.' });
    } finally {
      setTimeout(() => setNotification(null), 3000);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    if (!htmlToPlainText(composeBody)) {
      setNotification({ type: 'error', message: 'Please write a message before sending.' });
      setTimeout(() => setNotification(null), 5000);
      return;
    }
    setSending(true);

    try {
      await api.post('/emails/send', {
        accountId: activeAccount.id,
        to: composeTo.split(',').map(s => s.trim()).filter(Boolean),
        subject: composeSubject,
        bodyText: htmlToPlainText(composeBody),
        bodyHtml: composeBody
      });

      // A draft that has now been sent should not stay in Drafts.
      if (composeDraftId) {
        try {
          await api.delete(`/emails/${composeDraftId}`);
        } catch {
          // Non-fatal: the mail is sent, the old draft can be deleted manually.
        }
      }

      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeDraftId(null);
      setNotification({ type: 'success', message: 'Email sent successfully!' });
      if (selectedFolder === 'SENT') {
        fetchEmails(activeAccount.id, 'SENT');
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to dispatch email.'
      });
    } finally {
      setSending(false);
      setTimeout(() => setNotification(null), 5000);
    }
  };

  const handleSaveDraft = async () => {
    if (!activeAccount) return;
    setSavingDraft(true);

    try {
      await api.post('/emails/draft', {
        accountId: activeAccount.id,
        to: composeTo.split(',').map(s => s.trim()).filter(Boolean),
        subject: composeSubject,
        bodyText: htmlToPlainText(composeBody),
        bodyHtml: composeBody
      });

      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeDraftId(null);
      setNotification({ type: 'success', message: 'Draft saved — find it in the Drafts folder.' });
      fetchFolderCounts(activeAccount.id);
      if (selectedFolder === 'DRAFTS') {
        fetchEmails(activeAccount.id, 'DRAFTS');
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.response?.data?.error || 'Failed to save draft.'
      });
    } finally {
      setSavingDraft(false);
      setTimeout(() => setNotification(null), 5000);
    }
  };

  // Reopen a saved draft in the composer (body is already HTML).
  const handleEditDraft = (email: EmailItem) => {
    setComposeTo(Array.isArray(email.to) ? email.to.join(', ') : (email.to || ''));
    setComposeSubject(email.subject || '');
    setComposeBody(email.bodyHtml || email.bodyText || '');
    setComposeDraftId(email.id);
    setSelectedEmail(null);
    setIsComposeOpen(true);
  };

  const handleWebmailLogout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('webmail_active_account_id');
      localStorage.removeItem('webmail_mailbox_email');
    }
    logout();
    router.push('/webmail/login');
  };

  const toGB = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return 0;
    const bytes = Number(bytesStr);
    return Number((bytes / (1024 * 1024 * 1024)).toFixed(2));
  };

  const formatStorage = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return '0 MB';
    const bytes = Number(bytesStr);
    if (isNaN(bytes) || bytes <= 0) return '0 MB';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  if (loadingAccount) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#070a13] flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
        <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
          Connecting to Secure Webmail Session...
        </p>
      </div>
    );
  }

  const quotaGB = toGB(activeAccount?.storageQuotaBytes);
  const usedGB = toGB(activeAccount?.storageUsedBytes);
  const usagePercent = quotaGB > 0 ? Math.min(100, Math.round((usedGB / quotaGB) * 100)) : 0;

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-[#070a13] text-slate-900 dark:text-white overflow-hidden transition-colors duration-200">
      {/* 1. TOP NAV BAR */}
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0c121e]/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
            <Inbox className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm tracking-tight text-slate-950 dark:text-white">
                Webmail Portal
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>
            <p className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 font-bold truncate max-w-[200px] sm:max-w-xs">
              {activeAccount?.email}
            </p>
          </div>
        </div>

        {/* Center / Right controls */}
        <div className="flex items-center gap-3">
          {/* Storage usage */}
          <div
            title="Mailbox storage used"
            className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-[11px]"
          >
            <HardDrive className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="font-mono text-slate-800 dark:text-slate-200 font-bold leading-tight">
              {formatStorage(activeAccount?.storageUsedBytes)} / {toGB(activeAccount?.storageQuotaBytes)} GB ({usagePercent}%)
            </span>
            <div className="w-14 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden ml-1">
              <div
                style={{ width: `${Math.max(4, usagePercent)}%` }}
                className={`h-full ${usagePercent > 85 ? 'bg-amber-500' : 'bg-indigo-500'}`}
              />
            </div>
          </div>

          {/* Sync Button */}
          <button
            onClick={handleSync}
            disabled={syncing}
            title="Synchronize Mailbox"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-sm flex items-center gap-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-indigo-500' : ''}`} />
            <span className="hidden sm:inline">{syncing ? 'Syncing...' : 'Sync'}</span>
          </button>

          {/* Theme Switcher */}
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 shadow-sm"
          >
            {theme === 'light' ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>

          {/* Sign Out of Webmail */}
          <button
            onClick={handleWebmailLogout}
            title="Sign Out of Webmail"
            className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/20 text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Live Pending DNS Banner (if mailbox domain still has incomplete DNS) */}
      {domainDnsAlert && (
        <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-semibold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              DNS setup pending for <strong className="font-mono">{domainDnsAlert.domain}</strong> ({domainDnsAlert.pendingCount} of {domainDnsAlert.totalCount} mail records remaining) — emails may not deliver properly until added.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsDnsModalOpen(true)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-extrabold transition flex items-center gap-1.5"
          >
            <Globe className="w-3 h-3" />
            <span>View DNS Records</span>
          </button>
        </div>
      )}

      {/* Notification Toast */}
      {notification && (
        <div
          className={`px-4 py-2 text-xs font-bold flex items-center justify-between border-b ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{notification.message}</span>
          </div>
          <button onClick={() => setNotification(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. MAIN WEBMAIL BODY */}
      <div className="flex-1 flex overflow-hidden">
        {/* SIDEBAR */}
        <aside className="w-56 sm:w-64 bg-white dark:bg-[#0c121e] border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between shrink-0 p-3 sm:p-4">
          <div className="space-y-4">
            {/* New message Button */}
            <button
              onClick={() => {
                setComposeTo('');
                setComposeSubject('');
                setComposeBody('');
                setComposeDraftId(null);
                setIsComposeOpen(true);
              }}
              className="w-full py-2.5 px-4 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-violet-600/30 flex items-center justify-center gap-2 transition active:scale-[0.98]"
            >
              <Pencil className="w-4 h-4" />
              <span>New message</span>
            </button>

            {/* Folder Navigation */}
            <nav className="space-y-1">
              {[
                { name: 'INBOX' as FolderName, label: 'Inbox', icon: Inbox },
                { name: 'DRAFTS' as FolderName, label: 'Drafts', icon: FileText },
                { name: 'SENT' as FolderName, label: 'Sent', icon: Send },
                { name: 'SPAM' as FolderName, label: 'Spam', icon: AlertCircle },
                { name: 'TRASH' as FolderName, label: 'Trash', icon: Trash2 },
                { name: 'ARCHIVE' as FolderName, label: 'Archive', icon: Star }
              ].map(folder => {
                const Icon = folder.icon;
                const isSelected = selectedFolder === folder.name;
                const unread = folderCounts[folder.name]?.unread || 0;

                return (
                  <div key={folder.name} className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setSelectedFolder(folder.name);
                        setSelectedEmail(null);
                      }}
                      className={`flex-1 flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition ${
                        isSelected
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{folder.label}</span>
                      </div>
                      {unread > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                          {unread}
                        </span>
                      )}
                    </button>
                    {folder.name === 'INBOX' && (
                      <button
                        onClick={handleSync}
                        disabled={syncing}
                        title="Refresh inbox"
                        className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-indigo-500' : ''}`} />
                      </button>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          {/* Storage usage */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <p className="text-xs font-bold text-slate-900 dark:text-white">Storage</p>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {formatStorage(activeAccount?.storageUsedBytes)} of {toGB(activeAccount?.storageQuotaBytes)} GB
              </p>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                style={{ width: `${Math.max(4, usagePercent)}%` }}
                className={`h-full ${usagePercent > 85 ? 'bg-amber-500' : 'bg-indigo-500'}`}
              />
            </div>
          </div>
        </aside>

        {/* EMAIL LIST COLUMN */}
        <section className={`border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 bg-slate-50/50 dark:bg-[#0b101b] ${selectedEmail ? 'hidden md:flex md:w-80 lg:w-96' : 'w-full md:w-80 lg:w-96'}`}>
          {/* Search Box */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && activeAccount) {
                    fetchEmails(activeAccount.id, selectedFolder, searchQuery);
                  }
                }}
                placeholder="Search messages..."
                className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm"
              />
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {loadingEmails ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
                <span className="text-xs">Loading messages...</span>
              </div>
            ) : emails.length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-xs px-4">
                No messages found in {selectedFolder.toLowerCase()}.
              </div>
            ) : (
              emails.map(email => {
                const isSelected = selectedEmail?.id === email.id;
                return (
                  <div
                    key={email.id}
                    onClick={() => {
                      setSelectedEmail(email);
                      if (!email.isRead) {
                        handleToggleRead(email.id, false);
                      }
                    }}
                    className={`p-3.5 cursor-pointer transition ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-600/15 border-l-4 border-indigo-600'
                        : !email.isRead
                        ? 'bg-white dark:bg-[#0e1524] font-semibold'
                        : 'hover:bg-slate-100/60 dark:hover:bg-slate-900/40 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className={`truncate max-w-[170px] ${!email.isRead ? 'font-extrabold text-slate-900 dark:text-white' : ''}`}>
                        {email.from}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                        {new Date(email.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <p className={`text-xs truncate ${!email.isRead ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                      {email.subject || '(No Subject)'}
                    </p>

                    <p className="text-[11px] text-slate-400 truncate mt-1">
                      {email.snippet || email.bodyText || ''}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* EMAIL READING PANE */}
        <main className={`flex-1 flex flex-col bg-white dark:bg-[#0c121e] overflow-hidden ${!selectedEmail ? 'hidden md:flex items-center justify-center' : ''}`}>
          {!selectedEmail ? (
            <div className="text-center p-8 text-slate-400 space-y-2">
              <Mail className="w-12 h-12 mx-auto stroke-[1.2] text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-semibold">Select an email to read its contents</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              {/* Reader Header Actions */}
              <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-[#070b14] shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedEmail(null)}
                    className="md:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleToggleStar(selectedEmail.id, selectedEmail.isStarred)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 transition"
                    title={selectedEmail.isStarred ? 'Unstar' : 'Star'}
                  >
                    <Star className={`w-4 h-4 ${selectedEmail.isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>

                  <button
                    onClick={() => handleToggleRead(selectedEmail.id, selectedEmail.isRead)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 transition text-xs font-semibold"
                  >
                    Mark {selectedEmail.isRead ? 'Unread' : 'Read'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {selectedEmail.folder === 'DRAFTS' ? (
                    <button
                      onClick={() => handleEditDraft(selectedEmail)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit Draft</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setComposeTo(selectedEmail.from);
                        setComposeSubject(`Re: ${selectedEmail.subject}`);
                        setComposeBody('');
                        setComposeDraftId(null);
                        setIsComposeOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 text-xs font-bold hover:bg-indigo-100 flex items-center gap-1.5"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleMoveToTrash(selectedEmail.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 transition"
                    title="Move to Trash"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Reader Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                    {selectedEmail.subject || '(No Subject)'}
                  </h1>

                  <div className="mt-3 flex items-start justify-between text-xs border-b border-slate-100 dark:border-slate-800/80 pb-4">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        From: <span className="font-mono font-normal text-indigo-600 dark:text-indigo-400">{selectedEmail.from}</span>
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        To: {Array.isArray(selectedEmail.to) ? selectedEmail.to.join(', ') : selectedEmail.to || activeAccount?.email}
                      </p>
                    </div>

                    <div className="text-right text-[11px] text-slate-400 font-mono">
                      {new Date(selectedEmail.receivedAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Message Content */}
                <div className="prose dark:prose-invert max-w-none text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-sans">
                  {selectedEmail.bodyHtml ? (
                    <div
                      dangerouslySetInnerHTML={{ __html: selectedEmail.bodyHtml }}
                      className="overflow-x-auto"
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap font-sans bg-transparent p-0 m-0 border-0">
                      {selectedEmail.bodyText || selectedEmail.snippet || '(Empty message body)'}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* 3. COMPOSE EMAIL MODAL */}
      {isComposeOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#080d17]">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  New Message &bull; {activeAccount?.email}
                </h3>
              </div>
              <button
                onClick={() => setIsComposeOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendEmail} className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  To (Recipient Email)
                </label>
                <input
                  type="email"
                  required
                  value={composeTo}
                  onChange={e => setComposeTo(e.target.value)}
                  placeholder="recipient@example.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm"
                />
                {/* Does this recipient email exist / can it receive mail? */}
                <RecipientCheck emails={composeTo.split(',').map(s => s.trim()).filter(Boolean)} />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={composeSubject}
                  onChange={e => setComposeSubject(e.target.value)}
                  placeholder="Subject line..."
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Message Body
                </label>
                <RichTextEditor
                  value={composeBody}
                  onChange={setComposeBody}
                  placeholder="Write your email message here..."
                  disabled={sending || savingDraft}
                  className="bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsComposeOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100"
                  >
                    Discard
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    disabled={savingDraft || sending}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {savingDraft ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Draft</span>
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={sending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white text-xs font-extrabold transition shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                >
                  {sending ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending Email...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Message</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DomainDnsModal
        isOpen={isDnsModalOpen}
        onClose={() => {
          setIsDnsModalOpen(false);
          if (activeAccount?.email) {
            checkActiveDomainDns(activeAccount.email);
          }
        }}
        defaultDomain={domainDnsAlert?.domain || activeAccount?.email?.split('@')[1] || ''}
      />
    </div>
  );
}
