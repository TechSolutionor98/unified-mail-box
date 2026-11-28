import dns from 'dns';

export interface ProviderPreset {
  name: string;
  provider: 'GMAIL' | 'OUTLOOK' | 'IMAP_SMTP';
  supportsOAuth: boolean;
  imap: {
    host: string;
    port: number;
    secure: boolean;
  };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
  };
}

export const KNOWN_PROVIDER_PRESETS: Record<string, ProviderPreset> = {
  // Google
  'gmail.com': {
    name: 'Google Gmail',
    provider: 'GMAIL',
    supportsOAuth: true,
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true }
  },
  'googlemail.com': {
    name: 'Google Gmail',
    provider: 'GMAIL',
    supportsOAuth: true,
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true }
  },

  // Microsoft
  'outlook.com': {
    name: 'Microsoft Outlook',
    provider: 'OUTLOOK',
    supportsOAuth: true,
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false }
  },
  'hotmail.com': {
    name: 'Microsoft Hotmail',
    provider: 'OUTLOOK',
    supportsOAuth: true,
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false }
  },
  'live.com': {
    name: 'Microsoft Live',
    provider: 'OUTLOOK',
    supportsOAuth: true,
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false }
  },
  'msn.com': {
    name: 'Microsoft MSN',
    provider: 'OUTLOOK',
    supportsOAuth: true,
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false }
  },

  // Yahoo
  'yahoo.com': {
    name: 'Yahoo Mail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true }
  },
  'ymail.com': {
    name: 'Yahoo Mail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true }
  },

  // Apple iCloud
  'icloud.com': {
    name: 'Apple iCloud',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false }
  },
  'me.com': {
    name: 'Apple iCloud',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false }
  },

  // Zoho
  'zoho.com': {
    name: 'Zoho Mail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imappro.zoho.com', port: 993, secure: true },
    smtp: { host: 'smtppro.zoho.com', port: 465, secure: true }
  },

  // Fastmail
  'fastmail.com': {
    name: 'Fastmail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.fastmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.fastmail.com', port: 465, secure: true }
  },

  // GoDaddy
  'secureserver.net': {
    name: 'GoDaddy Workspace',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.secureserver.net', port: 993, secure: true },
    smtp: { host: 'smtpout.secureserver.net', port: 465, secure: true }
  },
  'godaddy.com': {
    name: 'GoDaddy Workspace',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.secureserver.net', port: 993, secure: true },
    smtp: { host: 'smtpout.secureserver.net', port: 465, secure: true }
  },

  // Yandex
  'yandex.com': {
    name: 'Yandex Mail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.yandex.com', port: 993, secure: true },
    smtp: { host: 'smtp.yandex.com', port: 465, secure: true }
  },

  // Hostinger Webmail / Business Email
  'hostinger.com': {
    name: 'Hostinger Email',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.hostinger.com', port: 993, secure: true },
    smtp: { host: 'smtp.hostinger.com', port: 465, secure: true }
  },
  'hostingermail.com': {
    name: 'Hostinger Email',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.hostinger.com', port: 993, secure: true },
    smtp: { host: 'smtp.hostinger.com', port: 465, secure: true }
  },
  'titan.email': {
    name: 'Titan / Hostinger Business Email',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'imap.titan.email', port: 993, secure: true },
    smtp: { host: 'smtp.titan.email', port: 465, secure: true }
  },

  // Spaceship (Spacemail)
  'spacemail.com': {
    name: 'Spaceship Spacemail',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'mail.spacemail.com', port: 993, secure: true },
    smtp: { host: 'mail.spacemail.com', port: 465, secure: true }
  },

  // Namecheap Private Email
  'privateemail.com': {
    name: 'Namecheap Private Email',
    provider: 'IMAP_SMTP',
    supportsOAuth: false,
    imap: { host: 'mail.privateemail.com', port: 993, secure: true },
    smtp: { host: 'mail.privateemail.com', port: 465, secure: true }
  }
};

