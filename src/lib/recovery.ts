/**
 * Recovery code: anonymous uids are per device, so the code carries what's needed to
 * re-join each group and re-claim the same member on a new device.
 */
export interface RecoveryEntry {
  g: string; // groupId
  c: string; // inviteCode
  m: string; // memberId
}

const PREFIX = 'PAYUP1-';

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeRecovery(name: string, entries: RecoveryEntry[]): string {
  const payload = JSON.stringify({ n: name, e: entries.map((x) => [x.g, x.c, x.m]) });
  return PREFIX + b64urlEncode(payload);
}

export function decodeRecovery(code: string): { name: string; entries: RecoveryEntry[] } | null {
  const s = code.trim().replace(/\s+/g, '');
  if (!s.startsWith(PREFIX)) return null;
  try {
    const j = JSON.parse(b64urlDecode(s.slice(PREFIX.length))) as { n?: string; e?: [string, string, string][] };
    if (!Array.isArray(j.e)) return null;
    const entries = j.e.filter((x) => Array.isArray(x) && x.length === 3 && x.every((y) => typeof y === 'string')).map(([g, c, m]) => ({ g, c, m }));
    return { name: typeof j.n === 'string' ? j.n : '', entries };
  } catch {
    return null;
  }
}
