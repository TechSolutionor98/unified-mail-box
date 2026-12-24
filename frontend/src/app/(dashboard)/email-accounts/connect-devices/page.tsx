'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { ConnectAppsModal } from '@/components/ConnectAppsModal';
import { ArrowLeft, Smartphone } from 'lucide-react';

/**
 * Connect Devices page for one mailbox — cPanel "Set Up Mail Client"
 * content as a full page instead of a popup.
 * Route: /email-accounts/connect-devices?accountId=...&email=...
 */
export default function ConnectDevicesPage() {
  const router = useRouter();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [email, setEmail] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setAccountId(params.get('accountId'));
    setEmail(params.get('email') || '');
  }, []);

  return (
    <DashboardShell>
      <div className="max-w-4xl mx-auto animate-fade-in">
        <Link
          href="/inbox"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Emails
        </Link>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <Smartphone className="w-6 h-6 text-indigo-500" /> Connect Devices
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Set up <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{email || 'this mailbox'}</span> on
          your phone, Outlook, Thunderbird or any mail app.
        </p>

        <div className="mt-6">
          {accountId ? (
            <ConnectAppsModal
              embedded
              isOpen
              accountId={accountId}
              email={email}
              onClose={() => router.push('/inbox')}
              onOpenResetPassword={() =>
                router.push(`/email-accounts/manage?accountId=${encodeURIComponent(accountId)}`)
              }
            />
          ) : (
            <div className="rounded-3xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400">
              No mailbox selected. Go back to Emails and click Connect Devices on a mailbox.
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
