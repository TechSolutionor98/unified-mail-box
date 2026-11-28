'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Server,
  Sparkles,
  ChevronDown,
  ChevronUp,
  HardDrive,
  Check,
  Eye,
  EyeOff,
  Copy,
  ArrowRight,
  PlusCircle,
  Settings2,
  Info,
  ShieldCheck,
  Globe
} from 'lucide-react';
import { api } from '@/lib/api';

interface ConnectAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccountConnected: () => void;
  existingDomains?: string[];
  remainingFreeGB?: number;
  onOpenWebmailForAccount?: (accountEmail: string) => void;
  onOpenDnsForDomain?: (domain: string) => void;
}

type ModalTab = 'create_business' | 'connect_existing';

export const ConnectAccountModal: React.FC<ConnectAccountModalProps> = ({
  isOpen,
  onClose,
  onAccountConnected,
  existingDomains = [],
  remainingFreeGB = 9,
  onOpenWebmailForAccount,
  onOpenDnsForDomain
}) => {
  // Tab Mode: 'create_business' (New Hostinger Mailbox) | 'connect_existing' (Gmail, Outlook, Hostinger, Custom)
  const [activeTab, setActiveTab] = useState<ModalTab>('create_business');

  // Domains loaded from Hostinger API or props
  const [availableDomains, setAvailableDomains] = useState<string[]>(existingDomains);
  const [domain, setDomain] = useState<string>('techsolutionor.com');
  const [customDomain, setCustomDomain] = useState<string>('');
  const [isCustomDomain, setIsCustomDomain] = useState<boolean>(false);

  // Tab 1: Create Business Email State
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [storageGB, setStorageGB] = useState<number>(1);
  const [displayName, setDisplayName] = useState('');

  // Tab 2: Connect Existing Email State
  const [existingEmail, setExistingEmail] = useState('');
  const [existingPassword, setExistingPassword] = useState('');
  const [showExistingPassword, setShowExistingPassword] = useState(false);
  const [existingDisplayName, setExistingDisplayName] = useState('');
  const [existingStorageGB, setExistingStorageGB] = useState<number>(1);

  // Advanced IMAP/SMTP Customization for Tab 2
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [customImapHost, setCustomImapHost] = useState('');
  const [customImapPort, setCustomImapPort] = useState(993);
  const [customImapSecure, setCustomImapSecure] = useState(true);
  const [customSmtpHost, setCustomSmtpHost] = useState('');
  const [customSmtpPort, setCustomSmtpPort] = useState(465);
  const [customSmtpSecure, setCustomSmtpSecure] = useState(true);

  // Submission & Results State
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    email: string;
    password?: string;
    mode: 'created' | 'connected';
  } | null>(null);
  const [showAppConfigs, setShowAppConfigs] = useState(false);

  // Fetch verified Hostinger domains on modal open
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    const fetchDomains = async () => {
      try {
        const res = await api.get('/hostinger/domains');
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          if (mounted) {
            const merged = Array.from(new Set([...res.data.data, ...existingDomains]));
            setAvailableDomains(merged);
            if (!merged.includes(domain)) {
              setDomain(merged[0]);
            }
          }
        }
      } catch {
        if (existingDomains.length > 0) {
          setAvailableDomains(existingDomains);
        }
      }
    };

    fetchDomains();
    return () => {
      mounted = false;
    };
  }, [isOpen, existingDomains]);

  // Set default domain from list if available
  useEffect(() => {
    if (availableDomains.length > 0 && !domain) {
      setDomain(availableDomains[0]);
      setIsCustomDomain(false);
    }
  }, [availableDomains]);

  // Generate strong 14-character password
  const generateStrongPassword = () => {
    const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lowers = 'abcdefghijkmnopqrstuvwxyz';
    const numbers = '23456789';
    const symbols = '!@#$%^&*';
    const all = uppers + lowers + numbers + symbols;

    let pwd = '';
    pwd += uppers[Math.floor(Math.random() * uppers.length)];
    pwd += lowers[Math.floor(Math.random() * lowers.length)];
    pwd += numbers[Math.floor(Math.random() * numbers.length)];
    pwd += symbols[Math.floor(Math.random() * symbols.length)];

    for (let i = 4; i < 14; i++) {
      pwd += all[Math.floor(Math.random() * all.length)];
    }

    const shuffled = pwd.split('').sort(() => 0.5 - Math.random()).join('');
    setPassword(shuffled);
    setShowPassword(true);
  };

  const handleCopyPassword = () => {
    const textToCopy = successData?.password || password;
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  // Password requirements & strength checklist
  const pwdChecks = useMemo(() => {
    return {
      length: password.length >= 8 && password.length <= 50,
      number: /\d/.test(password),
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      symbol: /[^A-Za-z0-9]/.test(password)
    };
  }, [password]);

  const passedChecksCount = Object.values(pwdChecks).filter(Boolean).length;
  let strengthLabel = 'Weak';
  let strengthColor = 'bg-red-500';
  let strengthTextColor = 'text-red-500';

  if (passedChecksCount >= 5) {
    strengthLabel = 'Very strong';
    strengthColor = 'bg-emerald-500';
    strengthTextColor = 'text-emerald-500';
  } else if (passedChecksCount >= 4) {
    strengthLabel = 'Strong';
    strengthColor = 'bg-emerald-500';
    strengthTextColor = 'text-emerald-500';
  } else if (passedChecksCount >= 3) {
    strengthLabel = 'Fair';
    strengthColor = 'bg-amber-500';
    strengthTextColor = 'text-amber-500';
  }

  // Detect provider for "Connect Existing Email" tab
  const detectedProvider = useMemo(() => {
    const emailLower = existingEmail.trim().toLowerCase();
    if (!emailLower || !emailLower.includes('@')) return null;

    const emailDomain = emailLower.split('@')[1] || '';

    if (emailDomain.includes('gmail.com') || emailDomain.includes('googlemail.com')) {
      return {
        name: 'Google / Gmail',
        icon: 'google',
        color: 'text-red-500 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20',
        hint: 'For Gmail accounts with 2FA, please use a 16-character Google App Password (myaccount.google.com/apppasswords).'
      };
    }
    if (emailDomain.includes('outlook.com') || emailDomain.includes('hotmail.com') || emailDomain.includes('live.com') || emailDomain.includes('office365.com')) {
      return {
        name: 'Microsoft Outlook / Office 365',
        icon: 'microsoft',
        color: 'text-blue-500 bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20',
        hint: 'Use your Microsoft account password or app password.'
      };
    }
    if (emailDomain.includes('yahoo.com') || emailDomain.includes('ymail.com')) {
      return {
        name: 'Yahoo Mail',
        icon: 'yahoo',
        color: 'text-purple-500 bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20',
        hint: 'Yahoo requires an App Password from your Yahoo account security settings.'
      };
    }
    if (emailDomain.includes('hostinger') || availableDomains.includes(emailDomain)) {
      return {
        name: 'Hostinger Business Mail',
        icon: 'hostinger',
        color: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/20',
        hint: 'Standard Hostinger Webmail credentials.'
      };
    }

    return {
      name: 'Custom Domain / Auto IMAP',
      icon: 'custom',
      color: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
      hint: 'Server settings will be auto-detected via DNS MX records.'
    };
  }, [existingEmail, availableDomains]);

  // Handle smart typing in the Create Business Email username field
  const handleUsernameChange = (val: string) => {
    // If user pastes a full email address containing @
    if (val.includes('@')) {
      const parts = val.split('@');
      const userPart = parts[0].trim();
      const domainPart = parts[1]?.trim().toLowerCase();

      // If user typed a public email like @gmail.com or @outlook.com, auto switch to connect existing tab!
      if (domainPart && (domainPart.includes('gmail') || domainPart.includes('outlook') || domainPart.includes('yahoo') || domainPart.includes('hotmail'))) {
        setActiveTab('connect_existing');
        setExistingEmail(val.trim());
        setError(null);
        return;
      }

      // If user typed a custom business email, split cleanly
      setUsername(userPart.replace(/[^a-zA-Z0-9._-]/g, ''));
      if (domainPart) {
        if (availableDomains.includes(domainPart)) {
          setDomain(domainPart);
          setIsCustomDomain(false);
        } else {
          setCustomDomain(domainPart);
          setIsCustomDomain(true);
        }
      }
      return;
    }

    setUsername(val.replace(/[^a-zA-Z0-9._-]/g, ''));
  };

  const effectiveDomain = isCustomDomain ? customDomain.trim().toLowerCase() : domain.trim().toLowerCase();
  const cleanUsername = username.trim().toLowerCase();
  const fullCreatedEmail = cleanUsername && effectiveDomain ? `${cleanUsername}@${effectiveDomain}` : '';

  // 1. Submit: Create Brand New Business Email on Domain
  const handleCreateBusinessEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cleanUsername) {
      setError('Please enter a username prefix (e.g. info, sales, support).');
      return;
    }

    if (!effectiveDomain || !effectiveDomain.includes('.')) {
      setError('Please select or enter a valid domain (e.g. techsolutionor.com).');
      return;
    }

    if (!password || password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);

    try {
      const storageBytes = Math.round(storageGB * 1024 * 1024 * 1024);
      const notes = [
        'Provider: Hostinger Cloud',
        recoveryEmail ? `Recovery: ${recoveryEmail.trim()}` : null
      ].filter(Boolean).join(' | ');

      const res = await api.post('/accounts/request', {
        email: fullCreatedEmail,
        password,
        displayName: displayName.trim() || cleanUsername,
        storageQuotaBytes: storageBytes,
        notes: notes || undefined
      });

      if (res.data?.success) {
        setSuccessData({
          email: fullCreatedEmail,
          password,
          mode: 'created'
        });
        onAccountConnected();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create business email account. Please check your inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Submit: Connect Existing Email Account (Gmail, Outlook, Hostinger, Custom)
  const handleConnectExistingEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const emailClean = existingEmail.trim().toLowerCase();
    if (!emailClean || !emailClean.includes('@') || !emailClean.includes('.')) {
      setError('Please enter a valid email address (e.g. user@gmail.com).');
      return;
    }

    if (!existingPassword) {
      setError('Please enter the password or app password for this email account.');
      return;
    }

    setSubmitting(true);

    try {
      // 1. If user entered custom IMAP/SMTP host
      const payload: any = {
        email: emailClean,
        imapPassword: existingPassword,
        displayName: existingDisplayName.trim() || emailClean.split('@')[0],
        storageQuotaBytes: Math.round(existingStorageGB * 1024 * 1024 * 1024)
      };

      if (showAdvancedSettings && customImapHost.trim()) {
        payload.imapHost = customImapHost.trim();
        payload.imapPort = Number(customImapPort);
        payload.imapSecure = customImapSecure;
        payload.smtpHost = customSmtpHost.trim() || customImapHost.trim();
        payload.smtpPort = Number(customSmtpPort);
        payload.smtpSecure = customSmtpSecure;
      }

      // Try connecting directly with IMAP verification
      const res = await api.post('/accounts/connect-imap', payload);

      if (res.data?.success) {
        setSuccessData({
          email: emailClean,
          password: existingPassword,
          mode: 'connected'
        });
        onAccountConnected();
      }
    } catch (err: any) {
      const serverMsg = err.response?.data?.error || err.message;

      // If direct connection failed but it's a Hostinger domain, offer automatic provisioning
      if (emailClean.includes('techsolutionor') || availableDomains.some((d) => emailClean.endsWith(`@${d}`))) {
        try {
          const res = await api.post('/accounts/request', {
            email: emailClean,
            password: existingPassword,
            displayName: existingDisplayName.trim() || emailClean.split('@')[0],
            storageQuotaBytes: Math.round(existingStorageGB * 1024 * 1024 * 1024)
          });

          if (res.data?.success) {
            setSuccessData({
              email: emailClean,
              password: existingPassword,
              mode: 'connected'
            });
            onAccountConnected();
            return;
          }
        } catch {}
      }

      if (emailClean.includes('gmail.com')) {
        setError(
          'Gmail connection failed. Google requires a 16-character App Password when 2FA is enabled. Please generate an App Password in your Google Account Security settings and try again.'
        );
      } else {
        setError(serverMsg || 'Failed to authenticate with mail server. Please check your email and password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Reset modal state
  const handleCloseAndReset = () => {
    setSuccessData(null);
    setUsername('');
    setPassword('');
    setRecoveryEmail('');
    setStorageGB(1);
    setDisplayName('');
    setExistingEmail('');
    setExistingPassword('');
    setExistingDisplayName('');
    setShowAdvancedSettings(false);
    setError(null);
    onClose();
  };

  const handleLaunchWebmail = () => {
    if (successData) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('webmail_mailbox_email', successData.email);
      }
      if (onOpenWebmailForAccount) {
        onOpenWebmailForAccount(successData.email);
      } else {
        window.location.href = '/inbox';
      }
    }
    handleCloseAndReset();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in-50 zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  {activeTab === 'create_business' ? 'Create email account' : 'Add email account'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-600/20 text-indigo-700 dark:text-indigo-300">
                  {activeTab === 'create_business' ? 'Hostinger Mail' : 'Any Provider'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeTab === 'create_business'
                  ? 'Create custom business mailboxes with your domains'
                  : 'Connect Gmail, Outlook, Yahoo, or your existing mailboxes'}
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseAndReset}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Primary Tabs (Switch between Create Business Mail vs Connect Existing Mail) */}
        {!successData && (
          <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090d16]/70 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('create_business');
                setError(null);
              }}
              className={`pb-3 px-3 text-xs font-extrabold transition-all border-b-2 flex items-center gap-2 ${
                activeTab === 'create_business'
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Globe className="w-4 h-4" />
              <span>Create Business Email</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('connect_existing');
                setError(null);
              }}
              className={`pb-3 px-3 text-xs font-extrabold transition-all border-b-2 flex items-center gap-2 ${
                activeTab === 'connect_existing'
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              <span>Connect Existing Email (Gmail / Any)</span>
            </button>
          </div>
        )}

        {/* Body Container */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SUCCESS SCREEN                                                            */}
          {/* ========================================================================= */}
          {successData ? (
            <div className="py-4 text-center space-y-6">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10 animate-bounce">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {successData.mode === 'created' ? 'Account is created!' : 'Account is connected!'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {successData.mode === 'created'
                    ? 'Your new business mailbox is active, provisioned on Hostinger, and ready for use.'
                    : 'Your email account is synchronized and ready for sending and receiving.'}
                </p>
              </div>

              {/* Credentials Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left space-y-3">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200 dark:border-slate-800/80">
                  <span className="font-bold text-slate-500 dark:text-slate-400">Email Address</span>
                  <span className="font-extrabold font-mono text-slate-900 dark:text-white text-sm">
                    {successData.email}
                  </span>
                </div>

                {successData.password && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-500 dark:text-slate-400">Password</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-900 dark:text-white font-bold bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                        {successData.password}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 text-[11px] font-bold transition flex items-center gap-1"
                      >
                        {copiedPassword ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPassword ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* DOMAIN DNS SETUP ACTION */}
              {successData.email.includes('@') && (
                <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-500/25 text-left space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Domain DNS Setup for {successData.email.split('@')[1]}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      Hostinger Cloud
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    Check, synchronize, or add custom DNS records (MX, SPF, CNAME, A) directly on Hostinger for this domain.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const dom = successData.email.split('@')[1];
                      if (onOpenDnsForDomain) {
                        onOpenDnsForDomain(dom);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Open Domain DNS Manager &amp; Add Records</span>
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleLaunchWebmail}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-extrabold transition shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2"
                >
                  <span>Open Webmail Inbox</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSuccessData(null);
                      setUsername('');
                      setPassword('');
                      setExistingEmail('');
                      setExistingPassword('');
                    }}
                    className="px-4 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    + Add another account
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">&bull;</span>
                  <button
                    type="button"
                    onClick={handleCloseAndReset}
                    className="px-4 py-2 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    Done
                  </button>
                </div>
              </div>

              {/* Hostinger Specs Accordion */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-left">
                <button
                  type="button"
                  onClick={() => setShowAppConfigs(!showAppConfigs)}
                  className="w-full flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition py-1"
                >
                  <span className="flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-indigo-500" />
                    Configure on Apple Mail, Outlook, or Mobile Apps
                  </span>
                  {showAppConfigs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showAppConfigs && (
                  <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 font-mono text-[11px] space-y-1.5 text-slate-600 dark:text-slate-400">
                    <div>
                      IMAP Host: <strong className="text-slate-900 dark:text-white">imap.hostinger.com</strong> (Port: 993, SSL)
                    </div>
                    <div>
                      SMTP Host: <strong className="text-slate-900 dark:text-white">smtp.hostinger.com</strong> (Port: 465, SSL)
                    </div>
                    <div>
                      Username: <strong className="text-slate-900 dark:text-white">{successData.email}</strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'create_business' ? (
            /* ========================================================================= */
            /* TAB 1: CREATE NEW BUSINESS EMAIL (HOSTINGER)                             */
            /* ========================================================================= */
            <form onSubmit={handleCreateBusinessEmail} className="space-y-4">
              {/* Email Address Builder */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070b14] overflow-hidden focus-within:border-indigo-500 shadow-sm">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => handleUsernameChange(e.target.value)}
                    placeholder="e.g. info or sales"
                    className="flex-1 bg-transparent px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none font-medium"
                    required
                  />
                  <span className="text-slate-400 font-mono font-bold px-1 select-none">@</span>

                  {isCustomDomain ? (
                    <div className="flex items-center pr-2">
                      <input
                        type="text"
                        value={customDomain}
                        onChange={(e) => setCustomDomain(e.target.value.toLowerCase())}
                        placeholder="yourdomain.com"
                        className="w-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none font-medium"
                        required
                      />
                      {availableDomains.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIsCustomDomain(false)}
                          className="ml-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline px-1 font-bold"
                        >
                          List
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center pr-2">
                      <select
                        value={domain}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setIsCustomDomain(true);
                          } else {
                            setDomain(e.target.value);
                          }
                        }}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none font-semibold cursor-pointer max-w-[190px] truncate"
                      >
                        {availableDomains.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                        <option value="__custom__">+ Enter Custom Domain</option>
                      </select>
                    </div>
                  )}
                </div>

                {fullCreatedEmail && (
                  <p className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-1.5 font-semibold">
                    Preview: {fullCreatedEmail}
                  </p>
                )}
              </div>

              {/* Password Field & Generator */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={generateStrongPassword}
                    className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 flex items-center gap-1 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate password</span>
                  </button>
                </div>

                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create or generate secure password"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-mono pr-20 shadow-sm"
                    required
                  />
                  <div className="absolute right-2.5 flex items-center gap-1">
                    {password && (
                      <button
                        type="button"
                        onClick={handleCopyPassword}
                        title="Copy Password"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
                      >
                        {copiedPassword ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Password Strength Meter */}
                {password && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Password strength:</span>
                      <span className={`font-bold ${strengthTextColor}`}>{strengthLabel}</span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex gap-1">
                      <div className={`h-full flex-1 rounded-full ${passedChecksCount >= 1 ? strengthColor : 'bg-transparent'}`} />
                      <div className={`h-full flex-1 rounded-full ${passedChecksCount >= 3 ? strengthColor : 'bg-transparent'}`} />
                      <div className={`h-full flex-1 rounded-full ${passedChecksCount >= 4 ? strengthColor : 'bg-transparent'}`} />
                      <div className={`h-full flex-1 rounded-full ${passedChecksCount >= 5 ? strengthColor : 'bg-transparent'}`} />
                    </div>

                    {/* Requirements checklist */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] pt-1">
                      <div className={`flex items-center gap-1.5 ${pwdChecks.length ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pwdChecks.length ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        8 to 50 characters
                      </div>
                      <div className={`flex items-center gap-1.5 ${pwdChecks.number ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pwdChecks.number ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        At least one number
                      </div>
                      <div className={`flex items-center gap-1.5 ${pwdChecks.upper ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pwdChecks.upper ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        One uppercase letter
                      </div>
                      <div className={`flex items-center gap-1.5 ${pwdChecks.lower ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pwdChecks.lower ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        One lowercase letter
                      </div>
                      <div className={`flex items-center gap-1.5 ${pwdChecks.symbol ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${pwdChecks.symbol ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        One symbol (!@#$%^&*)
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Storage Quota Assignment */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
                    Mailbox Storage Quota
                  </span>
                  <span className="font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                    {storageGB} GB
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, Math.floor(remainingFreeGB + storageGB))}
                  step={1}
                  value={storageGB}
                  onChange={(e) => setStorageGB(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>1 GB Standard</span>
                  <span>Available from account: {remainingFreeGB} GB</span>
                </div>
              </div>

              {/* Recovery Email (Optional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Recovery email <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="email"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="e.g. yourpersonal@gmail.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Creating email account...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Create email account</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* ========================================================================= */
            /* TAB 2: CONNECT EXISTING EMAIL (GMAIL, OUTLOOK, HOSTINGER, ANY)           */
            /* ========================================================================= */
            <form onSubmit={handleConnectExistingEmail} className="space-y-4">
              {/* Full Email Address Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Existing Email Address <span className="text-red-500">*</span>
                  </label>
                  {detectedProvider && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${detectedProvider.color}`}>
                      {detectedProvider.name}
                    </span>
                  )}
                </div>

                <div className="relative flex items-center">
                  <input
                    type="email"
                    value={existingEmail}
                    onChange={(e) => setExistingEmail(e.target.value)}
                    placeholder="e.g. mw951390@gmail.com or name@yourcompany.com"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-medium shadow-sm"
                    required
                  />
                </div>

                {/* Helpful Hint based on provider */}
                {detectedProvider && (
                  <div className="mt-2 p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-500/20 text-[11px] text-indigo-900 dark:text-indigo-300 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 text-indigo-500 mt-0.5" />
                    <span>{detectedProvider.hint}</span>
                  </div>
                )}
              </div>

              {/* Password or App Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Password or App Password <span className="text-red-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showExistingPassword ? 'text' : 'password'}
                    value={existingPassword}
                    onChange={(e) => setExistingPassword(e.target.value)}
                    placeholder={
                      existingEmail.includes('gmail.com')
                        ? '16-character Google App Password'
                        : 'Your email account password'
                    }
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 font-mono pr-12 shadow-sm"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowExistingPassword(!showExistingPassword)}
                    className="absolute right-3 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition"
                  >
                    {showExistingPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Display Name (Optional) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Sender Name <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={existingDisplayName}
                  onChange={(e) => setExistingDisplayName(e.target.value)}
                  placeholder="e.g. Salman Waris or Support Team"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 shadow-sm font-medium"
                />
              </div>

              {/* Storage Quota Assignment */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
                    Mailbox Storage Allocation
                  </span>
                  <span className="font-extrabold font-mono text-indigo-600 dark:text-indigo-400">
                    {existingStorageGB} GB
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, Math.floor(remainingFreeGB + existingStorageGB))}
                  step={1}
                  value={existingStorageGB}
                  onChange={(e) => setExistingStorageGB(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>

              {/* Advanced Server Settings Toggle */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Custom Server Settings (IMAP / SMTP)</span>
                  {showAdvancedSettings ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>

                {showAdvancedSettings && (
                  <div className="mt-3 p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          IMAP Host
                        </label>
                        <input
                          type="text"
                          value={customImapHost}
                          onChange={(e) => setCustomImapHost(e.target.value)}
                          placeholder="e.g. imap.gmail.com"
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          IMAP Port
                        </label>
                        <input
                          type="number"
                          value={customImapPort}
                          onChange={(e) => setCustomImapPort(Number(e.target.value))}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          SMTP Host
                        </label>
                        <input
                          type="text"
                          value={customSmtpHost}
                          onChange={(e) => setCustomSmtpHost(e.target.value)}
                          placeholder="e.g. smtp.gmail.com"
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                          SMTP Port
                        </label>
                        <input
                          type="number"
                          value={customSmtpPort}
                          onChange={(e) => setCustomSmtpPort(Number(e.target.value))}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Authenticating & connecting account...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Connect Email Account</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
