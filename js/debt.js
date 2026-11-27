// ============================================================
// Debt Payoff Planner
// ============================================================
let debtCounter = 0;

function addDebt() {
    const list = document.getElementById('debtList');
    const id = `debt-${++debtCounter}`;
    const div = document.createElement('div');
    div.className = 'debt-item';
    div.id = id;
    div.innerHTML = `
        <input type="text" placeholder="Name" oninput="analyzeDebt();" />
        <select onchange="analyzeDebt();" style="padding:0.5rem;">
            <option value="credit_card">Credit Card</option>
            <option value="student_loan">Student Loan</option>
            <option value="car_loan">Car Loan</option>
            <option value="personal_loan">Personal Loan</option>
            <option value="legal_fees">Legal Fees</option>
            <option value="medical">Medical</option>
            <option value="other">Other</option>
        </select>
        <input type="text" placeholder="Balance" oninput="handleCurrencyInput(this); analyzeDebt();" />
        <input type="text" placeholder="APR %" oninput="analyzeDebt();" />
        <input type="text" placeholder="Min Pay" oninput="handleCurrencyInput(this); analyzeDebt();" />
        <input type="month" onchange="analyzeDebt();" title="Target payoff date" />
        <button class="btn-remove" onclick="document.getElementById('${id}').remove(); analyzeDebt();" title="Remove">×</button>
    `;
    list.appendChild(div);

    if (debtCounter === 1) {
        const header = document.createElement('div');
        header.className = 'debt-item';
        header.id = 'debt-header';
        header.style.cssText = 'font-size:0.7rem; color:var(--text-dim); text-transform:uppercase; letter-spacing:0.5px; font-weight:600;';
        header.innerHTML = '<span>Name</span><span>Type</span><span>Balance</span><span>APR %</span><span>Min Pay</span><span>Pay Off By</span><span></span>';
        list.insertBefore(header, list.firstChild);
    }
    if (typeof scheduleAutosave === 'function') scheduleAutosave();
}

function getDebts() {
    const debts = [];
    document.getElementById('debtList').querySelectorAll('.debt-item:not(#debt-header)').forEach(row => {
        const inputs = row.querySelectorAll('input');
        const selects = row.querySelectorAll('select');
        const name = inputs[0].value || 'Unnamed';
        const type = selects[0]?.value || 'other';
        const balance = parseCurrency(inputs[1].value);
        const rate = parseFloat(inputs[2].value) || 0;
        const minPay = parseCurrency(inputs[3].value);
        const targetDate = inputs[4]?.value || '';
        let targetMonths = null;
        if (targetDate) {
            const [ty, tm] = targetDate.split('-').map(Number);
            const now = new Date();
            targetMonths = (ty - now.getFullYear()) * 12 + (tm - (now.getMonth() + 1));
            if (targetMonths < 1) targetMonths = 1;
        }
        if (balance > 0) debts.push({ name, type, balance, rate: rate / 100, minPay, targetDate, targetMonths });
    });
    return debts;
}

