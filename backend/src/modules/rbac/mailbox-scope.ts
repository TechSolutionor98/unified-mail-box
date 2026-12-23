import type { Request } from 'express';
import { prisma } from '../../db';

function denied(message: string, statusCode = 403): never {
  throw Object.assign(new Error(message), { statusCode });
}

/** A mailbox password grants access to that mailbox's messages and credentials. */
export async function authorizeMailboxSession(req: Request, userId: string, mailboxId: string): Promise<void> {
  const account = await prisma.emailAccount.findFirst({ where: { id: mailboxId, userId } });
  if (!account) denied('Mailbox session is no longer valid', 401);
  if (account.loginSuspended || account.status !== 'ACTIVE') {
    denied('Login for this mailbox is suspended or the mailbox is inactive');
  }

  const base = req.baseUrl.toLowerCase();
  const route = req.path.replace(/[/]+$/, '') || '/';
  if (base === '/api/auth') {
    if ((req.method === 'GET' && route === '/me') ||
        (req.method === 'POST' && route === '/logout')) return;
  }

  if (base === '/api/accounts') {
    if (req.method === 'GET' && route === '/') return;
    if (req.method === 'GET' && route === `/${mailboxId}`) return;
    if (req.method === 'POST' && route === `/${mailboxId}/save-password`) return;
  }

  if (base === '/api/hostinger' && req.method === 'GET' &&
      route === `/dns/${account.email.split('@')[1].toLowerCase()}`) return;

  if (base === '/api/emails') {
    if (req.method === 'GET' && route === '/check-recipient') return;
    const accountRoutes = req.method === 'GET'
      ? ['/', '/folder-counts']
      : req.method === 'POST' ? ['/send', '/draft', '/sync'] : [];
    if (accountRoutes.includes(route)) {
      const requestedAccount = req.method === 'GET' ? req.query.accountId : req.body?.accountId;
      if (requestedAccount !== mailboxId) denied('This session can only access its authenticated mailbox');
      return;
    }
    const attachmentRoute = route.match(/^[/]attachments[/]([^/]+)[/]download$/);
    if (attachmentRoute && req.method === 'GET') {
      const attachment = await prisma.attachment.findFirst({
        where: { id: attachmentRoute[1], email: { accountId: mailboxId, account: { userId } } },
        select: { id: true }
      });
      if (!attachment) denied('Attachment not found', 404);
      return;
    }
    const messageRoute = route.match(/^[/]([^/]+)(?:[/](?:folder|star|read))?$/);
    if (messageRoute && ['GET', 'PATCH', 'DELETE'].includes(req.method)) {
      const message = await prisma.email.findFirst({
        where: { id: messageRoute[1], accountId: mailboxId, account: { userId } },
        select: { id: true }
      });
      if (!message) denied('Email not found', 404);
      return;
    }
  }

  denied('This action requires signing in to the account management portal');
}
