'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  Plus,
  Info,
  Layers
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
  preselectedDomain?: string;
}

type WizardStep = 'SELECT_DOMAIN' | 'CONNECT_NAMESERVERS' | 'CONFIGURE_MAILBOX' | 'PROVISIONING' | 'CONNECT_DNS' | 'SUCCESS';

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

const STANDARD_CLAIM_RECORDS = [
  {
    type: 'MX',
    name: '@',
    value: 'mx1.hostinger.com',
    priority: 5,
    ttl: 3600,
    required: true,
    label: 'Primary MX'
  },
  {
    type: 'MX',
    name: '@',
    value: 'mx2.hostinger.com',
    priority: 10,
    ttl: 3600,
    required: true,
    label: 'Secondary MX'
  },
  {
    type: 'TXT',
    name: '@',
    value: 'v=spf1 include:_spf.mail.hostinger.com ~all',
    priority: null,
    ttl: 3600,
    required: true,
    label: 'SPF Record'
  },
  {
    type: 'CNAME',
    name: 'hostingermail-a._domainkey',
    value: 'hostingermail-a.dkim.mail.hostinger.com.',
    priority: null,
    ttl: 3600,
    required: false,
    label: 'DKIM (CNAME)'
  },
  {
    type: 'TXT',
    name: '_dmarc',
    value: 'v=DMARC1; p=none;',
    priority: null,
    ttl: 3600,
    required: false,
    label: 'DMARC Policy'
  }
];

