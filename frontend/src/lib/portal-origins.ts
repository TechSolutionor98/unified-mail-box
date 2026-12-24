// Live deployment splits origins: admin on superadminpanel.*, client
// portal on tpanel.*. localStorage (where the session token lives) is
// per-origin, so Login-as / Back-to-Admin must hop origins explicitly.
// Env wins; the known live hosts are the fallback so it works even if
// the NEXT_PUBLIC_* values were not set at build time. Localhost and
// any other host stay same-origin (local dev unchanged).
const PANEL_HOST = 'tpanel.techsolutionor.com';
const ADMIN_HOST = 'superadminpanel.techsolutionor.com';

const clean = (v?: string) => (v ? v.replace(/\/$/, '') : '');

export function clientPortalOrigin(): string {
  const fromEnv = clean(process.env.NEXT_PUBLIC_CLIENT_URL);
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location.hostname === ADMIN_HOST) {
    return `https://${PANEL_HOST}`;
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function adminPortalOrigin(): string {
  const fromEnv = clean(process.env.NEXT_PUBLIC_ADMIN_URL);
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location.hostname === PANEL_HOST) {
    return `https://${ADMIN_HOST}`;
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
}

export const isCrossOrigin = (origin: string) =>
  typeof window !== 'undefined' && Boolean(origin) && origin !== window.location.origin;