function analyzeDebt() {
    if (typeof scheduleAutosave === 'function') scheduleAutosave();
    const debts = getDebts();
    const el = document.getElementById('debtAnalysis');

    if (debts.length === 0) {
        el.innerHTML = '<div class="empty-note">Add a debt with a balance to see your payoff plan.</div>';
        return;
    }

    // Annual surplus comes from the shared engine result (same numbers as the cash flow card)
    const plan = currentPlan;
    if (!plan || plan.inputs.salary <= 0) {
        el.innerHTML = '<p style="color:var(--text-dim); font-size:0.85rem;">Enter your salary above to see payoff analysis.</p>';
        return;
    }

    const annualTH = plan.cash.annualTakeHome;
    const annualExpenses = plan.cash.annualExpenses;
    const annualSurplus = plan.cash.annualSurplus;
    const monthlySurplus = annualSurplus / 12;

    const totalDebt = debts.reduce((s, d) => s + d.balance, 0);
    const totalMinPayments = debts.reduce((s, d) => s + d.minPay, 0);

    // Simulate payoff with a given strategy
    function simulatePayoff(debtsIn, extraMonthly, strategy) {
        let remaining = debtsIn.map(d => ({ ...d, bal: d.balance }));
        let months = 0;
        let totalInterest = 0;
        const maxMonths = 360;

        // Sort by strategy
        if (strategy === 'avalanche') remaining.sort((a, b) => b.rate - a.rate);
        else remaining.sort((a, b) => a.bal - b.bal);

        const order = remaining.map(d => d.name);

        while (remaining.length > 0 && months < maxMonths) {
            months++;
            let extra = extraMonthly;

            // Apply interest
            remaining.forEach(d => {
                const interest = d.bal * (d.rate / 12);
                d.bal += interest;
                totalInterest += interest;
            });

            // Pay minimums first
            remaining.forEach(d => {
                const pay = Math.min(d.minPay, d.bal);
                d.bal -= pay;
            });

            // Apply extra to target debt
            for (let i = 0; i < remaining.length && extra > 0; i++) {
                const pay = Math.min(extra, remaining[i].bal);
                remaining[i].bal -= pay;
                extra -= pay;
            }

            remaining = remaining.filter(d => d.bal > 0.01);
        }

        return { months, totalInterest, order };
    }

    if (monthlySurplus <= 0) {
        el.innerHTML = `
            <div style="background: rgba(225,112,85,0.15); color: var(--red); padding: 1rem; border-radius: 10px; font-size: 0.85rem;">
                ⚠️ <strong>No surplus available for debt payoff.</strong> Your annual expenses (${fmt(annualExpenses)}) exceed your blended take-home (${fmt(annualTH)}). 
                Reduce expenses by ${fmt(Math.abs(annualSurplus))}/year to free up debt payment capacity.
            </div>
        `;
        return;
    }

    const avalanche = simulatePayoff(debts, monthlySurplus, 'avalanche');
    const snowball = simulatePayoff(debts, monthlySurplus, 'snowball');
    const minOnly = simulatePayoff(debts, 0, 'avalanche');

    function monthsToYM(m) {
        const y = Math.floor(m / 12);
        const mo = m % 12;
        return y > 0 ? `${y}y ${mo}m` : `${mo} months`;
    }

    // Calculate required monthly payment for each debt with a target date
    function calcRequiredPayment(balance, rate, months) {
        if (months <= 0) return balance;
        if (rate === 0) return balance / months;
        const r = rate / 12;
        return balance * (r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    }

    const targetPlans = debts.filter(d => d.targetMonths).map(d => {
        const reqPay = calcRequiredPayment(d.balance, d.rate, d.targetMonths);
        const totalPaid = reqPay * d.targetMonths;
        const totalInterest = totalPaid - d.balance;
        const feasible = reqPay <= monthlySurplus;
        return { ...d, reqPay, totalPaid, totalInterest, feasible };
    });

    const totalReqForTargets = targetPlans.reduce((s, p) => s + p.reqPay, 0);

    // Build per-debt payment plan HTML
    const planHTML = targetPlans.length > 0 ? `
        <div style="margin-top: 1.25rem;">
            <h3 style="font-size: 0.95rem; color: var(--text-dim); margin-bottom: 0.75rem;">📅 Target Payoff Plans</h3>
            ${targetPlans.map(p => `
                <div class="debt-strategy" style="border-left: 4px solid ${p.feasible ? 'var(--green)' : 'var(--red)'}; margin-bottom: 0.5rem;">
                    <div class="ds-title">${escapeHTML(p.name)} <span style="color:var(--text-dim); font-weight:400;">· ${escapeHTML(p.type.replace(/_/g, ' '))} · Pay off by ${escapeHTML(p.targetDate)}</span></div>
                    <div class="ds-row"><span class="ds-label">Balance</span><span class="ds-value">${fmt(p.balance)}</span></div>
                    <div class="ds-row"><span class="ds-label">APR</span><span class="ds-value">${(p.rate * 100).toFixed(1)}%</span></div>
                    <div class="ds-row"><span class="ds-label">Required Monthly Payment</span><span class="ds-value" style="color: ${p.feasible ? 'var(--green)' : 'var(--red)'};">${fmt(p.reqPay)}/mo</span></div>
                    <div class="ds-row"><span class="ds-label">Total Interest</span><span class="ds-value negative">${fmt(p.totalInterest)}</span></div>
                    <div class="ds-row"><span class="ds-label">Total Paid</span><span class="ds-value">${fmt(p.totalPaid)}</span></div>
                    <div class="ds-row"><span class="ds-label">Timeline</span><span class="ds-value">${monthsToYM(p.targetMonths)}</span></div>
                    ${!p.feasible ? '<div style="color:var(--red); font-size:0.8rem; margin-top:0.4rem;">⚠️ Required payment exceeds your monthly surplus</div>' : '<div style="color:var(--green); font-size:0.8rem; margin-top:0.4rem;">✅ Feasible within your surplus</div>'}
                </div>
            `).join('')}
            <div class="summary-grid" style="margin-top: 0.5rem;">
                <div class="summary-stat">
                    <div class="label">Total Required for Targets</div>
                    <div class="value ${totalReqForTargets <= monthlySurplus ? 'positive' : 'negative'}">${fmt(totalReqForTargets)}/mo</div>
                    <div class="sub">${totalReqForTargets <= monthlySurplus ? 'Fits within your surplus ✓' : 'Exceeds surplus by ' + fmt(totalReqForTargets - monthlySurplus) + '/mo ⚠️'}</div>
                </div>
                <div class="summary-stat">
                    <div class="label">Surplus After Targets</div>
                    <div class="value ${monthlySurplus - totalReqForTargets >= 0 ? 'positive' : 'negative'}">${fmt(monthlySurplus - totalReqForTargets)}/mo</div>
                </div>
            </div>
        </div>
    ` : '';

    el.innerHTML = `
        <div class="summary-grid" style="margin-bottom: 1rem;">
            <div class="summary-stat">
                <div class="label">Total Debt</div>
                <div class="value negative">${fmt(totalDebt)}</div>
            </div>
            <div class="summary-stat">
                <div class="label">Monthly Surplus</div>
                <div class="value positive">${fmt(monthlySurplus)}</div>
                <div class="sub">From annual cash flow</div>
            </div>
            <div class="summary-stat">
                <div class="label">Min Payments</div>
                <div class="value" style="color: var(--orange);">${fmt(totalMinPayments)}/mo</div>
            </div>
            <div class="summary-stat">
                <div class="label">Available for Debt</div>
                <div class="value" style="color: var(--accent-light);">${fmt(monthlySurplus)}/mo</div>
                <div class="sub">Surplus applied to debt</div>
            </div>
        </div>

        ${planHTML}

        <h3 style="font-size: 0.95rem; color: var(--text-dim); margin: 1.25rem 0 0.75rem;">🔄 Strategy Comparison (using full surplus)</h3>
        <div class="grid-2">
            <div class="debt-strategy" style="border-left: 4px solid var(--green);">
                <div class="ds-title" style="color: var(--green);">🏔️ Avalanche (Highest Interest First)</div>
                <div class="ds-row"><span class="ds-label">Payoff Time</span><span class="ds-value">${monthsToYM(avalanche.months)}</span></div>
                <div class="ds-row"><span class="ds-label">Total Interest Paid</span><span class="ds-value negative">${fmt(avalanche.totalInterest)}</span></div>
                <div class="ds-row"><span class="ds-label">Interest Saved vs Min-Only</span><span class="ds-value positive">${fmt(minOnly.totalInterest - avalanche.totalInterest)}</span></div>
                <div class="debt-order-list">
                    <div style="font-size:0.75rem; color:var(--text-dim); margin-bottom:0.25rem;">Payment order:</div>
                    ${avalanche.order.map((n, i) => `<div class="debt-order-item"><span class="debt-order-num">${i + 1}</span>${escapeHTML(n)}</div>`).join('')}
                </div>
            </div>

            <div class="debt-strategy" style="border-left: 4px solid var(--blue);">
                <div class="ds-title" style="color: var(--blue);">⛄ Snowball (Smallest Balance First)</div>
                <div class="ds-row"><span class="ds-label">Payoff Time</span><span class="ds-value">${monthsToYM(snowball.months)}</span></div>
                <div class="ds-row"><span class="ds-label">Total Interest Paid</span><span class="ds-value negative">${fmt(snowball.totalInterest)}</span></div>
                <div class="ds-row"><span class="ds-label">Interest Saved vs Min-Only</span><span class="ds-value positive">${fmt(minOnly.totalInterest - snowball.totalInterest)}</span></div>
                <div class="debt-order-list">
                    <div style="font-size:0.75rem; color:var(--text-dim); margin-bottom:0.25rem;">Payment order:</div>
                    ${snowball.order.map((n, i) => `<div class="debt-order-item"><span class="debt-order-num">${i + 1}</span>${escapeHTML(n)}</div>`).join('')}
                </div>
            </div>
        </div>

        <div style="background: var(--surface2); border-radius: 10px; padding: 1rem; margin-top: 0.75rem; font-size: 0.82rem; color: var(--text-dim);">
            💡 <strong>Minimum payments only:</strong> ${monthsToYM(minOnly.months)} · ${fmt(minOnly.totalInterest)} in interest.
            By applying your ${fmt(monthlySurplus)}/mo surplus, you save <strong style="color:var(--green);">${fmt(minOnly.totalInterest - avalanche.totalInterest)}</strong> in interest (avalanche) and pay off 
            <strong style="color:var(--green);">${monthsToYM(minOnly.months - avalanche.months)}</strong> faster.
        </div>
    `;
}
