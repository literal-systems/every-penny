/* FIRE Planner — dashboard projection logic and rendering.
 *
 * Shared helpers (parseCurrency, formatCurrency, computeIncome, the persisted
 * SWR / inflation / tax settings, …) live in config.js, which loads first.
 */

const MAX_BARS = 28; // cap the number of chart bars so long horizons stay readable

// Chart resolution, toggled by the Year/Month pill under the chart (persisted).
let chartGranularity = loadChartMode(); // 'year' | 'month'

// The dashboard input fields, in DOM order. Used for both wiring and persistence.
const FIELD_IDS = [
    'currentAge',
    'netWorth',
    'monthlySavings',
    'annualIncrease',
    'annualReturn',
    'targetAge',
];

// --- core projection --------------------------------------------------------

// project(), parseDashboardInputs() and the formatters live in config.js.

// Downsample a list of points to at most MAX_BARS, always keeping first & last.
function sample(points) {
    const n = points.length;
    if (n <= MAX_BARS) return points;

    const out = [];
    const step = (n - 1) / (MAX_BARS - 1);
    for (let i = 0; i < MAX_BARS; i++) {
        out.push(points[Math.round(i * step)]);
    }
    return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A projected age -> a calendar label relative to today. In month mode it's
// "Jun 2031"; in year mode it's just "2031".
function dateLabel(age, currentAge) {
    const offsetMonths = Math.round((age - currentAge) * 12);
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
    return chartGranularity === 'month'
        ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
        : `${d.getFullYear()}`;
}

// --- rendering --------------------------------------------------------------

function readInputs() {
    const raw = Object.fromEntries(
        FIELD_IDS.map((id) => [id, document.getElementById(id).value])
    );
    return parseDashboardInputs(raw);
}

function renderChart(points, currentAge, max) {
    const container = document.getElementById('chartContainer');
    container.innerHTML = '';

    // For each forward-looking milestone, find the first bar that reaches it,
    // so we can highlight that month/year. Maps point index -> [milestone labels].
    const netWorthNow = points[0].value;
    const goalsByIndex = {};
    loadMilestones()
        .filter((m) => m.amount > netWorthNow)
        .sort((a, b) => a.amount - b.amount)
        .forEach((m) => {
            const idx = points.findIndex((p) => p.value >= m.amount);
            if (idx !== -1) (goalsByIndex[idx] = goalsByIndex[idx] || []).push(m.label);
        });

    points.forEach((p, i) => {
        const bar = document.createElement('div');
        // First point is "today" (active); everything after is projected.
        let cls = 'chart-bar' + (i === 0 ? '' : ' projected');
        const goals = goalsByIndex[i];
        if (goals) cls += ' milestone';
        bar.className = cls;

        const heightPct = Math.max(2, (p.value / max) * 100);
        bar.style.height = heightPct + '%';

        let tip = `${dateLabel(p.age, currentAge)}: ₹${formatCompact(p.value)}`;
        if (goals) tip += ` · 🎯 ${goals.join(', ')}`;
        bar.setAttribute('data-val', tip);

        container.appendChild(bar);
    });
}

function renderMilestones(points) {
    const netWorthNow = points[0].value;
    // Forward-looking only: targets not yet reached, lowest first.
    const upcoming = loadMilestones()
        .filter((m) => m.amount > netWorthNow)
        .sort((a, b) => a.amount - b.amount);

    const lines = [];
    for (const m of upcoming) {
        const point = points.find((p) => p.value >= m.amount);
        if (point) lines.push(`₹${formatCompact(m.amount)} by age ${point.age}`);
        if (lines.length >= 3) break; // keep the card compact
    }

    const el = document.getElementById('milestones');
    if (lines.length) {
        el.innerHTML = lines.join('<br>');
    } else {
        el.textContent = 'Add a target or extend your horizon to see upcoming milestones.';
    }
}

function update() {
    const inputs = readInputs();

    // Keep the slider label in sync.
    document.getElementById('annualIncreaseLabel').textContent =
        inputs.annualIncreasePct + '%';

    // Metrics & milestones always use the yearly series (clean integer ages).
    const yearly = project(inputs, 'year');
    const finalValue = yearly[yearly.length - 1].value;
    const years = yearly.length - 1;

    // Hero metric
    document.getElementById('metricLabel').textContent =
        `Projected Net Worth at Age ${inputs.targetAge}`;
    document.getElementById('metricValue').textContent = formatCurrency(finalValue);

    // Chart uses the currently selected granularity (year or month).
    const series = chartGranularity === 'month' ? project(inputs, 'month') : yearly;
    const chartMax = Math.max(...series.map((p) => p.value), 1);
    renderChart(sample(series), inputs.currentAge, chartMax);
    document.getElementById('chartStartLabel').textContent =
        dateLabel(inputs.currentAge, inputs.currentAge);
    document.getElementById('chartEndLabel').textContent =
        dateLabel(inputs.targetAge, inputs.currentAge);

    // Passive income — accounts for SWR, capital-gains tax and inflation
    // (all configurable on the settings page). Shown as monthly net income in
    // today's purchasing power.
    const settings = loadSettings();
    const income = computeIncome(finalValue, years, settings);
    document.getElementById('passiveIncome').textContent =
        '₹' + formatCurrency(income.realNetMonthly) + '/mo';
    const desc = document.getElementById('passiveIncomeDesc');
    if (desc) {
        desc.textContent =
            `Monthly net income at a ${settings.swr}% withdrawal rate, after ` +
            `${settings.tax}% tax, in today's money (${settings.inflation}% inflation).`;
    }

    // Persist the projection so the settings page can preview income impact,
    // and the raw field values so they survive a reload / round-trip to settings.
    saveProjection({ finalValue, years });
    saveInputs(
        Object.fromEntries(
            FIELD_IDS.map((id) => [id, document.getElementById(id).value])
        )
    );

    // Milestones
    renderMilestones(yearly);
}

// --- wiring -----------------------------------------------------------------

// Reformat a currency field to grouped form on blur ("850000" -> "8,50,000").
function attachCurrencyFormatting(id) {
    const el = document.getElementById(id);
    el.addEventListener('blur', () => {
        el.value = formatCurrency(parseCurrency(el.value));
        update();
    });
}

function init() {
    // Restore previously saved field values (survives reload / settings round-trip).
    const saved = loadInputs();
    if (saved) {
        FIELD_IDS.forEach((id) => {
            if (saved[id] != null) document.getElementById(id).value = saved[id];
        });
    }

    FIELD_IDS.forEach((id) => {
        const el = document.getElementById(id);
        el.addEventListener('input', update);
    });

    attachCurrencyFormatting('netWorth');
    attachCurrencyFormatting('monthlySavings');

    // Card arrows open their respective detail pages.
    const NAV = {
        passiveIncomeBtn: 'assumptions.html',
        milestonesBtn: 'milestones.html',
    };
    Object.entries(NAV).forEach(([id, href]) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', () => (window.location.href = href));
    });

    // Year/Month toggle for the chart (restores + persists the choice).
    const granularityLabel = document.getElementById('granularityLabel');
    if (granularityLabel) {
        granularityLabel.textContent = chartGranularity === 'year' ? 'Year' : 'Month';
    }
    const toggle = document.getElementById('granularityToggle');
    if (toggle) {
        toggle.addEventListener('click', () => {
            chartGranularity = chartGranularity === 'year' ? 'month' : 'year';
            saveChartMode(chartGranularity);
            if (granularityLabel) {
                granularityLabel.textContent = chartGranularity === 'year' ? 'Year' : 'Month';
            }
            update();
        });
    }

    // Re-render when settings or milestones change in another tab...
    window.addEventListener('storage', (e) => {
        if (e.key === SETTINGS_KEY || e.key === MILESTONES_KEY) update();
    });
    // ...or when this page is restored from the back/forward cache.
    window.addEventListener('pageshow', update);

    update();
}

document.addEventListener('DOMContentLoaded', init);
