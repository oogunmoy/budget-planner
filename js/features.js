// ============================================================
// FEATURE: Dark/Light Theme Toggle
// ============================================================
function toggleTheme() {
    document.body.classList.toggle('light');
    const isLight = document.body.classList.contains('light');
    localStorage.setItem('budget-theme', isLight ? 'light' : 'dark');
    const icon = document.getElementById('themeIcon');
    if (icon) icon.textContent = isLight ? '☀️' : '🌙';
}

function loadTheme() {
    const saved = localStorage.getItem('budget-theme');
    if (saved === 'light') {
        document.body.classList.add('light');
        const icon = document.getElementById('themeIcon');
        if (icon) icon.textContent = '☀️';
    }
}

// ============================================================
// FEATURE: Input Validation
// ============================================================
function validateInput(el, min, max, fieldName) {
    if (!el) return true;
    const parent = el.closest('.form-group') || el.parentElement;

    // Remove existing error state
    el.classList.remove('input-error');
    const existing = parent.querySelector('.error-tooltip');
    if (existing) existing.remove();

    let val;
    if (el.type === 'number') {
        val = parseFloat(el.value);
    } else {
        val = parseCurrency(el.value);
    }

    if (el.value === '' || el.value === undefined) return true; // empty is ok

    let errorMsg = null;
    if (isNaN(val)) {
        errorMsg = `${fieldName} must be a number`;
    } else if (val < min) {
        errorMsg = `${fieldName} must be at least ${min}`;
    } else if (val > max) {
        errorMsg = `${fieldName} must be at most ${max.toLocaleString()}`;
    }

    if (errorMsg) {
        el.classList.add('input-error');
        const tooltip = document.createElement('div');
        tooltip.className = 'error-tooltip';
        tooltip.textContent = errorMsg;
        parent.style.position = 'relative';
        parent.appendChild(tooltip);
        // Auto-remove tooltip after 4 seconds
        setTimeout(() => {
            tooltip.remove();
        }, 4000);
        return false;
    }
    return true;
}

function validateAllInputs() {
    // Clear all existing validation errors first
    document.querySelectorAll('.input-error').forEach(el => el.classList.remove('input-error'));
    document.querySelectorAll('.error-tooltip').forEach(el => el.remove());

    const rules = [
        ['annualSalary', 0, 10000000, 'Salary'],
        ['bonusAnnual', 0, 10000000, 'Bonus'],
        ['rsuAnnual', 0, 50000000, 'RSU value'],
        ['contrib401k', 0, 100, '401(k) %'],
        ['employerMatch', 0, 300, 'Employer Match %'],
        ['afterTax401k', 0, 100, 'After-Tax 401(k) %'],
        ['espp', 0, 15, 'ESPP %'],
        ['esppDiscount', 0, 15, 'ESPP discount %'],
        ['hsaPerPaycheck', 0, 50000, 'HSA'],
        ['hsaEmployer', 0, 50000, 'HSA Employer'],
        ['healthFsa', 0, 50000, 'Health FSA'],
        ['dcfsa', 0, 50000, 'Dependent care FSA'],
        ['w4Extra', 0, 50000, 'W-4 Extra'],
        ['addInsurance', 0, 50000, 'AD&D Insurance'],
        ['otherPreTax', 0, 50000, 'Other Pre-Tax'],
        ['legalPlan', 0, 50000, 'Legal Plan'],
        ['ltdOffset', 0, 50000, 'LTD Offset'],
        ['age', 14, 110, 'Age'],
        ['children', 0, 20, 'Children'],
        ['otherDependents', 0, 20, 'Other dependents'],
        ['localTax', 0, 10, 'Local tax %'],
        ['itemSalt', 0, 10000000, 'Property & other state taxes'],
        ['itemMortgage', 0, 10000000, 'Mortgage interest'],
        ['itemCharitable', 0, 10000000, 'Charitable gifts'],
        ['itemOther', 0, 10000000, 'Other itemized']
    ];
    let allValid = true;
    for (const [id, min, max, label] of rules) {
        allValid = validateInput(document.getElementById(id), min, max, label) && allValid;
    }
    return allValid;
}

