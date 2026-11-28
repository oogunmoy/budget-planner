# 💰 Budget Builder

A paycheck, tax and budget planner that works out every paycheck of the year — 401(k) and HSA limits, federal and state withholding, Social Security caps, bonuses and RSUs — and turns it into a monthly budget. Runs entirely in your browser: no server, no login, no tracking.

**[Open Budget Builder →](https://oogunmoy.github.io/budget-planner/)** · installable as an app · works offline once installed

## What it does

| | |
|---|---|
| **Overview** | KPIs (take-home per paycheck, spendable per month, left over, refund/tax due, saved this year), where each paycheck goes, take-home across the year, things to watch |
| **Income** | Salary or hourly · weekly / biweekly / twice-a-month / monthly on real pay dates · a raise or promotion partway through the year · bonus and RSU vests · household (age, children, spouse's wages for joint returns, other take-home income, other taxable income with nothing withheld) · state programs (WA Cares exemption, employer-paid WA Paid Leave / CA SDI) · W-4 settings |
| **Benefits** | Turn on only what you have: retirement plan (401(k)/403(b)/457/TSP — pre-tax or Roth, match with an optional % of pay cap and year-end true-up, employer non-elective contribution, after-tax/mega backdoor), health insurance premiums, HSA (self/family, 55+ catch-up), FSA, ESPP (optionally from your bonus too; stops at the $25,000 purchase limit), and any other payroll deduction with its tax treatment |
| **Budget** | Bills, Spending, Savings Goals and **Giving** — monthly, against your average take-home |
| **Debt** | Avalanche vs. snowball and target payoff dates using your monthly surplus |
| **Taxes** | What's withheld vs. what you'll owe, with the reasons (RSUs withheld at 22%, two incomes on a joint return, Additional Medicare, credit phase-outs…), a withholding check (what to put on W-4 line 4(c) for the refund you want, the rest-of-year amount, and the underpayment-penalty safe harbor), plus itemized deductions |
| **Cash Flow** | Month-by-month surplus with a running balance, the before/after max-out comparison, a table of every paycheck, and **Stock Sales**: when your RSU and ESPP shares are ready to sell each quarter and what they bring in after tax, with a reminder on the Overview and a calendar file (.ics) so your phone's calendar reminds you every quarter |
| **Data & Settings** | Tax figures with sources and check dates, your years and optional saved copies, OneDrive sync, app lock, backup/restore file, share links, Excel export, theme, install |

### Works for any W-2 job
Every benefit is optional and the defaults are neutral. Match formulas such as "100% up to 4%" or "50% of everything", employer contributions without a match, hourly pay, health premiums (Section 125), and custom deductions — pre-tax, pre-tax without FICA, after-tax or charity — cover most employers' paystubs. Not modeled: self-employment/1099 income, investment income, AMT, tips/overtime deductions and pensions.

### Giving
Giving is its own budget category rather than a bill: it's discretionary, people often set it as a share of income, and it matters for taxes. When the gifts go to qualified charities they flow into the charitable deduction automatically — itemized, or the non-itemizer deduction from 2026 ($1,000 single / $2,000 joint). Payroll giving can be added as an "Other deduction" of type *Charity*.

## Keeping tax figures current

All yearly numbers live in **`js/tax-data.js`** (2024–2027 today), each section with its source and the date it was checked:

- **In the app:** if a year isn't published yet, each missing section falls back to the most recent year and is marked **est.**; from October a banner says next year's figures are due.
- **On GitHub:** `.github/workflows/tax-data-check.yml` runs weekly in January, May and October–December. When the IRS publishes new figures it opens an issue — "Update tax data for YYYY" — with links and a checklist.
- **To update:** copy the latest year in `FEDERAL`, change the numbers from the linked IRS/SSA releases, set `source` and `verified`, add a few golden values to `tests/engine.test.js`, run `node tests/run-node.mjs`, and push. It takes about 15 minutes a year.

The IRS doesn't offer an API — the numbers come out as PDFs and press releases between May (HSA) and November (brackets, 401(k)) — so there's a short human check each year rather than a live feed. State brackets come from the Tax Foundation's yearly table; WA Paid Leave and CA SDI rates from paidleave.wa.gov and edd.ca.gov.

## Hosting options

It's a static site, so any static host works. All calculation happens in the browser either way.

| Option | Good for |
|---|---|
| **GitHub Pages** (current) | Free; push to `main` and it's live |
| **Azure Static Web Apps** | Free tier, custom domain, preview URLs for pull requests, and optional sign-in if you want it private |
| **Cloudflare Pages / Netlify / Vercel** | Free tiers, preview deployments, custom domains |
| **Install as an app** | From any of the above (https), use **Install as an app** in Settings or the browser's install icon — opens in its own window and works offline |
| **Just the file** | Open `index.html` from disk; everything works except offline install and OneDrive sync |

## OneDrive sync

Signed-in users get every year's numbers and their saved copies on every device. Everything lives in **their own OneDrive**, in `Apps/Budget Builder/budget-builder.json`; the browser talks to Microsoft Graph directly, so there's still no Budget Builder server. The app asks only for `Files.ReadWrite.AppFolder`, which reaches that one folder and nothing else in OneDrive.

- Edits sync a few seconds after you stop typing, and again whenever you come back to the tab.
- If two devices change the same year, the newer change wins. Saved copies from both devices are kept, and deleting a year or a copy deletes it everywhere.
- The first time a device signs in, OneDrive's numbers are used for each year; if that device had different numbers for a year, they're kept as a saved copy, so nothing is lost.
- Offline edits are kept and sent when you're back online. Sign-ins on a phone may need renewing every day or so; your changes wait on the device until you do.

### Turning it on (once, for whoever hosts the app)

Sync needs a free app registration in Microsoft Entra so Microsoft knows which site is asking. It takes about 10 minutes and needs an Azure account (the free one is fine; it may ask for a card to verify you, but nothing here costs money).

1. Sign in to [entra.microsoft.com](https://entra.microsoft.com) with a **personal** Microsoft account → **Entra ID → App registrations → New registration**.
2. Name: **Budget Builder** (this becomes the OneDrive folder name). Supported account types: **Personal accounts only**.
3. Redirect URI: platform **Single-page application (SPA)**, URI `https://<you>.github.io/<repo>/auth.html`. Then in **Authentication** add `https://<you>.github.io/<repo>/` as a second SPA URI (used when a phone blocks the sign-in popup). For local testing also add `http://localhost:8765/auth.html` and `http://localhost:8765/`.
4. **API permissions → Add → Microsoft Graph → Delegated → `Files.ReadWrite.AppFolder`**. No secret or certificate is needed.
5. Copy the **Application (client) ID** from **Overview** into `clientId` in `js/sync-config.js` and publish.

To allow work or school accounts as well, choose "Any Entra ID tenant + personal accounts" in step 2 and set `authority` to `https://login.microsoftonline.com/common` — their organization may need to approve the app.

## Project layout

| Path | What it is |
|---|---|
| `index.html` | App shell and markup |
| `css/styles.css` | Design system (light/dark/system themes, responsive, print) |
| `js/tax-data.js` | **Every number that changes by year** |
| `js/engine.js` | Calculation engine — one paycheck-by-paycheck simulation used by every view (no DOM) |
| `js/reminders.js` | Quarterly stock-sale schedule (RSU + ESPP) and the calendar file for reminders (no DOM) |
| `js/charts.js` | Small SVG charts, no dependencies |
| `js/app.js` | Reads the form, runs the engine, renders the views |
| `js/debt.js`, `js/excel-export.js`, `js/features.js` | Debt planner, Excel export, presets/share/What-If/theme/autosave/start-up |
| `js/sync-config.js`, `js/sync-core.js`, `js/sync.js`, `auth.html` | OneDrive sync: settings, merge rules, sign-in + Graph calls, sign-in landing page |
| `js/lock.js` | App lock (device passkey: Face ID, fingerprint, Windows Hello, PIN) |
| `manifest.webmanifest`, `sw.js`, `icons/` | Installable app + offline support |
| `tests/` | Engine, sync and stock-sale reminder tests — open `tests/index.html`, or `node tests/run-node.mjs` |
| `scripts/check-tax-updates.mjs` | Checks irs.gov for newly published figures (used by the workflow) |

No build step. ExcelJS is loaded from a CDN only when you export, and Microsoft's sign-in library (MSAL.js, pinned with an integrity hash) only when you use sync.

## Privacy

Each **year** has its own numbers: pick a year at the top and everything you change saves into that year automatically (a year you haven't filled in starts with your nearest year's numbers). Optional **saved copies** are snapshots for what-ifs. Everything is kept in this browser's local storage. With **OneDrive sync** on, the same data is also kept in your own OneDrive (see above) and nowhere else. The published site itself holds no one's numbers — a visitor just gets an empty planner. To keep people who use your phone or computer out, turn on **App lock** (Data & Settings): Budget Builder then asks for Face ID, fingerprint, Windows Hello or the device PIN when it opens and after it's been in the background (a passkey on that device; nothing leaves it). It's a privacy screen, not encryption, so keep a screen lock on the device too. If you can't unlock, **Erase this device's copy** clears the browser's data and the next Microsoft sign-in asks for your password. Without sync, use **Download backup** (Data & Settings) for a JSON file with every year and saved copy — keep it somewhere private and use **Restore backup** on another device or after clearing the browser. Excel export is a report, not something you can load back in. Share links put your numbers in the link itself (after the `#`, which isn't sent to the server) — anyone with the link can see them. **Start this year over** in Settings clears just the year on screen.

## Limitations

Estimates, not tax advice. Local income tax is a flat rate; state exemption/credit phase-outs aren't modeled; head-of-household and married-separate filers use the single state schedule.

## License

Personal use.
