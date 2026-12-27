import { describe, expect, it } from 'vitest';
import { inAppBrowser, isIOS, parseInvite } from '../lib/browserEnv';

const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

describe('browser environment', () => {
  it('recognises chat-app browsers', () => {
    expect(inAppBrowser(`${ios} [FBAN/MessengerForiOS;FBAV/470.0.0.40.109;FBBV/1;FBDV/iPhone14,5]`)).toBe('Messenger');
    expect(inAppBrowser(`${ios} [FBAN/FBIOS;FBAV/480.0]`)).toBe('Facebook');
    expect(inAppBrowser(`${ios} Instagram 330.0.3.12.235 (iPhone14,5; iOS 17_5)`)).toBe('Instagram');
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/480.0]')).toBe('Messenger');
    expect(inAppBrowser(`${ios} Version/17.5 Safari/604.1`)).toBeNull();
    expect(inAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36')).toBeNull();
  });
  it('spots iPhones', () => {
    expect(isIOS(ios)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Linux; Android 14) Chrome/131')).toBe(false);
  });
  it('reads invite links however they were pasted', () => {
    expect(parseInvite('Bangkok on PayUp: tap the link https://payup.example.workers.dev/join/AbC123xyz?code=k9F2_qq-1 thanks')).toEqual({ groupId: 'AbC123xyz', code: 'k9F2_qq-1' });
    expect(parseInvite('/join/AbC123xyz?utm=x&code=zz9')).toEqual({ groupId: 'AbC123xyz', code: 'zz9' });
    expect(parseInvite('hello')).toBeNull();
    expect(parseInvite('https://x.dev/join/AbC123xyz')).toBeNull();
  });
});