// ============================================================
// FEATURE: Save/Load Presets
// ============================================================
function collectFormState() {
    const state = {};

    FORM_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) state[id] = el.value;
    });
    CHECKBOX_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) state[id] = el.checked;
    });

    // Budget items (bills, spending, savings)
    state.budgetItems = {};
    ['bills', 'spending', 'savings'].forEach(cat => {
        const items = [];
        const list = document.getElementById(cat + 'List');
        if (list) {
            list.querySelectorAll('.list-item').forEach(item => {
                const inputs = item.querySelectorAll('input');
                items.push({ name: inputs[0] ? inputs[0].value : '', amount: inputs[1] ? inputs[1].value : '' });
            });
        }
        state.budgetItems[cat] = items;
    });

    // Debts
    state.debts = [];
    document.getElementById('debtList').querySelectorAll('.debt-item:not(#debt-header)').forEach(row => {
        const inputs = row.querySelectorAll('input');
        const selects = row.querySelectorAll('select');
        state.debts.push({
            name: inputs[0] ? inputs[0].value : '',
            type: selects[0] ? selects[0].value : 'other',
            balance: inputs[1] ? inputs[1].value : '',
            apr: inputs[2] ? inputs[2].value : '',
            minPay: inputs[3] ? inputs[3].value : '',
            targetDate: inputs[4] ? inputs[4].value : ''
        });
    });

    return state;
}

// Values are only ever assigned with .value / .checked, so shared links can't inject markup.
function applyFormState(state) {
    if (!state || typeof state !== 'object') return;

    FORM_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el && state[id] !== undefined && state[id] !== null) el.value = String(state[id]);
    });
    CHECKBOX_FIELDS.forEach(id => {
        const el = document.getElementById(id);
        if (el && typeof state[id] === 'boolean') el.checked = state[id];
    });

    if (state.taxYear) {
        const raw = parseInt(state.taxYear);
        const range = BudgetEngine.yearRange();
        const y = raw >= range.min && raw <= range.max ? raw : null;
        if (y) {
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
        ['bills', 'spending', 'savings'].forEach(cat => {
            const list = document.getElementById(cat + 'List');
            if (!list) return;
            list.innerHTML = '';
            (state.budgetItems[cat] || []).forEach(item => addItem(cat, String(item.name || ''), String(item.amount || '')));
        });
    }

    if (Array.isArray(state.debts) && state.debts.length > 0) {
        const debtListEl = document.getElementById('debtList');
        debtListEl.innerHTML = '';
        debtCounter = 0;

        state.debts.forEach(debt => {
            addDebt();
            const rows = debtListEl.querySelectorAll('.debt-item:not(#debt-header)');
            const lastRow = rows[rows.length - 1];
            if (lastRow) {
                const inputs = lastRow.querySelectorAll('input');
                const selects = lastRow.querySelectorAll('select');
                if (inputs[0]) inputs[0].value = String(debt.name || '');
                if (selects[0]) selects[0].value = String(debt.type || 'other');
                if (inputs[1]) inputs[1].value = String(debt.balance || '');
                if (inputs[2]) inputs[2].value = String(debt.apr || '');
                if (inputs[3]) inputs[3].value = String(debt.minPay || '');
                if (inputs[4]) inputs[4].value = String(debt.targetDate || '');
            }
        });
    }

    calculate();
}

function savePreset(name) {
    if (!name || !name.trim()) return;
    name = name.trim();
    const presetsRaw = localStorage.getItem('budget-presets');
    const presets = presetsRaw ? JSON.parse(presetsRaw) : {};
    presets[name] = {
        state: collectFormState(),
        savedAt: new Date().toISOString()
    };
    localStorage.setItem('budget-presets', JSON.stringify(presets));
    renderPresetList();
}

