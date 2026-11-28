/*
 * Sync merge tests. Adds to BUDGET_TESTS (loaded after engine.test.js).
 */
(function (root) {
    'use strict';
    const S = root.SyncCore;
    const test = (name, fn) => root.BUDGET_TESTS.tests.push({ name, fn });
    const ok = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
    const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg || 'value'}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };

    const plan = salary => ({ v: 2, annualSalary: String(salary) });
    const T = (d) => `2026-11-${String(d).padStart(2, '0')}T12:00:00.000Z`;

    test('sync: first upload sends this device as-is', () => {
        const local = { current: { state: plan(100), updatedAt: T(1) }, presets: { A: { state: plan(1), savedAt: T(1) } }, deleted: {} };
        const r = S.merge(local, null);
        ok(r.remoteChanged && !r.localChanged, 'only the cloud changes');
        eq(r.data.presets.A.state.annualSalary, '1');
    });

    test('sync: newest current plan wins; saved plans from both devices are kept', () => {
        const local = { current: { state: plan(100), updatedAt: T(5) }, presets: { A: { state: plan(1), savedAt: T(1) } }, deleted: {} };
        const remote = { current: { state: plan(200), updatedAt: T(3) }, presets: { B: { state: plan(2), savedAt: T(2) } }, deleted: {} };
        const r = S.merge(local, remote);
        eq(r.data.current.state.annualSalary, '100', 'local is newer');
        ok(r.data.presets.A && r.data.presets.B, 'union of saved plans');
        ok(r.localChanged && r.remoteChanged, 'both sides need updating');
        eq(S.merge(Object.assign({}, local, { current: { state: plan(100), updatedAt: T(2) } }), remote).data.current.state.annualSalary, '200', 'remote is newer');
    });

    test('sync: same plan edited on two devices keeps the newer save', () => {
        const local = { current: null, presets: { A: { state: plan(1), savedAt: T(4) } }, deleted: {} };
        const remote = { current: null, presets: { A: { state: plan(9), savedAt: T(6) } }, deleted: {} };
        eq(S.merge(local, remote).data.presets.A.state.annualSalary, '9');
    });

    test('sync: a deleted plan stays deleted unless it was saved again later', () => {
        const local = { current: null, presets: {}, deleted: { A: T(5) } };
        const remote = { current: null, presets: { A: { state: plan(1), savedAt: T(3) } }, deleted: {} };
        const r = S.merge(local, remote);
        ok(!r.data.presets.A, 'delete wins over the older save');
        eq(r.data.deleted.A, T(5), 'tombstone kept');
        const later = S.merge(local, { current: null, presets: { A: { state: plan(1), savedAt: T(7) } }, deleted: {} });
        ok(later.data.presets.A && !later.data.deleted.A, 'saving again after the delete brings it back');
    });

    test('sync: first sync on a new device keeps its plan as a saved plan', () => {
        const local = { current: { state: plan(50), updatedAt: T(9) }, presets: {}, deleted: {} };
        const remote = { current: { state: plan(200), updatedAt: T(1) }, presets: {}, deleted: {} };
        const r = S.merge(local, remote, { firstSync: true, now: T(10) });
        eq(r.data.current.state.annualSalary, '200', "the cloud's plan wins on first sync");
        ok(r.stashed && r.data.presets[r.stashed].state.annualSalary === '50', 'this device\'s plan is saved, not lost');
        eq(S.merge(local, { current: { state: plan(50), updatedAt: T(1) }, presets: {}, deleted: {} }, { firstSync: true }).stashed, null, 'nothing to stash when they match');
    });

    test('sync: first sync keeps both copies of a plan that differs on the two sides', () => {
        const local = { current: null, presets: { '2027 plan': { state: plan(10), savedAt: T(9) }, Mine: { state: plan(1), savedAt: T(9) } }, deleted: {} };
        const remote = { current: null, presets: { '2027 plan': { state: plan(20), savedAt: T(1) } }, deleted: {} };
        const r = S.merge(local, remote, { firstSync: true, deviceLabel: 'iPhone', now: T(10) });
        eq(r.data.presets['2027 plan'].state.annualSalary, '20', "the cloud's copy keeps the name");
        eq(r.data.presets['2027 plan (iPhone)'].state.annualSalary, '10', "this device's copy is kept beside it");
        ok(r.data.presets.Mine, 'plans only on this device are kept');
        eq(r.renamed.length, 1);
        const later = S.merge(local, remote, { firstSync: false });
        eq(later.data.presets['2027 plan'].state.annualSalary, '10', 'after the first sync, the newer save wins');
    });

    test('years: older named plans fold into their years; copies are left alone', () => {
        const yr = (salary, year) => ({ v: 2, annualSalary: String(salary), taxYear: String(year) });
        const snap = { current: null, deleted: {}, presets: {
            '2026 actual': { state: yr(1, 2026), savedAt: T(1) },
            'Unsaved changes (Mac)': { state: yr(2, 2026), savedAt: T(5) },
            '2027 plan': { state: yr(3, 2027), savedAt: T(2) },
            'What if': { state: yr(9, 2027), savedAt: T(8), copy: true }
        } };
        const r = S.foldIntoYears(snap);
        ok(r.changed, 'folded');
        eq(r.data.presets['year:2026'].state.annualSalary, '1', 'a name that mentions the year wins');
        eq(r.data.presets['year:2027'].state.annualSalary, '3');
        ok(!r.data.presets['2026 actual'] && !r.data.presets['2027 plan'], 'moved plans are removed');
        eq(r.data.deleted['2026 actual'], T(1), "deletion is dated at the plan's own save time");
        ok(r.data.presets['Unsaved changes (Mac)'].copy, 'a different plan for the year is kept as a copy');
        eq(r.data.presets['What if'].state.annualSalary, '9', 'saved copies untouched');
        ok(!S.foldIntoYears(r.data).changed, 'running again changes nothing');
    });

    test('years: a newer save from an older version elsewhere still wins after this device folds', () => {
        const yr = (salary, year) => ({ v: 2, annualSalary: String(salary), taxYear: String(year) });
        // This device folded its stale "2027 plan" (Nov 20); OneDrive has the phone's newer save (Nov 27)
        const local = S.foldIntoYears({ current: null, deleted: {}, presets: { '2027 plan': { state: yr(80, 2027), savedAt: T(20) } } }).data;
        const remote = { current: null, deleted: {}, presets: { '2027 plan': { state: yr(85, 2027), savedAt: T(27) } } };
        const merged = S.merge(local, remote).data;
        ok(merged.presets['2027 plan'], 'the newer save survives the merge');
        const folded = S.foldIntoYears(merged).data;
        eq(folded.presets['year:2027'].state.annualSalary, '85', 'and becomes the 2027 numbers');
        ok(!folded.presets['2027 plan'], 'then it is folded away');
    });

    test('sync: nothing changes when both sides already match; junk is ignored', () => {
        const snap = { current: { state: plan(100), updatedAt: T(1) }, presets: { A: { state: plan(1), savedAt: T(1) } }, deleted: { B: T(1) } };
        const r = S.merge(snap, JSON.parse(JSON.stringify(snap)));
        ok(!r.localChanged && !r.remoteChanged, 'no writes');
        const junk = S.merge({ current: null, presets: {}, deleted: {} }, JSON.parse('{"presets":{"__proto__":{"state":{}},"ok":{"state":{"a":1},"savedAt":"x"},"bad":5},"current":"nope"}'));
        eq(Object.keys(junk.data.presets).join(','), 'ok', 'only valid saved plans survive');
        eq(junk.data.current, null, 'invalid current ignored');
        eq(({}).state, undefined, 'no prototype pollution');
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
