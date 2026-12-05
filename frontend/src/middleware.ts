import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Subdomain routing for the live deployment (one Next.js app, three hosts):
 *
 * - tpanel.techsolutionor.com          -> main panel (landing, sign in / register, dashboard)
 * - mail.techsolutionor.com            -> webmail only (mail login + inbox)
 * - superadminpanel.techsolutionor.com -> admin console only
 *
 * Localhost / any other host is untouched, so local dev keeps working.
 * API calls (/api/*) and static assets are never redirected — see `config`.
 */

const PANEL_HOST = 'tpanel.techsolutionor.com';
const MAIL_HOST = 'mail.techsolutionor.com';
const ADMIN_HOST = 'superadminpanel.techsolutionor.com';

export function middleware(request: NextRequest) {
  const host = request.headers.get('host')?.split(':')[0] ?? '';
  const { pathname } = request.nextUrl;

  if (host === MAIL_HOST) {
    // Only webmail lives on the mail subdomain.
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/webmail/login', request.url));
    }
    if (!pathname.startsWith('/webmail')) {
      return NextResponse.redirect(new URL('/webmail/login', request.url));
    }
    return NextResponse.next();
  }

  if (host === ADMIN_HOST) {
    // Only the admin console lives on the admin subdomain.
    if (pathname === '/') {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    if (!pathname.startsWith('/admin')) {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
    return NextResponse.next();
  }

  if (host === PANEL_HOST) {
    // Main panel: send the mail + admin sections to their own subdomains.
    if (pathname === '/webmail' || pathname.startsWith('/webmail/')) {
      return NextResponse.redirect(new URL('/webmail/login', `https://${MAIL_HOST}`));
    }
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      return NextResponse.redirect(new URL('/admin', `https://${ADMIN_HOST}`));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Everything except Next internals, API calls and static files.
    '/((?!_next/static|_next/image|api|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)).*)'
  ]
};
