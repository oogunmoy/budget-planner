/*
 * Budget Builder — app features: theme, validation, autosave, presets, share links,
 * What-If, print, install-as-app, and start-up.
 */

// ============================================================
// Theme (system / light / dark)
// ============================================================
function getThemeMode() {
    try { return localStorage.getItem('bb-theme') || 'system'; } catch (e) { return 'system'; }
}

function applyTheme() {
    const mode = getThemeMode();
    const dark = mode === 'dark' || (mode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const btn = document.getElementById('themeBtn');
    if (btn) btn.innerHTML = `<svg class="icon"><use href="#i-${dark ? 'sun' : 'moon'}"/></svg>`;
    const sel = document.getElementById('themeMode');
    if (sel) sel.value = mode;
    if (typeof syncSegmented === 'function') syncSegmented();
    if (currentPlan) calculate(); // charts pick up the new palette
}

function setThemeMode(mode) {
    try { localStorage.setItem('bb-theme', mode); } catch (e) { /* storage unavailable */ }
    applyTheme();
}

function cycleTheme() {
    setThemeMode(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
}

// ============================================================
// Input validation
// ============================================================
function validateInput(el, min, max, fieldName) {
    if (!el) return true;
    const parent = el.closest('.field') || el.parentElement;
    el.classList.remove('input-error');
    const existing = parent.querySelector('.error-tooltip');
    if (existing) existing.remove();
    if (el.value === '' || el.value === undefined) return true;

    const val = el.type === 'number' ? parseFloat(el.value) : parseCurrency(el.value);
    let errorMsg = null;
    if (isNaN(val)) errorMsg = `${fieldName} must be a number`;
    else if (val < min) errorMsg = `${fieldName} must be at least ${min}`;
    else if (val > max) errorMsg = `${fieldName} must be at most ${max.toLocaleString()}`;

    if (errorMsg) {
        el.classList.add('input-error');
        const tooltip = document.createElement('div');
        tooltip.className = 'error-tooltip';
        tooltip.textContent = errorMsg;
        parent.appendChild(tooltip);
        setTimeout(() => tooltip.remove(), 4000);
        return false;
    }
    return true;
}

function validateAllInputs() {
    document.querySelectorAll('.input-error').forEach(el => el.classList.remove('input-error'));
    document.querySelectorAll('.error-tooltip').forEach(el => el.remove());
    const rules = [
        ['annualSalary', 0, 10000000, 'Salary'], ['hourlyRate', 0, 5000, 'Hourly rate'], ['hoursPerWeek', 0, 100, 'Hours'],
        ['bonusAnnual', 0, 10000000, 'Bonus'], ['rsuAnnual', 0, 50000000, 'RSU value'],
        ['contrib401k', 0, 100, '401(k) %'], ['employerMatch', 0, 300, 'Match %'], ['matchCapPct', 0, 100, 'Match cap %'],
        ['employerContrib', 0, 25, 'Employer contribution %'], ['afterTax401k', 0, 100, 'After-tax %'],
        ['espp', 0, 15, 'ESPP %'], ['esppDiscount', 0, 15, 'ESPP discount %'], ['esppMax', 0, 100000, 'ESPP yearly max'],
        ['hsaPerPaycheck', 0, 50000, 'HSA'], ['hsaEmployer', 0, 50000, 'HSA employer'],
        ['healthFsa', 0, 50000, 'Health FSA'], ['dcfsa', 0, 50000, 'Dependent care FSA'], ['healthPremiums', 0, 50000, 'Premiums'],
        ['w4Extra', 0, 50000, 'W-4 extra'], ['age', 14, 110, 'Age'], ['children', 0, 20, 'Children'], ['otherDependents', 0, 20, 'Dependents'],
        ['localTax', 0, 10, 'Local tax %'], ['spouseWages', 0, 10000000, 'Spouse wages'], ['spouseWithholding', 0, 5000000, 'Spouse withholding'],
        ['otherMonthlyIncome', 0, 1000000, 'Other income'], ['otherTaxableIncome', 0, 50000000, 'Other taxable income'],
        ['raiseSalary', 0, 10000000, 'New pay'], ['targetRefund', 0, 1000000, 'Target refund'], ['priorYearTax', 0, 50000000, "Last year's tax"], ['priorYearAgi', 0, 100000000, "Last year's AGI"],
        ['itemSalt', 0, 10000000, 'Taxes'], ['itemMortgage', 0, 10000000, 'Mortgage interest'],
        ['itemCharitable', 0, 10000000, 'Charitable gifts'], ['itemOther', 0, 10000000, 'Other itemized']
    ];
    let ok = true;
    for (const [id, min, max, label] of rules) ok = validateInput(document.getElementById(id), min, max, label) && ok;
    return ok;
}

// ============================================================
// Form state (presets, share links, autosave)
// ============================================================
function collectFormState() {
    const state = { v: 2 };
    FORM_FIELDS.forEach(id => { const el = document.getElementById(id); if (el) state[id] = el.value; });
    CHECKBOX_FIELDS.forEach(id => { const el = document.getElementById(id); if (el) state[id] = el.checked; });
    state.budgetItems = {};
    BUDGET_CATEGORIES.forEach(cat => {
        state.budgetItems[cat] = [...document.getElementById(cat + 'List').querySelectorAll('.list-item')].map(item => {
            const inputs = item.querySelectorAll('input');
            return { name: inputs[0].value, amount: inputs[1].value };
        });
    });
    state.customDeductions = getCustomDeductions().map(d => ({ name: d.name, amount: d.amount ? String(d.amount) : '', kind: d.kind }));
    state.debts = [];
    document.getElementById('debtList').querySelectorAll('.debt-item:not(#debt-header)').forEach(row => {
        const inputs = row.querySelectorAll('input');
        const selects = row.querySelectorAll('select');
        state.debts.push({
            name: inputs[0] ? inputs[0].value : '', type: selects[0] ? selects[0].value : 'other',
            balance: inputs[1] ? inputs[1].value : '', apr: inputs[2] ? inputs[2].value : '',
            minPay: inputs[3] ? inputs[3].value : '', targetDate: inputs[4] ? inputs[4].value : ''
        });
    });
    return state;
}

// Older presets/links (before benefit toggles existed) — turn on what has values,
// and move employer-specific deduction fields into "Other deductions".
function migrateLegacyState(state) {
    // Fields added after v2: older saves get explicit defaults rather than keeping what's on screen
    state = Object.assign({
        otherTaxableIncome: '', paidLeaveEmployerPaid: false,
        hasRaise: false, raiseSalary: '', raiseMonth: '9', esppBonus: false, esppMax: '', targetRefund: '', priorYearTax: '', priorYearAgi: ''
    }, state);
    if (state.v >= 2) return state;
    const n = v => parseCurrency(v);
    // Fields added in v2 get explicit defaults so the current form's values don't leak into the loaded plan
    const s = Object.assign({
        payType: 'salary', hourlyRate: '', hoursPerWeek: '', matchCapPct: '', employerContrib: '',
        healthPremiums: '', spouseWages: '', spouseWithholding: '', otherMonthlyIncome: '',
        w4Step2: false, matchTrueUp: false, givingDeductible: true
    }, state);
    s.budgetItems = Object.assign({ giving: [] }, state.budgetItems || {});
    s.hasBonus = n(s.bonusAnnual) > 0;
    s.hasRsu = n(s.rsuAnnual) > 0;
    s.has401k = true;
    s.hasHsa = n(s.hsaPerPaycheck) > 0 || n(s.hsaEmployer) > 0;
    s.hasFsa = n(s.healthFsa) > 0 || n(s.dcfsa) > 0;
    s.hasEspp = n(s.espp) > 0;
    s.hasHealth = true;
    s.customDeductions = [
        ['addInsurance', 'AD&D insurance', 'pretax'], ['otherPreTax', 'Other pre-tax', 'pretax'],
        ['legalPlan', 'Legal plan', 'posttax'], ['ltdOffset', 'LTD offset', 'posttax']
    ].filter(([k]) => n(s[k]) > 0).map(([k, name, kind]) => ({ name, amount: s[k], kind }));
    s.hasCustom = s.customDeductions.length > 0;
    if (s.esppDiscount === undefined && n(s.espp) > 0) s.esppDiscount = '10';
    return s;
}

// Values are only ever assigned with .value / .checked, so shared links can't inject markup.
function applyFormState(raw) {
    if (!raw || typeof raw !== 'object') return;
    const state = migrateLegacyState(raw);

    FORM_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el && state[id] !== undefined && state[id] !== null && id !== 'taxYear') el.value = String(state[id]);
    });
    CHECKBOX_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el && typeof state[id] === 'boolean') el.checked = state[id];
    });

    if (state.taxYear) {
        const y = parseInt(state.taxYear);
        const range = BudgetEngine.yearRange();
        if (y >= range.min && y <= range.max) {
            const sel = document.getElementById('taxYear');
            if (![...sel.options].some(o => parseInt(o.value) === y)) {
                const opt = document.createElement('option');
                opt.value = y;
                opt.textContent = String(y);
                sel.appendChild(opt);
            }
            sel.value = y;
            selectedYear = y;
        }
    }

    if (state.budgetItems) {
        BUDGET_CATEGORIES.forEach(cat => {
            const list = document.getElementById(cat + 'List');
            const items = state.budgetItems[cat];
            if (!Array.isArray(items)) return;
            list.innerHTML = '';
            items.forEach(item => addItem(cat, String(item.name || ''), String(item.amount || '')));
        });
    }

    if (Array.isArray(state.customDeductions)) {
        document.getElementById('customDeductionList').innerHTML = '';
        state.customDeductions.forEach(d => addDeduction(String(d.name || ''), String(d.amount || ''), String(d.kind || 'pretax')));
    }

    if (Array.isArray(state.debts)) {
        const debtListEl = document.getElementById('debtList');
        debtListEl.innerHTML = '';
        debtCounter = 0;
        state.debts.forEach(debt => {
            addDebt();
            const rows = debtListEl.querySelectorAll('.debt-item:not(#debt-header)');
            const lastRow = rows[rows.length - 1];
            if (!lastRow) return;
            const inputs = lastRow.querySelectorAll('input');
            const selects = lastRow.querySelectorAll('select');
            if (inputs[0]) inputs[0].value = String(debt.name || '');
            if (selects[0]) selects[0].value = String(debt.type || 'other');
            if (inputs[1]) inputs[1].value = String(debt.balance || '');
            if (inputs[2]) inputs[2].value = String(debt.apr || '');
            if (inputs[3]) inputs[3].value = String(debt.minPay || '');
            if (inputs[4]) inputs[4].value = String(debt.targetDate || '');
        });
    }

    calculate();
}

