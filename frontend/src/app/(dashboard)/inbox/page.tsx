'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  Sliders,
  Database,
  ArrowUpRight,
  KeyRound,
  Lock,
  Server,
  Globe,
  Gift,
  Bell,
  Clock,
  MoreVertical,
  Settings,
  Smartphone,
  AtSign,
  Pencil,
  Wrench,
  Forward,
  Reply,
  Route
} from 'lucide-react';
import { api } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize-html';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { ConnectAccountModal } from '@/components/ConnectAccountModal';
import { ClaimFreeEmailModal } from '@/components/ClaimFreeEmailModal';
import { UserStorageModal } from '@/components/UserStorageModal';
import { ComposeModal } from '@/components/ComposeModal';
import { DomainDnsModal } from '@/components/DomainDnsModal';
import { MailboxSettingsModal } from '@/components/MailboxSettingsModal';
import { DomainSettingsModal } from '@/components/DomainSettingsModal';
import { ConnectAppsModal } from '@/components/ConnectAppsModal';
import { DashboardSidebar } from '@/components/DashboardSidebar';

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
  serverConfig?: { provider?: string; isLiveHostinger?: boolean; hostingerMailboxId?: string; hostingerOrderId?: string } | null;
  emailCount: number;
  /** False when the mailbox was linked by the admin and no password is saved yet — sync cannot run until one is entered. */
  hasCredentials?: boolean;
  receiveSuspended?: boolean;
  sendRestriction?: string;
  loginSuspended?: boolean;
}

interface UserQuotaInfo {
  totalBytes: string;
  allocatedBytes: string;
  usedBytes: string;
  remainingBytes: string;
}

interface UserNotificationItem {
  id: string;
  type: 'DNS_RECORDS_SENT' | 'DOMAIN_APPROVED' | 'DOMAIN_REJECTED';
  title: string;
  message: string;
  domain: string;
  recordCount?: number;
  emailSent?: boolean;
  isRead: boolean;
  createdAt: string;
}

interface UserDomainRequestInfo {
  id: string;
  domain: string;
  status: string;
  adminNote?: string | null;
  updatedAt: string;
  dnsReady: boolean;
  dnsRecordCount: number;
  dnsUpdatedAt?: string | null;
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

const isAccountRestricted = (acc: ConnectedAccount) =>
  acc.status !== 'ACTIVE' || Boolean(acc.receiveSuspended) || Boolean(acc.loginSuspended) || Boolean(acc.sendRestriction && acc.sendRestriction !== 'ALLOW');

export default function InboxPage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // View Mode: 'manager' (Default Mailbox & Storage Hub) | 'webmail' (Full Webmail Inbox)
  const [viewMode, setViewMode] = useState<'manager' | 'webmail'>('manager');
  const [isManagerSidebarOpen, setIsManagerSidebarOpen] = useState(false);

  // Domain View: null = Show All Domains list (Hostinger style) | string = Show specific domain's mailboxes
  const [selectedDomainView, setSelectedDomainView] = useState<string | null>(null);

  // Accounts & Quota State
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [userQuota, setUserQuota] = useState<UserQuotaInfo | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<FolderName>('INBOX');
  const [folderCounts, setFolderCounts] = useState<Record<string, { total: number; unread: number }>>({});
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  // Per-mailbox Quota Inline Editing (KB / MB / GB / TB + custom numeric input)
  const [editingMailboxId, setEditingMailboxId] = useState<string | null>(null);
  const [newQuotaValue, setNewQuotaValue] = useState<string>('1');
  const [newQuotaUnit, setNewQuotaUnit] = useState<'KB' | 'MB' | 'GB' | 'TB'>('GB');
  const [savingQuota, setSavingQuota] = useState(false);

