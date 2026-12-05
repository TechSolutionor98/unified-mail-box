'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, Loader2, HelpCircle } from 'lucide-react';
import { api } from '@/lib/api';

export type RecipientStatus = 'internal' | 'valid' | 'no-mx' | 'invalid' | 'unknown';

export interface RecipientResult {
  email: string;
  status: RecipientStatus;
  message: string;
}

const LOOKS_COMPLETE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STATUS_UI: Record<RecipientStatus, { icon: React.ReactNode; classes: string }> = {
  internal: {
    icon: <Info className="w-3.5 h-3.5 shrink-0 text-indigo-400" />,
    classes: 'bg-indigo-500/10 border-indigo-500/25 text-indigo-300'
  },
  valid: {
    icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />,
    classes: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
  },
  'no-mx': {
    icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />,
    classes: 'bg-amber-500/10 border-amber-500/25 text-amber-300'
  },
  invalid: {
    icon: <XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />,
    classes: 'bg-red-500/10 border-red-500/25 text-red-300'
  },
  unknown: {
    icon: <HelpCircle className="w-3.5 h-3.5 shrink-0 text-slate-400" />,
    classes: 'bg-slate-500/10 border-slate-500/25 text-slate-300'
  }
};

/**
 * Shows, under the compose To field, whether each typed recipient email
 * exists / can receive mail. Checks run debounced against
 * GET /api/emails/check-recipient (own mailbox, then the domain's MX
 * records). Only complete-looking addresses are checked; partial input
 * shows nothing.
 */
export const RecipientCheck: React.FC<{ emails: string[] }> = ({ emails }) => {
  const [results, setResults] = useState<Record<string, RecipientResult>>({});
  const [checking, setChecking] = useState<string[]>([]);
  const cacheRef = useRef<Record<string, RecipientResult>>({});

  useEffect(() => {
    const targets = [...new Set(emails.map((e) => e.trim().toLowerCase()))].filter((e) =>
      LOOKS_COMPLETE.test(e)
    );

    // Drop results for addresses no longer typed.
    setResults((prev) => {
      const next: Record<string, RecipientResult> = {};
      targets.forEach((t) => {
        if (prev[t]) next[t] = prev[t];
      });
      return next;
    });

    const toCheck = targets.filter((t) => !cacheRef.current[t]);
    if (toCheck.length === 0) {
      setChecking([]);
      return;
    }

    setChecking(toCheck);
    const timer = setTimeout(async () => {
      const settled = await Promise.all(
        toCheck.map(async (email) => {
          try {
            const res = await api.get(`/emails/check-recipient?email=${encodeURIComponent(email)}`);
            return res.data?.data as RecipientResult | undefined;
          } catch {
            return { email, status: 'unknown' as RecipientStatus, message: 'Could not verify this email right now.' };
          }
        })
      );
      setChecking((prev) => prev.filter((e) => !toCheck.includes(e)));
      setResults((prev) => {
        const next = { ...prev };
        settled.forEach((r) => {
          if (r) {
            next[r.email] = r;
            cacheRef.current[r.email] = r;
          }
        });
        return next;
      });
    }, 600);

    return () => clearTimeout(timer);
  }, [emails.join(',')]);

  const visible = [...new Set(emails.map((e) => e.trim().toLowerCase()))].filter((e) =>
    LOOKS_COMPLETE.test(e)
  );
  if (visible.length === 0) return null;

  return (
    <div className="space-y-1.5 pt-1">
      {visible.map((email) => {
        const result = results[email];
        if (checking.includes(email) || !result) {
          return (
            <div
              key={email}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2"
            >
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
              <span className="truncate">
                Checking <span className="font-mono font-medium">{email}</span>...
              </span>
            </div>
          );
        }
        const ui = STATUS_UI[result.status];
        return (
          <div
            key={email}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-start gap-2 ${ui.classes}`}
          >
            <span className="mt-px">{ui.icon}</span>
            <span className="leading-relaxed">
              <span className="font-mono font-medium">{result.email}</span> — {result.message}
            </span>
          </div>
        );
      })}
    </div>
  );
};