// ============================================================
// Years — each tax year has its own numbers, like pages in a notebook. Pick a year at the top
// and everything you change saves into that year automatically; there's nothing to "save".
// Saved copies are optional snapshots kept on the side (for what-ifs) and never change by themselves.
// Both live in 'budget-presets' ({ key: { state, savedAt } }) so OneDrive sync handles them:
// a year is stored as "year:2027", a copy under its own name.
// ============================================================
const RESERVED_PLAN_NAMES = ['__proto__', 'constructor', 'prototype'];
const YEAR_PREFIX = 'year:';
let autosaveTimer = null;
let autosaveReady = false;

function readPresets() {
    try { return JSON.parse(localStorage.getItem('budget-presets') || '{}') || {}; } catch (e) { return {}; }
}
function writePresets(presets) {
    try { localStorage.setItem('budget-presets', JSON.stringify(presets)); } catch (e) { /* storage unavailable */ }
}

// Deleted names with when they were deleted, so sync doesn't bring them back
function readDeletedPresets() {
    try { return JSON.parse(localStorage.getItem('bb-presets-deleted') || '{}') || {}; } catch (e) { return {}; }
}
function markPlanDeleted(name) {
    const d = readDeletedPresets();
    d[name] = new Date().toISOString();
    try { localStorage.setItem('bb-presets-deleted', JSON.stringify(d)); } catch (e) { /* storage unavailable */ }
}
function unmarkPlanDeleted(name) {
    const d = readDeletedPresets();
    if (!d[name]) return;
    delete d[name];
    try { localStorage.setItem('bb-presets-deleted', JSON.stringify(d)); } catch (e) { /* storage unavailable */ }
}

