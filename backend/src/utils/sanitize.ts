/**
 * String Sanitization Utilities for Database & JSON Engine Safety
 * 
 * Prevents Prisma Query Engine crashes:
 * - Strips null bytes (\0) that cause MySQL and JSON parser errors
 * - Normalizes lone/broken surrogates using `toWellFormed()` to prevent
 *   "unexpected end of hex escape" errors in serde_json
 * - Safely truncates multi-byte Unicode code points (emojis) without splitting surrogate pairs
 */

export function sanitizeString(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'string' ? val : String(val);
  const withoutNulls = str.replace(/\0/g, '');
  if (typeof (withoutNulls as any).toWellFormed === 'function') {
    return (withoutNulls as any).toWellFormed();
  }
  // Fallback for environments without toWellFormed: replace lone surrogates with \uFFFD
  return withoutNulls.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
}

export function safeSnippet(val: string, maxLen = 150): string {
  const clean = sanitizeString(val);
  const chars = Array.from(clean);
  const truncated = chars.slice(0, maxLen).join('');
  return sanitizeString(truncated);
}

export function sanitizeStringArray(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => sanitizeString(item))
    .filter((s) => s.length > 0);
}
