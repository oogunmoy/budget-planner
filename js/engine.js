/*
 * Budget Builder — calculation engine
 *
 * One paycheck-by-paycheck simulation that every view (summary, front-load
 * tracker, cash flow, refund estimator, What-If, debt planner, Excel export)
 * reads from. No DOM access, so it runs in the browser and in Node tests.
 */
(function (root) {
    'use strict';

    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // 0-based months in which RSUs vest.
    const RSU_SCHEDULES = {
        'quarterly-feb': { label: 'Quarterly (Feb, May, Aug, Nov)', months: [1, 4, 7, 10] },
        'quarterly-mar': { label: 'Quarterly (Mar, Jun, Sep, Dec)', months: [2, 5, 8, 11] },
        'quarterly-jan': { label: 'Quarterly (Jan, Apr, Jul, Oct)', months: [0, 3, 6, 9] },
        'monthly': { label: 'Monthly', months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
        'semiannual': { label: 'Twice a year (Mar, Sep)', months: [2, 8] },
        'annual': { label: 'Once a year (Mar)', months: [2] }
    };

    const DEFAULTS = {
        year: new Date().getFullYear(),
        salary: 0,
        // Optional mid-year change: new annual salary from the 1st of raiseMonth (1–12).
        raiseSalary: 0,
        raiseMonth: 0,
        payFrequency: 24,
        filingStatus: 'single',
        state: 'TX',
        age: 0,
        deferralPct: 0,
        deferralType: 'pretax',
        matchPct: 0,
        matchCapPct: 0,
        matchTrueUp: false,
        employerContribPct: 0,
        afterTaxPct: 0,
        esppPct: 0,
        esppDiscountPct: 15,
        esppBonus: false,
        // Optional: the most your plan actually lets you put in per year (overrides the estimate below)
        esppAnnualMax: 0,
        hsaPerPaycheck: 0,
        hsaEmployerAnnual: 0,
        hsaCoverage: 'self',
        healthFsaPerPaycheck: 0,
        dcfsaAnnual: 0,
        healthPremiums: 0,
        customDeductions: [],
        w4Extra: 0,
        w4ClaimDependents: true,
        w4Step2: false,
        // Withholding check: the refund you're aiming for, and last year's total tax (Form 1040 line 24) and AGI (line 11)
        targetRefund: 0,
        priorYearTax: 0,
        priorYearAgi: 0,
        bonusAnnual: 0,
        bonusMonth: 9,
        bonus401k: true,
        rsuAnnual: 0,
        rsuSchedule: 'quarterly-feb',
        rsuAsCash: false,
        children: 0,
        otherDependents: 0,
        priorYearHighEarner: 'auto',
        spouseWages: 0,
        spouseFedWithholding: 0,
        spouseWithholdingKnown: false,
        otherMonthlyIncome: 0,
        // Taxable but nothing withheld: imputed income, ESPP sale income, interest, side work.
        otherTaxableIncome: 0,
        itemized: { salt: 0, mortgage: 0, charitable: 0, other: 0 },
        localTaxPct: 0,
        waCaresExempt: false,
        paidLeaveEmployerPaid: false,
        monthlyExpenses: 0
    };

    // pretax: reduces income tax only (e.g. some insurance); section125: also skips FICA
    // (medical/dental/vision premiums); posttax: after taxes; charity: after taxes, deductible gift.
    const DEDUCTION_KINDS = ['pretax', 'section125', 'posttax', 'charity'];

    // Older presets/share links stored these employer-specific fields.
    const LEGACY_DEDUCTIONS = [
        ['addInsurance', 'AD&D insurance', 'pretax'],
        ['otherPreTax', 'Other pre-tax', 'pretax'],
        ['legalPlan', 'Legal plan', 'posttax'],
        ['ltdOffset', 'LTD offset', 'posttax']
    ];

    const EPS = 0.005;

    function num(v, fallback) {
        const n = typeof v === 'number' ? v : parseFloat(v);
        return Number.isFinite(n) ? n : fallback;
    }

    // Keeps shared links/presets from feeding absurd years into Date math.
    function yearRange() {
        const ys = root.TAX_DATA.availableYears();
        return { min: ys[0], max: Math.max(ys[ys.length - 1], new Date().getFullYear()) + 5 };
    }

    function clampYear(y) {
        const r = yearRange();
        const n = Math.round(Number(y));
        return Number.isFinite(n) && n >= r.min && n <= r.max ? n : new Date().getFullYear();
    }

    function normalizeInputs(raw) {
        const r = raw || {};
        const out = {};
        for (const k of Object.keys(DEFAULTS)) {
            const d = DEFAULTS[k];
            if (typeof d === 'number') out[k] = Math.max(0, num(r[k], d));
            else if (typeof d === 'boolean') out[k] = r[k] === undefined ? d : !!r[k];
            else if (Array.isArray(d)) out[k] = Array.isArray(r[k]) ? r[k] : [];
            else if (typeof d === 'object') out[k] = Object.assign({}, d, r[k] || {});
            else out[k] = r[k] === undefined || r[k] === '' ? d : String(r[k]);
        }
        for (const k of Object.keys(out.itemized)) out.itemized[k] = Math.max(0, num(out.itemized[k], 0));
        out.customDeductions = out.customDeductions
            .map(d => ({ name: String((d && d.name) || 'Deduction').slice(0, 60), amount: Math.max(0, num(d && d.amount, 0)), kind: DEDUCTION_KINDS.includes(d && d.kind) ? d.kind : 'posttax' }))
            .filter(d => d.amount > 0);
        for (const [key, name, kind] of LEGACY_DEDUCTIONS) {
            const v = Math.max(0, num(r[key], 0));
            if (v > 0) out.customDeductions.push({ name, amount: v, kind });
        }
        out.year = clampYear(out.year);
        if (![12, 24, 26, 52].includes(out.payFrequency)) out.payFrequency = 24;
        out.bonusMonth = Math.min(12, Math.max(1, Math.round(out.bonusMonth) || 9));
        out.children = Math.round(out.children);
        out.otherDependents = Math.round(out.otherDependents);
        out.age = Math.round(out.age);
        out.esppDiscountPct = Math.min(50, out.esppDiscountPct);
        out.raiseMonth = Math.min(12, Math.round(out.raiseMonth));
        if (!(out.raiseSalary > 0) || out.raiseMonth < 1) { out.raiseSalary = 0; out.raiseMonth = 0; }
        if (out.filingStatus !== 'married_jointly') { out.spouseWages = 0; out.spouseFedWithholding = 0; }
        return out;
    }

    function bracketTax(income, brackets) {
        if (!(income > 0) || !brackets) return 0;
        let tax = 0;
        for (let i = 0; i < brackets.length; i++) {
            const lo = brackets[i][0];
            const rate = brackets[i][1];
            const hi = i + 1 < brackets.length ? brackets[i + 1][0] : Infinity;
            if (income <= lo) break;
            tax += (Math.min(income, hi) - lo) * rate;
        }
        return tax;
    }

    function marginalRate(income, brackets) {
        let r = 0;
        for (const [lo, rate] of brackets) if (income > lo) r = rate;
        return r;
    }

    function stateIncomeTax(stateCode, taxableWages, filingStatus, dependents) {
        const s = root.TAX_DATA.STATES.list[stateCode];
        if (!s || s.none || !(taxableWages > 0)) return 0;
        const m = filingStatus === 'married_jointly' ? 1 : 0;
        const brackets = m ? s.married : s.single;
        const deduction = s.std[m] + s.exemption[m] + (dependents || 0) * s.exemption[2];
        const credit = s.exemptionCredit[m] + (dependents || 0) * s.exemptionCredit[2];
        return Math.max(0, bracketTax(Math.max(0, taxableWages - deduction), brackets) - credit);
    }

    function payDates(year, freq) {
        const dates = [];
        if (freq === 24) {
            for (let m = 0; m < 12; m++) {
                dates.push(new Date(year, m, 15));
                dates.push(new Date(year, m + 1, 0));
            }
        } else if (freq === 12) {
            for (let m = 0; m < 12; m++) dates.push(new Date(year, m + 1, 0));
        } else {
            const step = freq === 52 ? 7 : 14;
            let day = 1;
            while (day <= 7 && new Date(year, 0, day).getDay() !== 5) day++; // first Friday
            for (let i = 0; i < freq; i++) dates.push(new Date(year, 0, day + i * step));
        }
        return dates;
    }

    function fmtDate(d) {
        return MONTHS[d.getMonth()] + ' ' + d.getDate();
    }

    function computePlan(rawInputs) {
        const TD = root.TAX_DATA;
        const C = TD.CONSTANTS;
        const inp = normalizeInputs(rawInputs);
        const yd = TD.resolveYear(inp.year);
        const fs = inp.filingStatus in yd.brackets.rates ? inp.filingStatus : 'single';
        const n = inp.payFrequency;
        const R = yd.retirement, H = yd.hsa, F = yd.fsa, B = yd.brackets, D = yd.deductions, CR = yd.credits;
        const ssWageBase = yd.fica.ssWageBase;
        const rates = B.rates[fs];
        const state = TD.STATES.list[inp.state] || { name: inp.state, none: true };
        const programs = TD.statePrograms(inp.state, inp.year, inp);
        const dependents = inp.children + inp.otherDependents;
        const age = inp.age;
        const warnings = [];
        const notes = [];

        // ---- Salary, including an optional mid-year raise ----
        const dates = payDates(inp.year, n);
        const raiseFrom = inp.raiseMonth > 0 ? new Date(inp.year, inp.raiseMonth - 1, 1) : null;
        const salaryOn = d => (raiseFrom && d >= raiseFrom ? inp.raiseSalary : inp.salary);
        const annualSalary = dates.reduce((s, d) => s + salaryOn(d) / n, 0);

        // ---- Limits that depend on the person ----
        let catchUpLimit = 0;
        if (age >= C.ages.catchUp) {
            catchUpLimit = (age >= C.ages.superCatchUpFrom && age <= C.ages.superCatchUpTo && R.catchUp60to63) ? R.catchUp60to63 : R.catchUp50;
        }
        const estFicaWages = annualSalary + inp.bonusAnnual + inp.rsuAnnual;
        const rothCatchUpRequired = catchUpLimit > 0 && !!R.rothCatchUpWageThreshold && (
            inp.priorYearHighEarner === 'yes' ||
            (inp.priorYearHighEarner === 'auto' && estFicaWages > R.rothCatchUpWageThreshold));
        const hsaLimit = (inp.hsaCoverage === 'family' ? H.family : H.self) + (age >= C.ages.hsaCatchUp ? H.catchUp55 : 0);
        const hsaEmployerAnnual = Math.min(inp.hsaEmployerAnnual, hsaLimit);
        const hsaEmployeeCap = Math.max(0, hsaLimit - hsaEmployerAnnual);
        const dcfsaLimit = fs === 'married_separately' ? F.dependentCareMfs : F.dependentCare;
        const dcfsaAnnual = Math.min(inp.dcfsaAnnual, dcfsaLimit);
        // The $25,000 limit counts shares at the price when each purchase period starts; with a flat price that's this many dollars.
        const esppCap = inp.esppAnnualMax > 0 ? inp.esppAnnualMax : C.esppAnnualLimit * (1 - inp.esppDiscountPct / 100);
        const w4Credits = inp.w4ClaimDependents ? inp.children * CR.childTaxCredit + inp.otherDependents * CR.otherDependentCredit : 0;
        const baseWithholdingStd = (B.withholdingStandardDeduction || B.standardDeduction)[fs];
        // W-4 Step 2 (multiple jobs / working spouse): Pub. 15-T halves the bracket widths and standard amount.
        const withholdingRates = inp.w4Step2 ? rates.map(([t, r]) => [t / 2, r]) : rates;
        const withholdingStd = inp.w4Step2 ? baseWithholdingStd / 2 : baseWithholdingStd;

        // Other payroll deductions, per paycheck, by tax treatment
        const perKind = kind => inp.customDeductions.filter(d => d.kind === kind).reduce((s, d) => s + d.amount, 0);
        const customPreTax = perKind('pretax');
        const customSection125 = perKind('section125') + inp.healthPremiums;
        const customPostTax = perKind('posttax');
        const charityPayroll = perKind('charity');

        if (inp.dcfsaAnnual > dcfsaLimit) warnings.push(`Dependent care FSA is capped at ${money(dcfsaLimit)} for ${inp.year}; using that amount.`);
        if (inp.hsaEmployerAnnual > hsaLimit) warnings.push(`Employer HSA money (${money(inp.hsaEmployerAnnual)}) is more than the ${money(hsaLimit)} limit.`);
        if (rothCatchUpRequired) {
            notes.push(inp.priorYearHighEarner === 'yes'
                ? `Catch-up contributions are treated as Roth (after-tax): your prior-year FICA wages were over ${money(R.rothCatchUpWageThreshold)} (SECURE 2.0).`
                : `Catch-up contributions are treated as Roth (after-tax) because pay like this year's would put last year's FICA wages over ${money(R.rothCatchUpWageThreshold)} (SECURE 2.0). Change "Catch-up must be Roth?" if that's not right.`);
        }

        // ---- Timeline of pay events ----
        const julyIdx = dates.findIndex(d => d.getMonth() >= 6);
        const events = dates.map((d, i) => ({ kind: 'regular', date: d, index: i + 1, rank: 0 }));
        if (inp.bonusAnnual > 0) {
            const m = inp.bonusMonth - 1;
            const onPayday = dates.find(d => d.getMonth() === m);
            events.push({ kind: 'bonus', label: 'Bonus', date: onPayday || new Date(inp.year, m, 15), amount: inp.bonusAnnual, cash: true, eligible401k: inp.bonus401k, rank: 1 });
        }
        if (inp.rsuAnnual > 0) {
            const sched = RSU_SCHEDULES[inp.rsuSchedule] || RSU_SCHEDULES['quarterly-feb'];
            const per = inp.rsuAnnual / sched.months.length;
            for (const m of sched.months) {
                events.push({ kind: 'rsu', label: 'RSU vest', date: new Date(inp.year, m, 15), amount: per, cash: inp.rsuAsCash, eligible401k: false, rank: 2 });
            }
        }
        events.sort((a, b) => (a.date - b.date) || (a.rank - b.rank));

        // ---- Year-to-date accumulators ----
        const ytd = {
            comp401k: 0, deferral: 0, catchUp: 0, match: 0, employer: 0, afterTax: 0,
            hsaEmployee: 0, hsaEmployer: 0, healthFsa: 0, dcfsa: 0, espp: 0,
            ssWages: 0, medWages: 0, supplementalFed: 0, supplementalState: 0,
            program: {}
        };
        const room415 = () => Math.max(0, R.total415 - ytd.deferral - ytd.match - ytd.employer - ytd.afterTax);
        let lostMatch = 0;
        let lostDeferral = 0;
        let compLimitHit = false;
        let esppCapped = false;
        let esppStop = null;
        let hsaCapped = false;

        // Rough annual regular state wages, used to price state tax on bonuses/RSUs.
        const estPreTaxDeferral = inp.deferralType === 'roth' ? 0
            : Math.min(annualSalary * inp.deferralPct / 100, R.deferral + (rothCatchUpRequired ? 0 : catchUpLimit));
        const stateBaseline = Math.max(0, annualSalary
            - (state.taxes401k ? 0 : estPreTaxDeferral)
            - (state.taxesHsa ? 0 : Math.min(inp.hsaPerPaycheck * n, hsaEmployeeCap))
            - Math.min(inp.healthFsaPerPaycheck * n, F.health) - dcfsaAnnual
            - (customPreTax + customSection125) * n);

        function contribute401k(amount) {
            const comp = Math.min(amount, Math.max(0, R.compLimit - ytd.comp401k));
            if (comp < amount - EPS && (inp.deferralPct > 0 || inp.afterTaxPct > 0 || inp.employerContribPct > 0)) compLimitHit = true;
            ytd.comp401k += comp;
            const desired = comp * inp.deferralPct / 100;
            // Elective deferrals count toward 415(c) too; catch-ups do not.
            const regularWanted = Math.min(desired, Math.max(0, R.deferral - ytd.deferral));
            const regular = Math.min(regularWanted, room415());
            lostDeferral += regularWanted - regular;
            ytd.deferral += regular;
            const catchUp = catchUpLimit > 0 ? Math.min(desired - regularWanted, Math.max(0, catchUpLimit - ytd.catchUp)) : 0;
            ytd.catchUp += catchUp;
            // Match: X% of what you defer, optionally only on deferrals up to Y% of this paycheck's pay.
            const matchable = inp.matchCapPct > 0 ? Math.min(regularWanted, comp * inp.matchCapPct / 100) : regularWanted;
            const matchWanted = matchable * inp.matchPct / 100;
            const match = Math.min(matchWanted, room415());
            ytd.match += match;
            lostMatch += matchWanted - match;
            const employer = Math.min(comp * inp.employerContribPct / 100, room415());
            ytd.employer += employer;
            const afterTaxWanted = comp * inp.afterTaxPct / 100;
            const afterTax = Math.min(afterTaxWanted, room415());
            ytd.afterTax += afterTax;
            const regularPreTax = inp.deferralType === 'roth' ? 0 : regular;
            const catchUpPreTax = (inp.deferralType === 'roth' || rothCatchUpRequired) ? 0 : catchUp;
            return {
                regular, catchUp, match, employer, afterTax, afterTaxWanted,
                preTax: regularPreTax + catchUpPreTax,
                roth: regular + catchUp - regularPreTax - catchUpPreTax
            };
        }

        function payFica(wages) {
            const ssTaxable = Math.min(wages, Math.max(0, ssWageBase - ytd.ssWages));
            ytd.ssWages += ssTaxable;
            const before = ytd.medWages;
            ytd.medWages += wages;
            const thr = C.fica.addlMedicareWithholdingThreshold;
            const over = Math.max(0, ytd.medWages - thr) - Math.max(0, before - thr);
            return { ss: ssTaxable * C.fica.ssRate, medicare: wages * C.fica.medicareRate, addlMedicare: over * C.fica.addlMedicareRate };
        }

        function payPrograms(gross, ficaWages) {
            const out = {};
            for (const p of programs) {
                let base = p.basis === 'fica' ? ficaWages : gross;
                if (p.capToSsWageBase) {
                    const used = ytd.program[p.id] || 0;
                    base = Math.min(base, Math.max(0, ssWageBase - used));
                    ytd.program[p.id] = used + base;
                }
                out[p.id] = base * p.rate;
            }
            return out;
        }

        const sum = obj => Object.values(obj).reduce((a, b) => a + b, 0);
        const paychecks = [];
        const supplemental = [];
        const zero401k = { regular: 0, catchUp: 0, match: 0, employer: 0, afterTax: 0, afterTaxWanted: 0, preTax: 0, roth: 0 };

        for (const ev of events) {
            if (ev.kind === 'regular') {
                const gross = salaryOn(ev.date) / n;
                const k = gross > 0 ? contribute401k(gross) : zero401k;
                const hsaEmployer = (ev.index === 1 || ev.index === julyIdx + 1) ? hsaEmployerAnnual / 2 : 0;
                ytd.hsaEmployer += hsaEmployer;
                const hsa = Math.min(inp.hsaPerPaycheck, Math.max(0, hsaEmployeeCap - ytd.hsaEmployee));
                if (hsa < inp.hsaPerPaycheck - EPS) hsaCapped = true;
                ytd.hsaEmployee += hsa;
                const healthFsa = Math.min(inp.healthFsaPerPaycheck, Math.max(0, F.health - ytd.healthFsa));
                ytd.healthFsa += healthFsa;
                const dcfsa = Math.min(dcfsaAnnual / n, Math.max(0, dcfsaAnnual - ytd.dcfsa));
                ytd.dcfsa += dcfsa;
                const esppWanted = gross * inp.esppPct / 100;
                const espp = Math.min(esppWanted, Math.max(0, esppCap - ytd.espp));
                if (espp < esppWanted - EPS) { esppCapped = true; if (!esppStop) esppStop = ev.date; }
                ytd.espp += espp;
                const otherPreTax = customPreTax;
                const section125 = hsa + healthFsa + dcfsa + customSection125;
                const fedTaxable = Math.max(0, gross - k.preTax - section125 - otherPreTax);
                const ficaWages = Math.max(0, gross - section125);
                const stateTaxable = fedTaxable + (state.taxes401k ? k.preTax : 0) + (state.taxesHsa ? hsa : 0);

                const fedWithholding = gross > 0
                    ? Math.max(0, bracketTax(fedTaxable * n - withholdingStd, withholdingRates) - w4Credits) / n + inp.w4Extra
                    : 0;
                const fica = payFica(ficaWages);
                const stateWithholding = stateIncomeTax(inp.state, stateTaxable * n, fs, dependents) / n;
                const localWithholding = stateTaxable * inp.localTaxPct / 100;
                const prog = payPrograms(gross, ficaWages);
                const postTax = k.roth + k.afterTax + espp + customPostTax + charityPayroll;
                const taxes = fedWithholding + fica.ss + fica.medicare + fica.addlMedicare + stateWithholding + localWithholding + sum(prog);
                const takeHome = gross - k.preTax - section125 - otherPreTax - taxes - postTax;

                paychecks.push({
                    n: ev.index, date: ev.date, label: fmtDate(ev.date), month: ev.date.getMonth(),
                    gross, deferralRegular: k.regular, catchUp: k.catchUp, preTax401k: k.preTax, roth401k: k.roth,
                    match: k.match, employerContrib: k.employer, afterTax: k.afterTax, afterTaxWanted: k.afterTaxWanted,
                    hsa, hsaEmployer, healthFsa, dcfsa, healthPremiums: inp.healthPremiums,
                    customPreTax, customSection125: customSection125 - inp.healthPremiums, customPostTax, charity: charityPayroll,
                    espp,
                    fedTaxable, ficaWages, stateTaxable,
                    fedWithholding, ss: fica.ss, medicare: fica.medicare, addlMedicare: fica.addlMedicare,
                    stateWithholding, localWithholding, programs: prog, taxes,
                    preTaxTotal: k.preTax + section125 + otherPreTax, postTaxTotal: postTax, takeHome,
                    ytd: { deferral: ytd.deferral, catchUp: ytd.catchUp, match: ytd.match, employer: ytd.employer, afterTax: ytd.afterTax, ssWages: ytd.ssWages, hsa: ytd.hsaEmployee + ytd.hsaEmployer }
                });
            } else {
                const amount = ev.amount;
                const k = ev.eligible401k ? contribute401k(amount) : zero401k;
                const fedTaxable = Math.max(0, amount - k.preTax);
                const SW = C.supplementalWithholding;
                const before = ytd.supplementalFed;
                ytd.supplementalFed += fedTaxable;
                const overMillion = Math.max(0, ytd.supplementalFed - SW.millionThreshold) - Math.max(0, before - SW.millionThreshold);
                const fedWithholding = (fedTaxable - overMillion) * SW.rate + overMillion * SW.overMillionRate;
                const fica = payFica(amount);
                const stateTaxable = fedTaxable + (state.taxes401k ? k.preTax : 0);
                const stateBefore = stateBaseline + ytd.supplementalState;
                ytd.supplementalState += stateTaxable;
                const stateWithholding = stateIncomeTax(inp.state, stateBefore + stateTaxable, fs, dependents) - stateIncomeTax(inp.state, stateBefore, fs, dependents);
                const localWithholding = stateTaxable * inp.localTaxPct / 100;
                const prog = payPrograms(amount, amount);
                const taxes = fedWithholding + fica.ss + fica.medicare + fica.addlMedicare + stateWithholding + localWithholding + sum(prog);
                let espp = 0;
                if (ev.kind === 'bonus' && inp.esppBonus && inp.esppPct > 0) {
                    const esppWanted = amount * inp.esppPct / 100;
                    espp = Math.min(esppWanted, Math.max(0, esppCap - ytd.espp));
                    if (espp < esppWanted - EPS) { esppCapped = true; if (!esppStop) esppStop = ev.date; }
                    ytd.espp += espp;
                }
                const net = amount - k.preTax - k.roth - k.afterTax - espp - taxes;
                supplemental.push({
                    kind: ev.kind, label: ev.label, date: ev.date, dateLabel: fmtDate(ev.date), month: ev.date.getMonth(),
                    amount, cash: ev.cash, preTax401k: k.preTax, roth401k: k.roth, deferralRegular: k.regular, catchUp: k.catchUp,
                    match: k.match, employerContrib: k.employer, afterTax: k.afterTax, espp, fedTaxable, stateTaxable,
                    fedWithholding, ss: fica.ss, medicare: fica.medicare, addlMedicare: fica.addlMedicare,
                    stateWithholding, localWithholding, programs: prog, taxes, net
                });
            }
        }

        // ---- Year-end match true-up (plans that cap the match per paycheck) ----
        let matchTrueUp = 0;
        let missedMatch = 0;
        if (inp.matchPct > 0 && inp.matchCapPct > 0) {
            const entitled = Math.min(ytd.deferral, ytd.comp401k * inp.matchCapPct / 100) * inp.matchPct / 100;
            const gap = Math.max(0, entitled - ytd.match);
            if (inp.matchTrueUp) { matchTrueUp = Math.min(gap, room415()); ytd.match += matchTrueUp; }
            else missedMatch = gap;
        }

        // ---- Annual totals ----
        const all = paychecks.concat(supplemental);
        const total = key => all.reduce((s, p) => s + (p[key] || 0), 0);
        const programTotals = {};
        for (const p of programs) programTotals[p.id] = all.reduce((s, x) => s + (x.programs[p.id] || 0), 0);
        const totals = {
            salary: annualSalary,
            bonus: inp.bonusAnnual,
            rsu: inp.rsuAnnual,
            gross: annualSalary + inp.bonusAnnual + inp.rsuAnnual,
            fedTaxableWages: total('fedTaxable'),
            stateTaxableWages: total('stateTaxable'),
            medicareWages: ytd.medWages,
            ssWages: ytd.ssWages,
            deferralRegular: ytd.deferral,
            catchUp: ytd.catchUp,
            preTax401k: total('preTax401k'),
            roth401k: total('roth401k'),
            match: ytd.match,
            matchTrueUp,
            employerContrib: ytd.employer,
            afterTax: ytd.afterTax,
            total415: ytd.deferral + ytd.match + ytd.employer + ytd.afterTax,
            hsaEmployee: ytd.hsaEmployee,
            hsaEmployer: ytd.hsaEmployer,
            healthFsa: ytd.healthFsa,
            dcfsa: ytd.dcfsa,
            espp: ytd.espp,
            healthPremiums: inp.healthPremiums * n,
            customPreTax: customPreTax * n,
            customSection125: (customSection125 - inp.healthPremiums) * n,
            customPostTax: customPostTax * n,
            charityPayroll: charityPayroll * n,
            fedWithholding: total('fedWithholding'),
            fedWithholdingRegular: paychecks.reduce((s, p) => s + p.fedWithholding, 0),
            fedWithholdingSupplemental: supplemental.reduce((s, p) => s + p.fedWithholding, 0),
            ss: total('ss'),
            medicare: total('medicare'),
            addlMedicare: total('addlMedicare'),
            stateWithholding: total('stateWithholding'),
            localWithholding: total('localWithholding'),
            programs: programTotals,
            programsTotal: sum(programTotals),
            paycheckTakeHome: paychecks.reduce((s, p) => s + p.takeHome, 0),
            supplementalNet: supplemental.reduce((s, p) => s + p.net, 0),
            supplementalCash: supplemental.filter(s => s.cash).reduce((s, p) => s + p.net, 0),
            rsuNetShares: supplemental.filter(s => s.kind === 'rsu' && !s.cash).reduce((s, p) => s + p.net, 0),
            otherIncome: inp.otherMonthlyIncome * 12,
            otherTaxableIncome: inp.otherTaxableIncome
        };
        totals.preTaxDeductions = totals.preTax401k + totals.hsaEmployee + totals.healthFsa + totals.dcfsa + totals.healthPremiums + totals.customSection125 + totals.customPreTax;
        totals.postTaxDeductions = totals.roth401k + totals.afterTax + totals.espp + totals.customPostTax + totals.charityPayroll;
        totals.retirementSaved = totals.deferralRegular + totals.catchUp + totals.match + totals.employerContrib + totals.afterTax + totals.hsaEmployee + totals.hsaEmployer;
        totals.taxesWithheld = totals.fedWithholding + totals.ss + totals.medicare + totals.addlMedicare + totals.stateWithholding + totals.localWithholding + totals.programsTotal;

        // ---- What you actually owe (Form 1040 approximation) ----
        const spouseWages = fs === 'married_jointly' ? inp.spouseWages : 0;
        const otherTaxable = inp.otherTaxableIncome;
        const agi = totals.fedTaxableWages + spouseWages + otherTaxable;
        const married = fs === 'married_jointly' || fs === 'married_separately';
        const standard = B.standardDeduction[fs] + (age >= C.ages.senior ? (married ? B.additional65.married : B.additional65.unmarried) : 0);
        const ownStateTax = stateIncomeTax(inp.state, totals.stateTaxableWages + otherTaxable, fs, dependents);
        const stateLiability = stateIncomeTax(inp.state, totals.stateTaxableWages + otherTaxable + spouseWages, fs, dependents);
        const localLiability = (totals.stateTaxableWages + otherTaxable + spouseWages) * inp.localTaxPct / 100;
        // Assume the spouse's own paycheck covers the state/local tax their wages add.
        const spouseStateWithheld = (stateLiability - ownStateTax) + spouseWages * inp.localTaxPct / 100;

        const mfs = fs === 'married_separately';
        let saltCap = mfs ? D.saltCap / 2 : D.saltCap;
        if (D.saltPhaseDownThreshold) {
            const thr = mfs ? D.saltPhaseDownThreshold / 2 : D.saltPhaseDownThreshold;
            const floor = mfs ? C.salt.floor / 2 : C.salt.floor;
            saltCap = Math.max(floor, saltCap - C.salt.phaseDownRate * Math.max(0, agi - thr));
        }
        const saltPaid = inp.itemized.salt + stateLiability + localLiability;
        const saltAllowed = Math.min(saltPaid, saltCap);
        const charitableItemized = Math.max(0, inp.itemized.charitable - (D.charitableAgiFloor || 0) * agi);
        let itemized = saltAllowed + inp.itemized.mortgage + charitableItemized + inp.itemized.other;

        let senior = 0;
        if (D.seniorDeduction && age >= C.seniorDeduction.age && !mfs) {
            const start = fs === 'married_jointly' ? C.seniorDeduction.phaseOutStart.married_jointly : C.seniorDeduction.phaseOutStart.other;
            senior = Math.max(0, D.seniorDeduction - C.seniorDeduction.phaseOutRate * Math.max(0, agi - start));
        }
        let itemizedReduction37 = 0;
        if (D.itemizedLimit37 && itemized > standard) {
            const top = rates[rates.length - 1][0];
            itemizedReduction37 = (2 / 37) * Math.min(itemized, Math.max(0, agi - senior - top));
            itemized -= itemizedReduction37;
        }
        const useItemized = itemized > standard;
        const nonItemizerCharitable = (!useItemized && D.nonItemizerCharitable)
            ? Math.min(inp.itemized.charitable, fs === 'married_jointly' ? D.nonItemizerCharitable.married_jointly : D.nonItemizerCharitable.single)
            : 0;
        const deduction = useItemized ? itemized : standard;
        const taxableIncome = Math.max(0, agi - deduction - senior - nonItemizerCharitable);
        const ordinaryTax = bracketTax(taxableIncome, rates);

        const ctcRule = C.childTaxCredit;
        const ctcMax = inp.children * CR.childTaxCredit;
        const odcMax = inp.otherDependents * CR.otherDependentCredit;
        const phaseStart = fs === 'married_jointly' ? ctcRule.phaseOutStart.married_jointly : ctcRule.phaseOutStart.other;
        let reduction = Math.ceil(Math.max(0, agi - phaseStart) / 1000) * ctcRule.phaseOutPer1000;
        const ctc = Math.max(0, ctcMax - reduction);
        reduction = Math.max(0, reduction - ctcMax);
        const odc = Math.max(0, odcMax - reduction);
        // Schedule 8812: nonrefundable credit uses child + other-dependent credit together;
        // whatever is left (up to the refundable cap per child) comes back as ACTC.
        const nonrefundable = Math.min(ctc + odc, ordinaryTax);
        const ctcApplied = Math.min(ctc, nonrefundable);
        const odcApplied = nonrefundable - ctcApplied;
        // The refundable part is capped by earned income (wages), not by interest or other income.
        const actc = Math.min(ctc + odc - nonrefundable, inp.children * CR.refundableChildTaxCredit,
            ctcRule.refundableRate * Math.max(0, totals.fedTaxableWages + spouseWages - ctcRule.refundableEarnedIncomeFloor));
        const incomeTax = ordinaryTax - ctcApplied - odcApplied - actc;
        const addlMedicareOwed = C.fica.addlMedicareRate * Math.max(0, totals.medicareWages + spouseWages - C.fica.addlMedicareThreshold[fs]);
        const spouseAddlWithheld = C.fica.addlMedicareRate * Math.max(0, spouseWages - C.fica.addlMedicareWithholdingThreshold);
        const spouseFedWithheld = spouseWages > 0
            ? (inp.spouseWithholdingKnown ? inp.spouseFedWithholding : Math.max(0, bracketTax(spouseWages - withholdingStd, withholdingRates)))
            : 0;

        const liability = {
            agi, otherTaxableIncome: otherTaxable, standard, itemized, useItemized, saltPaid, saltAllowed, saltCap, itemizedReduction37,
            senior, nonItemizerCharitable, deduction, taxableIncome, ordinaryTax,
            marginalRate: marginalRate(taxableIncome, rates),
            credits: { childTaxCredit: ctcApplied, otherDependentCredit: odcApplied, refundable: actc, total: ctcApplied + odcApplied + actc },
            incomeTax, addlMedicare: addlMedicareOwed,
            ss: totals.ss, medicare: totals.medicare,
            state: stateLiability, local: localLiability, programs: totals.programsTotal
        };
        liability.federal = incomeTax + addlMedicareOwed;
        liability.householdTotal = liability.federal + liability.ss + liability.medicare + stateLiability + localLiability + totals.programsTotal;
        // Your share: remove the tax a spouse's wages add on a joint return, so the rate is measured against your pay
        const spouseIncomeTax = spouseWages > 0 ? ordinaryTax - bracketTax(Math.max(0, taxableIncome - spouseWages), rates) : 0;
        const ownAddlMedicare = C.fica.addlMedicareRate * Math.max(0, totals.medicareWages - C.fica.addlMedicareThreshold[fs]);
        liability.spouseShare = spouseWages > 0
            ? spouseIncomeTax + (addlMedicareOwed - ownAddlMedicare) + (stateLiability - ownStateTax) + spouseWages * inp.localTaxPct / 100
            : 0;
        liability.total = liability.householdTotal - liability.spouseShare;
        liability.effectiveRate = totals.gross + otherTaxable > 0 ? liability.total / (totals.gross + otherTaxable) : 0;

        // ---- Refund / amount due ----
        const fedWithheld = totals.fedWithholding + totals.addlMedicare + spouseFedWithheld + spouseAddlWithheld;
        const federalRefund = fedWithheld - liability.federal;
        const stateWithheldAll = totals.stateWithholding + totals.localWithholding + spouseStateWithheld;
        const stateRefund = stateWithheldAll - stateLiability - localLiability;
        const drivers = [];
        if (inp.w4Extra > 0) drivers.push({ label: 'Extra W-4 withholding (Step 4c)', amount: inp.w4Extra * n });
        const addlDiff = totals.addlMedicare + spouseAddlWithheld - addlMedicareOwed;
        if (Math.abs(addlDiff) > 1) drivers.push({ label: 'Additional Medicare tax: withheld over $200k vs. your filing threshold', amount: addlDiff });
        if (spouseWages > 0) {
            drivers.push({ label: `Spouse's job: ${inp.spouseWithholdingKnown ? 'their withholding' : 'estimated withholding'} vs. the tax their wages add on a joint return`, amount: spouseFedWithheld - spouseIncomeTax });
        }
        const supTaxable = supplemental.reduce((s, x) => s + x.fedTaxable, 0);
        // Stack the slices (spouse on top, then other income, then bonus/RSUs) so each driver
        // is priced at the brackets it actually lands in and none overlap.
        const belowSpouse = Math.max(0, taxableIncome - spouseWages);
        const belowOther = Math.max(0, belowSpouse - otherTaxable);
        if (supTaxable > 0) {
            // Tax actually caused by bonus/RSU income (it lands in your top brackets) vs. what was withheld
            const incremental = bracketTax(belowOther, rates) - bracketTax(Math.max(0, belowOther - supTaxable), rates);
            drivers.push({ label: `Bonus/RSUs withheld at a flat ${Math.round(C.supplementalWithholding.rate * 100)}% but taxed at up to ${Math.round(liability.marginalRate * 100)}%`, amount: totals.fedWithholdingSupplemental - incremental });
        }
        if (otherTaxable > 0) drivers.push({ label: 'Other taxable income with nothing withheld', amount: -(bracketTax(belowSpouse, rates) - bracketTax(belowOther, rates)) });
        if (useItemized) drivers.push({ label: 'Itemized deductions (not in payroll withholding)', amount: bracketTax(taxableIncome + itemized - standard, rates) - ordinaryTax });
        if (liability.credits.total > 0 && !inp.w4ClaimDependents) drivers.push({ label: 'Credits not claimed on W-4', amount: liability.credits.total });
        if (inp.w4ClaimDependents && w4Credits > 0 && Math.abs(liability.credits.total - w4Credits) > 1) {
            drivers.push({ label: 'Child/dependent credits on your W-4 vs. what you qualify for (income phase-out)', amount: liability.credits.total - w4Credits });
        }
        if (senior > 0) drivers.push({ label: 'Senior deduction (not in payroll withholding)', amount: bracketTax(taxableIncome + senior, rates) - ordinaryTax });
        if (nonItemizerCharitable > 0) drivers.push({ label: 'Charitable deduction for non-itemizers', amount: bracketTax(taxableIncome + nonItemizerCharitable, rates) - ordinaryTax });
        const explained = drivers.reduce((s, d) => s + d.amount, 0);
        if (Math.abs(federalRefund - explained) > 25) drivers.push({ label: 'Paycheck timing and other interactions', amount: federalRefund - explained });

        // ---- Withholding check: what to put on W-4 line 4(c), and the underpayment-penalty safe harbor ----
        // Line 4(c) is added to every regular paycheck, so each $1 per check moves withholding by $n.
        // 110% applies when LAST year's AGI was over $150k; without it, assume 110% so the check can't pass wrongly.
        const priorHighAgi = mfs ? C.safeHarbor.highIncomeAgi / 2 : C.safeHarbor.highIncomeAgi;
        const priorFactor = inp.priorYearAgi > 0 && inp.priorYearAgi <= priorHighAgi ? 1 : C.safeHarbor.highIncomeRate;
        const currentYearTarget = C.safeHarbor.currentYearRate * liability.federal;
        const priorYearTarget = inp.priorYearTax > 0 ? inp.priorYearTax * priorFactor : null;
        const shRequired = priorYearTarget !== null ? Math.min(currentYearTarget, priorYearTarget) : currentYearTarget;
        const extraFor = targetRefund => Math.max(0, inp.w4Extra + (targetRefund - federalRefund) / n);
        // Smallest extra withholding (in total) that is penalty-free: cover the safe harbor, or owe under $1,000
        const penaltyFreeIncrease = Math.min(shRequired - fedWithheld, -(C.safeHarbor.smallBalance - 1) - federalRefund);
        const w4 = {
            targetRefund: inp.targetRefund,
            recommendedExtra: extraFor(inp.targetRefund),
            refundAtZeroExtra: federalRefund - inp.w4Extra * n,
            safeHarbor: {
                required: shRequired,
                basis: priorYearTarget !== null && priorYearTarget < currentYearTarget ? 'prior' : 'current',
                currentYearTarget, priorYearTarget, priorFactor, priorAgiKnown: inp.priorYearAgi > 0,
                met: penaltyFreeIncrease <= 0.5,
                penaltyFreeIncrease,
                minimumExtra: Math.max(0, inp.w4Extra + penaltyFreeIncrease / n)
            }
        };

        const refund = {
            federalWithheld: fedWithheld, federalOwed: liability.federal, federal: federalRefund,
            spouseWithheld: spouseFedWithheld + spouseAddlWithheld,
            stateWithheld: stateWithheldAll, stateOwed: stateLiability + localLiability, state: stateRefund,
            drivers,
            suggestedW4ExtraChange: -federalRefund / n,
            w4
        };
        if (federalRefund < -1000) {
            warnings.push(`Projected to owe about ${money(-federalRefund)} in federal tax. Add about ${money(-federalRefund / n)} per paycheck on W-4 line 4(c) to avoid a balance due or penalty.`
                + (spouseWages > 0 && !inp.w4Step2 ? ' With two incomes, checking W-4 Step 2 (multiple jobs) on both W-4s usually fixes most of this.' : ''));
        }

        // ---- Milestones ----
        const firstWhere = pred => { const p = paychecks.find(pred); return p ? { n: p.n, label: p.label, date: p.date } : null; };
        const lastWhere = pred => { const hits = paychecks.filter(pred); return hits.length ? hits[hits.length - 1] : null; };
        // Front-loading ends when your own deferrals stop; after-tax may continue like any other deduction.
        const lastDeferral = lastWhere(p => p.deferralRegular + p.catchUp > EPS);
        const lastContribution = lastWhere(p => p.deferralRegular + p.catchUp + p.afterTax > EPS);
        const endPick = (lastDeferral && lastDeferral.n < n) ? lastDeferral : lastContribution;
        const milestones = {
            deferralMaxed: firstWhere(p => p.ytd.deferral >= R.deferral - EPS),
            catchUpMaxed: catchUpLimit > 0 ? firstWhere(p => p.ytd.catchUp >= catchUpLimit - EPS) : null,
            total415Maxed: firstWhere(p => p.ytd.deferral + p.ytd.match + p.ytd.employer + p.ytd.afterTax >= R.total415 - EPS),
            afterTaxStopped: inp.afterTaxPct > 0 ? firstWhere(p => p.afterTax < p.afterTaxWanted - EPS) : null,
            ssCapped: firstWhere(p => p.ytd.ssWages >= ssWageBase - EPS),
            hsaMaxed: (inp.hsaPerPaycheck > 0 && hsaEmployeeCap > 0) ? firstWhere(p => p.ytd.hsa >= hsaLimit - EPS) : null,
            contributionsEnd: endPick && endPick.n < n ? { n: endPick.n, label: endPick.label, date: endPick.date } : null
        };
        if (lostMatch > 1 || lostDeferral > 1) {
            const parts = [];
            if (lostDeferral > 1) parts.push(`${money(lostDeferral)} of your own pre-tax/Roth deferrals`);
            if (lostMatch > 1) parts.push(`${money(lostMatch)} of employer match`);
            warnings.push(`After-tax 401(k) contributions fill the ${money(R.total415)} 415(c) limit too early, crowding out about ${parts.join(' and ')}. Lower the after-tax % so deferrals and match fit first.`);
        }
        if (compLimitHit) notes.push(`401(k) contributions stop once eligible pay reaches the ${money(R.compLimit)} compensation limit.`);
        if (raiseFrom) {
            const after = dates.filter(d => d >= raiseFrom).length;
            notes.push(`Salary changes from ${money(inp.salary)} to ${money(inp.raiseSalary)} on ${MONTHS[inp.raiseMonth - 1]} 1 (${after} of ${n} paychecks at the new rate) — ${money(annualSalary)} for the year.`);
        }
        if (esppCapped) notes.push(`ESPP reaches ${money(esppCap)} (${inp.esppAnnualMax > 0 ? "the yearly maximum you entered" : `the $25,000 purchase limit at a ${inp.esppDiscountPct}% discount`}) and stops with the ${fmtDate(esppStop)} paycheck; take-home goes up after that.`);
        if (hsaCapped) notes.push(`HSA payroll contributions stop at ${money(hsaEmployeeCap)} so you plus your employer stay within the ${money(hsaLimit)} limit.`);
        if (missedMatch > 1) warnings.push(`Your match is capped at ${inp.matchCapPct}% of each paycheck, so maxing out early leaves about ${money(missedMatch)} of match on the table. Spread contributions across the year, or turn on "year-end true-up" if your plan has one.`);
        if (matchTrueUp > 1) notes.push(`Year-end true-up adds ${money(matchTrueUp)} of match that front-loading would otherwise miss.`);
        if (inp.otherMonthlyIncome > 0) notes.push(`Cash flow includes ${money(inp.otherMonthlyIncome)}/month of other household income (not taxed here).`);

        // ---- Cash flow by month ----
        const monthly = MONTHS.map((name, i) => ({ name, index: i, paycheckTakeHome: 0, supplementalCash: 0, otherIncome: inp.otherMonthlyIncome, takeHome: 0, paychecks: 0 }));
        for (const p of paychecks) { monthly[p.month].paycheckTakeHome += p.takeHome; monthly[p.month].paychecks++; }
        for (const s of supplemental) if (s.cash) monthly[s.month].supplementalCash += s.net;
        let cum = 0, minCum = 0;
        for (const m of monthly) {
            m.takeHome = m.paycheckTakeHome + m.supplementalCash + m.otherIncome;
            m.expenses = inp.monthlyExpenses;
            m.cashFlow = m.takeHome - m.expenses;
            cum += m.cashFlow;
            m.cumulative = cum;
            if (cum < minCum) minCum = cum;
        }
        const annualTakeHome = totals.paycheckTakeHome + totals.supplementalCash + totals.otherIncome;
        // Phases are split by paycheck (not by month) so a December max-out still has a real phase 2.
        const endN = milestones.contributionsEnd ? milestones.contributionsEnd.n : n;
        const phase1 = paychecks.slice(0, endN);
        const phase2 = paychecks.slice(endN);
        const monthlyEquivalent = arr => arr.length ? arr.reduce((s, p) => s + p.takeHome, 0) / arr.length * n / 12 + inp.otherMonthlyIncome : 0;
        const cash = {
            annualTakeHome,
            monthlyAverage: annualTakeHome / 12,
            annualExpenses: inp.monthlyExpenses * 12,
            annualSurplus: annualTakeHome - inp.monthlyExpenses * 12,
            bufferNeeded: Math.max(0, -minCum),
            phase1Paychecks: phase1.length,
            phase2Paychecks: phase2.length,
            phase1Range: phase1.length ? `${MONTHS[phase1[0].month]}–${MONTHS[phase1[phase1.length - 1].month]}` : '',
            phase2Range: phase2.length ? `${MONTHS[phase2[0].month]}–${MONTHS[phase2[phase2.length - 1].month]}` : '',
            phase1Average: monthlyEquivalent(phase1),
            phase2Average: monthlyEquivalent(phase2)
        };

        // ---- Does the budget fit? On average, and month by month ----
        const shortMonths = inp.monthlyExpenses > 0 ? monthly.filter(m => m.cashFlow < -0.5) : [];
        const contiguous = shortMonths.every((m, i) => i === 0 || m.index === shortMonths[i - 1].index + 1);
        cash.shortMonths = shortMonths.map(m => m.index);
        cash.shortMonthsLabel = !shortMonths.length ? ''
            : shortMonths.length === 1 ? shortMonths[0].name
            : contiguous ? `${shortMonths[0].name}–${shortMonths[shortMonths.length - 1].name}` : shortMonths.map(m => m.name).join(', ');
        cash.leanestMonth = shortMonths.length ? shortMonths.reduce((a, b) => (b.takeHome < a.takeHome ? b : a)) : null;
        if (inp.monthlyExpenses > 0 && cash.annualSurplus < -0.5) {
            warnings.push(`Your ${money(inp.monthlyExpenses)} monthly budget is more than your average take-home (${money(cash.monthlyAverage)}) — about ${money(-cash.annualSurplus / 12)} short every month.`);
        } else if (shortMonths.length) {
            warnings.push(`Your budget fits on average, but take-home is less than it in ${shortMonths.length} month${shortMonths.length === 1 ? '' : 's'} (${cash.shortMonthsLabel}). You'd need about ${money(cash.bufferNeeded)} set aside at the start of the year to cover them — see Cash flow.`);
        }

        const takeHomes = paychecks.map(p => p.takeHome);
        const summary = {
            first: paychecks[0] || null,
            averageTakeHome: paychecks.length ? totals.paycheckTakeHome / paychecks.length : 0,
            minTakeHome: takeHomes.length ? Math.min(...takeHomes) : 0,
            maxTakeHome: takeHomes.length ? Math.max(...takeHomes) : 0,
            afterFrontload: milestones.contributionsEnd ? paychecks[milestones.contributionsEnd.n] || null : null
        };

        return {
            inputs: inp,
            year: inp.year,
            filingStatus: fs,
            payFrequency: n,
            yearData: yd,
            state: { code: inp.state, name: state.name, none: !!state.none, data: state },
            programs,
            limits: {
                deferral: R.deferral, catchUp: catchUpLimit, total415: R.total415, compLimit: R.compLimit,
                rothCatchUpRequired, rothCatchUpWageThreshold: R.rothCatchUpWageThreshold,
                hsa: hsaLimit, hsaCoverage: inp.hsaCoverage, hsaEmployeeCap, hsaEmployer: hsaEmployerAnnual,
                healthFsa: F.health, dependentCare: dcfsaLimit, esppCap, ssWageBase,
                standardDeduction: B.standardDeduction[fs]
            },
            paychecks,
            supplemental,
            totals,
            liability,
            refund,
            milestones,
            lostMatch,
            lostDeferral,
            missedMatch,
            monthly,
            cash,
            summary,
            warnings,
            notes
        };
    }

    function money(n) {
        return '$' + Math.round(n).toLocaleString('en-US');
    }

    root.BudgetEngine = { MONTHS, RSU_SCHEDULES, DEFAULTS, DEDUCTION_KINDS, normalizeInputs, clampYear, yearRange, computePlan, bracketTax, marginalRate, stateIncomeTax, payDates, fmtDate };
})(typeof globalThis !== 'undefined' ? globalThis : this);
