/** Where is PayUp running? Used to steer people from chat-app browsers into their installed app. */

const IN_APP: [RegExp, string][] = [
  [/FBAN\/Messenger|FB_IAB\/(MESSENGER|Orca)|\bMessenger\b/i, 'Messenger'],
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i, 'Facebook'],
  [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
  [/\bLine\//i, 'LINE'],
  [/Snapchat/i, 'Snapchat'],
  [/MicroMessenger/i, 'WeChat'],
];

/** The chat/social app whose built-in browser this is, or null for a normal browser. */
export function inAppBrowser(ua: string = navigator.userAgent): string | null {
  for (const [re, name] of IN_APP) if (re.test(ua)) return name;
  return null;
}

export function isIOS(ua: string = navigator.userAgent): boolean {
  // iPadOS reports itself as a Mac with touch
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
}

/** Running as the installed (Home Screen) app rather than in a browser tab. */
export function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

/** Pull a group invite out of whatever someone pasted: a full link, or just the path. */
export function parseInvite(text: string): { groupId: string; code: string } | null {
  const m = /\/join\/([A-Za-z0-9_-]{6,})\/?\?(?:[^\s#]*&)?code=([A-Za-z0-9_-]+)/.exec(text.trim());
  return m ? { groupId: m[1], code: m[2] } : null;
}

export const APP_TIP = 'Already have the PayUp app? Copy this link, open PayUp and tap Join.';