export const ClaimFreeEmailModal: React.FC<ClaimFreeEmailModalProps> = ({
  isOpen,
  onClose,
  onAccountClaimed,
  domainsList = [],
  remainingFreeGB = 9,
  onOpenWebmailForAccount,
  onOpenDnsForDomain,
  preselectedDomain
}) => {
  const [step, setStep] = useState<WizardStep>('SELECT_DOMAIN');

  // Domains State (Only domains belonging to this user)
  const availableDomains = useMemo(() => {
    return domainsList.filter((d) => !PUBLIC_EMAIL_DOMAINS.includes(d.toLowerCase()));
  }, [domainsList]);

  const [selectedDomain, setSelectedDomain] = useState<string>(preselectedDomain || '');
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
  const [verifyingNs, setVerifyingNs] = useState<boolean>(false);
  const [checkingDomainNs, setCheckingDomainNs] = useState<boolean>(false);
  const [nsVerifyFeedback, setNsVerifyFeedback] = useState<string | null>(null);
  const [nsStatus, setNsStatus] = useState<any>(null);
  const [selectedRegistrar, setSelectedRegistrar] = useState<string>('Other');
  const [verificationToken, setVerificationToken] = useState<string>('');
  const [fetchingToken, setFetchingToken] = useState<boolean>(false);
  const [showCustomTokenInput, setShowCustomTokenInput] = useState<boolean>(false);
  const [customTokenValue, setCustomTokenValue] = useState<string>('');

  // Dynamically fetch verification token and DNS status for domain from Hostinger
  const fetchDomainVerificationToken = useCallback(async (domainToFetch: string) => {
    if (!domainToFetch || PUBLIC_EMAIL_DOMAINS.includes(domainToFetch.toLowerCase())) return;
    setFetchingToken(true);
    try {
      const res = await api.get(`/hostinger/dns/${domainToFetch.trim().toLowerCase()}`);
      if (res.data?.data?.verificationToken) {
        setVerificationToken(res.data.data.verificationToken);
      }
      if (res.data?.data?.isConfigured) {
        setNsStatus(res.data.data);
      }
    } catch (e) {
      console.warn('Could not dynamically fetch verification token:', e);
    } finally {
      setFetchingToken(false);
    }
  }, []);

  // Set default domain based on user's own domains
  useEffect(() => {
    if (isOpen) {
      if (preselectedDomain) {
        setSelectedDomain(preselectedDomain);
        setIsEnteringCustomDomain(false);
        setStep('CONFIGURE_MAILBOX');
      } else {
        setStep('SELECT_DOMAIN');
        if (availableDomains.length > 0) {
          setSelectedDomain(availableDomains[0]);
          setIsEnteringCustomDomain(false);
        } else {
          setSelectedDomain('');
          setIsEnteringCustomDomain(true);
        }
      }
    }
  }, [availableDomains, preselectedDomain, isOpen]);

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

  const handleCopyAllRecords = () => {
    const text = [
      `=== HOSTINGER EMAIL DNS CONFIGURATION FOR ${effectiveDomain.toUpperCase()} ===`,
      `Add these records in your domain registrar's DNS Management (GoDaddy, Namecheap, Cloudflare, etc.):`,
      '',
      '1. Primary MX Record (Required)',
      'Type: MX',
      'Name/Host: @',
      'Points To/Value: mx1.hostinger.com',
      'Priority: 5',
      'TTL: 3600',
      '',
      '2. Secondary MX Record (Required)',
      'Type: MX',
      'Name/Host: @',
      'Points To/Value: mx2.hostinger.com',
      'Priority: 10',
      'TTL: 3600',
      '',
      '3. SPF Record (Required)',
      'Type: TXT',
      'Name/Host: @',
      'Points To/Value: v=spf1 include:_spf.mail.hostinger.com ~all',
      'TTL: 3600',
      '',
      '4. DKIM Record (Recommended - Choose Type: CNAME)',
      'Type: CNAME',
      'Name/Host: hostingermail-a._domainkey',
      'Points To/Value: hostingermail-a.dkim.mail.hostinger.com.',
      'TTL: 3600',
      '',
      '5. DMARC Record (Recommended)',
      'Type: TXT',
      'Name/Host: _dmarc',
      'Points To/Value: v=DMARC1; p=none;',
      'TTL: 3600'
    ].join('\n');

    navigator.clipboard.writeText(text);
    setCopiedKey('all');
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const handleCheckStatus = async () => {
    if (!effectiveDomain) return;
    setVerifyingNs(true);
    setNsVerifyFeedback(null);
    try {
      const res = await api.post('/hostinger/verify-and-onboard', {
        domain: effectiveDomain,
        customToken: verificationToken
      });
      const data = res.data?.data;
      setNsStatus(data);
      if (data?.verificationToken) {
        setVerificationToken(data.verificationToken);
      }
      if (data?.verified) {
        setNsVerifyFeedback(`✓ Domain verification successful! Proceeding to mailbox setup...`);
        setTimeout(() => {
          setStep('CONFIGURE_MAILBOX');
        }, 1200);
      } else {
        const txtCount = data?.currentDns?.txt?.length || 0;
        const mxCount = data?.currentDns?.mx?.length || 0;
        setNsVerifyFeedback(`⏳ Record not detected yet (Live DNS detected: ${txtCount} TXT, ${mxCount} MX). DNS changes usually take 5–15 minutes. Rarely, it can take up to 24 hours.`);
      }
    } catch (err: any) {
      setNsVerifyFeedback(err.response?.data?.message || err.message || 'Verification check failed. Please try again.');
    } finally {
      setVerifyingNs(false);
    }
  };

  const handleVerifyNameservers = handleCheckStatus;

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
  const handleDomainSelected = async () => {
    setError(null);
    if (!effectiveDomain || !effectiveDomain.includes('.')) {
      setError('Please select or specify a valid domain (e.g. yourbrand.com).');
      return;
    }
    if (!password) {
      generateStrongPassword();
    }

    // If it's a domain already in user's active domains and not a custom input:
    if (!isEnteringCustomDomain && availableDomains.includes(effectiveDomain)) {
      setStep('CONFIGURE_MAILBOX');
      return;
    }

    // For custom or new domain, check nameservers first
    setCheckingDomainNs(true);
    try {
      const res = await api.post('/hostinger/verify-and-onboard', { domain: effectiveDomain });
      const data = res.data?.data;
      setNsStatus(data);
      if (data?.verificationToken) {
        setVerificationToken(data.verificationToken);
      }
      if (data?.verified) {
        setStep('CONFIGURE_MAILBOX');
      } else {
        setStep('CONNECT_NAMESERVERS');
      }
    } catch {
      fetchDomainVerificationToken(effectiveDomain);
      setStep('CONNECT_NAMESERVERS');
    } finally {
      setCheckingDomainNs(false);
    }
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
            {/* Step 1: Domain */}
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

            <div className="w-4 h-[1px] bg-slate-300 dark:bg-slate-700" />

            {/* Step 2: Verify DNS */}
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'CONNECT_NAMESERVERS'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : (step === 'CONFIGURE_MAILBOX' || step === 'CONNECT_DNS' || step === 'SUCCESS')
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {(step === 'CONFIGURE_MAILBOX' || step === 'CONNECT_DNS' || step === 'SUCCESS') ? '✓' : '2'}
              </span>
              <span className={`font-bold ${step === 'CONNECT_NAMESERVERS' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Verify DNS
              </span>
            </div>

            <div className="w-4 h-[1px] bg-slate-300 dark:bg-slate-700" />

            {/* Step 3: Mailbox */}
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'CONFIGURE_MAILBOX'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : (step === 'CONNECT_DNS' || step === 'SUCCESS')
                  ? 'bg-emerald-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {(step === 'CONNECT_DNS' || step === 'SUCCESS') ? '✓' : '3'}
              </span>
              <span className={`font-bold ${step === 'CONFIGURE_MAILBOX' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Mailbox
              </span>
            </div>

            <div className="w-4 h-[1px] bg-slate-300 dark:bg-slate-700" />

            {/* Step 4: Webmail */}
            <div className="flex items-center gap-1.5">
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                step === 'SUCCESS' ? 'bg-purple-600 text-white shadow-sm' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                4
              </span>
              <span className={`font-bold ${step === 'SUCCESS' ? 'text-purple-600 dark:text-purple-400' : 'text-slate-500'}`}>
                Done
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
                            Your Connected Domain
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
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 space-y-1">
                        <p className="font-bold flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Hostinger Mail Activation Requirement:</span>
                        </p>
                        <p className="leading-relaxed">
                          Hostinger mail servers only authenticate domains that are attached to your Hostinger plan. To send &amp; receive emails with <strong className="font-mono text-purple-600 dark:text-purple-300">{customDomainInput || 'your custom domain'}</strong>, please ensure it is added in your Hostinger hPanel under <strong>Emails &rarr; Add Domain / Setup Email</strong>, and that you add the DNS MX records at your registrar.
                        </p>
                      </div>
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
          {/* STEP 2: VERIFY DOMAIN DNS (EXACT HOSTINGER HPANEL STYLE)                   */}
          {/* ========================================================================= */}
          {step === 'CONNECT_NAMESERVERS' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              {/* CARD 1: Open DNS management */}
              <div className="p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                    1
                  </div>
                  <div className="space-y-1 flex-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Open DNS management
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Log in to your domain provider and open the DNS management for <strong className="text-slate-800 dark:text-slate-200 font-mono">{effectiveDomain}</strong>.
                    </p>
                  </div>
                </div>

                <div className="pl-10">
                  <select
                    value={selectedRegistrar}
                    onChange={(e) => setSelectedRegistrar(e.target.value)}
                    className="w-full sm:w-60 bg-white dark:bg-[#0c121e] border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-purple-600 shadow-xs"
                  >
                    <option value="Other">Other</option>
                    <option value="GoDaddy">GoDaddy</option>
                    <option value="Namecheap">Namecheap</option>
                    <option value="Cloudflare">Cloudflare</option>
                    <option value="Hostinger">Hostinger</option>
                  </select>
                </div>
              </div>

              {/* CARD 2: Add this TXT record to your DNS settings */}
              <div className="p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3.5">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                    2
                  </div>
                  <div className="space-y-1 flex-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Add this TXT record to your DNS settings
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Head to the DNS record management area at your domain provider and add the following record:
                    </p>
                  </div>
                </div>

                {/* Exact Table from Screenshot */}
                <div className="pl-10">
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#0c121e] shadow-xs">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-slate-900/50">
                          <th className="py-2.5 px-4">Type</th>
                          <th className="py-2.5 px-4">Name</th>
                          <th className="py-2.5 px-4">Value</th>
                          <th className="py-2.5 px-4 text-right">TTL</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono text-xs text-slate-800 dark:text-slate-200 divide-y divide-slate-100 dark:divide-slate-800/60">
                        <tr>
                          <td className="py-3 px-4 font-bold">TXT</td>
                          <td className="py-3 px-4">@</td>
                          <td className="py-3 px-4 font-mono text-[11px]">
                            {fetchingToken ? (
                              <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400">
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span className="text-[11px] font-sans">Connecting to Hostinger...</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="truncate max-w-[160px] sm:max-w-xs">{verificationToken || 'Resolving...'}</span>
                                {verificationToken && (
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(verificationToken, 'txt-token')}
                                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white transition shrink-0"
                                    title="Copy Value"
                                  >
                                    {copiedKey === 'txt-token' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">3600</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Manual custom token entry toggle */}
                  <div className="mt-2.5 flex items-center justify-between text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowCustomTokenInput(!showCustomTokenInput)}
                      className="text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <span>{showCustomTokenInput ? '▲ Hide manual code entry' : '✏️ Have a custom verification code from Hostinger hPanel? Click to enter'}</span>
                    </button>
                    {verificationToken && !fetchingToken && (
                      <span className="text-slate-400 dark:text-slate-500 font-mono text-[10px]">Hostinger Dynamic Token</span>
                    )}
                  </div>

                  {showCustomTokenInput && (
                    <div className="mt-2 p-2.5 bg-purple-50/70 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/40 rounded-xl space-y-1.5">
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Paste the exact TXT verification hash displayed in your Hostinger hPanel:
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customTokenValue}
                          onChange={(e) => setCustomTokenValue(e.target.value)}
                          placeholder="e.g. f38396b..."
                          className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-purple-200 dark:border-purple-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-purple-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (customTokenValue.trim()) {
                              setVerificationToken(customTokenValue.trim());
                              setShowCustomTokenInput(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed">
                    <strong>Tip:</strong> Alternatively, adding Hostinger Mail MX records (<code>mx1.hostinger.com</code>, Priority <code>5</code>) directly in your DNS also automatically verifies domain ownership!
                  </p>
                </div>
              </div>

              {/* CARD 3: Wait 5-15 minutes */}
              <div className="p-5 rounded-2xl bg-[#f8fafc] dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-start gap-3.5">
                  <div className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0 shadow-xs">
                    3
                  </div>
                  <div className="space-y-1 flex-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Wait 5–15 minutes
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      After adding the record, the changes usually take <strong>5–15 minutes</strong> to sync. Rarely, it can take up to 24 hours.
                    </p>
                  </div>
                </div>
              </div>

              {/* Feedback alert if check status was pressed */}
              {nsVerifyFeedback && (
                <div className={`p-3 rounded-xl text-xs font-semibold border ${
                  nsStatus?.verified
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                    : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                }`}>
                  <div className="flex items-center gap-2">
                    {nsStatus?.verified ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />}
                    <span>{nsVerifyFeedback}</span>
                  </div>
                </div>
              )}

              {/* Exact Bottom Action Buttons from Screenshot */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep('SELECT_DOMAIN')}
                  className="px-5 py-2.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition shadow-xs"
                >
                  Change domain
                </button>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!password) generateStrongPassword();
                      setStep('CONFIGURE_MAILBOX');
                    }}
                    className="text-xs font-bold text-slate-400 hover:text-purple-600 transition hidden sm:inline"
                  >
                    Setup Mailbox &rarr;
                  </button>

                  <button
                    type="button"
                    onClick={handleCheckStatus}
                    disabled={verifyingNs}
                    className="px-5 py-2.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold transition shadow-xs flex items-center gap-2 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifyingNs ? 'animate-spin' : ''}`} />
                    <span>Check status</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: CONFIGURE FIRST BUSINESS EMAIL MAILBOX                            */}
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
              {/* METHOD 1: POINT NAMESERVERS (RECOMMENDED 1-CLICK AUTOMATED SETUP) */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-500/10 via-indigo-500/5 to-transparent border-2 border-purple-200 dark:border-purple-500/30 space-y-3 shadow-sm">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-purple-600 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                      1
                    </span>
                    <div>
                      <h5 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <span>Method 1: Point Nameservers (1-Click Auto Setup)</span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                          ★ Recommended
                        </span>
                      </h5>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Point these two nameservers at your domain registrar (GoDaddy, Namecheap, etc.) to automate all DNS &amp; email:
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleVerifyNameservers}
                    disabled={verifyingNs}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-extrabold transition shadow-md shadow-purple-600/25 flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifyingNs ? 'animate-spin' : ''}`} />
                    <span>{verifyingNs ? 'Checking...' : '⚡ Verify & Auto-Activate'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs">
                  {['ns1.dns-parking.com', 'ns2.dns-parking.com'].map((ns, idx) => (
                    <div
                      key={ns}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-md bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[10px] font-bold flex items-center justify-center">
                          NS{idx + 1}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200 font-bold">{ns}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(ns, `claim-ns-${idx}`)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-purple-600 transition"
                      >
                        {copiedKey === `claim-ns-${idx}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>

                {nsVerifyFeedback && (
                  <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 text-xs font-semibold text-purple-800 dark:text-purple-300 leading-relaxed">
                    {nsVerifyFeedback}
                  </div>
                )}
              </div>

              {/* Section Divider */}
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
                <span className="flex-shrink mx-4 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  OR Method 2: Manual DNS Records (MX &amp; SPF)
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
              </div>

              {/* Header & 1-Click Copy All Bar */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      DNS Records for <span className="font-mono text-purple-600 dark:text-purple-400">{effectiveDomain}</span>
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      Required for Mail
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Add these records at your domain registrar (GoDaddy, Namecheap, Cloudflare, etc.)
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={handleCopyAllRecords}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-purple-600/25 flex items-center gap-1.5 active:scale-95 whitespace-nowrap"
                  >
                    {copiedKey === 'all' ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedKey === 'all' ? 'All Records Copied!' : '📋 Copy All Records (1-Click)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.post('/hostinger/sync-dns', { domain: effectiveDomain });
                        alert(`Hostinger DNS synchronized for ${effectiveDomain}!`);
                      } catch {
                        alert('If your domain is external, please add the records below in your registrar DNS panel.');
                      }
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition flex items-center gap-1 shadow-sm whitespace-nowrap"
                    title="Auto-sync to Hostinger DNS zone"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Auto-Sync</span>
                  </button>
                </div>
              </div>

              {/* Critical Registrar Troubleshooting Callout (Addresses DKIM error in user screenshot) */}
              <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/25 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-amber-900 dark:text-amber-200">
                  <Info className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Registrar Guide (Avoid Validation Errors):</span>
                </div>
                <ul className="space-y-1 text-[11px] text-amber-800 dark:text-amber-300 list-disc list-inside leading-relaxed pl-1">
                  <li>
                    <strong>Fast Setup:</strong> To start sending &amp; receiving emails immediately, adding just the <strong>3 Required records (MX 1, MX 2, SPF)</strong> is 100% sufficient!
                  </li>
                  <li>
                    <strong>For DKIM:</strong> If your registrar gives an error on <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded text-amber-900 dark:text-amber-200">hostingermail-a._domainkey</code>: In the Type dropdown select <strong>CNAME</strong> (NOT A, NOT MX), and ensure there is <strong>NO SPACE</strong> in the Host box.
                  </li>
                  <li>
                    <strong>Name/Host:</strong> If your registrar automatically appends your domain name, enter <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded">@</code> for MX/SPF, and <code className="font-mono bg-white dark:bg-slate-900 px-1 py-0.5 rounded">hostingermail-a._domainkey</code> for DKIM.
                  </li>
                </ul>
              </div>

              {/* Hostinger hPanel-Identical Unified DNS Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-[#0c121e] shadow-sm">
                <div className="overflow-x-auto max-h-[300px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#090d16] border-b border-slate-200 dark:border-slate-800 text-[10px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">Name / Host</th>
                        <th className="py-2.5 px-3">Points To / Value</th>
                        <th className="py-2.5 px-2 text-center">Priority</th>
                        <th className="py-2.5 px-2 text-center">TTL</th>
                        <th className="py-2.5 px-2 text-center">Requirement</th>
                        <th className="py-2.5 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono text-[11px]">
                      {STANDARD_CLAIM_RECORDS.map((rec, idx) => (
                        <tr
                          key={idx}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition group"
                        >
                          {/* Type */}
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                              rec.type === 'MX'
                                ? 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300'
                                : rec.type === 'TXT'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                            }`}>
                              {rec.type}
                            </span>
                          </td>

                          {/* Name / Host */}
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {rec.name}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(rec.name, `claim-name-${idx}`)}
                                className="text-slate-400 hover:text-purple-600 p-0.5 rounded opacity-0 group-hover:opacity-100 transition"
                                title="Copy Host"
                              >
                                {copiedKey === `claim-name-${idx}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </td>

                          {/* Value / Points To */}
                          <td className="py-2.5 px-3 max-w-xs break-all">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                {rec.value}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyToClipboard(rec.value, `claim-val-${idx}`)}
                                className="text-slate-400 hover:text-purple-600 p-0.5 rounded opacity-0 group-hover:opacity-100 transition shrink-0"
                                title="Copy Value"
                              >
                                {copiedKey === `claim-val-${idx}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </div>
                          </td>

                          {/* Priority */}
                          <td className="py-2.5 px-2 text-center text-slate-600 dark:text-slate-300">
                            {rec.priority !== null ? (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-bold">
                                {rec.priority}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>

                          {/* TTL */}
                          <td className="py-2.5 px-2 text-center text-slate-500 dark:text-slate-400 text-[10px]">
                            {rec.ttl}
                          </td>

                          {/* Requirement */}
                          <td className="py-2.5 px-2 text-center">
                            {rec.required ? (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 whitespace-nowrap">
                                Required
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 whitespace-nowrap">
                                Recommended
                              </span>
                            )}
                          </td>

                          {/* Copy Action */}
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                const rowText = `${rec.type} | Host: ${rec.name} | Points to: ${rec.value}${rec.priority ? ` | Priority: ${rec.priority}` : ''}`;
                                copyToClipboard(rowText, `claim-row-${idx}`);
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-purple-500 text-slate-600 dark:text-slate-300 hover:text-purple-600 text-[10px] font-bold transition flex items-center gap-1 ml-auto"
                            >
                              {copiedKey === `claim-row-${idx}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedKey === `claim-row-${idx}` ? 'Copied' : 'Copy'}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setStep('CONFIGURE_MAILBOX')}
                  className="w-full sm:w-auto px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold transition flex items-center justify-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep('SUCCESS')}
                  className="w-full sm:w-auto flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-md shadow-indigo-600/25 flex items-center justify-center gap-1.5"
                >
                  <span>✓ Continue to Webmail &amp; Credentials</span>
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
              disabled={!effectiveDomain || !effectiveDomain.includes('.') || checkingDomainNs}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-xs font-extrabold transition shadow-lg shadow-purple-600/30 flex items-center gap-2 disabled:opacity-50 active:scale-95"
            >
              {checkingDomainNs ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Checking Domain...</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
