/* FIRE Planner — What-If page (whatif.html).
 *
 * Compares your current plan against the same plan with a one-time extra amount
 * invested this year: the net-worth delta at your target age, a side-by-side
 * chart, and how much sooner each milestone is reached. Shared helpers (project,
 * parseDashboardInputs, loadMilestones, formatters) come from config.js.
 */

const HORIZON_AGE = 100;   // project this far to time long-term milestones
const MAX_PAIRS = 14;      // bar-pairs shown on the comparison chart
const EXTRA_KEY = 'firePlanner.whatifExtra';

// --- small helpers ----------------------------------------------------------

function loadExtra() {
    try {
        const raw = localStorage.getItem(EXTRA_KEY);
        return raw == null ? 100000 : parseCurrency(raw);
    } catch (e) {
        return 100000;
    }
}

function saveExtra(amount) {
    try {
        localStorage.setItem(EXTRA_KEY, String(amount));
    } catch (e) {
        /* ignore */
    }
}

function firstAgeToReach(series, amount) {
    const p = series.find((pt) => pt.value >= amount);
    return p ? p.age : null;
}

function yearForAge(age, currentAge) {
    return new Date().getFullYear() + Math.round(age - currentAge);
}

function sampleIndices(n, maxItems) {
    if (n <= maxItems) return Array.from({ length: n }, (_, i) => i);
    const out = [];
    const step = (n - 1) / (maxItems - 1);
    for (let i = 0; i < maxItems; i++) out.push(Math.round(i * step));
    return out;
}

// --- rendering --------------------------------------------------------------

function renderBasis(base) {
    document.getElementById('basisCard').innerHTML = '';
    const rows = [
        ['Current net worth', '₹' + formatCurrency(base.netWorth)],
        ['Monthly savings', '₹' + formatCurrency(base.monthlySavings)],
        ['Annual return', base.annualReturnPct + '%'],
        ['Target age', base.targetAge + ' yrs'],
    ];
    const frag = document.createDocumentFragment();
    for (const [k, v] of rows) {
        const row = document.createElement('div');
        row.className = 'basis-row';
        const kEl = document.createElement('span');
        kEl.className = 'k';
        kEl.textContent = k;
        const vEl = document.createElement('span');
        vEl.className = 'v';
        vEl.textContent = v;
        row.append(kEl, vEl);
        frag.appendChild(row);
    }
    document.getElementById('basisCard').appendChild(frag);
}

function renderChart(baseSeries, boostSeries, base, max) {
    const viewport = document.getElementById('chartViewport');
    viewport.innerHTML = '';

    const idxs = sampleIndices(baseSeries.length, MAX_PAIRS);
    for (const i of idxs) {
        const pair = document.createElement('div');
        pair.className = 'chart-pair';

        const year = yearForAge(baseSeries[i].age, base.currentAge);

        const baseBar = document.createElement('div');
        baseBar.className = 'bar base';
        baseBar.style.height = Math.max(1, (baseSeries[i].value / max) * 100) + '%';
        baseBar.setAttribute('data-val', `${year} · current: ₹${formatCompact(baseSeries[i].value)}`);

        const boostBar = document.createElement('div');
        boostBar.className = 'bar boost';
        boostBar.style.height = Math.max(1, (boostSeries[i].value / max) * 100) + '%';
        boostBar.setAttribute('data-val', `${year} · with extra: ₹${formatCompact(boostSeries[i].value)}`);

        pair.append(baseBar, boostBar);
        viewport.appendChild(pair);
    }

    // X-axis: four evenly spaced calendar years.
    const labels = document.getElementById('chartLabels');
    labels.innerHTML = '';
    const span = base.targetAge - base.currentAge;
    [0, 1 / 3, 2 / 3, 1].forEach((f) => {
        const span_ = document.createElement('span');
        span_.textContent = yearForAge(base.currentAge + span * f, base.currentAge);
        labels.appendChild(span_);
    });
}

