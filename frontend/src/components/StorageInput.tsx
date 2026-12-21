'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export type StorageUnit = 'KB' | 'MB' | 'GB' | 'TB';

export const STORAGE_UNITS: StorageUnit[] = ['KB', 'MB', 'GB', 'TB'];

export const STORAGE_MULTIPLIERS: Record<StorageUnit, number> = {
  KB: 1024,
  MB: 1024 * 1024,
  GB: 1024 * 1024 * 1024,
  TB: 1024 * 1024 * 1024 * 1024
};

/** Pick the largest unit where the value is >= 1 (GB preferred for 0). */
export function bestStorageUnit(bytes: number): { amount: number; unit: StorageUnit } {
  if (!bytes || bytes <= 0) return { amount: 0, unit: 'GB' };
  for (const unit of ['TB', 'GB', 'MB', 'KB'] as StorageUnit[]) {
    const amount = bytes / STORAGE_MULTIPLIERS[unit];
    if (amount >= 1) return { amount: Number(amount.toFixed(3)), unit };
  }
  return { amount: bytes / STORAGE_MULTIPLIERS.KB, unit: 'KB' };
}

/** Human storage label: 500 MB, 50 GB, 1.5 TB, 512 KB. */
export function formatStorage(bytes?: number | string | null): string {
  const num = Number(bytes || 0);
  if (!num) return '0 GB';
  const { amount, unit } = bestStorageUnit(num);
  const text = Number.isInteger(amount) ? String(amount) : String(Number(amount.toFixed(2)));
  return `${text} ${unit}`;
}

interface StorageInputProps {
  /** Current value in bytes. */
  valueBytes: number;
  onChangeBytes: (bytes: number) => void;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  /** Smallest allowed amount in the chosen unit (default 0). */
  min?: number;
}

/**
 * Number input + downward KB/MB/GB/TB unit picker. Value in/out is bytes
 * (1024-based, consistent with the rest of the platform).
 */
export function StorageInput({
  valueBytes,
  onChangeBytes,
  className = '',
  inputClassName = '',
  disabled = false,
  min = 0
}: StorageInputProps) {
  const initial = bestStorageUnit(valueBytes);
  const [amount, setAmount] = useState<string>(String(initial.amount));
  const [unit, setUnit] = useState<StorageUnit>(initial.unit);
  const [open, setOpen] = useState(false);
  const lastSent = useRef<number>(valueBytes);

  // Sync when the parent changes the value externally (preset buttons, load).
  useEffect(() => {
    if (valueBytes !== lastSent.current) {
      const next = bestStorageUnit(valueBytes);
      setAmount(String(next.amount));
      setUnit(next.unit);
      lastSent.current = valueBytes;
    }
  }, [valueBytes]);

  const emit = (nextAmount: string, nextUnit: StorageUnit) => {
    const parsed = Number(nextAmount);
    const bytes = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * STORAGE_MULTIPLIERS[nextUnit]) : 0;
    lastSent.current = bytes;
    onChangeBytes(bytes);
  };

  return (
    <div className={`flex items-stretch gap-2 ${className}`}>
      <input
        type="number"
        min={min}
        step="any"
        value={amount}
        disabled={disabled}
        onChange={(e) => {
          setAmount(e.target.value);
          emit(e.target.value, unit);
        }}
        className={
          inputClassName ||
          'w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-400 disabled:opacity-50'
        }
      />
      <div className="relative shrink-0">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="h-full px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-indigo-300 transition disabled:opacity-50"
        >
          {unit}
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="animate-pop absolute right-0 top-full mt-1.5 z-50 w-24 rounded-xl bg-white dark:bg-[#0c121e] border border-slate-200 dark:border-slate-800 shadow-2xl p-1">
              {STORAGE_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setUnit(u);
                    setOpen(false);
                    emit(amount, u);
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-left text-xs font-extrabold transition ${
                    u === unit
                      ? 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
