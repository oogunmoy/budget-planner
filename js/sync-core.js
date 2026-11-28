/*
 * Budget Builder — sync merge rules (no DOM, no network; shared by the app and tests).
 *
 * A synced snapshot looks like:
 *   { current: { state, updatedAt } | null,
 *     presets: { name: { state, savedAt } },
 *     deleted: { name: deletedAt } }        // tombstones so a deleted plan doesn't come back
 * Timestamps are ISO strings. The newest copy of each piece wins.
 */
(function (root) {
    'use strict';

    const RESERVED = ['__proto__', 'constructor', 'prototype'];
    const YEAR_KEY = /^year:\d{4}$/;
    const time = t => { const n = Date.parse(t || ''); return Number.isFinite(n) ? n : 0; };
    const validName = name => typeof name === 'string' && name.trim() !== '' && name.length <= 80 && !RESERVED.includes(name.trim());

    // Canonical JSON (sorted keys) so equal data compares equal regardless of key order.
    function canonical(value) {
        if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
        if (value && typeof value === 'object') {
            return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
        }
        return JSON.stringify(value === undefined ? null : value);
    }

    function clean(snapshot) {
        const s = snapshot && typeof snapshot === 'object' ? snapshot : {};
        const out = { current: null, presets: {}, deleted: {} };
        if (s.current && typeof s.current === 'object' && s.current.state && typeof s.current.state === 'object') {
            out.current = { state: s.current.state, updatedAt: typeof s.current.updatedAt === 'string' ? s.current.updatedAt : null };
        }
        if (s.presets && typeof s.presets === 'object') {
            for (const name of Object.keys(s.presets)) {
                const p = s.presets[name];
                if (validName(name) && p && typeof p === 'object' && p.state && typeof p.state === 'object') {
                    out.presets[name] = { state: p.state, savedAt: typeof p.savedAt === 'string' ? p.savedAt : null };
                    // Saved copies are marked so they're never mistaken for an older version's named plans
                    if (p.copy === true) out.presets[name].copy = true;
                }
            }
        }
        if (s.deleted && typeof s.deleted === 'object') {
            for (const name of Object.keys(s.deleted)) {
                if (validName(name) && typeof s.deleted[name] === 'string') out.deleted[name] = s.deleted[name];
            }
        }
        return out;
    }

    function stashName(existing, when) {
        const d = new Date(when);
        const label = `This device before sync (${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`;
        let name = label, i = 2;
        while (existing[name]) name = `${label} ${i++}`;
        return name;
    }

    /**
     * Merge this device's snapshot with the one in the cloud.
     * opts.firstSync: this device has never synced with this account. If both sides have a
     * different current plan, the cloud's wins and this device's is kept as a saved plan.
     * opts.now: ISO timestamp used for the stash (tests pass a fixed value).
     */
    function merge(localRaw, remoteRaw, opts) {
        const o = opts || {};
        const now = o.now || new Date().toISOString();
        const local = clean(localRaw);
        const remote = remoteRaw ? clean(remoteRaw) : null;
        if (!remote) {
            return { data: local, localChanged: false, remoteChanged: true, stashed: null, renamed: [] };
        }

        const presets = {}, deleted = {};
        let stashed = null;

        // ---- Current plan ----
        let current;
        const lc = local.current, rc = remote.current;
        const same = lc && rc && canonical(lc.state) === canonical(rc.state);
        if (!lc) current = rc;
        else if (!rc) current = lc;
        else if (same) current = time(lc.updatedAt) >= time(rc.updatedAt) ? lc : rc;
        else if (o.firstSync) {
            current = rc;
            stashed = stashName(Object.assign({}, local.presets, remote.presets), now);
            presets[stashed] = { state: lc.state, savedAt: now };
        } else {
            current = time(lc.updatedAt) > time(rc.updatedAt) ? lc : rc;
        }

        // ---- Saved plans: newest save wins; a later delete beats an older save ----
        // On a device's first sync, a plan that differs on the two sides keeps the cloud's copy under
        // its name and this device's copy under "name (device)", so neither is lost.
        const renamed = [];
        const keepRemote = {};
        if (o.firstSync) {
            for (const name of Object.keys(local.presets)) {
                const r = remote.presets[name];
                if (!r || canonical(r.state) === canonical(local.presets[name].state)) continue;
                const label = `${name} (${o.deviceLabel || 'this device'})`.slice(0, 80);
                let copy = label, i = 2;
                while (local.presets[copy] || remote.presets[copy] || presets[copy]) copy = `${label} ${i++}`;
                presets[copy] = { state: local.presets[name].state, savedAt: now, copy: true };
                keepRemote[name] = true;
                renamed.push({ from: name, to: copy });
            }
        }
        const names = new Set([].concat(Object.keys(local.presets), Object.keys(remote.presets), Object.keys(local.deleted), Object.keys(remote.deleted)));
        for (const name of names) {
            if (presets[name]) continue;
            const a = keepRemote[name] ? null : local.presets[name], b = remote.presets[name];
            const pick = a && b ? (time(a.savedAt) >= time(b.savedAt) ? a : b) : (a || b);
            const delAt = [local.deleted[name], remote.deleted[name]].filter(Boolean).sort((x, y) => time(y) - time(x))[0];
            if (pick && (!delAt || time(pick.savedAt) > time(delAt))) presets[name] = pick;
            else if (delAt) deleted[name] = delAt;
        }

        const data = { current: current || null, presets, deleted };
        const key = canonical(data);
        return { data, localChanged: key !== canonical(local), remoteChanged: key !== canonical(remote), stashed, renamed };
    }

    /**
     * Older versions kept named plans ("2027 plan"); this version keeps one entry per year ("year:2027")
     * plus saved copies (marked copy: true). Folds any older named plans into their years:
     * - a year with no entry takes the plan whose name mentions the year, else the newest;
     * - a year that has an entry only takes an older-version plan that was saved more recently.
     * Plans that end up identical to their year are removed, with the deletion dated at the plan's own
     * save time — so a newer save of that plan on another device still wins the merge and gets folded
     * on the next pass. The rest become saved copies. Safe to run on every sync (no-op when done).
     */
    function foldIntoYears(snapshot) {
        const s = clean(snapshot);
        const presets = Object.assign({}, s.presets);
        const deleted = Object.assign({}, s.deleted);
        const yearOf = k => String(presets[k].state.taxYear || '');
        const legacy = Object.keys(presets).filter(k => !YEAR_KEY.test(k) && !presets[k].copy && /^\d{4}$/.test(yearOf(k)));
        if (!legacy.length) return { data: s, changed: false };
        const byYear = {};
        for (const k of legacy) (byYear[yearOf(k)] = byYear[yearOf(k)] || []).push(k);
        for (const y of Object.keys(byYear)) {
            const key = 'year:' + y;
            const list = byYear[y];
            const newest = list.slice().sort((a, b) => time(presets[b].savedAt) - time(presets[a].savedAt))[0];
            if (!presets[key]) {
                const pick = list.slice().sort((a, b) => (Number(b.includes(y)) - Number(a.includes(y))) || (time(presets[b].savedAt) - time(presets[a].savedAt)))[0];
                presets[key] = { state: presets[pick].state, savedAt: presets[pick].savedAt };
            } else if (time(presets[newest].savedAt) > time(presets[key].savedAt)) {
                presets[key] = { state: presets[newest].state, savedAt: presets[newest].savedAt };
            }
            delete deleted[key];
            const yearState = canonical(presets[key].state);
            for (const k of list) {
                if (canonical(presets[k].state) === yearState) {
                    const at = presets[k].savedAt || new Date(0).toISOString();
                    if (!deleted[k] || time(deleted[k]) < time(at)) deleted[k] = at;
                    delete presets[k];
                } else {
                    presets[k] = { state: presets[k].state, savedAt: presets[k].savedAt, copy: true };
                }
            }
        }
        return { data: { current: s.current, presets, deleted }, changed: true };
    }

    root.SyncCore = { merge, canonical, clean, validName, foldIntoYears };
})(typeof globalThis !== 'undefined' ? globalThis : this);
