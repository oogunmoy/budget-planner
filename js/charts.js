/*
 * Budget Builder — tiny SVG chart helpers (no dependencies, theme-aware via CSS variables).
 */
(function (root) {
    'use strict';

    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const money0 = n => (n < 0 ? '−$' : '$') + Math.round(Math.abs(n)).toLocaleString('en-US');
    const short = n => {
        const a = Math.abs(n);
        const s = a >= 1e6 ? (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k' : Math.round(a).toString();
        return (n < 0 ? '−$' : '$') + s;
    };

    // A "nice" tick step (1, 2, 2.5 or 5 × 10^n) for roughly `ticks` intervals
    function niceStep(span, ticks) {
        const raw = Math.max(span, 1e-9) / ticks;
        const p = Math.pow(10, Math.floor(Math.log10(raw)));
        const f = raw / p;
        return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    }

    /**
     * Donut chart.
     * segments: [{ label, value, color }]  (color is a CSS color or var())
     */
    function donut(segments, opts) {
        const o = Object.assign({ size: 190, thickness: 26, centerValue: '', centerLabel: '' }, opts || {});
        const r = (o.size - o.thickness) / 2;
        const c = o.size / 2;
        const circ = 2 * Math.PI * r;
        const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
        const gap = segments.filter(s => s.value > 0).length > 1 ? 2 : 0;
        let offset = 0;
        let arcs = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" style="stroke: var(--surface-3)" stroke-width="${o.thickness}"/>`;
        if (total > 0) {
            for (const s of segments) {
                if (!(s.value > 0)) continue;
                const len = Math.max(0, (s.value / total) * circ - gap);
                arcs += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke-width="${o.thickness}" style="stroke: ${s.color}"
                    stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${c} ${c})">
                    <title>${esc(s.label)}: ${money0(s.value)} (${Math.round(s.value / total * 100)}%)</title></circle>`;
                offset += (s.value / total) * circ;
            }
        }
        return `<svg viewBox="0 0 ${o.size} ${o.size}" role="img" aria-label="${esc(o.centerLabel)}">
            ${arcs}
            <text x="${c}" y="${c - 2}" text-anchor="middle" class="donut-center-value">${esc(o.centerValue)}</text>
            <text x="${c}" y="${c + 17}" text-anchor="middle" class="donut-center-label">${esc(o.centerLabel)}</text>
        </svg>`;
    }

    function donutLegend(segments, total) {
        const t = total || segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
        return segments.filter(s => s.value > 0.005).map(s => `<div class="dl-row">
            <span class="swatch" style="background: ${s.color}"></span>
            <span class="dl-name">${esc(s.label)}</span>
            <span class="dl-pct">${Math.round(s.value / t * 100)}%</span>
            <span class="dl-val">${money0(s.value)}</span>
        </div>`).join('');
    }

    /**
     * Vertical bar chart.
     * items: [{ label, value, color, title, axisLabel }]  axisLabel shows under the bar when set
     * markers: [{ index, text }]  dashed line before bar `index`
     * line: optional array of values drawn as a polyline (e.g. running balance)
     */
    function bars(items, opts) {
        const o = Object.assign({ width: 820, height: 230, markers: [], line: null, barRatio: 0.68 }, opts || {});
        const pad = { top: 16, right: 8, bottom: 26, left: 50 };
        const W = o.width, H = o.height;
        const pw = W - pad.left - pad.right, ph = H - pad.top - pad.bottom;
        const vals = items.map(i => i.value).concat(o.line || []);
        const hi = Math.max(0, ...vals);
        const lo = Math.min(0, ...vals);
        const step = niceStep(hi - lo || 1, 4);
        const maxV = Math.max(step, Math.ceil(hi / step) * step);
        const minV = Math.floor(lo / step) * step;
        const y = v => pad.top + (maxV - v) / (maxV - minV) * ph;
        const step2 = pw / Math.max(1, items.length);
        const bw = Math.max(2, step2 * o.barRatio);

        let g = '';
        for (let v = minV; v <= maxV + step / 2; v += step) {
            const yy = y(v);
            g += `<line x1="${pad.left}" x2="${W - pad.right}" y1="${yy}" y2="${yy}" class="${Math.abs(v) < step / 1000 ? 'axis' : 'grid-line'}"/>`;
            g += `<text x="${pad.left - 8}" y="${yy + 4}" text-anchor="end">${short(Math.abs(v) < step / 1000 ? 0 : v)}</text>`;
        }

        items.forEach((it, i) => {
            const x = pad.left + i * step2 + (step2 - bw) / 2;
            const y0 = y(0), y1 = y(it.value);
            const top = Math.min(y0, y1), h = Math.max(1, Math.abs(y1 - y0));
            const rx = Math.min(4, bw / 3);
            g += `<rect class="bar" x="${x}" y="${top}" width="${bw}" height="${h}" rx="${rx}" style="fill: ${it.color}"><title>${esc(it.title || it.label + ': ' + money0(it.value))}</title></rect>`;
            if (it.axisLabel) g += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(it.axisLabel)}</text>`;
        });

        for (const m of o.markers || []) {
            const x = pad.left + m.index * step2;
            g += `<line x1="${x}" x2="${x}" y1="${pad.top - 6}" y2="${pad.top + ph}" class="marker-line"/>`;
            g += `<text x="${x + 5}" y="${pad.top + 4}" class="marker-text">${esc(m.text)}</text>`;
        }

        if (o.line && o.line.length) {
            const pts = o.line.map((v, i) => `${pad.left + i * step2 + step2 / 2},${y(v)}`).join(' ');
            g += `<polyline points="${pts}" fill="none" style="stroke: var(--accent)" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>`;
            o.line.forEach((v, i) => {
                g += `<circle cx="${pad.left + i * step2 + step2 / 2}" cy="${y(v)}" r="3.2" style="fill: var(--surface); stroke: var(--accent)" stroke-width="2"><title>Running balance: ${money0(v)}</title></circle>`;
            });
        }
        return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">${g}</svg>`;
    }

    root.Charts = { donut, donutLegend, bars, money0, short };
})(typeof globalThis !== 'undefined' ? globalThis : this);
