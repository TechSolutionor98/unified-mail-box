'use client';

import React, { useId, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, type LucideIcon } from 'lucide-react';

interface TextFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  icon?: LucideIcon;
  hint?: string;
}

export const TextField: React.FC<TextFieldProps> = ({ label, icon: Icon, hint, className = '', ...props }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />}
        <input id={id} className={`input ${Icon ? 'pl-10' : ''} ${className}`} {...props} />
      </div>
      {hint && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
};

export const PasswordField: React.FC<Omit<TextFieldProps, 'type'>> = ({ label, icon: Icon, hint, className = '', ...props }) => {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="relative">
        {Icon && <Icon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />}
        <input id={id} type={visible ? 'text' : 'password'} className={`input pr-11 ${Icon ? 'pl-10' : ''} ${className}`} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {hint && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
};

export const FormAlert: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <div
      role="alert"
      className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-300 text-sm flex items-start gap-2.5 animate-in"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
      <span className="leading-relaxed">{message}</span>
    </div>
  ) : null;

export const SubmitButton: React.FC<{ loading: boolean; loadingText: string; children: React.ReactNode }> = ({
  loading,
  loadingText,
  children
}) => (
  <button type="submit" disabled={loading} className="btn-primary w-full py-3">
    {loading ? (
      <>
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>{loadingText}</span>
      </>
    ) : (
      <>
        <span>{children}</span>
        <ArrowRight className="w-4 h-4" />
      </>
    )}
  </button>
);
