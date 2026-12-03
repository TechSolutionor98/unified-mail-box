'use client';

import React, { useEffect, useState } from 'react';
import {
  Smartphone,
  X,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Server,
  Shield,
  KeyRound,
  Mail,
  Laptop,
  Sparkles
} from 'lucide-react';
import { api } from '@/lib/api';

interface ConnectAppsModalProps {
  isOpen: boolean;
  accountId: string | null;
  email: string;
  onClose: () => void;
  onOpenResetPassword?: () => void;
}

interface ConnectionInfo {
  accountId: string;
  email: string;
  username: string;
  provider: string;
  isHostingerManaged: boolean;
  liveFetched: boolean;
  liveError: string | null;
  planName: string | null;
  mailboxStatus: string;
  protocols: {
    imap: boolean;
    pop3: boolean;
    smtpIn: boolean;
    smtpOut: boolean;
  };
  imap: { host: string; port: number; encryption: string; enabled: boolean };
  pop3: { host: string; port: number; encryption: string; enabled: boolean };
  smtp: { host: string; port: number; altPort: number; encryption: string; altEncryption: string; enabled: boolean };
}

type ProtocolTab = 'imap' | 'pop3';
type DeviceGuide = 'android' | 'iphone' | 'outlook' | 'other';

export const ConnectAppsModal: React.FC<ConnectAppsModalProps> = ({
  isOpen,
  accountId,
  email,
  onClose,
  onOpenResetPassword
}) => {
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [protocolTab, setProtocolTab] = useState<ProtocolTab>('imap');
  const [deviceGuide, setDeviceGuide] = useState<DeviceGuide>('android');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !accountId) return;
    setLoading(true);
    setError(null);
    setProtocolTab('imap');
    api
      .get(`/accounts/${accountId}/connection-info`)
      .then((res) => {
        if (res.data?.success) {
          setInfo(res.data.data);
        }
      })
      .catch((err: any) => {
        setError(err?.response?.data?.error || 'Could not load email server configuration.');
      })
      .finally(() => setLoading(false));
  }, [isOpen, accountId]);

  const copyValue = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  if (!isOpen) return null;

  const incoming = protocolTab === 'imap' ? info?.imap : info?.pop3;
  const incomingLabel = protocolTab === 'imap' ? 'IMAP (Recommended)' : 'POP3';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-slate-50 dark:bg-[#070a13] border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HERO HEADER */}
        <div className="px-6 py-5 bg-gradient-to-br from-purple-900 via-indigo-950 to-slate-950 text-white relative overflow-hidden shrink-0 border-b border-indigo-500/20">
          <div className="absolute -top-12 -right-12 w-56 h-56 bg-purple-500/20 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 text-white flex items-center justify-center shadow-lg shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-400/30 text-purple-200 text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Connect Apps &amp; Devices
                </span>
                <h3 className="font-mono font-extrabold text-base sm:text-lg text-white truncate mt-0.5">
                  {info?.email || email}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-indigo-100 hover:text-white transition"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-500">Fetching live connection settings...</p>
            </div>
          ) : info ? (
            <>
              {/* Device Setup Instructions (Top) */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-sky-500" /> Mobile &amp; Desktop Setup Guide
                </h4>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'android' as const, label: 'Android (Gmail App)' },
                    { id: 'iphone' as const, label: 'iPhone / Apple Mail' },
                    { id: 'outlook' as const, label: 'Microsoft Outlook' },
                    { id: 'other' as const, label: 'Thunderbird / Other' }
                  ].map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDeviceGuide(d.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        deviceGuide === d.id
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 dark:bg-[#070b14] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside bg-slate-50 dark:bg-[#070b14] p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
                  {deviceGuide === 'android' && (
                    <>
                      <li>Open the <strong>Gmail</strong> app → tap your profile picture → <strong>Add another account</strong> → choose <strong>Other</strong>.</li>
                      <li>Enter <strong className="font-mono">{info.email}</strong> → select <strong>Personal (IMAP)</strong> → enter your mailbox password.</li>
                      <li>Set Incoming server to <strong className="font-mono">{info.imap.host}</strong> (Port <strong>{info.imap.port}</strong>, Security <strong>{info.imap.encryption}</strong>).</li>
                      <li>Set Outgoing SMTP server to <strong className="font-mono">{info.smtp.host}</strong> (Port <strong>{info.smtp.port}</strong>, Security <strong>{info.smtp.encryption}</strong>) with sign-in required.</li>
                    </>
                  )}
                  {deviceGuide === 'iphone' && (
                    <>
                      <li>Open iPhone <strong>Settings</strong> → <strong>Apps</strong> → <strong>Mail</strong> → <strong>Mail Accounts</strong> → <strong>Add Account</strong> → <strong>Other</strong> → <strong>Add Mail Account</strong>.</li>
                      <li>Enter Name, Email (<strong className="font-mono">{info.email}</strong>), Password, and Description → tap <strong>Next</strong> and choose <strong>IMAP</strong>.</li>
                      <li>Under <strong>Incoming Mail Server</strong>: Host <strong className="font-mono">{info.imap.host}</strong>, User Name <strong className="font-mono">{info.username}</strong>, Password.</li>
                      <li>Under <strong>Outgoing Mail Server</strong>: Host <strong className="font-mono">{info.smtp.host}</strong>, User Name <strong className="font-mono">{info.username}</strong>, Password → tap <strong>Next</strong> &amp; <strong>Save</strong>.</li>
                    </>
                  )}
                  {deviceGuide === 'outlook' && (
                    <>
                      <li>Open <strong>Outlook</strong> → <strong>File</strong> → <strong>Add Account</strong> → enter <strong className="font-mono">{info.email}</strong> → expand <strong>Advanced options</strong> and tick <strong>Let me set up my account manually</strong>.</li>
                      <li>Choose <strong>IMAP</strong> (recommended) and enter Incoming <strong className="font-mono">{info.imap.host}</strong> port <strong>{info.imap.port}</strong> (<strong>{info.imap.encryption}</strong>).</li>
                      <li>Enter Outgoing <strong className="font-mono">{info.smtp.host}</strong> port <strong>{info.smtp.port}</strong> (<strong>{info.smtp.encryption}</strong>, or port {info.smtp.altPort} STARTTLS).</li>
                      <li>Enter your mailbox password and click <strong>Connect</strong>.</li>
                    </>
                  )}
                  {deviceGuide === 'other' && (
                    <>
                      <li>Open your email client (Thunderbird, Spark, BlueMail, etc.) → <strong>Add Mail Account</strong> → choose <strong>Manual Config / IMAP</strong>.</li>
                      <li>Username: <strong className="font-mono">{info.username}</strong> &bull; Authentication: <strong>Normal Password</strong>.</li>
                      <li>Incoming ({protocolTab.toUpperCase()}): <strong className="font-mono">{incoming?.host}</strong> &bull; Port <strong>{incoming?.port}</strong> &bull; <strong>{incoming?.encryption}</strong>.</li>
                      <li>Outgoing (SMTP): <strong className="font-mono">{info.smtp.host}</strong> &bull; Port <strong>{info.smtp.port}</strong> &bull; <strong>{info.smtp.encryption}</strong>.</li>
                    </>
                  )}
                </ol>
              </div>

              {/* Protocol Status Strip */}
              <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-500" />
                  <span className="font-extrabold text-slate-800 dark:text-slate-100">
                    {info.liveFetched ? 'Live Server Status' : 'Mail Server Status'}
                  </span>
                  {info.planName && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                      {info.planName}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  {[
                    { label: 'IMAP', ok: info.protocols.imap },
                    { label: 'POP3', ok: info.protocols.pop3 },
                    { label: 'SMTP', ok: info.protocols.smtpOut }
                  ].map((p) => (
                    <span
                      key={p.label}
                      className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                        p.ok
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                          : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {p.label}: {p.ok ? 'Enabled' : 'Disabled'}
                    </span>
                  ))}
                </div>
              </div>

              {/* Account Login Credentials Row */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-indigo-500" /> Account Login Credentials
                  </h4>
                  {onOpenResetPassword && info.isHostingerManaged && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenResetPassword();
                      }}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                    >
                      <KeyRound className="w-3 h-3" />
                      Change / Reset Password
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <CopyField
                    label="Username / Email"
                    value={info.username}
                    copied={copiedKey === 'username'}
                    onCopy={() => copyValue(info.username, 'username')}
                  />
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Password</span>
                      <span className="text-slate-700 dark:text-slate-200 font-semibold">Your mailbox password</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Incoming & Outgoing Server Settings */}
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-purple-500" /> Server Settings (Manual Setup)
                  </h4>

                  <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070b14] p-0.5 text-[11px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setProtocolTab('imap')}
                      className={`px-3 py-1 rounded-lg transition ${
                        protocolTab === 'imap'
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      IMAP (Sync All Devices)
                    </button>
                    <button
                      type="button"
                      onClick={() => setProtocolTab('pop3')}
                      className={`px-3 py-1 rounded-lg transition ${
                        protocolTab === 'pop3'
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      POP3
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {/* Incoming */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        Incoming ({incomingLabel})
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                        {incoming?.encryption || 'SSL/TLS'}
                      </span>
                    </div>
                    <CopyField
                      label="Incoming Host"
                      value={incoming?.host || 'imap.hostinger.com'}
                      copied={copiedKey === 'inHost'}
                      onCopy={() => copyValue(incoming?.host || 'imap.hostinger.com', 'inHost')}
                    />
                    <CopyField
                      label="Incoming Port"
                      value={String(incoming?.port || (protocolTab === 'imap' ? 993 : 995))}
                      copied={copiedKey === 'inPort'}
                      onCopy={() => copyValue(String(incoming?.port || (protocolTab === 'imap' ? 993 : 995)), 'inPort')}
                    />
                  </div>

                  {/* Outgoing SMTP */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#070b14] border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-slate-900 dark:text-white">Outgoing (SMTP)</span>
                      <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 text-[10px] font-bold">
                        {info.smtp.encryption} (or {info.smtp.altPort} STARTTLS)
                      </span>
                    </div>
                    <CopyField
                      label="Outgoing Host"
                      value={info.smtp.host}
                      copied={copiedKey === 'outHost'}
                      onCopy={() => copyValue(info.smtp.host, 'outHost')}
                    />
                    <CopyField
                      label="Outgoing Port"
                      value={String(info.smtp.port)}
                      copied={copiedKey === 'outPort'}
                      onCopy={() => copyValue(String(info.smtp.port), 'outPort')}
                    />
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090d16] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-extrabold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const CopyField: React.FC<{ label: string; value: string; copied: boolean; onCopy: () => void }> = ({
  label,
  value,
  copied,
  onCopy
}) => (
  <div className="p-2.5 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200/90 dark:border-slate-800 flex items-center justify-between gap-2">
    <div className="min-w-0">
      <span className="text-[10px] font-bold text-slate-400 uppercase block">{label}</span>
      <strong className="font-mono text-xs text-slate-900 dark:text-white truncate block">{value}</strong>
    </div>
    <button
      type="button"
      onClick={onCopy}
      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 shrink-0 transition"
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  </div>
);
