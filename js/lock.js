/*
 * Budget Builder — app lock.
 *
 * Asks for the device's own unlock (Face ID, Touch ID, fingerprint, Windows Hello or device PIN)
 * when the app opens and after it's been in the background for a while. Uses a passkey created
 * on this device (WebAuthn, platform authenticator, user verification required); nothing leaves
 * the device. It's a privacy screen against someone using your phone or computer — it doesn't
 * encrypt the data the browser stores.
 */
(function () {
    'use strict';

    const KEY = 'bb-lock';
    const AWAY_CHOICES = [[0, 'Immediately'], [1, 'After 1 minute'], [5, 'After 5 minutes'], [15, 'After 15 minutes']];
    const root = document.documentElement;
    const waiting = [];
    let settings = read();
    let locked = !!settings;
    let hiddenAt = 0;
    let busy = false;
    let supportedCache = null;

    function read() {
        try {
            const s = JSON.parse(localStorage.getItem(KEY) || 'null');
            return s && Array.isArray(s.credentialIds) && s.credentialIds.length ? s : null;
        } catch (e) { return null; }
    }
    function save(s) {
        settings = s;
        try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
    }

    const toB64u = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
    const random = n => crypto.getRandomValues(new Uint8Array(n));

    async function supported() {
        if (supportedCache !== null) return supportedCache;
        try {
            supportedCache = !!(window.isSecureContext && window.PublicKeyCredential &&
                PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable &&
                await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
        } catch (e) { supportedCache = false; }
        return supportedCache;
    }

    async function createPasskey() {
        const cred = await navigator.credentials.create({
            publicKey: {
                rp: { name: 'Budget Builder' },
                user: { id: random(16), name: 'Budget Builder', displayName: 'Budget Builder app lock' },
                challenge: random(32),
                pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
                authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
                timeout: 60000,
                attestation: 'none'
            }
        });
        return toB64u(cred.rawId);
    }

    // Resolves only if the device checked it's you (the authenticator's "user verified" flag)
    async function verify() {
        const assertion = await navigator.credentials.get({
            publicKey: {
                challenge: random(32),
                allowCredentials: settings.credentialIds.map(id => ({ type: 'public-key', id: fromB64u(id), transports: ['internal', 'hybrid'] })),
                userVerification: 'required',
                timeout: 60000
            }
        });
        const flags = new Uint8Array(assertion.response.authenticatorData)[32];
        if (!(flags & 0x04) || !settings.credentialIds.includes(toB64u(assertion.rawId))) throw new Error('Your device didn\'t confirm it was you.');
    }

    // ---------- Locking ----------
    function applyLocked() {
        root.classList.toggle('locked', locked);
        const app = document.querySelector('.app');
        if (app) app.inert = locked;
        const modal = document.getElementById('whatIfModal');
        if (modal) modal.inert = locked;
        const screen = document.getElementById('lockScreen');
        if (screen) screen.hidden = !locked;
        if (locked) {
            const btn = document.getElementById('unlockBtn');
            if (btn) setTimeout(() => btn.focus(), 0);
        }
    }

    function lock() {
        if (!settings) return;
        locked = true;
        setMessage('');
        applyLocked();
    }

    async function unlock() {
        if (busy || !settings) return;
        busy = true;
        setMessage('');
        try {
            await verify();
            locked = false;
            applyLocked();
            while (waiting.length) waiting.shift()();
        } catch (e) {
            setMessage(e && e.name === 'NotAllowedError' ? 'Not unlocked. Tap Unlock to try again.' : (e && e.message) || "Couldn't unlock.");
        } finally {
            busy = false;
        }
    }

    function whenUnlocked(fn) {
        if (locked) waiting.push(fn); else fn();
    }

    function eraseThisDevice() {
        if (!confirm("Erase Budget Builder's data on this device?\n\nThis removes your plans, saved plans and sign-in from this browser only. If you use OneDrive sync, your plans are still there — sign in again (with your password) to get them back.")) return;
        try {
            localStorage.clear();
            sessionStorage.clear();
            // The next Microsoft sign-in asks for the password, not just which account
            localStorage.setItem('bb-fresh-login', '1');
        } catch (e) { /* storage unavailable */ }
        try {
            if (indexedDB.databases) indexedDB.databases().then(dbs => dbs.forEach(d => d.name && indexedDB.deleteDatabase(d.name))).catch(() => {});
        } catch (e) { /* not supported */ }
        location.reload();
    }

    function setMessage(text) {
        const el = document.getElementById('lockMsg');
        if (el) el.textContent = text;
    }

    // ---------- Settings panel ----------
    async function enable() {
        if (busy) return;
        busy = true;
        try {
            const id = await createPasskey();
            save({ credentialIds: [id], lockAfterMinutes: 1, createdAt: new Date().toISOString() });
            showToast('App lock is on for this device');
        } catch (e) {
            showToast(e && e.name === 'NotAllowedError' ? 'App lock wasn\'t turned on' : "Couldn't turn on app lock: " + ((e && e.message) || e));
        } finally {
            busy = false;
            render();
        }
    }

    function disable() {
        if (!confirm('Turn off app lock on this device? Anyone using this device will be able to open Budget Builder.')) return;
        save(null);
        locked = false;
        applyLocked();
        render();
        showToast('App lock is off for this device');
    }

    async function render() {
        const body = document.getElementById('lockContent');
        const meta = document.getElementById('lockStatusMeta');
        const quick = document.getElementById('lockNowBtn');
        if (quick) quick.classList.toggle('hidden', !settings);
        if (meta) meta.textContent = settings ? 'On' : 'Off';
        if (!body) return;
        if (settings) {
            const away = settings.lockAfterMinutes;
            body.innerHTML = `<p class="sync-text">On for this device. Budget Builder asks for your Face ID, fingerprint, Windows Hello or device PIN when it opens and when you come back to it.</p>
                <div class="field" style="max-width: 260px; margin-bottom: 0.85rem;">
                    <label for="lockAfter">Lock when I leave the app</label>
                    <select id="lockAfter">${AWAY_CHOICES.map(([m, label]) => `<option value="${m}"${m === away ? ' selected' : ''}>${label}</option>`).join('')}</select>
                </div>
                <div class="btn-row"><button type="button" class="btn" data-lock="now">Lock now</button><button type="button" class="btn" data-lock="off">Turn off</button></div>
                <div class="hint" style="margin-top: 0.6rem;">Each device has its own lock. It hides your numbers from anyone using this device; keep a screen lock on the device too.</div>`;
            return;
        }
        const ok = await supported();
        body.innerHTML = ok
            ? `<p class="sync-text">Ask for Face ID, fingerprint, Windows Hello or your device PIN whenever Budget Builder opens, so someone using your phone or computer can't see your numbers. Nothing leaves this device.</p>
               <div class="btn-row"><button type="button" class="btn primary" data-lock="on">Turn on app lock</button></div>`
            : `<p class="sync-text">This browser can't use a built-in lock (Face ID, fingerprint, Windows Hello or device PIN) here. Keep a screen lock on your device to keep your plans private.</p>`;
    }

    function onClick(e) {
        const b = e.target.closest('[data-lock]');
        if (!b) return;
        const a = b.dataset.lock;
        if (a === 'on') enable();
        else if (a === 'off') disable();
        else if (a === 'now') lock();
    }

    function onChange(e) {
        if (e.target.id !== 'lockAfter' || !settings) return;
        save(Object.assign({}, settings, { lockAfterMinutes: parseInt(e.target.value, 10) || 0 }));
    }

    function init() {
        applyLocked();
        render();
        const body = document.getElementById('lockContent');
        if (body) { body.addEventListener('click', onClick); body.addEventListener('change', onChange); }
        const unlockBtn = document.getElementById('unlockBtn');
        if (unlockBtn) unlockBtn.addEventListener('click', unlock);
        const reset = document.getElementById('lockReset');
        if (reset) reset.addEventListener('click', eraseThisDevice);
        const quick = document.getElementById('lockNowBtn');
        if (quick) quick.addEventListener('click', lock);

        document.addEventListener('visibilitychange', () => {
            if (!settings || locked) return;
            if (document.visibilityState === 'hidden') {
                hiddenAt = Date.now();
                // Lock before the app switcher takes its snapshot
                if (settings.lockAfterMinutes === 0) lock();
            } else if (hiddenAt && Date.now() - hiddenAt >= settings.lockAfterMinutes * 60000) {
                lock();
            }
        });
        // Restored from the back/forward cache: treat it like reopening the app
        window.addEventListener('pageshow', e => { if (e.persisted && settings) lock(); });
    }

    window.AppLock = { init, lock, unlock, whenUnlocked, isLocked: () => locked, isOn: () => !!settings };
})();