  // Webmail Inbox State
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [totalEmails, setTotalEmails] = useState<number>(0);
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // Quiet inline notice when a background (auto) sync fails.
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  // Auto-sync guards: once per account per mount, never overlapping.
  const autoSyncedRef = useRef<Set<string>>(new Set());
  const syncingRef = useRef(false);
  const [syncType, setSyncType] = useState<'recent' | 'all'>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [mailboxSearch, setMailboxSearch] = useState('');
  // cPanel-style Email Accounts table (domain view)
  const [cpanelFilter, setCpanelFilter] = useState<'all' | 'restricted' | 'exceeded'>('all');
  const [cpanelPage, setCpanelPage] = useState(1);
  const [cpanelSelected, setCpanelSelected] = useState<string[]>([]);
  const [cpanelDeleting, setCpanelDeleting] = useState(false);
  const [cpanelMenuDomain, setCpanelMenuDomain] = useState<string | null>(null);
  const [cpanelPicker, setCpanelPicker] = useState<{ domain: string; tab: 'forwarders' | 'autoreply' } | null>(null);
  // Mailbox password prompt — for admin-linked mailboxes with no saved password yet.
  const [mailboxPassword, setMailboxPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // UI State
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Modals
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [isStorageModalOpen, setIsStorageModalOpen] = useState(false);
  const [isDnsModalOpen, setIsDnsModalOpen] = useState(false);
  const [selectedDnsDomain, setSelectedDnsDomain] = useState<string>('');
  const [openDomainMenu, setOpenDomainMenu] = useState<string | null>(null);
  const [domainSettingsModal, setDomainSettingsModal] = useState<{
    domain: string;
    tab: 'settings' | 'cancel';
  } | null>(null);
  const [manageAccount, setManageAccount] = useState<ConnectedAccount | null>(null);
  const [manageTab, setManageTab] = useState<'password' | 'aliases' | 'forwarders' | 'autoreply' | 'delete'>('password');
  const [connectAppsAccount, setConnectAppsAccount] = useState<ConnectedAccount | null>(null);
  const [openMailboxMenu, setOpenMailboxMenu] = useState<string | null>(null);
  const [assignedDomainInfo, setAssignedDomainInfo] = useState<
    Array<{ domain: string; onHostinger: boolean; hostingerStatus: string | null }>
  >([]);
  const [domainRequestInfo, setDomainRequestInfo] = useState<UserDomainRequestInfo[]>([]);
  const [userNotifications, setUserNotifications] = useState<UserNotificationItem[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [domainDnsStatusMap, setDomainDnsStatusMap] = useState<
    Record<
      string,
      {
        isConfigured: boolean;
        pendingCount: number;
        totalCount: number;
        dnsSource: string;
        records: Array<{ type: string; name: string; value: string; priority?: number | null; status: 'ACTIVE' | 'PENDING' }>;
      }
    >
  >({});
  const assignedDomains = useMemo(() => assignedDomainInfo.map((d) => d.domain), [assignedDomainInfo]);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeDraftId, setComposeDraftId] = useState<string | null>(null);
  const [composeBodyIsHtml, setComposeBodyIsHtml] = useState(false);

  // Notification Banner
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    fetchAccounts();
    fetchUserNotifications();

    const interval = setInterval(() => {
      fetchUserNotifications();
    }, 30000);

    const onFocus = () => fetchUserNotifications();
    const closeMenus = () => {
      setOpenDomainMenu(null);
      setOpenMailboxMenu(null);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('click', closeMenus);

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

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('click', closeMenus);
    };
  }, []);

  const activeAccount = useMemo(() => {
    return accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;
  }, [accounts, selectedAccountId]);

  const fetchDomainDnsStatusSummary = async (dom: string) => {
    const clean = dom.trim().toLowerCase();
    if (!clean) return;
    try {
      const res = await api.get(`/hostinger/dns/${clean}`);
      if (res.data?.success && res.data.data) {
        const d = res.data.data;
        const recs = Array.isArray(d.records) ? d.records : [];
        const pendingCount =
          typeof d.pendingCount === 'number'
            ? d.pendingCount
            : recs.filter((r: any) => r.status === 'PENDING').length;
        setDomainDnsStatusMap((prev) => ({
          ...prev,
          [clean]: {
            isConfigured: Boolean(d.isConfigured),
            pendingCount,
            totalCount: recs.length,
            dnsSource: d.dnsSource || 'NONE',
            records: recs
          }
        }));
      }
    } catch {
      // Ignore silent background DNS summary fetch errors
    }
  };

  useEffect(() => {
    if (viewMode === 'webmail' && selectedAccountId && activeAccount?.status === 'ACTIVE') {
      fetchFolderCounts(selectedAccountId);
      fetchEmails(selectedAccountId, selectedFolder, searchQuery);
    }
    if (viewMode === 'webmail' && activeAccount?.email) {
      const dom = activeAccount.email.split('@')[1]?.toLowerCase();
      if (dom) fetchDomainDnsStatusSummary(dom);
    }
  }, [viewMode, selectedAccountId, selectedFolder, activeAccount?.status, activeAccount?.email]);

  // ESC closes the open email (Hostinger-style) — but never while the
  // compose box is open, so a half-written mail is not lost.
  useEffect(() => {
    if (!selectedEmail || isComposeOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      setSelectedEmail(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEmail, isComposeOpen]);

  useEffect(() => {
    if (selectedDomainView) {
      fetchDomainDnsStatusSummary(selectedDomainView);
    }
  }, [selectedDomainView]);

  const toGB = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return 0;
    const num = Number(bytesStr);
    return Number((num / (1024 * 1024 * 1024)).toFixed(2));
  };

  const formatStorage = (bytesStr?: string | bigint | number) => {
    if (!bytesStr) return '0 MB';
    const num = Number(bytesStr);
    if (isNaN(num) || num <= 0) return '0 MB';
    const KB = 1024;
    const MB = 1024 * 1024;
    const GB = 1024 * 1024 * 1024;
    const TB = 1024 * 1024 * 1024 * 1024;
    if (num < MB) return `${(num / KB).toFixed(0)} KB`;
    if (num < GB) return `${Number((num / MB).toFixed(1))} MB`;
    if (num < TB) return `${Number((num / GB).toFixed(2))} GB`;
    return `${Number((num / TB).toFixed(2))} TB`;
  };

  const fetchUserNotifications = async () => {
    try {
      const [notifRes, reqRes] = await Promise.all([
        api.get('/accounts/notifications'),
        api.get('/accounts/my-domain-requests')
      ]);
      if (notifRes.data?.success) {
        setUserNotifications(notifRes.data.data?.notifications || []);
        setUnreadNotifCount(notifRes.data.data?.unreadCount || 0);
      }
      if (reqRes.data?.success) {
        setDomainRequestInfo(Array.isArray(reqRes.data.data) ? reqRes.data.data : []);
      }
    } catch {
      // Ignore silent background polling errors
    }
  };

  const handleMarkNotifRead = async (notifId: string) => {
    try {
      const res = await api.post(`/accounts/notifications/${notifId}/read`);
      if (res.data?.success) {
        setUnreadNotifCount(res.data.data?.unreadCount ?? 0);
      }
      setUserNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, isRead: true } : n)));
    } catch {}
  };

  const handleMarkAllNotifsRead = async () => {
    try {
      await api.post('/accounts/notifications/read-all');
      setUnreadNotifCount(0);
      setUserNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {}
  };

  const openDnsModalForDomain = (domain: string, notifId?: string) => {
    setSelectedDnsDomain(domain);
    setIsDnsModalOpen(true);
    setIsNotifOpen(false);
    if (notifId) {
      handleMarkNotifRead(notifId);
    }
  };

  const fetchAccounts = async () => {
    try {
      setLoadingAccounts(true);
      api
        .get('/accounts/my-domains')
        .then((r) => setAssignedDomainInfo(Array.isArray(r.data?.data) ? r.data.data : []))
        .catch(() => {});
      // Pull in any Hostinger mailboxes of admin-assigned domains and prune domains removed from hPanel
      api
        .post('/accounts/sync-assigned-mailboxes', { force: true })
        .then(async (r) => {
          const linked = r.data?.data?.linked || 0;
          const removed = r.data?.data?.removed || 0;
          const removedDomains: string[] = Array.isArray(r.data?.data?.removedDomains) ? r.data.data.removedDomains : [];
          if (linked > 0 || removed > 0 || removedDomains.length > 0) {
            const [fresh, domRes, reqRes] = await Promise.all([
              api.get('/accounts/my-requests'),
              api.get('/accounts/my-domains'),
              api.get('/accounts/my-domain-requests')
            ]);
            if (domRes.data?.success) {
              setAssignedDomainInfo(Array.isArray(domRes.data.data) ? domRes.data.data : []);
            }
            if (reqRes.data?.success) {
              setDomainRequestInfo(Array.isArray(reqRes.data.data) ? reqRes.data.data : []);
            }
            if (fresh.data?.success) {
              const accs: ConnectedAccount[] = fresh.data.data.accounts;
              setUserQuota(fresh.data.data.userQuota);
              setAccounts(accs);
              if (selectedAccountId && !accs.some((a) => a.id === selectedAccountId)) {
                const nextActive = accs.find((a) => a.status === 'ACTIVE') || accs[0] || null;
                setSelectedAccountId(nextActive ? nextActive.id : null);
              }
            }
            if (selectedDomainView && removedDomains.some((d) => d.toLowerCase() === selectedDomainView.toLowerCase())) {
              setSelectedDomainView(null);
            }
            if (removedDomains.length > 0) {
              setNotification({
                type: 'success',
                message: `${removedDomains.join(', ')} was removed from the mail server and disconnected from your portal.`
              });
            } else if (linked > 0) {
              setNotification({
                type: 'success',
                message: `${linked} mailbox${linked === 1 ? '' : 'es'} from your assigned domains ${linked === 1 ? 'was' : 'were'} added to your dashboard.`
              });
            } else if (removed > 0) {
              setNotification({
                type: 'success',
                message: `${removed} removed mailbox${removed === 1 ? '' : 'es'} cleaned up after server sync.`
              });
            }
          }
        })
        .catch(() => {});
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

  const fetchEmails = async (accountId: string, folder: FolderName, search = '', opts?: { background?: boolean }) => {
    try {
      // Background refresh (after auto-sync) must not blank the list.
      if (!opts?.background) setLoadingEmails(true);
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
      if (!opts?.background) setLoadingEmails(false);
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

  // Latest view, so a background sync refreshes whatever folder/search
  // the user is looking at when it finishes.
  const viewRef = useRef({ account: activeAccount, accountId: selectedAccountId, folder: selectedFolder, search: searchQuery, viewMode, composing: isComposeOpen });
  useEffect(() => {
    viewRef.current = { account: activeAccount, accountId: selectedAccountId, folder: selectedFolder, search: searchQuery, viewMode, composing: isComposeOpen };
  });

  /**
   * Sync previous/new mail from the mail server. 'auto' (opening the
   * mailbox + periodic) is quiet: no toast, list refreshes in place,
   * failure shows a small inline notice. 'manual' keeps toast behaviour.
   */
  const handleSyncMailbox = async (fullSync = false, mode: 'auto' | 'manual' = 'manual') => {
    const accountId = viewRef.current.accountId;
    if (!accountId || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setSyncType(fullSync ? 'all' : 'recent');
    if (mode === 'manual') setNotification(null);
    if (mode === 'auto') setSyncNotice(null);

    try {
      const res = await api.post('/emails/sync', {
        accountId,
        limit: fullSync ? 0 : 250,
        syncAll: fullSync
      });
      if (res.data?.success) {
        autoSyncedRef.current.add(accountId);
        if (mode === 'manual') {
          setSyncNotice(null);
          setNotification({
            type: 'success',
            message: res.data.message || (fullSync ? 'Full mailbox synchronized.' : 'Recent emails refreshed.')
          });
        }
        if (viewRef.current.accountId === accountId) {
          fetchFolderCounts(accountId);
          fetchEmails(accountId, viewRef.current.folder, viewRef.current.search, { background: true });
        }
      }
    } catch (err: any) {
      if (mode === 'manual') {
        setNotification({
          type: 'error',
          message: err.response?.data?.error || 'Failed to sync emails from provider.'
        });
      } else {
        setSyncNotice(
          err.response?.status === 413
            ? 'Storage is full, so previous mails could not all be saved. Free up space or upgrade storage.'
            : 'Could not fetch new mail automatically — use Sync to retry.'
        );
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  };

  // Auto-fetch previous mails when a mailbox is opened here, once per
  // account per mount (same behaviour as webmail login). Skipped while
  // no mailbox password is saved and when receiving is suspended.
  useEffect(() => {
    if (viewMode !== 'webmail' || !activeAccount || activeAccount.status !== 'ACTIVE') return;
    if (activeAccount.hasCredentials === false || activeAccount.receiveSuspended) return;
    if (autoSyncedRef.current.has(activeAccount.id)) return;
    // Claim before the async call so StrictMode/re-renders can't double-fire.
    autoSyncedRef.current.add(activeAccount.id);
    // Full previous-mail sync when the mailbox is opened, in background.
    void handleSyncMailbox(true, 'auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, activeAccount?.id, activeAccount?.status, activeAccount?.hasCredentials, activeAccount?.receiveSuspended]);

  // Gentle periodic auto-sync while the mailbox stays open: every
  // 3 minutes, skipped when the tab is hidden or composing.
  const syncMailboxRef = useRef(handleSyncMailbox);
  useEffect(() => {
    syncMailboxRef.current = handleSyncMailbox;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const view = viewRef.current;
      if (view.viewMode !== 'webmail' || view.composing || !view.account) return;
      if (view.account.status !== 'ACTIVE' || view.account.hasCredentials === false || view.account.receiveSuspended) return;
      void syncMailboxRef.current(false, 'auto');
    }, 3 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  /**
   * Saves this mailbox's CURRENT password (verified against IMAP, not changed
   * on Hostinger) so its mail can sync. Needed once for mailboxes the admin
   * linked via domain assignment — the app never knew their password.
   */
  const saveMailboxPassword = async () => {
    if (!selectedAccountId || !mailboxPassword.trim()) return;
    setSavingPassword(true);
    try {
      await api.post(`/accounts/${selectedAccountId}/save-password`, { password: mailboxPassword });
      setMailboxPassword('');
      // This flow syncs explicitly below; claim the auto-sync so the
      // hasCredentials change doesn't fire a second one.
      autoSyncedRef.current.add(selectedAccountId);
      setNotification({ type: 'success', message: 'Password saved — syncing your mailbox now.' });
      await fetchAccounts();
      await handleSyncMailbox(true);
    } catch (err: any) {
      setNotification({ type: 'error', message: err.response?.data?.error || 'Could not save the mailbox password.' });
    } finally {
      setSavingPassword(false);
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

  const handleReply = (email: EmailItem) => {
    setComposeTo(extractEmail(email.from));
    setComposeSubject(email.subject.startsWith('Re:') ? email.subject : `Re: ${email.subject}`);
    setComposeBody(`\n\n--- On ${new Date(email.receivedAt).toLocaleString()}, ${email.from} wrote:\n> ${email.bodyText || ''}`);
    setComposeDraftId(null);
    setComposeBodyIsHtml(false);
    setIsComposeOpen(true);
  };

  const handleForward = (email: EmailItem) => {
    setComposeTo('');
    setComposeSubject(email.subject.startsWith('Fwd:') ? email.subject : `Fwd: ${email.subject}`);
    setComposeBody(`\n\n--- Forwarded Message ---\nFrom: ${email.from}\nDate: ${new Date(email.receivedAt).toLocaleString()}\nSubject: ${email.subject}\n\n${email.bodyText || ''}`);
    setComposeDraftId(null);
    setComposeBodyIsHtml(false);
    setIsComposeOpen(true);
  };

  // Reopen a saved draft in the composer (body is already HTML).
  const handleEditDraft = (email: EmailItem) => {
    setComposeTo(Array.isArray(email.to) ? email.to.join(', ') : (email.to || ''));
    setComposeSubject(email.subject || '');
    setComposeBody(email.bodyHtml || email.bodyText || '');
    setComposeDraftId(email.id);
    setComposeBodyIsHtml(true);
    setSelectedEmail(null);
    setIsComposeOpen(true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAccountId && activeAccount?.status === 'ACTIVE') {
      fetchEmails(selectedAccountId, selectedFolder, searchQuery);
    }
  };

  // Inline Quota Save (supports MB, GB, TB numeric entry)
  const handleSaveMailboxQuota = async (accountId: string) => {
    const parsed = Number(newQuotaValue);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setNotification({
        type: 'error',
        message: 'Please enter a valid positive storage number.'
      });
      return;
    }

    const multiplier =
      newQuotaUnit === 'KB'
        ? 1024
        : newQuotaUnit === 'MB'
        ? 1024 * 1024
        : newQuotaUnit === 'TB'
        ? 1024 * 1024 * 1024 * 1024
        : 1024 * 1024 * 1024;

    const newQuotaBytes = Math.round(parsed * multiplier);

    try {
      setSavingQuota(true);
      setNotification(null);
      const res = await api.patch(`/accounts/${accountId}/quota`, {
        storageQuotaBytes: newQuotaBytes
      });
      if (res.data?.success) {
        setNotification({
          type: 'success',
          message: `Storage quota updated to ${parsed} ${newQuotaUnit}!`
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

  // Launch Webmail Login in a new browser tab on the current app domain with this mailbox email pre-filled
  const openWebmailForAccount = (acc: ConnectedAccount) => {
    // Directly select this mailbox and show all its mails in webmail.
    setSelectedAccountId(acc.id);
    setSelectedFolder('inbox');
    setSelectedEmail(null);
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

  // Storage metrics (based strictly on actual used data vs total account storage)
  const totalCapacityGB = toGB(userQuota?.totalBytes);
  const totalUsedGB = toGB(userQuota?.usedBytes);
  const remainingFreeGB = Math.max(0, Number((totalCapacityGB - totalUsedGB).toFixed(2)));
  const usedPercent = totalCapacityGB > 0 ? Math.min(100, Math.round((totalUsedGB / totalCapacityGB) * 100)) : 0;
  const isStorageFull = Number(userQuota?.totalBytes || 0) > 0 && Number(userQuota?.usedBytes || 0) >= Number(userQuota?.totalBytes || 0);

  // Filtered mailboxes
  const filteredMailboxes = accounts.filter((acc) => {
    if (!mailboxSearch) return true;
    const q = mailboxSearch.toLowerCase();
    return acc.email.toLowerCase().includes(q) || (acc.displayName || '').toLowerCase().includes(q);
  });

  // Domains from the user's mailboxes, assigned domains, plus requested domains
  const userDomains = useMemo(() => {
    return Array.from(
      new Set([
        ...assignedDomains,
        ...domainRequestInfo.filter((r) => r.status !== 'REJECTED' && r.status !== 'DELETED').map((r) => r.domain.toLowerCase()),
        ...accounts.map((a) => a.email.split('@')[1]?.toLowerCase()).filter(Boolean)
      ])
    );
  }, [accounts, assignedDomains, domainRequestInfo]);

  const unreadDnsAlerts = useMemo(
    () => userNotifications.filter((n) => !n.isRead && n.type === 'DNS_RECORDS_SENT'),
    [userNotifications]
  );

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

  const cpanelRows = useMemo(
    () =>
      domainFilteredMailboxes.filter((acc) => {
        if (cpanelFilter === 'restricted') return isAccountRestricted(acc);
        if (cpanelFilter === 'exceeded') {
          const quota = Number(acc.storageQuotaBytes || 0);
          return quota > 0 && Number(acc.storageUsedBytes || 0) >= quota;
        }
        return true;
      }),
    [domainFilteredMailboxes, cpanelFilter]
  );
  const cpanelPageCount = Math.max(1, Math.ceil(cpanelRows.length / 20));
  const cpanelSafePage = Math.min(cpanelPage, cpanelPageCount);
  const cpanelPageRows = cpanelRows.slice((cpanelSafePage - 1) * 20, cpanelSafePage * 20);

  const activeMailboxDomain = activeAccount?.email?.split('@')[1]?.toLowerCase() || '';
  const activeMailboxDns = activeMailboxDomain ? domainDnsStatusMap[activeMailboxDomain] : undefined;
  const selectedDomainDns = selectedDomainView ? domainDnsStatusMap[selectedDomainView.toLowerCase()] : undefined;

  useEffect(() => {
    userDomains.forEach((dom) => {
      if (dom && !domainDnsStatusMap[dom.toLowerCase()]) {
        fetchDomainDnsStatusSummary(dom);
      }
    });
  }, [userDomains]);

  // Emails opens on the All Domains list. Only an explicit ?domain=
  // link preselects a domain, and only once, so "All Domains" works.
  const domainParamHandledRef = React.useRef(false);
  useEffect(() => {
    if (userDomains.length === 0 || domainParamHandledRef.current) return;
    domainParamHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const requestedDomain = params.get('domain')?.toLowerCase();
    if (requestedDomain && userDomains.some((d) => d.toLowerCase() === requestedDomain)) {
      setSelectedDomainView(requestedDomain);
    } else {
      // Emails opens straight on the first domain's Email Accounts page.
      const withMailboxes = userDomains.find((d) => accounts.some((a) => a.email.split('@')[1]?.toLowerCase() === d.toLowerCase()));
      setSelectedDomainView(withMailboxes || userDomains[0]);
    }
  }, [userDomains, accounts]);

  const primaryDomain = selectedDomainView || userDomains[0] || '';

  return (
    <div className="animate-page-fade flex flex-col h-screen w-screen bg-slate-50 dark:bg-[#070a13] text-slate-800 dark:text-slate-100 overflow-hidden font-sans select-none transition-colors duration-200">
      {/* GLOBAL NAVBAR */}
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0a0e17]/95 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between shrink-0 z-30 shadow-sm">
        <div className="flex items-center gap-3">
          {viewMode === 'manager' && (
            <button
              type="button"
              onClick={() => setIsManagerSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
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

          {/* User Website Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsNotifOpen((prev) => !prev)}
              title="Notifications"
              className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition shadow-sm"
            >
              <Bell className={`w-4 h-4 ${unreadNotifCount > 0 ? 'text-indigo-600 dark:text-indigo-400 animate-pulse' : ''}`} />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/50">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-indigo-500" />
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Notifications
                    </span>
                    {unreadNotifCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                        {unreadNotifCount} new
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllNotifsRead}
                        className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                  {userNotifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No notifications yet. Admin updates &amp; DNS instructions will appear here.
                    </div>
                  ) : (
                    userNotifications.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3.5 space-y-2 transition ${
                          !n.isRead ? 'bg-indigo-50/50 dark:bg-indigo-500/5' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {!n.isRead && (
                              <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                            )}
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {n.title}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {new Date(n.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {n.message}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          {(n.type === 'DNS_RECORDS_SENT' || n.type === 'DOMAIN_APPROVED') ? (
                            <button
                              type="button"
                              onClick={() => openDnsModalForDomain(n.domain, n.id)}
                              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold transition inline-flex items-center gap-1"
                            >
                              <Globe className="w-3 h-3" />
                              <span>View DNS Records</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => handleMarkNotifRead(n.id)}
                              className="text-[10px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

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
        </div>
      </header>

      {/* GLOBAL NOTIFICATION BANNER */}
      {notification && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100vw-2rem)] max-w-lg shadow-2xl animate-pop rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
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

      {/* Background auto-sync status / quiet failure notice */}
      {viewMode === 'webmail' && syncing && (
        <div className="px-4 py-1.5 bg-indigo-50 dark:bg-indigo-500/10 border-b border-indigo-100 dark:border-indigo-500/20 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
          Syncing mailbox — fetching previous and new mail…
        </div>
      )}
      {viewMode === 'webmail' && !syncing && syncNotice && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            {syncNotice}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSyncMailbox(false, 'manual')}
              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-extrabold transition"
            >
              Sync now
            </button>
            <button type="button" onClick={() => setSyncNotice(null)} aria-label="Dismiss" className="text-amber-700 dark:text-amber-300 font-bold px-1">
              &times;
            </button>
          </span>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {viewMode === 'manager' ? (
          /* ========================================================================= */
          /* 1. HOSTINGER EMAIL ACCOUNTS & STORAGE MANAGEMENT DASHBOARD               */
          /* ========================================================================= */
          <div className="flex-1 flex overflow-hidden">
            <DashboardSidebar
              onLogout={() => logout()}
              isMobileOpen={isManagerSidebarOpen}
              onCloseMobile={() => setIsManagerSidebarOpen(false)}
              userEmail={user?.email}
              domainCount={userDomains.length}
              mailboxCount={accounts.length}
            />

            <div className="flex-1 overflow-y-auto p-4 sm:p-8">
              <div className="max-w-7xl mx-auto w-full space-y-6">
            {/* Breadcrumbs */}
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {selectedDomainView ? (
                <>
                  <Link
                    href="/domains"
                    className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline font-bold"
                  >
                    <Globe className="w-3.5 h-3.5" /> All Domains
                  </Link>
                  <span>&gt;</span>
                  <span className="text-slate-800 dark:text-slate-200 font-extrabold font-mono">{selectedDomainView}</span>
                  <span>&gt;</span>
                  <span>Mailboxes</span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-bold">
                    <Mail className="w-3.5 h-3.5" /> Emails
                  </span>
                  <span>&gt;</span>
                  <span className="text-slate-800 dark:text-slate-200 font-bold">cPanel Email Accounts</span>
                </>
              )}
            </div>

            {/* DNS Records Ready Website Alert Banner */}
            {unreadDnsAlerts.length > 0 && (
              <div className="space-y-2.5">
                {unreadDnsAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 dark:from-indigo-500/10 dark:via-sky-500/10 dark:to-emerald-500/10 border border-indigo-200 dark:border-indigo-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {alert.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {alert.message}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => openDnsModalForDomain(alert.domain, alert.id)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-md inline-flex items-center gap-1.5"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>View DNS Records</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkNotifRead(alert.id)}
                        className="px-2.5 py-2 rounded-xl text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* STORAGE OVERVIEW METRIC CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1"><span>Total Account Storage</span><Database className="w-4 h-4 text-indigo-500" /></div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">{totalCapacityGB} GB</div>
                <p className="text-[10px] text-slate-400 mt-1">Total account storage limit</p>
              </div>
              <div className={`p-5 rounded-2xl bg-white dark:bg-[#0c121e] border shadow-sm ${isStorageFull ? 'border-red-300 dark:border-red-500/40' : 'border-slate-200 dark:border-slate-800/80'}`}>
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1"><span>Storage Used</span><Layers className="w-4 h-4 text-sky-500" /></div>
                <div className={`text-2xl font-extrabold font-mono ${isStorageFull ? 'text-red-600 dark:text-red-400' : 'text-sky-600 dark:text-sky-400'}`}>{formatStorage(userQuota?.usedBytes)}</div>
                <p className="text-[10px] text-slate-400 mt-1">{usedPercent}% of total capacity</p>
              </div>
              <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-1"><span>Available Storage</span><CheckCircle2 className="w-4 h-4 text-emerald-500" /></div>
                <div className={`text-2xl font-extrabold font-mono ${isStorageFull ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{isStorageFull ? '0 GB' : `${remainingFreeGB} GB`}</div>
                <p className="text-[10px] text-slate-400 mt-1">{isStorageFull ? 'Limit reached - free up emails' : 'Remaining before limit'}</p>
              </div>
            </div>

            {/* Storage usage left, wheel graph right */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div className={`p-5 rounded-2xl bg-white dark:bg-[#0c121e] border shadow-sm flex flex-col justify-center gap-4 h-full ${isStorageFull ? 'border-red-300 dark:border-red-500/40' : 'border-slate-200 dark:border-slate-800/80'}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2"><HardDrive className={`w-4 h-4 ${isStorageFull ? 'text-red-500' : 'text-indigo-500'}`} /> Account Storage Usage</span>
                <span className={`font-extrabold font-mono ${isStorageFull ? 'text-red-600 dark:text-red-400' : 'text-indigo-600 dark:text-indigo-400'}`}>{formatStorage(userQuota?.usedBytes)} Used of {totalCapacityGB} GB Total</span>
              </div>
              <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <div style={{ width: `${usedPercent}%` }} className={`h-full transition-all duration-300 ${isStorageFull ? 'bg-red-500' : usedPercent >= 85 ? 'bg-amber-500' : 'bg-gradient-to-r from-sky-500 to-indigo-600'}`} />
              </div>
              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full inline-block ${isStorageFull ? 'bg-red-500' : 'bg-sky-500'}`} /> Used Data: <strong>{formatStorage(userQuota?.usedBytes)} ({usedPercent}%)</strong></span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Available: <strong>{remainingFreeGB} GB</strong></span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" /> Total Limit: <strong>{totalCapacityGB} GB</strong></span>
              </div>
              {isStorageFull && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
                  <span>Storage limit reached ({totalCapacityGB} GB). New incoming or outgoing emails will not be saved, sent, or received until you delete emails or increase your total storage.</span>
                </div>
              )}
            </div>


            <div className="p-5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 shadow-sm flex items-center justify-center gap-8 h-full py-6">
              <div className="relative w-36 h-36 shrink-0">
                <svg viewBox="0 0 120 120" className="w-36 h-36 -rotate-90">
                  <circle cx="60" cy="60" r="46" fill="none" strokeWidth="22" className="stroke-slate-200 dark:stroke-slate-700" />
                  <circle cx="60" cy="60" r="46" fill="none" strokeWidth="22" className="stroke-emerald-500 transition-all duration-700" strokeDasharray={`${Math.max(totalUsedGB > 0 ? 8 : 0, (Math.min(100, totalCapacityGB > 0 ? (totalUsedGB / totalCapacityGB) * 100 : 0) / 100) * 289.03)} 289.03`} />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-extrabold font-mono text-slate-900 dark:text-white">{totalCapacityGB > 0 ? ((totalUsedGB / totalCapacityGB) * 100).toFixed(2) : '0.00'}%</span>
                  <span className="text-[10px] font-bold text-slate-400">Used</span>
                </div>
              </div>
              <div className="space-y-3 text-xs">
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Storage Wheel</p>
                <p className="flex items-center gap-2 text-slate-500 dark:text-slate-400"><span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Used: <strong className="text-slate-800 dark:text-slate-100">{formatStorage(userQuota?.usedBytes)}</strong></p>
                <p className="flex items-center gap-2 text-slate-500 dark:text-slate-400"><span className="w-3 h-3 rounded-sm bg-slate-300 dark:bg-slate-600 inline-block" /> Free: <strong className="text-slate-800 dark:text-slate-100">{remainingFreeGB} GB</strong></p>
                <p className="text-slate-400">Total: <strong className="text-slate-800 dark:text-slate-100">{totalCapacityGB} GB</strong></p>
              </div>
            </div>
            </div>

            {/* 1. HOSTINGER-STYLE VIEW: DOMAINS VIEW VS SPECIFIC DOMAIN MAILBOXES VIEW */}
            {!selectedDomainView ? (
              /* DOMAINS LIST VIEW (Hostinger style: user sees their domains first) */
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <Globe className="w-5 h-5 text-indigo-500" />
                      <span>Connected Domains ({userDomains.length})</span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      All your domains. Open cPanel on any domain to manage its email accounts, forwarders and routing.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={fetchAccounts}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shadow-sm flex items-center gap-1.5 text-xs font-bold px-3 py-1.5"
                      title="Refresh"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>

                    <button
                      onClick={() => selectedDomainView ? router.push(`/email-accounts/create?domain=${encodeURIComponent(selectedDomainView)}`) : setIsClaimModalOpen(true)}
                      className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Domain / Email</span>
                    </button>
                  </div>
                </div>

                {/* Live Hostinger Pending DNS Banner when user opens a domain's Mailboxes view */}
                {selectedDomainDns && !selectedDomainDns.isConfigured && selectedDomainDns.totalCount > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/35 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-amber-950 dark:text-amber-100">
                          DNS Setup Pending for @{selectedDomainView} ({selectedDomainDns.pendingCount} of {selectedDomainDns.totalCount} records remaining)
                        </p>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          Add the required Mail DNS records (MX, SPF, DKIM, DMARC) fetched from the mail server into your domain registrar so sending &amp; receiving emails work properly.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedDomainView) {
                          setSelectedDnsDomain(selectedDomainView);
                          setIsDnsModalOpen(true);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold transition shadow-sm flex items-center gap-1.5 shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>View &amp; Add DNS Records</span>
                    </button>
                  </div>
                )}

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
                      className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/25 inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add Domain / Create Mail
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {userDomains.map((domain, domainIndex) => {
                      const domainAccounts = accounts.filter(
                        (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
                      );
                      const reqMeta = domainRequestInfo.find((r) => r.domain.toLowerCase() === domain.toLowerCase());
                      const liveDnsMeta = domainDnsStatusMap[domain.toLowerCase()];
                      const totalDomainUsedBytes = domainAccounts.reduce(
                        (sum, a) => sum + Number(a.storageUsedBytes || 0),
                        0
                      );

                      return (
                        <div
                          key={domain}
                          onClick={() => {
                            setSelectedDomainView(domain);
                          }}
                          style={{ animationDelay: `${Math.min(domainIndex, 8) * 60}ms` }}
                          className={`animate-rise card-hover relative p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 hover:border-indigo-500/50 cursor-pointer group flex flex-col md:flex-row items-start md:items-center justify-between gap-3 ${cpanelMenuDomain === domain ? 'z-30' : ''}`}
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
                                {liveDnsMeta && liveDnsMeta.totalCount > 0 && !liveDnsMeta.isConfigured ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDnsDomain(domain);
                                      setIsDnsModalOpen(true);
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1 hover:bg-amber-200/70 transition"
                                  >
                                    <AlertTriangle className="w-3 h-3" /> DNS Pending ({liveDnsMeta.pendingCount} left)
                                  </button>
                                ) : liveDnsMeta?.isConfigured &&
                                  liveDnsMeta.totalCount > 0 &&
                                  (liveDnsMeta.dnsSource === 'HOSTINGER_LIVE' || reqMeta?.status !== 'PENDING') ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> DNS Active
                                  </span>
                                ) : liveDnsMeta?.isConfigured && liveDnsMeta.totalCount > 0 && reqMeta?.status === 'PENDING' ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Records Verified
                                  </span>
                                ) : reqMeta?.dnsReady ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> DNS Ready ({reqMeta.dnsRecordCount})
                                  </span>
                                ) : null}
                                {reqMeta?.status === 'PENDING' ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" /> Pending Verification
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Active
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {domainAccounts.length} {domainAccounts.length === 1 ? 'Mailbox' : 'Mailboxes'} configured
                                <span className="text-slate-300 dark:text-slate-600 mx-1.5">&bull;</span>
                                {formatStorage(totalDomainUsedBytes)} used
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full md:w-auto justify-end" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDnsDomain(domain);
                                setIsDnsModalOpen(true);
                              }}
                              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                              title="View DNS Records for this domain"
                            >
                              DNS Records
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDomainSettingsModal({ domain, tab: 'settings' });
                              }}
                              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
                              title="Domain settings"
                              aria-label={`Settings for ${domain}`}
                            >
                              <Settings className="w-4 h-4" />
                            </button>

                            <div className="relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCpanelMenuDomain(cpanelMenuDomain === domain ? null : domain);
                                }}
                                aria-expanded={cpanelMenuDomain === domain}
                                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-sm inline-flex items-center gap-1.5"
                              >
                                <span>cPanel</span>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${cpanelMenuDomain === domain ? 'rotate-180' : ''}`} />
                              </button>
                              {cpanelMenuDomain === domain && (
                                <>
                                  <div className="fixed inset-0 z-40" onClick={() => setCpanelMenuDomain(null)} />
                                  <div className="animate-pop absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-2 space-y-0.5">
                                    {[
                                      {
                                        icon: <Mail className="w-4 h-4" />,
                                        title: 'Email Accounts',
                                        desc: 'Create and manage email accounts',
                                        action: () => setSelectedDomainView(domain)
                                      },
                                      {
                                        icon: <Forward className="w-4 h-4" />,
                                        title: 'Forwarders',
                                        desc: 'Send a copy of any incoming email from one address to another',
                                        action: () => setCpanelPicker({ domain, tab: 'forwarders' })
                                      },
                                      {
                                        icon: <Reply className="w-4 h-4" />,
                                        title: 'Autoresponder',
                                        desc: 'Configure an email account to send automated emails',
                                        action: () => setCpanelPicker({ domain, tab: 'autoreply' })
                                      },
                                      {
                                        icon: <Route className="w-4 h-4" />,
                                        title: 'Email Routing',
                                        desc: "Route this domain's incoming mail to a specific mailbox (catch-all)",
                                        action: () => setDomainSettingsModal({ domain, tab: 'settings' })
                                      },
                                      {
                                        icon: <Plus className="w-4 h-4" />,
                                        title: 'Create Mailbox',
                                        desc: `New email address on ${domain}`,
                                        action: () => {
                                          router.push(`/email-accounts/create?domain=${encodeURIComponent(domain)}`);
                                        }
                                      }
                                    ].map((item) => (
                                      <button
                                        key={item.title}
                                        type="button"
                                        onClick={() => { setCpanelMenuDomain(null); item.action(); }}
                                        className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
                                      >
                                        <span className="mt-0.5 text-indigo-600 dark:text-indigo-300 shrink-0">{item.icon}</span>
                                        <span className="min-w-0">
                                          <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</span>
                                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</span>
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* 2. MAILBOXES FOR SELECTED DOMAIN (cPanel Email Accounts style) */
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Link
                        href="/domains"
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" /> All Domains
                      </Link>
                      <span className="text-slate-400 text-xs">/</span>
                      <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                        {selectedDomainView}
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      Email Accounts &mdash; {selectedDomainView} ({domainFilteredMailboxes.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Manage mailboxes, storage allocation, and open webmail for @{selectedDomainView}.
                    </p>
                  </div>

                  {/* Top-right controls: row 1 domain + add domain + DNS, row 2 search + create mailbox */}
                  <div className="flex flex-col items-stretch lg:items-end gap-2 w-full lg:w-auto">
                    <div className="flex flex-wrap items-center gap-2">
                      {userDomains.length > 0 && (
                        <div className="flex items-center gap-2 bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-xl px-3 py-1.5 shadow-sm">
                          <Globe className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Domain:</span>
                          <select aria-label="Switch domain" value={selectedDomainView || ''} onChange={(e) => setSelectedDomainView(e.target.value)} className="bg-transparent text-xs font-extrabold font-mono text-slate-900 dark:text-white focus:outline-none cursor-pointer pr-1">
                            {userDomains.map((dom) => (<option key={dom} value={dom} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{dom}</option>))}
                          </select>
                        </div>
                      )}
                      <button type="button" onClick={() => setIsClaimModalOpen(true)} className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap">
                        <Plus className="w-3.5 h-3.5" /><span>Add New Domain</span>
                      </button>
                      <button type="button" onClick={() => { setSelectedDnsDomain(selectedDomainView); setIsDnsModalOpen(true); }} className="px-3 py-1.5 rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-bold transition flex items-center gap-1.5 shadow-sm whitespace-nowrap">
                        <Globe className="w-3.5 h-3.5 text-sky-500" /><span>DNS</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 sm:w-56">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input type="text" value={mailboxSearch} onChange={(e) => setMailboxSearch(e.target.value)} placeholder={`Search @${selectedDomainView}...`} className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm" />
                      </div>
                      <button type="button" onClick={() => router.push(selectedDomainView ? `/email-accounts/create?domain=${encodeURIComponent(selectedDomainView)}` : '/email-accounts/create')} className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap">
                        <Plus className="w-3.5 h-3.5" /><span>Create Mailbox</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Hostinger Pending DNS Banner when user opens a domain's Mailboxes view */}
                {selectedDomainDns && !selectedDomainDns.isConfigured && selectedDomainDns.totalCount > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/35 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-amber-950 dark:text-amber-100">
                          DNS Setup Pending for @{selectedDomainView} ({selectedDomainDns.pendingCount} of {selectedDomainDns.totalCount} records remaining)
                        </p>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          Add the required Mail DNS records (MX, SPF, DKIM, DMARC) fetched from the mail server into your domain registrar so sending &amp; receiving emails work properly.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedDomainView) {
                          setSelectedDnsDomain(selectedDomainView);
                          setIsDnsModalOpen(true);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold transition shadow-sm flex items-center gap-1.5 shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>View &amp; Add DNS Records</span>
                    </button>
                  </div>
                )}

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
                      className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/25 inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add Domain / Create Mail
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {userDomains.map((domain, domainIndex) => {
                      const domainAccounts = accounts.filter(
                        (a) => a.email.split('@')[1]?.toLowerCase() === domain.toLowerCase()
                      );
                      const reqMeta = domainRequestInfo.find((r) => r.domain.toLowerCase() === domain.toLowerCase());
                      const liveDnsMeta = domainDnsStatusMap[domain.toLowerCase()];
                      const totalDomainUsedBytes = domainAccounts.reduce(
                        (sum, a) => sum + Number(a.storageUsedBytes || 0),
                        0
                      );

                      return (
                        <div
                          key={domain}
                          onClick={() => {
                            setSelectedDomainView(domain);
                          }}
                          style={{ animationDelay: `${Math.min(domainIndex, 8) * 60}ms` }}
                          className={`animate-rise card-hover relative p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800/80 hover:border-indigo-500/50 cursor-pointer group flex flex-col md:flex-row items-start md:items-center justify-between gap-3 ${cpanelMenuDomain === domain ? 'z-30' : ''}`}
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
                                {liveDnsMeta && liveDnsMeta.totalCount > 0 && !liveDnsMeta.isConfigured ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDnsDomain(domain);
                                      setIsDnsModalOpen(true);
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1 hover:bg-amber-200/70 transition"
                                  >
                                    <AlertTriangle className="w-3 h-3" /> DNS Pending ({liveDnsMeta.pendingCount} left)
                                  </button>
                                ) : liveDnsMeta?.isConfigured &&
                                  liveDnsMeta.totalCount > 0 &&
                                  (liveDnsMeta.dnsSource === 'HOSTINGER_LIVE' || reqMeta?.status !== 'PENDING') ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> DNS Active
                                  </span>
                                ) : liveDnsMeta?.isConfigured && liveDnsMeta.totalCount > 0 && reqMeta?.status === 'PENDING' ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Records Verified
                                  </span>
                                ) : reqMeta?.dnsReady ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> DNS Ready ({reqMeta.dnsRecordCount})
                                  </span>
                                ) : null}
                                {reqMeta?.status === 'PENDING' ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" /> Pending Verification
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Active
                                  </span>
                                )}
                              </div>

                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {domainAccounts.length} {domainAccounts.length === 1 ? 'Mailbox' : 'Mailboxes'} configured
                                <span className="text-slate-300 dark:text-slate-600 mx-1.5">&bull;</span>
                                {formatStorage(totalDomainUsedBytes)} used
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 w-full md:w-auto justify-end" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDnsDomain(domain);
                                setIsDnsModalOpen(true);
                              }}
                              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                              title="View DNS Records for this domain"
                            >
                              DNS Records
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDomainSettingsModal({ domain, tab: 'settings' });
                              }}
                              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition"
                              title="Domain settings"
                              aria-label={`Settings for ${domain}`}
                            >
                              <Settings className="w-4 h-4" />
                            </button>

                            <div className="relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCpanelMenuDomain(cpanelMenuDomain === domain ? null : domain);
                                }}
                                aria-expanded={cpanelMenuDomain === domain}
                                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition shadow-sm inline-flex items-center gap-1.5"
                              >
                                <span>cPanel</span>
                                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${cpanelMenuDomain === domain ? 'rotate-180' : ''}`} />
                              </button>
                              {cpanelMenuDomain === domain && (
                                <>
                                  <div className="fixed inset-0 z-40" onClick={() => setCpanelMenuDomain(null)} />
                                  <div className="animate-pop absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-2 space-y-0.5">
                                    {[
                                      {
                                        icon: <Mail className="w-4 h-4" />,
                                        title: 'Email Accounts',
                                        desc: 'Create and manage email accounts',
                                        action: () => setSelectedDomainView(domain)
                                      },
                                      {
                                        icon: <Forward className="w-4 h-4" />,
                                        title: 'Forwarders',
                                        desc: 'Send a copy of any incoming email from one address to another',
                                        action: () => setCpanelPicker({ domain, tab: 'forwarders' })
                                      },
                                      {
                                        icon: <Reply className="w-4 h-4" />,
                                        title: 'Autoresponder',
                                        desc: 'Configure an email account to send automated emails',
                                        action: () => setCpanelPicker({ domain, tab: 'autoreply' })
                                      },
                                      {
                                        icon: <Route className="w-4 h-4" />,
                                        title: 'Email Routing',
                                        desc: "Route this domain's incoming mail to a specific mailbox (catch-all)",
                                        action: () => setDomainSettingsModal({ domain, tab: 'settings' })
                                      },
                                      {
                                        icon: <Plus className="w-4 h-4" />,
                                        title: 'Create Mailbox',
                                        desc: `New email address on ${domain}`,
                                        action: () => {
                                          router.push(`/email-accounts/create?domain=${encodeURIComponent(domain)}`);
                                        }
                                      }
                                    ].map((item) => (
                                      <button
                                        key={item.title}
                                        type="button"
                                        onClick={() => { setCpanelMenuDomain(null); item.action(); }}
                                        className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition"
                                      >
                                        <span className="mt-0.5 text-indigo-600 dark:text-indigo-300 shrink-0">{item.icon}</span>
                                        <span className="min-w-0">
                                          <span className="block text-xs font-extrabold text-slate-900 dark:text-white">{item.title}</span>
                                          <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</span>
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* 2. MAILBOXES FOR SELECTED DOMAIN (cPanel Email Accounts style) */
              <div className="space-y-4">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Link
                        href="/domains"
                        className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" /> All Domains
                      </Link>
                      <span className="text-slate-400 text-xs">/</span>
                      <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                        {selectedDomainView}
                      </span>
                    </div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      Email Accounts &mdash; {selectedDomainView} ({domainFilteredMailboxes.length})
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Manage mailboxes, storage allocation, and open webmail for @{selectedDomainView}.
                    </p>
                  </div>

                  {/* Top-right controls including in-page Domain Switcher box (per sample cPanel guide) */}
                  <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    {userDomains.length > 0 && (
                      <div className="flex items-center gap-2 bg-white dark:bg-[#0c121e] border border-indigo-200 dark:border-indigo-500/30 rounded-xl px-3 py-1.5 shadow-sm">
                        <Globe className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Domain:
                        </span>
                        <select
                          aria-label="Switch domain"
                          value={selectedDomainView || ''}
                          onChange={(e) => setSelectedDomainView(e.target.value)}
                          className="bg-transparent text-xs font-extrabold font-mono text-slate-900 dark:text-white focus:outline-none cursor-pointer pr-1"
                        >
                          {userDomains.map((dom) => (
                            <option
                              key={dom}
                              value={dom}
                              className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            >
                              {dom}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="relative flex-1 sm:w-56">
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
                      onClick={() => router.push(selectedDomainView ? `/email-accounts/create?domain=${encodeURIComponent(selectedDomainView)}` : '/email-accounts/create')}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Create Mailbox</span>
                    </button>
                  </div>
                </div>

                {/* Live Hostinger Pending DNS Banner when user opens a domain's Mailboxes view */}
                {selectedDomainDns && !selectedDomainDns.isConfigured && selectedDomainDns.totalCount > 0 && (
                  <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/35 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-xs font-extrabold text-amber-950 dark:text-amber-100">
                          DNS Setup Pending for @{selectedDomainView} ({selectedDomainDns.pendingCount} of {selectedDomainDns.totalCount} records remaining)
                        </p>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          Add the required Mail DNS records (MX, SPF, DKIM, DMARC) fetched from the mail server into your domain registrar so sending &amp; receiving emails work properly.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedDomainView) {
                          setSelectedDnsDomain(selectedDomainView);
                          setIsDnsModalOpen(true);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold transition shadow-sm flex items-center gap-1.5 shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>View &amp; Add DNS Records</span>
                    </button>
                  </div>
                )}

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
                      onClick={() => router.push(selectedDomainView ? `/email-accounts/create?domain=${encodeURIComponent(selectedDomainView)}` : '/email-accounts/create')}
                      className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-purple-600/25 inline-flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Create Mailbox (@{selectedDomainView})
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* cPanel-style toolbar: filter, bulk delete, pagination */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-extrabold text-slate-700 dark:text-slate-200">Filter:</span>
                        {([
                          { id: 'all', label: 'All' },
                          { id: 'restricted', label: 'Restricted' },
                          { id: 'exceeded', label: 'Exceeded Storage' }
                        ] as const).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => { setCpanelFilter(f.id); setCpanelPage(1); }}
                            className={`px-2.5 py-1 rounded-lg font-bold transition ${
                              cpanelFilter === f.id
                                ? 'bg-indigo-600 text-white'
                                : 'text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <span className="text-[11px] font-bold text-slate-400">
                        {cpanelRows.length === 0 ? 0 : (cpanelSafePage - 1) * 20 + 1} - {Math.min(cpanelRows.length, cpanelSafePage * 20)} of {cpanelRows.length}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cpanelPageRows.length > 0 && cpanelPageRows.every((a) => cpanelSelected.includes(a.id))}
                            onChange={() =>
                              setCpanelSelected((prev) =>
                                cpanelPageRows.every((a) => prev.includes(a.id))
                                  ? prev.filter((id) => !cpanelPageRows.some((a) => a.id === id))
                                  : Array.from(new Set([...prev, ...cpanelPageRows.map((a) => a.id)]))
                              )
                            }
                            className="w-4 h-4 accent-indigo-600"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={!cpanelSelected.length || cpanelDeleting}
                          onClick={async () => {
                            const names = accounts.filter((a) => cpanelSelected.includes(a.id)).map((a) => a.email);
                            if (!window.confirm(`Delete ${names.length} email account(s) permanently?\n\n${names.join('\n')}\n\nThe mailboxes and all their mail will be removed from the mail server. This cannot be undone.`)) return;
                            setCpanelDeleting(true);
                            let done = 0;
                            const failures: string[] = [];
                            for (const id of cpanelSelected) {
                              try {
                                await api.delete(`/accounts/${id}?removeFromHostinger=true`);
                                done += 1;
                              } catch (err: any) {
                                const acc = accounts.find((a) => a.id === id);
                                failures.push(`${acc?.email || id}: ${err?.response?.data?.error || err.message}`);
                              }
                            }
                            setCpanelDeleting(false);
                            setCpanelSelected([]);
                            setNotification(
                              failures.length
                                ? { type: 'error', message: `Deleted ${done}. Failed: ${failures.join(' | ')}` }
                                : { type: 'success', message: `${done} email account(s) deleted.` }
                            );
                            fetchAccounts();
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-500/10 transition"
                        >
                          {cpanelDeleting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                          Delete{cpanelSelected.length ? ` (${cpanelSelected.length})` : ''}
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" disabled={cpanelSafePage === 1} onClick={() => setCpanelPage(1)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">{'<<'}</button>
                        <button type="button" disabled={cpanelSafePage === 1} onClick={() => setCpanelPage(cpanelSafePage - 1)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">{'<'}</button>
                        <span className="px-2 text-xs font-bold text-indigo-600 dark:text-indigo-300">Page {cpanelSafePage} of {cpanelPageCount}</span>
                        <button type="button" disabled={cpanelSafePage === cpanelPageCount} onClick={() => setCpanelPage(cpanelSafePage + 1)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">{'>'}</button>
                        <button type="button" disabled={cpanelSafePage === cpanelPageCount} onClick={() => setCpanelPage(cpanelPageCount)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-500 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 transition">{'>>'}</button>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
                      <table className="w-full min-w-[820px] text-left">
                        <thead>
                          <tr className="border-b-2 border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-indigo-600 dark:text-indigo-300">
                            <th className="px-4 py-3 w-10" />
                            <th className="px-2 py-3">Account @ Domain</th>
                            <th className="px-2 py-3">Restrictions</th>
                            <th className="px-2 py-3">Storage: Used / Allocated / %</th>
                            <th className="px-4 py-3" />
                          </tr>
                        </thead>
                        <tbody>
                          {cpanelPageRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-12 text-center text-xs font-bold text-slate-400">
                                No email accounts match this filter.
                              </td>
                            </tr>
                          ) : (
                            cpanelPageRows.map((acc, rowIndex) => {
                              const accQuotaBytes = Number(acc.storageQuotaBytes || 0);
                              const accUsedBytes = Number(acc.storageUsedBytes || 0);
                              const usagePercent = accQuotaBytes > 0 ? Math.min(100, (accUsedBytes / accQuotaBytes) * 100) : 0;
                              const isEditing = editingMailboxId === acc.id;
                              const restricted = isAccountRestricted(acc);
                              const rowButtonClass =
                                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition whitespace-nowrap';
                              return (
                                <React.Fragment key={acc.id}>
                                  <tr style={{ animationDelay: `${Math.min(rowIndex, 10) * 35}ms` }} className="animate-list-in border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition">
                                    <td className="px-4 py-3">
                                      <input
                                        type="checkbox"
                                        checked={cpanelSelected.includes(acc.id)}
                                        onChange={() =>
                                          setCpanelSelected((prev) =>
                                            prev.includes(acc.id) ? prev.filter((x) => x !== acc.id) : [...prev, acc.id]
                                          )
                                        }
                                        className="w-4 h-4 accent-indigo-600"
                                      />
                                    </td>
                                    <td className="px-2 py-3">
                                      <button type="button" onClick={() => acc.status === 'ACTIVE' && openWebmailForAccount(acc)} className="text-xs font-bold text-indigo-700 dark:text-indigo-300 font-mono hover:underline text-left" title="Open all mails">{acc.email}</button>
                                      <p className="text-[10px] text-slate-400 mt-0.5">
                                        {acc.displayName || acc.email} &bull; {acc.emailCount || 0} messages synced
                                      </p>
                                    </td>
                                    <td className="px-2 py-3">
                                      {restricted ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-600 dark:text-amber-400">
                                          <AlertTriangle className="w-3.5 h-3.5" /> Restricted
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                                          <CheckCircle2 className="w-3.5 h-3.5" /> Unrestricted
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-2 py-3 w-56">
                                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                        {formatStorage(acc.storageUsedBytes)} / {formatStorage(acc.storageQuotaBytes)} / {usagePercent.toFixed(2)}%
                                      </p>
                                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${usagePercent >= 90 ? 'bg-red-500' : usagePercent >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                          style={{ width: `${Math.max(usagePercent, accUsedBytes > 0 ? 2 : 0)}%` }}
                                        />
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="flex items-center justify-end gap-2">
                                        {acc.status === 'ACTIVE' ? (
                                          <button type="button" onClick={() => openWebmailForAccount(acc)} className={rowButtonClass}>
                                            <ExternalLink className="w-3.5 h-3.5" /> Check Email
                                          </button>
                                        ) : acc.status === 'PENDING_SETUP' ? (
                                          <button type="button" onClick={() => fetchAccounts()} className={rowButtonClass}>
                                            <RefreshCw className="w-3.5 h-3.5" /> Check Status
                                          </button>
                                        ) : (
                                          <button type="button" onClick={() => setIsConnectModalOpen(true)} className={rowButtonClass}>
                                            Re-submit Request
                                          </button>
                                        )}
                                        {acc.status === 'ACTIVE' && acc.serverConfig?.provider === 'HOSTINGER' && (
                                          <Link href={`/email-accounts/manage?accountId=${acc.id}`} className={rowButtonClass}>
                                            <Wrench className="w-3.5 h-3.5" /> Manage
                                          </Link>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMailboxMenu(null);
                                            setConnectAppsAccount(acc);
                                          }}
                                          className={rowButtonClass}
                                        >
                                          <Smartphone className="w-3.5 h-3.5" /> Connect Devices
                                        </button>
                                        <div className="relative">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenDomainMenu(null);
                                              setOpenMailboxMenu((prev) => (prev === acc.id ? null : acc.id));
                                            }}
                                            title="Mailbox options"
                                            aria-label={`Options for ${acc.email}`}
                                            className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition shrink-0"
                                          >
                                            <MoreVertical className="w-4 h-4" />
                                          </button>
                                          {openMailboxMenu === acc.id && (
                                            <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl py-1.5 z-40">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenMailboxMenu(null);
                                                  setConnectAppsAccount(acc);
                                                }}
                                                className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2 transition"
                                              >
                                                <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                                                <span>Connect apps &amp; devices</span>
                                              </button>
                                              {acc.status === 'ACTIVE' && acc.serverConfig?.provider === 'HOSTINGER' && (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setOpenMailboxMenu(null);
                                                      setManageTab('password');
                                                      setManageAccount(acc);
                                                    }}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2 transition"
                                                  >
                                                    <KeyRound className="w-3.5 h-3.5 text-purple-500" />
                                                    <span>Reset password</span>
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setOpenMailboxMenu(null);
                                                      setManageTab('aliases');
                                                      setManageAccount(acc);
                                                    }}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2 transition"
                                                  >
                                                    <AtSign className="w-3.5 h-3.5 text-sky-500" />
                                                    <span>Aliases, forwarders &amp; reply</span>
                                                  </button>
                                                </>
                                              )}
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setOpenMailboxMenu(null);
                                                  if (isEditing) {
                                                    setEditingMailboxId(null);
                                                  } else {
                                                    const TB = 1024 * 1024 * 1024 * 1024;
                                                    const GB = 1024 * 1024 * 1024;
                                                    const MB = 1024 * 1024;
                                                    setEditingMailboxId(acc.id);
                                                    if (accQuotaBytes >= TB) {
                                                      setNewQuotaUnit('TB');
                                                      setNewQuotaValue(String(Number((accQuotaBytes / TB).toFixed(2))));
                                                    } else if (accQuotaBytes >= GB) {
                                                      setNewQuotaUnit('GB');
                                                      setNewQuotaValue(String(Number((accQuotaBytes / GB).toFixed(2))));
                                                    } else {
                                                      setNewQuotaUnit('MB');
                                                      setNewQuotaValue(String(Math.max(1, Math.round(accQuotaBytes / MB))));
                                                    }
                                                  }
                                                }}
                                                className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center gap-2 transition"
                                              >
                                                <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                                                <span>Adjust storage</span>
                                              </button>
                                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                                              <button
                                                type="button"
                                                onClick={async () => {
                                                  setOpenMailboxMenu(null);
                                                  if (acc.serverConfig?.provider === 'HOSTINGER') {
                                                    setManageTab('delete');
                                                    setManageAccount(acc);
                                                  } else if (window.confirm(`Remove ${acc.email} from your portal?`)) {
                                                    try {
                                                      await api.delete(`/accounts/${acc.id}`);
                                                      if (selectedAccountId === acc.id) setSelectedAccountId(null);
                                                      setNotification({ type: 'success', message: `${acc.email} removed.` });
                                                      fetchAccounts();
                                                    } catch (err: any) {
                                                      setNotification({
                                                        type: 'error',
                                                        message: err?.response?.data?.error || `Failed to remove ${acc.email}`
                                                      });
                                                    }
                                                  }
                                                }}
                                                className="w-full px-4 py-2.5 text-left text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2 transition"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>Delete mailbox</span>
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                  {isEditing && (
                                    <tr className="border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-900/40">
                                      <td colSpan={5} className="px-4 py-4">
                                        <div className="space-y-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="font-bold text-slate-800 dark:text-slate-200">
                                              Set Storage for <span className="font-mono text-indigo-600 dark:text-indigo-400">{acc.email}</span>
                                            </span>
                                            <span className="font-extrabold text-indigo-600 dark:text-indigo-400 font-mono text-xs">
                                              {Number(newQuotaValue) > 0 ? `${newQuotaValue} ${newQuotaUnit}` : 'Enter size'}
                                            </span>
                                          </div>
                                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                                            <input
                                              type="number"
                                              min="1"
                                              step="any"
                                              value={newQuotaValue}
                                              onChange={(e) => setNewQuotaValue(e.target.value)}
                                              placeholder="Enter storage amount (e.g. 500 or 10)"
                                              className="flex-1 bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 shadow-xs"
                                            />
                                            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] p-1 gap-1 shrink-0">
                                              {(['KB', 'MB', 'GB', 'TB'] as const).map((unit) => (
                                                <button
                                                  key={unit}
                                                  type="button"
                                                  onClick={() => setNewQuotaUnit(unit)}
                                                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition ${
                                                    newQuotaUnit === unit
                                                      ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs'
                                                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                  }`}
                                                >
                                                  {unit}
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                            <span className="text-slate-400 font-semibold mr-1">Quick set:</span>
                                            {[
                                              { val: '250', unit: 'MB' as const },
                                              { val: '500', unit: 'MB' as const },
                                              { val: '1', unit: 'GB' as const },
                                              { val: '5', unit: 'GB' as const },
                                              { val: '10', unit: 'GB' as const },
                                              { val: '50', unit: 'GB' as const },
                                              { val: '1', unit: 'TB' as const }
                                            ].map((preset) => (
                                              <button
                                                key={`${preset.val}${preset.unit}`}
                                                type="button"
                                                onClick={() => {
                                                  setNewQuotaValue(preset.val);
                                                  setNewQuotaUnit(preset.unit);
                                                }}
                                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:border-indigo-400 text-slate-700 dark:text-slate-300 font-mono font-bold transition"
                                              >
                                                {preset.val} {preset.unit}
                                              </button>
                                            ))}
                                          </div>
                                          <div className="flex items-center justify-between gap-2 pt-1">
                                            <span className="text-[11px] text-slate-400">
                                              Used: <strong className="font-mono text-slate-600 dark:text-slate-300">{formatStorage(acc.storageUsedBytes)}</strong>
                                            </span>
                                            <div className="flex items-center gap-2">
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
                                                className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-indigo-600/20 disabled:opacity-50"
                                              >
                                                {savingQuota ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                                                Save Storage
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
              )}
            </div>
            )}
              </div>
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* 2. FULL WEBMAIL INBOX VIEW (ACTIVE WHEN USER CLICKS "OPEN WEBMAIL")       */
          /* ========================================================================= */
          <div className="flex-1 flex flex-col overflow-hidden">
            {activeMailboxDns && !activeMailboxDns.isConfigured && activeMailboxDns.totalCount > 0 && (
              <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    DNS pending for <strong className="font-mono">{activeMailboxDomain}</strong> ({activeMailboxDns.pendingCount} of {activeMailboxDns.totalCount} mail records missing) — add them to send/receive emails reliably.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDnsDomain(activeMailboxDomain);
                    setIsDnsModalOpen(true);
                  }}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-extrabold transition flex items-center gap-1.5"
                >
                  <Globe className="w-3 h-3" />
                  <span>View DNS Records</span>
                </button>
              </div>
            )}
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
                          {formatStorage(activeAccount?.storageUsedBytes)} Used &bull; {totalCapacityGB} GB Limit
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
                      setComposeDraftId(null);
                      setComposeBodyIsHtml(false);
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

                {/* Mailbox password needed — this mailbox was linked by the admin and no password is saved yet, so no mail can sync */}
                {viewMode === 'webmail' && activeAccount && activeAccount.hasCredentials === false && (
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
                    emails.map((item, index) => (
                      <div
                        key={item.id}
                        onClick={() => handleSelectEmail(item)}
                        className={`animate-list-in p-3.5 cursor-pointer transition ${
                          selectedEmail?.id === item.id
                            ? 'bg-indigo-50/80 dark:bg-indigo-600/15 border-l-4 border-l-indigo-600'
                            : !item.isRead
                            ? 'bg-white dark:bg-[#0c121e] font-bold'
                            : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-400'
                        }`}
                        style={{ animationDelay: `${Math.min(index * 30, 300)}ms` }}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="text-xs truncate font-bold text-slate-900 dark:text-white">
                            {formatSender(item.from)}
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
                        {selectedEmail.folder === 'DRAFTS' ? (
                          <button
                            onClick={() => handleEditDraft(selectedEmail)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg flex items-center gap-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit Draft
                          </button>
                        ) : (
                          <>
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
                          </>
                        )}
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
                          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(selectedEmail.bodyHtml) }} />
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
          </div>
        )}
      </div>

      {/* MODALS */}
      <ClaimFreeEmailModal
        isOpen={isClaimModalOpen}
        onClose={() => setIsClaimModalOpen(false)}
        onAccountClaimed={() => {
          fetchAccounts();
          fetchUserNotifications();
        }}
        domainsList={userDomains}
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
        onClose={() => {
          setIsDnsModalOpen(false);
          if (selectedDnsDomain) {
            fetchDomainDnsStatusSummary(selectedDnsDomain);
          }
        }}
        defaultDomain={selectedDnsDomain || primaryDomain}
        domainsList={userDomains}
      />

      {cpanelPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="animate-in w-full max-w-md bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {cpanelPicker.tab === 'forwarders' ? 'Forwarders' : 'Autoresponder'} — {cpanelPicker.domain}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Choose the mailbox to manage.</p>
              </div>
              <button type="button" onClick={() => setCpanelPicker(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {accounts.filter((a) => a.email.split('@')[1]?.toLowerCase() === cpanelPicker.domain.toLowerCase()).length === 0 ? (
                <p className="text-xs text-slate-400 px-1 py-2">No mailboxes on this domain yet. Create one from Email Accounts first.</p>
              ) : (
                accounts
                  .filter((a) => a.email.split('@')[1]?.toLowerCase() === cpanelPicker.domain.toLowerCase())
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setManageTab(cpanelPicker.tab);
                        setManageAccount(a);
                        setCpanelPicker(null);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 text-left transition"
                    >
                      <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{a.email}</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-auto text-slate-400 shrink-0" />
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      <MailboxSettingsModal
        isOpen={Boolean(manageAccount)}
        onClose={() => setManageAccount(null)}
        accountId={manageAccount?.id || null}
        email={manageAccount?.email || ''}
        initialTab={manageTab}
        onDeleted={() => {
          if (manageAccount?.id === selectedAccountId) setSelectedAccountId(null);
          setNotification({ type: 'success', message: `${manageAccount?.email} removed.` });
          fetchAccounts();
        }}
      />

      <ConnectAppsModal
        isOpen={Boolean(connectAppsAccount)}
        accountId={connectAppsAccount?.id || null}
        email={connectAppsAccount?.email || ''}
        onClose={() => setConnectAppsAccount(null)}
        onOpenResetPassword={() => {
          if (connectAppsAccount) {
            setManageTab('password');
            setManageAccount(connectAppsAccount);
          }
        }}
      />

      <DomainSettingsModal
        isOpen={Boolean(domainSettingsModal)}
        domain={domainSettingsModal?.domain || ''}
        initialTab={domainSettingsModal?.tab || 'settings'}
        onClose={() => setDomainSettingsModal(null)}
        onDomainCancelled={(cancelledDom) => {
          if (selectedDomainView?.toLowerCase() === cancelledDom.toLowerCase()) {
            setSelectedDomainView(null);
          }
          setNotification({
            type: 'success',
            message: `${cancelledDom} disconnected from your portal.`
          });
          fetchAccounts();
          fetchUserNotifications();
        }}
        onOpenDnsForDomain={(dom) => {
          setSelectedDnsDomain(dom);
          setIsDnsModalOpen(true);
        }}
      />

      <UserStorageModal
        isOpen={isStorageModalOpen}
        onClose={() => setIsStorageModalOpen(false)}
        onQuotaUpdated={fetchAccounts}
      />

      <ComposeModal
        isOpen={isComposeOpen}
        onClose={() => {
          setIsComposeOpen(false);
          setComposeDraftId(null);
          setComposeBodyIsHtml(false);
        }}
        accounts={accounts.filter((a) => a.status === 'ACTIVE') as any}
        defaultAccountId={activeAccount?.status === 'ACTIVE' ? selectedAccountId : undefined}
        initialTo={composeTo}
        initialSubject={composeSubject}
        initialBody={composeBody}
        initialBodyIsHtml={composeBodyIsHtml}
        draftId={composeDraftId}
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
