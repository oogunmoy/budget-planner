#!/usr/bin/env node
/*
 * Checks whether the IRS/SSA have published next year's figures and whether
 * js/tax-data.js already has them. In GitHub Actions it opens (or refreshes)
 * an issue titled "Update tax data for <year>" when something is missing.
 *
 *   node scripts/check-tax-updates.mjs            # report only (no token)
 *   TARGET_YEAR=2028 node scripts/check-tax-updates.mjs --dry-run
 */
import { readFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({});
vm.runInContext(readFileSync(join(here, '..', 'js', 'tax-data.js'), 'utf8'), ctx);
const TD = ctx.TAX_DATA;

const dryRun = process.argv.includes('--dry-run');
const now = new Date();
// From May on, watch for next year's numbers (HSA limits come out in May; the rest Oct–Nov).
const target = Number(process.env.TARGET_YEAR) || (now.getUTCMonth() >= 4 ? now.getUTCFullYear() + 1 : now.getUTCFullYear());
const have = TD.FEDERAL[target] || {};
const missing = TD.SECTIONS.filter(s => !have[s]);

const LABELS = {
    brackets: 'Tax brackets & standard deduction',
    retirement: '401(k)/IRA limits',
    hsa: 'HSA limits',
    fsa: 'Health FSA / dependent care limits',
    fica: 'Social Security wage base',
    credits: 'Child tax credit',
    deductions: 'SALT cap, senior & charitable deductions'
};
const WHERE = {
    brackets: 'IRS Rev. Proc. "inflation adjustments for tax year N" (Oct–Nov)',
    retirement: 'IRS Notice "COLA increases for dollar limitations" (Oct–Nov)',
    hsa: 'IRS Rev. Proc. for HSA inflation adjustments (usually May)',
    fsa: 'Same Rev. Proc. as the tax brackets (cafeteria plans section)',
    fica: 'SSA COLA fact sheet / "contribution and benefit base" (mid-October)',
    credits: 'Same Rev. Proc. as the tax brackets',
    deductions: 'Statutory (P.L. 119-21): SALT cap and threshold rise 1%/yr through 2029'
};
const PATTERNS = {
    brackets: new RegExp(`inflation adjustments for tax year ${target}`, 'i'),
    fsa: new RegExp(`inflation adjustments for tax year ${target}`, 'i'),
    credits: new RegExp(`inflation adjustments for tax year ${target}`, 'i'),
    retirement: new RegExp(`401\\(?k\\)?[^|]*${target}|${target}[^|]*401\\(?k\\)?`, 'i'),
    hsa: new RegExp(`(health savings|HSA)[^|]*${target}|${target}[^|]*(health savings|HSA)`, 'i'),
    fica: new RegExp(`(social security|wage base|COLA)[^|]*${target}|${target}[^|]*(social security|wage base|COLA)`, 'i')
};

const UA = { 'User-Agent': 'budget-builder-tax-data-check (+https://github.com/oogunmoy/budget-planner)' };

async function fetchText(url) {
    try {
        const res = await fetch(url, { headers: UA });
        if (!res.ok) return { ok: false, status: res.status };
        return { ok: true, text: await res.text() };
    } catch (e) {
        return { ok: false, status: e.message };
    }
}

async function irsHeadlines() {
    const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const pages = ['https://www.irs.gov/newsroom/news-releases-for-current-month'];
    for (let i = 1; i <= 6; i++) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        pages.push(`https://www.irs.gov/newsroom/news-releases-for-${months[d.getUTCMonth()]}-${d.getUTCFullYear()}`);
    }
    const found = new Map();
    const errors = [];
    for (const url of pages) {
        const r = await fetchText(url);
        if (!r.ok) { errors.push(`${url} → ${r.status}`); continue; }
        // IRS URL slugs carry the headline ("401k-limit-increases-to-25500-for-2027-…")
        for (const m of r.text.matchAll(/href="(\/newsroom\/[a-z0-9-]{20,})"/gi)) {
            if (!found.has(m[1])) found.set(m[1], m[1].replace('/newsroom/', '').replace(/-/g, ' '));
        }
    }
    return { headlines: [...found].map(([path, title]) => ({ url: `https://www.irs.gov${path}`, title })), errors };
}