function loadPreset(name) {
    const presetsRaw = localStorage.getItem('budget-presets');
    if (!presetsRaw) return;
    const presets = JSON.parse(presetsRaw);
    if (!presets[name]) return;
    applyFormState(presets[name].state);
    togglePresetPanel();
    showToast(`Loaded preset "${name}"`);
}

function deletePreset(name) {
    const presetsRaw = localStorage.getItem('budget-presets');
    if (!presetsRaw) return;
    const presets = JSON.parse(presetsRaw);
    delete presets[name];
    localStorage.setItem('budget-presets', JSON.stringify(presets));
    renderPresetList();
}

function renderPresetList() {
    const listEl = document.getElementById('presetList');
    if (!listEl) return;

    const presetsRaw = localStorage.getItem('budget-presets');
    const presets = presetsRaw ? JSON.parse(presetsRaw) : {};
    const names = Object.keys(presets).sort();

    if (names.length === 0) {
        listEl.innerHTML = '<div class="preset-empty">No saved presets yet. Save your current budget above.</div>';
        return;
    }

    // Names go into data attributes (escaped) and are read back on click, never into inline JS
    listEl.innerHTML = names.map(name => {
        const savedAt = presets[name].savedAt ? new Date(presets[name].savedAt).toLocaleDateString() : '';
        return `
            <div class="preset-item">
                <div>
                    <span class="preset-item-name">${escapeHTML(name)}</span>
                    <span class="preset-item-date">${escapeHTML(savedAt)}</span>
                </div>
                <div class="preset-item-actions">
                    <button data-action="load" data-name="${escapeHTML(name)}">Load</button>
                    <button class="preset-delete" data-action="delete" data-name="${escapeHTML(name)}">Delete</button>
                </div>
            </div>
        `;
    }).join('');
}

function onPresetListClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    event.stopPropagation();
    if (btn.dataset.action === 'load') loadPreset(btn.dataset.name);
    else if (btn.dataset.action === 'delete') deletePreset(btn.dataset.name);
}

function togglePresetPanel() {
    const panel = document.getElementById('presetPanel');
    if (panel) {
        panel.classList.toggle('open');
        if (panel.classList.contains('open')) {
            renderPresetList();
        }
    }
}

function savePresetFromUI() {
    const input = document.getElementById('presetNameInput');
    if (!input || !input.value.trim()) {
        input.focus();
        input.classList.add('input-error');
        setTimeout(() => input.classList.remove('input-error'), 1000);
        return;
    }
    savePreset(input.value);
    showToast(`Saved preset "${input.value.trim()}"`);
    input.value = '';
}

// ============================================================
// FEATURE: Share via URL
// ============================================================
function shareViaURL() {
    try {
        const state = collectFormState();
        const json = JSON.stringify(state);
        const encoded = btoa(unescape(encodeURIComponent(json)));
        window.location.hash = encoded;
        return window.location.href;
    } catch (e) {
        console.error('Error sharing via URL:', e);
        return null;
    }
}

function loadFromURL() {
    try {
        const hash = window.location.hash.slice(1);
        if (!hash || hash.length < 10) return;
        const json = decodeURIComponent(escape(atob(hash)));
        const state = JSON.parse(json);
        if (state && state.annualSalary !== undefined) {
            applyFormState(state);
            showToast('Loaded shared budget configuration');
        }
    } catch (e) {
        // Invalid hash — silently ignore
        console.log('No valid budget state in URL hash');
    }
}

function copyShareLink() {
    const url = shareViaURL();
    if (!url) {
        showToast('Error generating share link');
        return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
            showToast('Share link copied to clipboard!');
        }).catch(() => {
            fallbackCopyToClipboard(url);
        });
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
    try {
        document.execCommand('copy');
        showToast('Share link copied to clipboard!');
    } catch (e) {
        showToast('URL updated — copy it from the address bar');
    }
    document.body.removeChild(ta);
}