const yearKey = y => YEAR_PREFIX + String(y);
const isYearKey = k => /^year:\d{4}$/.test(k);
const keyYear = k => parseInt(String(k).slice(YEAR_PREFIX.length), 10);
// Copies that came from a year (e.g. a sync conflict "year:2027 (iPhone)") read naturally
const copyLabel = k => String(k).replace(/^year:/, '');
const yearsWithData = presets => Object.keys(presets).filter(isYearKey).map(keyYear).sort((a, b) => a - b);
const copyNames = presets => Object.keys(presets).filter(k => !isYearKey(k)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

// Which year this tab shows. In memory, so another tab can show a different year;
// 'bb-active-plan' only remembers which year to open next time.
let openPlanName = '';
// What the open year looked like when it was loaded or last saved here, to tell real edits apart
let planBaseline = '';
function getActivePlan() { return openPlanName; }
function setActivePlan(name) {
    openPlanName = name || '';
    try { if (name) localStorage.setItem('bb-active-plan', name); else localStorage.removeItem('bb-active-plan'); } catch (e) { /* storage unavailable */ }
}
function storedActivePlan() {
    try { return localStorage.getItem('bb-active-plan') || ''; } catch (e) { return ''; }
}
function openYearNumber() {
    return isYearKey(openPlanName) ? keyYear(openPlanName) : (selectedYear || new Date().getFullYear());
}

function cleanPlanName(name) {
    const n = String(name == null ? '' : name).trim().slice(0, 80);
    return n && !RESERVED_PLAN_NAMES.includes(n) ? n : '';
}
function uniquePlanName(base, presets) {
    const b = String(base).slice(0, 74);
    let name = b, i = 2;
    while (Object.prototype.hasOwnProperty.call(presets, name)) name = `${b} ${i++}`;
    return name;
}
function deviceLabel() {
    const ua = navigator.userAgent || '';
    return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
        : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'this device';
}
const sameState = (a, b) => (window.SyncCore ? SyncCore.canonical(a) === SyncCore.canonical(b) : JSON.stringify(a) === JSON.stringify(b));
const planYear = p => (p && p.state && p.state.taxYear ? String(p.state.taxYear) : '');
const shortDate = iso => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

function scheduleAutosave() {
    if (!autosaveReady) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(writeAutosave, 400);
}

// Saves the form into the year this tab shows. Only a real change gets a new timestamp,
// so sync can tell which device edited last.
function writeAutosave() {
    autosaveTimer = null;
    try {
        if (!isYearKey(openPlanName)) setActivePlan(yearKey(selectedYear));
        const state = collectFormState();
        state.taxYear = String(keyYear(openPlanName));
        const json = JSON.stringify(state);
        if (json === planBaseline) return;
        const now = new Date().toISOString();
        const presets = readPresets();
        presets[openPlanName] = { state, savedAt: now };
        writePresets(presets);
        planBaseline = json;
        localStorage.setItem('bb-current', json);
        localStorage.setItem('bb-current-at', now);
        unmarkPlanDeleted(openPlanName);
    } catch (e) { return; /* storage unavailable */ }
    renderPlans();
    markSyncDirty();
}

function flushAutosave() {
    if (autosaveTimer) { clearTimeout(autosaveTimer); writeAutosave(); }
}

function markSyncDirty() {
    if (window.BBSync) BBSync.markDirty();
}

// Puts numbers on screen without counting that as an edit
function applyPlanState(state) {
    applyFormState(state);
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    planBaseline = JSON.stringify(collectFormState());
    try { localStorage.setItem('bb-current', planBaseline); } catch (e) { /* storage unavailable */ }
}

// The year a new year starts from: the closest earlier year with numbers, else the closest later one
function nearestYearWithData(y, presets) {
    const ys = yearsWithData(presets).filter(v => v !== y);
    const earlier = ys.filter(v => v < y);
    return earlier.length ? earlier[earlier.length - 1] : (ys[0] || 0);
}

// Show a year. A year you haven't filled in yet starts as a copy of your nearest year,
// and is only saved once you change something.
function openYear(y, quiet) {
    flushAutosave();
    const key = yearKey(y);
    const presets = readPresets();
    let state = presets[key] ? presets[key].state : null;
    let message = '';
    if (!state) {
        const from = nearestYearWithData(y, presets);
        if (from) {
            state = presets[yearKey(from)].state;
            message = `${y} starts with your ${from} numbers — change whatever is different. Other years aren't affected.`;
        }
    }
    setActivePlan(key);
    if (state) {
        applyPlanState(Object.assign({}, state, { taxYear: String(y) }));
    } else {
        resetForm(y);
        planBaseline = JSON.stringify(collectFormState());
    }
    renderPlans();
    if (!quiet && message) showToast(message, 6000);
}

// Re-show the open year (after it changed or disappeared elsewhere)
function openMostRecentPlan() {
    openYear(openYearNumber(), true);
    return true;
}

// Another tab (or the installed app) changed the data: follow along unless this tab has unsaved typing
function onPlansChangedElsewhere(e) {
    if (e.key !== 'budget-presets' || !autosaveReady || autosaveTimer) return;
    const presets = readPresets();
    const p = presets[openPlanName];
    if (p ? JSON.stringify(p.state) !== planBaseline : true) openYear(openYearNumber(), true);
    else renderPlans();
}

// ---- Saved copies (optional) ----
function saveCopy(rawName) {
    const name = cleanPlanName(rawName);
    if (!name || isYearKey(name)) { showToast('Pick a different name'); return false; }
    flushAutosave();
    const presets = readPresets();
    if (presets[name] && !confirm(`Replace the saved copy "${name}"?`)) return false;
    presets[name] = { state: collectFormState(), savedAt: new Date().toISOString(), copy: true };
    writePresets(presets);
    unmarkPlanDeleted(name);
    renderPlans();
    markSyncDirty();
    showToast(`Saved a copy of your ${openYearNumber()} numbers as "${name}"`);
    return true;
}

// Put a copy's numbers into the year on screen (the year's current numbers are kept as a copy first)
function useCopy(name) {
    const presets = readPresets();
    if (!presets[name]) return;
    const y = openYearNumber();
    if (!confirm(`Replace your ${y} numbers with the saved copy "${copyLabel(name)}"?\n\nYour current ${y} numbers are kept as a saved copy first, so you can switch back.`)) return;
    flushAutosave();
    const fresh = readPresets();
    const key = yearKey(y);
    const now = new Date().toISOString();
    if (fresh[key] && !sameState(fresh[key].state, fresh[name].state)) {
        fresh[uniquePlanName(`${y} before using ${copyLabel(name)}`, fresh)] = { state: fresh[key].state, savedAt: now, copy: true };
    }
    const state = Object.assign({}, fresh[name].state, { taxYear: String(y) });
    fresh[key] = { state, savedAt: now };
    writePresets(fresh);
    unmarkPlanDeleted(key);
    applyPlanState(state);
    renderPlans();
    markSyncDirty();
    showToast(`${y} now uses "${copyLabel(name)}"`);
}

function renameCopy(oldName) {
    const presets = readPresets();
    if (!presets[oldName]) return;
    const next = cleanPlanName(prompt('Rename this saved copy', copyLabel(oldName)));
    if (!next || next === oldName || isYearKey(next)) return;
    if (presets[next] && !confirm(`You already have a saved copy called "${next}". Replace it?`)) return;
    presets[next] = { state: presets[oldName].state, savedAt: new Date().toISOString(), copy: true };
    delete presets[oldName];
    writePresets(presets);
    markPlanDeleted(oldName);
    unmarkPlanDeleted(next);
    renderPlans();
    markSyncDirty();
}

function deleteCopy(name) {
    const presets = readPresets();
    if (!presets[name]) return;
    if (!confirm(`Delete the saved copy "${copyLabel(name)}"? Your years aren't affected.`)) return;
    delete presets[name];
    writePresets(presets);
    markPlanDeleted(name);
    renderPlans();
    markSyncDirty();
}

// ---- Years ----
function deleteYear(y) {
    const presets = readPresets();
    const key = yearKey(y);
    if (!presets[key]) return;
    if (!confirm(`Delete all your ${y} numbers? Other years aren't affected.`)) return;
    if (key === openPlanName) { clearTimeout(autosaveTimer); autosaveTimer = null; }
    delete presets[key];
    writePresets(presets);
    markPlanDeleted(key);
    if (key === openPlanName) openYear(y, true);
    renderPlans();
    markSyncDirty();
    showToast(`Deleted your ${y} numbers`);
}

// Clears every field back to the defaults (keeping the year on screen)
function resetForm(year) {
    document.querySelectorAll('input, select').forEach(el => {
        if (el.closest('#whatIfModal') || ['themeMode', 'taxYear', 'presetNameInput'].includes(el.id)) return;
        if (el.type === 'checkbox') el.checked = el.defaultChecked;
        else if (el.tagName === 'SELECT') {
            const def = [...el.options].find(o => o.defaultSelected);
            el.value = def ? def.value : (el.options[0] ? el.options[0].value : '');
        } else if (el.type !== 'file') el.value = el.defaultValue;
    });
    document.getElementById('state').value = 'TX';
    BUDGET_CATEGORIES.forEach(c => { document.getElementById(c + 'List').innerHTML = ''; });
    document.getElementById('customDeductionList').innerHTML = '';
    document.getElementById('debtList').innerHTML = '';
    debtCounter = 0;
    initBudgetItems();
    if (year) {
        const sel = document.getElementById('taxYear');
        if (![...sel.options].some(o => parseInt(o.value) === year)) {
            const opt = document.createElement('option');
            opt.value = year;
            opt.textContent = String(year);
            sel.appendChild(opt);
        }
        sel.value = year;
        selectedYear = year;
    }
    history.replaceState(null, '', location.pathname + location.search);
    calculate();
}

// "Start this year over": a blank page for the year on screen
function resetAll() {
    const y = openYearNumber();
    if (!confirm(`Clear your ${y} numbers and start ${y} from a blank page? Other years aren't affected.`)) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    const presets = readPresets();
    const key = yearKey(y);
    if (presets[key]) { delete presets[key]; writePresets(presets); markPlanDeleted(key); markSyncDirty(); }
    setActivePlan(key);
    resetForm(y);
    planBaseline = JSON.stringify(collectFormState());
    renderPlans();
    showView('income');
    showToast(`${y} is blank — start with your pay`);
}

// One-time move from named plans to years: each plan's tax year decides where it goes.
// When several plans share a year, a name that mentions the year wins, then the newest.
// Plans that differ from what their year ended up with are kept as saved copies.
// Older versions kept named plans. SyncCore.foldIntoYears moves them into years (and sync repeats
// that after every merge, so plans saved by an older version on another device are folded too).
function migrateToYears() {
    const before = { current: null, presets: readPresets(), deleted: readDeletedPresets() };
    const folded = window.SyncCore ? SyncCore.foldIntoYears(before) : { data: before, changed: false };
    const presets = folded.data.presets;
    let changed = folded.changed;
    // One time: a working copy from before plans existed (it matches nothing saved) is what was on screen,
    // so it wins its year; the numbers it replaces are kept as a saved copy
    let firstRun = true;
    try { firstRun = localStorage.getItem('bb-years') !== '1'; } catch (e) { firstRun = false; }
    if (firstRun) {
        let current = null;
        try { current = JSON.parse(localStorage.getItem('bb-current') || 'null'); } catch (e) { current = null; }
        const cy = current && typeof current === 'object' ? String(current.taxYear || '') : '';
        const isSaved = !!current && Object.keys(before.presets).some(n => sameState(before.presets[n].state, current));
        if (/^\d{4}$/.test(cy) && !isSaved) {
            const key = yearKey(cy);
            if (presets[key] && !sameState(presets[key].state, current)) {
                presets[uniquePlanName(`${cy} (earlier)`, presets)] = { state: presets[key].state, savedAt: presets[key].savedAt, copy: true };
            }
            presets[key] = { state: current, savedAt: localStorage.getItem('bb-current-at') || new Date().toISOString() };
            changed = true;
        }
        try { localStorage.setItem('bb-years', '1'); } catch (e) { /* storage unavailable */ }
    }
    if (changed) {
        writePresets(presets);
        try { localStorage.setItem('bb-presets-deleted', JSON.stringify(folded.data.deleted)); } catch (e) { /* storage unavailable */ }
        markSyncDirty();
    }
}

// Which year to show at start-up
function initPlans() {
    const stored = storedActivePlan();
    const storedPlan = readPresets()[stored];
    const storedPlanYear = storedPlan ? parseInt(planYear(storedPlan), 10) : 0;
    migrateToYears();
    if (isYearKey(stored)) return keyYear(stored);
    if (storedPlanYear) return storedPlanYear;
    const ys = yearsWithData(readPresets());
    const thisYear = new Date().getFullYear();
    return ys.includes(thisYear) ? thisYear : (ys.length ? ys[ys.length - 1] : thisYear);
}

// Settings: the years you've filled in, and saved copies
function renderPlans() {
    const presets = readPresets();
    const open = openYearNumber();
    const label = document.getElementById('copyYearLabel');
    if (label) label.textContent = String(open);
    const nameEl = document.getElementById('activePlanName');
    if (nameEl) nameEl.textContent = String(open);

    const yearEl = document.getElementById('yearList');
    if (yearEl) {
        const ys = yearsWithData(presets);
        if (!ys.includes(open)) ys.push(open);
        ys.sort((a, b) => a - b);
        yearEl.innerHTML = ys.map(y => {
            const p = presets[yearKey(y)];
            const isOpen = y === open;
            const sub = p ? `updated ${escapeHTML(shortDate(p.savedAt))}` : 'not filled in yet';
            return `<div class="preset-item${isOpen ? ' active' : ''}">
                <div class="preset-item-main"><span class="preset-item-name">${y}</span>
                    <span class="preset-item-date">${sub}${isOpen ? ' · <strong>showing now</strong>' : ''}</span></div>
                <div class="preset-item-actions">
                    ${isOpen ? '' : `<button data-action="year" data-name="${y}">Show</button>`}
                    ${p ? `<button class="preset-delete" data-action="delete-year" data-name="${y}">Delete</button>` : ''}
                </div>
            </div>`;
        }).join('');
    }

    const listEl = document.getElementById('presetList');
    if (!listEl) return;
    const names = copyNames(presets);
    if (!names.length) {
        listEl.innerHTML = '<div class="preset-empty">No saved copies — you don\'t need any. Your years save automatically.</div>';
        return;
    }
    // Names go into data attributes (escaped) and are read back on click, never into inline JS
    listEl.innerHTML = names.map(name => {
        const p = presets[name];
        return `<div class="preset-item">
            <div class="preset-item-main"><span class="preset-item-name">${escapeHTML(copyLabel(name))}</span>
                <span class="preset-item-date">${planYear(p) ? escapeHTML(planYear(p)) + ' numbers · ' : ''}saved ${escapeHTML(shortDate(p.savedAt))}</span></div>
            <div class="preset-item-actions">
                <button data-action="use" data-name="${escapeHTML(name)}">Use for ${open}</button>
                <button data-action="rename" data-name="${escapeHTML(name)}">Rename</button>
                <button class="preset-delete" data-action="delete" data-name="${escapeHTML(name)}">Delete</button>
            </div>
        </div>`;
    }).join('');
}
// Older name, still used by sync
const renderPresetList = renderPlans;

function onPresetListClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const name = btn.dataset.name;
    const a = btn.dataset.action;
    if (a === 'year') { openYear(parseInt(name, 10)); showView('overview'); }
    else if (a === 'delete-year') deleteYear(parseInt(name, 10));
    else if (a === 'use') useCopy(name);
    else if (a === 'rename') renameCopy(name);
    else if (a === 'delete') deleteCopy(name);
}

