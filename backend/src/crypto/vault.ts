import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits standard for GCM
const AUTH_TAG_LENGTH = 16; // 128 bits standard for GCM

export class CryptoVault {
  private readonly masterKey: Buffer;

  constructor(encryptionKey?: string) {
    const rawKey = encryptionKey || process.env.ENCRYPTION_KEY || 'default-fallback-insecure-key-32b-change-me!';
    this.masterKey = crypto.createHash('sha256').update(rawKey).digest();
  }

  public encrypt(data: string | object): string {
    if (data === null || data === undefined) {
      throw new Error('Data to encrypt cannot be null or undefined');
    }

    const plaintext = typeof data === 'object' ? JSON.stringify(data) : String(data);
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.masterKey, iv, {
      authTagLength: AUTH_TAG_LENGTH
    });

    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  public decrypt<T = unknown>(encryptedPayload: string): T {
    if (!encryptedPayload || typeof encryptedPayload !== 'string') {
      throw new Error('Invalid encrypted payload: must be a non-empty string');
    }

    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted payload format: expected iv:tag:ciphertext');
    }

    const [ivHex, tagHex, cipherHex] = parts;

    if (ivHex.length !== IV_LENGTH * 2 || tagHex.length !== AUTH_TAG_LENGTH * 2) {
      throw new Error('Invalid IV or Auth Tag length');
    }

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(tagHex, 'hex');
    const ciphertext = Buffer.from(cipherHex, 'hex');

    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, this.masterKey, iv, {
        authTagLength: AUTH_TAG_LENGTH
      });
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      const decryptedText = decrypted.toString('utf8');

      try {
        return JSON.parse(decryptedText) as T;
      } catch {
        return decryptedText as unknown as T;
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Decryption failed: Integrity check failed or invalid key (${message})`);
    }
  }

  public isEncryptedFormat(payload: unknown): boolean {
    if (typeof payload !== 'string') return false;
    const parts = payload.split(':');
    return (
      parts.length === 3 &&
      parts[0].length === IV_LENGTH * 2 &&
      parts[1].length === AUTH_TAG_LENGTH * 2 &&
      parts[2].length > 0
    );
  }

  public static maskSecret(secret: string, visibleChars = 3): string {
    if (!secret || secret.length <= visibleChars * 2) {
      return '••••••••';
    }
    const start = secret.slice(0, visibleChars);
    const end = secret.slice(-visibleChars);
    return `${start}••••••••${end}`;
  }
}

export const defaultVault = new CryptoVault();
