import React from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';

interface LogoProps {
  href?: string;
  /** Small text under the wordmark, e.g. "Admin Console". */
  tagline?: string;
  /** Use on dark backgrounds regardless of theme. */
  inverted?: boolean;
  className?: string;
}

export const LogoMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <span
    className={`${className} rounded-xl bg-gradient-to-br from-brand-500 via-brand-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-brand-600/25 shrink-0`}
  >
    <Mail className="w-[55%] h-[55%]" strokeWidth={2.25} />
  </span>
);

export const Logo: React.FC<LogoProps> = ({ href = '/', tagline, inverted = false, className = '' }) => {
  const content = (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="leading-tight">
        <span className={`block text-[15px] font-semibold tracking-tight ${inverted ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
          Unified Mail
        </span>
        {tagline && (
          <span className={`block text-[11px] font-medium ${inverted ? 'text-white/60' : 'text-slate-500 dark:text-slate-400'}`}>{tagline}</span>
        )}
      </span>
    </span>
  );

  return href ? (
    <Link href={href} className="rounded-xl" aria-label="Unified Mail home">
      {content}
    </Link>
  ) : (
    content
  );
};
