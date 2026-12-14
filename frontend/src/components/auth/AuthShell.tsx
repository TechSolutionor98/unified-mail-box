'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import Ambient3D from '@/components/Ambient3D';

export type AuthVariant = 'client' | 'webmail' | 'admin';

const PANEL_COPY: Record<AuthVariant, { title: string; points: string[] }> = {
  client: {
    title: 'Business email on your own domain.',
    points: [
      'Create mailboxes like you@yourcompany.com',
      'Split your storage across mailboxes as you like',
      'We handle the mail server setup for you'
    ]
  },
  webmail: {
    title: 'Your inbox, anywhere.',
    points: ['Read, write and organise mail in the browser', 'Inbox, sent, archive and trash folders', 'Works with your phone and desktop apps too']
  },
  admin: {
    title: 'Administration console.',
    points: ['Review domain and mailbox requests', 'Assign domains and storage to clients', 'Manage mailboxes on the mail server']
  }
};

interface AuthShellProps {
  variant: AuthVariant;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Extra links in the top bar (right side, before the theme toggle). */
  topLinks?: React.ReactNode;
}

export const AuthShell: React.FC<AuthShellProps> = ({ variant, icon: Icon, eyebrow, title, subtitle, children, footer, topLinks }) => {
  const copy = PANEL_COPY[variant];

  return (
    <div className="animate-page-fade min-h-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] bg-slate-50 dark:bg-[#070a13]">
      {/* Brand panel (large screens) */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[#0b1020] text-white p-10">
        <div className="absolute inset-0 bg-grid opacity-60 pointer-events-none" />
        <Ambient3D />
        <div className="absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full bg-brand-600/30 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-40 right-[-120px] w-[460px] h-[460px] rounded-full bg-violet-600/20 blur-3xl pointer-events-none" />

        <div className="relative">
          <Logo inverted tagline={variant === 'admin' ? 'Admin Console' : variant === 'webmail' ? 'Webmail' : 'Client Portal'} />
        </div>

        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">{copy.title}</h2>
          <ul className="mt-6 space-y-3">
            {copy.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-white/80">
                <CheckCircle2 className="w-5 h-5 text-brand-300 shrink-0 mt-0.5" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} Unified Mail</p>
      </aside>

      {/* Form column */}
      <main className="relative flex flex-col min-h-screen ambient-mesh">
        <div className="flex items-center justify-between px-5 sm:px-8 h-16">
          <div className="lg:hidden">
            <Logo />
          </div>
          <Link href="/" className="hidden lg:inline-flex btn-ghost px-3 py-2 text-[13px]">
            <ArrowLeft className="w-4 h-4" /> Back to home
          </Link>
          <div className="flex items-center gap-2">
            {topLinks}
            <ThemeToggle />
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center px-5 sm:px-8 py-6">
          <div className="w-full max-w-[400px] animate-fade-up">
            <div className="w-11 h-11 rounded-xl bg-brand-50 dark:bg-brand-500/10 border border-brand-100 dark:border-brand-500/20 text-brand-600 dark:text-brand-300 flex items-center justify-center mb-5">
              <Icon className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">{eyebrow}</p>
            <h1 className="mt-1.5 text-2xl sm:text-[28px] font-semibold text-slate-900 dark:text-white">{title}</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{subtitle}</p>

            <div className="mt-6">{children}</div>

            {footer && <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800/80 text-sm">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
};
