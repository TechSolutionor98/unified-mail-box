'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Download,
  ChevronDown,
  Send,
  Mail
} from 'lucide-react';
import { api } from '@/lib/api';

interface ConnectAppsModalProps {
  isOpen: boolean;
  accountId: string | null;
  email: string;
  onClose: () => void;
  onOpenResetPassword?: () => void;
  embedded?: boolean;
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

const escXml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const downloadFile = (filename: string, content: string, type: string) => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

const domainOf = (email: string) => email.split('@')[1] || 'mail';
const fileBase = (info: ConnectionInfo) => info.email.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

/** iOS / iPadOS / macOS Mail profile (.mobileconfig). Password is asked on install. */
const iosProfile = (info: ConnectionInfo) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>EmailAccountDescription</key>
      <string>${escXml(info.email)}</string>
      <key>EmailAccountName</key>
      <string>${escXml(info.email)}</string>
      <key>EmailAccountType</key>
      <string>EmailTypeIMAP</string>
      <key>EmailAddress</key>
      <string>${escXml(info.email)}</string>
      <key>IncomingMailServerAuthentication</key>
      <string>EmailAuthPassword</string>
      <key>IncomingMailServerHostName</key>
      <string>${escXml(info.imap.host)}</string>
      <key>IncomingMailServerPortNumber</key>
      <integer>${info.imap.port}</integer>
      <key>IncomingMailServerUseSSL</key>
      <true/>
      <key>IncomingMailServerUsername</key>
      <string>${escXml(info.username)}</string>
      <key>OutgoingMailServerAuthentication</key>
      <string>EmailAuthPassword</string>
      <key>OutgoingMailServerHostName</key>
      <string>${escXml(info.smtp.host)}</string>
      <key>OutgoingMailServerPortNumber</key>
      <integer>${info.smtp.port}</integer>
      <key>OutgoingMailServerUseSSL</key>
      <true/>
      <key>OutgoingMailServerUsername</key>
      <string>${escXml(info.username)}</string>
      <key>OutgoingPasswordSameAsIncomingPassword</key>
      <true/>
      <key>PayloadDescription</key>
      <string>Configures the mail account ${escXml(info.email)}</string>
      <key>PayloadDisplayName</key>
      <string>${escXml(info.email)}</string>
      <key>PayloadIdentifier</key>
      <string>com.unifiedmail.mail.${escXml(fileBase(info))}</string>
      <key>PayloadType</key>
      <string>com.apple.mail.managed</string>
      <key>PayloadUUID</key>
      <string>${crypto.randomUUID ? crypto.randomUUID().toUpperCase() : 'A1B2C3D4-1111-4222-8333-444455556666'}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Mail account setup for ${escXml(info.email)}</string>
  <key>PayloadDisplayName</key>
  <string>${escXml(info.email)} Mail Setup</string>
  <key>PayloadIdentifier</key>
  <string>com.unifiedmail.profile.${escXml(fileBase(info))}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${crypto.randomUUID ? crypto.randomUUID().toUpperCase() : 'B2C3D4E5-2222-4333-8444-555566667777'}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;

/** Thunderbird / KDE KMail autoconfig XML. */
const autoconfigXml = (info: ConnectionInfo) => `<?xml version="1.0" encoding="UTF-8"?>
<clientConfig version="1.1">
  <emailProvider id="${escXml(domainOf(info.email))}">
    <domain>${escXml(domainOf(info.email))}</domain>
    <displayName>${escXml(domainOf(info.email))} Mail</displayName>
    <displayShortName>${escXml(domainOf(info.email))}</displayShortName>
    <incomingServer type="imap">
      <hostname>${escXml(info.imap.host)}</hostname>
      <port>${info.imap.port}</port>
      <socketType>SSL</socketType>
      <username>${escXml(info.username)}</username>
      <authentication>password-cleartext</authentication>
    </incomingServer>
    <incomingServer type="pop3">
      <hostname>${escXml(info.pop3.host)}</hostname>
      <port>${info.pop3.port}</port>
      <socketType>SSL</socketType>
      <username>${escXml(info.username)}</username>
      <authentication>password-cleartext</authentication>
    </incomingServer>
    <outgoingServer type="smtp">
      <hostname>${escXml(info.smtp.host)}</hostname>
      <port>${info.smtp.port}</port>
      <socketType>SSL</socketType>
      <username>${escXml(info.username)}</username>
      <authentication>password-cleartext</authentication>
    </outgoingServer>
  </emailProvider>
</clientConfig>
`;

/** Outlook / Mail for Windows Auto Discovery XML. */
const autodiscoverXml = (info: ConnectionInfo) => `<?xml version="1.0" encoding="utf-8"?>
<Autodiscover xmlns="http://schemas.microsoft.com/exchange/autodiscover/responseschema/2006">
  <Response xmlns="http://schemas.microsoft.com/exchange/autodiscover/outlook/responseschema/2006a">
    <Account>
      <AccountType>email</AccountType>
      <Action>settings</Action>
      <Protocol>
        <Type>IMAP</Type>
        <Server>${escXml(info.imap.host)}</Server>
        <Port>${info.imap.port}</Port>
        <DomainRequired>off</DomainRequired>
        <LoginName>${escXml(info.username)}</LoginName>
        <SPA>off</SPA>
        <SSL>on</SSL>
        <AuthRequired>on</AuthRequired>
      </Protocol>
      <Protocol>
        <Type>POP3</Type>
        <Server>${escXml(info.pop3.host)}</Server>
        <Port>${info.pop3.port}</Port>
        <DomainRequired>off</DomainRequired>
        <LoginName>${escXml(info.username)}</LoginName>
        <SPA>off</SPA>
        <SSL>on</SSL>
        <AuthRequired>on</AuthRequired>
      </Protocol>
      <Protocol>
        <Type>SMTP</Type>
        <Server>${escXml(info.smtp.host)}</Server>
        <Port>${info.smtp.port}</Port>
        <DomainRequired>off</DomainRequired>
        <LoginName>${escXml(info.username)}</LoginName>
        <SPA>off</SPA>
        <SSL>on</SSL>
        <AuthRequired>on</AuthRequired>
        <UsePOPAuth>off</UsePOPAuth>
      </Protocol>
    </Account>
  </Response>
</Autodiscover>
`;

/** Windows Live Mail account registry file (.reg). Password asked on first use. */
const windowsLiveReg = (info: ConnectionInfo, protocol: 'imap' | 'pop3', ssl: boolean) => {
  const incoming = protocol === 'imap' ? info.imap : info.pop3;
  const inPort = ssl ? incoming.port : protocol === 'imap' ? 143 : 110;
  const outPort = ssl ? info.smtp.port : info.smtp.altPort;
  const accountName = `${info.email} (${protocol.toUpperCase()}${ssl ? ' SSL' : ''})`;
  return `Windows Registry Editor Version 5.00

[HKEY_CURRENT_USER\\Software\\Microsoft\\Windows Live Mail\\${accountName}]
"Account Name"="${accountName}"
"SMTP Server"="${info.smtp.host}"
"SMTP Port"=dword:${outPort.toString(16).padStart(8, '0')}
"SMTP Secure Connection"=dword:${ssl ? '00000001' : '00000000'}
"SMTP Display Name"="${info.email.split('@')[0]}"
"SMTP Email Address"="${info.email}"
"SMTP User Name"="${info.username}"
"SMTP Use Sicily"=dword:00000002
"${protocol.toUpperCase()} Server"="${incoming.host}"
"${protocol.toUpperCase()} Port"=dword:${inPort.toString(16).padStart(8, '0')}
"${protocol.toUpperCase()} Secure Connection"=dword:${ssl ? '00000001' : '00000000'}
"${protocol.toUpperCase()} User Name"="${info.username}"
"${protocol.toUpperCase()} Use Sicily"=dword:00000002
`;
};

export const ConnectAppsModal: React.FC<ConnectAppsModalProps> = ({
  isOpen,
  accountId,
  email,
  onClose,
  onOpenResetPassword,
  embedded = false
}) => {
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showNonSsl, setShowNonSsl] = useState(false);
  const [sendTo, setSendTo] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen || !accountId) return;
    setLoading(true);
    setError(null);
    setShowNonSsl(false);
    setSendResult(null);
    api
      .get(`/accounts/${accountId}/connection-info`)
      .then((res) => {
        if (res.data?.success) setInfo(res.data.data);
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

  const displayEmail = info?.email || email;

  const sendInstructions = async () => {
    if (!accountId || !sendTo.trim()) return;
    setSending(true);
    setSendResult(null);
    try {
      const res = await api.post(`/accounts/${accountId}/send-config-email`, { to: sendTo.trim() });
      setSendResult({ ok: true, text: res.data?.message || `Setup instructions sent to ${sendTo.trim()}` });
    } catch (err: any) {
      setSendResult({ ok: false, text: err?.response?.data?.error || 'Could not send the setup instructions email.' });
    } finally {
      setSending(false);
    }
  };

  const scriptRows: { app: string; links: { label: string; run: () => void; disabled?: boolean; note?: string }[] }[] = info
    ? [
        {
          app: 'Mail for Windows 10',
          links: [
            {
              label: 'Auto Discovery',
              run: () => downloadFile(`${fileBase(info)}-autodiscover.xml`, autodiscoverXml(info), 'application/xml')
            }
          ]
        },
        {
          app: 'Microsoft Outlook 2010 for Windows',
          links: [
            {
              label: 'Auto Discovery',
              run: () => downloadFile(`${fileBase(info)}-autodiscover.xml`, autodiscoverXml(info), 'application/xml')
            }
          ]
        },
        {
          app: 'Windows Live Mail',
          links: [
            {
              label: 'IMAP over SSL/TLS',
              disabled: !info.protocols.imap,
              note: info.protocols.imap ? undefined : 'IMAP disabled',
              run: () => downloadFile(`${fileBase(info)}-imap-ssl.reg`, windowsLiveReg(info, 'imap', true), 'text/plain')
            },
            {
              label: 'POP3 over SSL/TLS',
              disabled: !info.protocols.pop3,
              note: info.protocols.pop3 ? undefined : 'POP3 disabled',
              run: () => downloadFile(`${fileBase(info)}-pop3-ssl.reg`, windowsLiveReg(info, 'pop3', true), 'text/plain')
            },
            {
              label: 'IMAP',
              disabled: !info.protocols.imap,
              run: () => downloadFile(`${fileBase(info)}-imap.reg`, windowsLiveReg(info, 'imap', false), 'text/plain')
            },
            {
              label: 'POP3',
              disabled: !info.protocols.pop3,
              run: () => downloadFile(`${fileBase(info)}-pop3.reg`, windowsLiveReg(info, 'pop3', false), 'text/plain')
            }
          ]
        },
        {
          app: 'iOS for iPhone/iPad/iPod and MacOS Mail.app',
          links: [
            {
              label: 'IMAP over SSL/TLS',
              disabled: !info.protocols.imap,
              note: info.protocols.imap ? undefined : 'IMAP disabled',
              run: () => downloadFile(`${fileBase(info)}.mobileconfig`, iosProfile(info), 'application/x-apple-aspen-config')
            },
            {
              label: 'IMAP',
              disabled: !info.protocols.imap,
              run: () => downloadFile(`${fileBase(info)}.mobileconfig`, iosProfile(info), 'application/x-apple-aspen-config')
            }
          ]
        },
        {
          app: 'Mozilla Thunderbird',
          links: [
            {
              label: 'Auto Config',
              run: () => downloadFile(`${fileBase(info)}-autoconfig.xml`, autoconfigXml(info), 'application/xml')
            }
          ]
        },
        {
          app: 'KDE Kmail',
          links: [
            {
              label: 'Auto Config',
              run: () => downloadFile(`${fileBase(info)}-autoconfig.xml`, autoconfigXml(info), 'application/xml')
            }
          ]
        }
      ]
    : [];

  return (
    <div
      className={embedded ? '' : 'fixed inset-0 z-50 bg-slate-950/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150'}
      onClick={embedded ? undefined : onClose}
    >
      <div
        className={embedded ? 'w-full bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden flex flex-col' : 'w-full max-w-3xl bg-white dark:bg-[#070a13] border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white break-words">
              Set Up Mail Client for &ldquo;{displayEmail}&rdquo;
            </h3>
            {info && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {[
                  { label: 'IMAP', ok: info.protocols.imap },
                  { label: 'POP3', ok: info.protocols.pop3 },
                  { label: 'SMTP', ok: info.protocols.smtpOut }
                ].map((p) => (
                  <span
                    key={p.label}
                    className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border text-[11px] font-bold ${
                      p.ok
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                        : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {p.label}: {p.ok ? 'Enabled' : 'Disabled'}
                  </span>
                ))}
                {onOpenResetPassword && info.isHostingerManaged && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenResetPassword();
                    }}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 ml-1"
                  >
                    <KeyRound className="w-3 h-3" /> Change / Reset Password
                  </button>
                )}
              </div>
            )}
          </div>
          {!embedded && (
            <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition shrink-0" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* BODY */}
        <div className={`px-6 py-5 space-y-6 text-sm text-slate-700 dark:text-slate-300 ${embedded ? '' : 'overflow-y-auto'}`}>
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="p-10 text-center space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
              <p className="text-xs font-bold text-slate-500">Fetching live connection settings...</p>
            </div>
          ) : info ? (
            <>
              <p className="leading-relaxed">
                When you access an email account through a desktop email application such as
                &ldquo;Microsoft Outlook&rdquo; for Windows, the email application will require specific
                information about your email account. You can use the auto-configure options below to
                attempt to automatically configure your email application. If the available options are
                not compatible with your application, you will need to use the{' '}
                <strong className="text-slate-900 dark:text-white">Manual Settings</strong> information.
              </p>

              {/* AUTO CONFIG SCRIPTS */}
              <section className="space-y-2">
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Mail Client Automatic Configuration Scripts
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Listed below are the available mail client automatic configuration scripts. Select the
                  script for your mail client and operating system. Each link downloads a real
                  configuration file for this mailbox (your password is never included — the mail app
                  will ask for it).
                </p>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-[13px] min-w-[520px]">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c121e]">
                        <th className="py-2.5 px-4 font-extrabold text-slate-900 dark:text-white">Application</th>
                        <th className="py-2.5 px-4 font-extrabold text-slate-900 dark:text-white">Protocols</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {scriptRows.map((row) => (
                        <tr key={row.app}>
                          <td className="py-2.5 px-4 font-semibold text-slate-800 dark:text-slate-100">{row.app}</td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              {row.links.map((link) =>
                                link.disabled ? (
                                  <span key={link.label} className="text-slate-400 line-through" title={link.note || 'Disabled'}>
                                    {link.label}
                                    {link.note ? <span className="no-underline text-[11px]"> ({link.note})</span> : null}
                                  </span>
                                ) : (
                                  <button
                                    key={link.label}
                                    type="button"
                                    onClick={link.run}
                                    className="text-sky-600 dark:text-sky-400 font-bold hover:underline inline-flex items-center gap-1"
                                  >
                                    <Download className="w-3 h-3" /> {link.label}
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* MANUAL SETTINGS */}
              <section className="space-y-3">
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">Mail Client Manual Settings</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  If you do not see an auto-configuration script for your client in the list above, you can
                  manually configure your mail client using the settings below. We recommend that you use
                  IMAP and SMTP for your email account.
                </p>

                <div className="max-w-md rounded-xl border border-sky-300 dark:border-sky-500/40 overflow-hidden">
                  <div className="bg-sky-600 text-white text-xs font-extrabold px-3.5 py-2">
                    Secure SSL/TLS Settings (Recommended)
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-[13px] bg-white dark:bg-[#0c121e]">
                    <SettingRow label="Username:">
                      <CopyValue value={info.username} copied={copiedKey === 'username'} onCopy={() => copyValue(info.username, 'username')} />
                    </SettingRow>
                    <SettingRow label="Password:">
                      <span className="italic text-slate-500">Use the email account&apos;s password.</span>
                    </SettingRow>
                    <SettingRow label="Incoming Server:">
                      <CopyValue value={info.imap.host} copied={copiedKey === 'inHost'} onCopy={() => copyValue(info.imap.host, 'inHost')} />
                      <span className="block text-xs text-slate-500 mt-0.5">
                        IMAP Port: <strong>{info.imap.port}</strong>
                        {!info.protocols.imap && <span className="text-red-600 font-bold"> (IMAP disabled)</span>}
                        {'  '}POP3 Port: <strong>{info.pop3.port}</strong>
                        {!info.protocols.pop3 && <span className="text-red-600 font-bold"> (POP3 disabled)</span>}
                      </span>
                    </SettingRow>
                    <SettingRow label="Outgoing Server:">
                      <CopyValue value={info.smtp.host} copied={copiedKey === 'outHost'} onCopy={() => copyValue(info.smtp.host, 'outHost')} />
                      <span className="block text-xs text-slate-500 mt-0.5">
                        SMTP Port: <strong>{info.smtp.port}</strong> (or {info.smtp.altPort} STARTTLS)
                      </span>
                    </SettingRow>
                    <p className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      IMAP, POP3, and SMTP require authentication.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowNonSsl((v) => !v)}
                  className="text-sky-600 dark:text-sky-400 text-xs font-bold hover:underline inline-flex items-center gap-1"
                >
                  {showNonSsl ? 'Hide Non SSL/TLS Settings' : 'Show Non SSL/TLS Settings'}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showNonSsl ? 'rotate-180' : ''}`} />
                </button>

                {showNonSsl && (
                  <div className="max-w-md rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden animate-in fade-in duration-150">
                    <div className="bg-slate-500 text-white text-xs font-extrabold px-3.5 py-2">Non SSL/TLS Settings</div>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-[13px] bg-white dark:bg-[#0c121e]">
                      <SettingRow label="Username:">
                        <CopyValue value={info.username} copied={copiedKey === 'username2'} onCopy={() => copyValue(info.username, 'username2')} />
                      </SettingRow>
                      <SettingRow label="Password:">
                        <span className="italic text-slate-500">Use the email account&apos;s password.</span>
                      </SettingRow>
                      <SettingRow label="Incoming Server:">
                        <CopyValue value={info.imap.host} copied={copiedKey === 'inHost2'} onCopy={() => copyValue(info.imap.host, 'inHost2')} />
                        <span className="block text-xs text-slate-500 mt-0.5">
                          IMAP Port: <strong>143</strong>
                          {!info.protocols.imap && <span className="text-red-600 font-bold"> (IMAP disabled)</span>}
                          {'  '}POP3 Port: <strong>110</strong>
                          {!info.protocols.pop3 && <span className="text-red-600 font-bold"> (POP3 disabled)</span>}
                        </span>
                      </SettingRow>
                      <SettingRow label="Outgoing Server:">
                        <CopyValue value={info.smtp.host} copied={copiedKey === 'outHost2'} onCopy={() => copyValue(info.smtp.host, 'outHost2')} />
                        <span className="block text-xs text-slate-500 mt-0.5">
                          SMTP Port: <strong>{info.smtp.altPort}</strong> (STARTTLS, or 25)
                        </span>
                      </SettingRow>
                      <p className="px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        IMAP, POP3, and SMTP require authentication.
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* EMAIL INSTRUCTIONS */}
              <section className="space-y-2.5">
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">Email Instructions</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Send configuration information for &ldquo;{info.email}&rdquo; to the following email address:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={sendTo}
                      onChange={(e) => setSendTo(e.target.value)}
                      placeholder="Email"
                      className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c121e] text-sm text-slate-900 dark:text-white w-64 max-w-full outline-none focus:ring-2 focus:ring-sky-500/40"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={sendInstructions}
                    disabled={sending || !sendTo.trim()}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition"
                  >
                    {sending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Send
                  </button>
                </div>
                {sendResult && (
                  <p className={`text-xs font-bold ${sendResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {sendResult.text}
                  </p>
                )}

                <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 pt-1">
                  <p className="font-extrabold text-slate-700 dark:text-slate-200">Notes:</p>
                  <ul className="list-disc list-inside space-y-1 leading-relaxed">
                    <li>
                      IMAP email access coordinates between the server and your mail application. Messages
                      that have been read/deleted/replied to will show up as such, both on the server and in
                      the mail application.
                    </li>
                    <li>
                      POP3 does not coordinate with the server. Messages marked as read/deleted/replied to in
                      the mail application will not show up as such on the server. This means that future mail
                      downloads with POP3 will show all messages as unread.
                    </li>
                    <li>Outgoing mail is sent using SMTP.</li>
                    <li>
                      We recommend using POP3 over SSL/TLS or IMAP over SSL/TLS since they provide increased
                      security for your interactions with the remote mail server.
                    </li>
                  </ul>
                </div>
              </section>
            </>
          ) : null}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-extrabold transition"
          >
            {embedded ? 'Back to Emails' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

const SettingRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[130px_1fr] gap-2 px-3.5 py-2.5">
    <span className="font-semibold text-slate-600 dark:text-slate-300">{label}</span>
    <span className="min-w-0">{children}</span>
  </div>
);

const CopyValue: React.FC<{ value: string; copied: boolean; onCopy: () => void }> = ({ value, copied, onCopy }) => (
  <span className="inline-flex items-center gap-1.5 max-w-full">
    <strong className="font-mono text-[13px] text-slate-900 dark:text-white break-all">{value}</strong>
    <button
      type="button"
      onClick={onCopy}
      className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition shrink-0"
      aria-label={`Copy ${value}`}
      title="Copy"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  </span>
);
