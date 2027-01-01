# PayUp

Group expense splitting that works like Splitwise, with:

- **No ads, no paywalls, no daily limits.** Every feature is free.
- **No sign-up needed.** Open an invite link and tap your name (or "I'm new").
- **Optional accounts.** Sign in with Google or email to keep your groups safe and use them on any phone or computer. Your groups and expenses carry over.
- **Me / All filter** on every expense list. "Me" shows only expenses you paid for or have a share in.
- **Proper multi-currency.** Each expense keeps its own currency plus an exchange rate to the group currency. The rate is fetched automatically and can be edited.
- **Simplify debts** (fewest payments) on by default, with a toggle.
- **Settle up in a different currency.** Spend in THB on the trip, pay each other back in SGD at home. Each group has a settle-up currency (defaults to your home currency), changeable any time from the Settle up screen.
- **Receipt currency.** Picked from the receipt: a printed code or symbol, or else clues to the country (ABN, UEN, address, phone number, website). A plain "$" with no clue keeps the currency you were using. When it changes, the currency button scrolls into view and pulses.
- **Payment details.** Add "how to pay me" (e.g. PayNow for SGD, a bank account for NZD) once in Settings. Settle up shows the right one for the currency, with a copy button, and it's added to reminders. Where a bank asks for separate numbers (UK sort code, Australian BSB, US routing number, Canadian institution and transit, Indian IFSC, Hong Kong bank code), each has its own box and copy button.
- **Colour-blind friendly.** Blue/orange instead of red/green, and meaning is never shown by colour alone: there's always a +/− sign, words ("you're owed", "you owe") and/or an arrow.
- **Look: "Match the icon".** Sage green, cream and mustard to match the app icon, with Fraunces for headings and big amounts and DM Sans for everything else (both bundled, so they work offline). All colours are in `src/index.css`; text meets WCAG AA contrast in light and dark mode.
- Installable PWA that works offline and syncs live between phones.

Stack: React 19 + TypeScript + Vite, Tailwind CSS 4, lucide-react, React Router, Firebase Anonymous Auth + Cloud Firestore (offline persistence, real-time listeners), `vite-plugin-pwa`. Hosted on Cloudflare Pages.

---

## 1. Local setup

```bash
npm install
npm run dev               # uses PayUp's Firebase project (config is in src/lib/firebase.ts)
```

The Firebase web config for project `payup-96c04` is built into `src/lib/firebase.ts`. It isn't secret (browsers download it); the security rules protect the data. To use a different Firebase project, set the `VITE_FIREBASE_*` variables from `.env.example`.

### Try it without a Firebase project (local emulators)

Needs Java and the Firebase CLI (`npm i -g firebase-tools`).

```bash
npm run emulators        # terminal 1: Auth + Firestore emulators (demo project)
npm run dev:emulator     # terminal 2: app on http://localhost:5173 using .env.emulator
```

### Tests

```bash
npm test                 # unit tests: money, splits, rounding, multi-payer, FX, balances, simplification, recurring dates, CSV, recovery codes
npm run test:rules       # Firestore security-rules tests (starts the emulators)
node scripts/e2e.mjs     # (PART=main and PART=ai run the two halves side by side) end-to-end run of the manual test script below, plus settle-up currency and email accounts (needs both emulator terminals running and Playwright)
npm run build            # type-check + production build
```

`npm run icons` regenerates the app icons and favicons from `assets/icon-source.jpg` (needs Python with Pillow).

## 2. Firebase setup

