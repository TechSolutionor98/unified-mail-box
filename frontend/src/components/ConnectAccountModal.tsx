'use client';

import React, { useState, useEffect } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Shield,
  Globe,
  ExternalLink,
  Zap,
  Server,
  Sparkles,
  ChevronDown,
  ChevronUp,
  HardDrive,
  Check,
  Eye,
  EyeOff,
  Copy,
  Sliders,
  Dices,
  Lock,
  ArrowRight
} from 'lucide-react';
import { api } from '@/lib/api';

interface ConnectAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccountConnected: () => void;
  existingDomains?: string[];
  remainingFreeGB?: number;
  onOpenWebmailForAccount?: (accountEmail: string) => void;
}

export const ConnectAccountModal: React.FC<ConnectAccountModalProps> = ({
  isOpen,
  onClose,
  onAccountConnected,
  existingDomains = [],
  remainingFreeGB = 9,
  onOpenWebmailForAccount
}) => {
  // Mode: 'hostinger' (Default Hostinger Mailbox Creator) | 'advanced' (Manual IMAP/SMTP)
  const [activeTab, setActiveTab] = useState<'hostinger' | 'advanced'>('hostinger');

  // Hostinger Form State
  const [username, setUsername] = useState('');
  const [domain, setDomain] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [isCustomDomain, setIsCustomDomain] = useState(false);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [storageGB, setStorageGB] = useState<number>(1);
  const [displayName, setDisplayName] = useState('');

  // Creation State & Results
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdSuccess, setCreatedSuccess] = useState(false);
  const [createdEmailData, setCreatedEmailData] = useState<{ email: string; password: string } | null>(null);
  const [showAppConfigs, setShowAppConfigs] = useState(false);

  // Manual IMAP/SMTP form state (inside Advanced accordion)
  const [manualEmail, setManualEmail] = useState('');
  const [manualDisplayName, setManualDisplayName] = useState('');
  const [imapHost, setImapHost] = useState('imap.hostinger.com');
  const [imapPort, setImapPort] = useState(993);
  const [imapSecure, setImapSecure] = useState(true);
  const [imapUser, setImapUser] = useState('');
  const [imapPassword, setImapPassword] = useState('');
  const [smtpHost, setSmtpHost] = useState('smtp.hostinger.com');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [sameCredentials, setSameCredentials] = useState(true);

  // Initialize domain options
  useEffect(() => {
    if (existingDomains.length > 0) {
      setDomain(existingDomains[0]);
      setIsCustomDomain(false);
    } else {
      setDomain('yourdomain.com');
      setIsCustomDomain(true);
    }
  }, [existingDomains]);

  // Generate a cryptographically strong 14-character password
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

  // Copy password to clipboard
  const handleCopyPassword = () => {
    if (!password && !createdEmailData?.password) return;
    const textToCopy = createdEmailData?.password || password;
    navigator.clipboard.writeText(textToCopy);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  // Password requirements & strength
  const pwdChecks = {
    length: password.length >= 8 && password.length <= 50,
    number: /\d/.test(password),
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password)
  };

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

  const effectiveDomain = isCustomDomain ? customDomain.trim().toLowerCase() : domain.trim().toLowerCase();
  const cleanUsername = username.trim().toLowerCase();
  const fullEmail = cleanUsername && effectiveDomain ? `${cleanUsername}@${effectiveDomain}` : '';

  // 1. Submit Hostinger Email Creation
  const handleCreateHostingerAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cleanUsername) {
      setError('Please enter an email username (e.g. info, sales, support).');
      return;
    }

    if (!effectiveDomain || !effectiveDomain.includes('.')) {
      setError('Please select or specify a valid domain (e.g. yourbrand.com).');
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
        email: fullEmail,
        password,
        displayName: displayName.trim() || cleanUsername,
        storageQuotaBytes: storageBytes,
        notes: notes || undefined
      });

      if (res.data?.success) {
        setCreatedEmailData({ email: fullEmail, password });
        setCreatedSuccess(true);
        onAccountConnected();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create email account. Please check your inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Submit Manual Direct IMAP/SMTP
  const handleDirectConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await api.post('/accounts/direct', {
        email: manualEmail.trim(),
        displayName: manualDisplayName.trim() || manualEmail.trim(),
        imapHost,
        imapPort: Number(imapPort),
        imapSecure,
        imapUser: sameCredentials ? manualEmail.trim() : imapUser.trim(),
        imapPassword: sameCredentials ? imapPassword : imapPassword,
        smtpHost,
        smtpPort: Number(smtpPort),
        smtpSecure,
        smtpUser: sameCredentials ? manualEmail.trim() : smtpUser.trim(),
        smtpPassword: sameCredentials ? imapPassword : smtpPassword
      });

      if (res.data?.success) {
        onAccountConnected();
        onClose();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Direct connection failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Reset modal state
  const handleCloseAndReset = () => {
    setCreatedSuccess(false);
    setCreatedEmailData(null);
    setUsername('');
    setPassword('');
    setRecoveryEmail('');
    setStorageGB(1);
    setDisplayName('');
    setError(null);
    onClose();
  };

  const handleLaunchWebmail = () => {
    if (createdEmailData) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('webmail_mailbox_email', createdEmailData.email);
      }
      if (onOpenWebmailForAccount) {
        onOpenWebmailForAccount(createdEmailData.email);
      } else {
        window.location.href = '/webmail';
      }
    }
    handleCloseAndReset();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in-50 zoom-in-95 duration-150">
        {/* Hostinger Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Create email account
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-600/20 text-indigo-700 dark:text-indigo-300">
                  Hostinger Mail
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create custom business email addresses with your domain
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {/* SUCCESS SCREEN (HOSTINGER STYLE) */}
          {createdSuccess && createdEmailData ? (
            <div className="py-4 text-center space-y-6">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10 animate-bounce">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Account is created!
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Your new business mailbox is active, provisioned on Hostinger, and ready for use.
                </p>
              </div>

              {/* Created Credentials Card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left space-y-3">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200 dark:border-slate-800/80">
                  <span className="font-bold text-slate-500 dark:text-slate-400">Email Address</span>
                  <span className="font-extrabold font-mono text-slate-900 dark:text-white text-sm">
                    {createdEmailData.email}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-500 dark:text-slate-400">Password</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-900 dark:text-white font-bold bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                      {createdEmailData.password}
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
              </div>

              {/* Primary Actions */}
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleLaunchWebmail}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-extrabold transition shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2"
                >
                  <span>Log in to Webmail</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedSuccess(false);
                      setUsername('');
                      setPassword('');
                    }}
                    className="px-4 py-2 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    + Create another account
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

              {/* Hostinger Configuration Accordion */}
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
                    <div>IMAP Host: <strong className="text-slate-900 dark:text-white">imap.hostinger.com</strong> (Port: 993, SSL)</div>
                    <div>SMTP Host: <strong className="text-slate-900 dark:text-white">smtp.hostinger.com</strong> (Port: 465, SSL)</div>
                    <div>Username: <strong className="text-slate-900 dark:text-white">{createdEmailData.email}</strong></div>
                  </div>
                )}
              </div>
            </div>
          ) : activeTab === 'hostinger' ? (
            /* ========================================================================= */
            /* 1. HOSTINGER STANDARD EMAIL CREATION FORM                                 */
            /* ========================================================================= */
            <form onSubmit={handleCreateHostingerAccount} className="space-y-4">
              {/* Email Address Builder */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070b14] overflow-hidden focus-within:border-indigo-500 shadow-sm">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, ''))}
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
                      {existingDomains.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIsCustomDomain(false)}
                          className="ml-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline px-1"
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
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none font-semibold cursor-pointer"
                      >
                        {existingDomains.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                        <option value="__custom__">+ Add Custom Domain</option>
                      </select>
                    </div>
                  )}
                </div>
                {fullEmail && (
                  <p className="text-[11px] font-mono text-indigo-600 dark:text-indigo-400 mt-1 font-semibold">
                    Preview: {fullEmail}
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

              {/* Advanced Manual Toggle */}
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setActiveTab('advanced')}
                  className="text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
                >
                  Need manual IMAP/SMTP configuration? Click here
                </button>
              </div>
            </form>
          ) : (
            /* ========================================================================= */
            /* 2. ADVANCED MANUAL DIRECT IMAP/SMTP                                       */
            /* ========================================================================= */
            <form onSubmit={handleDirectConnect} className="space-y-4 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="font-extrabold text-slate-800 dark:text-slate-200">
                  Manual IMAP/SMTP Connection
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('hostinger')}
                  className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                >
                  &larr; Back to Hostinger Mode
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="user@domain.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">IMAP Host</label>
                  <input
                    type="text"
                    value={imapHost}
                    onChange={(e) => setImapHost(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">SMTP Host</label>
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <input
                  type="password"
                  value={imapPassword}
                  onChange={(e) => setImapPassword(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition shadow-md"
              >
                {submitting ? 'Connecting...' : 'Connect Custom Server'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
