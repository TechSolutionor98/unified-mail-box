'use client';

import React from 'react';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen w-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#070a13] dark:text-slate-100 flex flex-col transition-colors duration-200">
      {children}
    </div>
  );
}
