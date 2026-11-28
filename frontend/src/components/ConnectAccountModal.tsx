'use client';

import React, { useState } from 'react';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Shield,
  Globe,
  ArrowRight,
  ExternalLink,
  Key,
  Zap,
  Server,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Settings2,
  HardDrive,
  Check,
  Eye,
  EyeOff
} from 'lucide-react';
import { api } from '@/lib/api';

interface ConnectAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccountConnected: () => void;
}

export const ConnectAccountModal: React.FC<ConnectAccountModalProps> = ({
  isOpen,
  onClose,
  onAccountConnected
}) => {
  // Modal Mode: 'request' (User request to Admin) | 'direct' (Manual IMAP/SMTP) | 'oauth' (Google/Microsoft)
  const [activeTab, setActiveTab] = useState<'request' | 'direct' | 'oauth'>('request');

  // Request Form State
  const [reqEmail, setReqEmail] = useState('');
  const [reqPassword, setReqPassword] = useState('');
  const [showReqPassword, setShowReqPassword] = useState(false);
  const [reqDisplayName, setReqDisplayName] = useState('');
  const [reqStorageGB, setReqStorageGB] = useState<number>(1); // Default 1 GB per mail
  const [reqProvider, setReqProvider] = useState<string>('Hostinger');
  const [reqNotes, setReqNotes] = useState('');
  const [requestSubmittedSuccess, setRequestSubmittedSuccess] = useState(false);

  // Direct IMAP / SMTP form state
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [detectedProvider, setDetectedProvider] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState(993);
  const [imapSecure, setImapSecure] = useState(true);
  const [imapUser, setImapUser] = useState('');
  const [imapPassword, setImapPassword] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [sameCredentials, setSameCredentials] = useState(true);

  // Status & probe feedback
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [oauthNotConfigured, setOauthNotConfigured] = useState<'google' | 'microsoft' | null>(null);

  if (!isOpen) return null;

  // 1. Submit Request to Admin
  const handleRequestMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const storageBytes = Math.round(reqStorageGB * 1024 * 1024 * 1024);
      const combinedNotes = [
        reqProvider ? `Provider: ${reqProvider}` : null,
        reqNotes ? reqNotes.trim() : null
      ].filter(Boolean).join(' | ');

      const res = await api.post('/accounts/request', {
        email: reqEmail.trim(),
        password: reqPassword,
        displayName: reqDisplayName.trim() || reqEmail.trim(),
        storageQuotaBytes: storageBytes,
        notes: combinedNotes || undefined
      });

      if (res.data?.success) {
        setRequestSubmittedSuccess(true);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to submit mailbox request. Please check inputs.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishRequest = () => {
    setRequestSubmittedSuccess(false);
    setReqEmail('');
    setReqPassword('');
    setReqDisplayName('');
    setReqStorageGB(1);
    setReqNotes('');
    onAccountConnected();
    onClose();
  };

  // Direct connect preset helpers
  const applyPreset = (presetName: 'hostinger' | 'spaceship' | 'namecheap' | 'cpanel' | 'gmail' | 'outlook') => {
    const domain = (email.includes('@') && email.split('@')[1]) ? email.split('@')[1] : 'yourdomain.com';
    const presets = {
      hostinger: { name: 'Hostinger Email', imap: { host: 'imap.hostinger.com', port: 993, secure: true }, smtp: { host: 'smtp.hostinger.com', port: 465, secure: true } },
      spaceship: { name: 'Spaceship Spacemail', imap: { host: 'mail.spacemail.com', port: 993, secure: true }, smtp: { host: 'mail.spacemail.com', port: 465, secure: true } },
      namecheap: { name: 'Namecheap Private Email', imap: { host: 'mail.privateemail.com', port: 993, secure: true }, smtp: { host: 'mail.privateemail.com', port: 465, secure: true } },
      cpanel: { name: 'cPanel / Webmail', imap: { host: `mail.${domain}`, port: 993, secure: true }, smtp: { host: `mail.${domain}`, port: 465, secure: true } },
      gmail: { name: 'Google Gmail', imap: { host: 'imap.gmail.com', port: 993, secure: true }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true } },
      outlook: { name: 'Microsoft Outlook / 365', imap: { host: 'outlook.office365.com', port: 993, secure: true }, smtp: { host: 'smtp.office365.com', port: 587, secure: false } }
    };
    const target = presets[presetName];
    setDetectedProvider(target.name);
    setImapHost(target.imap.host);
    setImapPort(target.imap.port);
    setImapSecure(target.imap.secure);
    setSmtpHost(target.smtp.host);
    setSmtpPort(target.smtp.port);
    setSmtpSecure(target.smtp.secure);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    setError(null);
    try {
      const res = await api.post('/accounts/test-connection', {
        email,
        displayName: displayName || email,
        imapHost: imapHost || undefined,
        imapPort: Number(imapPort) || 993,
        imapSecure,
        imapUser: imapUser || email,
        imapPassword,
        smtpHost: smtpHost || undefined,
        smtpPort: Number(smtpPort) || 465,
        smtpSecure,
        smtpUser: sameCredentials ? (imapUser || email) : (smtpUser || email),
        smtpPassword: sameCredentials ? imapPassword : (smtpPassword || imapPassword)
      });
      if (res.data?.data) {
        setTestResult({
          success: res.data.data.success,
          message: res.data.data.message
        });
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Connection probe failed');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveDirectImap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.post('/accounts/connect-imap', {
        email,
        displayName: displayName || email,
        imapHost: imapHost || undefined,
        imapPort: Number(imapPort) || 993,
        imapSecure,
        imapUser: imapUser || email,
        imapPassword,
        smtpHost: smtpHost || undefined,
        smtpPort: Number(smtpPort) || 465,
        smtpSecure,
        smtpUser: sameCredentials ? (imapUser || email) : (smtpUser || email),
        smtpPassword: sameCredentials ? imapPassword : (smtpPassword || imapPassword)
      });
      if (res.data?.success) {
        onAccountConnected();
        onClose();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to connect email account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectGoogle = async () => {
    setError(null);
    setOauthNotConfigured(null);
    try {
      const res = await api.get('/accounts/oauth/google/url');
      if (res.data?.data?.url) {
        window.location.href = res.data.data.url;
      }
    } catch (err: any) {
      const code = err.response?.data?.code;
      const errMsg = err.response?.data?.error || 'Google OAuth is not configured yet.';
      setError(errMsg);
      if (code === 'GOOGLE_OAUTH_NOT_CONFIGURED') {
        setOauthNotConfigured('google');
      }
    }
  };

  const handleConnectMicrosoft = async () => {
    setError(null);
    setOauthNotConfigured(null);
    try {
      const res = await api.get('/accounts/oauth/microsoft/url');
      if (res.data?.data?.url) {
        window.location.href = res.data.data.url;
      }
    } catch (err: any) {
      const code = err.response?.data?.code;
      const errMsg = err.response?.data?.error || 'Microsoft OAuth is not configured yet.';
      setError(errMsg);
      if (code === 'MICROSOFT_OAUTH_NOT_CONFIGURED') {
        setOauthNotConfigured('microsoft');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in-50 zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-16 px-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-[#090d16]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/25">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 dark:text-white text-base">
                Add &amp; Request Email Setup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit domain mailbox with 1 GB storage &bull; Admin configures DNS
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        {!requestSubmittedSuccess && (
          <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-2 shrink-0 bg-slate-50/50 dark:bg-[#090d16]/50">
            <button
              onClick={() => { setActiveTab('request'); setError(null); }}
              className={`pb-2.5 px-3 text-xs font-bold transition border-b-2 flex items-center gap-1.5 ${
                activeTab === 'request'
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              Request Mailbox Setup (Admin Provisioned)
            </button>
            <button
              onClick={() => { setActiveTab('direct'); setError(null); }}
              className={`pb-2.5 px-3 text-xs font-bold transition border-b-2 flex items-center gap-1.5 ${
                activeTab === 'direct'
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              Direct IMAP / SMTP
            </button>
            <button
              onClick={() => { setActiveTab('oauth'); setError(null); }}
              className={`pb-2.5 px-3 text-xs font-bold transition border-b-2 flex items-center gap-1.5 ${
                activeTab === 'oauth'
                  ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              OAuth
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed font-medium">{error}</div>
            </div>
          )}

          {/* 1. Request Submitted Screen */}
          {requestSubmittedSuccess ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 text-[10px] font-extrabold uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Auto-Provisioned &amp; Active
                </div>
                <h4 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  Mailbox Successfully Created on Hostinger!
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  Your mailbox <strong className="text-slate-800 dark:text-white">{reqEmail}</strong> has been configured with <strong className="text-indigo-600 dark:text-indigo-400">{reqStorageGB} GB storage</strong> and Hostinger mail server routing.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 text-left text-xs space-y-2 max-w-md mx-auto">
                <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  Instant Webmail Access Ready
                </div>
                <ul className="text-slate-500 dark:text-slate-400 text-[11px] space-y-1.5 list-disc list-inside">
                  <li>Hostinger DNS records (MX &amp; SPF) registered.</li>
                  <li>Mailbox password encrypted securely with AES-256-GCM.</li>
                  <li>You can now immediately log in at <strong>/webmail/login</strong> using this email and password!</li>
                </ul>
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleFinishRequest}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 transition"
                >
                  Back to Dashboard
                </button>
                <a
                  href="/webmail/login"
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 flex items-center gap-1.5"
                >
                  <span>Open Webmail Login</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>
          ) : activeTab === 'request' ? (
            /* 2. Main User Request Form */
            <form onSubmit={handleRequestMailbox} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-500/20 text-xs text-indigo-900 dark:text-indigo-300 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Effortless Setup &bull; No Server Errors
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Just provide your mailbox email and password. Our admin panel configures DNS, server endpoints, and assigns your storage quota.
                </p>
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={reqEmail}
                    onChange={(e) => setReqEmail(e.target.value)}
                    placeholder="e.g. salman@techsolution.com"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-600 focus:bg-white dark:focus:bg-[#070b14] transition"
                  />
                </div>
              </div>

              {/* Mailbox Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Mailbox Password <span className="text-red-500">*</span></span>
                  <span className="text-[10px] text-slate-400 font-normal">Encrypted with AES-256</span>
                </label>
                <div className="relative">
                  <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showReqPassword ? 'text' : 'password'}
                    required
                    value={reqPassword}
                    onChange={(e) => setReqPassword(e.target.value)}
                    placeholder="Password for this email address"
                    className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-600 focus:bg-white dark:focus:bg-[#070b14] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowReqPassword(!showReqPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showReqPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  Enter the password for this mailbox so the administrator can configure and verify incoming/outgoing connectivity.
                </p>
              </div>

              {/* Display Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Display Name <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={reqDisplayName}
                  onChange={(e) => setReqDisplayName(e.target.value)}
                  placeholder="e.g. Salman Personal or Support Desk"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-600 focus:bg-white dark:focus:bg-[#070b14] transition"
                />
              </div>

              {/* Storage Quota Selection (Default 1 GB) */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
                    Storage Quota Allocation:
                  </span>
                  <span className="font-extrabold text-indigo-600 dark:text-indigo-400 font-mono text-sm">
                    {reqStorageGB} GB (Default: 1 GB)
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {[1, 2, 5, 10].map((gb) => (
                    <button
                      key={gb}
                      type="button"
                      onClick={() => setReqStorageGB(gb)}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition ${
                        reqStorageGB === gb
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
                      }`}
                    >
                      {gb} GB
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Allocates {reqStorageGB} GB from your account storage limit. You can reassign storage between your mailboxes anytime.
                </p>
              </div>

              {/* Hosting Provider Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Domain / Email Hosting Provider
                </label>
                <div className="flex flex-wrap gap-2">
                  {['Hostinger', 'Spaceship', 'cPanel / Webmail', 'Namecheap', 'GoDaddy', 'Custom'].map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => setReqProvider(prov)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        reqProvider === prov
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-300 dark:bg-indigo-600/20 dark:text-indigo-300 dark:border-indigo-500/40'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {prov}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes for Admin */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Notes / DNS Instructions for Admin <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="e.g. Domain registered on Hostinger, Cloudflare nameservers used"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-600 focus:bg-white dark:focus:bg-[#070b14] transition"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || !reqEmail || !reqPassword}
                  className="w-full py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Submitting Request...
                    </>
                  ) : (
                    <>
                      Submit Mailbox Setup Request <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : activeTab === 'direct' ? (
            /* 3. Direct IMAP / SMTP Form */
            <form onSubmit={handleSaveDirectImap} className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
                Direct mode attempts instant connection to your IMAP and SMTP hosts. If your hosting server requires DNS verification, use the <strong>&ldquo;Request Mailbox Setup&rdquo;</strong> tab instead.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (!imapUser) setImapUser(e.target.value);
                  }}
                  placeholder="e.g. name@company.com"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={imapPassword}
                  onChange={(e) => {
                    setImapPassword(e.target.value);
                    if (sameCredentials) setSmtpPassword(e.target.value);
                  }}
                  placeholder="Mailbox password"
                  className="w-full bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              {/* Presets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'hostinger', name: 'Hostinger' },
                  { key: 'spaceship', name: 'Spaceship' },
                  { key: 'cpanel', name: 'cPanel' },
                  { key: 'namecheap', name: 'Namecheap' }
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPreset(p.key as any)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              {/* Advanced Accordion */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-between w-full py-1"
                >
                  <span className="flex items-center gap-1.5 font-bold">
                    <Settings2 className="w-3.5 h-3.5 text-indigo-500" />
                    Custom Host &amp; Ports ({imapHost || 'Auto'})
                  </span>
                  {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showAdvanced && (
                  <div className="mt-2 space-y-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={imapHost}
                        onChange={(e) => setImapHost(e.target.value)}
                        placeholder="IMAP Host"
                        className="col-span-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        value={imapPort}
                        onChange={(e) => setImapPort(Number(e.target.value))}
                        placeholder="993"
                        className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="SMTP Host"
                        className="col-span-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                      <input
                        type="number"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(Number(e.target.value))}
                        placeholder="465"
                        className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              {testResult && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    testResult.success
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 text-emerald-700'
                      : 'bg-red-50 dark:bg-red-500/10 border-red-200 text-red-700'
                  }`}
                >
                  {testResult.success ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <div>{testResult.message}</div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={testing || !email || !imapPassword}
                  onClick={handleTestConnection}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {testing ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !email || !imapPassword}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-md shadow-indigo-600/20"
                >
                  {submitting ? 'Connecting...' : 'Connect Now'}
                </button>
              </div>
            </form>
          ) : (
            /* 4. OAuth Form */
            <div className="space-y-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connect official cloud accounts using OAuth authentication:
              </p>

              {oauthNotConfigured === 'google' && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300">
                  Google Cloud OAuth requires client credentials. Please use the <strong>&ldquo;Request Mailbox Setup&rdquo;</strong> tab for zero-setup provisioning.
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleConnectGoogle}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 transition text-center space-y-2 group"
                >
                  <Mail className="w-6 h-6 text-red-500 mx-auto" />
                  <div className="text-xs font-bold text-slate-900 dark:text-white">Google Gmail</div>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold block">Connect &rarr;</span>
                </button>

                <button
                  type="button"
                  onClick={handleConnectMicrosoft}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 transition text-center space-y-2 group"
                >
                  <Globe className="w-6 h-6 text-sky-500 mx-auto" />
                  <div className="text-xs font-bold text-slate-900 dark:text-white">Microsoft 365</div>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold block">Connect &rarr;</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