async function ssaWageBase() {
    const r = await fetchText('https://www.ssa.gov/oact/cola/cbb.html');
    if (!r.ok) return { checked: false, note: `SSA site returned ${r.status}` };
    const text = r.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const m = text.match(new RegExp(`${target}\\s+\\$?\\s*([\\d,]{6,})`));
    return m ? { checked: true, url: 'https://www.ssa.gov/oact/cola/cbb.html', title: `SSA: ${target} wage base $${m[1]}` } : { checked: true };
}

const report = { target, missing, announcements: {}, errors: [] };
if (missing.length) {
    const irs = await irsHeadlines();
    report.errors.push(...irs.errors);
    for (const s of missing) {
        if (!PATTERNS[s]) continue;
        const hit = irs.headlines.find(h => PATTERNS[s].test(`${h.title} | ${h.url.replace(/-/g, ' ')}`));
        if (hit) report.announcements[s] = hit;
    }
    if (missing.includes('fica') && !report.announcements.fica) {
        const ssa = await ssaWageBase();
        if (ssa.url) report.announcements.fica = ssa;
        else if (!ssa.checked) report.errors.push(ssa.note);
    }
    // Statutory amounts don't get an announcement; flag them alongside the brackets.
    if (missing.includes('deductions') && report.announcements.brackets) report.announcements.deductions = { title: 'Statutory — compute from P.L. 119-21', url: '' };
}

const yearStarted = now.getUTCFullYear() >= target;
const needsUpdate = missing.length > 0 && (Object.keys(report.announcements).length > 0 || yearStarted);

const rows = TD.SECTIONS.map(s => {
    const inData = have[s] ? `✅ ${have[s].verified}` : '❌ missing';
    const ann = report.announcements[s];
    const annText = ann ? (ann.url ? `[${ann.title}](${ann.url})` : ann.title) : (have[s] ? '—' : 'not found yet');
    return `| ${LABELS[s]} | ${inData} | ${annText} | ${WHERE[s]} |`;
});
const body = [
    `Budget Builder's \`js/tax-data.js\` is missing **${target}** figures${Object.keys(report.announcements).length ? ' that have now been published' : ''}.`,
    '',
    '| Section | In tax-data.js | Announcement found | Where it comes from |',
    '|---|---|---|---|',
    ...rows,
    '',
    '### How to update',
    `1. In \`js/tax-data.js\`, copy the ${target - 1} block under \`FEDERAL\` to \`${target}\` and update each section from the sources above.`,
    '2. Set `source` and `verified` on every section you change (sections you skip keep falling back to the previous year, shown as "est." in the app).',
    `3. Add golden values from the IRS tables to \`tests/engine.test.js\` and run \`node tests/run-node.mjs\`.`,
    '4. State brackets (`STATES`) and WA/CA payroll rates (`STATE_PAYROLL`) are updated separately — check the Tax Foundation table and paidleave.wa.gov / edd.ca.gov.',
    '',
    report.errors.length ? `<sub>Couldn't reach: ${report.errors.join('; ')}</sub>` : ''
].join('\n');

console.log(`Target year: ${target}`);
console.log(`Missing sections: ${missing.length ? missing.join(', ') : 'none'}`);
for (const [s, a] of Object.entries(report.announcements)) console.log(`  found ${s}: ${a.title}${a.url ? ' — ' + a.url : ''}`);
for (const e of report.errors) console.log(`  warning: ${e}`);
console.log(needsUpdate ? '→ Update needed' : '→ Nothing to do');

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Tax data check (${target})\n\n${needsUpdate ? body : 'All sections present or nothing published yet.'}\n`);

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
if (needsUpdate && token && repo && !dryRun) {
    const api = (path, init = {}) => fetch(`https://api.github.com/repos/${repo}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', ...UA }
    });
    const title = `Update tax data for ${target}`;
    const open = await (await api('/issues?state=open&per_page=100')).json();
    const existing = Array.isArray(open) ? open.find(i => i.title === title && !i.pull_request) : null;
    if (existing) {
        await api(`/issues/${existing.number}`, { method: 'PATCH', body: JSON.stringify({ body }) });
        console.log(`Updated issue #${existing.number}`);
    } else {
        const res = await api('/issues', { method: 'POST', body: JSON.stringify({ title, body, labels: ['tax-data'] }) });
        const created = await res.json();
        console.log(res.ok ? `Opened issue #${created.number}` : `Could not open issue: ${res.status} ${JSON.stringify(created)}`);
    }
} else if (needsUpdate && dryRun) {
    console.log('\n--- issue body (dry run) ---\n' + body);
}
