/*
 * Budget Builder — quarterly stock-sale reminders (no DOM; shared by the app and tests).
 * Works out when RSU and ESPP shares are ready to sell and roughly what they bring in after
 * tax, and writes a calendar file (.ics) so the phone's own calendar does the reminding —
 * the app has no server, so this is how a reminder reaches a device.
 */
(function (root) {
    'use strict';

    // ESPP shares are bought on the last trading day of each quarter and usually reach the
    // brokerage account within about a week; RSU shares a couple of days after they vest.
    const ESPP_SETTLE_DAYS = 10;
    const RSU_SETTLE_DAYS = 3;
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const quarterEnd = (year, q) => new Date(year, q * 3 + 3, 0);
    const quarterOf = month => Math.floor(month / 3);
    const shortDate = d => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
    const money = n => '$' + Math.round(n).toLocaleString('en-US');

    /**
     * One sale per quarter: the RSUs that vested in it plus the ESPP shares bought at its end.
     * ESPP proceeds assume the shares are sold right away, so the discount is taxed as ordinary
     * income at the federal marginal rate. Quarters with nothing to sell are left out.
     */
    function saleSchedule(plan) {
        if (!plan || !plan.inputs) return [];
        const year = plan.year;
        const discount = Math.min(0.5, Math.max(0, (plan.inputs.esppDiscountPct || 0) / 100));
        const rate = plan.liability && Number.isFinite(plan.liability.marginalRate) ? plan.liability.marginalRate : 0;
        const sales = [];
        for (let q = 0; q < 4; q++) {
            const vests = (plan.supplemental || []).filter(s => s.kind === 'rsu' && quarterOf(s.month) === q);
            const rsu = vests.reduce((a, s) => a + (s.net || 0), 0);
            const bought = (plan.paychecks || []).concat(plan.supplemental || [])
                .filter(p => quarterOf(p.month) === q)
                .reduce((a, p) => a + (p.espp || 0), 0);
            const esppValue = bought / (1 - discount);
            const espp = bought + (esppValue - bought) * (1 - rate);
            if (rsu < 1 && espp < 1) continue;
            const lastVest = vests.length ? vests[vests.length - 1].date : null;
            let date = bought >= 1 ? addDays(quarterEnd(year, q), ESPP_SETTLE_DAYS) : addDays(lastVest, RSU_SETTLE_DAYS);
            if (lastVest && addDays(lastVest, RSU_SETTLE_DAYS) > date) date = addDays(lastVest, RSU_SETTLE_DAYS);
            const parts = [];
            if (vests.length) parts.push(`RSUs vested ${vests.map(v => shortDate(v.date)).join(', ')}`);
            if (bought >= 1) parts.push(`ESPP bought ${shortDate(quarterEnd(year, q))}`);
            sales.push({
                key: `Q${q + 1}`, quarter: q + 1, year, label: `Q${q + 1} ${year}`, date,
                rsu, espp, esppBought: bought, total: rsu + espp, what: parts.join(' + '),
                kind: rsu >= 1 && espp >= 1 ? 'RSUs + ESPP' : rsu >= 1 ? 'RSUs' : 'ESPP'
            });
        }
        return sales;
    }

    /**
     * Sales due around `today`. Reminders repeat every year on the same date, so a sale counts
     * as due from a few days before its date this year (or last year, near New Year) until
     * `graceDays` after it.
     */
    function dueSales(sales, today, opts) {
        const o = opts || {};
        const before = o.leadDays == null ? 3 : o.leadDays;
        const after = o.graceDays == null ? 21 : o.graceDays;
        const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
        const out = [];
        for (const s of sales) {
            for (const y of [t.getFullYear() - 1, t.getFullYear()]) {
                const d = new Date(y, s.date.getMonth(), s.date.getDate());
                const days = Math.round((t - d) / 86400000);
                if (days >= -before && days <= after) out.push(Object.assign({}, s, { dueDate: d, dueKey: `${y}-${s.key}` }));
            }
        }
        return out;
    }

    // ---------- Calendar file (RFC 5545) ----------
    const pad = n => String(n).padStart(2, '0');
    const icsLocal = (d, h, m) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(h)}${pad(m)}00`;
    const icsUtc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    // Plain ASCII keeps the 75-octet line folding exact
    const ascii = s => String(s).replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7e\n]/g, '');
    const esc = s => ascii(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    function fold(line) {
        if (line.length <= 75) return line;
        const parts = [line.slice(0, 75)];
        for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
        return parts.join('\r\n');
    }

    /**
     * One event per quarterly sale, each repeating every year on its date at 9:00 local time
     * with an alert. Stable UIDs mean importing a newer file updates the same reminders in
     * calendars that honor UIDs.
     */
    function buildIcs(sales, opts) {
        const o = opts || {};
        const stamp = icsUtc(o.now || new Date());
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Budget Builder//Stock sale reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
        for (const s of sales) {
            const desc = [
                `Time to sell your ${s.key} shares: ${s.what}.`,
                `${s.year} estimate after tax: about ${money(s.total)}` +
                    (s.kind === 'RSUs + ESPP' ? ` (RSUs ${money(s.rsu)} + ESPP ${money(s.espp)})` : '') + '.',
                'Sell in your brokerage account, then move the cash to checking.',
                o.appUrl ? `Budget Builder: ${o.appUrl}` : ''
            ].filter(Boolean).join('\n');
            lines.push(
                'BEGIN:VEVENT',
                `UID:budget-builder-stock-sale-${s.key.toLowerCase()}@budget-builder`,
                `DTSTAMP:${stamp}`,
                `DTSTART:${icsLocal(s.date, 9, 0)}`,
                'DURATION:PT15M',
                'RRULE:FREQ=YEARLY',
                `SUMMARY:${esc(`Sell ${s.key} stock (${s.kind})`)}`,
                `DESCRIPTION:${esc(desc)}`,
                'TRANSP:TRANSPARENT',
                'BEGIN:VALARM',
                'ACTION:DISPLAY',
                `DESCRIPTION:${esc(`Sell ${s.key} stock`)}`,
                'TRIGGER:PT0S',
                'END:VALARM',
                'END:VEVENT'
            );
        }
        lines.push('END:VCALENDAR');
        return lines.map(fold).join('\r\n') + '\r\n';
    }

    root.StockReminders = { saleSchedule, dueSales, buildIcs, ESPP_SETTLE_DAYS, RSU_SETTLE_DAYS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
