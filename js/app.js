/*
 * Budget Builder — UI layer.
 * Reads the form, runs BudgetEngine.computePlan once, and renders every view
 * from that single result (`currentPlan`).
 */

const FORM_FIELDS = [
    'annualSalary', 'payType', 'hourlyRate', 'hoursPerWeek', 'filingStatus', 'state', 'payFrequency', 'w4Extra',
    'raiseSalary', 'raiseMonth', 'targetRefund', 'priorYearTax', 'priorYearAgi',
    'bonusAnnual', 'bonusMonth', 'rsuAnnual', 'rsuSchedule',
    'contrib401k', 'deferralType', 'employerMatch', 'matchCapPct', 'employerContrib', 'afterTax401k', 'espp', 'esppDiscount', 'esppMax',
    'hsaPerPaycheck', 'hsaEmployer', 'hsaCoverage', 'healthFsa', 'dcfsa', 'healthPremiums',
    'age', 'children', 'otherDependents', 'rothCatchUp', 'localTax', 'spouseWages', 'spouseWithholding', 'otherMonthlyIncome', 'otherTaxableIncome',
    'itemSalt', 'itemMortgage', 'itemCharitable', 'itemOther', 'taxYear'
];
const FEATURE_FIELDS = ['hasBonus', 'hasRsu', 'has401k', 'hasHealth', 'hasHsa', 'hasFsa', 'hasEspp', 'hasCustom'];
const CHECKBOX_FIELDS = ['bonus401k', 'rsuAsCash', 'w4Dependents', 'w4Step2', 'waCaresExempt', 'paidLeaveEmployerPaid', 'matchTrueUp', 'givingDeductible', 'hasRaise', 'esppBonus'].concat(FEATURE_FIELDS);
const BUDGET_CATEGORIES = ['bills', 'spending', 'savings', 'giving'];
const VIEWS = ['overview', 'income', 'benefits', 'budget', 'debt', 'taxes', 'cashflow', 'settings'];

const SECTION_LABELS = {
    brackets: 'tax brackets & standard deduction',
    retirement: '401(k)/IRA limits',
    hsa: 'HSA limits',
    fsa: 'FSA limits',
    fica: 'Social Security wage base',
    credits: 'child tax credit',
    deductions: 'SALT cap & other deductions'
};

const DEDUCTION_KIND_LABELS = {
    pretax: 'Pre-tax',
    section125: 'Pre-tax (no FICA)',
    posttax: 'After-tax',
    charity: 'Charity (after-tax)'
};

const COLORS = {
    takehome: 'var(--c-takehome)', tax: 'var(--c-tax)', pretax: 'var(--c-pretax)', posttax: 'var(--c-posttax)',
    bills: 'var(--c-bills)', spending: 'var(--c-spending)', savings: 'var(--c-savings)', giving: 'var(--c-giving)', left: 'var(--c-left)'
};

let selectedYear = new Date().getFullYear();
let currentPlan = null;

// ============================================================
// Helpers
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
    const v = n || 0;
    return (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmt0(n) {
    const v = Math.round(n || 0);
    return (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-US');
}

function pct(n, digits) {
    return ((n || 0) * 100).toFixed(digits === undefined ? 1 : digits) + '%';
}

function numVal(id) { return parseFloat($(id).value) || 0; }
function curVal(id) { return parseCurrency($(id).value); }
function isOn(id) { return $(id).checked; }
function icon(name) { return `<svg class="icon"><use href="#i-${name}"/></svg>`; }
function show(id, visible) { const el = $(id); if (el) el.classList.toggle('hidden', !visible); }

function getPaychecks() {
    return parseInt($('payFrequency').value) || 24;
}

function statRow(label, value, opts) {
    const o = opts || {};
    return `<div class="stat-row${o.cls ? ' ' + o.cls : ''}">
        <span class="stat-label">${label}${o.sub ? `<small>${o.sub}</small>` : ''}</span>
        <span class="stat-value"${o.color ? ` style="color: ${o.color}"` : ''}>${value}</span>
    </div>`;
}

function alertBox(kind, text) {
    const ic = kind === 'bad' || kind === 'warn' ? 'alert' : kind === 'good' ? 'check' : 'info';
    return `<div class="alert ${kind}">${icon(ic)}<div>${text}</div></div>`;
}

// ============================================================
// Navigation, segmented controls, chips
// ============================================================
function showView(name) {
    if (!VIEWS.includes(name)) name = 'overview';
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    const v = $('view-' + name);
    $('pageTitle').textContent = v.dataset.title;
    $('pageSub').textContent = v.dataset.sub || '';
    try { localStorage.setItem('bb-view', name); } catch (e) { /* storage unavailable */ }
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent('bb:view', { detail: name }));
}

function initNav() {
    document.querySelectorAll('.nav-item[data-view], .data-chip[data-view]').forEach(b =>
        b.addEventListener('click', () => showView(b.dataset.view)));
    // In-text links such as "See Cash flow"
    document.addEventListener('click', e => {
        const a = e.target.closest('a[data-goto]');
        if (a) { e.preventDefault(); showView(a.dataset.goto); }
    });
}

function initSegmented() {
    document.querySelectorAll('.seg[data-for]').forEach(seg => {
        const sel = $(seg.dataset.for);
        seg.innerHTML = '';
        [...sel.options].forEach(opt => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = opt.dataset.short || opt.textContent;
            b.dataset.value = opt.value;
            b.addEventListener('click', () => {
                sel.value = opt.value;
                sel.dispatchEvent(new Event('change'));
                syncSegmented();
            });
            seg.appendChild(b);
        });
    });
    syncSegmented();
}

function syncSegmented() {
    document.querySelectorAll('.seg[data-for]').forEach(seg => {
        const v = $(seg.dataset.for).value;
        seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.value === v));
    });
    document.querySelectorAll('.chip input').forEach(i => i.closest('.chip').classList.toggle('on', i.checked));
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
        opt.textContent = y + (TAX_DATA.FEDERAL[y] ? '' : ' (est.)');
        sel.appendChild(opt);
    }
    sel.value = prev || thisYear;
    if (!sel.value) sel.value = years[years.length - 1];
    selectedYear = parseInt(sel.value);
}

function onYearChange() {
    const y = parseInt($('taxYear').value);
    if (!y) return;
    const prev = typeof openYearNumber === 'function' ? openYearNumber() : selectedYear;
    if (y === prev) return;
    // Each year has its own numbers: show that year (unsaved typing is saved to the year it belongs to first)
    $('taxYear').value = prev;
    if (typeof openYear === 'function') { openYear(y); return; }
    $('taxYear').value = y;
    selectedYear = y;
    calculate();
}

// ============================================================
// Budget line items (bills / spending / savings / giving)
// ============================================================
let itemCounter = 0;

