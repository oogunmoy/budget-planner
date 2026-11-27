# 💰 Budget Builder

A comprehensive paycheck planner with tax estimation, 401(k) front-loading, and debt payoff analysis. Runs entirely in the browser — no server, no login, no dependencies.

**[Launch Budget Builder →](https://oogunmoy.github.io/budget-planner/)**

## Features

### 💵 Income & Tax Estimation
- Annual salary input with configurable **pay frequency** (weekly, biweekly, semi-monthly, monthly) — paychecks land on real calendar dates
- **Cash bonus** (paid in a chosen month) and **RSU vests** (quarterly/monthly/annual schedules), withheld at the 22% supplemental rate (37% over $1M)
- Federal brackets and standard deduction **by year (2024–2027)** for all filing statuses, including the 2025 law changes (P.L. 119-21)
- **State income tax brackets** for all 50 states + DC (2026 Tax Foundation data), plus an optional local tax rate
- FICA per paycheck: Social Security stops at the wage base, Additional Medicare withheld over $200k but owed at your filing-status threshold
- State payroll programs: **WA Cares**, **WA Paid Family & Medical Leave**, **CA SDI**
- Withholding modeled per paycheck with the IRS percentage method (Pub. 15-T), including W-4 Step 3 credits and Step 4(c) extra

### 🧾 Household, Credits & Deductions
- Age-based rules: 401(k) catch-up (50+, and the higher 60–63 limit), HSA catch-up (55+), extra standard deduction and senior deduction (65+)
- SECURE 2.0 rule that catch-ups must be Roth when last year's wages were over the threshold
- Child tax credit / credit for other dependents with income phase-out
- Itemized deductions (SALT cap with phase-down, mortgage interest, charitable gifts) vs. standard deduction — whichever is larger

### 🏦 Payroll Deductions
Clearly separated **pre-tax** and **post-tax** deductions:

| Pre-Tax (reduces taxable income) | Post-Tax |
|---|---|
| 401(k) Employee % (pre-tax or Roth) | After-Tax 401(k) % (Mega Backdoor Roth) |
| HSA (self-only or family, employee + employer) | ESPP % (capped by the $25k purchase limit) |
| Health FSA / Dependent Care FSA | Legal Plan |
| AD&D Insurance, Other Pre-Tax | LTD Offset |

### 🚀 401(k) Front-Load Tracker
- Paycheck-by-paycheck simulation of the 402(g), catch-up, 415(c) and 401(a)(17) limits
- **Employee** and **catch-up** progress bars with the max-out paycheck and date
- **Employer Match** — stops when you stop; warns if after-tax contributions crowd out match or deferrals
- **After-Tax (Mega Backdoor Roth)** — fills remaining 415(c) space
- **Phase comparison** — take-home during front-loading vs after max-out (withholding rises when the 401(k) stops)

### 💊 HSA Max Tracker
- Self-only or family limit, plus the 55+ catch-up
- Your contributions stop automatically so you + employer (Jan + Jul deposits) stay within the limit

### 🎯 401(k) Max-Out Projection
- Table showing salary needed to max out at your current contribution % in 4, 6, 8, 10, or 12 paychecks

### 📊 Annual Cash Flow & Paycheck Schedule
- **Annual cash take-home** (paychecks + cash bonus; RSUs counted as shares unless you sell at vest)
- **Monthly budget allowance**, **Phase 1 vs Phase 2**, **savings buffer** and a 12-month grid on real pay dates
- **Paycheck-by-paycheck table** with every deduction, tax and bonus/RSU event

### 🧾 Tax Refund Estimator
- Compares what's **actually withheld** (each paycheck + bonus/RSU + W-4 extra) with what you'll **owe** on your return
- Lists what's driving the difference: RSUs/bonus withheld at 22% in a higher bracket, Additional Medicare tax, credits phasing out, itemized deductions, extra W-4 withholding
- Suggests a W-4 line 4(c) amount; state refund/balance shown separately

### 💳 Debt Payoff Planner
- Multiple debt types: Credit Card, Student Loan, Car Loan, Personal Loan, Legal Fees, Medical, Other
- **Target payoff date** per debt with required monthly payment calculation
- **Avalanche vs Snowball** strategy comparison, using the annual surplus from the cash flow analysis

### 📤 Excel Export
- Styled sheet: first-paycheck waterfall, contribution tracker, front-load timeline, monthly cash flow, debt analysis
- Second sheet with **every paycheck** and bonus/RSU event
- Upload an existing `.xlsx` to append new sheets

### ⚙️ Tax Year & Data Freshness
- Year dropdown with built-in data for **2024–2027**; every section shows its source and the date it was checked
- Each section falls back independently: if a year isn't fully published yet, the missing parts use the previous year and are marked **est.**
- A banner appears in October–November when next year's figures are due and this copy doesn't have them

### 🌙 Theme · 💾 Presets · 🔗 Share · 🔀 What-If · 🖨️ Print · ✅ Validation
- Dark/light theme saved to `localStorage`
- Named presets and shareable URLs capture every field, budget item and debt (values are applied safely — shared links can't inject markup)
- What-If compares salary, 401(k) %, filing status, state, HSA and ESPP using the same engine
- Print-friendly layout and non-blocking input validation

## Project layout

| File | What it is |
|---|---|
| `index.html` | Markup and styles |
| `js/tax-data.js` | **Every number that changes by year** — federal brackets, deductions, limits, credits; state brackets; WA/CA payroll programs |
| `js/engine.js` | The calculation engine: one paycheck-by-paycheck simulation used by every view (no DOM) |
| `js/app.js` | Reads the form, runs the engine, renders the cards |
| `js/debt.js`, `js/excel-export.js`, `js/features.js` | Debt planner, Excel export, toolbar features and start-up |
| `tests/` | Engine tests — open `tests/index.html` in a browser, or run `node tests/run-node.mjs` |
| `scripts/check-tax-updates.mjs` | Checks irs.gov for newly published figures |
| `.github/workflows/` | `tests.yml` runs the tests on every push; `tax-data-check.yml` runs the checker weekly in Jan, May and Oct–Dec and opens an "Update tax data for YYYY" issue |

No build step. Works from GitHub Pages or straight from disk (`file://`).

## Updating tax data

The IRS publishes next year's numbers in stages: HSA limits in **May**, tax brackets/standard deduction/credits/FSA in **October–November** (Rev. Proc. "inflation adjustments for tax year N"), 401(k)/IRA limits in **November** (Notice "COLA increases"), and SSA announces the Social Security wage base in **mid-October**. The scheduled GitHub Action opens an issue with links once they appear.

1. In `js/tax-data.js`, copy the latest year under `FEDERAL` and update each section. Set `source` and `verified` on everything you touch. You can add sections one at a time — missing ones keep falling back to the previous year.
2. Add a few golden values from the IRS tables to `tests/engine.test.js` (the Rev. Proc. lists the tax at each bracket edge, e.g. "$213,290.50 plus 37% of the excess over $793,650").
3. Run `node tests/run-node.mjs` (or open `tests/index.html`) and push.

State brackets (`STATES`) come from the Tax Foundation's yearly table, and WA Paid Leave / CA SDI rates from paidleave.wa.gov and edd.ca.gov; update them when those are published (usually December–February).

## Limitations

Estimates, not tax advice. Not modeled: local taxes other than a flat rate, state exemption/credit phase-outs, AMT, investment income, self-employment, tips/overtime deductions, and other credits. HoH and married-separate filers use the single state schedule.

## License

Personal use.
