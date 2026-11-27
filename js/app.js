/*
 * Budget Builder — UI layer.
 * Reads the form, runs BudgetEngine.computePlan once, and renders every
 * section from that single result (`currentPlan`).
 */

const FORM_FIELDS = [
    'annualSalary', 'filingStatus', 'state', 'payFrequency', 'w4Extra',
    'bonusAnnual', 'bonusMonth', 'rsuAnnual', 'rsuSchedule',
    'contrib401k', 'deferralType', 'employerMatch', 'afterTax401k', 'espp', 'esppDiscount',
    'hsaPerPaycheck', 'hsaEmployer', 'hsaCoverage', 'healthFsa', 'dcfsa',
    'addInsurance', 'otherPreTax', 'legalPlan', 'ltdOffset',
    'age', 'children', 'otherDependents', 'rothCatchUp', 'localTax',
    'itemSalt', 'itemMortgage', 'itemCharitable', 'itemOther', 'taxYear'
];
const CHECKBOX_FIELDS = ['bonus401k', 'rsuAsCash', 'w4Dependents', 'waCaresExempt'];

const SECTION_LABELS = {
    brackets: 'tax brackets & standard deduction',
    retirement: '401(k)/IRA limits',
    hsa: 'HSA limits',
    fsa: 'FSA limits',
    fica: 'Social Security wage base',
    credits: 'child tax credit',
    deductions: 'SALT cap & other deductions'
};

let selectedYear = new Date().getFullYear();
let currentPlan = null;

// ============================================================
// Small helpers
// ============================================================
function $(id) { return document.getElementById(id); }

