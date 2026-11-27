// ============================================================
// Export to Excel (ExcelJS — with full styling)
// ============================================================
async function exportToExcel() {
    const statusEl = document.getElementById('exportStatus');
    const sheetName = document.getElementById('sheetName').value.trim() || ('Budget ' + new Date().toLocaleDateString());
    const fileInput = document.getElementById('excelUpload');

    if (typeof ExcelJS === 'undefined') {
        statusEl.innerHTML = '<span style="color:var(--red);">⚠️ ExcelJS library not loaded. Check internet connection.</span>';
        return;
    }
    statusEl.textContent = 'Generating...';

    try {
        let wb;
        if (fileInput.files.length > 0) {
            const data = await fileInput.files[0].arrayBuffer();
            wb = new ExcelJS.Workbook();
            await wb.xlsx.load(data);
        } else {
            wb = new ExcelJS.Workbook();
        }

        // Gather values from the shared engine result
        const plan = calculate();
        const inp = plan.inputs;
        const paychecks = plan.payFrequency;
        const perMonth = paychecks / 12;
        const salary = plan.totals.salary;
        const p0 = plan.summary.first;
        const gross = p0.gross;
        const T = plan.totals;
        const lim = plan.limits;
        const M = plan.milestones;
        const stateName = plan.state.name;

        function getItems(cat) {
            const items = [];
            document.getElementById(cat + 'List').querySelectorAll('.list-item').forEach(row => {
                const inputs = row.querySelectorAll('input');
                const name = inputs[0].value || '';
                const amt = parseCurrency(inputs[1].value);
                if (name || amt > 0) items.push([name, amt]);
            });
            return items;
        }
        const bills = getItems('bills');
        const spending = getItems('spending');
        const savings = getItems('savings');
        const giving = getItems('giving');
        const R = (n) => parseFloat(n.toFixed(2));

        // ===== Styles =====
        const purple = { argb: 'FF6C5CE7' };
        const darkBg = { argb: 'FF1a1d27' };
        const surfaceBg = { argb: 'FF232735' };
        const greenBg = { argb: 'FF00B894' };
        const redBg = { argb: 'FFE17055' };
        const orangeBg = { argb: 'FFFDCB6E' };
        const blueBg = { argb: 'FF74B9FF' };
        const accentBg = { argb: 'FF6C5CE7' };
        const white = { argb: 'FFFFFFFF' };
        const lightGray = { argb: 'FFF5F5F5' };
        const medGray = { argb: 'FFE0E0E0' };
        const darkText = { argb: 'FF2D3436' };
        const dimText = { argb: 'FF636E72' };

        const CF = '"$"#,##0.00';
        const PF = '0.0%';
        const thinBorder = { style: 'thin', color: { argb: 'FFD0D0D0' } };
        const borders = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };

        const ws = wb.addWorksheet(getUniqueName(wb, sanitizeSheetName(sheetName)));

        // Column widths
        ws.columns = [
            { width: 28 }, // A
            { width: 16 }, // B: Amount
            { width: 16 }, // C: Running Semi-Monthly
            { width: 16 }, // D: Running Monthly
            { width: 3 },  // E: spacer
            { width: 28 }, // F
            { width: 16 }, // G
            { width: 14 }, // H
            { width: 14 }, // I
        ];

        // ===== TITLE ROW =====
        ws.mergeCells('A1:D1');
        const titleCell = ws.getCell('A1');
        titleCell.value = '💰 Budget — ' + sheetName;
        titleCell.font = { bold: true, size: 16, color: white };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: accentBg };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
        ws.getRow(1).height = 36;

        ws.mergeCells('F1:I1');
        const titleCell2 = ws.getCell('F1');
        titleCell2.value = '📊 Contribution Tracker';
        titleCell2.font = { bold: true, size: 16, color: white };
        titleCell2.fill = { type: 'pattern', pattern: 'solid', fgColor: accentBg };
        titleCell2.alignment = { horizontal: 'center', vertical: 'middle' };

        // ===== Helper functions =====
        function sectionHeader(row, startCol, endCol, text, color) {
            ws.mergeCells(row, startCol, row, endCol);
            const cell = ws.getCell(row, startCol);
            cell.value = text;
            cell.font = { bold: true, size: 11, color: white };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: color };
            cell.alignment = { horizontal: 'left', vertical: 'middle' };
            ws.getRow(row).height = 24;
            for (let c = startCol; c <= endCol; c++) {
                ws.getCell(row, c).fill = { type: 'pattern', pattern: 'solid', fgColor: color };
            }
        }

        function colHeaders(row, headers, cols) {
            headers.forEach((h, i) => {
                const cell = ws.getCell(row, cols[i]);
                cell.value = h;
                cell.font = { bold: true, size: 10, color: dimText };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
                cell.border = borders;
                cell.alignment = { horizontal: i === 0 ? 'left' : 'right' };
            });
            ws.getRow(row).height = 20;
        }

        function dataRow(row, label, amount, running, monthly, opts) {
            opts = opts || {};
            const stripe = row % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
            const cellA = ws.getCell(row, 1);
            cellA.value = label;
            cellA.font = opts.bold ? { bold: true, size: 10.5 } : { size: 10.5 };
            cellA.fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            cellA.border = borders;

            if (amount !== null && amount !== undefined) {
                const cellB = ws.getCell(row, 2);
                cellB.value = R(amount);
                cellB.numFmt = CF;
                cellB.font = { size: 10.5, color: opts.negative ? { argb: 'FFE17055' } : darkText };
                cellB.fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                cellB.border = borders;
                cellB.alignment = { horizontal: 'right' };
            }

            if (running !== null && running !== undefined) {
                const cellC = ws.getCell(row, 3);
                cellC.value = R(running);
                cellC.numFmt = CF;
                cellC.font = { size: 10.5, color: running < 0 ? { argb: 'FFE17055' } : darkText };
                cellC.fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                cellC.border = borders;
                cellC.alignment = { horizontal: 'right' };
            }

            if (monthly !== null && monthly !== undefined) {
                const cellD = ws.getCell(row, 4);
                cellD.value = R(monthly);
                cellD.numFmt = CF;
                cellD.font = { size: 10.5, color: monthly < 0 ? { argb: 'FFE17055' } : darkText };
                cellD.fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                cellD.border = borders;
                cellD.alignment = { horizontal: 'right' };
            }
        }

        // ===== LEFT SIDE: First-paycheck waterfall =====
        let r = 3;
        sectionHeader(r, 1, 4, '💵 INCOME — first paycheck of ' + plan.year, greenBg);
        r++;
        colHeaders(r, ['', 'Amount', 'Per Paycheck', 'Monthly'], [1, 2, 3, 4]);
        r++;
        let bal = gross;
        dataRow(r, 'Gross Pay (' + fmt(salary) + '/year)', gross, gross, gross * perMonth, { bold: true });

        function waterfall(title, color, items, totalLabel, negative) {
            r += 2;
            sectionHeader(r, 1, 4, title, color);
            r++;
            colHeaders(r, ['', 'Amount', 'Remaining', 'Monthly'], [1, 2, 3, 4]);
            r++;
            let sum = 0;
            items.filter(([, amt, always]) => always || amt > 0).forEach(([name, amt]) => {
                bal -= amt;
                sum += amt;
                dataRow(r++, name, amt, bal, bal * perMonth, { negative });
            });
            dataRow(r, totalLabel, sum, bal, bal * perMonth, { bold: true });
        }

        waterfall('🏦 PRE-TAX DEDUCTIONS', { argb: 'FF00B894' }, [
            ['401(k) Pre-Tax (' + inp.deferralPct + '%)', p0.preTax401k, true],
            ['HSA', p0.hsa, true],
            ['Health FSA', p0.healthFsa],
            ['Dependent Care FSA', p0.dcfsa],
            ['Health Insurance Premiums', p0.healthPremiums],
            ['Other Pre-Tax (no FICA)', p0.customSection125],
            ['Other Pre-Tax', p0.customPreTax]
        ], 'Total Pre-Tax');

        waterfall('📊 TAXES', redBg, [
            ['Federal Income Tax', p0.fedWithholding, true],
            ['Social Security (6.2%)', p0.ss, true],
            ['Medicare (1.45%' + (p0.addlMedicare > 0 ? ' + 0.9%' : '') + ')', p0.medicare + p0.addlMedicare, true],
            ['State Tax (' + stateName + ')', p0.stateWithholding],
            ['Local Tax', p0.localWithholding]
        ].concat(plan.programs.map(pr => [pr.label, p0.programs[pr.id] || 0])), 'Total Taxes', true);

        waterfall('📦 POST-TAX DEDUCTIONS', orangeBg, [
            ['Roth 401(k)', p0.roth401k],
            ['After-Tax 401(k) (' + inp.afterTaxPct + '%)', p0.afterTax, true],
            ['ESPP (' + inp.esppPct + '%)', p0.espp, true],
            ['Other After-Tax', p0.customPostTax],
            ['Payroll Giving', p0.charity]
        ], 'Total Post-Tax');

        // NET INCOME
        r += 2;
        sectionHeader(r, 1, 4, '💰 NET TAKE-HOME', accentBg);
        r++;
        const netCell = ws.getCell(r, 1);
        netCell.value = 'Take-Home Pay';
        netCell.font = { bold: true, size: 12 };
        netCell.border = borders;
        [3, 4].forEach(c => {
            const cell = ws.getCell(r, c);
            cell.value = R(c === 3 ? bal : bal * perMonth);
            cell.numFmt = CF;
            cell.font = { bold: true, size: 12, color: bal >= 0 ? { argb: 'FF00B894' } : { argb: 'FFE17055' } };
            cell.border = borders;
            cell.alignment = { horizontal: 'right' };
        });
        ws.getRow(r).height = 28;
        r++;
        ws.getCell(r, 1).value = 'Paychecks change during the year (401(k) max-out, Social Security cap) — see the Paychecks sheet.';
        ws.getCell(r, 1).font = { size: 9, italic: true, color: dimText };

        // Budget: Bills
        r += 2;
        sectionHeader(r, 1, 2, '🏠 BILLS', blueBg);
        r++; colHeaders(r, ['', 'Amount'], [1, 2]); r++;
        bills.forEach(([name, amt]) => {
            if (name) dataRow(r++, name, amt, null, null);
        });
        const billsT = bills.reduce((s, [, a]) => s + a, 0);
        dataRow(r, 'Total Bills', billsT, null, null, { bold: true });

        // Budget: Spending
        r += 2;
        sectionHeader(r, 1, 2, '🛒 SPENDING', { argb: 'FF00B894' });
        r++; colHeaders(r, ['', 'Amount'], [1, 2]); r++;
        spending.forEach(([name, amt]) => {
            if (name) dataRow(r++, name, amt, null, null);
        });
        const spendT = spending.reduce((s, [, a]) => s + a, 0);
        dataRow(r, 'Total Spending', spendT, null, null, { bold: true });

        // Budget: Savings
        r += 2;
        sectionHeader(r, 1, 2, '📈 SAVINGS', { argb: 'FFA29BFE' });
        r++; colHeaders(r, ['', 'Amount'], [1, 2]); r++;
        savings.forEach(([name, amt]) => {
            if (name) dataRow(r++, name, amt, null, null);
        });
        const savT = savings.reduce((s, [, a]) => s + a, 0);
        dataRow(r, 'Total Savings', savT, null, null, { bold: true });

        // Budget: Giving
        r += 2;
        sectionHeader(r, 1, 2, '💛 GIVING', { argb: 'FFF59E0B' });
        r++; colHeaders(r, ['', 'Amount'], [1, 2]); r++;
        giving.forEach(([name, amt]) => {
            if (name) dataRow(r++, name, amt, null, null);
        });
        const giveT = giving.reduce((s, [, a]) => s + a, 0);
        dataRow(r, 'Total Giving', giveT, null, null, { bold: true });

        // Total monthly expenses
        r += 2;
        const totalExpenses = billsT + spendT + savT + giveT;
        dataRow(r, 'Total Monthly Budget', totalExpenses, null, null, { bold: true });

        // ===== RIGHT SIDE: Contribution Tracker (F-I) =====
        const cr = 3;
        sectionHeader(cr, 6, 9, '🚀 401(k) & HSA Limits (' + plan.year + ')', accentBg);

        const trHdr = cr + 1;
        colHeaders(trHdr, ['', 'Your Annual', 'Limit', 'Remaining'], [6, 7, 8, 9]);

        function trackerRow(row, label, yours, limit) {
            const stripe = row % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
            const rem = Math.max(0, limit - yours);
            const pct = limit > 0 ? yours / limit : 0;
            ws.getCell(row, 6).value = label;
            ws.getCell(row, 6).font = { size: 10.5 };
            ws.getCell(row, 6).border = borders;
            ws.getCell(row, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };

            ws.getCell(row, 7).value = R(yours);
            ws.getCell(row, 7).numFmt = CF;
            ws.getCell(row, 7).border = borders;
            ws.getCell(row, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            ws.getCell(row, 7).alignment = { horizontal: 'right' };

            ws.getCell(row, 8).value = R(limit);
            ws.getCell(row, 8).numFmt = CF;
            ws.getCell(row, 8).border = borders;
            ws.getCell(row, 8).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            ws.getCell(row, 8).alignment = { horizontal: 'right' };

            ws.getCell(row, 9).value = R(rem);
            ws.getCell(row, 9).numFmt = CF;
            ws.getCell(row, 9).font = { size: 10.5, color: rem === 0 ? { argb: 'FF00B894' } : darkText };
            ws.getCell(row, 9).border = borders;
            ws.getCell(row, 9).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            ws.getCell(row, 9).alignment = { horizontal: 'right' };
        }

        let tr = trHdr + 1;
        trackerRow(tr++, 'Employee ' + (inp.deferralType === 'roth' ? 'Roth' : 'Pre-Tax') + ' (' + inp.deferralPct + '%)', T.deferralRegular, lim.deferral);
        if (lim.catchUp > 0) trackerRow(tr++, 'Catch-Up (50+)' + (lim.rothCatchUpRequired ? ' — Roth' : ''), T.catchUp, lim.catchUp);
        trackerRow(tr++, 'Employer Match (' + inp.matchPct + '% of yours)', T.match, T.match);
        if (T.employerContrib > 0) trackerRow(tr++, 'Employer Contribution (' + inp.employerContribPct + '%)', T.employerContrib, T.employerContrib);
        trackerRow(tr++, 'After-Tax (' + inp.afterTaxPct + '%)', T.afterTax, Math.max(T.afterTax, lim.total415 - T.deferralRegular - T.match - T.employerContrib));
        trackerRow(tr++, 'Total 415(c)', T.total415, lim.total415);
        tr++;
        trackerRow(tr++, 'HSA (You + Employer)', T.hsaEmployee + T.hsaEmployer, lim.hsa);
        if (T.healthFsa > 0) trackerRow(tr++, 'Health FSA', T.healthFsa, lim.healthFsa);
        if (T.dcfsa > 0) trackerRow(tr++, 'Dependent Care FSA', T.dcfsa, lim.dependentCare);
        trackerRow(tr++, 'ESPP (' + inp.esppPct + '%)', T.espp, lim.esppCap);

        // Front-load timeline
        tr += 2;
        sectionHeader(tr, 6, 9, '⏱️ Front-Load Timeline', { argb: 'FF636E72' });
        tr++;
        colHeaders(tr, ['Milestone', 'Paycheck #', 'Date', ''], [6, 7, 8, 9]);
        tr++;

        function timelineRow(row, label, milestone) {
            ws.getCell(row, 6).value = label;
            ws.getCell(row, 6).font = { size: 10.5 };
            ws.getCell(row, 6).border = borders;
            ws.getCell(row, 7).border = borders;
            ws.getCell(row, 7).alignment = { horizontal: 'right' };
            if (milestone) {
                ws.getCell(row, 7).value = milestone.n;
                ws.getCell(row, 8).value = milestone.label;
                ws.getCell(row, 8).border = borders;
                ws.getCell(row, 8).font = { size: 10.5, color: { argb: 'FF00B894' } };
            } else {
                ws.getCell(row, 7).value = 'N/A';
                ws.getCell(row, 7).font = { color: dimText };
            }
        }

        timelineRow(tr++, 'Employee Max (' + fmt(lim.deferral) + ')', M.deferralMaxed);
        if (lim.catchUp > 0) timelineRow(tr++, 'Catch-Up Max (' + fmt(lim.catchUp) + ')', M.catchUpMaxed);
        timelineRow(tr++, 'Match Stops (tied to your contribution)', M.deferralMaxed);
        if (inp.afterTaxPct > 0) timelineRow(tr++, 'After-Tax Stops', M.afterTaxStopped);
        timelineRow(tr++, 'Total 415(c) Max (' + fmt(lim.total415) + ')', M.total415Maxed);
        if (inp.hsaPerPaycheck > 0) timelineRow(tr++, 'HSA Max (' + fmt(lim.hsa) + ')', M.hsaMaxed);
        timelineRow(tr++, 'Social Security Wage Base (' + fmt(lim.ssWageBase) + ')', M.ssCapped);

        // ===== Employer info row =====
        tr += 2;
        sectionHeader(tr, 6, 9, '🏢 Employer Contributions', { argb: 'FF74B9FF' });
        tr++;
        const empInfos = [
            ['401(k) Match (' + inp.matchPct + '% of yours)', p0.match, T.match],
            ['HSA Employer (Jan + Jul)', T.hsaEmployer / paychecks, T.hsaEmployer],
        ];
        colHeaders(tr, ['', 'Per Paycheck', 'Annual', ''], [6, 7, 8, 9]);
        tr++;
        empInfos.forEach(([label, pp, ann]) => {
            ws.getCell(tr, 6).value = label;
            ws.getCell(tr, 6).font = { size: 10.5 };
            ws.getCell(tr, 6).border = borders;
            ws.getCell(tr, 7).value = R(pp); ws.getCell(tr, 7).numFmt = CF;
            ws.getCell(tr, 7).border = borders; ws.getCell(tr, 7).alignment = { horizontal: 'right' };
            ws.getCell(tr, 8).value = R(ann); ws.getCell(tr, 8).numFmt = CF;
            ws.getCell(tr, 8).border = borders; ws.getCell(tr, 8).alignment = { horizontal: 'right' };
            tr++;
        });

        // ===== CASH FLOW ANALYSIS SECTION (right side, below employer) =====
        tr += 2;
        sectionHeader(tr, 6, 9, '📊 Annual Cash Flow (Front-Load Adjusted)', accentBg);
        tr++;

        const cash = plan.cash;
        const cfMonthlyExpenses = inp.monthlyExpenses;
        const frontloadEnd = M.contributionsEnd ? M.contributionsEnd.date.getMonth() : null;

        colHeaders(tr, ['', 'Amount', 'Monthly', ''], [6, 7, 8, 9]);
        tr++;

        function cfRow(row, label, amount, monthly, color) {
            const stripe = row % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
            ws.getCell(row, 6).value = label;
            ws.getCell(row, 6).font = { size: 10.5, bold: !!color };
            ws.getCell(row, 6).border = borders;
            ws.getCell(row, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            if (amount != null) {
                ws.getCell(row, 7).value = R(amount); ws.getCell(row, 7).numFmt = CF;
                ws.getCell(row, 7).font = { size: 10.5, color: color || darkText };
                ws.getCell(row, 7).border = borders; ws.getCell(row, 7).alignment = { horizontal: 'right' };
                ws.getCell(row, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            }
            if (monthly != null) {
                ws.getCell(row, 8).value = R(monthly); ws.getCell(row, 8).numFmt = CF;
                ws.getCell(row, 8).font = { size: 10.5, color: color || darkText };
                ws.getCell(row, 8).border = borders; ws.getCell(row, 8).alignment = { horizontal: 'right' };
                ws.getCell(row, 8).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            }
        }

        cfRow(tr++, 'Annual Take-Home (Cash)', cash.annualTakeHome, cash.monthlyAverage, { argb: 'FF00B894' });
        cfRow(tr++, 'Annual Budget', cash.annualExpenses, cfMonthlyExpenses);
        cfRow(tr++, 'Annual Surplus/Deficit', cash.annualSurplus, cash.annualSurplus / 12,
            cash.annualSurplus >= 0 ? { argb: 'FF00B894' } : { argb: 'FFE17055' });
        if (cash.bufferNeeded > 0) cfRow(tr++, 'Savings Buffer Needed', cash.bufferNeeded, null, { argb: 'FFFDCB6E' });
        if (T.rsuNetShares > 0) cfRow(tr++, 'Net RSU Shares (not cash)', T.rsuNetShares, null);
        tr++;

        // Monthly breakdown
        sectionHeader(tr, 6, 9, '📅 Monthly Cash Flow', { argb: 'FF636E72' });
        tr++;
        colHeaders(tr, ['Month', 'Take-Home', 'Budget', 'Cash Flow'], [6, 7, 8, 9]);
        tr++;

        plan.monthly.forEach((mo, i) => {
            const stripe = tr % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
            const phase = frontloadEnd === null ? '' : (i <= frontloadEnd ? ' ⚡' : ' 🎉');
            ws.getCell(tr, 6).value = mo.name + phase + (mo.supplementalCash ? ' 🎁' : '');
            ws.getCell(tr, 6).font = { size: 10.5 };
            ws.getCell(tr, 6).border = borders;
            ws.getCell(tr, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
            [[7, mo.takeHome], [8, cfMonthlyExpenses], [9, mo.cashFlow]].forEach(([col, val]) => {
                const cell = ws.getCell(tr, col);
                cell.value = R(val); cell.numFmt = CF; cell.border = borders; cell.alignment = { horizontal: 'right' };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                if (col === 9) cell.font = { size: 10.5, bold: true, color: val < 0 ? { argb: 'FFE17055' } : { argb: 'FF00B894' } };
            });
            tr++;
        });

        // Phase summary row
        tr++;
        ws.getCell(tr, 6).value = '⚡ = Front-loading phase · 🎉 = After max-out · 🎁 = Bonus/RSU cash';
        ws.getCell(tr, 6).font = { size: 9, color: dimText, italic: true };
        ws.getCell(tr+1, 6).value = 'Monthly Budget Target: ' + fmt(cash.monthlyAverage) + '/mo (annual ÷ 12)';
        ws.getCell(tr+1, 6).font = { size: 9, color: dimText, italic: true };
        tr += 3;

        // ===== DEBT PAYOFF SECTION =====
        const debts = getDebts();
        if (debts.length > 0) {
            const debtTotalBal = debts.reduce((s, d) => s + d.balance, 0);
            const debtTotalMin = debts.reduce((s, d) => s + d.minPay, 0);
            const debtSurplus = cash.annualSurplus > 0 ? cash.annualSurplus / 12 : 0;

            sectionHeader(tr, 6, 9, '💳 Debt Payoff Planner', redBg);
            tr++;
            colHeaders(tr, ['Debt', 'Balance', 'APR', 'Min Payment'], [6, 7, 8, 9]);
            tr++;

            debts.forEach(d => {
                const stripe = tr % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
                ws.getCell(tr, 6).value = d.name + ' (' + d.type.replace(/_/g, ' ') + ')';
                ws.getCell(tr, 6).font = { size: 10.5 }; ws.getCell(tr, 6).border = borders;
                ws.getCell(tr, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                ws.getCell(tr, 7).value = R(d.balance); ws.getCell(tr, 7).numFmt = CF;
                ws.getCell(tr, 7).border = borders; ws.getCell(tr, 7).alignment = { horizontal: 'right' };
                ws.getCell(tr, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                ws.getCell(tr, 8).value = (d.rate * 100).toFixed(1) + '%';
                ws.getCell(tr, 8).border = borders; ws.getCell(tr, 8).alignment = { horizontal: 'right' };
                ws.getCell(tr, 8).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                ws.getCell(tr, 9).value = R(d.minPay); ws.getCell(tr, 9).numFmt = CF;
                ws.getCell(tr, 9).border = borders; ws.getCell(tr, 9).alignment = { horizontal: 'right' };
                ws.getCell(tr, 9).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                tr++;
            });

            // Totals row
            ws.getCell(tr, 6).value = 'Total'; ws.getCell(tr, 6).font = { bold: true, size: 10.5 }; ws.getCell(tr, 6).border = borders;
            ws.getCell(tr, 7).value = R(debtTotalBal); ws.getCell(tr, 7).numFmt = CF; ws.getCell(tr, 7).font = { bold: true }; ws.getCell(tr, 7).border = borders; ws.getCell(tr, 7).alignment = { horizontal: 'right' };
            ws.getCell(tr, 9).value = R(debtTotalMin); ws.getCell(tr, 9).numFmt = CF; ws.getCell(tr, 9).font = { bold: true }; ws.getCell(tr, 9).border = borders; ws.getCell(tr, 9).alignment = { horizontal: 'right' };
            tr += 2;

            // Target payoff plans
            const targetDebts = debts.filter(d => d.targetMonths);
            if (targetDebts.length > 0) {
                sectionHeader(tr, 6, 9, '📅 Target Payoff Plans', { argb: 'FF636E72' });
                tr++;
                colHeaders(tr, ['Debt', 'Pay Off By', 'Required/mo', 'Total Interest'], [6, 7, 8, 9]);
                tr++;

                function calcReqPay(bal, rate, months) {
                    if (months <= 0) return bal;
                    if (rate === 0) return bal / months;
                    const r = rate / 12;
                    return bal * (r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
                }

                let totalReq = 0;
                targetDebts.forEach(d => {
                    const req = calcReqPay(d.balance, d.rate, d.targetMonths);
                    const totalInt = req * d.targetMonths - d.balance;
                    totalReq += req;
                    const feasible = req <= debtSurplus;
                    const stripe = tr % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };

                    ws.getCell(tr, 6).value = d.name;
                    ws.getCell(tr, 6).font = { size: 10.5 }; ws.getCell(tr, 6).border = borders;
                    ws.getCell(tr, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 7).value = d.targetDate;
                    ws.getCell(tr, 7).border = borders; ws.getCell(tr, 7).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 8).value = R(req); ws.getCell(tr, 8).numFmt = CF;
                    ws.getCell(tr, 8).font = { size: 10.5, color: feasible ? { argb: 'FF00B894' } : { argb: 'FFE17055' } };
                    ws.getCell(tr, 8).border = borders; ws.getCell(tr, 8).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 8).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 9).value = R(totalInt); ws.getCell(tr, 9).numFmt = CF;
                    ws.getCell(tr, 9).font = { size: 10.5, color: { argb: 'FFE17055' } };
                    ws.getCell(tr, 9).border = borders; ws.getCell(tr, 9).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 9).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    tr++;
                });

                ws.getCell(tr, 6).value = 'Total Required'; ws.getCell(tr, 6).font = { bold: true }; ws.getCell(tr, 6).border = borders;
                ws.getCell(tr, 8).value = R(totalReq); ws.getCell(tr, 8).numFmt = CF; ws.getCell(tr, 8).font = { bold: true }; ws.getCell(tr, 8).border = borders; ws.getCell(tr, 8).alignment = { horizontal: 'right' };
                tr += 2;
            }

            // Strategy comparison
            function simPayoff(debtsIn, extra, strategy) {
                let rem = debtsIn.map(d => ({ ...d, bal: d.balance }));
                let months = 0, totInt = 0;
                if (strategy === 'avalanche') rem.sort((a, b) => b.rate - a.rate);
                else rem.sort((a, b) => a.bal - b.bal);
                const order = rem.map(d => d.name);
                while (rem.length > 0 && months < 360) {
                    months++;
                    let ex = extra;
                    rem.forEach(d => { const i = d.bal * (d.rate / 12); d.bal += i; totInt += i; });
                    rem.forEach(d => { const p = Math.min(d.minPay, d.bal); d.bal -= p; });
                    for (let i = 0; i < rem.length && ex > 0; i++) {
                        const p = Math.min(ex, rem[i].bal); rem[i].bal -= p; ex -= p;
                    }
                    rem = rem.filter(d => d.bal > 0.01);
                }
                return { months, totInt, order };
            }

            if (debtSurplus > 0) {
                const aval = simPayoff(debts, debtSurplus, 'avalanche');
                const snow = simPayoff(debts, debtSurplus, 'snowball');
                const monly = simPayoff(debts, 0, 'avalanche');
                function ym(m) { const y = Math.floor(m/12); const mo = m%12; return y > 0 ? y+'y '+mo+'m' : mo+' months'; }

                sectionHeader(tr, 6, 9, '🔄 Strategy Comparison (' + fmt(debtSurplus) + '/mo)', accentBg);
                tr++;
                colHeaders(tr, ['Strategy', 'Payoff Time', 'Interest Paid', 'Interest Saved'], [6, 7, 8, 9]);
                tr++;

                [['🏔️ Avalanche', aval], ['⛄ Snowball', snow], ['⏳ Min-Only', monly]].forEach(([label, res]) => {
                    const stripe = tr % 2 === 0 ? { argb: 'FFFAFAFA' } : { argb: 'FFFFFFFF' };
                    ws.getCell(tr, 6).value = label; ws.getCell(tr, 6).font = { size: 10.5 }; ws.getCell(tr, 6).border = borders;
                    ws.getCell(tr, 6).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 7).value = ym(res.months); ws.getCell(tr, 7).border = borders; ws.getCell(tr, 7).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 8).value = R(res.totInt); ws.getCell(tr, 8).numFmt = CF;
                    ws.getCell(tr, 8).font = { color: { argb: 'FFE17055' } }; ws.getCell(tr, 8).border = borders; ws.getCell(tr, 8).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 8).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    ws.getCell(tr, 9).value = R(monly.totInt - res.totInt); ws.getCell(tr, 9).numFmt = CF;
                    ws.getCell(tr, 9).font = { color: { argb: 'FF00B894' } }; ws.getCell(tr, 9).border = borders; ws.getCell(tr, 9).alignment = { horizontal: 'right' };
                    ws.getCell(tr, 9).fill = { type: 'pattern', pattern: 'solid', fgColor: stripe };
                    tr++;
                });
            }
        }

        // ===== Second sheet: every paycheck =====
        const ps = wb.addWorksheet(getUniqueName(wb, sanitizeSheetName(sheetName, ' Paychecks')));
        const pHeaders = ['#', 'Date', 'Type', 'Gross', 'Pre-tax 401(k)', 'Roth 401(k)', 'After-tax 401(k)', 'Employer 401(k)',
            'HSA, FSA & premiums', 'Other pre-tax', 'Federal', 'Social Security', 'Medicare', 'State + local', 'State programs', 'ESPP & other after-tax', 'Take-home / net'];
        ps.columns = pHeaders.map((h, i) => ({ width: i === 0 ? 6 : (i === 1 ? 10 : (i === 2 ? 12 : 15)) }));
        const headRow = ps.addRow(pHeaders);
        headRow.eachCell(c => { c.font = { bold: true, color: white }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: accentBg }; c.border = borders; c.alignment = { horizontal: 'center', wrapText: true }; });
        headRow.height = 30;
        const sumPrograms = obj => Object.values(obj).reduce((a, b) => a + b, 0);
        const events = plan.paychecks.map(p => ({ t: p.date.getTime(), cells: [p.n, p.label, 'Paycheck', p.gross, p.preTax401k, p.roth401k, p.afterTax, p.match + p.employerContrib,
                p.hsa + p.healthFsa + p.dcfsa + p.healthPremiums, p.customPreTax + p.customSection125, p.fedWithholding, p.ss, p.medicare + p.addlMedicare,
                p.stateWithholding + p.localWithholding, sumPrograms(p.programs), p.espp + p.customPostTax + p.charity, p.takeHome] }))
            .concat(plan.supplemental.map(s => ({ t: s.date.getTime() + 1, supp: true, cells: ['', s.dateLabel, s.kind === 'rsu' ? (s.cash ? 'RSU (sold)' : 'RSU (shares)') : 'Bonus',
                s.amount, s.preTax401k, s.roth401k, s.afterTax, s.match + (s.employerContrib || 0), 0, 0, s.fedWithholding, s.ss, s.medicare + s.addlMedicare,
                s.stateWithholding + s.localWithholding, sumPrograms(s.programs), s.espp || 0, s.net] })))
            .sort((a, b) => a.t - b.t);
        events.forEach((ev, idx) => {
            const row = ps.addRow(ev.cells.map((v, i) => i >= 3 ? R(v) : v));
            row.eachCell((c, col) => {
                c.border = borders;
                if (col >= 4) { c.numFmt = CF; c.alignment = { horizontal: 'right' }; }
                if (ev.supp) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8E1' } };
                else if (idx % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
            });
        });
        const totalsRow = ps.addRow(['', 'Total', '', T.gross, T.preTax401k, T.roth401k, T.afterTax, T.match + T.employerContrib, T.hsaEmployee + T.healthFsa + T.dcfsa + T.healthPremiums,
            T.customPreTax + T.customSection125, T.fedWithholding, T.ss, T.medicare + T.addlMedicare, T.stateWithholding + T.localWithholding,
            T.programsTotal, T.espp + T.customPostTax + T.charityPayroll, T.paycheckTakeHome + T.supplementalNet].map((v, i) => i >= 3 ? R(v) : v));
        totalsRow.eachCell((c, col) => { c.font = { bold: true }; c.border = borders; if (col >= 4) { c.numFmt = CF; c.alignment = { horizontal: 'right' }; } });
        ps.views = [{ state: 'frozen', ySplit: 1 }];

        // Generate file
        const buf = await wb.xlsx.writeBuffer();
        const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileInput.files.length > 0 ? fileInput.files[0].name : 'Budget.xlsx';
        a.click();
        URL.revokeObjectURL(url);
        statusEl.innerHTML = '<span style="color:var(--green);">✅ Sheets "<strong>' + escapeHTML(ws.name) + '</strong>" and "<strong>' + escapeHTML(ps.name) + '</strong>" exported!</span>';
    } catch (e) {
        statusEl.innerHTML = '<span style="color:var(--red);">⚠️ Error: ' + escapeHTML(e.message) + '</span>';
        console.error(e);
    }
}

// Excel sheet names: max 31 chars, no []:*?/\, no leading/trailing apostrophe, not "History"
function sanitizeSheetName(name, suffix) {
    const s = suffix || '';
    let clean = String(name || '').replace(/[\[\]:*?\/\\]/g, '-').replace(/^'+|'+$/g, '').trim() || 'Budget';
    clean = clean.slice(0, 31 - s.length).replace(/'+$/, '') + s;
    return clean.toLowerCase() === 'history' ? 'History-' : clean;
}

// ExcelJS rejects names that match an existing sheet ignoring case
function getUniqueName(wb, name) {
    const existing = new Set(wb.worksheets.map(s => s.name.toLowerCase()));
    if (!existing.has(name.toLowerCase())) return name;
    let i = 1;
    const withSuffix = n => name.slice(0, 31 - (' (' + n + ')').length) + ' (' + n + ')';
    while (existing.has(withSuffix(i).toLowerCase())) i++;
    return withSuffix(i);
}
