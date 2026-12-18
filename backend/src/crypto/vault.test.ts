import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CryptoVault } from './vault';

describe('CryptoVault (AES-256-GCM)', () => {
  const vault = new CryptoVault('super-secure-test-master-key-32-chars-long!');

  it('should encrypt and decrypt a plain string correctly', () => {
    const secret = 'my_super_secret_smtp_password_123!';
    const encrypted = vault.encrypt(secret);
    assert.notEqual(encrypted, secret);
    assert.equal(vault.isEncryptedFormat(encrypted), true);
    assert.equal(vault.decrypt<string>(encrypted), secret);
  });







  
  it('should encrypt and decrypt complex JSON credential objects', () => {
    const credentials = {
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user: 'user@gmail.com', refreshToken: '1//token123' }
    };
    const encrypted = vault.encrypt(credentials);
    assert.deepEqual(vault.decrypt<typeof credentials>(encrypted), credentials);
  });

  it('should reject tampered ciphertext and fail authentication check', () => {
    const original = vault.encrypt('important-token');
    const parts = original.split(':');
    const corruptedCiphertext = parts[2].slice(0, -2) + (parts[2].endsWith('a') ? 'b' : 'a');
    assert.throws(
      () => vault.decrypt(`${parts[0]}:${parts[1]}:${corruptedCiphertext}`),
      /Decryption failed: Integrity check failed/
    );
  });

  it('should correctly mask sensitive strings', () => {
    assert.equal(CryptoVault.maskSecret('1234567890abcdef', 3), '123••••••••def');
  });
});
