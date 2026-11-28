'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Globe,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Shield,
  HardDrive,
  Check,
  Copy,
  Eye,
  EyeOff,
  Server,
  Gift,
  Zap,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Plus
} from 'lucide-react';
import { api } from '@/lib/api';

interface ClaimFreeEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccountClaimed: () => void;
  domainsList?: string[];
  remainingFreeGB?: number;
  onOpenWebmailForAccount?: (accountEmail: string) => void;
  onOpenDnsForDomain?: (domain: string) => void;
}

type WizardStep = 'SELECT_DOMAIN' | 'CONFIGURE_MAILBOX' | 'PROVISIONING' | 'CONNECT_DNS' | 'SUCCESS';

const PUBLIC_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com'
];

export const ClaimFreeEmailModal: React.FC<ClaimFreeEmailModalProps> = ({
  isOpen,
  onClose,
  onAccountClaimed,
  domainsList = [],
  remainingFreeGB = 9,
  onOpenWebmailForAccount,
  onOpenDnsForDomain
}) => {
  const [step, setStep] = useState<WizardStep>('SELECT_DOMAIN');

  // Domains State (Filtered from public email providers)
  const initialFiltered = useMemo(() => {
    return domainsList.filter((d) => !PUBLIC_EMAIL_DOMAINS.includes(d.toLowerCase()));
  }, [domainsList]);

  const [availableDomains, setAvailableDomains] = useState<string[]>(initialFiltered);
  const [hostingerActiveDomains, setHostingerActiveDomains] = useState<string[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>('');
  const [customDomainInput, setCustomDomainInput] = useState<string>('');
  const [isEnteringCustomDomain, setIsEnteringCustomDomain] = useState<boolean>(false);

  // Mailbox Credentials State
  const [username, setUsername] = useState<string>('info');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [copiedPassword, setCopiedPassword] = useState<boolean>(false);
  const [displayName, setDisplayName] = useState<string>('');
  const [recoveryEmail, setRecoveryEmail] = useState<string>('');
  const [autoSyncDns, setAutoSyncDns] = useState<boolean>(true);

  // Provisioning Simulation & Progress State
  const [provisionProgress, setProvisionProgress] = useState<number>(0);
  const [provisioningStage, setProvisioningStage] = useState<string>('Initializing Hostinger Mail Server...');
  const [error, setError] = useState<string | null>(null);

  // Success Results State
  const [claimedEmail, setClaimedEmail] = useState<string>('');
  const [claimedPassword, setClaimedPassword] = useState<string>('');
  const [showAppConfigs, setShowAppConfigs] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Fetch verified Hostinger domains on modal open
  useEffect(() => {
    if (!isOpen) return;

    let mounted = true;
    const fetchDomains = async () => {
      try {
        const res = await api.get('/hostinger/domains/detailed');
        if (res.data?.success && res.data.data) {
          const activeMail = (res.data.data.activeMailDomains || [])
            .map((d: string) => d.toLowerCase())
            .filter((d: string) => !PUBLIC_EMAIL_DOMAINS.includes(d));

          if (mounted) {
            setHostingerActiveDomains(activeMail);
            setAvailableDomains(activeMail);
            if (!selectedDomain && activeMail.length > 0) {
              setSelectedDomain(activeMail[0]);
            }
          }
          return;
        }
      } catch {}

      // Fallback
      try {
        const resOld = await api.get('/hostinger/domains');
        if (resOld.data?.success && Array.isArray(resOld.data.data) && resOld.data.data.length > 0) {
          if (mounted) {
            const list = resOld.data.data
              .map((d: string) => d.toLowerCase())
              .filter((d: string) => !PUBLIC_EMAIL_DOMAINS.includes(d));
            setAvailableDomains(list);
            setHostingerActiveDomains(list);
            if (!selectedDomain && list.length > 0) {
              setSelectedDomain(list[0]);
            }
          }
        }
      } catch {}
    };

    fetchDomains();
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  // Set default domain
  useEffect(() => {
    if (availableDomains.length > 0 && !selectedDomain) {
      setSelectedDomain(availableDomains[0]);
    }
  }, [availableDomains]);

  // Generate strong 14-char password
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
    const textToCopy = claimedPassword || password;
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2000);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Password checks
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

  const effectiveDomain = isEnteringCustomDomain
    ? customDomainInput.trim().toLowerCase()
    : selectedDomain.trim().toLowerCase();

  const cleanUsername = username.trim().toLowerCase().replace(/[^a-zA-Z0-9._-]/g, '');
  const fullEmail = cleanUsername && effectiveDomain ? `${cleanUsername}@${effectiveDomain}` : '';

  // Handle Proceed from Step 1 to Step 2
  const handleDomainSelected = () => {
    setError(null);
    if (!effectiveDomain || !effectiveDomain.includes('.')) {
      setError('Please select or specify a valid domain (e.g. yourbrand.com).');
      return;
    }
    if (!password) {
      generateStrongPassword();
    }
    setStep('CONFIGURE_MAILBOX');
  };

  // Handle Proceed from Step 2: Trigger Live Provisioning & DNS Sync
  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!cleanUsername) {
      setError('Please enter an email username prefix (e.g. info, sales, support).');
      return;
    }

    if (!password || password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setStep('PROVISIONING');
    setProvisionProgress(15);
    setProvisioningStage('Connecting to Hostinger Cloud Mail API...');

    try {
      // Stage 1: Request & Provision Mailbox (1 GB Standard Free Quota)
      const storageBytes = 1024 * 1024 * 1024; // 1 GB
      const notes = [
        'Plan: Hostinger Free Business Email (1 GB)',
        recoveryEmail ? `Recovery: ${recoveryEmail.trim()}` : null
      ].filter(Boolean).join(' | ');

      setTimeout(() => {
        setProvisionProgress(40);
        setProvisioningStage('Allocating 1 GB Storage Vault & Mailbox on Hostinger...');
      }, 500);

      const res = await api.post('/accounts/request', {
        email: fullEmail,
        password,
        displayName: displayName.trim() || cleanUsername,
        storageQuotaBytes: storageBytes,
        notes
      });

      if (!res.data?.success) {
        throw new Error(res.data?.error || 'Failed to claim email account.');
      }

      // Stage 2: Automatically Synchronize DNS on Hostinger if requested
      if (autoSyncDns && effectiveDomain) {
        setTimeout(() => {
          setProvisionProgress(75);
          setProvisioningStage(`Configuring Hostinger DNS Zone for ${effectiveDomain}...`);
        }, 1100);

        try {
          await api.post('/hostinger/sync-dns', { domain: effectiveDomain });
        } catch {}
      }

      setTimeout(() => {
        setProvisionProgress(100);
        setProvisioningStage('Mailbox provisioned! Opening DNS Setup guide...');
      }, 1600);

      setTimeout(() => {
        setClaimedEmail(fullEmail);
        setClaimedPassword(password);
        // Advance to Step 3: CONNECT_DNS so the user has the exact DNS records to enter at their registrar!
        setStep('CONNECT_DNS');
        onAccountClaimed();
      }, 2100);

    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to provision email account.');
      setStep('CONFIGURE_MAILBOX');
    }
  };

  // Reset & Close
  const handleCloseAndReset = () => {
    setStep('SELECT_DOMAIN');
    setUsername('info');
    setPassword('');
    setCustomDomainInput('');
    setIsEnteringCustomDomain(false);
    setError(null);
    setClaimedEmail('');
    setClaimedPassword('');
    onClose();
  };

  const handleOpenWebmail = () => {
    if (claimedEmail) {
      if (typeof window !== 'undefined') {
        localStorage.setItem('webmail_mailbox_email', claimedEmail);
      }
      if (onOpenWebmailForAccount) {
        onOpenWebmailForAccount(claimedEmail);
      } else {
        window.location.href = '/inbox';
      }
    }
    handleCloseAndReset();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in-50 duration-150">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header with Hostinger Badge */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-purple-600/25">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                  Claim Free Business Email
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-100 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300">
                  Hostinger Mail
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                1 GB Free storage per mailbox included with your domain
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

        {/* Step Indicator */}
        {step !== 'PROVISIONING' && (
          <div className="px-6 py-3 bg-slate-50/50 dark:bg-[#090d16]/50 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-xs shrink-0">
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'SELECT_DOMAIN' ? 'bg-purple-600 text-white shadow-sm' : 'bg-emerald-500 text-white'
              }`}>
                {step === 'SELECT_DOMAIN' ? '1' : '✓'}
              </span>
              <span className={`font-bold ${step === 'SELECT_DOMAIN' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Domain
              </span>
            </div>

            <div className="w-6 h-[1px] bg-slate-300 dark:bg-slate-700" />

            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'CONFIGURE_MAILBOX'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : (step === 'CONNECT_DNS' || step === 'SUCCESS')
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {(step === 'CONNECT_DNS' || step === 'SUCCESS') ? '✓' : '2'}
              </span>
              <span className={`font-bold ${step === 'CONFIGURE_MAILBOX' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Mailbox
              </span>
            </div>

            <div className="w-6 h-[1px] bg-slate-300 dark:bg-slate-700" />

            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'CONNECT_DNS'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : step === 'SUCCESS'
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {step === 'SUCCESS' ? '✓' : '3'}
              </span>
              <span className={`font-bold ${step === 'CONNECT_DNS' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                DNS Records
              </span>
            </div>

            <div className="w-6 h-[1px] bg-slate-300 dark:bg-slate-700" />

            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'SUCCESS' ? 'bg-purple-600 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                4
              </span>
              <span className={`font-bold ${step === 'SUCCESS' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Webmail
              </span>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 1: SELECT OR ADD DOMAIN                                              */}
          {/* ========================================================================= */}
          {step === 'SELECT_DOMAIN' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Select a domain for your business email
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choose one of your registered domains or link a custom domain to claim your free 1 GB email.
                </p>
              </div>

              {/* Domains Grid / Cards */}
              <div className="space-y-2">
                {availableDomains.map((d) => {
                  const isSelected = selectedDomain === d && !isEnteringCustomDomain;
                  const isHostingerLive = hostingerActiveDomains.includes(d);
                  return (
                    <div
                      key={d}
                      onClick={() => {
                        setSelectedDomain(d);
                        setIsEnteringCustomDomain(false);
                      }}
                      className={`p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20 shadow-sm ring-1 ring-purple-600/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c121e] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                          isSelected ? 'bg-purple-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        }`}>
                          <Globe className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-xs text-slate-900 dark:text-white font-mono block">
                            {d}
                          </span>
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {isHostingerLive ? 'Hostinger Cloud Verified (Instant hPanel Sync)' : 'Eligible for business email'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 text-[10px] font-extrabold">
                          Free 1 GB
                        </span>
                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                          isSelected
                            ? 'border-purple-600 bg-purple-600 text-white'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}>
                          {isSelected && <Check className="w-2.5 h-2.5" />}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Option to Add / Type Custom Domain */}
                <div
                  onClick={() => setIsEnteringCustomDomain(true)}
                  className={`p-3.5 rounded-2xl border transition cursor-pointer flex flex-col gap-2.5 ${
                    isEnteringCustomDomain
                      ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-950/20 shadow-sm ring-1 ring-purple-600/30'
                      : 'border-dashed border-slate-300 dark:border-slate-800 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Plus className="w-4 h-4 text-purple-600" />
                      Use another custom domain (e.g. bought on GoDaddy / Namecheap)
                    </span>
                    {isEnteringCustomDomain && (
                      <span className="text-[10px] font-extrabold text-purple-600">Active</span>
                    )}
                  </div>

                  {isEnteringCustomDomain && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={customDomainInput}
                        onChange={(e) => setCustomDomainInput(e.target.value.toLowerCase())}
                        placeholder="e.g. tanabanafabrics.com or mycompany.com"
                        autoFocus
                        className="w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-purple-600"
                      />
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                        💡 External domains require adding MX and SPF records in your domain registrar&apos;s DNS panel (GoDaddy/Namecheap), which will be provided in Step 3.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Hostinger Perks Pill Box */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-xs space-y-1.5 text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                  <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                  What you get with Hostinger Free Business Email:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] pt-1">
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3 h-3" /> 1 GB High-Speed Storage
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3 h-3" /> Anti-Spam &amp; Zero-Bounce
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3 h-3" /> Webmail &amp; Mobile Access
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3 h-3" /> Automated DNS Sync
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 2: CONFIGURE FIRST BUSINESS EMAIL MAILBOX                           */}
          {/* ========================================================================= */}
          {step === 'CONFIGURE_MAILBOX' && (
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Create your free business mailbox
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Domain linked: <strong className="text-purple-600 font-mono">{effectiveDomain}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('SELECT_DOMAIN')}
                  className="text-xs text-indigo-600 dark:text-indigo-400 font-bold hover:underline flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" /> Change domain
                </button>
              </div>

              {/* Email Address Prefix Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070b14] overflow-hidden focus-within:border-purple-600 shadow-sm">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, ''))}
                    placeholder="e.g. info or sales"
                    className="flex-1 bg-transparent px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none font-medium"
                    required
                  />
                  <span className="text-slate-400 font-mono font-bold px-1 select-none">@</span>
                  <span className="pr-4 text-xs font-mono font-extrabold text-slate-800 dark:text-slate-200 select-none">
                    {effectiveDomain}
                  </span>
                </div>
                {fullEmail && (
                  <p className="text-[11px] font-mono text-purple-600 dark:text-purple-400 mt-1.5 font-bold">
                    Preview: {fullEmail}
                  </p>
                )}
              </div>

              {/* Password Generator & Checklist */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Mailbox Password <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={generateStrongPassword}
                    className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-500 flex items-center gap-1 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate strong password</span>
                  </button>
                </div>

                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter or generate secure password"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-purple-600 font-mono pr-20 shadow-sm"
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

                {/* Password strength checklist */}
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
                    </div>
                  </div>
                )}
              </div>

              {/* Free Plan Allotment Badge */}
              <div className="p-3.5 rounded-2xl bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-500/20 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-purple-600" />
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Mailbox Quota Allocation:
                  </span>
                </div>
                <span className="font-extrabold font-mono text-purple-600 dark:text-purple-400">
                  1 GB (100% Free)
                </span>
              </div>

              {/* Auto DNS Sync Checkbox */}
              <div className="flex items-center gap-2 pt-1 text-xs">
                <input
                  type="checkbox"
                  id="autoSyncDns"
                  checked={autoSyncDns}
                  onChange={(e) => setAutoSyncDns(e.target.checked)}
                  className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 cursor-pointer w-4 h-4"
                />
                <label htmlFor="autoSyncDns" className="text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                  Automatically sync Hostinger DNS records (MX &amp; SPF) for {effectiveDomain}
                </label>
              </div>

              {/* Submit CTA */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-xl shadow-purple-600/30 flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>Claim &amp; Activate Email Account</span>
                </button>
              </div>
            </form>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: LIVE HOSTINGER PROVISIONING PROGRESS                              */}
          {/* ========================================================================= */}
          {step === 'PROVISIONING' && (
            <div className="py-12 text-center space-y-6 animate-in fade-in-50 duration-200">
              <div className="w-20 h-20 rounded-3xl bg-purple-50 dark:bg-purple-500/10 border border-purple-200 dark:border-purple-500/30 flex items-center justify-center mx-auto shadow-xl shadow-purple-600/10">
                <RefreshCw className="w-10 h-10 animate-spin text-purple-600" />
              </div>

              <div className="space-y-2">
                <h4 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  Setting up your business email
                </h4>
                <p className="text-xs text-purple-600 dark:text-purple-400 font-medium animate-pulse">
                  {provisioningStage}
                </p>
              </div>

              {/* Progress Bar */}
              <div className="max-w-sm mx-auto space-y-2">
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${provisionProgress}%` }}
                    className="h-full bg-gradient-to-r from-purple-600 to-indigo-600 transition-all duration-300"
                  />
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-400">
                  {provisionProgress}% Complete
                </span>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 3B: CONNECT DOMAIN DNS RECORDS (WHERE PURCHASED)                     */}
          {/* ========================================================================= */}
          {step === 'CONNECT_DNS' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Add DNS Records for {effectiveDomain}
                  </h4>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    Required for Sending &amp; Receiving
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Log in to where you purchased your domain (GoDaddy, Namecheap, Cloudflare, etc.) and add these Hostinger MX and SPF records into your domain&apos;s DNS management:
                </p>
              </div>

              {/* DNS Records Box */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-[#070b14]">
                {/* MX 1 */}
                <div className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300 font-bold font-mono text-[10px]">
                        MX (Primary)
                      </span>
                      <span className="text-slate-500 text-[11px]">Host: <strong className="text-slate-900 dark:text-white font-mono">@</strong></span>
                      <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">Priority: 5</span>
                    </div>
                    <p className="font-mono text-xs text-slate-800 dark:text-slate-200 font-bold pt-1">
                      mx1.hostinger.com
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('mx1.hostinger.com', 'mx1')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-xs font-bold transition flex items-center gap-1"
                  >
                    {copiedKey === 'mx1' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'mx1' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* MX 2 */}
                <div className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300 font-bold font-mono text-[10px]">
                        MX (Secondary)
                      </span>
                      <span className="text-slate-500 text-[11px]">Host: <strong className="text-slate-900 dark:text-white font-mono">@</strong></span>
                      <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">Priority: 10</span>
                    </div>
                    <p className="font-mono text-xs text-slate-800 dark:text-slate-200 font-bold pt-1">
                      mx2.hostinger.com
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('mx2.hostinger.com', 'mx2')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-xs font-bold transition flex items-center gap-1"
                  >
                    {copiedKey === 'mx2' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'mx2' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* SPF TXT */}
                <div className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 font-bold font-mono text-[10px]">
                        TXT (SPF)
                      </span>
                      <span className="text-slate-500 text-[11px]">Host: <strong className="text-slate-900 dark:text-white font-mono">@</strong></span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-800 dark:text-slate-200 font-bold pt-1">
                      v=spf1 include:_spf.mail.hostinger.com ~all
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('v=spf1 include:_spf.mail.hostinger.com ~all', 'spf')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-xs font-bold transition flex items-center gap-1"
                  >
                    {copiedKey === 'spf' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'spf' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* DKIM CNAME */}
                <div className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-600/20 text-sky-700 dark:text-sky-300 font-bold font-mono text-[10px]">
                        CNAME (DKIM)
                      </span>
                      <span className="text-slate-500 text-[11px]">Host: <strong className="text-slate-900 dark:text-white font-mono">hostingermail-a._domainkey</strong></span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-800 dark:text-slate-200 font-bold pt-1">
                      hostingermail-a.dkim.mail.hostinger.com.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('hostingermail-a.dkim.mail.hostinger.com.', 'dkim')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 text-xs font-bold transition flex items-center gap-1"
                  >
                    {copiedKey === 'dkim' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'dkim' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Warning Notice */}
              <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-900 dark:text-amber-300 space-y-1">
                <strong>Why is this step required?</strong>
                <p className="text-[11px] text-amber-800 dark:text-amber-400">
                  Until these MX records are saved at your registrar (GoDaddy/Namecheap), global mail servers will not know how to send incoming emails to your new mailbox.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.post('/hostinger/sync-dns', { domain: effectiveDomain });
                      alert(`Hostinger DNS synchronized for ${effectiveDomain}!`);
                    } catch {
                      alert('If your domain was purchased externally, please add the MX and SPF records above at your domain registrar.');
                    }
                  }}
                  className="w-full sm:w-auto flex-1 py-3 px-4 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-600/20 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>⚡ Auto-Sync to Hostinger DNS</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep('SUCCESS')}
                  className="w-full sm:w-auto flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/25 flex items-center justify-center gap-1.5"
                >
                  <span>✓ I Have Added DNS &rarr; Webmail</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 4: LAUNCHPAD & SUCCESS                                               */}
          {/* ========================================================================= */}
          {step === 'SUCCESS' && (
            <div className="py-4 text-center space-y-6 animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10 animate-bounce">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <h4 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Your business email is ready!
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Your mailbox is provisioned on Hostinger cloud infrastructure with 1 GB storage.
                </p>
              </div>

              {/* Credentials Box */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left space-y-3">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200 dark:border-slate-800/80">
                  <span className="font-bold text-slate-500 dark:text-slate-400">Email Address</span>
                  <span className="font-extrabold font-mono text-slate-900 dark:text-white text-sm">
                    {claimedEmail}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-500 dark:text-slate-400">Password</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-900 dark:text-white font-bold bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                      {claimedPassword}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPassword}
                      className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-600/20 text-purple-700 dark:text-purple-300 hover:bg-purple-100 text-[11px] font-bold transition flex items-center gap-1"
                    >
                      {copiedPassword ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedPassword ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Primary Launch Action: Webmail */}
              <div className="space-y-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleOpenWebmail}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-extrabold transition shadow-xl shadow-purple-600/30 flex items-center justify-center gap-2"
                >
                  <span>Log in to Webmail</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* DNS Setup Action */}
                <button
                  type="button"
                  onClick={() => {
                    const dom = claimedEmail.split('@')[1];
                    if (onOpenDnsForDomain) {
                      onOpenDnsForDomain(dom);
                    }
                    onClose();
                  }}
                  className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition flex items-center justify-center gap-2"
                >
                  <Globe className="w-3.5 h-3.5 text-sky-500" />
                  <span>Configure Domain DNS Records</span>
                </button>
              </div>

              {/* Mobile / Desktop App Config Specs */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-left">
                <button
                  type="button"
                  onClick={() => setShowAppConfigs(!showAppConfigs)}
                  className="w-full flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-purple-600 transition py-1"
                >
                  <span className="flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-purple-600" />
                    Configure on Apple Mail, Outlook, or Mobile Apps
                  </span>
                  {showAppConfigs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showAppConfigs && (
                  <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 font-mono text-[11px] space-y-1.5 text-slate-600 dark:text-slate-400">
                    <div>IMAP Host: <strong className="text-slate-900 dark:text-white">imap.hostinger.com</strong> (Port: 993, SSL)</div>
                    <div>SMTP Host: <strong className="text-slate-900 dark:text-white">smtp.hostinger.com</strong> (Port: 465, SSL)</div>
                    <div>Username: <strong className="text-slate-900 dark:text-white">{claimedEmail}</strong></div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer for Step 1 (Always visible on screen without scrolling) */}
        {step === 'SELECT_DOMAIN' && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs">
              <span className="text-slate-400">Selected Domain: </span>
              <strong className="text-purple-600 dark:text-purple-400 font-mono font-bold">
                {effectiveDomain || 'Select a domain'}
              </strong>
            </div>

            <button
              type="button"
              onClick={handleDomainSelected}
              disabled={!effectiveDomain || !effectiveDomain.includes('.')}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-lg shadow-purple-600/30 flex items-center gap-2 disabled:opacity-50 active:scale-95"
            >
              <span>Continue to Mailbox Setup</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
