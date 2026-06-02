/* FIRE Planner — assumptions page (assumptions.html).
 *
 * Wires the SWR / inflation / tax sliders, persists them via config.js, and
 * shows a live income preview based on the projection saved by the dashboard.
 * Shared helpers (loadSettings, saveSettings, computeIncome, formatCurrency…)
 * come from config.js, which loads first.
 */

// Slider id -> { setting key, label id, how to render the value }
const SLIDERS = [
    { id: 'swr', key: 'swr', labelId: 'swrLabel', fmt: (v) => v.toFixed(1) + '%' },
    { id: 'inflation', key: 'inflation', labelId: 'inflationLabel', fmt: (v) => v + '%' },
    { id: 'tax', key: 'tax', labelId: 'taxLabel', fmt: (v) => v + '%' },
];

function currentSettings() {
    const s = {};
    for (const { id, key } of SLIDERS) {
        s[key] = parseNumber(document.getElementById(id).value);
    }
    return s;
}

function renderPreview(settings) {
    // Keep slider value labels in sync.
    for (const { id, labelId, fmt } of SLIDERS) {
        document.getElementById(labelId).textContent = fmt(
            parseNumber(document.getElementById(id).value)
        );
    }

    const projection = loadProjection();

    // No projection saved yet (dashboard never opened) — show placeholders.
    if (!projection || !projection.finalValue) {
        const dash = '—';
        ['heroValue', 'grossRow', 'taxRow', 'netRow', 'inflationRow', 'realNetRow']
            .forEach((id) => (document.getElementById(id).textContent = dash));
        document.getElementById('summary').textContent =
            'Open the dashboard first so we can base this preview on your projected portfolio.';
        return;
    }

    const { finalValue, years } = projection;
    const income = computeIncome(finalValue, years, settings);

    document.getElementById('heroValue').textContent =
        formatCurrency(income.realNetMonthly);

    document.getElementById('grossRow').textContent =
        '₹' + formatCurrency(income.grossAnnual);
    document.getElementById('taxRowLabel').textContent =
        `Estimated Tax (${settings.tax}%)`;
    document.getElementById('taxRow').textContent =
        '- ₹' + formatCurrency(income.taxAnnual);
    document.getElementById('netRow').textContent =
        '₹' + formatCurrency(income.netAnnual);

    document.getElementById('inflationRowLabel').textContent =
        `Over ${years} yrs @ ${settings.inflation}%`;
    document.getElementById('inflationRow').textContent =
        '- ₹' + formatCurrency(income.netAnnual - income.realNetAnnual);
    document.getElementById('realNetRow').textContent =
        '₹' + formatCurrency(income.realNetAnnual);

    document.getElementById('summary').textContent =
        `Based on a projected portfolio of ₹${formatCompact(finalValue)} and a ` +
        `${settings.swr}% withdrawal rate, you'd draw ₹${formatCurrency(income.grossAnnual)} ` +
        `per year. After ${settings.tax}% tax and ${settings.inflation}% inflation over ` +
        `${years} years, that's about ₹${formatCurrency(income.realNetMonthly)}/mo in ` +
        `today's purchasing power.`;
}

function onSliderInput() {
    const settings = currentSettings();
    saveSettings(settings);
    renderPreview(settings);
}

function init() {
    const settings = loadSettings();

    // Restore saved values into the sliders.
    for (const { id, key } of SLIDERS) {
        const el = document.getElementById(id);
        el.value = settings[key];
        el.addEventListener('input', onSliderInput);
    }

    renderPreview(settings);
}

document.addEventListener('DOMContentLoaded', init);