function savePresetFromUI() {
    const input = document.getElementById('presetNameInput');
    if (!input.value.trim()) {
        input.focus();
        input.classList.add('input-error');
        setTimeout(() => input.classList.remove('input-error'), 1000);
        return;
    }
    if (saveCopy(input.value)) input.value = '';
}

// ============================================================
// Share via URL
// ============================================================
// Builds the link without changing the address bar, so a later reload uses the autosave, not this snapshot.
function shareViaURL() {
    try {
        const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(collectFormState()))));
        return location.origin + location.pathname + location.search + '#' + encoded;
    } catch (e) {
        return null;
    }
}

function loadFromURL() {
    try {
        const hash = location.hash.slice(1);
        if (!hash || hash.length < 10) return false;
        // A Microsoft sign-in response, not a shared plan — OneDrive sync handles it
        if (/(^|&)(code|error)=/.test(hash) && /(^|&)state=/.test(hash)) return false;
        const state = JSON.parse(decodeURIComponent(escape(atob(hash))));
        if (state && (state.annualSalary !== undefined || state.hourlyRate !== undefined)) {
            // A shared plan never overwrites your numbers: it fills its year only if that year is empty,
            // otherwise it's kept as a saved copy
            const presets = readPresets();
            const y = /^\d{4}$/.test(String(state.taxYear || '')) ? parseInt(state.taxYear, 10) : selectedYear;
            const key = yearKey(y);
            const now = new Date().toISOString();
            history.replaceState(null, '', location.pathname + location.search);
            if (!presets[key]) {
                presets[key] = { state: Object.assign({}, state, { taxYear: String(y) }), savedAt: now };
                writePresets(presets);
                unmarkPlanDeleted(key);
                markSyncDirty();
                openYear(y, true);
                showToast(`Opened the shared plan as your ${y} numbers`, 5000);
            } else {
                const name = uniquePlanName('Shared plan', presets);
                presets[name] = { state, savedAt: now, copy: true };
                writePresets(presets);
                unmarkPlanDeleted(name);
                markSyncDirty();
                openYear(y, true);
                showToast(`You already have ${y} numbers, so the shared plan is kept as the saved copy "${name}" (Settings › Saved Copies)`, 7000);
            }
            return true;
        }
    } catch (e) {
        // Not a share link
    }
    return false;
}