function initBudgetItems() {
    ['Rent / mortgage', 'Utilities', 'Phone & internet', 'Insurance'].forEach(n => addItem('bills', n));
    ['Groceries', 'Transportation', 'Dining out', 'Entertainment'].forEach(n => addItem('spending', n));
    ['Emergency fund', 'Vacation'].forEach(n => addItem('savings', n));
    ['Charity / place of worship'].forEach(n => addItem('giving', n));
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
    name.addEventListener('input', () => scheduleAutosave());

    const amount = document.createElement('input');
    amount.type = 'text';
    amount.inputMode = 'decimal';
    amount.placeholder = '$ / month';
    amount.value = defaultAmount;
    amount.addEventListener('input', () => { handleCurrencyInput(amount); calculate(); });

    const remove = document.createElement('button');
    remove.className = 'btn-remove';
    remove.title = 'Remove';
    remove.type = 'button';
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
// Custom payroll deductions
// ============================================================
function addDeduction(name = '', amount = '', kind = 'pretax') {
    const row = document.createElement('div');
    row.className = 'deduction-row';

    const n = document.createElement('input');
    n.type = 'text';
    n.placeholder = 'e.g. Life insurance';
    n.value = name;
    n.addEventListener('input', () => scheduleAutosave());

    const a = document.createElement('input');
    a.type = 'text';
    a.inputMode = 'decimal';
    a.placeholder = '$ / paycheck';
    a.value = amount;
    a.addEventListener('input', () => { handleCurrencyInput(a); calculate(); });

    const k = document.createElement('select');
    for (const [value, label] of Object.entries(DEDUCTION_KIND_LABELS)) {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = label;
        k.appendChild(opt);
    }
    k.value = DEDUCTION_KIND_LABELS[kind] ? kind : 'pretax';
    k.addEventListener('change', () => calculate());

    const rm = document.createElement('button');
    rm.className = 'btn-remove';
    rm.type = 'button';
    rm.title = 'Remove';
    rm.textContent = '×';
    rm.addEventListener('click', () => { row.remove(); calculate(); });

    row.append(n, a, k, rm);
    $('customDeductionList').appendChild(row);
    return row;
}

function getCustomDeductions() {
    return [...$('customDeductionList').querySelectorAll('.deduction-row')].map(row => {
        const inputs = row.querySelectorAll('input');
        return { name: inputs[0].value || 'Deduction', amount: parseCurrency(inputs[1].value), kind: row.querySelector('select').value };
    });
}

// ============================================================
// Inputs → engine
// ============================================================
function annualPay() {
    if ($('payType').value === 'hourly') {
        const hours = $('hoursPerWeek').value === '' ? 40 : numVal('hoursPerWeek');
        return curVal('hourlyRate') * hours * 52;
    }
    return curVal('annualSalary');
}

function readInputs(overrides) {
    const n = getPaychecks();
    const has401k = isOn('has401k');
    const customs = isOn('hasCustom') ? getCustomDeductions() : [];
    const payrollCharity = customs.filter(d => d.kind === 'charity').reduce((s, d) => s + d.amount, 0) * n;
    const giving = getCategoryTotal('giving');
    const spouseWh = $('spouseWithholding').value.trim();
    const inputs = {
        year: selectedYear,
        salary: annualPay(),
        raiseSalary: isOn('hasRaise') ? curVal('raiseSalary') : 0,
        raiseMonth: isOn('hasRaise') ? parseInt($('raiseMonth').value) || 0 : 0,
        payFrequency: n,
        filingStatus: $('filingStatus').value,
        state: $('state').value,
        age: parseInt($('age').value) || 0,
        deferralPct: has401k ? numVal('contrib401k') : 0,
        deferralType: $('deferralType').value,
        matchPct: has401k ? numVal('employerMatch') : 0,
        matchCapPct: has401k ? numVal('matchCapPct') : 0,
        matchTrueUp: isOn('matchTrueUp'),
        employerContribPct: has401k ? numVal('employerContrib') : 0,
        afterTaxPct: has401k ? numVal('afterTax401k') : 0,
        esppPct: isOn('hasEspp') ? numVal('espp') : 0,
        esppDiscountPct: $('esppDiscount').value === '' ? 15 : numVal('esppDiscount'),
        esppBonus: isOn('esppBonus'),
        esppAnnualMax: curVal('esppMax'),
        hsaPerPaycheck: isOn('hasHsa') ? curVal('hsaPerPaycheck') : 0,
        hsaEmployerAnnual: isOn('hasHsa') ? curVal('hsaEmployer') : 0,
        hsaCoverage: $('hsaCoverage').value,
        healthFsaPerPaycheck: isOn('hasFsa') ? curVal('healthFsa') : 0,
        dcfsaAnnual: isOn('hasFsa') ? curVal('dcfsa') : 0,
        healthPremiums: isOn('hasHealth') ? curVal('healthPremiums') : 0,
        customDeductions: customs,
        w4Extra: curVal('w4Extra'),
        w4ClaimDependents: isOn('w4Dependents'),
        w4Step2: isOn('w4Step2'),
        targetRefund: curVal('targetRefund'),
        priorYearTax: curVal('priorYearTax'),
        priorYearAgi: curVal('priorYearAgi'),
        bonusAnnual: isOn('hasBonus') ? curVal('bonusAnnual') : 0,
        bonusMonth: parseInt($('bonusMonth').value) || 9,
        bonus401k: isOn('bonus401k'),
        rsuAnnual: isOn('hasRsu') ? curVal('rsuAnnual') : 0,
        rsuSchedule: $('rsuSchedule').value,
        rsuAsCash: isOn('rsuAsCash'),
        children: parseInt($('children').value) || 0,
        otherDependents: parseInt($('otherDependents').value) || 0,
        priorYearHighEarner: $('rothCatchUp').value,
        spouseWages: curVal('spouseWages'),
        spouseFedWithholding: parseCurrency(spouseWh),
        spouseWithholdingKnown: spouseWh !== '',
        otherMonthlyIncome: curVal('otherMonthlyIncome'),
        otherTaxableIncome: curVal('otherTaxableIncome'),
        itemized: {
            salt: curVal('itemSalt'),
            mortgage: curVal('itemMortgage'),
            charitable: curVal('itemCharitable') + (isOn('givingDeductible') ? giving * 12 : 0) + payrollCharity,
            other: curVal('itemOther')
        },
        localTaxPct: numVal('localTax'),
        waCaresExempt: isOn('waCaresExempt'),
        paidLeaveEmployerPaid: isOn('paidLeaveEmployerPaid'),
        monthlyExpenses: BUDGET_CATEGORIES.reduce((s, c) => s + getCategoryTotal(c), 0)
    };
    return Object.assign(inputs, overrides || {});
}

function calculate() {
    if (typeof validateAllInputs === 'function') validateAllInputs();
    const plan = BudgetEngine.computePlan(readInputs());
    currentPlan = plan;

    syncSegmented();
    updateConditionalFields(plan);
    renderKpis(plan);
    renderBanner(plan);
    renderOverview(plan);
    renderPaycheckPreview(plan);
    renderBenefits(plan);
    renderBudget(plan);
    renderTaxes(plan);
    renderCashFlow(plan);
    renderStockSales(plan);
    renderSettingsData(plan);
    if (typeof analyzeDebt === 'function') analyzeDebt();
    if (typeof scheduleAutosave === 'function') scheduleAutosave();
    return plan;
}

// ============================================================
// Field visibility
// ============================================================
function updateConditionalFields(plan) {
    const inp = plan.inputs;
    const hourly = $('payType').value === 'hourly';
    show('salaryField', !hourly);
    show('hourlyRateField', hourly);
    show('hoursField', hourly);
    ['raiseSalaryField', 'raiseMonthField', 'raiseHint'].forEach(id => show(id, isOn('hasRaise')));
    show('bonusFields', isOn('hasBonus'));
    show('rsuFields', isOn('hasRsu'));
    show('spouseFields', inp.filingStatus === 'married_jointly');
    show('waCaresExemptRow', inp.state === 'WA');
    const leaveProgram = (TAX_DATA.STATE_PAYROLL[inp.state] || []).find(p => p.optOutField === 'paidLeaveEmployerPaid');
    show('paidLeaveEmployerPaidRow', !!leaveProgram);
    if (leaveProgram) $('paidLeaveEmployerPaidLabel').textContent = `My employer pays my ${leaveProgram.label} premium`;
    show('panel401k', isOn('has401k'));
    show('panelHealth', isOn('hasHealth'));
    show('panelHsa', isOn('hasHsa'));
    show('panelFsa', isOn('hasFsa'));
    show('panelEspp', isOn('hasEspp'));
    show('panelCustom', isOn('hasCustom'));

    const hint = $('catchUpHint');
    if (plan.limits.catchUp > 0) hint.textContent = `Catch-up eligible: +${fmt0(plan.limits.catchUp)}${plan.limits.rothCatchUpRequired ? ' (must be Roth)' : ''}`;
    else hint.textContent = inp.age ? '' : 'Add your age on Income for catch-up rules';

    const first = plan.summary.first;
    $('esppAmount').textContent = plan.totals.espp > 0
        ? `${fmt(first.espp)}/check · ${fmt0(plan.totals.espp)}/year · capped at ${fmt0(plan.limits.esppCap)}`
        : `After-tax; capped by the $25,000 purchase limit (${fmt0(plan.limits.esppCap)} at your discount)`;
}

// ============================================================
// KPI strip + banner
// ============================================================
function renderKpis(plan) {
    const has = plan.inputs.salary > 0;
    const set = (id, v) => { $(id).textContent = v; };
    const setColor = (id, c) => { $(id).style.color = c || ''; };
    if (!has) {
        ['kpiTakeHome', 'kpiMonthly', 'kpiLeftover', 'kpiTax', 'kpiSaved'].forEach(id => { set(id, '—'); setColor(id); });
        set('kpiTakeHomeSub', 'Enter your pay to start');
        set('kpiTaxLabel', 'Tax refund');
        show('taxBadge', false);
        return;
    }
    const p0 = plan.summary.first, C = plan.cash, T = plan.totals, R = plan.refund;
    set('kpiTakeHome', fmt0(p0.takeHome));
    set('kpiTakeHomeSub', plan.summary.maxTakeHome - plan.summary.minTakeHome > 1
        ? `Ranges ${fmt0(plan.summary.minTakeHome)}–${fmt0(plan.summary.maxTakeHome)}`
        : `${plan.payFrequency} paychecks in ${plan.year}`);
    set('kpiMonthly', fmt0(C.monthlyAverage));
    set('kpiMonthlySub', `${fmt0(C.annualTakeHome)} a year`);
    const left = C.monthlyAverage - plan.inputs.monthlyExpenses;
    set('kpiLeftover', fmt0(left));
    const lean = left >= 0 && C.shortMonths.length > 0;
    setColor('kpiLeftover', left < 0 ? 'var(--red)' : lean ? 'var(--amber)' : 'var(--green)');
    set('kpiLeftoverSub', plan.inputs.monthlyExpenses <= 0 ? 'Add a budget to see this'
        : lean ? `On average · short in ${C.shortMonthsLabel}`
        : `After a ${fmt0(plan.inputs.monthlyExpenses)} budget`);
    if (R.federal < -100) {
        set('kpiTaxLabel', 'Tax due');
        set('kpiTax', fmt0(-R.federal));
        setColor('kpiTax', 'var(--red)');
        set('kpiTaxSub', `Add ${fmt0(-R.federal / plan.payFrequency)}/check to W-4`);
    } else if (R.federal > 100) {
        set('kpiTaxLabel', 'Tax refund');
        set('kpiTax', fmt0(R.federal));
        setColor('kpiTax', 'var(--green)');
        set('kpiTaxSub', 'Federal, at filing time');
    } else {
        set('kpiTaxLabel', 'Taxes');
        set('kpiTax', 'Balanced');
        setColor('kpiTax', 'var(--blue)');
        set('kpiTaxSub', 'Withholding ≈ what you owe');
    }
    set('kpiSaved', fmt0(T.retirementSaved));
    set('kpiSavedSub', `${pct(T.gross > 0 ? T.retirementSaved / T.gross : 0, 0)} of gross · retirement + HSA`);
    const owe = R.federal < -1000;
    show('taxBadge', owe);
    if (owe) $('taxBadge').textContent = 'Owe';
}

function renderBanner(plan) {
    const msgs = [];
    const yd = plan.yearData;
    if (yd.estimatedSections.length) {
        const names = yd.estimatedSections.map(s => SECTION_LABELS[s]).join(', ');
        const from = [...new Set(yd.estimatedSections.map(s => yd.sectionYears[s]))].join('/');
        msgs.push(alertBox('warn', `<strong>${plan.year} figures aren't published yet</strong> for ${names}. Using ${from} values as an estimate.`));
    }
    const fr = TAX_DATA.freshness(new Date());
    if (fr.announcementSeason && fr.missingNext.length) {
        msgs.push(alertBox('info', `The IRS and SSA usually publish ${fr.nextYear} figures in October–November. This copy doesn't have ${fr.nextYear} ${fr.missingNext.map(s => SECTION_LABELS[s]).join(', ')} yet.`));
    }
    const el = $('dataBanner');
    el.innerHTML = msgs.join('');
    el.classList.toggle('hidden', !msgs.length);

    const chip = $('dataChip');
    const stale = yd.estimatedSections.length > 0 || (fr.announcementSeason && fr.missingNext.length > 0);
    chip.classList.toggle('stale', stale);
    const checked = new Date(TAX_DATA.VERIFIED + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    $('dataChipText').textContent = stale ? `${plan.year} tax data: estimated` : `${plan.year} tax data · checked ${checked}`;
}

// ============================================================
// Overview
// ============================================================
function paycheckSegments(p) {
    return [
        { label: 'Take-home', value: p.takeHome, color: COLORS.takehome },
        { label: 'Taxes', value: p.taxes, color: COLORS.tax },
        { label: 'Pre-tax savings & benefits', value: p.preTaxTotal, color: COLORS.pretax },
        { label: 'After-tax deductions', value: p.postTaxTotal, color: COLORS.posttax }
    ];
}

function renderOverview(plan) {
    const has = plan.inputs.salary > 0;
    show('overviewEmpty', !has);
    show('overviewContent', has);
    if (!has) return;

    const p0 = plan.summary.first, T = plan.totals, C = plan.cash, L = plan.liability, M = plan.milestones;
    const segs = paycheckSegments(p0);
    $('paycheckDonut').innerHTML = Charts.donut(segs, { centerValue: fmt0(p0.takeHome), centerLabel: 'take-home' });
    $('paycheckLegend').innerHTML = Charts.donutLegend(segs, p0.gross)
        + `<div class="dl-row" style="border-top: 1px solid var(--border); padding-top: 0.5rem;"><span></span><span class="dl-name">Gross pay</span><span></span><span class="dl-val">${fmt0(p0.gross)}</span></div>`;
    $('donutDesc').textContent = `${p0.label} paycheck · ${plan.year}`;

    $('glanceDesc').textContent = `${plan.year} · ${plan.state.name}`;
    const grossSub = [`salary ${fmt0(T.salary)}`].concat(T.bonus ? [`bonus ${fmt0(T.bonus)}`] : [], T.rsu ? [`RSUs ${fmt0(T.rsu)}`] : []).join(' · ');
    $('glanceList').innerHTML =
        statRow('Gross pay', fmt0(T.gross), { sub: grossSub }) +
        statRow('All taxes', fmt0(L.total), { sub: `${pct(L.effectiveRate)} of gross · ${pct(L.marginalRate, 0)} federal bracket${L.spouseShare > 0 ? ` · your share (household ${fmt0(L.householdTotal)})` : ''}`, color: 'var(--red)' }) +
        statRow('Saved for retirement & health', fmt0(T.retirementSaved), { sub: 'You + employer', color: 'var(--accent)' }) +
        statRow('Cash take-home', fmt0(C.annualTakeHome), { sub: `${fmt0(C.monthlyAverage)} a month on average` }) +
        statRow('Budget', fmt0(C.annualExpenses), { sub: `${fmt0(plan.inputs.monthlyExpenses)} a month` }) +
        statRow('Left over', fmt0(C.annualSurplus), { cls: 'total', color: C.annualSurplus >= 0 ? 'var(--green)' : 'var(--red)' });

    // Take-home per paycheck
    const endN = M.contributionsEnd ? M.contributionsEnd.n : null;
    let lastMonth = -1;
    const items = plan.paychecks.map(p => {
        const axisLabel = p.month !== lastMonth ? BudgetEngine.MONTHS[p.month] : '';
        lastMonth = p.month;
        return {
            label: p.label, value: p.takeHome, axisLabel,
            color: endN && p.n <= endN ? COLORS.pretax : COLORS.takehome,
            title: `Paycheck ${p.n} · ${p.label}: ${fmt(p.takeHome)}`
        };
    });
    const markers = [];
    if (endN) markers.push({ index: endN, text: '401(k) done' });
    if (M.ssCapped && M.ssCapped.n < plan.payFrequency && (!endN || Math.abs(M.ssCapped.n - endN) > 2)) markers.push({ index: M.ssCapped.n, text: 'Social Security maxed' });
    $('takeHomeChart').innerHTML = Charts.bars(items, { markers, barRatio: plan.payFrequency > 30 ? 0.62 : 0.66 });
    $('takeHomeLegend').innerHTML = endN
        ? `<span class="legend-item"><span class="swatch" style="background:${COLORS.pretax}"></span>While contributing to your 401(k)</span>
           <span class="legend-item"><span class="swatch" style="background:${COLORS.takehome}"></span>After you max out</span>`
        : `<span class="legend-item"><span class="swatch" style="background:${COLORS.takehome}"></span>Take-home per paycheck</span>`;

    // Notes
    const notes = plan.warnings.map(w => alertBox('warn', escapeHTML(w)))
        .concat(plan.notes.map(n => alertBox('info', escapeHTML(n))));
    if (plan.refund.federal > 1000) notes.push(alertBox('info', `You're on track for a ${fmt0(plan.refund.federal)} federal refund — money you could have in your paychecks instead. See Taxes.`));
    $('planNotes').innerHTML = notes.length ? notes.join('') : alertBox('good', 'Nothing to flag — your withholding and contributions look on track.');

    // Mini cash flow
    $('cashflowMini').innerHTML = Charts.bars(plan.monthly.map(m => ({
        label: m.name, value: m.cashFlow, axisLabel: m.name.slice(0, 1),
        color: m.cashFlow >= 0 ? 'var(--green)' : 'var(--red)', title: `${m.name}: ${fmt(m.cashFlow)}`
    })), { height: 200, width: 520 });
}

// ============================================================
// Income view — paycheck preview
// ============================================================
function renderPaycheckPreview(plan) {
    const p = plan.summary.first;
    if (!p || plan.inputs.salary <= 0) {
        $('paycheckPreview').innerHTML = '<div class="empty-note">Enter your pay to see a paycheck.</div>';
        $('previewDesc').textContent = 'Your first paycheck';
        return;
    }
    $('previewDesc').textContent = `${p.label} · 1 of ${plan.payFrequency}`;
    const pre = p.preTax401k + p.hsa + p.healthFsa + p.dcfsa + p.healthPremiums + p.customPreTax + p.customSection125;
    const post = p.roth401k + p.afterTax + p.espp + p.customPostTax + p.charity;
    let html = statRow('Gross pay', fmt(p.gross));
    if (pre > 0) {
        html += statRow('Pre-tax deductions', '−' + fmt(pre), { sub: [
            p.preTax401k ? `401(k) ${fmt0(p.preTax401k)}` : '', p.hsa ? `HSA ${fmt0(p.hsa)}` : '',
            p.healthFsa + p.dcfsa ? `FSA ${fmt0(p.healthFsa + p.dcfsa)}` : '', p.healthPremiums ? `insurance ${fmt0(p.healthPremiums)}` : '',
            p.customPreTax + p.customSection125 ? `other ${fmt0(p.customPreTax + p.customSection125)}` : ''].filter(Boolean).join(' · ') });
    }
    html += statRow('Federal income tax', '−' + fmt(p.fedWithholding));
    html += statRow('Social Security', '−' + fmt(p.ss));
    html += statRow('Medicare', '−' + fmt(p.medicare + p.addlMedicare));
    if (!plan.state.none || p.stateWithholding > 0) html += statRow(`${escapeHTML(plan.state.name)} income tax`, '−' + fmt(p.stateWithholding));
    if (p.localWithholding > 0) html += statRow('Local income tax', '−' + fmt(p.localWithholding));
    for (const pr of plan.programs) html += statRow(escapeHTML(pr.label), '−' + fmt(p.programs[pr.id] || 0));
    if (post > 0) {
        html += statRow('After-tax deductions', '−' + fmt(post), { sub: [
            p.roth401k ? `Roth 401(k) ${fmt0(p.roth401k)}` : '', p.afterTax ? `after-tax 401(k) ${fmt0(p.afterTax)}` : '',
            p.espp ? `ESPP ${fmt0(p.espp)}` : '', p.customPostTax ? `other ${fmt0(p.customPostTax)}` : '', p.charity ? `giving ${fmt0(p.charity)}` : ''].filter(Boolean).join(' · ') });
    }
    html += statRow('Take-home', fmt(p.takeHome), { cls: 'total', color: 'var(--green)' });
    if (plan.summary.maxTakeHome - plan.summary.minTakeHome > 1) {
        html += `<div class="hint" style="margin-top: 0.6rem;">Later paychecks range from ${fmt(plan.summary.minTakeHome)} to ${fmt(plan.summary.maxTakeHome)} as limits are reached. See Cash flow → Every paycheck.</div>`;
    }
    $('paycheckPreview').innerHTML = html;
}

// ============================================================
// Benefits view
// ============================================================
function meter(label, valueText, parts, foot) {
    return `<div class="meter-block">
        <div class="meter-head"><span class="m-label">${label}</span><span class="m-value">${valueText}</span></div>
        <div class="meter">${parts.map(([w, cls]) => `<span class="${cls}" style="width: ${Math.max(0, Math.min(100, w || 0))}%"></span>`).join('')}</div>
        ${foot ? `<div class="meter-foot">${foot}</div>` : ''}
    </div>`;
}

function tlItem(milestone, title, pending, value) {
    return `<div class="tl-item ${milestone ? 'done' : ''}">
        <div class="tl-dot">${icon(milestone ? 'check' : 'clock')}</div>
        <div><div class="tl-title">${title}</div><div class="tl-sub">${milestone ? `Paycheck ${milestone.n} · ${milestone.label}` : pending}</div></div>
        <div class="tl-value">${value}</div>
    </div>`;
}

function renderBenefits(plan) {
    const inp = plan.inputs, T = plan.totals, L = plan.limits, M = plan.milestones, n = plan.payFrequency;
    const p0 = plan.summary.first;
    const after = plan.summary.afterFrontload;

    // Retirement tracker
    const showRet = isOn('has401k') && inp.salary > 0 && (inp.deferralPct > 0 || inp.afterTaxPct > 0 || inp.employerContribPct > 0);
    show('frontloadCard', showRet);
    if (showRet) {
        $('frontloadDesc').textContent = `${fmt0(T.total415)} of the ${fmt0(L.total415)} total limit · ${plan.year}`;
        const by = s => s ? `Maxed ${s.label} (paycheck ${s.n})` : '';
        let html = meter(`Your ${inp.deferralType === 'roth' ? 'Roth' : 'pre-tax'} contributions`, `${fmt0(T.deferralRegular)} / ${fmt0(L.deferral)}`,
            [[T.deferralRegular / L.deferral * 100, 'fill-accent']], by(M.deferralMaxed) || `${inp.deferralPct}% of pay · ${fmt0(L.deferral - T.deferralRegular)} of room left`);
        if (L.catchUp > 0) html += meter(`Catch-up (50+)${L.rothCatchUpRequired ? ' · Roth' : ''}`, `${fmt0(T.catchUp)} / ${fmt0(L.catchUp)}`, [[T.catchUp / L.catchUp * 100, 'fill-teal']], by(M.catchUpMaxed) || 'Outside the 415(c) total');
        if (inp.matchPct > 0) {
            const capTxt = inp.matchCapPct > 0 ? ` on up to ${inp.matchCapPct}% of pay` : '';
            html += meter(`Employer match (${inp.matchPct}%${capTxt})`, fmt0(T.match), [[T.match / L.total415 * 100, 'fill-blue']],
                (T.matchTrueUp > 0 ? `Includes a ${fmt0(T.matchTrueUp)} year-end true-up` : plan.missedMatch > 1 ? `<span style="color: var(--red)">${fmt0(plan.missedMatch)} missed by maxing out early</span>` : 'Stops when your contributions stop')
                + (plan.lostMatch > 1 ? ` · <span style="color: var(--red)">${fmt0(plan.lostMatch)} lost to the 415(c) limit</span>` : ''));
        }
        if (T.employerContrib > 0) html += meter(`Employer contribution (${inp.employerContribPct}%)`, fmt0(T.employerContrib), [[T.employerContrib / L.total415 * 100, 'fill-green']]);
        if (inp.afterTaxPct > 0) html += meter('After-tax (mega backdoor Roth)', fmt0(T.afterTax), [[T.afterTax / L.total415 * 100, 'fill-amber']], M.afterTaxStopped ? `Stops ${M.afterTaxStopped.label} when the total limit is full` : 'Total limit not reached');
        html += `<div class="divider"></div>` + meter('Total toward the 415(c) limit', `${fmt0(T.total415)} / ${fmt0(L.total415)}`, [
            [T.deferralRegular / L.total415 * 100, 'fill-accent'], [T.match / L.total415 * 100, 'fill-blue'],
            [T.employerContrib / L.total415 * 100, 'fill-green'], [T.afterTax / L.total415 * 100, 'fill-amber']],
            M.total415Maxed ? `Maxed ${M.total415Maxed.label}` : `${pct(T.total415 / L.total415, 0)} of the limit`);

        html += `<div class="section-label" style="margin-top: 1.1rem;">Timeline</div><div class="timeline">
            ${tlItem(M.deferralMaxed, `Your limit (${fmt0(L.deferral)})`, 'Not reached at this rate', fmt0(T.deferralRegular))}
            ${L.catchUp > 0 ? tlItem(M.catchUpMaxed, `Catch-up (${fmt0(L.catchUp)})`, 'Not reached at this rate', fmt0(T.catchUp)) : ''}
            ${inp.afterTaxPct > 0 ? tlItem(M.afterTaxStopped, 'After-tax contributions stop', 'Continue all year', fmt0(T.afterTax)) : ''}
            ${tlItem(M.total415Maxed, `Total limit (${fmt0(L.total415)})`, 'Not reached at this rate', fmt0(T.total415))}
            ${M.ssCapped ? tlItem(M.ssCapped, `Social Security wage base (${fmt0(L.ssWageBase)})`, '', `+${fmt0(p0.ss)}/check`) : ''}
        </div>`;

        if (after) {
            html += `<div class="section-label" style="margin-top: 1.1rem;">Paycheck before and after you max out</div>
            <div class="compare">
                <div class="compare-card"><div class="cc-label">Paychecks 1–${M.contributionsEnd.n}</div><div class="cc-value">${fmt(p0.takeHome)}</div><div class="cc-sub">401(k) ${fmt0(p0.deferralRegular + p0.catchUp + p0.afterTax)} · taxes ${fmt0(p0.taxes)}</div></div>
                <div class="compare-card after"><div class="cc-label">Paychecks ${M.contributionsEnd.n + 1}–${n}</div><div class="cc-value" style="color: var(--green)">${fmt(after.takeHome)}</div><div class="cc-sub">+${fmt0(after.takeHome - p0.takeHome)} per check (withholding rises as the 401(k) stops)</div></div>
            </div>`;
        }
        $('frontloadContent').innerHTML = html;
    }

    // HSA tracker
    const showHsa = isOn('hasHsa') && (inp.hsaPerPaycheck > 0 || inp.hsaEmployerAnnual > 0);
    show('hsaTrackerCard', showHsa);
    if (showHsa) {
        const total = T.hsaEmployee + T.hsaEmployer;
        const catchUp = inp.age >= TAX_DATA.CONSTANTS.ages.hsaCatchUp ? ' incl. $1,000 catch-up (55+)' : '';
        $('hsaDesc').textContent = `${inp.hsaCoverage === 'family' ? 'Family' : 'Self-only'} limit ${fmt0(L.hsa)}${catchUp}`;
        const needed = L.hsaEmployeeCap / n;
        $('hsaTrackerContent').innerHTML =
            meter('You + employer', `${fmt0(total)} / ${fmt0(L.hsa)}`, [[T.hsaEmployee / L.hsa * 100, 'fill-accent'], [T.hsaEmployer / L.hsa * 100, 'fill-blue']],
                plan.milestones.hsaMaxed ? `Maxed ${plan.milestones.hsaMaxed.label}` : `${fmt0(Math.max(0, L.hsa - total))} of room left · ${fmt(needed)}/paycheck would max it`)
            + `<div class="legend"><span class="legend-item"><span class="swatch fill-accent"></span>You ${fmt0(T.hsaEmployee)}</span>${T.hsaEmployer > 0 ? `<span class="legend-item"><span class="swatch fill-blue"></span>Employer ${fmt0(T.hsaEmployer)} (Jan + Jul)</span>` : ''}</div>`
            + `<div class="hint" style="margin-top: 0.6rem;">Payroll HSA contributions skip income tax and FICA — roughly ${fmt0(T.hsaEmployee * (0.0765 + plan.liability.marginalRate))} saved this year.</div>`;
    }

    // Projection
    const showProj = isOn('has401k') && inp.deferralPct > 0;
    show('projectionCard', showProj);
    if (showProj) {
        const dates = BudgetEngine.payDates(plan.year, n);
        const label = t => BudgetEngine.fmtDate(dates[Math.min(t, n) - 1]);
        const targets = [4, 6, 8, 10, 12].filter(t => t <= n);
        const rows = targets.map(t => {
            const s = (L.deferral * n) / (inp.deferralPct / 100 * t);
            return `<tr><td>${t} paychecks</td><td>${label(t)}</td><td>${fmt0(s)}</td><td>${fmt0(s / n * inp.deferralPct / 100)}</td></tr>`;
        }).join('');
        $('projectionContent').innerHTML = `
            <div class="table-wrap" style="max-height: none;"><table class="table">
                <thead><tr><th>Max out in</th><th>By</th><th>Salary needed</th><th>Per paycheck</th></tr></thead>
                <tbody>${rows}</tbody>
            </table></div>
            <div class="hint" style="margin-top: 0.6rem;">At ${inp.deferralPct}% of pay, to reach the ${fmt0(L.deferral)} limit for ${plan.year}.</div>`;
    }
}

// ============================================================
// Budget view
// ============================================================
function renderBudget(plan) {
    const monthly = plan.cash.monthlyAverage;
    const cats = { bills: getCategoryTotal('bills'), spending: getCategoryTotal('spending'), savings: getCategoryTotal('savings'), giving: getCategoryTotal('giving') };
    const spent = cats.bills + cats.spending + cats.savings + cats.giving;
    const left = monthly - spent;
    for (const c of BUDGET_CATEGORIES) $(c + 'Total').textContent = cats[c] > 0 ? fmt0(cats[c]) + '/mo' : '';

    const segs = [
        { label: 'Bills', value: cats.bills, color: COLORS.bills },
        { label: 'Spending', value: cats.spending, color: COLORS.spending },
        { label: 'Savings goals', value: cats.savings, color: COLORS.savings },
        { label: 'Giving', value: cats.giving, color: COLORS.giving },
        { label: 'Unassigned', value: Math.max(0, left), color: COLORS.left }
    ];
    $('budgetDonut').innerHTML = Charts.donut(segs, { centerValue: fmt0(monthly), centerLabel: 'take-home / mo' });
    const C = plan.cash;
    let fitAlert = '';
    if (left < 0) fitAlert = alertBox('bad', `Over budget by ${fmt0(-left)} a month.`);
    else if (spent > 0 && C.shortMonths.length) {
        const lean = C.leanestMonth;
        fitAlert = alertBox('warn', `Fits on average, but not every month: take-home is below this budget in <strong>${C.shortMonthsLabel}</strong> (leanest: ${lean.name}, ${fmt0(lean.takeHome)}). Set aside about <strong>${fmt0(C.bufferNeeded)}</strong> — for example from last year's bonus — to cover those months. <a href="#" data-goto="cashflow">See Cash flow</a>`);
    }
    $('budgetLegend').innerHTML = monthly > 0 || spent > 0
        ? Charts.donutLegend(segs, Math.max(monthly, spent)) + fitAlert
        : '<div class="empty-note">Add your pay and some budget items.</div>';
    $('budgetDesc').textContent = monthly > 0 ? `${fmt0(monthly)} average monthly take-home` : 'Compared with your average monthly take-home';

    const payrollSaving = plan.totals.retirementSaved / 12;
    $('budgetSummary').innerHTML =
        statRow('Take-home', fmt0(monthly), { sub: 'Average per month' }) +
        statRow('Bills', '−' + fmt0(cats.bills)) +
        statRow('Spending', '−' + fmt0(cats.spending)) +
        statRow('Savings goals', '−' + fmt0(cats.savings)) +
        statRow('Giving', '−' + fmt0(cats.giving), { sub: plan.totals.gross > 0 && cats.giving > 0 ? `${pct(cats.giving * 12 / plan.totals.gross)} of gross pay` : '' }) +
        statRow(left >= 0 ? 'Unassigned' : 'Over budget', fmt0(left), { cls: 'total', color: left >= 0 ? 'var(--green)' : 'var(--red)' }) +
        (spent > 0 && C.leanestMonth ? statRow(`Leanest month (${C.leanestMonth.name})`, fmt0(C.leanestMonth.takeHome - spent), { sub: `${fmt0(C.leanestMonth.takeHome)} take-home that month`, color: 'var(--amber)' }) : '') +
        (payrollSaving > 0 ? `<div class="hint" style="margin-top: 0.6rem;">You're also saving ${fmt0(payrollSaving)}/month through payroll (401(k), HSA, employer money) — already taken out before take-home.</div>` : '');

    const L = plan.liability, D = plan.yearData.deductions;
    let hint = '';
    if (cats.giving > 0 && isOn('givingDeductible')) {
        if (L.useItemized) hint = `${fmt0(cats.giving * 12)}/year counts toward your itemized charitable deduction.`;
        else if (L.nonItemizerCharitable > 0) hint = `You're not itemizing, but you can still deduct up to ${fmt0(plan.filingStatus === 'married_jointly' ? D.nonItemizerCharitable.married_jointly : D.nonItemizerCharitable.single)} of cash gifts — about ${fmt0(L.nonItemizerCharitable * L.marginalRate)} off your federal tax.`;
        else hint = `Gifts only lower your ${plan.year} tax if you itemize.`;
    }
    $('givingHint').textContent = hint;
}

// ============================================================
// Taxes view
// ============================================================
function renderTaxes(plan) {
    const p0 = plan.summary.first, T = plan.totals, M = plan.milestones, L = plan.liability, R = plan.refund, n = plan.payFrequency;
    if (!p0 || plan.inputs.salary <= 0) {
        $('taxBreakdown').innerHTML = '<div class="empty-note">Enter your pay to see your taxes.</div>';
        $('taxRefundContent').innerHTML = '<div class="empty-note">Enter your pay to estimate your refund.</div>';
        $('deductionSummary').innerHTML = '';
        $('w4Advice').innerHTML = '';
        return;
    }

    let html = statRow('Federal income tax', fmt0(T.fedWithholding), { sub: `${fmt(p0.fedWithholding)} first check${plan.inputs.w4Extra > 0 ? ` incl. ${fmt(plan.inputs.w4Extra)} extra` : ''}${T.fedWithholdingSupplemental > 0 ? ` · ${fmt0(T.fedWithholdingSupplemental)} from bonus/RSUs` : ''}` });
    html += statRow('Social Security', fmt0(T.ss), { sub: `6.2% · ${fmt(p0.ss)} per check${M.ssCapped ? ` · stops after ${M.ssCapped.label}` : ''}` });
    html += statRow('Medicare', fmt0(T.medicare + T.addlMedicare), { sub: `1.45%${T.addlMedicare > 0 ? ' + 0.9% over $200k' : ''}` });
    if (!plan.state.none) {
        const eff = T.stateTaxableWages > 0 ? T.stateWithholding / T.stateTaxableWages : 0;
        html += statRow(`${escapeHTML(plan.state.name)} income tax`, fmt0(T.stateWithholding), { sub: `${pct(eff, 2)} effective · ${TAX_DATA.STATES.year} brackets` });
    } else {
        html += statRow(`${escapeHTML(plan.state.name)} income tax`, '$0', { sub: 'No state income tax on wages', color: 'var(--green)' });
    }
    if (T.localWithholding > 0) html += statRow('Local income tax', fmt0(T.localWithholding), { sub: `${plan.inputs.localTaxPct}%` });
    for (const prog of plan.programs) {
        html += statRow(escapeHTML(prog.label), fmt0(T.programs[prog.id] || 0), { sub: `${pct(prog.rate, 3)}${prog.capToSsWageBase ? ' · up to the SS wage base' : ''}` });
    }
    html += statRow('Total withheld', fmt0(T.taxesWithheld), { cls: 'total', sub: `${pct(T.gross > 0 ? T.taxesWithheld / T.gross : 0)} of gross pay` });
    $('taxBreakdown').innerHTML = html;

    const diff = R.federal;
    let cls, label, context;
    if (diff > 100) {
        cls = 'refund'; label = 'Estimated federal refund';
        context = plan.inputs.w4Extra > 0
            ? `You're over-withholding. Lowering W-4 extra to about <strong>${fmt(Math.max(0, plan.inputs.w4Extra - diff / n))}</strong> per check would aim for $0.`
            : 'You\'re over-withholding — a refund is an interest-free loan to the IRS. A new W-4 can bring it closer to $0.';
    } else if (diff < -100) {
        cls = 'owed'; label = 'Estimated federal tax due';
        context = `Add about <strong>${fmt(-diff / n)}</strong> per paycheck on W-4 line 4(c)${plan.inputs.w4Extra > 0 ? ` (from ${fmt(plan.inputs.w4Extra)} to ${fmt(plan.inputs.w4Extra - diff / n)})` : ''}${plan.inputs.spouseWages > 0 && !plan.inputs.w4Step2 ? ', or check Step 2 on both W-4s' : ''}.`;
    } else {
        cls = 'balanced'; label = 'Roughly balanced';
        context = 'Your withholding closely matches your estimated tax.';
    }
    const drivers = R.drivers.filter(d => Math.abs(d.amount) >= 1);
    const ded = L.useItemized ? 'Itemized deductions' : 'Standard deduction';
    $('taxRefundContent').innerHTML = `
        <div class="refund-hero ${cls}">
            <div><div class="rh-label">${label}</div><div class="rh-amount">${fmt0(Math.abs(diff))}</div></div>
            <div class="rh-text">${context}</div>
        </div>
        <div class="tiles" style="margin-bottom: 1rem;">
            <div class="tile"><div class="t-label">Federal tax withheld</div><div class="t-value">${fmt0(R.federalWithheld)}</div><div class="t-sub">${R.spouseWithheld > 0 ? 'Incl. spouse' : 'Paychecks + bonus/RSUs'}</div></div>
            <div class="tile tax"><div class="t-label">Federal tax you owe</div><div class="t-value">${fmt0(R.federalOwed)}</div><div class="t-sub">After credits</div></div>
            <div class="tile"><div class="t-label">Federal bracket</div><div class="t-value">${pct(L.marginalRate, 0)}</div><div class="t-sub">${pct(L.effectiveRate)} effective (all taxes)</div></div>
        </div>
        ${drivers.length ? `<div class="section-label">What's driving the difference</div><div class="stat-list">
            ${drivers.map(d => statRow(escapeHTML(d.label), (d.amount >= 0 ? '+' : '−') + fmt0(Math.abs(d.amount)), { color: d.amount >= 0 ? 'var(--green)' : 'var(--red)' })).join('')}
        </div><div class="hint" style="margin: 0.3rem 0 1rem;">+ adds to your refund · − adds to what you owe</div>` : ''}
        <details class="disclosure">
            <summary>How your ${plan.year} federal tax is figured</summary>
            <div class="stat-list">
                ${statRow(L.agi - L.otherTaxableIncome > T.fedTaxableWages ? 'W-2 wages (you + spouse)' : 'W-2 wages (after pre-tax deductions)', fmt0(L.agi - L.otherTaxableIncome))}
                ${L.otherTaxableIncome > 0 ? statRow('Other taxable income', fmt0(L.otherTaxableIncome)) : ''}
                ${statRow(ded, '−' + fmt0(L.deduction), L.useItemized ? { sub: `SALT ${fmt0(L.saltPaid)} paid, ${fmt0(L.saltAllowed)} allowed` } : {})}
                ${L.senior > 0 ? statRow('Senior deduction (65+)', '−' + fmt0(L.senior)) : ''}
                ${L.nonItemizerCharitable > 0 ? statRow('Charitable deduction (non-itemizer)', '−' + fmt0(L.nonItemizerCharitable)) : ''}
                ${statRow('Taxable income', fmt0(L.taxableIncome))}
                ${statRow('Tax from brackets', fmt0(L.ordinaryTax))}
                ${L.credits.total > 0 ? statRow('Child & dependent credits', '−' + fmt0(L.credits.total)) : ''}
                ${L.addlMedicare > 0 ? statRow('Additional Medicare tax', fmt0(L.addlMedicare)) : ''}
                ${statRow('Total federal tax', fmt0(L.federal), { cls: 'total' })}
            </div>
            ${plan.state.none ? '' : `<div class="stat-list" style="margin-top: 0.75rem;">
                ${statRow(`${escapeHTML(plan.state.name)} withheld`, fmt0(R.stateWithheld))}
                ${statRow(`${escapeHTML(plan.state.name)} tax`, fmt0(R.stateOwed))}
                ${statRow(R.state >= 0 ? 'State refund' : 'State due', fmt0(Math.abs(R.state)), { cls: 'total', color: R.state >= 0 ? 'var(--green)' : 'var(--red)' })}
            </div>`}
        </details>`;

    const D = plan.yearData.deductions;
    const msgs = [];
    if (L.useItemized) msgs.push(alertBox('good', `Itemizing: ${fmt0(L.itemized)} beats the ${fmt0(L.standard)} standard deduction.${L.itemizedReduction37 > 0 ? ` (Reduced ${fmt0(L.itemizedReduction37)} by the 37%-bracket limit.)` : ''}`));
    else msgs.push(alertBox('info', `Using the ${fmt0(L.standard)} standard deduction — itemizing would only total ${fmt0(L.itemized)} (SALT ${fmt0(L.saltAllowed)} allowed of ${fmt0(L.saltPaid)} paid${D.saltCap ? `, cap ${fmt0(L.saltCap)}` : ''}).`));
    if (L.nonItemizerCharitable > 0) msgs.push(alertBox('info', `Your charitable gifts still count: ${fmt0(L.nonItemizerCharitable)} deducted without itemizing.`));
    $('deductionSummary').innerHTML = msgs.join('');
    renderW4Advice(plan);
}

// "Should you withhold extra?" — line 4(c) for the target refund, the rest of this year, and the penalty safe harbor
function renderW4Advice(plan) {
    const W = plan.refund.w4, SH = W.safeHarbor, R = plan.refund, inp = plan.inputs, n = plan.payFrequency;
    const now = new Date();
    const target = W.targetRefund;
    const targetText = target > 0 ? `a ${fmt0(target)} refund` : 'breaking even';
    let html = '<div class="stat-list">';
    html += statRow('Line 4(c) now', `${fmt(inp.w4Extra)}/check`, { sub: `Projected ${R.federal >= 0 ? 'refund' : 'amount due'}: ${fmt0(Math.abs(R.federal))}` });
    html += statRow(`For ${targetText} in ${plan.year}`, `${fmt(W.recommendedExtra)}/check`, { cls: 'total', color: 'var(--accent)' });
    const shPct = SH.priorFactor > 1 ? '110' : '100';
    html += statRow('Lowest that avoids a penalty', `${fmt(SH.minimumExtra)}/check`, { sub: SH.basis === 'prior' ? `Covers ${shPct}% of last year's tax (${fmt0(SH.required)}) or leaves under $1,000 due` : `Covers 90% of this year's tax (${fmt0(SH.required)}) or leaves under $1,000 due` });
    html += '</div>';

    const msgs = [];
    if (Math.abs(W.recommendedExtra - inp.w4Extra) < 5) {
        msgs.push(alertBox('good', `Your W-4 is about right for ${targetText}.`));
    } else if (W.recommendedExtra === 0 && W.refundAtZeroExtra > target + 100) {
        msgs.push(alertBox('info', `Even with no extra withholding you'd get about ${fmt0(W.refundAtZeroExtra)} back. To shrink it further, list deductions or credits on W-4 lines 3–4(b), or check Step 2 isn't on when it doesn't need to be.`));
    }

    // Mid-year: only the paychecks still to come can change this year's result
    let penaltyMsg = !SH.met ? `Withholding of ${fmt0(R.federalWithheld)} is below the penalty safe harbor (${fmt0(SH.required)}). Raise line 4(c) to at least ${fmt(SH.minimumExtra)} per paycheck.` : '';
    if (plan.year === now.getFullYear()) {
        const left = plan.paychecks.filter(p => p.date > now && p.gross > 0).length;
        if (left === 0) {
            msgs.push(alertBox('info', `Every ${plan.year} paycheck is paid, so this year's result is set. Switch the year to ${plan.year + 1} to plan your next W-4.`));
            if (!SH.met) penaltyMsg = `Withholding of ${fmt0(R.federalWithheld)} is below the penalty safe harbor (${fmt0(SH.required)}) and no paychecks are left. An estimated payment (Form 1040-ES) by January 15 reduces the penalty.`;
        } else if (left < n) {
            const rest = Math.max(0, inp.w4Extra + (target - R.federal) / left);
            const stillBack = R.federal - (inp.w4Extra - rest) * left;
            msgs.push(alertBox('info', `Only ${left} paycheck${left === 1 ? '' : 's'} left in ${plan.year}. ${fmt(rest)}/check for the rest of the year would ${rest === 0 && stillBack > target + 100 ? `still leave about ${fmt0(stillBack)} coming back` : `land near ${targetText}`}. The full-year number above is the one to use from January — check it with ${plan.year + 1} selected.`));
            if (!SH.met) {
                const restMin = Math.max(0, inp.w4Extra + SH.penaltyFreeIncrease / left);
                penaltyMsg = `Withholding of ${fmt0(R.federalWithheld)} is below the penalty safe harbor (${fmt0(SH.required)}). With ${left} paycheck${left === 1 ? '' : 's'} left, raise line 4(c) to at least ${fmt(restMin)} for the rest of ${plan.year}, or make an estimated payment (Form 1040-ES).`;
            }
        }
    }

    if (penaltyMsg) msgs.push(alertBox('bad', penaltyMsg));
    if (!(inp.priorYearTax > 0)) msgs.push(alertBox('info', `Add last year's total tax and AGI to use the prior-year rule: 100% of last year's tax, or 110% if last year's AGI was over $150k. It's often the lower bar when your pay is rising.`));
    else if (!SH.priorAgiKnown) msgs.push(alertBox('info', `Using 110% of last year's tax. If last year's AGI was $150k or less, add it above and the bar drops to 100%.`));
    msgs.push(`<div class="hint">Line 4(c) is added to every regular paycheck. Bonuses and RSUs are withheld at the flat supplemental rate either way. Update it on your employer's W-4 form; the change shows up a paycheck or two later.</div>`);
    $('w4Advice').innerHTML = html + `<div class="alerts" style="margin-top: 0.9rem;">${msgs.join('')}</div>`;
}

// ============================================================
// Cash flow view
// ============================================================
function renderCashFlow(plan) {
    const C = plan.cash, M = plan.milestones, T = plan.totals;
    if (plan.inputs.salary <= 0) {
        $('cashflowChart').innerHTML = '<div class="empty-note">Enter your pay to see your cash flow.</div>';
        $('cashflowContent').innerHTML = '';
        $('scheduleContent').innerHTML = '<div class="empty-note">Enter your pay to see every paycheck.</div>';
        $('scheduleDesc').textContent = '';
        return;
    }
    $('cashflowChart').innerHTML = Charts.bars(plan.monthly.map(m => ({
        label: m.name, value: m.cashFlow, axisLabel: m.name,
        color: m.cashFlow >= 0 ? 'var(--green)' : 'var(--red)',
        title: `${m.name}: take-home ${fmt(m.takeHome)} (${m.paychecks} paycheck${m.paychecks === 1 ? '' : 's'}${m.supplementalCash ? ', + ' + fmt(m.supplementalCash) + ' bonus/RSU' : ''}) − budget ${fmt(m.expenses)} = ${fmt(m.cashFlow)}`
    })), { line: plan.monthly.map(m => m.cumulative), height: 250 });

    const expenses = plan.inputs.monthlyExpenses;
    let html = `<div class="tiles">
        <div class="tile good"><div class="t-label">Cash take-home</div><div class="t-value">${fmt0(C.annualTakeHome)}</div><div class="t-sub">${fmt0(C.monthlyAverage)}/mo average</div></div>
        <div class="tile"><div class="t-label">Budget</div><div class="t-value">${fmt0(C.annualExpenses)}</div><div class="t-sub">${fmt0(expenses)}/mo</div></div>
        <div class="tile ${C.annualSurplus >= 0 ? 'good' : 'tax'}"><div class="t-label">${C.annualSurplus >= 0 ? 'Surplus' : 'Shortfall'}</div><div class="t-value">${fmt0(Math.abs(C.annualSurplus))}</div><div class="t-sub">${fmt0(C.annualSurplus / 12)}/mo</div></div>
        <div class="tile"><div class="t-label">Cash buffer needed</div><div class="t-value" style="color: ${C.bufferNeeded > 0 ? 'var(--amber)' : 'var(--green)'}">${fmt0(C.bufferNeeded)}</div><div class="t-sub">${C.bufferNeeded > 0 ? 'To cover the lean months' : 'Every month is covered'}</div></div>
        ${T.rsuNetShares > 0 ? `<div class="tile"><div class="t-label">Net RSU shares</div><div class="t-value">${fmt0(T.rsuNetShares)}</div><div class="t-sub">Not counted as cash</div></div>` : ''}
    </div>`;
    if (M.contributionsEnd && C.phase2Paychecks > 0) {
        html += `<div class="section-label" style="margin-top: 1.1rem;">Before and after your 401(k) maxes out</div>
        <div class="compare">
            <div class="compare-card"><div class="cc-label">${C.phase1Range} · paychecks 1–${M.contributionsEnd.n}</div><div class="cc-value">${fmt0(C.phase1Average)}<span class="muted" style="font-size: 0.85rem;">/mo</span></div>
                <div class="cc-sub" style="color: ${C.phase1Average >= expenses ? 'var(--green)' : 'var(--red)'}">${C.phase1Average >= expenses ? 'Surplus' : 'Shortfall'} ${fmt0(Math.abs(C.phase1Average - expenses))}/mo</div></div>
            <div class="compare-card after"><div class="cc-label">${C.phase2Range} · paychecks ${M.contributionsEnd.n + 1}–${plan.payFrequency}</div><div class="cc-value" style="color: var(--green)">${fmt0(C.phase2Average)}<span class="muted" style="font-size: 0.85rem;">/mo</span></div>
                <div class="cc-sub">${C.phase2Average >= expenses ? 'Surplus' : 'Shortfall'} ${fmt0(Math.abs(C.phase2Average - expenses))}/mo</div></div>
        </div>`;
    }
    $('cashflowContent').innerHTML = html;
    renderPaycheckSchedule(plan);
}

function renderPaycheckSchedule(plan) {
    const sumProg = p => Object.values(p.programs).reduce((a, b) => a + b, 0);
    const other = p => p.hsa + p.healthFsa + p.dcfsa + p.healthPremiums + p.customPreTax + p.customSection125 + p.espp + p.customPostTax + p.charity;
    const rows = plan.paychecks.map(p => ({ t: p.date.getTime(), html: `<tr>
            <td>${p.n}</td><td>${p.label}</td><td>${fmt(p.gross)}</td>
            <td>${fmt(p.deferralRegular + p.catchUp)}</td><td>${fmt(p.afterTax)}</td><td>${fmt(p.match + p.employerContrib)}</td>
            <td>${fmt(p.fedWithholding)}</td><td>${fmt(p.ss + p.medicare + p.addlMedicare)}</td>
            <td>${fmt(p.stateWithholding + p.localWithholding + sumProg(p))}</td><td>${fmt(other(p))}</td>
            <td class="th-cell">${fmt(p.takeHome)}</td></tr>` }))
        .concat(plan.supplemental.map(s => ({ t: s.date.getTime() + 1, html: `<tr class="supp-row">
            <td>${s.kind === 'rsu' ? 'RSU' : 'Bonus'}</td><td>${s.dateLabel}</td><td>${fmt(s.amount)}</td>
            <td>${fmt(s.deferralRegular + s.catchUp)}</td><td>${fmt(s.afterTax)}</td><td>${fmt(s.match + (s.employerContrib || 0))}</td>
            <td>${fmt(s.fedWithholding)}</td><td>${fmt(s.ss + s.medicare + s.addlMedicare)}</td>
            <td>${fmt(s.stateWithholding + s.localWithholding + sumProg(s))}</td><td>${s.espp ? fmt(s.espp) : '—'}</td>
            <td class="th-cell">${fmt(s.net)}${s.cash ? '' : ' (shares)'}</td></tr>` })))
        .sort((a, b) => a.t - b.t).map(r => r.html).join('');
    const T = plan.totals;
    $('scheduleDesc').textContent = `${plan.payFrequency} paychecks${plan.supplemental.length ? ` + ${plan.supplemental.length} bonus/RSU events` : ''} in ${plan.year}`;
    $('scheduleContent').innerHTML = `<div class="table-wrap"><table class="table">
        <thead><tr><th>#</th><th>Date</th><th>Gross</th><th>401(k)</th><th>After-tax</th><th>Employer</th><th>Federal</th><th>SS + Medicare</th><th>State & other</th><th>Benefits & other</th><th>Take-home</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td></td><td>Total</td><td>${fmt(T.gross)}</td><td>${fmt(T.deferralRegular + T.catchUp)}</td><td>${fmt(T.afterTax)}</td><td>${fmt(T.match + T.employerContrib)}</td>
            <td>${fmt(T.fedWithholding)}</td><td>${fmt(T.ss + T.medicare + T.addlMedicare)}</td><td>${fmt(T.stateWithholding + T.localWithholding + T.programsTotal)}</td>
            <td>${fmt(T.hsaEmployee + T.healthFsa + T.dcfsa + T.healthPremiums + T.customPreTax + T.customSection125 + T.espp + T.customPostTax + T.charityPayroll)}</td>
            <td class="th-cell">${fmt(T.paycheckTakeHome + T.supplementalNet)}</td></tr></tfoot>
    </table></div>`;
}

// ============================================================
// Stock sales — quarterly reminders to sell RSU + ESPP shares
// ============================================================
// Sales already marked done on this device (e.g. "2027-Q1"), so the Overview stops reminding
function readStockSold() {
    try { return JSON.parse(localStorage.getItem('bb-stock-sold') || '[]') || []; } catch (e) { return []; }
}
function markStockSold(key) {
    const done = readStockSold().filter(k => k !== key).concat(key).slice(-12);
    try { localStorage.setItem('bb-stock-sold', JSON.stringify(done)); } catch (e) { /* storage unavailable */ }
    if (currentPlan) renderStockSales(currentPlan);
}

function renderStockSales(plan) {
    const sales = plan.inputs.salary > 0 ? StockReminders.saleSchedule(plan) : [];
    const banner = $('stockBanner');
    show('stockCard', sales.length > 0);
    if (!sales.length) {
        banner.innerHTML = '';
        banner.classList.add('hidden');
        return;
    }
    const total = sales.reduce((a, s) => a + s.total, 0);
    const hasRsu = sales.some(s => s.rsu >= 1), hasEspp = sales.some(s => s.espp >= 1);
    const when = s => BudgetEngine.fmtDate(s.date) + (s.date.getFullYear() !== plan.year ? ', ' + s.date.getFullYear() : '');
    $('stockDesc').textContent = `${sales.length} sale${sales.length === 1 ? '' : 's'} for ${plan.year} · about ${fmt0(total)} after tax`;

    const rows = sales.map(s => `<tr><td>${s.key}</td><td>${when(s)}</td><td style="text-align: left;">${escapeHTML(s.what)}</td>
        ${hasRsu ? `<td>${s.rsu >= 1 ? fmt0(s.rsu) : '—'}</td>` : ''}${hasEspp ? `<td>${s.espp >= 1 ? fmt0(s.espp) : '—'}</td>` : ''}<td class="th-cell">${fmt0(s.total)}</td></tr>`).join('');
    const notes = [];
    if (hasRsu && !plan.inputs.rsuAsCash) notes.push(`Cash flow doesn't count your RSUs yet — turn on <strong>I sell shares at vest</strong> on Income if you sell them.`);
    if (hasEspp) notes.push(`ESPP amounts assume you sell right away; the ${plan.inputs.esppDiscountPct}% discount is taxed as income at about ${pct(plan.liability.marginalRate, 0)}. Cash flow doesn't add ESPP sales on its own — include them in <strong>Other take-home income</strong> on Income (about ${fmt0(sales.reduce((a, s) => a + s.espp, 0) / 12)}/month).`);
    $('stockContent').innerHTML = `
        <div class="table-wrap" style="max-height: none;"><table class="table">
            <thead><tr><th>Quarter</th><th>Sell on</th><th style="text-align: left;">What's ready</th>${hasRsu ? '<th>RSUs</th>' : ''}${hasEspp ? '<th>ESPP</th>' : ''}<th>After tax</th></tr></thead>
            <tbody>${rows}</tbody>
        </table></div>
        ${notes.map(n => `<div class="hint" style="margin-top: 0.6rem;">${n}</div>`).join('')}
        <div class="btn-row" style="margin-top: 0.9rem;">
            <button class="btn primary" onclick="downloadStockReminders();">${icon('calendar')}<span>Add reminders to my calendar</span></button>
        </div>
        <div class="hint" style="margin-top: 0.5rem;">Downloads a calendar file with one reminder per quarter at 9:00 AM, repeating every year, so your phone's calendar alerts you. On iPhone or Mac, open the file to add them; for Google Calendar, import it at calendar.google.com › Settings › Import &amp; export. The reminders include these estimates — download again when your numbers change.</div>`;

    const now = new Date();
    const done = readStockSold();
    const due = Math.abs(plan.year - now.getFullYear()) <= 1 ? StockReminders.dueSales(sales, now).filter(s => !done.includes(s.dueKey)) : [];
    banner.innerHTML = due.map(s => alertBox('info', `<strong>Time to sell your ${s.key} stock</strong> (${BudgetEngine.fmtDate(s.dueDate)}): ${escapeHTML(s.what)} — about <strong>${fmt0(s.total)}</strong> after tax.
        <button class="btn small" style="margin-left: 0.5rem;" onclick="markStockSold('${s.dueKey}');">Done</button>`)).join('');
    banner.classList.toggle('hidden', !due.length);
}

function downloadStockReminders() {
    if (!currentPlan) return;
    const sales = StockReminders.saleSchedule(currentPlan);
    if (!sales.length) return;
    const appUrl = /^https?:$/.test(location.protocol) ? location.origin + location.pathname.replace(/index\.html$/, '') : '';
    const blob = new Blob([StockReminders.buildIcs(sales, { appUrl })], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'stock-sale-reminders.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (typeof showToast === 'function') showToast('Calendar file downloaded — open it to add the reminders', 4000);
}

// ============================================================
// Settings — tax data panel
// ============================================================
function renderSettingsData(plan) {
    const yd = plan.yearData, L = plan.limits;
    const R = yd.retirement, H = yd.hsa, F = yd.fsa, D = yd.deductions, CR = yd.credits;
    const est = s => yd.estimatedSections.includes(s) ? ` <span class="badge est" title="Using ${yd.sectionYears[s]} values">est.</span>` : '';
    const rows = [
        ['401(k)/403(b) employee limit', fmt0(R.deferral), 'retirement'],
        ['Catch-up 50+ / ages 60–63', `${fmt0(R.catchUp50)} / ${R.catchUp60to63 ? fmt0(R.catchUp60to63) : '—'}`, 'retirement'],
        ['Total 401(k) limit (415(c))', fmt0(R.total415), 'retirement'],
        ['Pay that counts for 401(k)', fmt0(R.compLimit), 'retirement'],
        ['IRA / IRA catch-up', `${fmt0(R.ira)} / ${fmt0(R.iraCatchUp)}`, 'retirement'],
        ['HSA self / family', `${fmt0(H.self)} / ${fmt0(H.family)}`, 'hsa'],
        ['Health FSA / dependent care', `${fmt0(F.health)} / ${fmt0(F.dependentCare)}`, 'fsa'],
        ['Social Security wage base', fmt0(yd.fica.ssWageBase), 'fica'],
        ['Standard deduction (your status)', fmt0(L.standardDeduction), 'brackets'],
        ['Child tax credit', fmt0(CR.childTaxCredit), 'credits'],
        ['SALT deduction cap', fmt0(D.saltCap), 'deductions']
    ];
    const sources = TAX_DATA.SECTIONS.map(s =>
        `<li><strong>${SECTION_LABELS[s]}</strong> (${yd.sectionYears[s]}): ${escapeHTML(yd[s].source)} · checked ${escapeHTML(yd[s].verified)}</li>`).join('');
    const stateNote = plan.state.none ? '' :
        `<li><strong>${escapeHTML(plan.state.name)} income tax</strong> (${TAX_DATA.STATES.year}): ${escapeHTML(TAX_DATA.STATES.source)}</li>`;
    const programNotes = plan.programs.map(p => `<li><strong>${escapeHTML(p.label)}</strong>: ${pct(p.rate, 3)} employee rate${p.estimated ? ' (estimated)' : ''} · ${escapeHTML(p.source)}</li>`).join('');
    $('limitsDisplay').innerHTML = `<div class="stat-list">${rows.map(([l, v, s]) => statRow(l, v + est(s))).join('')}</div>
        <details class="disclosure" style="margin-top: 0.75rem;"><summary>Sources & when they were checked</summary><ul class="sources">${sources}${stateNote}${programNotes}</ul></details>`;
    $('dataStatus').innerHTML = yd.estimatedSections.length ? '<span class="badge est">Estimated</span>' : `<span class="badge ok">${plan.year} published</span>`;
}