// ============================================================
// FEATURE: What-If Scenarios
// ============================================================
function openWhatIf() {
    const modal = document.getElementById('whatIfModal');
    if (!modal) return;

    // Populate Scenario B state dropdown
    const stateSelectB = document.getElementById('wifStateB');
    if (stateSelectB && stateSelectB.options.length === 0) {
        initStateDropdown(stateSelectB, document.getElementById('state').value);
    }

    // Fill Scenario A with current values
    const salary = document.getElementById('annualSalary').value;
    const filing = document.getElementById('filingStatus').value;
    const state = document.getElementById('state').value;
    const contrib = document.getElementById('contrib401k').value || '0';
    const afterTax = document.getElementById('afterTax401k').value || '0';
    const hsa = document.getElementById('hsaPerPaycheck').value || '0';
    const espp = document.getElementById('espp').value || '0';

    document.getElementById('wifSalaryA').value = salary;
    document.getElementById('wif401kA').value = contrib + '%';
    document.getElementById('wifAfterTaxA').value = afterTax + '%';
    const filingLabels = { single: 'Single', married_jointly: 'Married Jointly', married_separately: 'Married Separately', head_of_household: 'Head of Household' };
    document.getElementById('wifFilingA').value = filingLabels[filing] || filing;
    document.getElementById('wifStateA').value = TAX_DATA.STATES.list[state]?.name || state;
    document.getElementById('wifHsaA').value = hsa;
    document.getElementById('wifEsppA').value = espp + '%';

    // Pre-fill Scenario B with same values for easy editing
    document.getElementById('wifSalaryB').value = salary;
    document.getElementById('wif401kB').value = contrib;
    document.getElementById('wifAfterTaxB').value = afterTax;
    document.getElementById('wifFilingB').value = filing;
    document.getElementById('wifStateB').value = state;
    document.getElementById('wifHsaB').value = hsa;
    document.getElementById('wifEsppB').value = espp;

    // Clear previous results
    document.getElementById('whatIfResults').innerHTML = '';

    modal.classList.add('open');
}

function closeWhatIf() {
    const modal = document.getElementById('whatIfModal');
    if (modal) modal.classList.remove('open');
}

// Runs the shared engine with the current form plus the scenario's overrides
function computeScenarioResults(salary, contrib401kPct, afterTax401kPct, filingStatus, stateCode, hsaPP, esppPct) {
    const plan = BudgetEngine.computePlan(readInputs({
        salary, deferralPct: contrib401kPct, afterTaxPct: afterTax401kPct, filingStatus, state: stateCode,
        hsaPerPaycheck: hsaPP, esppPct
    }));
    const T = plan.totals;
    return {
        annualTakeHome: plan.cash.annualTakeHome,
        takeHomePP: plan.summary.averageTakeHome,
        totalTaxAnnual: plan.liability.total,
        totalTaxPP: plan.liability.total / plan.payFrequency,
        totalSavings: T.deferralRegular + T.catchUp + T.match + T.afterTax + T.hsaEmployee + T.hsaEmployer + T.espp,
        effectiveRate: plan.liability.effectiveRate * 100
    };
}

