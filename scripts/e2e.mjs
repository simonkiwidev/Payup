// End-to-end run of the README manual test script against the local emulators.
//   terminal 1: npm run emulators
//   terminal 2: npm run dev:emulator
//   terminal 3: node scripts/e2e.mjs            (uses the preinstalled Playwright)
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SHOTS = process.env.SHOTS; // optional folder for screenshots
const browser = await chromium.launch();
const step = (s) => console.log('•', s);
const PART = process.env.PART; // 'main' or 'ai' to run one half (they can run at the same time); empty = both

async function device(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'en-SG' });
  // deterministic exchange rate for the test
  await ctx.route(/frankfurter\.app|open\.er-api\.com/, (r) => {
    const from = /from=([A-Z]{3})/.exec(r.request().url())?.[1] ?? /latest\/([A-Z]{3})/.exec(r.request().url())?.[1];
    const rates = from === 'SGD' ? { THB: 26.4, EUR: 0.687 } : from === 'THB' ? { SGD: 0.0379 } : { SGD: 1.455 };
    return r.fulfill({ json: { base: from, rates, result: 'success' } });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${name}] pageerror`, e.message));
  await page.goto(BASE + '/');
  const input = page.getByLabel("What's your name?");
  await input.fill(name);
  // regression: typed text must not be white-on-white
  const color = await input.evaluate((el) => getComputedStyle(el).color);
  const bg = await input.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.notEqual(color, bg, 'name input text is invisible');
  assert.notEqual(color, 'rgb(255, 255, 255)', 'name input text is white');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  return { ctx, page };
}
const shot = async (page, n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });

async function addExpense(page, { desc, amount, currency, payer, without = [], shares }) {
  await page.getByRole('link', { name: 'Add expense' }).click();
  await page.getByLabel('Description').fill(desc);
  if (currency) {
    await page.getByRole('button', { name: /^Currency .* Change$/ }).click();
    await page.getByLabel('Search currencies').fill(currency);
    await page.getByRole('button', { name: new RegExp(`^${currency}`) }).first().click();
    await page.getByLabel('Exchange rate').and(page.locator('[value="1.455"]')).waitFor();
  }
  await page.getByLabel('Amount').fill(amount);
  for (const w of without) await page.getByRole('button', { name: new RegExp(`^${w}( \\(you\\))?$`), pressed: true }).click();
  if (payer) {
    await page.getByRole('button', { name: /^you$/ }).click();
    await page.getByRole('dialog').locator('li', { hasText: payer }).getByRole('button').click();
  }
  if (shares) {
    await page.getByRole('button', { name: 'equally' }).click();
    await page.getByRole('tab', { name: /Shares/ }).click();
    for (const [who, n] of Object.entries(shares)) await page.getByLabel(`${who} shares`).fill(String(n));
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  }
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.getByText('Added').first().waitFor();
}

async function balances(page) {
  const out = {};
  await page.getByRole('link', { name: 'Balances' }).click();
  await page.locator('a[aria-label*=":"]').first().waitFor();
  for (const l of await page.locator('a[aria-label*=":"]').all()) {
    const label = await l.getAttribute('aria-label');
    const [, who, verb, amt] = label.match(/^(\w+): (is owed|owes|settled up) ?(.*)$/);
    const v = amt ? Number(amt.replace(/[^\d.]/g, '')) : 0;
    out[who] = verb === 'owes' ? -v : v;
  }
  await page.goBack();
  return out;
}

if (PART !== 'ai') {
// 1. Create the group
step('create group "Test trip" (SGD) with Simon, Alex, Sam');
const A = await device('Simon');
const pa = A.page;
await pa.getByRole('button', { name: /New group/ }).first().click();
await pa.getByLabel('Group name').fill('Test trip');
await pa.getByLabel('Member 2 name').fill('Alex');
await pa.getByRole('button', { name: 'Add person' }).click();
await pa.getByLabel('Member 3 name').fill('Sam');
await pa.getByRole('button', { name: 'Create group' }).click();
await pa.getByText('No expenses yet').waitFor();

// 2. Expenses
step('add Dinner S$90 paid by Simon split equally');
await addExpense(pa, { desc: 'Dinner', amount: '90' });
step('add Taxi €30 paid by Alex, split Simon + Alex');
await addExpense(pa, { desc: 'Taxi', amount: '30', currency: 'EUR', payer: 'Alex', without: ['Sam'] });
step('add Hotel S$300 paid by Sam, shares 2:1:1');
await addExpense(pa, { desc: 'Hotel', amount: '300', payer: 'Sam', shares: { Simon: 2, Alex: 1, Sam: 1 } });
await pa.getByText('€30.00 · rate 1.455').waitFor();
await shot(pa, '01-group');

// 3. Balances add up to zero; taxi uses the shown rate (30 × 1.455 = 43.65)
step('check balances');
let b = await balances(pa);
console.log('  balances', b);
assert.deepEqual(b, { Sam: 195, Alex: -83.17, Simon: -111.83 });
assert.equal(Math.round((b.Sam + b.Alex + b.Simon) * 100), 0);

// 4. Me / All
step('Me/All filter hides expenses I am not in');
await addExpense(pa, { desc: 'Snacks', amount: '10', payer: 'Sam', without: ['Simon'] });
await pa.getByRole('radio', { name: 'All' }).click();
await pa.getByText('Snacks').waitFor();
await pa.getByRole('radio', { name: 'Me' }).click();
await pa.getByText('Snacks').waitFor({ state: 'detached' });
assert.equal(await pa.getByText('Dinner').count(), 1);
await pa.getByRole('radio', { name: 'All' }).click();

// 5. Settle up
step('settle up shows fewest payments; record one');
await pa.getByRole('link', { name: 'Settle up' }).click();
// combined account: Alex shares Simon's account, so one payment of S$200 goes to Sam
await pa.getByRole('button', { name: 'Combine' }).click();
const sheet = pa.getByRole('dialog', { name: 'Combine accounts' });
await sheet.getByRole('button', { name: 'Simon (you)' }).click();
await sheet.getByRole('button', { name: 'Alex' }).click();
await sheet.getByRole('radio', { name: 'Simon (you)' }).check();
await sheet.getByRole('button', { name: 'Combine 2 people' }).click();
await pa.getByText('S$200.00').first().waitFor().catch(async (e) => { await shot(pa, 'fail-combine'); throw e; });
assert.equal(await pa.getByText('You & Alex', { exact: true }).count() >= 1, true);
assert.equal(await pa.getByRole('link', { name: 'Record payment', exact: true }).count(), 1);
await pa.getByText('Alex pays you S$88.17').waitFor();
await shot(pa, '13-combined');
await pa.getByRole('button', { name: 'Separate You & Alex' }).click();
await pa.getByText(/Between yourselves/).waitFor({ state: 'detached' });
const cards = pa.getByRole('link', { name: 'Record payment' });
await cards.first().waitFor();
assert.equal(await cards.count(), 2);
await shot(pa, '02-settle');
await cards.first().click();
await pa.getByRole('button', { name: 'Record payment' }).click();
await pa.getByText(/Recorded:/).waitFor();
b = await balances(pa);
console.log('  after payment', b);
assert.equal(Object.values(b).filter((v) => v !== 0).length, 2);

// 6. Second device joins via invite link, claims Alex, adds an expense live
step('second device joins via invite link as Alex');
await pa.getByRole('button', { name: 'Group settings' }).click();
const link = (await pa.locator('p.select-all').innerText()).trim();
await pa.goBack();
const B = await device('Alex');
const pb = B.page;
await pb.goto(link);
await pb.getByText('Which one are you?').waitFor({ timeout: 20000 });
await pb.locator('li', { hasText: 'Alex' }).getByRole('button').click();
await pb.getByText('Dinner').waitFor();
await addExpense(pb, { desc: 'Coffee from Alex', amount: '12' });
step('first device sees it live');

step('a brand-new phone opens the group link: no welcome screen, picks Sam, sees Sam\'s side');
const sctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const ps = await sctx.newPage();
await ps.goto(link);
await ps.getByText('Which one are you?').waitFor({ timeout: 20000 });
await ps.locator('li', { hasText: 'Sam' }).getByRole('button').click();
await ps.getByText(/you're owed/).first().waitFor();
await ps.getByText('Hotel').waitFor();
await sctx.close();

step('link opened inside Messenger: shows how to open it in the app first');
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: `${IOS} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/470.0.0.40.109]` });
await mctx.grantPermissions(['clipboard-read', 'clipboard-write']);
const pm = await mctx.newPage();
await pm.goto(link);
await pm.getByRole('heading', { name: 'This opened inside Messenger' }).waitFor({ timeout: 20000 });
await pm.getByText('Open in Safari').waitFor();
await pm.getByRole('button', { name: 'Copy link' }).click();
await pm.getByRole('button', { name: 'Link copied' }).waitFor();
assert.equal(await pm.evaluate(() => navigator.clipboard.readText()), link);
await shot(pm, '08-messenger-gate');
await pm.getByRole('button', { name: 'Continue here anyway' }).click();
await pm.getByText('Which one are you?').waitFor({ timeout: 20000 });
await mctx.close();

step('iPhone Safari: tip to use the installed app instead');
const ictx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: `${IOS} Version/17.5 Mobile/15E148 Safari/604.1` });
const pi = await ictx.newPage();
await pi.goto(link);
await pi.getByText('Which one are you?').waitFor({ timeout: 20000 });
await pi.getByRole('heading', { name: 'Have PayUp on your Home Screen?' }).waitFor();
await shot(pi, '09-safari-hint');
await pi.getByRole('button', { name: 'Hide this tip' }).click();
await pi.getByRole('heading', { name: 'Have PayUp on your Home Screen?' }).waitFor({ state: 'detached' });
await ictx.close();

step('in the app: Join with a pasted invite link');
const P = await device('Priya');
await P.page.getByRole('button', { name: 'Join a group with a link' }).click();
await P.page.getByLabel('Invite link').fill(`Test trip on PayUp: ${link} thanks`);
await P.page.getByRole('button', { name: 'Join group' }).click();
await P.page.getByText('Which one are you?').waitFor({ timeout: 20000 });
await P.ctx.close();

step('itemised bill: Simon ticks his item, Alex gets a pop-up and ticks his, tax and service split by %');
const tripUrl = BASE + '/g/' + /\/join\/([^?]+)/.exec(link)[1];
await pa.goto(tripUrl + '/add');
await pa.getByRole('link', { name: /Itemised bill/ }).click();
await pa.getByRole('button', { name: 'Paste text' }).click();
await pa.getByRole('textbox', { name: 'Receipt text' }).fill('JUMBO SEAFOOD\n20 Dec 2026\nSteak 50.00\nPasta 17.00\nWine 33.00\nGST 9% 9.00\nService 10% 10.00\nTOTAL S$119.00');
await pa.getByRole('button', { name: 'Fill in the expense' }).click();
await pa.getByText(/Read 5 lines/).waitFor();
assert.equal(await pa.getByLabel('Description').inputValue(), 'Jumbo Seafood');
await pa.getByRole('button', { name: 'You had Steak' }).click();
await pa.getByText('Bill total').waitFor();
await pa.getByText('S$119.00').first().waitFor();
await shot(pa, '10-itemised-bill');
await pa.getByRole('button', { name: 'Save' }).first().click();
await pa.getByText(/Waiting for .*Alex/).waitFor();
await pa.getByText('Not claimed yet').first().waitFor();

await pb.goto(BASE + '/');
await pb.getByRole('dialog', { name: 'What did you have?' }).waitFor({ timeout: 20000 });
await shot(pb, '11-claim-popup');
await pb.getByRole('button', { name: 'Tick my items' }).click();
await pb.getByRole('button', { name: /^Wine/ }).click();
// Simon covers the unclaimed pasta, so Alex's share of $19 tax+service is 33% → 33 + 2.97 + 3.30
await pb.getByText('S$39.27').waitFor();
await shot(pb, '12-claim-screen');
await pb.getByRole('button', { name: 'Done' }).click();
await pb.getByText(/Your share: S\$39.27/).waitFor();
await pb.waitForTimeout(3000);
await pb.goto(BASE + '/');
await pb.getByText('Test trip').waitFor();
await pb.waitForTimeout(1500);
assert.equal(await pb.getByRole('dialog', { name: 'What did you have?' }).count(), 0, 'pop-up came back after Done');

await pa.getByText(/Wine/).first().waitFor();
await pa.locator('li', { hasText: 'Wine' }).getByText('Alex').waitFor({ timeout: 10000 });
await pa.getByRole('button', { name: 'Ask again' }).click();
await pa.getByRole('button', { name: 'Everyone' }).click();
await pa.getByRole('button', { name: /Send to 2 people/ }).click();
await pb.goto(BASE + '/');
await pb.getByRole('dialog', { name: 'What did you have?' }).waitFor({ timeout: 20000 });
await pb.getByRole('button', { name: 'Tick my items' }).click();
await pb.getByRole('button', { name: 'Done' }).click();
await pb.getByText(/Your share/).first().waitFor().catch(async (e) => { await pb.screenshot({ path: process.env.SHOTS + '/fail2.png' }); throw e; });
await pa.goto(tripUrl);
await pb.goto(tripUrl);
await pa.getByText('Coffee from Alex').waitFor({ timeout: 10000 });

// 7. Offline then sync
step('Split a bill: no group, one link; a new phone inside Messenger types a name, ticks and pays');
await pa.goto(BASE + '/');
await pa.getByRole('link', { name: /Split a bill/ }).click();
await pa.getByRole('button', { name: 'Paste text' }).click();
await pa.getByRole('textbox', { name: 'Receipt text' }).fill('NOODLE BAR\n27 Dec 2026\nLaksa 12.00\nChicken rice 8.00\nTeh 3.00\nService 10% 2.30\nTOTAL S$25.30');
await pa.getByRole('button', { name: 'Fill in the expense' }).click();
await pa.getByText(/Read 4 lines/).waitFor();
await pa.getByRole('button', { name: 'You had Laksa' }).click();
await shot(pa, '14-split-form');
await pa.getByRole('button', { name: 'Save' }).click();
await pa.getByText('Saved! Now send the link').waitFor();
await shot(pa, '15-split-share');
const billUrl = await pa.getByRole('button', { name: 'Copy' }).getAttribute('data-link');
assert.match(billUrl, /\/join\/.+bill=1/);
const bctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: `${IOS} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/470.0.0.40.109]` });
const pq = await bctx.newPage();
pq.on('pageerror', (e) => console.error('[Kal] pageerror', e.message));
await pq.goto(billUrl);
await pq.getByLabel("What's your name?").waitFor({ timeout: 20000 });
await shot(pq, '16-split-join');
await pq.getByLabel("What's your name?").fill('Kal');
await pq.getByRole('button', { name: 'Continue' }).click();
// a guest lands straight on the tick list
await pq.getByRole('button', { name: /Chicken rice.*ticked/ }).click();
await pq.getByRole('button', { name: /Teh.*ticked/ }).click();
await pq.getByRole('button', { name: 'Done' }).click();
// Kal had 11 of the 23 dollars of food, so 11/23 of the S$2.30 service: S$1.10
await pq.getByRole('button', { name: "I've paid S$12.10" }).waitFor();
await shot(pq, '17-split-friend');
await pq.getByRole('link', { name: 'Edit what I had' }).waitFor();
// the payer nudges about what's left, and it then stands out for the guest too
await pq.getByRole('link', { name: 'Edit what I had' }).click();
await pq.getByRole('button', { name: /Teh.*ticked/ }).click();
await pq.getByRole('button', { name: 'Done' }).click();
await pa.getByText('1 item still not claimed').waitFor();
await pa.getByRole('button', { name: 'Nudge everyone' }).click();
await pa.getByRole('button', { name: 'Nudge again' }).waitFor();
await shot(pa, '18a-nudge-payer');
await pq.getByRole('link', { name: /1 item still not claimed/ }).waitFor({ timeout: 20000 });
await shot(pq, '18b-nudge-guest');
await pq.getByRole('link', { name: /1 item still not claimed/ }).click();
await pq.getByRole('button', { name: /Teh.*ticked/ }).click();
await shot(pq, '18c-ticks');
await pq.getByRole('button', { name: 'Done' }).click();
await pq.getByRole('button', { name: "I've paid S$12.10" }).click();
await pq.getByText('Paid. Waiting for Simon to confirm').waitFor();
await pa.getByText(/Says they paid S\$12\.10 · not confirmed/).waitFor({ timeout: 20000 });
await shot(pa, '18d-confirm');
await pa.getByRole('button', { name: "Confirm Kal's payment" }).click();
await pq.getByText('Paid and confirmed by Simon').waitFor({ timeout: 20000 });
await pa.getByText(/All done/).waitFor({ timeout: 20000 });
await shot(pa, '18-split-done');
await pa.goto(BASE + '/');
await pa.getByRole('button', { name: /Past bills/ }).click();
await pa.getByText('Noodle Bar').waitFor();
await shot(pa, '19-home-bills');

step('the host gives an item to someone new, 20/80; they find their name in the list');
await pa.getByText('Noodle Bar').click();
await pa.getByRole('button', { name: 'Who had Laksa?' }).click();
await pa.getByLabel("Someone else's name").pressSequentially('Malindi');
await pa.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
await pa.getByRole('button', { name: /^How it's split/ }).click();
await pa.getByRole('option', { name: /Percentage/ }).click();
await pa.getByLabel('Me percent').fill('20');
assert.equal(await pa.getByLabel('Malindi percent').inputValue(), '80');
await shot(pa, '18e-assign');
await pa.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
await pa.getByText('you 20%, Malindi 80%').waitFor();
await shot(pa, '18f-assigned');
const mal = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-SG' });
const pmal = await mal.newPage();
await pmal.goto(billUrl);
await pmal.getByText('Already opened on another phone').waitFor({ timeout: 20000 });
await pmal.getByText('A friend already added this name. Is it you?').waitFor();
await shot(pmal, '18g-who');
await pmal.getByRole('button', { name: /Malindi/ }).click();
assert.equal(await pmal.getByLabel('My percent of Laksa').inputValue(), '80');
await pmal.getByRole('button', { name: 'Done' }).click();
await pa.getByRole('button', { name: 'Got the money from Malindi' }).click();
await pmal.getByText('Paid and confirmed by Simon').waitFor({ timeout: 20000 });
// anyone can split an item, not only the person who paid
await pmal.getByRole('button', { name: 'Who had Laksa?' }).click();
await pmal.getByRole('button', { name: /^How it's split/ }).click();
await pmal.getByRole('button', { name: 'How Shares works' }).click();
await pmal.getByText('Splits this item into portions.').waitFor();
await pmal.waitForTimeout(3000); // let the toast go
await shot(pmal, '18h-info');
await pmal.getByRole('option', { name: /Equally/ }).click();
await pmal.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
await pmal.getByText('Simon, you', { exact: true }).waitFor();
await pmal.getByRole('button', { name: 'Who had Laksa?' }).click();
await pmal.getByRole('button', { name: /^How it's split/ }).click();
await pmal.getByRole('option', { name: /Percentage/ }).click();
await pmal.getByLabel('Simon percent').fill('20');
await pmal.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
await pmal.getByText('Simon 20%, you 80%').waitFor();
// a guest turns one item into separate lines; the payer sees them and the total stays
await pmal.getByRole('button', { name: 'Who had Laksa?' }).click();
await pmal.getByRole('button', { name: 'Split Laksa into lines' }).click();
await pmal.getByRole('button', { name: 'More' }).click();
await shot(pmal, '18i-split');
await pmal.getByRole('button', { name: 'Split into 3 lines' }).click();
await pmal.getByRole('button', { name: 'Who had Laksa?' }).nth(2).waitFor();
await pa.getByRole('button', { name: 'Who had Laksa?' }).nth(2).waitFor({ timeout: 20000 });
await shot(pa, '18j-lines');
assert.ok(await pmal.getByText('S$25.30').first().isVisible());
// tapping anywhere on an item unticks and ticks it, without opening anything
const row = pmal.getByRole('button', { name: 'I had Laksa', exact: true }).first();
assert.equal(await row.getAttribute('aria-pressed'), 'true');
await row.click({ position: { x: 20, y: 20 } });
await pmal.getByRole('button', { name: 'I had Laksa', pressed: false }).first().waitFor();
await row.click();
await pmal.getByRole('button', { name: 'I had Laksa', pressed: true }).nth(2).waitFor();
assert.equal(await pmal.getByRole('dialog').count(), 0);
await shot(pmal, '18k-ticks');
// a guest deletes their own copy: the payer keeps the bill, and the link brings it back
await pmal.getByRole('button', { name: 'Delete bill' }).click();
await pmal.getByText('from your app only').waitFor();
await pmal.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await pmal.getByText('Bill deleted').waitFor();
await pmal.waitForTimeout(1000);
assert.equal(await pmal.getByText('Noodle Bar').count(), 0);
await pa.reload();
await pa.getByRole('button', { name: 'Who had Laksa?' }).first().waitFor({ timeout: 20000 });
await pmal.goto(billUrl);
await pmal.getByRole('button', { name: 'Who had Laksa?' }).first().waitFor({ timeout: 20000 });
await mal.close();
await bctx.close();
await pa.goto(tripUrl);

step('offline add, then sync');
await pa.getByRole('link', { name: 'Add expense' }).waitFor();
await pa.waitForTimeout(4000); // the other screens have been fetched by now
await A.ctx.setOffline(true);
await pa.evaluate(() => window.dispatchEvent(new Event('offline')));
await pa.getByText('Offline – changes will sync').waitFor();
await addExpense(pa, { desc: 'Offline ice cream', amount: '8' });
await pa.getByText('Offline ice cream').waitFor();
await shot(pa, '03-offline');
await A.ctx.setOffline(false);
await pa.evaluate(() => window.dispatchEvent(new Event('online')));
await pb.getByText('Offline ice cream').waitFor({ timeout: 20000 });

// Extras: activity feed, detail + comment, delete + undo
step('detail, comment, delete with undo, activity');
await pb.getByText('Offline ice cream').click();
await pb.getByRole('textbox', { name: 'Comment' }).fill('Yum');
await pb.getByRole('button', { name: 'Send comment' }).click();
await pb.getByText('Yum').waitFor();
await pb.getByRole('button', { name: 'Delete', exact: true }).first().click();
await pb.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await pb.getByRole('button', { name: 'Undo' }).last().click();
await pb.getByText('Offline ice cream').waitFor();
await pa.goto(BASE + '/activity');
await pa.getByText(/Alex commented on/).waitFor();
await shot(pa, '04-activity');
await pa.goto(BASE + '/');
await shot(pa, '05-home');

// 8. Trip in THB, settle in SGD, with payment details
step('THB trip settled in SGD, with PayNow details');
await pa.goto(BASE + '/settings');
await pa.getByRole('button', { name: 'Add a way to get paid' }).click();
await pa.getByRole('option', { name: /^PayNow/ }).first().click();
await pa.getByLabel('PayNow Mobile number or UEN').fill('9123 4567');
await pa.getByRole('switch', { name: 'Preferred: PayNow' }).click();
await pa.getByRole('button', { name: 'Add a way to get paid' }).click();
await pa.getByRole('option', { name: /^UK bank/ }).first().click();
await pa.getByLabel('UK bank Sort code').pressSequentially('123456');
await pa.getByLabel('UK bank Account number').pressSequentially('12345678');
assert.equal(await pa.getByLabel('UK bank Sort code').inputValue(), '12-34-56');
await shot(pa, '06a-uk-bank');
// Canada has three; not saved
await pa.getByRole('button', { name: 'Add a way to get paid' }).click();
await pa.getByRole('option', { name: /^Canadian bank/ }).first().click();
await pa.getByLabel('Canadian bank Transit number').pressSequentially('123456');
assert.equal(await pa.getByLabel('Canadian bank Transit number').inputValue(), '12345');
await shot(pa, '06b-ca-bank');
await pa.getByRole('button', { name: 'Remove Canadian bank' }).click();
await pa.getByRole('button', { name: 'Add a way to get paid' }).click();
await pa.getByRole('option', { name: /^Bank account/ }).first().click();
await pa.getByLabel('Bank account Bank', { exact: true }).pressSequentially('Standard Chartered');
await pa.getByLabel('Bank account Account number').pressSequentially('123-456');
await pa.getByRole('button', { name: 'Save payment details' }).click();
await pa.getByText('Payment details saved').waitFor();
await pa.goto(BASE + '/new-group');
await pa.getByLabel('Group name').fill('Bangkok');
await pa.getByLabel('Member 2 name').fill('Alex');
await pa.getByRole('button', { name: /^Expense currency SGD/ }).click();
await pa.getByLabel('Search currencies').fill('THB');
await pa.getByRole('button', { name: /^THB/ }).first().click();
// settle-up now starts the same as the group; pick SGD to settle at home
await pa.getByText('(same as the group)').waitFor();
await pa.getByRole('button', { name: /^Settle-up currency THB/ }).click();
await pa.getByLabel('Search currencies').fill('SGD');
await pa.getByRole('button', { name: /^SGD/ }).first().click();
await pa.getByRole('button', { name: 'Create group' }).click();
await pa.getByText('No expenses yet').waitFor();
await addExpense(pa, { desc: 'Street food', amount: '2000' });
await pa.getByText('≈ S$37.88 in SGD').waitFor(); // ฿1,000 owed to me ÷ 26.4
await pa.getByRole('link', { name: 'Settle up' }).click();
await pa.getByText('S$37.88').first().waitFor();
await pa.getByText('= ฿1,000.00').waitFor();
await pa.getByText('9123 4567').waitFor();
await pa.getByRole('button', { name: 'Copy Sort code' }).waitFor();
await pa.getByRole('button', { name: 'Copy Account number' }).first().waitFor();
await shot(pa, '06-settle-sgd');
await pa.getByRole('link', { name: 'Record payment' }).click();
await pa.getByLabel('Amount').and(pa.locator('[value="37.88"]')).waitFor();
await pa.getByRole('button', { name: 'Record payment' }).click();
await pa.getByText(/Recorded:/).waitFor();
await pa.getByText('S$37.88').first().waitFor();
await pa.getByRole('link', { name: 'Settle up' }).click();
await pa.getByText('All settled up 🎉').waitFor(); // exact clear despite rounding

step('scan a receipt photo on the device and fill in the expense');
const settleUrl = pa.url();
await pa.goto(settleUrl.replace(/\/settle.*$/, ''));
await pa.getByRole('link', { name: 'Add expense' }).click();
assert.equal(await pa.getByLabel('Scan receipt with the camera').getAttribute('capture'), 'environment');
assert.equal(await pa.getByLabel('Upload a receipt photo').getAttribute('capture'), null);
await pa.getByLabel('Upload a receipt photo').setInputFiles(new URL('./fixtures/receipt-photo.jpg', import.meta.url).pathname);
await pa.getByText(/Filled in from the receipt/).waitFor({ timeout: 90000 });
assert.equal(await pa.getByLabel('Amount').inputValue(), '1318.24');
assert.equal(await pa.getByLabel('Description').inputValue(), 'Bangkok Noodle House');
assert.equal(await pa.locator('input[type=date]').inputValue(), '2026-12-24');
await pa.getByRole('button', { name: /^Currency THB/ }).waitFor();
await pa.getByRole('img', { name: 'Receipt' }).waitFor();
await shot(pa, '07-receipt-scanned');
await pa.getByRole('button', { name: 'Save' }).first().click();
await pa.getByText('Bangkok Noodle House').first().waitFor().catch(async (e) => { await pa.screenshot({ path: process.env.SHOTS + '/fail.png' }); throw e; });

step('paste receipt text (Live Text) in another currency');
await pa.getByRole('link', { name: 'Add expense' }).click();
await pa.getByRole('button', { name: 'Paste text' }).click();
await pa.getByRole('textbox', { name: 'Receipt text' }).fill('KOPITIAM\n20 Dec 2026\nKopi O 1.80\nTOTAL S$12.40');
await pa.getByRole('button', { name: 'Fill in the expense' }).click();
await pa.getByText(/Filled in from the receipt/).waitFor();
assert.equal(await pa.getByLabel('Amount').inputValue(), '12.40');
await pa.getByRole('button', { name: /^Currency SGD/ }).waitFor();
assert.equal(await pa.locator('input[type=date]').inputValue(), '2026-12-20');
await pa.goto(settleUrl);
step('switch settle currency to EUR at the end');
await pa.getByRole('button', { name: /Settle-up currency SGD/ }).click();
await pa.getByLabel('Search currencies').fill('EUR');
await pa.getByRole('button', { name: /^EUR/ }).first().click();
await pa.getByRole('button', { name: /Settle-up currency EUR/ }).waitFor();

// 9. Optional accounts: link, sign in on a new device, and move a device's groups into the account
step('create an email account from an existing anonymous device (keeps groups)');
await pa.goto(BASE + '/settings');
await pa.getByRole('button', { name: 'Continue with email' }).click();
const email = `simon${Date.now()}@example.com`;
await pa.getByRole('textbox', { name: 'Email' }).fill(email);
await pa.locator('input[type=password]').fill('secret123');
await pa.getByRole('dialog').getByRole('button', { name: 'Create account' }).click();
await pa.getByText('Account created').waitFor();
await pa.getByText(email).waitFor();
// someone whose name was taken from their email is asked for a real one
await pa.evaluate((n) => localStorage.setItem('payup.name', n), email.split('@')[0]);
await pa.reload();
await pa.getByText('Friends currently see you as').waitFor({ timeout: 20000 });
await pa.getByRole('dialog').getByLabel('Your name').fill('Simon');
await pa.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
await pa.getByRole('dialog').waitFor({ state: 'detached' });
// a bill left with the email name while the app knows better is put right without asking
await pa.evaluate((n) => localStorage.setItem('payup.name', n), email.split('@')[0]);
await pa.goto(BASE + '/split');
await pa.getByRole('button', { name: /^simon\d+ \(you, paid\)/ }).waitFor();
await pa.evaluate(() => localStorage.setItem('payup.name', 'Simon'));
await pa.reload();
await pa.getByRole('button', { name: /^Simon \(you, paid\)/ }).waitFor();
assert.equal(await pa.getByRole('dialog').count(), 0);
await pa.goto(BASE + '/');
await pa.getByText('Test trip').waitFor();

step('sign in on a brand-new device from the welcome screen');
const cctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const pc = await cctx.newPage();
await pc.goto(BASE + '/');
await pc.getByRole('button', { name: 'Sign in with email' }).click();
await pc.getByRole('textbox', { name: 'Email' }).fill(email);
await pc.locator('input[type=password]').fill('secret123');
await pc.getByRole('dialog').getByRole('button', { name: 'Sign in' }).click();
// no name known yet: ask, rather than using the start of the email address
await pc.getByLabel("What's your name?").last().waitFor({ timeout: 20000 });
await pc.getByText("You're signed in.").waitFor({ timeout: 20000 });
await pc.getByLabel("What's your name?").fill('Simon');
await pc.getByRole('button', { name: 'Continue' }).click();
await pc.getByText('Test trip').waitFor({ timeout: 20000 });
await pc.getByText('Bangkok').waitFor();
await pc.getByText('Test trip').click();
await pc.getByText(/you owe|you're owed|settled up/).first().waitFor(); // same person, not "Which one are you?"
assert.equal(await pc.getByText('Which one are you?').count(), 0);

step('anonymous device with its own group signs in: group moves to the account');
const D = await device('Simon');
const pd = D.page;
await pd.getByRole('button', { name: /New group/ }).first().click();
await pd.getByLabel('Group name').fill('Phone-only group');
await pd.getByRole('button', { name: 'Create group' }).click();
await pd.getByText('No expenses yet').waitFor();
await pd.goto(BASE + '/settings');
await pd.getByRole('button', { name: 'Continue with email' }).click();
await pd.getByRole('radio', { name: 'I have an account' }).click();
await pd.getByRole('textbox', { name: 'Email' }).fill(email);
await pd.locator('input[type=password]').fill('secret123');
await pd.getByRole('dialog').getByRole('button', { name: 'Sign in' }).click();
await pd.getByText(/Moved 1 group/).waitFor({ timeout: 20000 });
await pd.goto(BASE + '/');
await pd.getByText('Phone-only group').waitFor({ timeout: 20000 });
await pd.getByText('Test trip').waitFor();
await pc.goto(BASE + '/');
await pc.getByText('Phone-only group').waitFor({ timeout: 20000 }); // visible on the other signed-in device too

step('wrong password is refused politely');
await pd.goto(BASE + '/settings');
await pd.getByRole('button', { name: 'Sign out' }).click();
await pd.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
await pd.getByRole('button', { name: 'Continue with email' }).waitFor({ timeout: 20000 });
await pd.getByRole('button', { name: 'Continue with email' }).click();
await pd.getByRole('radio', { name: 'I have an account' }).click();
await pd.getByRole('textbox', { name: 'Email' }).fill(email);
await pd.locator('input[type=password]').fill('wrongpass');
await pd.getByRole('dialog').getByRole('button', { name: 'Sign in' }).click();
await pd.getByText('Wrong email or password.').waitFor();

}
if (PART !== 'main') {
step('AI reading is a second try after a scan, and replaces the scanned lines');
const ctxAi = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-SG', serviceWorkers: 'block' });
const pAi = await ctxAi.newPage();
let sent;
await pAi.route('**/api/read-receipt', (route) => {
  sent = route.request().headers().authorization;
  route.fulfill({ json: { merchant: 'Osteria', currency_text: '$', place_text: 'ABN: 87 715 951 866\nMelbourne, 3000', total: 36, items: [{ qty: 2, name: 'Porchetta', amount: 24, kind: 'item' }, { qty: 1, name: 'Peroni', amount: 12, kind: 'item' }] } });
});
await pAi.goto(BASE + '/');
await pAi.getByLabel('Your name').fill('Ana');
await pAi.getByRole('button', { name: 'Continue' }).click();
await pAi.getByRole('button', { name: 'Skip for now' }).click();
await pAi.getByRole('link', { name: /Split a bill/ }).click();
assert.equal(await pAi.getByRole('button', { name: /Try AI reading/ }).count(), 0);
await pAi.getByLabel('Upload a receipt photo').setInputFiles(new URL('./fixtures/receipt-photo.jpg', import.meta.url).pathname);
await pAi.getByText(/Read 9 lines/).waitFor({ timeout: 90000 });
await pAi.getByRole('button', { name: /Try AI reading/ }).scrollIntoViewIfNeeded();
await pAi.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
await pAi.waitForTimeout(600);
await pAi.getByRole('button', { name: /Try AI reading/ }).evaluate((el) => el.click());
// the receipt is Australian: the currency button scrolls into view and shows the change
const curBtn = pAi.getByRole('button', { name: 'Currency AUD. Change' });
await curBtn.getByText('→ AUD').waitFor();
const at = await curBtn.boundingBox();
assert.ok(at.y > 60 && at.y < 800, `currency button is off screen at ${at.y}`);
await shot(pAi, '15f-currency');
await curBtn.getByText('AUD', { exact: true }).waitFor({ state: 'attached' });
await pAi.getByText(/Read 3 lines/).waitFor();
assert.equal(await pAi.getByLabel(/^Item \d+ name$/).count(), 3);
assert.equal(await pAi.getByLabel('Item 2 name').inputValue(), 'Porchetta');
assert.equal(await pAi.getByLabel('Item 2 amount').inputValue(), '12.00');
assert.match(sent, /^Bearer .+\..+/);
await shot(pAi, '15-ai-reading');

step('delete a bill and a group by swiping left, after confirming; a bill also has a button');
const touch = await ctxAi.newCDPSession(pAi);
const swipeLeft = async (locator) => {
  const b = await locator.boundingBox();
  const y = b.y + b.height / 2;
  const x = b.x + b.width - 30;
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let d = 20; d <= 140; d += 20) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - d, y }] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const newBill = async (name) => {
  await pAi.goto(BASE + '/split');
  await pAi.getByLabel('Description').fill(name);
  await pAi.getByRole('button', { name: 'Add item' }).click();
  await pAi.getByLabel('Item 1 name').fill('Toast');
  await pAi.getByLabel('Item 1 amount').fill('5');
  // all for someone else, who isn't on the bill yet
  await pAi.getByRole('button', { name: 'Choose who Toast is for' }).click();
  await pAi.getByRole('dialog').getByLabel("Someone else's name").fill('Bob');
  await pAi.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  await pAi.getByRole('button', { name: 'Toast is for Bob. Change' }).waitFor();
  // share it instead: how, then who with
  await pAi.getByRole('button', { name: /^How item 1 is split/ }).click();
  await shot(pAi, '15c-how');
  await pAi.getByRole('option', { name: 'Percentage' }).click();
  await pAi.getByRole('dialog').getByRole('button', { name: 'Me' }).click();
  await pAi.getByRole('dialog').getByLabel("Someone else's name").fill('Cy');
  await pAi.getByRole('dialog').getByRole('button', { name: 'Add' }).click();
  assert.equal(await pAi.getByLabel('Cy percent').inputValue(), '33.33');
  await shot(pAi, '15d-who');
  await pAi.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await pAi.getByRole('button', { name: 'How item 1 is split: Percentage. Change' }).waitFor();
  await pAi.getByRole('button', { name: /^How item 1 is split/ }).click();
  await pAi.getByRole('option', { name: 'Equally' }).click();
  await pAi.getByRole('button', { name: 'Split Toast into lines' }).click();
  await pAi.getByRole('button', { name: 'Split into 2 lines' }).click();
  assert.equal(await pAi.getByLabel('Item 2 amount').inputValue(), '2.50');
  await pAi.getByRole('button', { name: 'Mine: you had Toast' }).first().click();
  await pAi.getByRole('button', { name: 'Tax or service' }).click();
  await pAi.getByLabel('Item 3 amount').fill('1');
  await shot(pAi, '15e-cards');
  await pAi.getByRole('button', { name: 'Save' }).first().click();
  await pAi.getByRole('button', { name: 'Delete bill' }).waitFor();
};
await newBill('Button bill');
await pAi.getByRole('button', { name: 'Delete bill' }).click();
await pAi.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await pAi.getByText('Bill deleted').waitFor();
assert.equal(await pAi.getByText('Button bill').count(), 0);
await pAi.goto(BASE + '/split');
await pAi.getByRole('button', { name: /Ana \(you, paid\)/ }).click();
await pAi.getByRole('dialog').getByLabel('Your name').fill('Anna');
await pAi.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
await pAi.getByRole('button', { name: /Anna \(you, paid\)/ }).waitFor();
await newBill('Swipe bill');
await pAi.goto(BASE + '/new-group');
await pAi.getByLabel('Group name').fill('Swipe group');
await pAi.getByRole('button', { name: 'Create group' }).click();
await pAi.getByRole('link', { name: 'Add expense' }).waitFor();
for (const [name, done] of [['Swipe bill', 'Bill deleted'], ['Swipe group', 'Group deleted']]) {
  await pAi.goto(BASE + '/');
  const card = pAi.getByRole('link', { name: new RegExp(name) });
  await swipeLeft(card);
  await pAi.getByRole('button', { name: 'Delete', exact: true }).click();
  await shot(pAi, `15b-confirm-${name.split(' ')[1]}`);
  await pAi.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await pAi.getByText(done).waitFor();
  await card.waitFor({ state: 'detached' });
}
await ctxAi.close();
}

console.log('\nALL E2E STEPS PASSED');
await browser.close();
