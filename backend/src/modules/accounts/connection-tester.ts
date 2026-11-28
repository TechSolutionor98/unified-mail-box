import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import type { ConnectImapSmtpInput } from '../../types';

export interface ConnectionTestResult {
  success: boolean;
  imap: {
    success: boolean;
    error?: string;
  };
  smtp: {
    success: boolean;
    error?: string;
  };
  message: string;
}

export class ConnectionTester {
  /**
   * Clean and normalize username and password (e.g. strip whitespace and 16-char Google App Password spaces)
   */
  public static normalizeAuth(host: string, user: string, pass: string): { user: string; pass: string } {
    const cleanUser = user.trim();
    let cleanPass = pass.trim();
    if (host.toLowerCase().includes('gmail.com')) {
      const stripped = cleanPass.replace(/\s+/g, '');
      if (stripped.length === 16) {
        cleanPass = stripped;
      }
    }
    return { user: cleanUser, pass: cleanPass };
  }

  /**
   * Probe IMAP server with TLS handshake and authentication.
   */
  public static async testImap(config: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
  }): Promise<{ success: boolean; error?: string }> {
    const auth = this.normalizeAuth(config.host, config.user, config.pass);

    const client = new ImapFlow({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: auth.user,
        pass: auth.pass
      },
      tls: {
        rejectUnauthorized: false
      },
      logger: false,
      clientInfo: {
        name: 'UnifiedEmailHub',
        version: '1.0.0'
      }
    });

    try {
      await client.connect();
      await client.logout();
      return { success: true };
    } catch (err: any) {
      console.error('[IMAP Probe Error]', {
        message: err.message,
        response: err.response,
        responseText: err.responseText,
        authenticationFailed: err.authenticationFailed,
        code: err.code
      });

      let message = err.message || 'Failed to connect to IMAP server';
      if (err.authenticationFailed) {
        if (config.host.toLowerCase().includes('gmail.com')) {
          const detail = err.responseText || err.response || err.message;
          message = `Gmail IMAP authentication failed: Invalid username or App Password. (Google response: ${detail})`;
        } else {
          message = 'IMAP Authentication failed: Invalid username or password/app-password';
        }
      } else if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || (err.message && err.message.includes('ENOTFOUND'))) {
        message = `Unable to reach IMAP host '${config.host}' on port ${config.port}. If your domain email is hosted on Hostinger (imap.hostinger.com) or Spaceship (mail.spacemail.com), please select your provider preset above.`;
      } else if (err.code === 'ETIMEDOUT') {
        message = `Connection to IMAP host '${config.host}:${config.port}' timed out`;
      }
      return { success: false, error: message };
    }
  }

  /**
   * Probe SMTP server with handshake and authentication.
   */
  public static async testSmtp(config: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
  }): Promise<{ success: boolean; error?: string }> {
    const auth = this.normalizeAuth(config.host, config.user, config.pass);

    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: auth.user,
        pass: auth.pass
      },
      tls: {
        rejectUnauthorized: false
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000
    });

    try {
      await transporter.verify();
      return { success: true };
    } catch (err: any) {
      console.error('[SMTP Probe Error]', {
        message: err.message,
        response: err.response,
        responseCode: err.responseCode,
        code: err.code
      });

      let message = err.message || 'Failed to connect to SMTP server';
      if (err.responseCode === 535 || err.code === 'EAUTH') {
        if (config.host.toLowerCase().includes('gmail.com')) {
          const detail = err.response || err.message;
          message = `Gmail SMTP authentication failed: Invalid username or App Password. (Google response: ${detail})`;
        } else {
          message = 'SMTP Authentication failed: Invalid username or password/app-password';
        }
      } else if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || (err.message && err.message.includes('ENOTFOUND'))) {
        message = `Unable to reach SMTP host '${config.host}' on port ${config.port}. If your domain email is hosted on Hostinger (smtp.hostinger.com) or Spaceship (mail.spacemail.com), please select your provider preset above.`;
      } else if (err.code === 'ETIMEDOUT') {
        message = `Connection to SMTP host '${config.host}:${config.port}' timed out`;
      }
      return { success: false, error: message };
    }
  }

  /**
   * Test both IMAP and SMTP connections.
   * Both must succeed for the account to be valid.
   */
  public static async testFullConnection(input: ConnectImapSmtpInput): Promise<ConnectionTestResult> {
    const imapHost = input.imapHost || '';
    const imapUser = input.imapUser || input.email;
    const imapPass = input.imapPassword || '';
    const smtpHost = input.smtpHost || '';
    const smtpUser = input.smtpUser || imapUser;
    const smtpPass = input.smtpPassword || imapPass;

    const [imapRes, smtpRes] = await Promise.all([
      this.testImap({
        host: imapHost,
        port: input.imapPort,
        secure: input.imapSecure,
        user: imapUser,
        pass: imapPass
      }),
      this.testSmtp({
        host: smtpHost,
        port: input.smtpPort,
        secure: input.smtpSecure,
        user: smtpUser,
        pass: smtpPass
      })
    ]);

    const success = imapRes.success && smtpRes.success;

    let message = 'All email server connections verified successfully!';
    if (!imapRes.success && !smtpRes.success) {
      message = `Both IMAP and SMTP failed: [IMAP: ${imapRes.error}] [SMTP: ${smtpRes.error}]`;
    } else if (!imapRes.success) {
      message = `IMAP connection failed: ${imapRes.error}`;
    } else if (!smtpRes.success) {
      message = `SMTP connection failed: ${smtpRes.error}`;
    }

    return {
      success,
      imap: imapRes,
      smtp: smtpRes,
      message
    };
  }
}