1. Create a project at console.firebase.google.com (free Spark plan is enough).
2. **Authentication** → Get started → Sign-in method → enable **Anonymous**, **Google** (public name "PayUp", pick a support email) and **Email/Password**.
3. **Firestore Database** → Create database (production mode, region `asia-southeast1`).
4. Add a **Web app** and copy its config into `.env` (local) and Cloudflare (production).
5. **Deploy the security rules** (do this before sharing the app):

   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use --add            # choose your project, alias "default"
   firebase deploy --only firestore:rules
   ```

   Or paste the contents of `firestore.rules` into Firebase console → Firestore → Rules → Publish.
   No composite indexes are needed.
6. **Authentication → Settings → Authorized domains**: add your `*.pages.dev` domain (and any custom domain). Google sign-in won't work on a domain that isn't listed.

## 3. Deploy to Cloudflare Pages

1. Cloudflare dashboard → Workers & Pages → Create → import the `payup` repo from Git.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy` (Cloudflare's default). `wrangler.jsonc` tells it to serve the `dist` folder as a single-page app. (A classic Pages project also works: output directory `dist`.)
3. Environment variables: none needed (the Firebase config is built in). Optionally `NODE_VERSION=22` (also set by `.nvmrc`).
4. Deploy. Deep links like `/join/...` work because `wrangler.jsonc` serves `index.html` for any path that isn't a file.
5. Add the `*.pages.dev` domain to Firebase authorized domains (step 2.6 above).

The Firebase web config isn't secret (it's shipped to every browser); access is controlled by `firestore.rules`.

## 4. Manual test script

