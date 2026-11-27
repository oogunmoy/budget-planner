/*
 * Engine tests. Shared by tests/index.html (browser) and tests/run-node.mjs (CI).
 * Golden values come from the IRS rate tables ("$X plus Y% of the excess over $Z").
 */
(function (root) {
    'use strict';
    const E = root.BudgetEngine;
    const TD = root.TAX_DATA;
    const tests = [];
    const test = (name, fn) => tests.push({ name, fn });

    function close(actual, expected, tol, msg) {
        const t = tol === undefined ? 0.01 : tol;
        if (!(Math.abs(actual - expected) <= t)) throw new Error(`${msg || 'value'}: expected ${expected} ±${t}, got ${actual}`);
    }
    function eq(actual, expected, msg) {
        if (actual !== expected) throw new Error(`${msg || 'value'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
    function ok(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
    const fed = (year, fs) => TD.FEDERAL[year].brackets.rates[fs];
    const plan = over => E.computePlan(Object.assign({ year: 2026, salary: 0, state: 'TX', filingStatus: 'single', payFrequency: 24, matchPct: 50 }, over));

    // ---------- Data integrity ----------
    test('every year has every section with a source and verified date', () => {
        for (const y of TD.availableYears()) {
            for (const s of TD.SECTIONS) {
                const sec = TD.FEDERAL[y][s];
                ok(sec, `${y} is missing ${s}`);
                ok(sec.source && sec.verified, `${y}.${s} needs source + verified`);
            }
        }
    });

    test('brackets ascend and run 10% to 37% for all filing statuses', () => {
        for (const y of TD.availableYears()) {
            for (const fs of ['single', 'married_jointly', 'married_separately', 'head_of_household']) {
                const b = fed(y, fs);
                eq(b.length, 7, `${y} ${fs} bracket count`);
                eq(b[0][0], 0, `${y} ${fs} first threshold`);
                eq(b[0][1], 0.10, `${y} ${fs} first rate`);
                eq(b[6][1], 0.37, `${y} ${fs} top rate`);
                for (let i = 1; i < b.length; i++) ok(b[i][0] > b[i - 1][0], `${y} ${fs} thresholds ascend`);
            }
        }
    });

    test('state table covers all 50 states + DC', () => {
        eq(Object.keys(TD.STATES.list).length, 51, 'state count');
        for (const [code, s] of Object.entries(TD.STATES.list)) {
            if (s.none) continue;
            ok(s.single.length && s.married.length, `${code} brackets`);
            eq(s.std.length, 2, `${code} std`);
            eq(s.exemption.length, 3, `${code} exemption`);
        }
    });

    test('resolveYear falls back per section for future years', () => {
        const r = TD.resolveYear(2028);
        eq(r.estimatedSections.length, TD.SECTIONS.length, 'all sections estimated');
        eq(r.sectionYears.retirement, 2027, 'falls back to 2027');
        eq(TD.resolveYear(2027).estimatedSections.length, 0, '2027 complete');
    });

    // ---------- Federal tax tables (golden values) ----------
    test('2026 tax tables match Rev. Proc. 2025-32', () => {
        close(E.bracketTax(50400, fed(2026, 'single')), 5800);
        close(E.bracketTax(105700, fed(2026, 'single')), 17966);
        close(E.bracketTax(201775, fed(2026, 'single')), 41024);
        close(E.bracketTax(640600, fed(2026, 'single')), 192979.25);
        close(E.bracketTax(768700, fed(2026, 'married_jointly')), 206583.50);
        close(E.bracketTax(384350, fed(2026, 'married_separately')), 103291.75);
        close(E.bracketTax(640600, fed(2026, 'head_of_household')), 191171);
        close(E.bracketTax(100000, fed(2026, 'single')), 16712);
    });

    test('2027 tax tables match Rev. Proc. 2026-35', () => {
        close(E.bracketTax(109125, fed(2027, 'single')), 18549);
        close(E.bracketTax(264550, fed(2027, 'single')), 60349);
        close(E.bracketTax(661375, fed(2027, 'single')), 199237.75);
        close(E.bracketTax(416650, fed(2027, 'married_jointly')), 84714);
        close(E.bracketTax(793650, fed(2027, 'married_jointly')), 213290.50);
        close(E.bracketTax(661350, fed(2027, 'head_of_household')), 197360);
        close(E.bracketTax(396825, fed(2027, 'married_separately')), 106645.25);
    });

    test('2027 limits match Notice 2026-66, Rev. Proc. 2026-24 and SSA', () => {
        const y = TD.FEDERAL[2027];
        eq(y.retirement.deferral, 25500); eq(y.retirement.total415, 75000);
        eq(y.retirement.catchUp50, 8500); eq(y.retirement.catchUp60to63, 11750);
        eq(y.retirement.compLimit, 375000); eq(y.retirement.rothCatchUpWageThreshold, 155000);
        eq(y.hsa.self, 4500); eq(y.hsa.family, 9000);
        eq(y.fica.ssWageBase, 192300);
        eq(y.brackets.standardDeduction.single, 16600); eq(y.brackets.standardDeduction.married_jointly, 33200);
        eq(y.brackets.standardDeduction.head_of_household, 24925);
    });

    // ---------- 401(k) ----------
    test('front-loading caps pre-tax 401(k) at the 402(g) limit in the tax math', () => {
        const p = plan({ salary: 200000, deferralPct: 30, state: 'WA' });
        close(p.totals.deferralRegular, 24500);
        close(p.totals.fedTaxableWages, 175500);
        eq(p.milestones.deferralMaxed.n, 10, 'maxed on paycheck 10');
        eq(p.milestones.deferralMaxed.label, 'May 31');
        close(p.liability.incomeTax, 30854, 0.5);
        close(p.totals.match, 12250);
        eq(p.paychecks[10].match, 0, 'match stops with deferrals');
    });

    test('after-tax fills the 415(c) limit; lost match is detected', () => {
        const p = plan({ salary: 300000, deferralPct: 50, afterTaxPct: 50 });
        close(p.totals.total415, 72000);
        close(p.lostMatch, 0);
        const q = plan({ salary: 300000, deferralPct: 10, afterTaxPct: 50 });
        close(q.totals.total415, 72000);
        ok(q.lostMatch > 1000, 'match lost when after-tax crowds it out');
        ok(q.lostDeferral > 1000, 'deferrals also blocked by 415(c)');
        ok(q.warnings.some(w => /crowding out/.test(w)), 'warns about crowd-out');
    });

    test('catch-up: 50+, 60–63 super catch-up and SECURE 2.0 Roth rule', () => {
        const a = plan({ salary: 200000, deferralPct: 30, age: 52 });
        close(a.totals.deferralRegular + a.totals.catchUp, 32500);
        close(a.totals.roth401k, 8000, 0.01, 'catch-up is Roth above $150k prior-year wages');
        close(a.totals.preTax401k, 24500);
        const b = plan({ salary: 200000, deferralPct: 30, age: 61 });
        close(b.totals.catchUp, 11250);
        const c = plan({ salary: 120000, deferralPct: 30, age: 52 });
        close(c.totals.preTax401k, 32500, 0.01, 'catch-up stays pre-tax under the threshold');
        const d = plan({ salary: 200000, deferralPct: 30, age: 45 });
        close(d.totals.catchUp, 0);
    });

    test('401(a)(17) compensation limit stops contributions', () => {
        const p = plan({ salary: 500000, afterTaxPct: 5 });
        close(p.totals.afterTax, 18000);
        ok(p.notes.some(n => /compensation limit/.test(n)));
    });

    // ---------- Payroll taxes ----------
    test('Social Security stops at the wage base mid-year', () => {
        const p = plan({ salary: 250000 });
        close(p.totals.ss, 184500 * 0.062);
        eq(p.milestones.ssCapped.n, 18);
        eq(p.paychecks[18].ss, 0);
    });

    test('Additional Medicare: withheld over $200k, owed over $250k for MFJ', () => {
        const p = plan({ salary: 300000, filingStatus: 'married_jointly' });
        close(p.totals.addlMedicare, 900);
        close(p.liability.addlMedicare, 450);
        ok(p.refund.drivers.some(d => /Additional Medicare/.test(d.label) && Math.abs(d.amount - 450) < 1));
    });

    test('WA Cares and WA Paid Leave (2027 rates)', () => {
        const p = plan({ year: 2027, salary: 100000, state: 'WA' });
        close(p.totals.programs.waCares, 580);
        close(p.totals.programs.waPfml, 100000 * 0.012 * 0.707);
        const q = plan({ year: 2027, salary: 100000, state: 'WA', waCaresExempt: true });
        eq(q.totals.programs.waCares, undefined, 'exempt removes WA Cares');
        const r = plan({ year: 2027, salary: 100000, state: 'WA', paidLeaveEmployerPaid: true });
        eq(r.totals.programs.waPfml, undefined, 'employer-paid plan removes WA Paid Leave');
        close(r.totals.programs.waCares, 580, 0.01, 'WA Cares still applies');
        const s = plan({ year: 2027, salary: 100000, state: 'CA', paidLeaveEmployerPaid: true });
        eq(s.totals.programs.caSdi, undefined, 'employer-paid plan removes CA SDI');
    });

    test('other taxable income is taxed at the top with nothing withheld', () => {
        const base = plan({ salary: 150000 });
        const p = plan({ salary: 150000, otherTaxableIncome: 5000 });
        close(p.liability.agi - base.liability.agi, 5000, 0.01, 'AGI');
        close(p.refund.federalWithheld, base.refund.federalWithheld, 0.01, 'no extra withholding');
        // $150k single: taxable income sits in the 24% bracket
        close(p.refund.federal - base.refund.federal, -1200, 1, 'refund drops by 24%');
        ok(p.refund.drivers.some(d => /Other taxable income/.test(d.label) && Math.abs(d.amount + 1200) < 1), 'driver explains it');
        close(p.cash.annualTakeHome, base.cash.annualTakeHome, 0.01, 'not cash');
        // Joint return: spouse, other-income and bonus slices don't overlap
        const j = plan({ salary: 100000, filingStatus: 'married_jointly', spouseWages: 100000, otherTaxableIncome: 10000, bonusAnnual: 20000 });
        ok(!j.refund.drivers.some(d => /timing/.test(d.label)), 'drivers add up without a reconciliation line');
        // Interest isn't earned income, so it can't raise the refundable child credit
        const k0 = plan({ salary: 12000, filingStatus: 'head_of_household', children: 2 });
        const k1 = plan({ salary: 12000, filingStatus: 'head_of_household', children: 2, otherTaxableIncome: 8000 });
        ok(k1.liability.credits.refundable <= k0.liability.credits.refundable + 0.01, 'refundable credit not raised by other income');
    });

    // ---------- Withholding vs. liability ----------
    test('mid-year raise applies from the 1st of the month', () => {
        const p = plan({ salary: 100000, raiseSalary: 120000, raiseMonth: 9 });
        close(p.totals.salary, 100000 * 16 / 24 + 120000 * 8 / 24, 0.01, 'year salary');
        close(p.paychecks.find(c => c.label === 'Aug 31').gross, 100000 / 24, 0.01, 'before');
        close(p.paychecks.find(c => c.label === 'Sep 15').gross, 5000, 0.01, 'after');
        ok(p.notes.some(t => /Salary changes/.test(t)), 'note');
        close(plan({ salary: 100000, raiseSalary: 120000, raiseMonth: 0 }).totals.salary, 100000, 0.01, 'no month = no raise');
    });

    test('ESPP from the bonus, and it stops at the purchase limit', () => {
        const p = plan({ salary: 100000, esppPct: 10, esppDiscountPct: 10, bonusAnnual: 20000, esppBonus: true });
        const b = p.supplemental.find(s => s.kind === 'bonus');
        close(b.espp, 2000, 0.01, 'bonus ESPP');
        close(p.totals.espp, 10000 + 2000, 0.01, 'year ESPP');
        eq(plan({ salary: 100000, esppPct: 10, bonusAnnual: 20000 }).supplemental[0].espp, 0, 'off by default');
        const q = plan({ salary: 300000, esppPct: 15, esppDiscountPct: 15 });
        close(q.totals.espp, 21250, 0.01, 'capped');
        eq(q.paychecks[23].espp, 0, 'stopped by December');
        ok(q.notes.some(t => /stops with the/.test(t)), 'note says when');
        close(plan({ salary: 300000, esppPct: 15, esppDiscountPct: 10, esppAnnualMax: 24000 }).totals.espp, 24000, 0.01, 'your plan\'s real yearly max');
    });

    test('withholding check: line 4(c) for a target refund and the penalty safe harbor', () => {
        const p = plan({ salary: 150000, w4Extra: 100, targetRefund: 600 });
        close(p.refund.federal, 2400, 1);
        close(p.refund.w4.recommendedExtra, 100 + (600 - 2400) / 24, 0.05, 'recommended');
        ok(p.refund.w4.safeHarbor.met, 'over-withheld is safe');
        const short = plan({ salary: 150000, otherTaxableIncome: 60000 });
        ok(!short.refund.w4.safeHarbor.met, 'big untaxed income misses the safe harbor');
        const fixed = plan({ salary: 150000, otherTaxableIncome: 60000, w4Extra: short.refund.w4.safeHarbor.minimumExtra + 0.01 });
        ok(fixed.refund.w4.safeHarbor.met, 'minimum extra meets it');
        const prior = plan({ salary: 150000, otherTaxableIncome: 60000, priorYearTax: 10000 });
        eq(prior.refund.w4.safeHarbor.basis, 'prior', 'a small prior-year tax is the lower bar');
        close(prior.refund.w4.safeHarbor.required, 11000, 0.01, '110% when last year\'s AGI is unknown');
        ok(prior.refund.w4.safeHarbor.met, 'prior-year rule met');
        close(plan({ salary: 150000, otherTaxableIncome: 60000, priorYearTax: 10000, priorYearAgi: 140000 }).refund.w4.safeHarbor.required, 10000, 0.01, '100% when last year\'s AGI was $150k or less');
        close(plan({ salary: 100000, priorYearTax: 10000, priorYearAgi: 160000 }).refund.w4.safeHarbor.priorFactor, 1.1, 0.001, '110% follows last year\'s AGI, not this year\'s');
    });

    test('steady salary: withholding matches liability (no phantom refund)', () => {
        close(plan({ salary: 120000, deferralPct: 6 }).refund.federal, 0, 1);
        close(plan({ salary: 200000, deferralPct: 30 }).refund.federal, 0, 1);
    });

    test('W-4 extra withholding becomes a refund', () => {
        close(plan({ salary: 120000, w4Extra: 100 }).refund.federal, 2400, 1);
    });

    test('2025 withholding tables used the pre-law standard deduction', () => {
        close(plan({ year: 2025, salary: 100000 }).refund.federal, 750 * 0.22, 1);
    });

    test('RSUs withheld at 22% in a higher bracket leave a balance due', () => {
        const p = plan({ salary: 200000, rsuAnnual: 100000 });
        ok(p.refund.federal < -5000, `expected to owe, got ${p.refund.federal}`);
        eq(p.supplemental.length, 4);
        close(p.cash.annualTakeHome, p.totals.paycheckTakeHome, 0.01, 'RSUs are not cash by default');
        ok(p.milestones.ssCapped.n < 18, 'RSU wages reach the SS cap sooner');
    });

    test('bonus: 22% supplemental withholding, paid as cash in its month', () => {
        const p = plan({ salary: 100000, bonusAnnual: 20000, bonusMonth: 9, bonus401k: false });
        const b = p.supplemental[0];
        close(b.fedWithholding, 4400);
        eq(b.month, 8);
        close(p.monthly[8].supplementalCash, b.net);
    });

    // ---------- Deductions & credits ----------
    test('child tax credit with phase-out', () => {
        close(plan({ salary: 150000, filingStatus: 'married_jointly', children: 2 }).liability.credits.childTaxCredit, 4400);
        const p = plan({ salary: 450000, filingStatus: 'married_jointly', children: 2 });
        close(p.liability.credits.childTaxCredit, 1900);
        ok(p.refund.drivers.some(d => /phase-out/.test(d.label) && Math.abs(d.amount + 2500) < 1), 'W-4 over-claim shows as a driver');
    });

    test('refundable credit counts unused other-dependent credit (Schedule 8812)', () => {
        const p = plan({ salary: 35000, filingStatus: 'head_of_household', children: 1, otherDependents: 1 });
        close(p.liability.ordinaryTax, 1085);
        close(p.liability.credits.total, 2700);
        close(p.liability.credits.refundable, 1615);
    });

    test('absurd years are clamped and cash-flow phases split by paycheck', () => {
        eq(E.computePlan({ year: 300000, salary: 50000, payFrequency: 26 }).year, new Date().getFullYear());
        const p = plan({ salary: 100000, deferralPct: 25.6 });
        ok(p.milestones.contributionsEnd && p.milestones.contributionsEnd.n === 23, 'max-out in December');
        eq(p.cash.phase2Paychecks, 1);
        ok(p.cash.phase2Average > p.cash.phase1Average, 'phase 2 has real take-home');
    });

    test('senior deduction with phase-out', () => {
        close(plan({ salary: 70000, age: 66 }).liability.senior, 6000);
        close(plan({ salary: 100000, age: 66 }).liability.senior, 4500);
        close(plan({ salary: 100000, age: 66 }).liability.standard, 16100 + 2050);
    });

    test('itemizing with state income tax counted toward the SALT cap', () => {
        const p = plan({ salary: 300000, state: 'CA', itemized: { mortgage: 20000 } });
        ok(p.liability.useItemized, 'itemizes');
        ok(p.liability.saltAllowed <= p.liability.saltCap + 0.01);
        ok(p.liability.saltPaid > 20000, 'CA income tax flows into SALT');
    });

    // ---------- State tax ----------
    test('state income tax uses 2026 brackets', () => {
        close(E.stateIncomeTax('CA', 100000, 'single', 0), 5070.42, 0.05);
        eq(E.stateIncomeTax('WA', 100000, 'single', 0), 0);
        eq(E.stateIncomeTax('TX', 100000, 'single', 0), 0);
        close(E.stateIncomeTax('PA', 100000, 'single', 0), 3070);
        const pa = plan({ salary: 100000, deferralPct: 10, state: 'PA' });
        close(pa.totals.stateTaxableWages, 100000, 0.01, 'PA taxes 401(k) deferrals');
    });

    // ---------- HSA / FSA / ESPP ----------
    test('HSA family + 55 catch-up, employer money reserved', () => {
        const p = plan({ year: 2027, salary: 120000, age: 56, hsaCoverage: 'family', hsaPerPaycheck: 500, hsaEmployerAnnual: 500 });
        eq(p.limits.hsa, 10000);
        close(p.totals.hsaEmployee, 9500);
        close(p.totals.hsaEmployer, 500);
    });

    test('ESPP $25k purchase cap and dependent-care FSA limit', () => {
        close(plan({ salary: 250000, esppPct: 15, esppDiscountPct: 10 }).totals.espp, 22500);
        close(plan({ salary: 100000, filingStatus: 'married_separately', dcfsaAnnual: 7500 }).totals.dcfsa, 3750);
    });

    // ---------- Pay schedules & cash flow ----------
    test('every pay frequency maps paychecks to real months', () => {
        for (const n of [12, 24, 26, 52]) {
            const p = plan({ salary: 120000, deferralPct: 20, payFrequency: n });
            eq(p.paychecks.length, n, `${n} paychecks`);
            ok(p.paychecks.every(c => c.date.getFullYear() === 2026), `${n} dates inside the year`);
            ok(p.monthly.every(m => m.paychecks >= 1), `${n}: every month has a paycheck`);
            const monthSum = p.monthly.reduce((s, m) => s + m.paycheckTakeHome, 0);
            close(monthSum, p.totals.paycheckTakeHome, 0.01, `${n}: months add up`);
        }
    });

    test('inputs are sanitized', () => {
        const p = E.computePlan({ year: 2026, salary: -5, payFrequency: 7, deferralPct: 'abc' });
        eq(p.payFrequency, 24);
        eq(p.totals.gross, 0);
    });

    // ---------- Works for any employer ----------
    test('custom payroll deductions follow their tax treatment', () => {
        const base = plan({ salary: 100000 });
        const s125 = plan({ salary: 100000, healthPremiums: 100 });
        close(base.totals.fedTaxableWages - s125.totals.fedTaxableWages, 2400, 0.01, 'premiums cut income tax');
        close(base.totals.ss - s125.totals.ss, 2400 * 0.062, 0.01, 'and FICA');
        const pre = plan({ salary: 100000, customDeductions: [{ name: 'Commuter', amount: 100, kind: 'pretax' }] });
        close(base.totals.fedTaxableWages - pre.totals.fedTaxableWages, 2400);
        close(base.totals.ss, pre.totals.ss, 0.01, 'pre-tax (non-125) still pays FICA');
        const post = plan({ salary: 100000, customDeductions: [{ name: 'Union dues', amount: 50, kind: 'posttax' }, { name: 'United Way', amount: 25, kind: 'charity' }] });
        close(post.totals.fedTaxableWages, base.totals.fedTaxableWages, 0.01, 'post-tax does not cut taxes');
        close(base.summary.first.takeHome - post.summary.first.takeHome, 75, 0.01);
        close(post.totals.charityPayroll, 600);
    });

    test('legacy AD&D / legal / LTD fields from old presets still count', () => {
        const p = plan({ salary: 100000, addInsurance: 10, legalPlan: 20, ltdOffset: 5 });
        eq(p.inputs.customDeductions.length, 3);
        close(p.totals.customPreTax, 240);
        close(p.totals.customPostTax, 600);
    });

    test('match capped at a % of pay, with and without year-end true-up', () => {
        close(plan({ salary: 100000, deferralPct: 10, matchPct: 100, matchCapPct: 4 }).totals.match, 4000);
        const noTrueUp = plan({ salary: 200000, deferralPct: 50, matchPct: 100, matchCapPct: 6 });
        ok(noTrueUp.missedMatch > 8000, `front-loading misses capped match (${noTrueUp.missedMatch})`);
        ok(noTrueUp.warnings.some(w => /true-up/.test(w)));
        const trueUp = plan({ salary: 200000, deferralPct: 50, matchPct: 100, matchCapPct: 6, matchTrueUp: true });
        close(trueUp.totals.match, 12000);
    });

    test('employer non-elective contribution counts toward 415(c)', () => {
        const p = plan({ salary: 100000, deferralPct: 10, matchPct: 0, employerContribPct: 3 });
        close(p.totals.employerContrib, 3000);
        close(p.totals.total415, 10000 + 3000);
    });

    test('two-income joint return: spouse wages, estimated withholding, W-4 Step 2', () => {
        const solo = plan({ salary: 100000, filingStatus: 'married_jointly' });
        const both = plan({ salary: 100000, filingStatus: 'married_jointly', spouseWages: 100000 });
        close(both.liability.agi, solo.liability.agi + 100000);
        ok(both.refund.federal < -1000, `both on MFJ tables under-withhold (${both.refund.federal})`);
        ok(both.refund.drivers.some(d => /Spouse/.test(d.label)));
        ok(both.liability.spouseShare > 0 && both.liability.householdTotal > both.liability.total, 'spouse share split out');
        ok(both.liability.effectiveRate < 0.35, `effective rate measured on your pay (${both.liability.effectiveRate})`);
        const step2 = plan({ salary: 100000, filingStatus: 'married_jointly', spouseWages: 100000, w4Step2: true });
        close(step2.refund.federal, 0, 600, 'Step 2 on both W-4s roughly balances');
        const known = plan({ salary: 100000, filingStatus: 'married_jointly', spouseWages: 100000, spouseWithholdingKnown: true, spouseFedWithholding: 20000 });
        close(known.refund.spouseWithheld, 20000);
        eq(plan({ salary: 100000, spouseWages: 100000 }).liability.agi, solo.liability.agi, 'spouse ignored unless filing jointly');
    });

    test('budget check: over on average, or only short in lean months', () => {
        const over = plan({ salary: 60000, monthlyExpenses: 10000 });
        ok(over.warnings.some(w => /more than your average take-home/.test(w)), 'over on average');
        // Front-loading 401(k) makes early paychecks small: fine on average, short early in the year
        const lean = plan({ salary: 200000, deferralPct: 50, monthlyExpenses: 7000 });
        ok(lean.cash.annualSurplus > 0, 'fits on average');
        ok(lean.cash.shortMonths.length > 0 && lean.cash.shortMonths[0] === 0, 'January is short');
        ok(lean.cash.bufferNeeded > 0 && lean.warnings.some(w => /fits on average, but/.test(w)), 'warns with a buffer');
        eq(plan({ salary: 200000, monthlyExpenses: 5000 }).cash.shortMonths.length, 0, 'steady pay covers every month');
    });

    test('other monthly income flows into cash flow only', () => {
        const p = plan({ salary: 60000, otherMonthlyIncome: 500 });
        close(p.cash.annualTakeHome - plan({ salary: 60000 }).cash.annualTakeHome, 6000);
        close(p.liability.agi, plan({ salary: 60000 }).liability.agi);
    });

    function run() {
        const results = [];
        for (const t of tests) {
            try { t.fn(); results.push({ name: t.name, ok: true }); }
            catch (e) { results.push({ name: t.name, ok: false, error: e.message }); }
        }
        return results;
    }

    root.BUDGET_TESTS = { tests, run };
})(typeof globalThis !== 'undefined' ? globalThis : this);
