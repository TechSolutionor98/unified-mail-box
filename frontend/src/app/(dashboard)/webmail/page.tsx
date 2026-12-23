'use client';

import React, { useState, useEffect, useRef } from 'react';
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
  Save,
  Archive,
  MoreVertical,
  KeyRound,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download
} from 'lucide-react';
import { api } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize-html';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { DomainDnsModal } from '@/components/DomainDnsModal';
import { RichTextEditor, htmlToPlainText, textToHtml } from '@/components/RichTextEditor';
import { RecipientCheck } from '@/components/RecipientCheck';

interface ConnectedAccount {
  id: string;
  email: string;
  displayName?: string | null;
  status: string;
  storageQuotaBytes: string;
  storageUsedBytes: string;
  /** False when the mailbox was linked by the admin and no password is saved yet — sync cannot run until one is entered. */
  hasCredentials?: boolean;
  /** Receiving suspended by admin — backend sync returns 0, so don't auto-sync. */
  receiveSuspended?: boolean;
}

interface AttachmentItem {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  contentId?: string | null;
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
  attachments?: AttachmentItem[];
  bcc?: string[] | string | null;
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
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Quiet inline notice when a background (login/periodic) sync fails.
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  // Auto-sync guards: once per account per mount, never overlapping.
  const autoSyncedRef = useRef<Set<string>>(new Set());
  const syncingRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState('');
  // Mailbox password prompt — for admin-linked mailboxes with no saved password yet.
  const [mailboxPassword, setMailboxPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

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

  // Folder listings contain previews. Load the complete selected message separately.
  useEffect(() => {
    const id = selectedEmail?.id;
    setShowDetails(false);
    if (!id) return;
    let cancelled = false;
    api.get(`/emails/${id}`).then((res) => {
      if (cancelled || !res.data?.success) return;
      setSelectedEmail((current) => current?.id === id ? res.data.data : current);
      setEmails((current) => current.map((email) => email.id === id ? { ...email, isRead: true } : email));
      if (activeAccount) fetchFolderCounts(activeAccount.id);
    }).catch((error) => {
      if (!cancelled) setNotification({ type: 'error', message: error.response?.data?.error || 'Could not load this message.' });
    });
    return () => { cancelled = true; };
  }, [selectedEmail?.id]);

  // ESC closes the open email (Hostinger-style) — but never while the
  // compose box or DNS modal is open, so a half-written mail is not lost.
  // If the "more actions" menu is open, ESC closes just the menu first.
  useEffect(() => {
    if (!selectedEmail || isComposeOpen || isDnsModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showMoreMenu) {
        setShowMoreMenu(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      setSelectedEmail(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEmail, isComposeOpen, isDnsModalOpen, showMoreMenu]);

  const fetchFolderCounts = async (accountId: string) => {
    try {
      const res = await api.get('/emails/folder-counts', { params: { accountId } });
      if (res.data?.success) {
        setFolderCounts(res.data.data);
      }
    } catch {}
  };

  const fetchEmails = async (accountId: string, folder: FolderName, search?: string, opts?: { background?: boolean }) => {
    // Background refresh (after auto-sync) must not blank the list the
    // user is already reading.
    if (!opts?.background) setLoadingEmails(true);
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
      if (!opts?.background) {
        setNotification({
          type: 'error',
          message: err.response?.data?.error || 'Failed to fetch mailbox messages.'
        });
      }
    } finally {
      if (!opts?.background) setLoadingEmails(false);
    }
  };

  // Latest view, so a background sync refreshes whatever folder/search
  // the user is looking at when it finishes, not where they started.
  const viewRef = useRef({ account: activeAccount, folder: selectedFolder, search: searchQuery, composing: isComposeOpen });
  useEffect(() => {
    viewRef.current = { account: activeAccount, folder: selectedFolder, search: searchQuery, composing: isComposeOpen };
  });

  /**
   * Sync previous/new mail from the mail server in the background.
   * 'auto' (login + periodic) is quiet: no toast, list refreshes in
   * place, failure shows a small inline notice. 'manual' keeps the
   * existing toast behaviour.
   */
  const runSync = async (account: ConnectedAccount, mode: 'auto' | 'manual', full = false) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    if (mode === 'auto') setSyncNotice(null);
    try {
      // full = every previous mail (login / manual Sync), saved to our DB;
      // the backend login trigger runs the same syncAll job, and the two
      // share one in-flight sync server-side. Periodic checks stay recent.
      await api.post('/emails/sync', { accountId: account.id, limit: full ? 0 : 250, syncAll: full });
      autoSyncedRef.current.add(account.id);
      if (viewRef.current.account?.id === account.id) {
        await fetchFolderCounts(account.id);
        await fetchEmails(account.id, viewRef.current.folder, viewRef.current.search, { background: true });
      }
      if (mode === 'manual') {
        setSyncNotice(null);
        setNotification({ type: 'success', message: 'Mailbox synchronized with mail server.' });
      }
    } catch (err: any) {
      if (mode === 'manual') {
        setNotification({
          type: 'error',
          message: err.response?.data?.error || 'Sync request failed.'
        });
      } else {
        setSyncNotice(
          err.response?.status === 413
            ? 'Storage is full, so previous mails could not all be saved. Free up space or upgrade storage.'
            : 'Could not fetch new mail automatically — tap Sync to retry.'
        );
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      if (mode === 'manual') setTimeout(() => setNotification(null), 4000);
    }
  };

  const handleSync = async () => {
    if (!activeAccount) return;
    await runSync(activeAccount, 'manual', true);
  };

  // Auto-fetch previous mails on webmail login / account switch, once
  // per account per mount. Existing mail stays readable meanwhile; the
  // list and folder counts refresh when the sync lands. Skipped while
  // no mailbox password is saved (save-password flow syncs after) and
  // when receiving is suspended.
  useEffect(() => {
    if (!activeAccount || activeAccount.hasCredentials === false || activeAccount.receiveSuspended) return;
    if (autoSyncedRef.current.has(activeAccount.id)) return;
    // Claim before the async call so StrictMode/re-renders can't double-fire.
    autoSyncedRef.current.add(activeAccount.id);
    // Full previous-mail sync on login, in the background.
    void runSync(activeAccount, 'auto', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAccount?.id, activeAccount?.hasCredentials, activeAccount?.receiveSuspended]);

  // Gentle periodic auto-sync while webmail stays open: every 3 minutes,
  // skipped when the tab is hidden or a compose box is open.
  const runSyncRef = useRef(runSync);
  useEffect(() => {
    runSyncRef.current = runSync;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const { account, composing } = viewRef.current;
      if (!account || composing || account.hasCredentials === false || account.receiveSuspended) return;
      void runSyncRef.current(account, 'auto');
    }, 3 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  /**
   * Saves this mailbox's CURRENT password (verified against IMAP, not changed
   * on Hostinger) so its mail can sync. Needed once for mailboxes the admin
   * linked via domain assignment — the app never knew their password.
   */
  const saveMailboxPassword = async () => {
    if (!activeAccount || !mailboxPassword.trim()) return;
    setSavingPassword(true);
    try {
      await api.post(`/accounts/${activeAccount.id}/save-password`, { password: mailboxPassword });
      setMailboxPassword('');
      setNotification({ type: 'success', message: 'Password saved — syncing your mailbox now.' });
      const res = await api.get('/accounts');
      if (res.data?.success) {
        const accounts: ConnectedAccount[] = res.data.data;
        const updated = accounts.find((a) => a.id === activeAccount.id);
        if (updated) {
          // This flow syncs explicitly below; claim the login auto-sync
          // so the hasCredentials change doesn't fire a second one.
          autoSyncedRef.current.add(updated.id);
          setActiveAccount(updated);
        }
      }
      await handleSync();
    } catch (err: any) {
      setNotification({ type: 'error', message: err.response?.data?.error || 'Could not save the mailbox password.' });
    } finally {
      setSavingPassword(false);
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
    await handleMoveToFolder(emailId, 'TRASH', 'Message moved to Trash.');
  };

  const handleMoveToFolder = async (emailId: string, targetFolder: 'TRASH' | 'SPAM' | 'ARCHIVE', message: string) => {
    try {
      await api.patch(`/emails/${emailId}/folder`, { folder: targetFolder });
      setEmails(prev => prev.filter(e => e.id !== emailId));
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(emailId);
        return next;
      });
      if (selectedEmail?.id === emailId) {
        setSelectedEmail(null);
      }
      if (activeAccount) fetchFolderCounts(activeAccount.id);
      setNotification({ type: 'success', message });
    } catch {
      setNotification({ type: 'error', message: 'Failed to move message.' });
    } finally {
      setTimeout(() => setNotification(null), 3000);
    }
  };

  // Move every checked message to Trash at once.
  const handleBulkTrash = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    let moved = 0;
    for (const id of ids) {
      try {
        await api.patch(`/emails/${id}/folder`, { folder: 'TRASH' });
        moved += 1;
      } catch {}
    }
    setEmails(prev => prev.filter(e => !selectedIds.has(e.id)));
    if (selectedEmail && selectedIds.has(selectedEmail.id)) {
      setSelectedEmail(null);
    }
    setSelectedIds(new Set());
    if (activeAccount) fetchFolderCounts(activeAccount.id);
    setNotification({ type: 'success', message: `${moved} message${moved === 1 ? '' : 's'} moved to Trash.` });
    setTimeout(() => setNotification(null), 3000);
  };

  // Hostinger-style list date: time for today's mail, "Nov 30" otherwise.
  const formatListDate = (iso: string) => {
    const d = new Date(iso);
    if (d.toDateString() === new Date().toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  // Show just the display name in the list ("Hostinger"), not the raw
  // "Hostinger" <team@email.hostinger.com> address string.
  const formatSender = (from: string) => {
    if (!from) return '';
    const quoted = from.match(/"([^"]+)"\s*</);
    if (quoted) return quoted[1].trim();
    const named = from.match(/^([^<]+)</);
    if (named) return named[1].trim().replace(/"/g, '');
    const bracketed = from.match(/<([^>]+)>/);
    if (bracketed) return bracketed[1].split('@')[0];
    if (from.includes('@')) return from.split('@')[0];
    return from;
  };

  // Bare email address out of a display-name address, for the To field.
  const extractEmail = (from: string) => {
    if (!from) return '';
    const bracketed = from.match(/<([^>]+)>/);
    if (bracketed) return bracketed[1].trim();
    return from.trim();
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const downloadAttachment = async (att: AttachmentItem) => {
    setDownloadingId(att.id);
    try {
      const res = await api.get(`/emails/attachments/${att.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setNotification({ type: 'error', message: 'Could not download this attachment.' });
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setDownloadingId(null);
    }
  };

  // Prev/next within the currently loaded list (Hostinger 1/50 style).
  const selectedIndex = selectedEmail ? emails.findIndex(e => e.id === selectedEmail.id) : -1;
  const openNeighbour = (delta: number) => {
    const next = emails[selectedIndex + delta];
    if (!next) return;
    setSelectedEmail(next);
    setShowMoreMenu(false);
  };

  const handleReply = (email: EmailItem) => {
    setComposeTo(extractEmail(email.from));
    setComposeSubject(email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`);
    setComposeBody('');
    setComposeDraftId(null);
    setIsComposeOpen(true);
  };

  const handleForward = (email: EmailItem) => {
    setComposeTo('');
    setComposeSubject(email.subject.startsWith('Fwd:') ? email.subject : `Fwd: ${email.subject}`);
    const original = email.bodyHtml || textToHtml(email.bodyText || '');
    setComposeBody(
      `<br /><br />---------- Forwarded message ----------<br />` +
      `From: ${email.from}<br />` +
      `Date: ${new Date(email.receivedAt).toLocaleString()}<br />` +
      `Subject: ${email.subject}<br /><br />${original}`
    );
    setComposeDraftId(null);
    setIsComposeOpen(true);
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
    <div className="animate-page-fade h-screen w-screen flex flex-col bg-slate-50 dark:bg-[#070a13] text-slate-900 dark:text-white overflow-hidden transition-colors duration-200">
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

      {/* Quiet notice when background auto-sync fails */}
      {syncNotice && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            {syncNotice}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-[11px] font-extrabold transition"
            >
              Sync now
            </button>
            <button type="button" onClick={() => setSyncNotice(null)} aria-label="Dismiss" className="text-amber-700 dark:text-amber-300">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        </div>
      )}

      {/* Notification Toast */}
      {notification && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop rounded-2xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 ${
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
                        setSelectedIds(new Set());
                        setShowMoreMenu(false);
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
        <section className={`border-r border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50/50 dark:bg-[#0b101b] ${selectedEmail ? 'hidden' : 'w-full flex-1'}`}>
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

          {/* Mailbox password needed — this mailbox was linked by the admin and no password is saved yet, so no mail can sync */}
          {activeAccount && activeAccount.hasCredentials === false && (
            <div className="p-3 border-b border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 shrink-0">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Enter your mailbox password to receive mail for {activeAccount.email}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                This mailbox was assigned by the admin — its password is not saved here yet. Enter your Hostinger mailbox password once; it will only be saved, not changed.
              </p>
              <div className="flex gap-2 mt-2">
                <input
                  type="password"
                  value={mailboxPassword}
                  onChange={(e) => setMailboxPassword(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveMailboxPassword(); }}
                  placeholder="Mailbox password"
                  className="flex-1 min-w-0 bg-white dark:bg-[#070b14] border border-amber-300 dark:border-amber-500/40 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={saveMailboxPassword}
                  disabled={savingPassword || !mailboxPassword.trim()}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1 shrink-0"
                >
                  {savingPassword ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  Save &amp; Sync
                </button>
              </div>
            </div>
          )}

          {/* Bulk selection bar */}
          {selectedIds.size > 0 && (
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-indigo-50 dark:bg-indigo-600/10 flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                {selectedIds.size} selected
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleBulkTrash}
                  title="Move selected to Trash"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-red-500 hover:bg-white dark:hover:bg-slate-800 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedIds(new Set())}
                  title="Clear selection"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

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
              emails.map((email, index) => {
                const isSelected = selectedEmail?.id === email.id;
                const isChecked = selectedIds.has(email.id);
                return (
                  <div
                    key={email.id}
                    onClick={() => {
                      setSelectedEmail(email);
                      setShowMoreMenu(false);
                    }}
                    className={`animate-list-in flex items-center gap-2 px-3 py-2.5 cursor-pointer transition border-b border-slate-100 dark:border-slate-800/60 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-600/15'
                        : !email.isRead
                        ? 'bg-white dark:bg-[#0e1524]'
                        : 'hover:bg-slate-100/60 dark:hover:bg-slate-900/40'
                    }`}
                    style={{ animationDelay: `${Math.min(index * 30, 300)}ms` }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onClick={e => e.stopPropagation()}
                      onChange={() => {
                        setSelectedIds(prev => {
                          const next = new Set(prev);
                          if (next.has(email.id)) next.delete(email.id);
                          else next.add(email.id);
                          return next;
                        });
                      }}
                      title="Select message"
                      className="w-4 h-4 shrink-0 accent-indigo-600 cursor-pointer"
                    />
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        handleToggleStar(email.id, email.isStarred);
                      }}
                      title={email.isStarred ? 'Unstar' : 'Star'}
                      className="shrink-0 p-0.5"
                    >
                      <Star className={`w-4 h-4 ${email.isStarred ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'}`} />
                    </button>
                    <span className={`w-28 sm:w-44 lg:w-56 shrink-0 truncate text-xs ${!email.isRead ? 'font-extrabold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                      {formatSender(email.from)}
                    </span>
                    <span className={`flex-1 min-w-0 truncate text-xs ${!email.isRead ? 'font-bold text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}>
                      {email.subject || '(No Subject)'}
                    </span>
                    {(email._count?.attachments || 0) > 0 && (
                      <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label={`${email._count?.attachments} attachment(s)`} />
                    )}
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatListDate(email.receivedAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* EMAIL READING PANE */}
        <main className={`flex-1 flex-col bg-white dark:bg-[#0c121e] overflow-hidden ${selectedEmail ? 'flex' : 'hidden'}`}>
          {selectedEmail && (
            <div key={selectedEmail.id} className="animate-list-in flex-1 flex flex-col h-full overflow-hidden">
              {/* Reader Header Actions */}
              <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-[#070b14] shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => { setSelectedEmail(null); setShowMoreMenu(false); }}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title="Back to list"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />

                  <button
                    onClick={() => handleToggleRead(selectedEmail.id, selectedEmail.isRead)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title={selectedEmail.isRead ? 'Mark as unread' : 'Mark as read'}
                  >
                    <Mail className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleMoveToFolder(selectedEmail.id, 'SPAM', 'Message moved to Spam.')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title="Report spam"
                  >
                    <AlertCircle className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleMoveToTrash(selectedEmail.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title="Move to Trash"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleMoveToFolder(selectedEmail.id, 'ARCHIVE', 'Message archived.')}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title="Archive"
                  >
                    <Archive className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleToggleStar(selectedEmail.id, selectedEmail.isStarred)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                    title={selectedEmail.isStarred ? 'Unstar' : 'Star'}
                  >
                    <Star className={`w-4 h-4 ${selectedEmail.isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {selectedIndex >= 0 && emails.length > 1 && (
                    <div className="flex items-center gap-0.5 mr-1">
                      <button
                        onClick={() => openNeighbour(-1)}
                        disabled={selectedIndex === 0}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition disabled:opacity-30 disabled:pointer-events-none"
                        title="Previous message"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-[11px] font-bold text-slate-400 tabular-nums">{selectedIndex + 1}/{emails.length}</span>
                      <button
                        onClick={() => openNeighbour(1)}
                        disabled={selectedIndex >= emails.length - 1}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition disabled:opacity-30 disabled:pointer-events-none"
                        title="Next message"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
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
                      onClick={() => handleReply(selectedEmail)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 text-xs font-bold hover:bg-indigo-100 flex items-center gap-1.5"
                    >
                      <Reply className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Reader Body */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                    {selectedEmail.subject || '(No Subject)'}
                  </h1>
                  <p className="text-xs text-slate-400 mt-1">1 message</p>
                </div>

                {/* Message Card */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0e1524]">
                  <div className="rounded-t-2xl px-4 sm:px-5 py-3.5 flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-white truncate">
                        <span className="font-extrabold">{formatSender(selectedEmail.from)}</span>{' '}
                        <span className="text-xs text-slate-500 dark:text-slate-400">&lt;{extractEmail(selectedEmail.from)}&gt;</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowDetails(v => !v)}
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-indigo-500 transition"
                        title={showDetails ? 'Hide details' : 'Show details'}
                      >
                        {(() => {
                          const toList = Array.isArray(selectedEmail.to) ? selectedEmail.to : selectedEmail.to ? [selectedEmail.to] : [];
                          const mine = activeAccount?.email && toList.some(t => t.toLowerCase().includes(activeAccount.email.toLowerCase()));
                          return mine || toList.length === 0 ? 'to me' : `to ${toList.join(', ')}`;
                        })()}
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showDetails ? 'rotate-180' : ''}`} />
                      </button>
                      {showDetails && (
                        <div className="mt-2 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <p><span className="font-bold text-slate-700 dark:text-slate-300">From:</span> {selectedEmail.from}</p>
                          <p><span className="font-bold text-slate-700 dark:text-slate-300">To:</span> {Array.isArray(selectedEmail.to) ? selectedEmail.to.join(', ') : selectedEmail.to || activeAccount?.email}</p>
                          {selectedEmail.cc && (Array.isArray(selectedEmail.cc) ? selectedEmail.cc.length > 0 : true) && (
                            <p><span className="font-bold text-slate-700 dark:text-slate-300">Cc:</span> {Array.isArray(selectedEmail.cc) ? selectedEmail.cc.join(', ') : selectedEmail.cc}</p>
                          )}
                          <p><span className="font-bold text-slate-700 dark:text-slate-300">Date:</span> {new Date(selectedEmail.receivedAt).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                          <p><span className="font-bold text-slate-700 dark:text-slate-300">Subject:</span> {selectedEmail.subject || '(No Subject)'}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] text-slate-400 mr-1 hidden sm:inline">
                        {new Date(selectedEmail.receivedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <button
                        onClick={() => handleToggleStar(selectedEmail.id, selectedEmail.isStarred)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title={selectedEmail.isStarred ? 'Unstar' : 'Star'}
                      >
                        <Star className={`w-4 h-4 ${selectedEmail.isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                      </button>
                      <button
                        onClick={() => handleReply(selectedEmail)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Reply"
                      >
                        <Reply className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleForward(selectedEmail)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Forward"
                      >
                        <Forward className="w-4 h-4" />
                      </button>
                      <div className="relative">
                        <button
                          onClick={() => setShowMoreMenu(v => !v)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                          title="More actions"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {showMoreMenu && (
                          <>
                            <div className="fixed inset-0 z-10" onClick={() => setShowMoreMenu(false)} />
                            <div className="absolute right-0 top-full mt-1 z-20 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] shadow-lg p-1">
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleReply(selectedEmail); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <Reply className="w-3.5 h-3.5" /> Reply
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleForward(selectedEmail); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <Forward className="w-3.5 h-3.5" /> Forward
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleToggleRead(selectedEmail.id, selectedEmail.isRead); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <Mail className="w-3.5 h-3.5" /> Mark as {selectedEmail.isRead ? 'unread' : 'read'}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleMoveToFolder(selectedEmail.id, 'SPAM', 'Message moved to Spam.'); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <AlertCircle className="w-3.5 h-3.5" /> Move to Spam
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleMoveToFolder(selectedEmail.id, 'ARCHIVE', 'Message archived.'); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              >
                                <Archive className="w-3.5 h-3.5" /> Archive
                              </button>
                              <button
                                type="button"
                                onClick={() => { setShowMoreMenu(false); handleMoveToTrash(selectedEmail.id); }}
                                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Move to Trash
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Attachments */}
                  {(selectedEmail.attachments?.length || 0) > 0 && (
                    <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap gap-2">
                      {selectedEmail.attachments!.map(att => (
                        <div
                          key={att.id}
                          className="inline-flex items-center gap-2 max-w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 pl-3 pr-1.5 py-1.5"
                        >
                          <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="min-w-0">
                            <span className="block max-w-[220px] truncate text-xs font-bold text-slate-700 dark:text-slate-200" title={att.filename}>{att.filename}</span>
                            <span className="block text-[10px] text-slate-400">{formatBytes(att.sizeBytes)}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => downloadAttachment(att)}
                            disabled={downloadingId === att.id}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-slate-200 dark:hover:bg-slate-700 transition disabled:opacity-50"
                            title={`Download ${att.filename}`}
                          >
                            {downloadingId === att.id
                              ? <RefreshCw className="w-4 h-4 animate-spin" />
                              : <Download className="w-4 h-4" />}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Message Content */}
                  <div className="rounded-b-2xl px-4 sm:px-5 py-5 prose dark:prose-invert max-w-none text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed font-sans">
                    {selectedEmail.bodyHtml ? (
                      <div
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedEmail.bodyHtml) }}
                        className="overflow-x-auto"
                      />
                    ) : (
                      <pre className="whitespace-pre-wrap font-sans bg-transparent p-0 m-0 border-0">
                        {selectedEmail.bodyText || selectedEmail.snippet || '(Empty message body)'}
                      </pre>
                    )}
                  </div>
                </div>

                {/* Bottom Reply / Forward */}
                {selectedEmail.folder !== 'DRAFTS' && (
                  <div className="flex items-center gap-2 pb-1">
                    <button
                      onClick={() => handleReply(selectedEmail)}
                      className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1524] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 transition"
                    >
                      <Reply className="w-4 h-4" /> Reply
                    </button>
                    <button
                      onClick={() => handleForward(selectedEmail)}
                      className="px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1524] text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 transition"
                    >
                      <Forward className="w-4 h-4" /> Forward
                    </button>
                  </div>
                )}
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