function copyShareLink() {
    const url = shareViaURL();
    if (!url) { showToast('Could not create a share link'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast('Link copied — it contains your numbers')).catch(() => fallbackCopyToClipboard(url));
    } else {
        fallbackCopyToClipboard(url);
    }
}

function fallbackCopyToClipboard(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('Link copied'); } catch (e) { showToast('Copy the link from the address bar'); }
    document.body.removeChild(ta);
}

// ============================================================
// Backup file (current plan + saved plans) — survives a cleared browser or a new device
// ============================================================
function downloadBackup() {
    flushAutosave();
    const data = { app: 'budget-builder', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), current: collectFormState(), activePlan: getActivePlan(), presets: readPresets() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `budget-builder-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('Backup downloaded — it contains your pay details, so keep it private', 4000);
}

function restoreBackup(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    const done = () => { input.value = ''; };
    if (file.size > 5 * 1024 * 1024) { showToast("That file is too big to be a Budget Builder backup"); done(); return; }
    file.text().then(text => {
        const data = JSON.parse(text);
        if (!data || data.app !== 'budget-builder' || typeof data !== 'object') throw new Error('not a backup');
        // A copy of the OneDrive sync file works too: its current plan (if any) sits under .state
        const current = data.current && typeof data.current === 'object' ? (data.kind === 'sync' ? data.current.state : data.current) : null;
        const entries = data.presets && typeof data.presets === 'object' ? Object.entries(data.presets) : [];
        if (current && typeof current === 'object' && !entries.some(([, p]) => p && sameState(p.state, current))) entries.push(['Restored plan', { state: current }]);
        if (!entries.length) throw new Error('not a backup');
        if (!confirm('Add what\'s in this backup?\n\nYears you haven\'t filled in yet are filled from it. Everything else comes in as saved copies, so none of your numbers are replaced.')) return;
        flushAutosave();
        const presets = readPresets();
        const deleted = readDeletedPresets();
        // Restored entries count as saved now, so sync treats them as the newest copies
        const now = new Date().toISOString();
        let years = 0, copies = 0;
        for (const [rawName, p] of entries) {
            const name = cleanPlanName(rawName);
            if (!name || !p || !p.state || typeof p.state !== 'object') continue;
            if (isYearKey(name) && !presets[name]) {
                presets[name] = { state: p.state, savedAt: now }; delete deleted[name]; years++;
                continue;
            }
            const label = isYearKey(name) ? `${keyYear(name)} (from backup)` : name;
            if (presets[label] && sameState(presets[label].state, p.state)) continue;
            const key = presets[label] ? uniquePlanName(`${label} (from backup)`, presets) : label;
            presets[key] = { state: p.state, savedAt: now, copy: true }; delete deleted[key]; copies++;
        }
        writePresets(presets);
        try { localStorage.setItem('bb-presets-deleted', JSON.stringify(deleted)); } catch (e) { /* storage unavailable */ }
        openYear(openYearNumber(), true);
        markSyncDirty();
        showToast(`Restored ${years} year${years === 1 ? '' : 's'} and ${copies} saved cop${copies === 1 ? 'y' : 'ies'}${copies ? ' — use a copy for a year from Settings › Saved Copies' : ''}`, 6000);
    }).catch(() => showToast("That file isn't a Budget Builder backup")).finally(done);
}

// ============================================================
// What-If
// ============================================================
function openWhatIf() {
    const modal = document.getElementById('whatIfModal');
    const stateSelectB = document.getElementById('wifStateB');
    if (stateSelectB.options.length === 0) initStateDropdown(stateSelectB, document.getElementById('state').value);

    const plan = currentPlan || calculate();
    const inp = plan.inputs;
    const filingLabels = { single: 'Single', married_jointly: 'Married filing jointly', married_separately: 'Married filing separately', head_of_household: 'Head of household' };
    const setV = (id, v) => { document.getElementById(id).value = v; };
    setV('wifSalaryA', inp.salary ? Math.round(inp.salary).toLocaleString('en-US') : '');
    setV('wif401kA', inp.deferralPct + '%');
    setV('wifAfterTaxA', inp.afterTaxPct + '%');
    setV('wifFilingA', filingLabels[inp.filingStatus] || inp.filingStatus);
    setV('wifStateA', TAX_DATA.STATES.list[inp.state]?.name || inp.state);
    setV('wifHsaA', inp.hsaPerPaycheck ? String(inp.hsaPerPaycheck) : '0');
    setV('wifEsppA', inp.esppPct + '%');

    setV('wifSalaryB', inp.salary ? Math.round(inp.salary).toLocaleString('en-US') : '');
    setV('wif401kB', inp.deferralPct);
    setV('wifAfterTaxB', inp.afterTaxPct);
    setV('wifFilingB', inp.filingStatus);
    setV('wifStateB', inp.state);
    setV('wifHsaB', inp.hsaPerPaycheck || '');
    setV('wifEsppB', inp.esppPct);
    document.getElementById('whatIfResults').innerHTML = '';
    modal.classList.add('open');
}

function closeWhatIf() {
    document.getElementById('whatIfModal').classList.remove('open');
}

// Runs the shared engine with the current form plus the scenario's overrides
function computeScenarioResults(salary, contrib401kPct, afterTax401kPct, filingStatus, stateCode, hsaPP, esppPct) {
    // "Employer pays paid leave" describes the current job's state program, not a different state's
    const sameState = stateCode === document.getElementById('state').value;
    // A different salary in scenario B is treated as the pay for the whole year
    const keepRaise = Math.abs(salary - annualPay()) < 0.5;
    const plan = BudgetEngine.computePlan(readInputs(Object.assign({
        salary, deferralPct: contrib401kPct, afterTaxPct: afterTax401kPct, filingStatus, state: stateCode,
        hsaPerPaycheck: hsaPP, esppPct,
        paidLeaveEmployerPaid: sameState && document.getElementById('paidLeaveEmployerPaid').checked
    }, keepRaise ? {} : { raiseSalary: 0, raiseMonth: 0 })));
    const T = plan.totals;
    return {
        annualTakeHome: plan.cash.annualTakeHome,
        takeHomePP: plan.summary.averageTakeHome,
        totalTaxAnnual: plan.liability.total,
        totalSavings: T.retirementSaved + T.espp,
        effectiveRate: plan.liability.effectiveRate * 100
    };
}

function runWhatIfComparison() {
    const inp = (currentPlan || calculate()).inputs;
    const num = id => parseFloat(document.getElementById(id).value) || 0;
    const a = computeScenarioResults(inp.salary, inp.deferralPct, inp.afterTaxPct, inp.filingStatus, inp.state, inp.hsaPerPaycheck, inp.esppPct);
    const b = computeScenarioResults(
        parseCurrency(document.getElementById('wifSalaryB').value), num('wif401kB'), num('wifAfterTaxB'),
        document.getElementById('wifFilingB').value, document.getElementById('wifStateB').value,
        parseCurrency(document.getElementById('wifHsaB').value), num('wifEsppB'));

    const cls = v => v > 0 ? 'positive' : v < 0 ? 'negative' : '';
    const diff = v => v > 0 ? '+' + fmt0(v) : v < 0 ? fmt0(v) : '—';
    const card = (label, av, bv, d, unit, good) => `<div class="whatif-result-card">
        <div class="wr-label">${label}</div>
        <div class="wr-value">${av} → ${bv}</div>
        <div class="wr-diff ${cls(good ? d : -d)}">${typeof d === 'number' && unit !== '%' ? diff(d) + unit : (d > 0 ? '+' : '') + d.toFixed(1) + ' pts'}</div>
    </div>`;
    document.getElementById('whatIfResults').innerHTML = `<div class="whatif-results">
        ${card('Take-home per year', fmt0(a.annualTakeHome), fmt0(b.annualTakeHome), b.annualTakeHome - a.annualTakeHome, '/yr', true)}
        ${card('Take-home per month', fmt0(a.annualTakeHome / 12), fmt0(b.annualTakeHome / 12), (b.annualTakeHome - a.annualTakeHome) / 12, '/mo', true)}
        ${card('Average paycheck', fmt0(a.takeHomePP), fmt0(b.takeHomePP), b.takeHomePP - a.takeHomePP, '/check', true)}
        ${card('All taxes', fmt0(a.totalTaxAnnual), fmt0(b.totalTaxAnnual), b.totalTaxAnnual - a.totalTaxAnnual, '/yr', false)}
        ${card('Effective tax rate', a.effectiveRate.toFixed(1) + '%', b.effectiveRate.toFixed(1) + '%', b.effectiveRate - a.effectiveRate, '%', false)}
        ${card('Saved (retirement, HSA, ESPP)', fmt0(a.totalSavings), fmt0(b.totalSavings), b.totalSavings - a.totalSavings, '/yr', true)}
    </div>`;
}

// ============================================================
// Print, toast
// ============================================================
function printBudget() {
    window.print();
}

function showToast(message, duration) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), duration || 2600);
}

// ============================================================
// Install as an app (PWA)
// ============================================================
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.remove('hidden');
});

function installApp() {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.finally(() => {
        deferredInstallPrompt = null;
        document.getElementById('installBtn').classList.add('hidden');
    });
}

function registerServiceWorker() {
    // Service workers need http(s); opening index.html from disk still works, just without offline install.
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
    }
}

// ============================================================
// Start-up
// ============================================================
function init() {
    initStateDropdown();
    initYearDropdown();
    initSegmented();
    initNav();
    applyTheme();
    if (window.matchMedia) {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => { if (getThemeMode() === 'system') applyTheme(); });
    }
    document.getElementById('presetList').addEventListener('click', onPresetListClick);
    const yearListEl = document.getElementById('yearList');
    if (yearListEl) yearListEl.addEventListener('click', onPresetListClick);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWhatIf(); });

    initBudgetItems();
    calculate();

    // Move any older saved plans into years first, so a share link can't overwrite anything
    const startYear = initPlans();
    if (!loadFromURL()) openYear(startYear, true);
    autosaveReady = true;
    renderPlans();
    window.addEventListener('storage', onPlansChangedElsewhere);

    let view = 'overview';
    try { view = localStorage.getItem('bb-view') || 'overview'; } catch (e) { /* storage unavailable */ }
    showView(currentPlan && currentPlan.inputs.salary > 0 ? view : (view === 'overview' ? 'overview' : view));
    registerServiceWorker();
    if (window.AppLock) AppLock.init();
    // Sync starts once the app is unlocked (right away when app lock is off)
    if (window.BBSync) (window.AppLock ? AppLock.whenUnlocked : (fn => fn()))(() => BBSync.start());
}

init();
