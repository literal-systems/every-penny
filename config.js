/* Shared helpers + persisted assumptions for the FIRE Planner.
 *
 * Loaded by BOTH index.html (dashboard) and assumptions.html (settings) so the two
 * pages agree on number formatting and on the SWR / inflation / tax values.
 *
 * Currency: Indian numbering system (lakh/crore), ₹ symbol.
 * Percentages: "." as a decimal point (6.5 = 6.5%).
 */

// --- persisted assumptions --------------------------------------------------

const SETTINGS_KEY = 'firePlanner.settings';
const PROJECTION_KEY = 'firePlanner.projection';
const INPUTS_KEY = 'firePlanner.inputs';
const MILESTONES_KEY = 'firePlanner.milestones';
const CHART_MODE_KEY = 'firePlanner.chartMode';

// India-sensible defaults.
const DEFAULT_SETTINGS = {
    swr: 3.5, // safe withdrawal rate, %
    inflation: 6.5, // annual inflation, %
    tax: 12.5, // capital gains tax on withdrawals, %
};

function loadSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (!raw) return { ...DEFAULT_SETTINGS };
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (e) {
        return { ...DEFAULT_SETTINGS };
    }
}

function saveSettings(settings) {
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
        /* storage unavailable (e.g. file:// in some browsers) — ignore */
    }
}

