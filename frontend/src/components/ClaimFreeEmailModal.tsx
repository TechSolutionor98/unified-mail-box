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
  // New domain vs Transfer mode is chosen on the Domains page
  // (the toggle used to live inside this modal). Defaults to New domain.
  initialRequestType?: 'NEW' | 'TRANSFER';
}

type WizardStep = 'SELECT_DOMAIN' | 'CONFIGURE_MAILBOX' | 'PROVISIONING' | 'CONNECT_DNS' | 'SUCCESS' | 'REQUEST_SENT';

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

// Country picker for the transfer WHOIS contact details (ISO 3166 2-letter codes).
const TRANSFER_COUNTRIES = [
  { code: 'PK', name: 'Pakistan' },
  { code: 'IN', name: 'India' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'LK', name: 'Sri Lanka' },
  { code: 'NP', name: 'Nepal' },
  { code: 'QA', name: 'Qatar' },
  { code: 'KW', name: 'Kuwait' },
  { code: 'OM', name: 'Oman' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'TR', name: 'Türkiye' },
  { code: 'EG', name: 'Egypt' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'KE', name: 'Kenya' },
  { code: 'ZA', name: 'South Africa' }
];

const EMPTY_CONTACT = { firstName: '', lastName: '', email: '', phone: '', address: '', city: '', state: '', zip: '', country: 'PK' };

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
  preselectedDomain,
  initialRequestType = 'NEW'
}) => {
  const [step, setStep] = useState<WizardStep>('SELECT_DOMAIN');

  // Domains State (Only domains belonging to this user)
  const availableDomains = useMemo(() => {
    return domainsList.filter((d) => !PUBLIC_EMAIL_DOMAINS.includes(d.toLowerCase()));
  }, [domainsList]);

  const [selectedDomain, setSelectedDomain] = useState<string>(preselectedDomain || '');
  const [customDomainInput, setCustomDomainInput] = useState<string>('');
  const [isEnteringCustomDomain, setIsEnteringCustomDomain] = useState<boolean>(false);

  // Domain transfer: move this domain's registration to our Hostinger account.
  // The mode is chosen on the Domains page and passed in as initialRequestType.
  // TRANSFER SETUP COMMENTED OUT (2026-12-16, Muhammad: abhi ke liye transfer setup band) — uncomment to re-enable: transfer mode forced off.
  const [isTransfer, setIsTransfer] = useState<boolean>(false);
  const [authCode, setAuthCode] = useState<string>('');
  // WHOIS contact details for a transfer — the client types them in the popup;
  // the backend creates a Hostinger WHOIS profile from them at transfer time.
  const [contact, setContact] = useState({ ...EMPTY_CONTACT });
  const setContactField = (key: keyof typeof EMPTY_CONTACT, value: string) => setContact((c) => ({ ...c, [key]: value }));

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
  const [provisioningStage, setProvisioningStage] = useState<string>('Initializing Mail Server...');
  const [error, setError] = useState<string | null>(null);

  // Success Results State
  const [claimedEmail, setClaimedEmail] = useState<string>('');
  const [claimedPassword, setClaimedPassword] = useState<string>('');
  const [requestedDomainOnly, setRequestedDomainOnly] = useState<string>('');
  const [submittingDomain, setSubmittingDomain] = useState<boolean>(false);
  const [showAppConfigs, setShowAppConfigs] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Set domain state on open: preselectedDomain skips Step 1; otherwise user enters their own domain name manually
  useEffect(() => {
    if (isOpen) {
      setError(null);
      setRequestedDomainOnly('');
      setSubmittingDomain(false);
      setIsTransfer(false); // transfer commented out
      setAuthCode('');
      setContact({ ...EMPTY_CONTACT });
      if (preselectedDomain) {
        setSelectedDomain(preselectedDomain);
        setCustomDomainInput('');
        setIsEnteringCustomDomain(false);
        setStep('CONFIGURE_MAILBOX');
      } else {
        setStep('SELECT_DOMAIN');
        setSelectedDomain('');
        setCustomDomainInput('');
        setIsEnteringCustomDomain(true);
      }
    }
  }, [preselectedDomain, isOpen, initialRequestType]);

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
      `=== BUSINESS EMAIL DNS CONFIGURATION FOR ${effectiveDomain.toUpperCase()} ===`,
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

  // A domain the user doesn't have yet → the mailbox request is sent to the admin,
  // who adds the domain on our mail server and approves it.
  const isNewDomain = Boolean(effectiveDomain) && !availableDomains.includes(effectiveDomain);

  // Handle Proceed from Step 1:
  // - New domain: register/request ONLY the domain (skip mailbox creation step).
  // - Already-assigned domain: proceed to Step 2 (Configure Mailbox).
  const handleDomainSelected = async () => {
    setError(null);
    if (!effectiveDomain || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(effectiveDomain)) {
      setError('Please select or specify a valid domain (e.g. yourbrand.com).');
      return;
    }
    if (PUBLIC_EMAIL_DOMAINS.includes(effectiveDomain)) {
      setError(`${effectiveDomain} is a public email provider. Please enter your own business domain.`);
      return;
    }

    // A transfer needs the owner's WHOIS contact details (Hostinger rejects
    // the transfer without them). They come from this popup, not from a
    // pre-made profile.
    if (isTransfer && isNewDomain) {
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim());
      if (!contact.firstName.trim() || !contact.lastName.trim() || !emailOk || !contact.address.trim() || !contact.city.trim() || !contact.zip.trim() || !contact.country) {
        setError('Please fill in the contact details for the transfer: first and last name, a valid email, address, city, postal code and country.');
        return;
      }
    }

    if (isNewDomain) {
      setSubmittingDomain(true);
      try {
        const res = await api.post('/accounts/domain-request', isTransfer
          ? {
              domain: effectiveDomain,
              requestType: 'TRANSFER',
              authCode: authCode.trim() || undefined,
              contactDetails: {
                firstName: contact.firstName.trim(),
                lastName: contact.lastName.trim(),
                email: contact.email.trim(),
                phone: contact.phone.trim() || undefined,
                address: contact.address.trim(),
                city: contact.city.trim(),
                state: contact.state.trim() || undefined,
                zip: contact.zip.trim(),
                country: contact.country
              }
            }
          : { domain: effectiveDomain });
        if (res.data?.data?.alreadyAssigned) {
          if (!password) generateStrongPassword();
          setStep('CONFIGURE_MAILBOX');
          return;
        }
        setClaimedEmail('');
        setClaimedPassword('');
        setRequestedDomainOnly(effectiveDomain);
        setStep('REQUEST_SENT');
        onAccountClaimed();
      } catch (err: any) {
        setError(err.response?.data?.error || err.message || 'Failed to register domain request.');
      } finally {
        setSubmittingDomain(false);
      }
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
    setProvisioningStage(isNewDomain ? 'Sending your request...' : 'Connecting to the mail server...');

    if (isNewDomain) {
      try {
        const res = await api.post('/accounts/request', {
          email: fullEmail,
          password,
          displayName: displayName.trim() || cleanUsername,
          storageQuotaBytes: 1024 * 1024 * 1024,
          notes: recoveryEmail ? `Recovery: ${recoveryEmail.trim()}` : undefined
        });
        if (!res.data?.success) throw new Error(res.data?.error || 'Failed to send the request.');
        setProvisionProgress(100);
        setClaimedEmail(fullEmail);
        setClaimedPassword(password);
        // Normally the admin gets a request; if the domain was usable after all and the mailbox went live, show success
        const created = res.data?.data;
        setStep(!created?.domainRequest && created?.status === 'ACTIVE' ? 'SUCCESS' : 'REQUEST_SENT');
        onAccountClaimed();
      } catch (err: any) {
        setError(err.response?.data?.error || err.message || 'Failed to send the request.');
        setStep('CONFIGURE_MAILBOX');
      }
      return;
    }

    try {
      const storageBytes = 1024 * 1024 * 1024;
      const notes = [
        'Plan: Cloud Business Email',
        recoveryEmail ? `Recovery: ${recoveryEmail.trim()}` : null
      ].filter(Boolean).join(' | ');

      setTimeout(() => {
        setProvisionProgress(40);
        setProvisioningStage('Provisioning Cloud Mailbox & Storage Vault...');
      }, 500);

      const res = await api.post('/accounts/request', {
        email: fullEmail,
        password,
        displayName: displayName.trim() || cleanUsername,
        storageQuotaBytes: storageBytes,
        notes
      });

      if (!res.data?.success) {
        throw new Error(res.data?.error || 'Failed to create email account.');
      }

      // Stage 2: Automatically Synchronize DNS if requested
      if (autoSyncDns && effectiveDomain) {
        setTimeout(() => {
          setProvisionProgress(75);
          setProvisioningStage(`Configuring DNS Zone for ${effectiveDomain}...`);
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
    setIsTransfer(false); // transfer commented out
    setAuthCode('');
    setContact({ ...EMPTY_CONTACT });
    setError(null);
    setClaimedEmail('');
    setClaimedPassword('');
    setRequestedDomainOnly('');
    setSubmittingDomain(false);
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
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in-50 duration-150">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modern White-Labeled Header */}
        <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between shrink-0 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40 dark:from-[#090d16] dark:via-[#0c121e] dark:to-indigo-950/20">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 via-brand-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base tracking-tight">
                {step === 'SELECT_DOMAIN' && isNewDomain ? (isTransfer ? 'Transfer Domain' : 'Register Business Domain') : 'Create Business Email'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {step === 'SELECT_DOMAIN' && isNewDomain
                  ? (isTransfer
                    ? 'Transfer your domain to our Hostinger account'
                    : 'Register your custom business domain without creating a mailbox yet')
                  : 'Add your custom domain and configure your professional mailbox'}
              </p>
            </div>
          </div>
          <button
            onClick={handleCloseAndReset}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/80 transition"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sleek Step Indicator */}
        {step !== 'PROVISIONING' && (
          <div className="px-6 py-3 bg-slate-50/70 dark:bg-[#080c15] border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs shrink-0">
            {/* Step 1: Domain */}
            <div className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition ${
                step === 'SELECT_DOMAIN'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30 ring-4 ring-indigo-500/10'
                  : 'bg-emerald-500 text-white'
              }`}>
                {step === 'SELECT_DOMAIN' ? '1' : '✓'}
              </span>
              <span className={`font-semibold ${step === 'SELECT_DOMAIN' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}`}>
                Domain
              </span>
            </div>

            {/* Step 2: always shown, so the stepper is always 2 steps.
                It used to depend on isNewDomain (which changes while the
                user types), so it flickered 3 steps -> 2 steps as soon as
                any domain text was entered. The label follows the wizard
                step, not the typed text, so it never changes while typing:
                'Request' on Step 1, 'Mailbox' while configuring a mailbox
                on an existing domain, 'Done' after provisioning, and
                'Request sent' once the domain request is sent. */}
            <div className="flex-1 h-[1px] bg-slate-200 dark:bg-slate-800 mx-1" />

            <div className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold transition ${
                step !== 'SELECT_DOMAIN'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30 ring-4 ring-indigo-500/10'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                2
              </span>
              <span className={`font-semibold ${step !== 'SELECT_DOMAIN' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}`}>
                {step === 'CONFIGURE_MAILBOX' ? 'Mailbox' : step === 'REQUEST_SENT' ? 'Request sent' : (step === 'CONNECT_DNS' || step === 'SUCCESS') ? 'Done' : 'Request'}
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
          {/* STEP 1: ENTER DOMAIN MANUALLY (NO PRE-LISTED DOMAINS OR EMAILS)           */}
          {/* ========================================================================= */}
          {step === 'SELECT_DOMAIN' && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isTransfer ? 'Transfer your domain' : 'Enter your domain name'}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isTransfer
                    ? 'Enter the domain you want to move to our Hostinger account.'
                    : 'Enter the business domain where you want to create your custom email addresses.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 bg-gradient-to-br from-indigo-50/60 via-white to-violet-50/40 dark:from-indigo-950/20 dark:via-[#0b111e] dark:to-violet-950/15 space-y-3.5 shadow-sm">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Domain Name
                </label>

                <div className="relative">
                  <Globe className="w-4 h-4 text-indigo-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={customDomainInput}
                    onChange={(e) => setCustomDomainInput(e.target.value.toLowerCase().trim())}
                    placeholder="e.g. yourcompany.com or tanabanafabrics.com"
                    autoFocus
                    className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl pl-10 pr-4 py-3 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                  />
                </div>

                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-indigo-100 dark:border-indigo-500/20 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                  <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {isTransfer
                      ? <>Transfer <strong className="font-mono text-indigo-600 dark:text-indigo-400">{customDomainInput || 'your domain'}</strong> to our Hostinger account. Unlock it at your current registrar first, then paste the authorization code below. Transfers usually take a few days.</>
                      : isNewDomain || !customDomainInput.trim()
                      ? <>Register <strong className="font-mono text-indigo-600 dark:text-indigo-400">{customDomainInput || 'your domain'}</strong> alone without creating any mailbox yet. Once our team activates it, you can add mailboxes anytime.</>
                      : <><strong className="font-mono text-indigo-600 dark:text-indigo-400">{customDomainInput}</strong> is active on your account — continue to create your new mailbox.</>}
                  </p>
                </div>

                {isTransfer && (isNewDomain || !customDomainInput.trim()) && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                      Authorization (EPP) code
                    </label>
                    <input
                      type="text"
                      value={authCode}
                      onChange={(e) => setAuthCode(e.target.value.trim())}
                      placeholder="Paste the code from your current registrar"
                      autoComplete="off"
                      className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Get it from your current registrar (GoDaddy, Namecheap…). Leave it empty only if your domain ending doesn&apos;t use a code.
                    </p>
                  </div>
                )}

                {isTransfer && (isNewDomain || !customDomainInput.trim()) && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                        Contact details for WHOIS <span className="text-red-500">*</span>
                      </label>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-0.5">
                        Hostinger needs the domain owner&apos;s contact details to transfer the domain. They are sent to Hostinger only.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={contact.firstName}
                        onChange={(e) => setContactField('firstName', e.target.value)}
                        placeholder="First name *"
                        autoComplete="given-name"
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="text"
                        value={contact.lastName}
                        onChange={(e) => setContactField('lastName', e.target.value)}
                        placeholder="Last name *"
                        autoComplete="family-name"
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="email"
                        value={contact.email}
                        onChange={(e) => setContactField('email', e.target.value.trim())}
                        placeholder="Email *"
                        autoComplete="email"
                        className="col-span-2 w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="tel"
                        value={contact.phone}
                        onChange={(e) => setContactField('phone', e.target.value)}
                        placeholder="Phone"
                        autoComplete="tel"
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <select
                        value={contact.country}
                        onChange={(e) => setContactField('country', e.target.value)}
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      >
                        {TRANSFER_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>{c.name}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={contact.address}
                        onChange={(e) => setContactField('address', e.target.value)}
                        placeholder="Address *"
                        autoComplete="street-address"
                        className="col-span-2 w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="text"
                        value={contact.city}
                        onChange={(e) => setContactField('city', e.target.value)}
                        placeholder="City *"
                        autoComplete="address-level2"
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="text"
                        value={contact.zip}
                        onChange={(e) => setContactField('zip', e.target.value)}
                        placeholder="Postal / ZIP code *"
                        autoComplete="postal-code"
                        className="w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                      <input
                        type="text"
                        value={contact.state}
                        onChange={(e) => setContactField('state', e.target.value)}
                        placeholder="State / Province (optional)"
                        autoComplete="address-level1"
                        className="col-span-2 w-full bg-white dark:bg-[#070b14] border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 transition shadow-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Capability Grid — hidden for transfers: a transfer
                  only needs the domain + EPP code, no mailbox features. */}
              {!isTransfer && (
              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080d17] border border-slate-200/80 dark:border-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Cloud Webmail Inbox</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080d17] border border-slate-200/80 dark:border-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span>Anti-Spam &amp; Vault Protection</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080d17] border border-slate-200/80 dark:border-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <Server className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>Mobile &amp; Desktop IMAP/SMTP</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080d17] border border-slate-200/80 dark:border-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <Zap className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                  <span>Automated DNS Sync</span>
                </div>
              </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 2: CONFIGURE FIRST BUSINESS EMAIL MAILBOX                            */}
          {/* ========================================================================= */}
          {step === 'CONFIGURE_MAILBOX' && (
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Configure your business mailbox
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Domain: <strong className="text-indigo-600 dark:text-indigo-400 font-mono">{effectiveDomain}</strong>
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

              {isNewDomain && (
                <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 text-[11px] text-indigo-800 dark:text-indigo-200 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-500" />
                  <p className="leading-relaxed">
                    <strong className="font-mono">{effectiveDomain}</strong> is a new domain. Your request (domain + this mailbox) goes to our team.
                    Once we add the domain to our mail server, your mailbox is created automatically with the password you choose here.
                  </p>
                </div>
              )}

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

              {/* Auto DNS Sync Checkbox */}
              <div className={`flex items-center gap-2 pt-1 text-xs ${isNewDomain ? 'hidden' : ''}`}>
                <input
                  type="checkbox"
                  id="autoSyncDns"
                  checked={autoSyncDns}
                  onChange={(e) => setAutoSyncDns(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer w-4 h-4"
                />
                <label htmlFor="autoSyncDns" className="text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                  Automatically synchronize DNS records (MX &amp; SPF) for {effectiveDomain}
                </label>
              </div>

              {/* Submit CTA */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 via-brand-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>{isNewDomain ? 'Submit Domain Request' : 'Create Business Mailbox'}</span>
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
                        alert(`Cloud DNS synchronized for ${effectiveDomain}!`);
                      } catch {
                        alert('If your domain is external, please add the records below in your registrar DNS panel.');
                      }
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0c121e] hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition flex items-center gap-1 shadow-sm whitespace-nowrap"
                    title="Auto-sync DNS zone"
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
          {/* NEW DOMAIN: REQUEST SENT TO ADMIN                                         */}
          {/* ========================================================================= */}
          {step === 'REQUEST_SENT' && (
            <div className="py-4 text-center space-y-6 animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 rounded-3xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              {requestedDomainOnly && !claimedEmail ? (
                <>
                  <div className="space-y-1.5">
                    <h4 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">{isTransfer ? 'Transfer request sent!' : 'Domain request sent!'}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                      {isTransfer ? (
                        <>Our team has received your transfer request for <strong className="font-mono text-slate-800 dark:text-slate-200">{requestedDomainOnly}</strong>.
                        The transfer usually takes a few days. Once it completes, your mailboxes can be set up from your dashboard.</>
                      ) : (
                        <>Our team has received your registration request for <strong className="font-mono text-slate-800 dark:text-slate-200">{requestedDomainOnly}</strong>.
                        Once approved and added to our mail server, you can add mailboxes anytime from your dashboard.</>
                      )}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left space-y-3">
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200 dark:border-slate-800/80">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Requested Domain</span>
                      <span className="font-extrabold font-mono text-slate-900 dark:text-white text-sm">{requestedDomainOnly}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Status</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 font-bold text-[11px]">
                        Pending Verification
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <h4 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">Request sent!</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                      Our team has received your request for <strong className="font-mono text-slate-800 dark:text-slate-200">{claimedEmail.split('@')[1]}</strong>.
                      As soon as the domain is added to our mail server, <strong className="font-mono text-slate-800 dark:text-slate-200">{claimedEmail}</strong> is
                      created automatically and appears in your dashboard.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left space-y-3">
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-200 dark:border-slate-800/80">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Requested mailbox</span>
                      <span className="font-extrabold font-mono text-slate-900 dark:text-white text-sm">{claimedEmail}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-500 dark:text-slate-400">Password (save it now)</span>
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
                </>
              )}

              <button
                type="button"
                onClick={handleCloseAndReset}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white text-sm font-extrabold transition shadow-lg shadow-purple-600/25"
              >
                Done
              </button>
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
                  Your mailbox has been provisioned on cloud mail infrastructure and is ready to send and receive messages.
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

        {/* Sticky Footer for Step 1 */}
        {step === 'SELECT_DOMAIN' && (
          <div className="px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#090d16] flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs truncate">
              <span className="text-slate-400">Domain: </span>
              <strong className="text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                {effectiveDomain || 'Enter a domain name'}
              </strong>
            </div>

            <button
              type="button"
              onClick={handleDomainSelected}
              disabled={submittingDomain || !effectiveDomain || !effectiveDomain.includes('.')}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-brand-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 flex items-center gap-2 disabled:opacity-45 active:scale-95 shrink-0"
            >
              {submittingDomain ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Registering…</span>
                </>
              ) : (
                <>
                  <span>{isTransfer && isNewDomain ? 'Send Transfer Request' : isNewDomain ? 'Register Domain' : 'Continue'}</span>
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
