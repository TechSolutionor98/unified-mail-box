'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { adminPortalOrigin } from '@/lib/portal-origins';

/**
 * Landing page for the cross-domain Login-as handoff. The admin clicks
 * Login as Business on superadminpanel.*, the browser is sent here on
 * tpanel.* with a 60s single-use code, and this page exchanges it for
 * the business panel session — stored in THIS origin's localStorage,
 * which is the whole point (localStorage does not cross subdomains).
 * Locally (single origin) the same flow runs on localhost.
 */
export default function ImpersonatePage() {
  const { startImpersonation } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = new URLSearchParams(window.location.search).get('code') || '';
    if (!code) {
      setError('This login link is invalid. Go back to Admin and click Login as Business again.');
      return;
    }
    // Remove the code from the address bar/history immediately.
    window.history.replaceState(null, '', '/impersonate');
    api
      .post('/auth/impersonation/exchange', { code })
      .then((res) => {
        const { token, user } = res.data.data;
        // Same-origin (local): backs up the admin session for Back to
        // Admin. Cross-origin: the admin session stays untouched on the
        // admin origin; any existing portal session here is backed up
        // so Back to Admin can restore it.
        const existingToken = localStorage.getItem('token');
        const existingUser = localStorage.getItem('user');
        let existingRole = '';
        try {
          existingRole = existingUser ? JSON.parse(existingUser)?.role || '' : '';
        } catch {
          existingRole = '';
        }
        if (existingToken && existingRole && existingRole !== 'SUPER_ADMIN' && existingRole !== 'ADMIN') {
          localStorage.setItem('portal_token_backup', existingToken);
          if (existingUser) localStorage.setItem('portal_user_backup', existingUser);
        }
        startImpersonation(token, user);
        window.location.href = '/dashboard';
      })
      .catch((err: any) => {
        setError(
          err.response?.data?.error ||
            'Could not enter the business panel. Go back to Admin and click Login as Business again.'
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070b14] px-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0b1120] border border-slate-200 dark:border-slate-800 shadow-xl p-8 text-center">
        {error ? (
          <>
            <AlertCircle className="w-10 h-10 mx-auto text-red-500" />
            <h1 className="mt-4 text-lg font-extrabold text-slate-900 dark:text-white">Could not enter the business panel</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{error}</p>
            <a
              href={`${adminPortalOrigin()}/admin?tab=businesses`}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-extrabold"
            >
              <ShieldCheck className="w-4 h-4" /> Back to Admin
            </a>
          </>
        ) : (
          <>
            <Loader2 className="w-10 h-10 mx-auto text-indigo-600 animate-spin" />
            <h1 className="mt-4 text-lg font-extrabold text-slate-900 dark:text-white">Entering business panel…</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">One moment, signing you in as the business.</p>
          </>
        )}
      </div>
    </div>
  );
}
