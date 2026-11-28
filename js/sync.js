/*
 * Budget Builder — OneDrive sync.
 *
 * Keeps the current plan and every saved plan in one file in the user's own OneDrive
 * app folder (Apps/Budget Builder/budget-builder.json). The browser talks to Microsoft
 * Graph directly — there's no Budget Builder server — with a token from MSAL.js, which
 * is only downloaded once someone uses sync. The permission asked for
 * (Files.ReadWrite.AppFolder) only reaches that one folder.
 */
(function () {
    'use strict';

    const CFG = window.BB_SYNC_CONFIG || {};
    const FILE = 'budget-builder.json';
    const SCOPES = ['Files.ReadWrite.AppFolder'];
    const ITEM_URL = 'https://graph.microsoft.com/v1.0/me/drive/special/approot:/' + FILE;
    const MSAL_URL = 'https://cdn.jsdelivr.net/npm/@azure/msal-browser@4.30.0/lib/msal-browser.min.js';
    const MSAL_SRI = 'sha384-RGxxfG5yRS8DLU7ZJ8OoLhbV/BsJFHyPuMVHrTLbpj3t5Z15LnviJmaznKY/a7LZ';
    const KEY = { record: 'bb-sync', dirty: 'bb-sync-dirty', currentAt: 'bb-current-at', deleted: 'bb-presets-deleted' };
    const RECORD_VERSION = 2;
    const CONFLICT = {};
    const appBase = new URL('./', location.href).href;

    let pca = null;
    let msalLoading = null;
    let account = null;
    let status = { state: 'signed-out', message: '' };
    let syncing = null;
    let again = false;
    let timer = null;
    let dirtySeq = 0;
    let lastSyncMs = 0;
    let tokenProvider = null;   // tests swap in a fake

    const configured = () => typeof CFG.clientId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(CFG.clientId.trim());

    function readJSON(key, fallback) {
        try { const v = localStorage.getItem(key); return v === null ? fallback : (JSON.parse(v) || fallback); } catch (e) { return fallback; }
    }
    function setItem(key, value) {
        try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
    }
    const isDirty = () => { try { return localStorage.getItem(KEY.dirty) === '1'; } catch (e) { return false; } };

    // ---------- Local snapshot ----------
    // Plans are what sync; which plan is open stays per device.
    function localSnapshot() {
        return { current: null, presets: readPresets(), deleted: readJSON(KEY.deleted, {}) };
    }

    // Older versions synced a single unsaved "current" plan. If the cloud file still has one that
    // matches none of the plans, keep it as its own plan before the file drops it. Mutates `remote`.
    function adoptWorkingCopy(remote, local) {
        const cur = remote && remote.current;
        if (!remote || typeof remote !== 'object' || !cur || typeof cur !== 'object' || !cur.state || typeof cur.state !== 'object') return '';
        remote.current = null;
        const key = SyncCore.canonical(cur.state);
        const rp = remote.presets && typeof remote.presets === 'object' ? remote.presets : (remote.presets = {});
        const all = Object.assign({}, local.presets, rp);
        if (Object.keys(all).some(n => all[n] && all[n].state && SyncCore.canonical(all[n].state) === key)) return '';
        let name = 'Unsaved changes (from OneDrive)', i = 2;
        while (all[name]) name = `Unsaved changes (from OneDrive) ${i++}`;
        rp[name] = { state: cur.state, savedAt: typeof cur.updatedAt === 'string' ? cur.updatedAt : new Date().toISOString(), copy: true };
        return name;
    }

    // Write the merged result to this browser. Returns true if what's on screen changed.
    function applyLocal(data, before) {
        setItem('budget-presets', JSON.stringify(data.presets));
        setItem(KEY.deleted, JSON.stringify(data.deleted));
        const active = getActivePlan();
        const now = active ? data.presets[active] : null;
        const was = active ? before.presets[active] : null;
        let changed = false;
        if (now && (!was || SyncCore.canonical(now.state) !== SyncCore.canonical(was.state))) {
            // The year on screen was edited on another device
            applyPlanState(now.state);
            changed = true;
        } else if (!now && (was || !active)) {
            // The year on screen was deleted elsewhere (or nothing is open yet): show it fresh
            changed = openMostRecentPlan();
        }
        renderPlans();
        return changed;
    }

    // ---------- Sign-in (MSAL) ----------
    function loadMsal() {
        if (window.msal && window.msal.PublicClientApplication) return Promise.resolve(window.msal);
        if (msalLoading) return msalLoading;
        msalLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = MSAL_URL;
            s.integrity = MSAL_SRI;
            s.crossOrigin = 'anonymous';
            s.referrerPolicy = 'no-referrer';
            s.onload = () => (window.msal ? resolve(window.msal) : reject(new Error('The sign-in library failed to load.')));
            s.onerror = () => { msalLoading = null; reject(new Error("Couldn't load the sign-in library. Check your connection and try again.")); };
            document.head.appendChild(s);
        });
        return msalLoading;
    }

    let pcaPromise = null;
    let redirectResult = null;

    function getPca() {
        if (!pcaPromise) pcaPromise = createPca().catch(e => { pcaPromise = null; throw e; });
        return pcaPromise;
    }

    async function createPca() {
        const msal = await loadMsal();
        const instance = new msal.PublicClientApplication({
            auth: {
                clientId: CFG.clientId.trim(),
                authority: CFG.authority || 'https://login.microsoftonline.com/consumers',
                redirectUri: appBase + 'auth.html',
                navigateToLoginRequestUrl: false
            },
            cache: { cacheLocation: 'localStorage' }
        });
        await instance.initialize();
        // Finishes a sign-in redirect, or clears a stale one the user backed out of (otherwise every
        // later sign-in fails with interaction_in_progress)
        redirectResult = await instance.handleRedirectPromise().catch(() => null);
        pca = instance;
        return pca;
    }

    const interactionRequired = e => !!e && (e.interactionRequired || e.name === 'InteractionRequiredAuthError' ||
        ['interaction_required', 'login_required', 'consent_required', 'no_tokens_found', 'no_account_error', 'invalid_grant'].includes(e.errorCode));

    async function getToken() {
        if (tokenProvider) return tokenProvider();
        const app = await getPca();
        const r = await app.acquireTokenSilent({ scopes: SCOPES, account });
        return r.accessToken;
    }

    function friendly(e) {
        if (!e) return 'Something went wrong.';
        if (e.errorCode === 'user_cancelled') return 'Sign-in was cancelled.';
        if (e.errorCode === 'popup_window_error' || e.errorCode === 'empty_window_error') return 'Your browser blocked the sign-in window.';
        if (/AADSTS50020|AADSTS90072/.test(e.message || '')) return 'That account type isn\'t allowed for this app. Use a personal Microsoft account.';
        if (/AADSTS65001|AADSTS90094|admin/i.test(e.message || '')) return 'Your organization needs to approve this app. Use a personal Microsoft account instead.';
        return (e.message || String(e)).split('\n')[0].slice(0, 200);
    }

    async function signIn() {
        if (!configured()) return;
        setStatus('signing-in');
        // After "Erase this device's copy", make the next sign-in ask for the password
        let prompt = 'select_account';
        try { if (localStorage.getItem('bb-fresh-login') === '1') prompt = 'login'; } catch (e) { /* storage unavailable */ }
        try {
            const app = await getPca();
            let result;
            try {
                result = await app.loginPopup({ scopes: SCOPES, prompt });
            } catch (e) {
                if (e && (e.errorCode === 'popup_window_error' || e.errorCode === 'empty_window_error')) {
                    // Popups blocked (common in installed apps on phones): go the long way round
                    await app.loginRedirect({ scopes: SCOPES, prompt, redirectUri: appBase });
                    return;
                }
                throw e;
            }
            onSignedIn(result.account);
        } catch (e) {
            if (e && e.errorCode === 'interaction_in_progress' && pca) {
                // Left over from a sign-in that was abandoned; clear it so the next click works
                await pca.handleRedirectPromise().catch(() => null);
                setStatus(account ? 'reauth' : 'signed-out', 'Sign-in was interrupted. Try again.');
                return;
            }
            setStatus(account ? 'error' : 'signed-out', friendly(e));
        }
    }

    async function signInAgain() {
        setStatus('signing-in');
        try {
            const app = await getPca();
            const r = await app.acquireTokenPopup({ scopes: SCOPES, account, loginHint: account && account.username });
            onSignedIn(r.account || account);
        } catch (e) {
            setStatus('reauth', friendly(e));
        }
    }

    function onSignedIn(acc) {
        try { localStorage.removeItem('bb-fresh-login'); } catch (e) { /* storage unavailable */ }
        account = acc;
        if (pca && acc) pca.setActiveAccount(acc);
        syncNow();
    }

    async function signOut() {
        if (!confirm('Stop syncing on this device? Your plans stay in this browser and in OneDrive.')) return;
        try {
            const app = await getPca();
            if (account && typeof app.clearCache === 'function') await app.clearCache({ account });
        } catch (e) { /* forgetting locally is enough */ }
        account = null;
        setItem(KEY.record, null);
        setStatus('signed-out', '');
    }

    // ---------- OneDrive (Microsoft Graph) ----------
    async function httpError(r) {
        let detail = '';
        try { const j = await r.json(); detail = (j.error && (j.error.message || j.error.code)) || ''; } catch (e) { /* not JSON */ }
        const err = new Error(`OneDrive said ${r.status}${detail ? ': ' + detail : ''}`);
        err.status = r.status;
        if (r.status === 401) err.interactionRequired = true;
        return err;
    }

    async function getMeta(token) {
        const r = await fetch(ITEM_URL, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
        if (r.status === 404) return null;
        if (!r.ok) throw await httpError(r);
        return r.json();
    }

    async function download(meta) {
        const url = meta['@microsoft.graph.downloadUrl'];
        if (!url) throw new Error("OneDrive didn't return a download link.");
        const r = await fetch(url, { cache: 'no-store' });
        if (!r.ok) throw await httpError(r);
        const text = await r.text();
        if (text.length > 5 * 1024 * 1024) throw new Error('The sync file in OneDrive is unexpectedly large.');
        try { return JSON.parse(text); } catch (e) { throw new Error("The sync file in OneDrive can't be read. Delete Apps/Budget Builder/budget-builder.json in OneDrive to start fresh."); }
    }

    async function upload(token, data, eTag) {
        const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
        if (eTag) headers['If-Match'] = eTag;
        // Without an eTag the file shouldn't exist yet — fail rather than overwrite one another device just made
        const url = ITEM_URL + ':/content' + (eTag ? '' : '?@microsoft.graph.conflictBehavior=fail');
        const body = JSON.stringify(Object.assign({ app: 'budget-builder', kind: 'sync', version: 1, updatedAt: new Date().toISOString() }, data));
        const r = await fetch(url, { method: 'PUT', headers, body });
        if (r.status === 412 || r.status === 409) return CONFLICT;
        if (!r.ok) throw await httpError(r);
        return r.json();
    }

    // ---------- Sync ----------
    function syncNow() {
        if (!account) return Promise.resolve();
        clearTimeout(timer);
        if (syncing) { again = true; return syncing; }
        syncing = (async () => {
            do { again = false; await runSync(); } while (again);
        })().finally(() => { syncing = null; });
        return syncing;
    }

    async function runSync() {
        const record = readJSON(KEY.record, {});
        const sameAccount = record.homeAccountId === account.homeAccountId;
        const firstSync = !sameAccount || !record.lastSyncAt;
        // Records from before plans-only sync always re-read the cloud file once
        const upToDateRecord = sameAccount && record.v === RECORD_VERSION;
        setStatus('syncing');
        try {
            for (let attempt = 0; attempt < 3; attempt++) {
                const token = await getToken();
                const meta = await getMeta(token);
                const remote = meta && (!upToDateRecord || meta.eTag !== record.eTag) ? await download(meta) : undefined;

                // Read this device's data only now, and merge and write it back with no await in between,
                // so a save or edit made while OneDrive was answering isn't overwritten.
                if (typeof flushAutosave === 'function') flushAutosave();
                const seq = dirtySeq;
                const before = localSnapshot();
                const adopted = remote !== undefined ? adoptWorkingCopy(remote, before) : '';
                let result;
                if (!meta) result = SyncCore.merge(before, null);
                else if (remote !== undefined) result = SyncCore.merge(before, remote, { firstSync, deviceLabel: typeof deviceLabel === 'function' ? deviceLabel() : 'this device' });
                // The cloud copy is the one this device last synced, so only local edits need sending
                else result = { data: SyncCore.clean(before), localChanged: false, remoteChanged: isDirty(), stashed: null };

                // Plans saved by an older version (on any device) go into their years
                const folded = SyncCore.foldIntoYears(result.data);
                if (folded.changed) Object.assign(result, { data: folded.data, localChanged: true, remoteChanged: true });

                if (result.localChanged && applyLocal(result.data, before)) showToast('Updated from OneDrive');
                if (adopted) showToast(`Found unsaved changes from another device and kept them as the saved copy "${adopted}".`, 7000);
                if (result.stashed) showToast(`Synced. The plan that was on this device is saved as "${result.stashed}".`, 6000);
                if (result.renamed && result.renamed.length) showToast(`Synced. This device's different copy of "${result.renamed[0].from}" is kept as "${result.renamed[0].to}"${result.renamed.length > 1 ? ` (and ${result.renamed.length - 1} more)` : ''}.`, 7000);

                let eTag = meta ? meta.eTag : null;
                if (result.remoteChanged) {
                    const saved = await upload(token, result.data, eTag);
                    if (saved === CONFLICT) continue;   // another device wrote first: fetch, merge, try again
                    eTag = saved.eTag;
                }
                // Edits made during the upload keep the dirty flag and go out on the next pass
                if (dirtySeq === seq) setItem(KEY.dirty, null);
                setItem(KEY.record, JSON.stringify({ v: RECORD_VERSION, homeAccountId: account.homeAccountId, username: account.username, eTag, lastSyncAt: new Date().toISOString() }));
                lastSyncMs = Date.now();
                setStatus(dirtySeq === seq ? 'synced' : 'pending');
                return;
            }
            throw new Error('Another device kept changing your plans at the same moment. Try Sync now.');
        } catch (e) {
            if (interactionRequired(e)) setStatus('reauth', 'Your sign-in expired.');
            else if (!navigator.onLine || e instanceof TypeError) setStatus('offline');
            else setStatus('error', friendly(e));
        }
    }

    function markDirty() {
        dirtySeq++;
        setItem(KEY.dirty, '1');
        if (!account) return;
        if (status.state === 'synced') setStatus('pending');
        clearTimeout(timer);
        timer = setTimeout(syncNow, 2500);
    }

    // ---------- UI ----------
    function setStatus(state, message) {
        status = { state, message: message || '' };
        render();
    }

    function render() {
        const body = document.getElementById('syncContent');
        const chip = document.getElementById('syncChip');
        const meta = document.getElementById('syncStatusMeta');
        if (!body) return;
        const s = status.state;
        const esc = typeof escapeHTML === 'function' ? escapeHTML : (x => String(x));
        const who = account ? esc(account.username || account.name || 'your account') : '';
        const record = readJSON(KEY.record, {});
        const last = record.lastSyncAt ? new Date(record.lastSyncAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
        const btn = (action, label, primary) => `<button type="button" class="btn${primary ? ' primary' : ''}" data-sync="${action}">${label}</button>`;
        const labels = {
            unconfigured: '', 'signed-out': 'Off', 'signing-in': 'Signing in…', syncing: 'Syncing…', synced: 'Synced',
            pending: 'Changes waiting', offline: 'Offline', reauth: 'Sign in again', error: 'Not synced'
        };
        if (meta) meta.textContent = labels[s] || '';

        let html;
        if (!configured()) {
            html = `<p class="sync-text">Sync isn't set up for this copy of Budget Builder. Whoever hosts it registers a free Microsoft app and adds its ID to <code>js/sync-config.js</code> (see the README). Until then, use <strong>Download backup</strong> to move your plans.</p>`;
        } else if (!account || s === 'signed-out' || (s === 'signing-in' && !account)) {
            html = `<p class="sync-text">Sign in with your Microsoft account to keep this plan and your saved plans in your own OneDrive, so they're on every device. Budget Builder can only see its own folder (Apps › Budget Builder), and your numbers don't go anywhere else.</p>
                ${status.message ? `<div class="hint sync-msg">${esc(status.message)}</div>` : ''}
                <div class="btn-row">${s === 'signing-in' ? '<button type="button" class="btn primary" disabled>Signing in…</button>' : btn('signin', 'Sign in with Microsoft', true)}</div>`;
        } else {
            const line = {
                syncing: 'Syncing…',
                synced: `Up to date${last ? ` · last synced ${esc(last)}` : ''}`,
                pending: 'Saving your latest changes…',
                offline: "You're offline. Changes are saved here and will sync when you're back online.",
                reauth: `${esc(status.message || 'Your sign-in expired.')} Sign in again to keep syncing — your changes are safe on this device.`,
                error: esc(status.message || 'Sync failed.'),
                'signing-in': 'Signing in…'
            }[s] || '';
            const actions = s === 'reauth' ? btn('reauth', 'Sign in again', true) : btn('sync', 'Sync now', s === 'error');
            html = `<p class="sync-text">Signed in as <strong>${who}</strong>. Your plans are saved to OneDrive › Apps › Budget Builder.</p>
                <div class="sync-line ${s}">${line}</div>
                <div class="btn-row">${actions}${btn('signout', 'Sign out')}</div>`;
        }
        body.innerHTML = html;

        if (chip) {
            const show = configured() && !!account;
            chip.classList.toggle('hidden', !show);
            chip.classList.toggle('off', s === 'syncing' || s === 'pending' || s === 'signing-in');
            chip.classList.toggle('stale', s === 'offline' || s === 'reauth' || s === 'error');
            const text = document.getElementById('syncChipText');
            if (text) text.textContent = { synced: 'Synced to OneDrive', syncing: 'Syncing…', pending: 'Syncing…', offline: 'Offline — not synced', reauth: 'Sign in to sync', error: 'Sync problem' }[s] || 'OneDrive sync';
        }
    }

    function onClick(e) {
        const b = e.target.closest('[data-sync]');
        if (!b) return;
        const a = b.dataset.sync;
        if (a === 'signin') signIn();
        else if (a === 'reauth') signInAgain();
        else if (a === 'sync') syncNow();
        else if (a === 'signout') signOut();
    }

    // ---------- Start-up ----------
    async function restoreSession() {
        const record = readJSON(KEY.record, null);
        const authResponse = /[#&](code|error)=/.test(location.hash) && /[#&]state=/.test(location.hash);
        if (!record && !authResponse) return;
        try {
            const app = await getPca();
            if (redirectResult && redirectResult.account) {
                const res = redirectResult;
                redirectResult = null;
                onSignedIn(res.account);
                return;
            }
            const acc = (record && record.homeAccountId && app.getAccountByHomeId(record.homeAccountId)) || null;
            if (!acc) { account = null; setStatus('signed-out', record ? 'Sign in again to keep syncing on this device.' : ''); return; }
            account = acc;
            app.setActiveAccount(acc);
            syncNow();
        } catch (e) {
            setStatus('signed-out', friendly(e));
        }
    }

    function start() {
        const body = document.getElementById('syncContent');
        if (body) body.addEventListener('click', onClick);
        if (!configured()) { render(); return; }
        // Fetch the sign-in library ahead of a click so the popup isn't blocked
        document.addEventListener('bb:view', e => { if (e.detail === 'settings') getPca().catch(() => {}); });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && account && Date.now() - lastSyncMs > 30000) syncNow();
        });
        window.addEventListener('online', () => {
            if (account) syncNow();
            else if (readJSON(KEY.record, null)) restoreSession();
        });
        // Coming back (browser Back) from an abandoned sign-in redirect: clear MSAL's in-progress marker
        window.addEventListener('pageshow', e => { if (e.persisted && pca) pca.handleRedirectPromise().catch(() => null); });
        render();
        restoreSession();
    }

    window.BBSync = {
        start, markDirty, syncNow, signIn, signOut, configured,
        status: () => status,
        // Lets tests drive a sync without signing in
        _test: {
            setAccount(a) { account = a; },
            setTokenProvider(fn) { tokenProvider = fn; }
        }
    };
})();
