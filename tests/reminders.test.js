/*
 * Stock-sale reminder tests. Adds to BUDGET_TESTS (loaded after engine.test.js).
 */
(function (root) {
    'use strict';
    const E = root.BudgetEngine;
    const R = root.StockReminders;
    const test = (name, fn) => root.BUDGET_TESTS.tests.push({ name, fn });
    const ok = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
    const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg || 'value'}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
    const close = (a, b, tol, msg) => { if (!(Math.abs(a - b) <= (tol == null ? 0.01 : tol))) throw new Error(`${msg || 'value'}: expected ${b} ±${tol}, got ${a}`); };
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const plan = over => E.computePlan(Object.assign({ year: 2027, salary: 150000, state: 'WA', filingStatus: 'single', payFrequency: 24 }, over));

    test('stock sales: RSUs alone are sold a few days after each vest', () => {
        const p = plan({ rsuAnnual: 40000, rsuSchedule: 'quarterly-mar', rsuAsCash: true });
        const s = R.saleSchedule(p);
        eq(s.map(x => ymd(x.date)).join(' '), '2027-03-18 2027-06-18 2027-09-18 2027-12-18', 'dates');
        const rsuNet = p.supplemental.filter(x => x.kind === 'rsu').reduce((a, x) => a + x.net, 0);
        close(s.reduce((a, x) => a + x.total, 0), rsuNet, 0.01, 'total is the net shares');
        ok(s.every(x => x.kind === 'RSUs' && x.espp === 0), 'RSU only');
    });

    test('stock sales: ESPP is sold ~10 days after each quarter-end purchase, discount taxed', () => {
        const p = plan({ esppPct: 10, esppDiscountPct: 15 });
        const s = R.saleSchedule(p);
        eq(s.map(x => ymd(x.date)).join(' '), '2027-04-10 2027-07-10 2027-10-10 2028-01-10', 'dates');
        close(s.reduce((a, x) => a + x.esppBought, 0), p.totals.espp, 0.01, 'every ESPP dollar is in a quarter');
        const q1 = s[0], gain = q1.esppBought / 0.85 - q1.esppBought;
        close(q1.espp, q1.esppBought + gain * (1 - p.liability.marginalRate), 0.01, 'after-tax proceeds');
        ok(q1.espp > q1.esppBought, 'selling returns more than was put in');
    });

    test('stock sales: one sale per quarter combines RSUs and ESPP; capped ESPP leaves RSUs alone', () => {
        const both = R.saleSchedule(plan({ rsuAnnual: 40000, rsuSchedule: 'quarterly-feb', esppPct: 10, esppDiscountPct: 10 }));
        eq(both.length, 4, 'four sales');
        eq(ymd(both[0].date), '2027-04-10', 'Q1 waits for the ESPP shares');
        eq(both[0].kind, 'RSUs + ESPP');
        ok(/RSUs vested Feb 15/.test(both[0].what) && /ESPP bought Mar 31/.test(both[0].what), both[0].what);
        // 15% of a large salary reaches the purchase cap before Q4: Q4 is just the December vest
        const capped = R.saleSchedule(plan({ salary: 183000, rsuAnnual: 38700, rsuSchedule: 'quarterly-mar', esppPct: 15, esppDiscountPct: 10, esppBonus: true, bonusAnnual: 38100, bonusMonth: 9 }));
        eq(capped[3].kind, 'RSUs', 'Q4 has no ESPP');
        eq(ymd(capped[3].date), '2027-12-18', 'Q4 date');
    });

    test('stock sales: nothing to sell without RSUs or ESPP', () => {
        eq(R.saleSchedule(plan({})).length, 0);
        eq(R.saleSchedule(null).length, 0);
    });

    test('stock sales: due from 3 days before until 21 days after, across New Year', () => {
        const s = R.saleSchedule(plan({ rsuAnnual: 40000, rsuSchedule: 'quarterly-mar', esppPct: 10 }));
        const keys = d => R.dueSales(s, d).map(x => x.dueKey).join(' ');
        eq(keys(new Date(2027, 3, 7)), '2027-Q1', 'three days early');
        eq(keys(new Date(2027, 4, 1)), '2027-Q1', 'three weeks late');
        eq(keys(new Date(2027, 4, 2)), '', 'too late');
        eq(keys(new Date(2028, 0, 20)), '2028-Q4', 'January reminder for the December quarter');
        eq(keys(new Date(2028, 3, 12)), '2028-Q1', 'repeats every year');
    });

    test('stock sales: calendar file is valid, folded, ASCII and repeats yearly', () => {
        const s = R.saleSchedule(plan({ rsuAnnual: 40000, rsuSchedule: 'quarterly-mar', esppPct: 10 }));
        const ics = R.buildIcs(s, { now: new Date(Date.UTC(2026, 10, 28, 17, 0, 0)), appUrl: 'https://example.github.io/budget-planner/' });
        ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'), 'wrapped');
        ok(!/[^\r]\n/.test(ics), 'CRLF line endings only');
        ok(/^[\x00-\x7f]*$/.test(ics), 'ASCII only');
        ok(ics.split('\r\n').every(l => l.length <= 75), 'lines folded at 75');
        eq((ics.match(/BEGIN:VEVENT/g) || []).length, 4, 'one event per sale');
        eq((ics.match(/RRULE:FREQ=YEARLY/g) || []).length, 4, 'each repeats yearly');
        eq((ics.match(/BEGIN:VALARM/g) || []).length, 4, 'each has an alert');
        ok(ics.includes('DTSTART:20270410T090000'), 'Q1 at 9:00 local');
        ok(ics.includes('UID:budget-builder-stock-sale-q1@budget-builder'), 'stable UID');
        ok(ics.includes('DTSTAMP:20261128T170000Z'), 'UTC stamp');
        const unfolded = ics.replace(/\r\n /g, '');
        ok(/SUMMARY:Sell Q1 stock \(RSUs \+ ESPP\)/.test(unfolded), 'summary');
        ok(/DESCRIPTION:Time to sell your Q1 shares: RSUs vested Mar 15 \+ ESPP bought Mar 31\.\\n2027 estimate after tax: about \$[\d\\,]+/.test(unfolded), 'description with escaped commas');
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