// The dashboard writes its projection result here so the settings page can
// preview the income impact without recomputing the whole projection.
function loadProjection() {
    try {
        const raw = localStorage.getItem(PROJECTION_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function saveProjection(projection) {
    try {
        localStorage.setItem(PROJECTION_KEY, JSON.stringify(projection));
    } catch (e) {
        /* ignore */
    }
}

// The dashboard's raw input field values (as strings, so formatting is kept),
// so they survive a reload / navigating to the settings page and back.
function loadInputs() {
    try {
        const raw = localStorage.getItem(INPUTS_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function saveInputs(inputs) {
    try {
        localStorage.setItem(INPUTS_KEY, JSON.stringify(inputs));
    } catch (e) {
        /* ignore */
    }
}

// Configurable net-worth milestones (label + target amount). Forward-looking:
// the milestones page only shows targets the user hasn't reached yet.
const DEFAULT_MILESTONES = [
    { label: 'Foundation', amount: 5_000_000 },        // ₹50 L
    { label: 'First Crore', amount: 10_000_000 },      // ₹1 Cr
    { label: 'Mid-Way Point', amount: 50_000_000 },    // ₹5 Cr
    { label: 'Financial Freedom', amount: 100_000_000 }, // ₹10 Cr
];

function loadMilestones() {
    try {
        const raw = localStorage.getItem(MILESTONES_KEY);
        if (!raw) return DEFAULT_MILESTONES.map((m) => ({ ...m }));
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : DEFAULT_MILESTONES.map((m) => ({ ...m }));
    } catch (e) {
        return DEFAULT_MILESTONES.map((m) => ({ ...m }));
    }
}

function saveMilestones(milestones) {
    try {
        localStorage.setItem(MILESTONES_KEY, JSON.stringify(milestones));
    } catch (e) {
        /* ignore */
    }
}

// Chart resolution preference: 'year' | 'month'.
function loadChartMode() {
    try {
        return localStorage.getItem(CHART_MODE_KEY) === 'month' ? 'month' : 'year';
    } catch (e) {
        return 'year';
    }
}

function saveChartMode(mode) {
    try {
        localStorage.setItem(CHART_MODE_KEY, mode);
    } catch (e) {
        /* ignore */
    }
}

// --- formatting helpers -----------------------------------------------------

// "8,50,000" -> 850000 ; ignores anything that isn't a digit.
function parseCurrency(value) {
    const digits = String(value).replace(/[^\d]/g, '');
    return digits === '' ? 0 : parseInt(digits, 10);
}

// "6.5" -> 6.5 ; returns 0 for blanks/invalid.
function parseNumber(value) {
    const n = parseFloat(String(value).replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
}

// 850000 -> "8,50,000" (Indian grouping)
function formatCurrency(value) {
    return Math.round(value).toLocaleString('en-IN');
}

// Compact Indian labels: 12450000 -> "1.2 Cr" / 850000 -> "8.5 L"
function formatCompact(value) {
    if (value >= 10_000_000) return (value / 10_000_000).toFixed(1) + ' Cr';
    if (value >= 100_000) return (value / 100_000).toFixed(1) + ' L';
    if (value >= 1_000) return Math.round(value / 1_000) + 'k';
    return String(Math.round(value));
}

// --- dashboard inputs + projection (shared across pages) --------------------

// Defaults mirror the initial values in index.html.
const DEFAULT_INPUTS = {
    currentAge: '32',
    netWorth: '8,50,000',
    monthlySavings: '12,500',
    annualIncrease: '2',
    annualReturn: '6.5',
    targetAge: '55',
};

// Turn raw field values (strings keyed by input id) into numbers for projecting.
function parseDashboardInputs(raw) {
    const r = { ...DEFAULT_INPUTS, ...(raw || {}) };
    return {
        currentAge: parseNumber(r.currentAge),
        netWorth: parseCurrency(r.netWorth),
        monthlySavings: parseCurrency(r.monthlySavings),
        annualIncreasePct: parseNumber(r.annualIncrease),
        annualReturnPct: parseNumber(r.annualReturn),
        targetAge: parseNumber(r.targetAge),
    };
}

// Projects net worth from "today" to the target age, stepping either once per
// year or once per month. Returns a list of { age, value } points (index 0 is
// today); `age` is fractional in monthly mode (e.g. 32.5 = age 32 + 6 months).
function project(inputs, granularity) {
    const {
        currentAge,
        netWorth,
        monthlySavings,
        annualIncreasePct,
        annualReturnPct,
        targetAge,
    } = inputs;

    const years = Math.max(0, Math.round(targetAge - currentAge));
    const increaseRate = annualIncreasePct / 100;

    const points = [{ age: currentAge, value: netWorth }];
    let balance = netWorth;

    if (granularity === 'month') {
        // Convert the annual return to an equivalent monthly rate.
        const monthlyReturn = Math.pow(1 + annualReturnPct / 100, 1 / 12) - 1;
        let monthlyContribution = monthlySavings;
        const months = years * 12;
        for (let m = 1; m <= months; m++) {
            balance = balance * (1 + monthlyReturn) + monthlyContribution;
            if (m % 12 === 0) monthlyContribution *= 1 + increaseRate; // yearly bump
            points.push({ age: currentAge + m / 12, value: balance });
        }
    } else {
        const returnRate = annualReturnPct / 100;
        let yearlyContribution = monthlySavings * 12;
        for (let y = 1; y <= years; y++) {
            balance = balance * (1 + returnRate) + yearlyContribution;
            yearlyContribution *= 1 + increaseRate; // savings grow each year
            points.push({ age: currentAge + y, value: balance });
        }
    }

    return points;
}

// --- income math (shared so dashboard & settings stay consistent) -----------

// Given a future portfolio value and the assumptions, break down the income.
// `years` is the horizon used to discount future money back to today's value.
function computeIncome(finalValue, years, settings) {
    const grossAnnual = finalValue * (settings.swr / 100);
    const taxAnnual = grossAnnual * (settings.tax / 100);
    const netAnnual = grossAnnual - taxAnnual;

    // Discount net income to today's purchasing power.
    const inflationFactor = Math.pow(1 + settings.inflation / 100, Math.max(0, years));
    const realNetAnnual = netAnnual / inflationFactor;

    return {
        grossAnnual,
        taxAnnual,
        netAnnual,
        realNetAnnual,
        grossMonthly: grossAnnual / 12,
        taxMonthly: taxAnnual / 12,
        netMonthly: netAnnual / 12,
        realNetMonthly: realNetAnnual / 12,
    };
}