Run through this in a browser (it's also automated in `scripts/e2e.mjs`, which passes against the emulators):

1. Create the group "Test trip" (SGD) with members Simon, Alex and Sam.
2. Add "Dinner" S$90, paid by Simon, split equally. Add "Taxi" €30, paid by Alex, split by Simon and Alex only. Add "Hotel" S$300, paid by Sam, split by shares 2:1:1.
3. Check that the balances add up to zero and the converted taxi amount uses the shown rate.
   With a rate of 1.455: Taxi = S$43.65; balances are Simon −S$111.83, Alex −S$83.17, Sam +S$195.00.
4. Toggle Me/All and confirm that "Me" hides any expense I'm not in.
5. Settle up shows the fewest payments (2). Record one, and balances update.
6. Open the invite link (Group settings → Share link / Copy / QR) in a private window, claim "Alex", add an expense, and see it appear live on the first device.
7. Go offline, add an expense (the "Offline – changes will sync" banner shows), go back online, and it syncs.

Install check: open the deployed site in Safari on iPhone → Share → Add to Home Screen. It opens full screen with the PayUp hands-and-coin icon.

## 5. How it works

### Money rules
- All amounts are integers in minor units (cents). Decimal places per currency come from `Intl.NumberFormat` (JPY 0, SGD 2, KWD 3). Floats are only used for the exchange rate and percentages, and the converted amount is rounded once.
- When a split doesn't divide evenly, leftover cents go one each to participants in member order, so shares always add up exactly to the total (`allocate()` in `src/lib/money.ts`).
- Each expense stores `amount` + `currency` (original), `fxRate`, and `groupAmount` (converted, rounded once). Payers and shares are then allocated from `groupAmount` in proportion to their original-currency amounts, so they also add up exactly. Balances are always in the group currency.
- Split types: equal, exact amounts, percentages, shares, adjustment (equal split of what's left after +/− adjustments). Multiple payers must add up to the total; saving is blocked until the remainder is 0 / 100%.

### Settle up
- **Simplify on:** net balance per person, settle exact equal-and-opposite pairs first, then repeatedly match the largest creditor with the largest debtor.
- **Simplify off:** within each expense, the people who owe pay the people who paid (in stable order); debts are then netted per pair of people.

### Settle-up currency
Balances are kept in the group currency (e.g. THB). On Settle up, suggested payments are converted to the settle-up currency (e.g. SGD) at today's rate, which you can edit if you agreed another. Recording a payment stores the amount paid in SGD plus the rate, and takes the converted amount off the THB balance. Paying exactly the suggested amount clears the debt to the last satang despite rounding. The group screen also shows "≈ S$37.88 in SGD" under your balance.

### Payment details
Each member can have a list of payment methods (method, details, optional currency). Set yours in Settings → How people can pay you; it's copied to your member in every group you're in (and to groups you join later). You can also edit them per group in Group settings → Members. They're visible only to people in the group.

### Exchange rates
`api.frankfurter.app` → fallback `open.er-api.com` → ask the user to type the rate. Rates are cached in localStorage for 12 hours; an older cached rate is used when offline. An expense saved without any fetched rate is marked **rate to confirm**.

### Receipt scanning (no AI service)
**Add expense → Scan receipt**, then **Camera** (opens the camera) or **Upload** (picks a saved photo) (or **Paste text**, for text copied with iPhone/iPad Live Text). The photo is read on the device by [Tesseract](https://github.com/naptha/tesseract.js) (open-source OCR, English + numbers), then plain rules in `src/lib/receiptParse.ts` pick out the total (keywords like *Total*, *Grand total*, *Amount due*, *รวมทั้งสิ้น*; ignores subtotal, tax, cash and change; falls back to the largest amount), the date (many formats, Thai Buddhist years), the currency (symbols and codes; a bare `$` uses the group's dollar currency) and the shop name. The form is filled in and the photo attached; nothing is saved until the person checks it and taps Save.
The reader files (~7 MB) are copied from `node_modules` into `public/tesseract/` by `scripts/copy-ocr.mjs` before every build/dev run (not committed), served from our own site, downloaded only the first time someone scans, and then cached for offline use.

### Split a bill (no group needed)
The yellow **Split a bill** card on the home screen (also a long-press shortcut on the app icon on Android) scans or takes a receipt, then gives you one link to send. Friends tap it and it opens straight on the bill in whatever browser they're in, Messenger and Instagram included (no "open in the app" step for bill links). They tap their name if you've added it (or type it), tick what they had, see their share with tax and service, see your payment details, and tap **I've paid**.
- A bill is a small group of its own (`kind: 'bill'`) with one itemised expense, so it reuses the itemised maths, live sync and invite rules. Bills are listed under **Recent bills** and move to **Past bills** when every item is claimed and every payment is confirmed. **I've paid** from a guest is stored with `confirmed: false` until the payer taps **Confirm**; **Got the money** from the payer is confirmed straight away. Payments without the field count as confirmed.
- Each item has a tick box: tap anywhere on it to say you had it. Anyone on the bill can use its pencil to split it or say who else had it, including someone new (the **i** beside each way of splitting explains it). **Split into lines**, at the bottom of that sheet, turns one item into 2 to 20 separate lines, for when "2 beers" was read as one; everyone's share stays the same until they untick a line. The payer can also add people under Everyone.
- **Deleting:** swipe a bill or group card left, or use **Delete bill** at the bottom of a bill (groups also have it in Group settings). It asks first. Everyone has their own copy: deleting hides it for you only (`hiddenBy` on the group), and opening the link again brings it back. When whoever made or paid a split bill deletes it, it goes for everyone. When the last person deletes a group, its data is deleted too.
- When adding a bill, each item has three buttons: **Mine**, **For…** (it's all one other person's) and **Split** (choose how, then who with). Names can be added in either. On the join screen, names added by someone else that nobody has taken yet are highlighted.
- Only the payer edits item names and prices; friends can tap **Looks wrong?** on an item, which the payer sees with a **Fix** button.
- **I've paid** records a payment that waits for the payer to confirm it; either of them can undo it. The payer can also tap **Got the money** for someone who paid in cash.
- Names are optional: add them on the bill, or people type their own. Whoever ticks something joins the bill (for "split unclaimed between everyone").
- **Chat previews:** a small Cloudflare Worker (`worker/index.js`) runs only for `/join/*` and fills in the link preview ("Simon is splitting Noodle Bar · S$25.30"). The title comes from the link itself, so the worker never reads the database.
- Assumptions: anyone with the link can see and tick the bill (like a shared doc link; the link is random). The bill's currency is its own; there's no exchange rate. A bill can be added to an existing group instead when you start it, but it can't be moved into a group afterwards.

### Currencies: what each screen shows
Balances and Settle up both show the settle-up currency (with the group currency underneath), so they add up the same way. Your own currency (Settings → My currency, also asked on the welcome screen) is where new groups and bills start; it's SGD unless you pick another. Inside a group, every new expense starts in the group's currency, and a new group's settle-up currency starts the same as the group. If a group's amounts were typed in the wrong currency (e.g. NZ dollars while the group was set to S$), **Group settings → Amounts were typed in another currency?** relabels the group and every expense without converting any number. It's only offered when every expense is in the group currency.

### Combined accounts (settling up only)
At the bottom of **Settle up**, tap **Combine accounts** (also linked from group settings) and pick people who pay as one (a couple, a family) and whose account they use. Their balances are added together and one person pays or gets paid, e.g. Alice is owed $158 and Bruce owes $52, so the Alice & Bruce account is owed $106 and others pay Alice. Payments show only the main person (Kal doesn't appear when Simon is the main account). What's left between the people inside the account is a quiet "Between yourselves" line at the bottom, for them to sort out or record. Expenses, balances and everyone's own totals don't change, and **Separate** undoes it. Stored on the group as `combined: { memberId: primaryId }`; the maths is in `src/lib/combine.ts`.

### Itemised bills
**Add expense → Itemised bill.** Scan or paste a receipt (each line ending in an amount above the total becomes an item; tax, service charge and discounts are recognised) or type the items. Each item is split **Equally**, by **Percentage** (e.g. 20% / 80%), by **Shares**, by **Exact amounts**, or as **% of bill** (tax, service charge, tips, discounts), which is shared between everyone automatically, in proportion to what each person's other items came to (people who join later are included as soon as they tick something). The bill can be saved unfinished. Until someone ticks an item, it's paid by the payer (default) or split between everyone, chosen on the bill.
Saving can ask everyone on the bill to tick what they had: they get one in-app pop-up per bill ("What did you have?"), tick items, and tap **Done**. **Ask again** sends it to everyone or chosen people; a new request replaces the last, so nobody sees more than one per bill. Ticks are saved per person and per item (`itemised.items.{id}.claims.{memberId}`), so people can tick at the same time, and every device recomputes the splits from the items (`src/lib/itemised.ts`).

### Opening invite links in the app
Phones never open a link inside a Home Screen web app on iPhone: links go to Safari or to the chat app's own browser, and each of those keeps separate data. So PayUp steers people back to their app:
- **Chat-app browsers** (Messenger, Facebook, Instagram, TikTok, LINE, Snapchat, WeChat; detected from the user agent) show a "This opened inside Messenger" screen first, with **Copy link** and steps for the app or for opening in Safari/Chrome. "Continue here anyway" is still offered.
- **Safari/Chrome on a phone** shows a dismissible "Have PayUp on your Home Screen?" tip with **Copy link**.
- **In the app**, **Join** on the home screen takes a pasted invite link (a **Paste link** button where the browser allows it).
- Invite messages say "Already have the PayUp app? Copy this link, open PayUp and tap Join."
- The manifest sets `handle_links: "preferred"` and `launch_handler`, so Android and desktop Chrome/Edge can open links straight in the installed app.
The only complete fix on iPhone is an App Store app (universal links).

### Accounts (optional)
- Everyone starts as an anonymous device, so invite links work instantly.
- Sign-in is set up without Google's pop-up helper (`src/lib/firebase.ts`), because phones otherwise wait for Google's page before the app can start. The helper loads when a Google button is on screen (`prepareGoogleSignIn`).
- Names are never taken from an email address. The app asks, and changing **Settings → My name** also changes it in groups and bills where you still had the old one.
- **Settings → Account → Continue with Google / email** links that anonymous user to the account. The uid stays the same, so nothing moves.
- If the account already exists (made on another device), PayUp signs into it and moves this device's groups across: it re-joins each group and re-claims the same member, just like a recovery code.
- On a new device, "Already use PayUp on another device?" on the welcome screen signs straight in. Because it's the same uid everywhere, you're the same person in every group on every device.
- Email accounts get an optional verification email and "Forgot password?" reset.
- Signing out leaves the groups safe in the account; the device goes back to being an empty anonymous device.

### Identity and security
- Every device signs in anonymously in the background. A group's `memberUids` lists the devices that joined; the rules only let those devices read or write the group.
- Joining: the invite link carries `inviteCode`. The joining device writes `joins/{groupId}_{uid}` with the code and adds only its own uid to `memberUids` in the same batch; the rules check the code against the group.
- "Which one are you?" sets `claimedBy` on a member. Change it any time in Group settings ("This is me").
- **Recovery code** (Settings → Recovery code, for people who don't want an account): encodes your name plus, for each group, the group id, invite code and your member id. Entering it on a new device re-joins each group and re-claims the same members.

### Data model
As in the spec: `groups/{groupId}` with `members`, `expenses` (+ `comments`), `activity` subcollections, plus `receipts` and top-level `joins` (see Assumptions).

### Try AI reading (optional)

After a scan, **Not right? Try AI reading** sends the photo to the app's own Cloudflare worker
(`worker/ai.js`), which reads it with a Workers AI vision model. The `ai` binding in `wrangler.jsonc`
is all the setup there is.

- The photo is straightened first (`straightPhoto` in `src/lib/ocr.ts`): on a tilted photo the model matches prices to the wrong row. If the lines don't add up to the total, the worker shows the model the difference and asks again, then tries the second model, and keeps the closest answer. That uses up to three readings of the daily allowance. A currency is only accepted if its code or symbol is printed.
- Only people using the app can call it (their Firebase sign-in token is checked), at most 5 times a minute each.
- Workers AI has a free allowance of 10,000 "neurons" a day for the whole account. On the free plan
  it simply stops until the next day (00:00 UTC). **On the Workers Paid plan, use beyond that is billed.**
- It isn't available in `npm run dev` (there's no worker there); try it on the deployed site.

## 6. Assumptions and choices

- **Receipts live in `groups/{g}/receipts/{expenseId}`**, not inside the expense doc. The expense has `hasReceipt: true`. That keeps the real-time expense lists small and fast (each receipt is up to ~300 KB), and it's still Firestore, so no paid Storage plan is needed. Photos are resized to 1200px on the long side and compressed to JPEG under ~300 KB in the browser.
- **Currency default:** a new expense starts in the group currency. If you used another currency last time in that group, a one-tap "Use EUR (last used)" button appears.
- **The group currency can't be changed once the group has expenses**, because stored balances are in that currency (each expense can still use any currency).
- **Timestamps** (`createdAt`, etc.) are device clock milliseconds, so ordering works offline. Expense dates are `YYYY-MM-DD` strings.
- **Joining, deleting a group and restoring from a recovery code need a connection.** Everything else works offline. The very first app open also needs a connection for the anonymous sign-in.
- **Recurring expenses:** the original expense holds `recurring.nextDate`. When anyone opens the app, due copies are created inside a Firestore transaction, with deterministic ids (`{id}_r{date}`) so two phones can't create duplicates. Missed periods are caught up. Monthly/yearly repeats keep the original day and clamp to month end.
- **Activity "unread"** is per device: items from other people newer than when you last opened the Activity tab get a dot, bold text and a "New" label.
- **People view** matches people across groups by name (case-insensitive) and uses each group's settle-up payments for "who owes whom", so it matches what each group screen shows.
- **Deleting** an expense is a soft delete (`deleted: true`) with Undo, and it can be restored from its detail page. Deleting a whole group is permanent and asks you to type DELETE; archiving is the gentle option.
- **Inactive members** are hidden from new expenses but kept in history and balances.
- **Google sign-in uses a pop-up window.** If an installed iPhone home-screen app has trouble with it, email sign-in always works. On iOS the installed app and Safari don't share sign-ins, so sign in inside the app itself.
- **Lighthouse:** Lighthouse 12+ no longer has a "PWA" category. The installability requirements are met and checked: web manifest (name, `display: standalone`, `theme_color #2563EB`, 192/512/maskable icons), a service worker that controls the page and precaches the app shell, and deep links that load offline.
- **Bundle size:** Firebase (Auth + Firestore with persistence) is most of the ~1 MB JS bundle. The service worker precaches it, so it loads instantly after the first visit.
- **Settle-up conversion uses one rate at settle time** (today's, or the one you type). Individual expenses in other currencies still use their own rate from when they were added.
- **Exchange-rate providers** are free, keyless public APIs. If both are unreachable, you type the rate.

## 7. Project layout

```
src/lib/        money, split engine, balances + simplification, FX, dates, categories, CSV, recovery, prefs
src/data/       Firestore store (real-time listeners), write API, derived summaries
src/components/ UI kit (cards, sheets, toasts, swipe row, pull-to-refresh), pickers, tab bar
src/screens/    one file per screen
src/test/       Vitest unit tests
rules-test/     Firestore security-rules tests (emulator)
scripts/        icon generator, end-to-end test
firestore.rules Security rules
```