function renderFastForward(base, baseFull, boostFull, extra) {
    const list = document.getElementById('ffList');
    list.innerHTML = '';

    const upcoming = loadMilestones()
        .filter((m) => m.amount > base.netWorth)
        .sort((a, b) => a.amount - b.amount)
        .slice(0, 4);

    if (!upcoming.length) {
        const p = document.createElement('p');
        p.style.cssText = 'font-size:14px;color:var(--text-muted);';
        p.textContent = 'No upcoming milestones configured.';
        list.appendChild(p);
        return;
    }

    for (const m of upcoming) {
        const ageBase = firstAgeToReach(baseFull, m.amount);
        const ageBoost = firstAgeToReach(boostFull, m.amount);

        const row = document.createElement('div');
        row.className = 'ff-row';

        const name = document.createElement('span');
        name.className = 'ff-name';
        name.textContent = `${m.label} · ₹${formatCompact(m.amount)}`;

        const saved = document.createElement('span');
        const savedYears = ageBase != null && ageBoost != null ? ageBase - ageBoost : null;
        if (extra <= 0) {
            saved.className = 'ff-saved none';
            saved.textContent = '—';
        } else if (savedYears == null) {
            saved.className = 'ff-saved none';
            saved.textContent = 'out of range';
        } else if (savedYears <= 0) {
            saved.className = 'ff-saved none';
            saved.textContent = 'same year';
        } else {
            saved.className = 'ff-saved';
            saved.textContent = `${savedYears} yr${savedYears > 1 ? 's' : ''} sooner`;
            if (ageBoost != null) name.title = `Age ${ageBase} → ${ageBoost}`;
        }

        row.append(name, saved);
        list.appendChild(row);
    }
}

function recompute() {
    const base = parseDashboardInputs(loadInputs());
    const extra = parseCurrency(document.getElementById('extra').value);
    const boost = { ...base, netWorth: base.netWorth + extra };

    // Chart series, to the target age.
    const baseSeries = project(base, 'year');
    const boostSeries = project(boost, 'year');
    const baseFinal = baseSeries[baseSeries.length - 1].value;
    const boostFinal = boostSeries[boostSeries.length - 1].value;
    const delta = boostFinal - baseFinal;
    const years = base.targetAge - base.currentAge;

    // Long-horizon series for milestone timing (beyond the FIRE age if needed).
    const horizonBase = { ...base, targetAge: Math.max(base.targetAge, HORIZON_AGE) };
    const horizonBoost = { ...boost, targetAge: Math.max(boost.targetAge, HORIZON_AGE) };
    const baseFull = project(horizonBase, 'year');
    const boostFull = project(horizonBoost, 'year');

    // Summary
    document.getElementById('targetAgeLabel').textContent = base.targetAge;
    document.getElementById('baseFinal').innerHTML = '₹' + formatCompact(baseFinal);
    document.getElementById('boostFinal').innerHTML = '₹' + formatCompact(boostFinal);
    document.getElementById('deltaFinal').innerHTML =
        (delta > 0 ? '+₹' : '₹') + formatCompact(delta);

    const badge = document.getElementById('deltaBadge');
    if (extra > 0) {
        const multiple = delta / extra;
        badge.textContent = `${multiple.toFixed(1)}× your extra`;
        badge.style.display = '';
    } else {
        badge.style.display = 'none';
    }

    // Chart (scaled to the larger trajectory).
    renderChart(baseSeries, boostSeries, base, Math.max(boostFinal, 1));

    // Milestone fast-forward
    renderFastForward(base, baseFull, boostFull, extra);

    // Compound effect copy
    const compound = document.getElementById('compoundText');
    if (extra <= 0) {
        compound.textContent = 'Enter an amount above to see how it compounds over time.';
    } else {
        const multiple = delta / extra;
        compound.textContent =
            `Your extra ₹${formatCurrency(extra)} invested today grows to about ` +
            `₹${formatCompact(delta)} by age ${base.targetAge} — roughly ` +
            `${multiple.toFixed(1)}× your money over ${years} years at ` +
            `${base.annualReturnPct}% returns.`;
    }

    renderBasis(base);
}

// --- init -------------------------------------------------------------------

function init() {
    const extraInput = document.getElementById('extra');
    extraInput.value = formatCurrency(loadExtra());

    extraInput.addEventListener('input', () => {
        saveExtra(parseCurrency(extraInput.value));
        recompute();
    });
    extraInput.addEventListener('blur', () => {
        extraInput.value = formatCurrency(parseCurrency(extraInput.value));
    });

    // React to dashboard / milestone changes from another tab.
    window.addEventListener('storage', (e) => {
        if (e.key === INPUTS_KEY || e.key === MILESTONES_KEY) recompute();
    });

    recompute();
}

document.addEventListener('DOMContentLoaded', init);