export class ProviderDetector {
  /**
   * Auto-detect email server settings based on the email address domain.
   */
  public static detect(email: string): {
    detected: boolean;
    domain: string;
    preset?: ProviderPreset;
    fallbackSettings: {
      imap: { host: string; port: number; secure: boolean };
      smtp: { host: string; port: number; secure: boolean };
    };
  } {
    const cleanEmail = email.trim().toLowerCase();
    const domain = cleanEmail.split('@')[1] || '';

    if (domain && KNOWN_PROVIDER_PRESETS[domain]) {
      return {
        detected: true,
        domain,
        preset: KNOWN_PROVIDER_PRESETS[domain],
        fallbackSettings: {
          imap: KNOWN_PROVIDER_PRESETS[domain].imap,
          smtp: KNOWN_PROVIDER_PRESETS[domain].smtp
        }
      };
    }

    // Default heuristic for custom domains (e.g. imap.domain.com and smtp.domain.com)
    return {
      detected: false,
      domain,
      fallbackSettings: {
        imap: {
          host: domain ? `imap.${domain}` : '',
          port: 993,
          secure: true
        },
        smtp: {
          host: domain ? `smtp.${domain}` : '',
          port: 465,
          secure: true
        }
      }
    };
  }

  /**
   * Asynchronous auto-discovery using DNS MX record inspection for custom domains.
   */
  public static async detectWithMx(email: string): Promise<{
    detected: boolean;
    domain: string;
    detectedVia?: 'DOMAIN_PRESET' | 'DNS_MX' | 'HEURISTIC';
    hasDnsRecord?: boolean;
    preset?: ProviderPreset;
    fallbackSettings: {
      imap: { host: string; port: number; secure: boolean };
      smtp: { host: string; port: number; secure: boolean };
    };
  }> {
    const cleanEmail = email.trim().toLowerCase();
    const domain = cleanEmail.split('@')[1] || '';

    // 1. Direct domain match
    if (domain && KNOWN_PROVIDER_PRESETS[domain]) {
      return {
        detected: true,
        domain,
        detectedVia: 'DOMAIN_PRESET',
        preset: KNOWN_PROVIDER_PRESETS[domain],
        fallbackSettings: {
          imap: KNOWN_PROVIDER_PRESETS[domain].imap,
          smtp: KNOWN_PROVIDER_PRESETS[domain].smtp
        }
      };
    }

    // 2. DNS MX lookup for custom domains
    if (domain) {
      try {
        const mxRecords = await dns.promises.resolveMx(domain);
        if (mxRecords && mxRecords.length > 0) {
          const exchanges = mxRecords.map((r) => r.exchange.toLowerCase());

          // Google Workspace
          if (exchanges.some((ex) => ex.includes('google.com') || ex.includes('googlemail.com') || ex.includes('aspmx'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Google Workspace',
                provider: 'GMAIL',
                supportsOAuth: true,
                imap: { host: 'imap.gmail.com', port: 993, secure: true },
                smtp: { host: 'smtp.gmail.com', port: 465, secure: true }
              },
              fallbackSettings: {
                imap: { host: 'imap.gmail.com', port: 993, secure: true },
                smtp: { host: 'smtp.gmail.com', port: 465, secure: true }
              }
            };
          }

          // Microsoft 365
          if (exchanges.some((ex) => ex.includes('outlook.com') || ex.includes('office365.com') || ex.includes('protection.outlook.com'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Microsoft 365 / Office 365',
                provider: 'OUTLOOK',
                supportsOAuth: true,
                imap: { host: 'outlook.office365.com', port: 993, secure: true },
                smtp: { host: 'smtp.office365.com', port: 587, secure: false }
              },
              fallbackSettings: {
                imap: { host: 'outlook.office365.com', port: 993, secure: true },
                smtp: { host: 'smtp.office365.com', port: 587, secure: false }
              }
            };
          }

          // Hostinger Business / Webmail
          if (exchanges.some((ex) => ex.includes('hostinger.com') || ex.includes('titan.email'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Hostinger Email',
                provider: 'IMAP_SMTP',
                supportsOAuth: false,
                imap: { host: 'imap.hostinger.com', port: 993, secure: true },
                smtp: { host: 'smtp.hostinger.com', port: 465, secure: true }
              },
              fallbackSettings: {
                imap: { host: 'imap.hostinger.com', port: 993, secure: true },
                smtp: { host: 'smtp.hostinger.com', port: 465, secure: true }
              }
            };
          }

          // Spaceship Spacemail
          if (exchanges.some((ex) => ex.includes('spacemail.com') || ex.includes('spaceship.com'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Spaceship Spacemail',
                provider: 'IMAP_SMTP',
                supportsOAuth: false,
                imap: { host: 'mail.spacemail.com', port: 993, secure: true },
                smtp: { host: 'mail.spacemail.com', port: 465, secure: true }
              },
              fallbackSettings: {
                imap: { host: 'mail.spacemail.com', port: 993, secure: true },
                smtp: { host: 'mail.spacemail.com', port: 465, secure: true }
              }
            };
          }

          // Namecheap Private Email
          if (exchanges.some((ex) => ex.includes('privateemail.com') || ex.includes('registrar-servers.com'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Namecheap Private Email',
                provider: 'IMAP_SMTP',
                supportsOAuth: false,
                imap: { host: 'mail.privateemail.com', port: 993, secure: true },
                smtp: { host: 'mail.privateemail.com', port: 465, secure: true }
              },
              fallbackSettings: {
                imap: { host: 'mail.privateemail.com', port: 993, secure: true },
                smtp: { host: 'mail.privateemail.com', port: 465, secure: true }
              }
            };
          }

          // Zoho
          if (exchanges.some((ex) => ex.includes('zoho.com') || ex.includes('zohomail.com'))) {
            return {
              detected: true,
              domain,
              detectedVia: 'DNS_MX',
              preset: {
                name: 'Zoho Mail',
                provider: 'IMAP_SMTP',
                supportsOAuth: false,
                imap: { host: 'imappro.zoho.com', port: 993, secure: true },
                smtp: { host: 'smtppro.zoho.com', port: 465, secure: true }
              },
              fallbackSettings: {
                imap: { host: 'imappro.zoho.com', port: 993, secure: true },
                smtp: { host: 'smtppro.zoho.com', port: 465, secure: true }
              }
            };
          }
        }
      } catch {
        // DNS lookup failed or timed out, proceed to heuristic
      }
    }

    // 3. Fallback heuristic for custom domains: check if mail.domain or imap.domain exists in DNS
    let candidateHost = domain ? `mail.${domain}` : '';
    let hasDnsRecord = false;

    if (domain) {
      try {
        const mailIps = await dns.promises.resolve4(`mail.${domain}`);
        if (mailIps && mailIps.length > 0) {
          candidateHost = `mail.${domain}`;
          hasDnsRecord = true;
        }
      } catch {
        try {
          const imapIps = await dns.promises.resolve4(`imap.${domain}`);
          if (imapIps && imapIps.length > 0) {
            candidateHost = `imap.${domain}`;
            hasDnsRecord = true;
          }
        } catch {
          hasDnsRecord = false;
        }
      }
    }

    return {
      detected: hasDnsRecord,
      domain,
      detectedVia: 'HEURISTIC',
      hasDnsRecord,
      preset: {
        name: hasDnsRecord ? 'Custom Webmail' : 'Custom Domain',
        provider: 'IMAP_SMTP',
        supportsOAuth: false,
        imap: { host: candidateHost, port: 993, secure: true },
        smtp: { host: candidateHost, port: 465, secure: true }
      },
      fallbackSettings: {
        imap: { host: candidateHost, port: 993, secure: true },
        smtp: { host: candidateHost, port: 465, secure: true }
      }
    };
  }
}