function runWhatIfComparison() {
    // Scenario A: current values
    const salaryA = parseCurrency(document.getElementById('annualSalary').value);
    const contribA = parseFloat(document.getElementById('contrib401k').value) || 0;
    const afterTaxA = parseFloat(document.getElementById('afterTax401k').value) || 0;
    const filingA = document.getElementById('filingStatus').value;
    const stateA = document.getElementById('state').value;
    const hsaA = parseCurrency(document.getElementById('hsaPerPaycheck').value);
    const esppA = parseFloat(document.getElementById('espp').value) || 0;

    // Scenario B: from modal
    const salaryB = parseCurrency(document.getElementById('wifSalaryB').value);
    const contribB = parseFloat(document.getElementById('wif401kB').value) || 0;
    const afterTaxB = parseFloat(document.getElementById('wifAfterTaxB').value) || 0;
    const filingB = document.getElementById('wifFilingB').value;
    const stateB = document.getElementById('wifStateB').value;
    const hsaB = parseCurrency(document.getElementById('wifHsaB').value);
    const esppB = parseFloat(document.getElementById('wifEsppB').value) || 0;

    const a = computeScenarioResults(salaryA, contribA, afterTaxA, filingA, stateA, hsaA, esppA);
    const b = computeScenarioResults(salaryB, contribB, afterTaxB, filingB, stateB, hsaB, esppB);

    function diffClass(val) { return val > 0 ? 'positive' : val < 0 ? 'negative' : ''; }
    function diffStr(val) { return val > 0 ? '+' + fmt(val) : val < 0 ? fmt(val) : '—'; }
    function diffPctStr(val) { return val > 0 ? '+' + val.toFixed(1) + '%' : val < 0 ? val.toFixed(1) + '%' : '—'; }

    const thDiff = b.annualTakeHome - a.annualTakeHome;
    const taxDiff = b.totalTaxAnnual - a.totalTaxAnnual;
    const savDiff = b.totalSavings - a.totalSavings;
    const rateDiff = b.effectiveRate - a.effectiveRate;
    const ppDiff = b.takeHomePP - a.takeHomePP;

    document.getElementById('whatIfResults').innerHTML = `
        <div class="whatif-results">
            <div class="whatif-result-card">
                <div class="wr-label">Annual Take-Home</div>
                <div class="wr-value" style="color: var(--accent-light);">
                    ${fmt(a.annualTakeHome)} → ${fmt(b.annualTakeHome)}
                </div>
                <div class="wr-diff ${diffClass(thDiff)}">${diffStr(thDiff)}/year</div>
            </div>
            <div class="whatif-result-card">
                <div class="wr-label">Take-Home Per Paycheck</div>
                <div class="wr-value" style="color: var(--text);">
                    ${fmt(a.takeHomePP)} → ${fmt(b.takeHomePP)}
                </div>
                <div class="wr-diff ${diffClass(ppDiff)}">${diffStr(ppDiff)}/paycheck</div>
            </div>
            <div class="whatif-result-card">
                <div class="wr-label">Total Annual Taxes</div>
                <div class="wr-value" style="color: var(--red);">
                    ${fmt(a.totalTaxAnnual)} → ${fmt(b.totalTaxAnnual)}
                </div>
                <div class="wr-diff ${diffClass(-taxDiff)}">${diffStr(taxDiff)}/year</div>
            </div>
            <div class="whatif-result-card">
                <div class="wr-label">Effective Tax Rate</div>
                <div class="wr-value" style="color: var(--orange);">
                    ${a.effectiveRate.toFixed(1)}% → ${b.effectiveRate.toFixed(1)}%
                </div>
                <div class="wr-diff ${diffClass(-rateDiff)}">${diffPctStr(rateDiff)}</div>
            </div>
            <div class="whatif-result-card">
                <div class="wr-label">Total Retirement + Savings</div>
                <div class="wr-value" style="color: var(--green);">
                    ${fmt(a.totalSavings)} → ${fmt(b.totalSavings)}
                </div>
                <div class="wr-diff ${diffClass(savDiff)}">${diffStr(savDiff)}/year</div>
            </div>
            <div class="whatif-result-card">
                <div class="wr-label">Monthly Take-Home</div>
                <div class="wr-value" style="color: var(--blue);">
                    ${fmt(a.annualTakeHome / 12)} → ${fmt(b.annualTakeHome / 12)}
                </div>
                <div class="wr-diff ${diffClass(thDiff / 12)}">${diffStr(thDiff / 12)}/month</div>
            </div>
        </div>
    `;
}

// ============================================================
// FEATURE: Print-Friendly View
// ============================================================
function printBudget() {
    window.print();
}
// ============================================================
// FEATURE: Toast Notification Helper
// ============================================================
function showToast(message, duration) {
    duration = duration || 3000;
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, duration);
}

// ============================================================
// Init (runs after every script has loaded)
// ============================================================
function init() {
    loadTheme();
    initStateDropdown();
    initYearDropdown();
    initBudgetItems();
    document.getElementById('presetList').addEventListener('click', onPresetListClick);
    calculate();
    loadFromURL();
    renderPresetList();
}

init();