function escapeHTML(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function handleCurrencyInput(el) {
    let raw = el.value.replace(/[^0-9.]/g, '');
    const parts = raw.split('.');
    if (parts.length > 2) raw = parts[0] + '.' + parts.slice(1).join('');
    const [int, dec] = raw.split('.');
    const formatted = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    el.value = dec !== undefined ? formatted + '.' + dec : formatted;
}

function parseCurrency(val) {
    if (!val) return 0;
    return parseFloat(String(val).replace(/,/g, '')) || 0;
}

function fmt(n) {
    return '$' + (n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmt0(n) {
    return '$' + Math.round(n || 0).toLocaleString('en-US');
}

function pct(n, digits) {
    return ((n || 0) * 100).toFixed(digits === undefined ? 1 : digits) + '%';
}

function numVal(id) { return parseFloat($(id).value) || 0; }
function curVal(id) { return parseCurrency($(id).value); }

function getPaychecks() {
    return parseInt($('payFrequency').value) || 24;
}

// ============================================================
// Setup
// ============================================================
function initStateDropdown(select, defaultCode) {
    const sel = select || $('state');
    const sorted = Object.entries(TAX_DATA.STATES.list).sort((a, b) => a[1].name.localeCompare(b[1].name));
    sel.innerHTML = '';
    for (const [code, info] of sorted) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = info.name + (info.none ? ' (no income tax)' : '');
        sel.appendChild(opt);
    }
    sel.value = defaultCode || 'TX';
}

function initYearDropdown() {
    const sel = $('taxYear');
    const prev = sel.value;
    const thisYear = new Date().getFullYear();
    const years = TAX_DATA.availableYears();
    const maxYear = Math.max(thisYear + 2, years[years.length - 1]);
    sel.innerHTML = '';
    for (let y = maxYear; y >= years[0]; y--) {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y + (TAX_DATA.FEDERAL[y] ? '' : ' (estimated)');
        sel.appendChild(opt);
    }
    sel.value = prev || thisYear;
    if (!sel.value) sel.value = years[years.length - 1];
    selectedYear = parseInt(sel.value);
}

function onYearChange() {
    const y = parseInt($('taxYear').value);
    if (!y) return;
    selectedYear = y;
    calculate();
}

function toggleLimits() {
    const content = $('limitsContent');
    content.classList.toggle('open');
    $('limitsArrow').textContent = content.classList.contains('open') ? '▾' : '▸';
}

function toggleHousehold() {
    const content = $('householdContent');
    content.classList.toggle('open');
    $('householdArrow').textContent = content.classList.contains('open') ? '▾' : '▸';
}

function toggleGuide() {
    const overlay = $('guideOverlay');
    overlay.style.display = overlay.style.display === 'none' ? '' : 'none';
}

// ============================================================
// Budget line items (bills / spending / savings)
// ============================================================
let itemCounter = 0;

function initBudgetItems() {
    ['Rent/Mortgage', 'Utilities', 'Car Payment', 'Car Insurance', 'Phone'].forEach(n => addItem('bills', n));
    ['Groceries', 'Gas', 'Dining Out', 'Entertainment'].forEach(n => addItem('spending', n));
    ['Emergency Fund', 'Vacation'].forEach(n => addItem('savings', n));
}

// Built with DOM APIs (not innerHTML) so names from shared links can't inject markup.
function addItem(category, defaultName = '', defaultAmount = '') {
    const list = $(category + 'List');
    const id = `item-${++itemCounter}`;
    const div = document.createElement('div');
    div.className = 'list-item';
    div.id = id;

    const name = document.createElement('input');
    name.type = 'text';
    name.placeholder = 'Name';
    name.value = defaultName;

    const amount = document.createElement('input');
    amount.type = 'text';
    amount.placeholder = '$0.00 / month';
    amount.value = defaultAmount;
    amount.addEventListener('input', () => { handleCurrencyInput(amount); calculate(); });

    const remove = document.createElement('button');
    remove.className = 'btn-remove';
    remove.title = 'Remove';
    remove.textContent = '×';
    remove.addEventListener('click', () => removeItem(id));

    div.append(name, amount, remove);
    list.appendChild(div);
    return div;
}

function removeItem(id) {
    const el = $(id);
    if (el) el.remove();
    calculate();
}

function getCategoryTotal(category) {
    let total = 0;
    $(category + 'List').querySelectorAll('.list-item').forEach(item => {
        total += parseCurrency(item.querySelectorAll('input')[1].value);
    });
    return total;
}

// ============================================================
// Inputs → engine
// ============================================================
function readInputs(overrides) {
    const esppDiscount = $('esppDiscount').value === '' ? 10 : numVal('esppDiscount');
    const inputs = {
        year: selectedYear,
        salary: curVal('annualSalary'),
        payFrequency: getPaychecks(),
        filingStatus: $('filingStatus').value,
        state: $('state').value,
        age: parseInt($('age').value) || 0,
        deferralPct: numVal('contrib401k'),
        deferralType: $('deferralType').value,
        matchPct: numVal('employerMatch'),
        afterTaxPct: numVal('afterTax401k'),
        esppPct: numVal('espp'),
        esppDiscountPct: esppDiscount,
        hsaPerPaycheck: curVal('hsaPerPaycheck'),
        hsaEmployerAnnual: curVal('hsaEmployer'),
        hsaCoverage: $('hsaCoverage').value,
        healthFsaPerPaycheck: curVal('healthFsa'),
        dcfsaAnnual: curVal('dcfsa'),
        addInsurance: curVal('addInsurance'),
        otherPreTax: curVal('otherPreTax'),
        legalPlan: curVal('legalPlan'),
        ltdOffset: curVal('ltdOffset'),
        w4Extra: curVal('w4Extra'),
        w4ClaimDependents: $('w4Dependents').checked,
        bonusAnnual: curVal('bonusAnnual'),
        bonusMonth: parseInt($('bonusMonth').value) || 9,
        bonus401k: $('bonus401k').checked,
        rsuAnnual: curVal('rsuAnnual'),
        rsuSchedule: $('rsuSchedule').value,
        rsuAsCash: $('rsuAsCash').checked,
        children: parseInt($('children').value) || 0,
        otherDependents: parseInt($('otherDependents').value) || 0,
        priorYearHighEarner: $('rothCatchUp').value,
        itemized: {
            salt: curVal('itemSalt'),
            mortgage: curVal('itemMortgage'),
            charitable: curVal('itemCharitable'),
            other: curVal('itemOther')
        },
        localTaxPct: numVal('localTax'),
        waCaresExempt: $('waCaresExempt').checked,
        monthlyExpenses: getCategoryTotal('bills') + getCategoryTotal('spending') + getCategoryTotal('savings')
    };
    return Object.assign(inputs, overrides || {});
}

function calculate() {
    if (typeof validateAllInputs === 'function') validateAllInputs();
    const plan = BudgetEngine.computePlan(readInputs());
    currentPlan = plan;

    renderBanner(plan);
    updateLimitsDisplay(plan);
    updateConditionalFields(plan);
    renderTaxBreakdown(plan);
    renderSummary(plan);
    render401kFrontload(plan);
    renderProjection(plan);
    renderHsaTracker(plan);
    renderCashFlow(plan);
    renderPaycheckSchedule(plan);
    renderTaxRefundEstimator(plan);
    if (typeof analyzeDebt === 'function') analyzeDebt();
    return plan;
}

// ============================================================
// Data freshness banner + limits panel
// ============================================================
function renderBanner(plan) {
    const el = $('dataBanner');
    const msgs = [];
    const yd = plan.yearData;
    if (yd.estimatedSections.length) {
        const names = yd.estimatedSections.map(s => SECTION_LABELS[s]).join(', ');
        const from = [...new Set(yd.estimatedSections.map(s => yd.sectionYears[s]))].join('/');
        msgs.push(`⚠️ <strong>${plan.year} figures aren't loaded yet</strong> for ${names}. Using ${from} values as an estimate.`);
    }
    const fr = TAX_DATA.freshness(new Date());
    if (fr.announcementSeason && fr.missingNext.length) {
        msgs.push(`🗓️ The IRS and SSA usually publish ${fr.nextYear} figures in October–November. This copy is missing ${fr.nextYear} ${fr.missingNext.map(s => SECTION_LABELS[s]).join(', ')} — see "Updating tax data" in the README.`);
    }
    if (fr.missingCurrent.length && plan.year === fr.thisYear && !yd.estimatedSections.length) {
        msgs.push(`⚠️ ${fr.thisYear} data is incomplete.`);
    }
    el.innerHTML = msgs.map(m => `<div>${m}</div>`).join('');
    el.style.display = msgs.length ? '' : 'none';
}

function updateLimitsDisplay(plan) {
    const yd = plan.yearData, L = plan.limits;
    const R = yd.retirement, H = yd.hsa, F = yd.fsa, D = yd.deductions, CR = yd.credits;
    const est = s => yd.estimatedSections.includes(s) ? ` <span class="est-badge" title="Using ${yd.sectionYears[s]} values">est.</span>` : '';
    const rows = [
        ['401(k) employee limit', fmt0(R.deferral), 'retirement'],
        ['Catch-up 50+ / ages 60–63', `${fmt0(R.catchUp50)} / ${R.catchUp60to63 ? fmt0(R.catchUp60to63) : '—'}`, 'retirement'],
        ['Total 401(k) limit (415(c))', fmt0(R.total415), 'retirement'],
        ['Pay that counts for 401(k)', fmt0(R.compLimit), 'retirement'],
        ['IRA / IRA catch-up', `${fmt0(R.ira)} / ${fmt0(R.iraCatchUp)}`, 'retirement'],
        ['HSA self / family', `${fmt0(H.self)} / ${fmt0(H.family)}`, 'hsa'],
        ['Health FSA / Dependent care', `${fmt0(F.health)} / ${fmt0(F.dependentCare)}`, 'fsa'],
        ['Social Security wage base', fmt0(yd.fica.ssWageBase), 'fica'],
        ['Standard deduction (your status)', fmt0(L.standardDeduction), 'brackets'],
        ['Child tax credit', fmt0(CR.childTaxCredit), 'credits'],
        ['SALT deduction cap', fmt0(D.saltCap), 'deductions']
    ];
    const sources = TAX_DATA.SECTIONS.map(s =>
        `<li><strong>${SECTION_LABELS[s]}</strong> (${yd.sectionYears[s]}): ${escapeHTML(yd[s].source)} · checked ${escapeHTML(yd[s].verified)}</li>`).join('');
    const stateNote = plan.state.none ? '' :
        `<li><strong>${escapeHTML(plan.state.name)} income tax</strong> (${TAX_DATA.STATES.year}): ${escapeHTML(TAX_DATA.STATES.source)}${TAX_DATA.STATES.year < plan.year ? ' — newer brackets not loaded' : ''}</li>`;
    const programNotes = plan.programs.map(p => `<li><strong>${escapeHTML(p.label)}</strong>: ${pct(p.rate, 3)} employee rate${p.estimated ? ' (estimated)' : ''} · ${escapeHTML(p.source)}</li>`).join('');
    $('limitsDisplay').innerHTML = `
        <div class="limits-grid">
            ${rows.map(([label, value, s]) => `<span>${label}:</span><strong>${value}${est(s)}</strong>`).join('')}
        </div>
        <details class="limits-sources">
            <summary>Sources & last checked</summary>
            <ul>${sources}${stateNote}${programNotes}</ul>
        </details>`;
}

function updateConditionalFields(plan) {
    const inp = plan.inputs;
    $('waCaresExemptRow').style.display = inp.state === 'WA' ? '' : 'none';
    const first = plan.summary.first;
    $('esppAmount').textContent = plan.totals.espp > 0 ? `— ${fmt(first.espp)}/check · ${fmt(plan.totals.espp)}/year` : '';
    const perCheck = first ? first.preTaxTotal + first.postTaxTotal : 0;
    $('deductionsTotal').textContent = perCheck > 0 ? fmt(perCheck) + '/paycheck' : '';
    ['bills', 'spending', 'savings'].forEach(cat => {
        const t = getCategoryTotal(cat);
        $(cat + 'Total').textContent = t > 0 ? fmt(t) + '/mo' : '';
    });
    const bits = [];
    if (inp.age) bits.push(`age ${inp.age}`);
    if (inp.children) bits.push(`${inp.children} child${inp.children > 1 ? 'ren' : ''}`);
    if (inp.otherDependents) bits.push(`${inp.otherDependents} other dependent${inp.otherDependents > 1 ? 's' : ''}`);
    if (plan.liability.useItemized) bits.push('itemizing');
    if (inp.localTaxPct) bits.push(`${inp.localTaxPct}% local tax`);
    $('householdSummary').textContent = bits.join(' · ');
    const catchUpHint = $('catchUpHint');
    if (plan.limits.catchUp > 0) {
        catchUpHint.textContent = `Catch-up eligible: +${fmt0(plan.limits.catchUp)}` + (plan.limits.rothCatchUpRequired ? ' (must be Roth)' : '');
    } else {
        catchUpHint.textContent = inp.age && inp.age < 50 ? '' : 'Enter age for catch-up, senior and HSA 55+ rules';
    }
}

// ============================================================
// Tax breakdown
// ============================================================
function stat(label, value, sub, color) {
    return `<div class="summary-stat">
        <div class="label">${label}</div>
        <div class="value" style="color: ${color || 'var(--red)'};">${value}</div>
        <div class="sub">${sub}</div>
    </div>`;
}

function renderTaxBreakdown(plan) {
    const p0 = plan.summary.first;
    const T = plan.totals;
    const M = plan.milestones;
    if (!p0) return;
    let html = '';
    html += stat('Federal Income Tax', fmt(p0.fedWithholding),
        `${fmt(T.fedWithholding)}/yr withheld${plan.inputs.w4Extra > 0 ? ` (incl. ${fmt(plan.inputs.w4Extra)} W-4 extra)` : ''}`);
    html += stat('Social Security', fmt(p0.ss),
        `${fmt(T.ss)}/yr · 6.2%${M.ssCapped ? ` · stops after ${M.ssCapped.label}` : ''}`);
    html += stat('Medicare', fmt(p0.medicare + p0.addlMedicare),
        `${fmt(T.medicare + T.addlMedicare)}/yr · 1.45%${T.addlMedicare > 0 ? ' + 0.9% over $200k' : ''}`);
    if (!plan.state.none) {
        const eff = T.stateTaxableWages > 0 ? plan.liability.state / T.stateTaxableWages : 0;
        html += stat(`State Tax (${escapeHTML(plan.state.name)})`, fmt(p0.stateWithholding), `${fmt(T.stateWithholding)}/yr · ${pct(eff, 2)} effective`);
    } else {
        html += stat(`State Tax (${escapeHTML(plan.state.name)})`, '$0.00', 'No state income tax on wages', 'var(--green)');
    }
    if (plan.inputs.localTaxPct > 0) html += stat('Local Income Tax', fmt(p0.localWithholding), `${fmt(T.localWithholding)}/yr · ${plan.inputs.localTaxPct}%`);
    for (const prog of plan.programs) {
        const capNote = prog.capToSsWageBase && M.ssCapped ? ' · capped at SS wage base' : '';
        html += stat(escapeHTML(prog.label), fmt(p0.programs[prog.id] || 0), `${fmt(T.programs[prog.id] || 0)}/yr · ${pct(prog.rate, 3)}${capNote}`);
    }
    $('taxBreakdown').innerHTML = html;

    const items = plan.warnings.map(w => `<li class="note-warn">⚠️ ${escapeHTML(w)}</li>`)
        .concat(plan.notes.map(n => `<li class="note-info">ℹ️ ${escapeHTML(n)}</li>`));
    $('planNotes').innerHTML = items.length ? `<ul class="plan-notes">${items.join('')}</ul>` : '';
}

// ============================================================
// Budget summary
// ============================================================
function renderSummary(plan) {
    const p0 = plan.summary.first;
    const T = plan.totals;
    const n = plan.payFrequency;
    const salary = plan.inputs.salary;
    const monthlyExpenses = plan.inputs.monthlyExpenses;
    const perCheck = monthlyExpenses * 12 / n;
    const bills = getCategoryTotal('bills') * 12 / n;
    const spending = getCategoryTotal('spending') * 12 / n;
    const savings = getCategoryTotal('savings') * 12 / n;

    $('takeHomeAmount').textContent = salary > 0 ? fmt(p0.takeHome) : '$0.00';
    if (salary > 0) {
        const range = plan.summary.maxTakeHome - plan.summary.minTakeHome > 1
            ? ` · ranges ${fmt(plan.summary.minTakeHome)}–${fmt(plan.summary.maxTakeHome)}` : '';
        const extra = T.supplementalCash > 0 ? ` + ${fmt(T.supplementalCash)} bonus/RSU cash` : '';
        $('takeHomeSub').textContent = `First paycheck of ${plan.year}${range} · ${fmt(T.paycheckTakeHome)}/year from paychecks${extra}`;
    } else {
        $('takeHomeSub').textContent = 'Enter your salary above';
    }

    const remainingMonthly = plan.cash.monthlyAverage - monthlyExpenses;
    $('summaryStats').innerHTML = `
        <div class="summary-stat">
            <div class="label">Total Taxes</div>
            <div class="value negative">${fmt(plan.liability.total)}</div>
            <div class="sub">${pct(plan.liability.effectiveRate)} of gross pay · per year</div>
        </div>
        <div class="summary-stat">
            <div class="label">Pre-Tax Deductions</div>
            <div class="value" style="color: var(--green);">${fmt(p0 ? p0.preTaxTotal : 0)}</div>
            <div class="sub">${fmt(T.preTaxDeductions)}/yr · 401(k), HSA, FSA, other</div>
        </div>
        <div class="summary-stat">
            <div class="label">Post-Tax Deductions</div>
            <div class="value" style="color: var(--orange);">${fmt(p0 ? p0.postTaxTotal : 0)}</div>
            <div class="sub">${fmt(T.postTaxDeductions)}/yr · Roth/after-tax 401(k), ESPP, legal, LTD</div>
        </div>
        <div class="summary-stat">
            <div class="label">Left Over Each Month</div>
            <div class="value ${remainingMonthly >= 0 ? 'positive' : 'negative'}">${fmt(remainingMonthly)}</div>
            <div class="sub">${remainingMonthly >= 0 ? 'Average take-home minus monthly budget ✓' : 'Budget is more than average take-home ⚠️'}</div>
        </div>`;

    const gross = p0 && p0.gross > 0 ? p0.gross : 1;
    const segments = p0 ? [
        { label: 'Taxes', amount: p0.taxes, cls: 'bar-taxes' },
        { label: 'Pre-Tax', amount: p0.preTaxTotal, cls: 'bar-deductions' },
        { label: 'Roth/After-Tax 401k', amount: p0.roth401k + p0.afterTax, cls: 'bar-savings' },
        { label: 'ESPP', amount: p0.espp, cls: 'bar-spending' },
        { label: 'Legal/LTD', amount: p0.legalPlan + p0.ltdOffset, cls: 'bar-remaining' },
        { label: 'Bills', amount: bills, cls: 'bar-bills' },
        { label: 'Spending', amount: spending, cls: 'bar-spending' },
        { label: 'Savings', amount: savings, cls: 'bar-savings' },
        { label: 'Remaining', amount: Math.max(0, p0.takeHome - perCheck), cls: 'bar-remaining' }
    ].filter(s => s.amount > 0) : [];
    $('breakdownBars').innerHTML = segments.map(s => `
        <div class="breakdown-item">
            <span class="breakdown-label">${s.label}</span>
            <div class="breakdown-bar-bg"><div class="breakdown-bar ${s.cls}" style="width: ${Math.min(100, (s.amount / gross) * 100)}%"></div></div>
            <span class="breakdown-amount">${fmt(s.amount)}</span>
        </div>`).join('');
}

// ============================================================
// 401(k) front-load tracker
// ============================================================
function render401kFrontload(plan) {
    const card = $('frontloadCard');
    const inp = plan.inputs;
    if (inp.salary <= 0 || (inp.deferralPct <= 0 && inp.afterTaxPct <= 0)) { card.style.display = 'none'; return; }
    card.style.display = '';

    const T = plan.totals, L = plan.limits, M = plan.milestones, n = plan.payFrequency;
    const p0 = plan.summary.first;
    const after = plan.summary.afterFrontload;
    const deferralPct = Math.min(100, T.deferralRegular / L.deferral * 100);
    const totalPct = Math.min(100, T.total415 / L.total415 * 100);
    const deferralWord = inp.deferralType === 'roth' ? 'Roth' : 'Pre-Tax';
    const m = s => s ? `paycheck #${s.n} (${s.label})` : '';

    const catchUpBlock = L.catchUp > 0 ? `
        <div class="progress-tracker" style="margin-top: 0.8rem;">
            <div class="progress-label">
                <span class="left">Catch-Up (age 50+${L.rothCatchUpRequired ? ', Roth' : ''} · outside 415(c))</span>
                <span class="right">${fmt(T.catchUp)} / ${fmt(L.catchUp)}</span>
            </div>
            <div class="progress-bar-outer"><div class="progress-bar-inner pretax-bar" style="width: ${Math.min(100, T.catchUp / L.catchUp * 100)}%"></div></div>
            <div class="progress-marker">${M.catchUpMaxed ? `✅ Maxed at ${m(M.catchUpMaxed)}` : 'Not maxed at this contribution rate'}</div>
        </div>` : '';

    const afterTaxBlock = inp.afterTaxPct > 0 ? `
        <div class="progress-tracker" style="margin-top: 0.8rem;">
            <div class="progress-label">
                <span class="left">After-Tax (Mega Backdoor Roth)</span>
                <span class="right">${fmt(T.afterTax)}/year</span>
            </div>
            <div class="progress-bar-outer"><div class="progress-bar-inner aftertax-bar" style="width: ${Math.min(100, T.afterTax / L.total415 * 100)}%"></div></div>
            <div class="progress-marker">${M.afterTaxStopped ? `✅ 415(c) room used up at ${m(M.afterTaxStopped)} — after-tax stops` : '415(c) limit not reached'}</div>
        </div>` : '';

    const phaseRange = M.contributionsEnd ? `(Paychecks 1–${M.contributionsEnd.n})` : '(All Year)';
    const afterRange = M.contributionsEnd ? `(Paychecks ${M.contributionsEnd.n + 1}–${n})` : '(N/A)';

    $('frontloadContent').innerHTML = `
        <div class="progress-tracker">
            <div class="progress-label">
                <span class="left">Employee ${deferralWord}</span>
                <span class="right">${fmt(T.deferralRegular)} / ${fmt(L.deferral)}</span>
            </div>
            <div class="progress-bar-outer"><div class="progress-bar-inner pretax-bar" style="width: ${deferralPct}%"></div></div>
            <div class="progress-marker">${M.deferralMaxed
                ? `✅ Maxed at ${m(M.deferralMaxed)} — ${fmt(p0.deferralRegular)}/paycheck`
                : `${deferralPct.toFixed(0)}% — needs a higher contribution to max out`}</div>
        </div>
        ${catchUpBlock}
        <div class="progress-tracker" style="margin-top: 0.8rem;">
            <div class="progress-label">
                <span class="left">Employer Match (${inp.matchPct}% of yours)</span>
                <span class="right">${fmt(T.match)}/year</span>
            </div>
            <div class="progress-bar-outer"><div class="progress-bar-inner match-bar" style="width: ${Math.min(100, T.match / L.total415 * 100)}%"></div></div>
            <div class="progress-marker">${fmt(p0.match)}/paycheck · ${M.deferralMaxed ? `stops with your contributions at ${m(M.deferralMaxed)}` : 'continues all year'}${plan.lostMatch > 1 ? ` · <strong style="color:var(--red);">${fmt(plan.lostMatch)} lost to the 415(c) limit</strong>` : ''}</div>
        </div>
        ${afterTaxBlock}

        <div class="progress-tracker" style="margin-top: 1.2rem; padding-top: 1rem; border-top: 1px solid var(--border);">
            <div class="progress-label">
                <span class="left">Total 415(c) Limit</span>
                <span class="right">${fmt(T.total415)} / ${fmt(L.total415)}</span>
            </div>
            <div class="progress-bar-outer">
                <div class="progress-bar-stacked">
                    <div class="segment segment-employee" style="width: ${T.deferralRegular / L.total415 * 100}%"></div>
                    <div class="segment segment-match" style="width: ${T.match / L.total415 * 100}%"></div>
                    ${T.afterTax > 0 ? `<div class="segment segment-aftertax" style="width: ${T.afterTax / L.total415 * 100}%"></div>` : ''}
                </div>
            </div>
            <div class="legend">
                <div class="legend-item"><div class="legend-dot" style="background: var(--accent);"></div> Employee ${fmt(T.deferralRegular)}</div>
                <div class="legend-item"><div class="legend-dot" style="background: var(--blue);"></div> Employer ${fmt(T.match)}</div>
                ${T.afterTax > 0 ? `<div class="legend-item"><div class="legend-dot" style="background: var(--orange);"></div> After-Tax ${fmt(T.afterTax)}</div>` : ''}
            </div>
            <div class="progress-marker">${M.total415Maxed ? `✅ Maxed at ${m(M.total415Maxed)}` : `${totalPct.toFixed(0)}% of total limit`}</div>
        </div>

        <div style="margin-top: 1.5rem;">
            <h3 style="font-size: 0.9rem; color: var(--text-dim); margin-bottom: 0.5rem;">Front-Load Timeline</h3>
            ${milestoneRow(M.deferralMaxed, `Employee ${deferralWord} Max (${fmt(L.deferral)})`, 'Will not be reached at current rate', `${fmt(p0.deferralRegular)}/check`)}
            ${L.catchUp > 0 ? milestoneRow(M.catchUpMaxed, `Catch-Up Max (${fmt(L.catchUp)})`, 'Will not be reached at current rate', fmt(T.catchUp)) : ''}
            ${inp.afterTaxPct > 0 ? milestoneRow(M.afterTaxStopped, 'After-Tax Contributions Stop', '415(c) limit not reached', `${fmt(p0.afterTax)}/check`) : ''}
            ${milestoneRow(M.total415Maxed, `Total 415(c) Maxed (${fmt(L.total415)})`, `${totalPct.toFixed(0)}% — not reached at current rates`, `${fmt(T.total415)}/year`, '🎉')}
            ${M.ssCapped ? milestoneRow(M.ssCapped, `Social Security Wage Base Reached (${fmt0(L.ssWageBase)})`, '', `+${fmt(p0.ss)}/check`, '💸') : ''}
        </div>

        <div style="margin-top: 1.5rem;">
            <h3 style="font-size: 0.9rem; color: var(--text-dim); margin-bottom: 0.75rem;">Paycheck Comparison: Front-Loading vs. After Max-Out</h3>
            <div class="frontload-timeline">
                <div class="phase-card">
                    <div class="phase-title">⚡ During Front-Loading ${phaseRange}</div>
                    <div class="phase-amount" style="color: var(--accent-light);">${fmt(p0.takeHome)}</div>
                    <div class="phase-detail">take-home per paycheck</div>
                    <div class="phase-detail" style="margin-top: 0.5rem;">
                        401(k): ${fmt(p0.deferralRegular + p0.catchUp)}${p0.afterTax > 0 ? ' + ' + fmt(p0.afterTax) + ' after-tax' : ''}<br>
                        Taxes: ${fmt(p0.taxes)}
                    </div>
                </div>
                <div class="phase-card phase-after">
                    <div class="phase-title">🎉 After Max-Out ${afterRange}</div>
                    <div class="phase-amount" style="color: var(--green);">${after ? fmt(after.takeHome) : '—'}</div>
                    <div class="phase-detail">take-home per paycheck</div>
                    ${after ? `<div class="phase-detail" style="margin-top: 0.5rem;">
                        401(k): ${fmt(after.deferralRegular + after.catchUp + after.afterTax)}<br>
                        Taxes: ${fmt(after.taxes)} (withholding rises as 401(k) stops)<br>
                        <strong style="color: var(--green);">+${fmt(after.takeHome - p0.takeHome)} more per paycheck</strong>
                    </div>` : ''}
                </div>
            </div>
        </div>`;
}

function milestoneRow(milestone, title, pendingText, value, doneIcon) {
    return `<div class="milestone-row">
        <div class="milestone-icon ${milestone ? 'active' : 'pending'}">${milestone ? (doneIcon || '✅') : '⏳'}</div>
        <div class="milestone-text">
            <div class="primary">${title}</div>
            <div class="secondary">${milestone ? `Paycheck #${milestone.n} · ${milestone.label}` : pendingText}</div>
        </div>
        <div class="milestone-value">${value}</div>
    </div>`;
}

// ============================================================
// 401(k) max-out projection
// ============================================================
function renderProjection(plan) {
    const card = $('projectionCard');
    const inp = plan.inputs;
    const empPct = inp.deferralPct, afterTaxPct = inp.afterTaxPct, matchPct = inp.matchPct;
    if (empPct <= 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const n = plan.payFrequency;
    const LIMIT_EMP = plan.limits.deferral;
    const LIMIT_TOTAL = plan.limits.total415;
    const dates = BudgetEngine.payDates(plan.year, n);
    const label = t => BudgetEngine.fmtDate(dates[Math.min(t, n) - 1]);
    const targets = [4, 6, 8, 10, 12].filter(t => t <= n);

    const rows = targets.map(t => {
        const salaryForEmp = (LIMIT_EMP * n) / (empPct / 100 * t);
        let salaryForTotal = null;
        if (afterTaxPct > 0) {
            const afterTaxTarget = LIMIT_TOTAL - LIMIT_EMP * (1 + matchPct / 100);
            salaryForTotal = afterTaxTarget > 0
                ? Math.max(salaryForEmp, (afterTaxTarget * n) / (afterTaxPct / 100 * t))
                : salaryForEmp;
        }
        return `<tr>
            <td style="padding: 0.5rem 0.75rem; font-weight: 500;">${t} checks <span style="color:var(--text-dim); font-weight:400;">(${label(t)})</span></td>
            <td style="padding: 0.5rem 0.75rem; text-align: right; font-weight: 600; color: var(--accent-light);">${fmt(salaryForEmp)}</td>
            <td style="padding: 0.5rem 0.75rem; text-align: right; color: var(--text-dim);">${empPct}% × ${fmt(salaryForEmp / n)}</td>
            ${afterTaxPct > 0 ? `<td style="padding: 0.5rem 0.75rem; text-align: right; font-weight: 600; color: var(--green);">${fmt(salaryForTotal)}</td>` : ''}
        </tr>`;
    }).join('');

    const tip = Math.min(8, n);
    $('projectionContent').innerHTML = `
        <p style="font-size: 0.85rem; color: var(--text-dim); margin-bottom: 1rem;">
            At your current <strong>${empPct}%</strong> employee contribution${afterTaxPct > 0 ? ` and <strong>${afterTaxPct}%</strong> after-tax` : ''}, here's the salary needed to max out in ${plan.year}:
        </p>
        <div style="overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse; font-size: 0.85rem;">
                <thead><tr style="border-bottom: 2px solid var(--border);">
                    <th style="padding: 0.5rem 0.75rem; text-align: left; color: var(--text-dim); font-weight: 600;">Target</th>
                    <th style="padding: 0.5rem 0.75rem; text-align: right; color: var(--text-dim); font-weight: 600;">Salary for Employee Max (${fmt(LIMIT_EMP)})</th>
                    <th style="padding: 0.5rem 0.75rem; text-align: right; color: var(--text-dim); font-weight: 600;">Per Paycheck</th>
                    ${afterTaxPct > 0 ? `<th style="padding: 0.5rem 0.75rem; text-align: right; color: var(--text-dim); font-weight: 600;">Salary for 415(c) Max (${fmt(LIMIT_TOTAL)})</th>` : ''}
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </div>
        <p style="font-size: 0.78rem; color: var(--text-dim); margin-top: 0.75rem;">
            💡 To max employee contributions in ≤${tip} paychecks (${label(tip)}), you'd need ≥ <strong>${fmt((LIMIT_EMP * n) / (empPct / 100 * tip))}</strong>/year at ${empPct}%.
        </p>`;
}

// ============================================================
// HSA tracker
// ============================================================
function renderHsaTracker(plan) {
    const card = $('hsaTrackerCard');
    const inp = plan.inputs, T = plan.totals, L = plan.limits;
    if (inp.hsaPerPaycheck <= 0 && inp.hsaEmployerAnnual <= 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const limit = L.hsa;
    const total = T.hsaEmployee + T.hsaEmployer;
    const remaining = Math.max(0, limit - total);
    const maxed = plan.milestones.hsaMaxed;
    const coverage = inp.hsaCoverage === 'family' ? 'Family coverage' : 'Self-only coverage';
    const catchUp = inp.age >= TAX_DATA.CONSTANTS.ages.hsaCatchUp ? ' + $1,000 catch-up (55+)' : '';
    const ficaSaved = T.hsaEmployee * 0.0765;
    const needed = plan.payFrequency > 0 ? L.hsaEmployeeCap / plan.payFrequency : 0;

    $('hsaTrackerContent').innerHTML = `
        <div style="font-size: 0.82rem; color: var(--text-dim); margin-bottom: 0.75rem;">${coverage}: ${fmt0(limit)} limit${catchUp}</div>
        <div class="progress-tracker">
            <div class="progress-label"><span class="left">Your Contributions</span><span class="right">${fmt(T.hsaEmployee)}/year</span></div>
            <div class="progress-bar-outer"><div class="progress-bar-inner pretax-bar" style="width: ${Math.min(100, T.hsaEmployee / limit * 100)}%"></div></div>
            <div class="progress-marker">${fmt(inp.hsaPerPaycheck)}/paycheck × ${plan.payFrequency}${T.hsaEmployee < inp.hsaPerPaycheck * plan.payFrequency - 0.01 ? ` · stops at ${fmt(L.hsaEmployeeCap)} to stay within the limit` : ''}</div>
        </div>
        ${T.hsaEmployer > 0 ? `
        <div class="progress-tracker" style="margin-top: 0.8rem;">
            <div class="progress-label"><span class="left">Employer Contribution</span><span class="right">${fmt(T.hsaEmployer)}/year</span></div>
            <div class="progress-bar-outer"><div class="progress-bar-inner match-bar" style="width: ${Math.min(100, T.hsaEmployer / limit * 100)}%"></div></div>
            <div class="progress-marker">${fmt(T.hsaEmployer / 2)} in January + ${fmt(T.hsaEmployer / 2)} in July</div>
        </div>` : ''}
        <div class="progress-tracker" style="margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid var(--border);">
            <div class="progress-label"><span class="left">Total vs. Annual Limit</span><span class="right">${fmt(total)} / ${fmt(limit)}</span></div>
            <div class="progress-bar-outer"><div class="progress-bar-stacked">
                <div class="segment segment-employee" style="width: ${T.hsaEmployee / limit * 100}%"></div>
                ${T.hsaEmployer > 0 ? `<div class="segment segment-match" style="width: ${T.hsaEmployer / limit * 100}%"></div>` : ''}
            </div></div>
            <div class="progress-marker">${maxed
                ? `✅ Maxed at paycheck #${maxed.n} (${maxed.label}) — FICA savings: ~${fmt(ficaSaved)}`
                : `${Math.min(100, total / limit * 100).toFixed(0)}% — ${fmt(remaining)} remaining · contribute ${fmt(needed)}/paycheck to max`}</div>
        </div>`;
}

// ============================================================
// Annual cash flow
// ============================================================
function renderCashFlow(plan) {
    const card = $('cashflowCard');
    if (plan.inputs.salary <= 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const C = plan.cash, M = plan.milestones;
    const monthlyExpenses = plan.inputs.monthlyExpenses;

    const phases = M.contributionsEnd && C.phase2Paychecks > 0 ? `
        <div class="cashflow-phases">
            <div class="cf-phase ${C.phase1Average - monthlyExpenses < 0 ? 'phase-deficit' : 'phase-surplus'}">
                <div class="cf-title">⚡ Phase 1: Front-Loading (${C.phase1Range})</div>
                <div class="cf-amount" style="color: ${C.phase1Average < monthlyExpenses ? 'var(--red)' : 'var(--green)'};">${fmt(C.phase1Average)}/mo</div>
                <div class="cf-detail">
                    Paychecks 1–${M.contributionsEnd.n} (monthly equivalent)<br>
                    Monthly budget: ${fmt(monthlyExpenses)}<br>
                    ${C.phase1Average < monthlyExpenses
                        ? `<strong style="color:var(--red);">Shortfall: ${fmt(monthlyExpenses - C.phase1Average)}/mo</strong>`
                        : `<strong style="color:var(--green);">Surplus: ${fmt(C.phase1Average - monthlyExpenses)}/mo</strong>`}
                </div>
            </div>
            <div class="cf-phase phase-surplus">
                <div class="cf-title">🎉 Phase 2: After Max-Out (${C.phase2Range})</div>
                <div class="cf-amount" style="color: var(--green);">${fmt(C.phase2Average)}/mo</div>
                <div class="cf-detail">
                    Paychecks ${M.contributionsEnd.n + 1}–${plan.payFrequency} (monthly equivalent)<br>
                    Monthly budget: ${fmt(monthlyExpenses)}<br>
                    <strong style="color:${C.phase2Average >= monthlyExpenses ? 'var(--green)' : 'var(--red)'};">${C.phase2Average >= monthlyExpenses ? 'Surplus' : 'Shortfall'}: ${fmt(Math.abs(C.phase2Average - monthlyExpenses))}/mo</strong>
                </div>
            </div>
        </div>` : '';

    const buffer = C.bufferNeeded > 0 ? `
        <div class="cf-buffer-bar">
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <div style="font-size: 0.85rem; font-weight: 600;">💰 Savings Buffer Needed</div>
                    <div style="font-size: 0.78rem; color: var(--text-dim);">Cash reserve to cover the lean months before take-home catches up</div>
                </div>
                <div style="font-size: 1.5rem; font-weight: 700; color: var(--orange);">${fmt(C.bufferNeeded)}</div>
            </div>
        </div>` : `
        <div class="cf-buffer-bar">
            <div style="font-size: 0.85rem; font-weight: 600; color: var(--green);">✅ No Savings Buffer Needed</div>
            <div style="font-size: 0.78rem; color: var(--text-dim);">Your take-home covers your budget every month</div>
        </div>`;

    $('cashflowContent').innerHTML = `
        <div class="cf-annual-card">
            <div class="cf-label">Annual Take-Home (Cash)</div>
            <div class="cf-big">${fmt(C.annualTakeHome)}</div>
            <div class="cf-sub">Monthly budget allowance: <strong>${fmt(C.monthlyAverage)}</strong>/mo · ${fmt(plan.summary.averageTakeHome)}/paycheck average${plan.totals.rsuNetShares > 0 ? ` · plus ${fmt(plan.totals.rsuNetShares)} in net RSU shares (not counted as cash)` : ''}</div>
        </div>
        ${phases}
        ${buffer}
        <div style="margin-top: 1.25rem;">
            <div style="font-size: 0.85rem; font-weight: 600; margin-bottom: 0.5rem;">Monthly Cash Flow</div>
            <div class="cf-month-grid">
                ${plan.monthly.map(mo => `<div class="cf-month ${mo.cashFlow >= 0 ? 'surplus' : 'deficit'}" title="${mo.paychecks} paycheck${mo.paychecks === 1 ? '' : 's'}${mo.supplementalCash ? ' + bonus/RSU ' + fmt(mo.supplementalCash) : ''}">
                    <span class="month-label">${mo.name}${mo.supplementalCash ? ' 🎁' : ''}${mo.paychecks > Math.round(plan.payFrequency / 12) ? ' ✚' : ''}</span>
                    <span class="month-val">${mo.cashFlow >= 0 ? '+' : ''}${fmt(mo.cashFlow)}</span>
                </div>`).join('')}
            </div>
            <div style="font-size: 0.72rem; color: var(--text-dim); margin-top: 0.4rem;">🎁 bonus/RSU cash · ✚ extra paycheck that month</div>
        </div>
        <div class="summary-grid" style="margin-top: 1.25rem;">
            <div class="summary-stat"><div class="label">Annual Take-Home</div><div class="value positive">${fmt(C.annualTakeHome)}</div></div>
            <div class="summary-stat"><div class="label">Annual Budget</div><div class="value" style="color: var(--blue);">${fmt(C.annualExpenses)}</div><div class="sub">${fmt(monthlyExpenses)}/mo</div></div>
            <div class="summary-stat"><div class="label">Annual Surplus/Deficit</div><div class="value ${C.annualSurplus >= 0 ? 'positive' : 'negative'}">${fmt(C.annualSurplus)}</div><div class="sub">${C.annualSurplus >= 0 ? 'You can afford this budget ✓' : 'Budget exceeds take-home ⚠️'}</div></div>
            <div class="summary-stat"><div class="label">Monthly Budget Target</div><div class="value" style="color: var(--accent-light);">${fmt(C.monthlyAverage)}</div><div class="sub">Annual take-home ÷ 12</div></div>
        </div>`;
}

// ============================================================
// Paycheck-by-paycheck schedule
// ============================================================
function renderPaycheckSchedule(plan) {
    const card = $('scheduleCard');
    if (plan.inputs.salary <= 0) { card.style.display = 'none'; return; }
    card.style.display = '';
    const rows = plan.paychecks.map(p => ({ sort: p.date.getTime() + 0, html: `<tr>
            <td>${p.n}</td><td>${p.label}</td><td>${fmt(p.gross)}</td>
            <td>${fmt(p.deferralRegular + p.catchUp)}</td><td>${fmt(p.afterTax)}</td><td>${fmt(p.match)}</td>
            <td>${fmt(p.fedWithholding)}</td><td>${fmt(p.ss + p.medicare + p.addlMedicare)}</td>
            <td>${fmt(p.stateWithholding + p.localWithholding + Object.values(p.programs).reduce((a, b) => a + b, 0))}</td>
            <td>${fmt(p.hsa + p.healthFsa + p.dcfsa + p.addInsurance + p.otherPreTax + p.espp + p.legalPlan + p.ltdOffset)}</td>
            <td class="th-cell">${fmt(p.takeHome)}</td></tr>` }))
        .concat(plan.supplemental.map(s => ({ sort: s.date.getTime() + 1, html: `<tr class="supp-row">
            <td>${s.kind === 'rsu' ? '📈' : '🎁'}</td><td>${s.dateLabel} · ${s.label}</td><td>${fmt(s.amount)}</td>
            <td>${fmt(s.deferralRegular + s.catchUp)}</td><td>${fmt(s.afterTax)}</td><td>${fmt(s.match)}</td>
            <td>${fmt(s.fedWithholding)}</td><td>${fmt(s.ss + s.medicare + s.addlMedicare)}</td>
            <td>${fmt(s.stateWithholding + s.localWithholding + Object.values(s.programs).reduce((a, b) => a + b, 0))}</td>
            <td>—</td><td class="th-cell">${fmt(s.net)}${s.cash ? '' : ' <span title="Delivered as shares, not cash">(shares)</span>'}</td></tr>` })))
        .sort((a, b) => a.sort - b.sort).map(r => r.html).join('');
    const T = plan.totals;
    $('scheduleContent').innerHTML = `
        <details>
            <summary>Show all ${plan.payFrequency} paychecks${plan.supplemental.length ? ` + ${plan.supplemental.length} bonus/RSU events` : ''}</summary>
            <div class="schedule-wrap">
                <table class="schedule-table">
                    <thead><tr><th>#</th><th>Date</th><th>Gross</th><th>401(k)</th><th>After-tax 401(k)</th><th>Match</th><th>Federal</th><th>SS + Medicare</th><th>State & other</th><th>Other deductions</th><th>Take-home</th></tr></thead>
                    <tbody>${rows}</tbody>
                    <tfoot><tr><td></td><td>Total</td><td>${fmt(T.gross)}</td><td>${fmt(T.deferralRegular + T.catchUp)}</td><td>${fmt(T.afterTax)}</td><td>${fmt(T.match)}</td>
                        <td>${fmt(T.fedWithholding)}</td><td>${fmt(T.ss + T.medicare + T.addlMedicare)}</td><td>${fmt(T.stateWithholding + T.localWithholding + T.programsTotal)}</td>
                        <td>${fmt(T.hsaEmployee + T.healthFsa + T.dcfsa + T.addInsurance + T.otherPreTax + T.espp + T.legalPlan + T.ltdOffset)}</td>
                        <td class="th-cell">${fmt(T.paycheckTakeHome + T.supplementalNet)}</td></tr></tfoot>
                </table>
            </div>
        </details>`;
}

// ============================================================
// Tax refund estimator (withholding vs. what you actually owe)
// ============================================================
function renderTaxRefundEstimator(plan) {
    const card = $('taxRefundCard');
    if (plan.inputs.salary <= 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const R = plan.refund, Lb = plan.liability, n = plan.payFrequency, w4 = plan.inputs.w4Extra;
    const diff = R.federal;
    let cls, emoji, label;
    if (diff > 100) { cls = 'refund'; emoji = '🎉'; label = 'Estimated Federal Refund'; }
    else if (diff < -100) { cls = 'owed'; emoji = '⚠️'; label = 'Estimated Federal Amount Owed'; }
    else { cls = 'balanced'; emoji = '✅'; label = 'Roughly Balanced'; }

    let context;
    if (diff < -100) {
        context = `Your withholding is about ${fmt(-diff)} short. Add about <strong>${fmt(-diff / n)}</strong> per paycheck on W-4 line 4(c)${w4 > 0 ? ` (raise it from ${fmt(w4)} to ${fmt(w4 - diff / n)})` : ''}.`;
    } else if (diff > 100) {
        context = w4 > 0
            ? `You're over-withholding. Lowering W-4 extra withholding to about <strong>${fmt(Math.max(0, w4 - diff / n))}</strong>/paycheck would target a $0 refund.`
            : 'You\'re over-withholding — a refund is an interest-free loan to the IRS. A new W-4 can bring it closer to $0.';
    } else {
        context = 'Your withholding closely matches your estimated tax. No significant refund or payment expected.';
    }

    const row = (k, v, style) => `<div class="refund-row"><span class="rr-key">${k}</span><span class="rr-val"${style ? ` style="${style}"` : ''}>${v}</span></div>`;
    const deductionLabel = Lb.useItemized ? 'Itemized deductions' : 'Standard deduction';
    const drivers = R.drivers.filter(d => Math.abs(d.amount) >= 1);
    const stateBlock = plan.state.none ? '' : `
        <div class="refund-breakdown">
            <h4>🏛️ ${escapeHTML(plan.state.name)}${plan.inputs.localTaxPct ? ' + local' : ''}</h4>
            ${row('Withheld', fmt(R.stateWithheld))}
            ${row('Estimated tax', fmt(R.stateOwed))}
            ${row(R.state >= 0 ? 'Estimated refund' : 'Estimated owed', fmt(Math.abs(R.state)), `color: ${R.state >= 0 ? 'var(--green)' : 'var(--red)'};`)}
        </div>`;

    $('taxRefundContent').innerHTML = `
        <div class="refund-estimator">
            <div class="refund-summary">
                <div class="refund-stat">
                    <div class="rs-label">Federal Tax Withheld</div>
                    <div class="rs-value" style="color: var(--red);">${fmt(R.federalWithheld)}</div>
                    <div class="rs-sub">Paychecks + bonus/RSU + W-4 extra</div>
                </div>
                <div class="refund-stat">
                    <div class="rs-label">Federal Tax You Owe</div>
                    <div class="rs-value" style="color: var(--orange);">${fmt(R.federalOwed)}</div>
                    <div class="rs-sub">Income tax after credits + Additional Medicare</div>
                </div>
                <div class="refund-stat">
                    <div class="rs-label">Effective Rate (all taxes)</div>
                    <div class="rs-value" style="color: var(--text);">${pct(Lb.effectiveRate)}</div>
                    <div class="rs-sub">Federal bracket: ${pct(Lb.marginalRate, 0)}</div>
                </div>
            </div>

            <div class="refund-result ${cls}">
                <div class="rr-label">${emoji} ${label}</div>
                <div class="rr-amount">${fmt(Math.abs(diff))}</div>
                <div class="rr-context">${context}</div>
            </div>

            ${drivers.length ? `<div class="refund-breakdown">
                <h4>🔍 What's driving the difference</h4>
                ${drivers.map(d => row(escapeHTML(d.label), (d.amount >= 0 ? '+' : '−') + fmt(Math.abs(d.amount)), `color: ${d.amount >= 0 ? 'var(--green)' : 'var(--red)'};`)).join('')}
                <div style="font-size: 0.75rem; color: var(--text-dim); margin-top: 0.4rem;">+ adds to your refund · − adds to what you owe</div>
            </div>` : ''}

            <div class="refund-breakdown">
                <h4>📋 How your federal tax is figured (${plan.year})</h4>
                ${row('W-2 wages (after pre-tax deductions)', fmt(Lb.agi))}
                ${row(deductionLabel, '−' + fmt(Lb.deduction))}
                ${Lb.useItemized ? row(`&nbsp;&nbsp;SALT ${fmt(Lb.saltPaid)} paid, ${fmt(Lb.saltAllowed)} allowed (cap ${fmt0(Lb.saltCap)})`, '') : ''}
                ${Lb.senior > 0 ? row('Senior deduction (65+)', '−' + fmt(Lb.senior)) : ''}
                ${Lb.nonItemizerCharitable > 0 ? row('Charitable deduction (non-itemizer)', '−' + fmt(Lb.nonItemizerCharitable)) : ''}
                ${row('Taxable income', fmt(Lb.taxableIncome))}
                ${row('Tax from brackets', fmt(Lb.ordinaryTax))}
                ${Lb.credits.total > 0 ? row('Child & dependent credits', '−' + fmt(Lb.credits.total)) : ''}
                ${Lb.addlMedicare > 0 ? row('Additional Medicare tax (0.9%)', fmt(Lb.addlMedicare)) : ''}
                <div class="refund-row" style="border-top: 2px solid var(--border); padding-top: 0.6rem; margin-top: 0.2rem;">
                    <span class="rr-key" style="font-weight: 700; color: var(--text);">Total federal tax</span>
                    <span class="rr-val" style="font-size: 1rem;">${fmt(Lb.federal)}</span>
                </div>
            </div>
            ${stateBlock}
            <div class="refund-w4-tip">
                💡 Withholding is modeled with the IRS percentage method (Pub. 15-T) on each paycheck, and bonuses/RSUs at the flat ${pct(TAX_DATA.CONSTANTS.supplementalWithholding.rate, 0)} supplemental rate.
                If you'll owe more than $1,000, adjust W-4 line 4(c) or make an estimated payment to avoid an underpayment penalty.
            </div>
        </div>`;
}
