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

// Keep the current plan between visits (this browser only; OneDrive sync copies it elsewhere).
let autosaveTimer = null;
let autosaveReady = false;
// A plan opened from a share link is shown but isn't the saved plan until it's edited
let sharedPlanOpen = false;
function isSharedPlanOpen() { return sharedPlanOpen; }
function scheduleAutosave() {
    if (!autosaveReady) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(writeAutosave, 400);
}

// Only a real change gets a new timestamp, so sync can tell which device edited last
function writeAutosave() {
    autosaveTimer = null;
    try {
        const json = JSON.stringify(collectFormState());
        if (json === localStorage.getItem('bb-current')) return;
        localStorage.setItem('bb-current', json);
        localStorage.setItem('bb-current-at', new Date().toISOString());
    } catch (e) { return; /* storage unavailable */ }
    sharedPlanOpen = false;
    markSyncDirty();
}

function flushAutosave() {
    if (autosaveTimer) { clearTimeout(autosaveTimer); writeAutosave(); }
}

function markSyncDirty() {
    if (window.BBSync) BBSync.markDirty();
}

function resetAll() {
    if (!confirm('Clear every field and start over? Saved presets are kept.')) return;
    try { localStorage.removeItem('bb-current'); } catch (e) { /* storage unavailable */ }
    document.querySelectorAll('input, select').forEach(el => {
        if (el.closest('#whatIfModal') || el.id === 'themeMode' || el.id === 'taxYear' || el.id === 'presetNameInput') return;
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
    history.replaceState(null, '', location.pathname + location.search);
    calculate();
    showView('overview');
    showToast('Cleared — start with your pay');
}

// ============================================================
// Presets
// ============================================================
function readPresets() {
    try { return JSON.parse(localStorage.getItem('budget-presets') || '{}') || {}; } catch (e) { return {}; }
}

// Deleted plan names with when they were deleted, so sync doesn't bring them back
function readDeletedPresets() {
    try { return JSON.parse(localStorage.getItem('bb-presets-deleted') || '{}') || {}; } catch (e) { return {}; }
}

function savePreset(name) {
    if (!name || !name.trim()) return;
    const key = name.trim().slice(0, 80);
    if (['__proto__', 'constructor', 'prototype'].includes(key)) { showToast('Pick a different name'); return; }
    const presets = readPresets();
    presets[key] = { state: collectFormState(), savedAt: new Date().toISOString() };
    localStorage.setItem('budget-presets', JSON.stringify(presets));
    const deleted = readDeletedPresets();
    if (deleted[key]) { delete deleted[key]; localStorage.setItem('bb-presets-deleted', JSON.stringify(deleted)); }
    renderPresetList();
    markSyncDirty();
}

function loadPreset(name) {
    const presets = readPresets();
    if (!presets[name]) return;
    applyFormState(presets[name].state);
    showToast(`Loaded "${name}"`);
}

function deletePreset(name) {
    const presets = readPresets();
    delete presets[name];
    localStorage.setItem('budget-presets', JSON.stringify(presets));
    const deleted = readDeletedPresets();
    deleted[name] = new Date().toISOString();
    localStorage.setItem('bb-presets-deleted', JSON.stringify(deleted));
    renderPresetList();
    markSyncDirty();
}

function renderPresetList() {
    const listEl = document.getElementById('presetList');
    if (!listEl) return;
    const presets = readPresets();
    const names = Object.keys(presets).sort();
    if (!names.length) {
        listEl.innerHTML = '<div class="preset-empty">No saved plans yet.</div>';
        return;
    }
    // Names go into data attributes (escaped) and are read back on click, never into inline JS
    listEl.innerHTML = names.map(name => {
        const savedAt = presets[name].savedAt ? new Date(presets[name].savedAt).toLocaleDateString() : '';
        return `<div class="preset-item">
            <div><span class="preset-item-name">${escapeHTML(name)}</span><span class="preset-item-date">${escapeHTML(savedAt)}</span></div>
            <div class="preset-item-actions">
                <button data-action="load" data-name="${escapeHTML(name)}">Load</button>
                <button class="preset-delete" data-action="delete" data-name="${escapeHTML(name)}">Delete</button>
            </div>
        </div>`;
    }).join('');
}

function onPresetListClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'load') loadPreset(btn.dataset.name);
    else if (btn.dataset.action === 'delete') deletePreset(btn.dataset.name);
}

function savePresetFromUI() {
    const input = document.getElementById('presetNameInput');
    if (!input.value.trim()) {
        input.focus();
        input.classList.add('input-error');
        setTimeout(() => input.classList.remove('input-error'), 1000);
        return;
    }
    savePreset(input.value);
    showToast(`Saved "${input.value.trim()}"`);
    input.value = '';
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
            applyFormState(state);
            try { sharedPlanOpen = localStorage.getItem('bb-current') !== JSON.stringify(collectFormState()); } catch (e) { sharedPlanOpen = true; }
            // Drop the hash so later edits (autosaved) win on reload
            history.replaceState(null, '', location.pathname + location.search);
            showToast('Loaded a shared plan');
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
    const data = { app: 'budget-builder', kind: 'backup', version: 1, exportedAt: new Date().toISOString(), current: collectFormState(), presets: readPresets() };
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
        if (!data || data.app !== 'budget-builder' || !data.current || typeof data.current !== 'object') throw new Error('not a backup');
        // A copy of the OneDrive sync file works too: its current plan sits under .state
        const current = data.kind === 'sync' ? data.current.state : data.current;
        if (!current || typeof current !== 'object') throw new Error('not a backup');
        if (!confirm('Replace the plan on screen with this backup? Saved plans with the same names are replaced too.')) return;
        const presets = readPresets();
        const deleted = readDeletedPresets();
        // Restored plans count as saved now, so sync treats them as the newest copies
        const now = new Date().toISOString();
        let restored = 0;
        if (data.presets && typeof data.presets === 'object') {
            for (const [name, p] of Object.entries(data.presets)) {
                const key = String(name).trim().slice(0, 80);
                if (!key || ['__proto__', 'constructor', 'prototype'].includes(key) || !p || typeof p.state !== 'object') continue;
                presets[key] = { state: p.state, savedAt: now };
                delete deleted[key];
                restored++;
            }
        }
        try {
            localStorage.setItem('budget-presets', JSON.stringify(presets));
            localStorage.setItem('bb-presets-deleted', JSON.stringify(deleted));
        } catch (e) { /* storage unavailable */ }
        renderPresetList();
        applyFormState(current);
        markSyncDirty();
        showToast(`Restored your plan${restored ? ` and ${restored} saved plan${restored === 1 ? '' : 's'}` : ''}`);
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
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeWhatIf(); });

    initBudgetItems();
    calculate();

    let restored = loadFromURL();
    if (!restored) {
        try {
            const saved = JSON.parse(localStorage.getItem('bb-current') || 'null');
            if (saved) { applyFormState(saved); restored = true; }
        } catch (e) { /* ignore a corrupt autosave */ }
    }
    autosaveReady = true;
    renderPresetList();

    let view = 'overview';
    try { view = localStorage.getItem('bb-view') || 'overview'; } catch (e) { /* storage unavailable */ }
    showView(currentPlan && currentPlan.inputs.salary > 0 ? view : (view === 'overview' ? 'overview' : view));
    registerServiceWorker();
    if (window.AppLock) AppLock.init();
    // Sync starts once the app is unlocked (right away when app lock is off)
    if (window.BBSync) (window.AppLock ? AppLock.whenUnlocked : (fn => fn()))(() => BBSync.start());
}

init();
