/* FIRE Planner — milestones page (milestones.html).
 *
 * Lets the user configure net-worth targets (label + amount, persisted via
 * config.js) and shows a forward-looking timeline projecting when each
 * not-yet-reached target will be hit. Shared helpers (project,
 * parseDashboardInputs, loadMilestones/saveMilestones, formatters) come from
 * config.js, which loads first.
 */

// Project far enough ahead to place even long-term targets.
const HORIZON_AGE = 100;

let milestones = loadMilestones();

// Build the yearly net-worth series + the parsed inputs it's based on.
function getProjection() {
    const inputs = parseDashboardInputs(loadInputs());
    const horizon = { ...inputs, targetAge: Math.max(inputs.targetAge, HORIZON_AGE) };
    return { inputs, series: project(horizon, 'year') };
}

function persist() {
    saveMilestones(milestones);
}

// --- left panel: configurable editor ---------------------------------------

function renderEditor() {
    const container = document.getElementById('editorRows');
    container.innerHTML = '';

    milestones.forEach((m, i) => {
        const row = document.createElement('div');
        row.className = 'editor-row';

        const label = document.createElement('input');
        label.type = 'text';
        label.className = 'label-input';
        label.placeholder = 'Label';
        label.value = m.label;
        label.addEventListener('input', () => {
            milestones[i].label = label.value;
            persist();
            renderTimeline();
        });

        const amount = document.createElement('input');
        amount.type = 'text';
        amount.className = 'amount-input';
        amount.inputMode = 'numeric';
        amount.placeholder = '₹ amount';
        amount.value = m.amount ? formatCurrency(m.amount) : '';
        amount.addEventListener('input', () => {
            milestones[i].amount = parseCurrency(amount.value);
            persist();
            renderTimeline();
        });
        amount.addEventListener('blur', () => {
            amount.value = milestones[i].amount ? formatCurrency(milestones[i].amount) : '';
        });

        const remove = document.createElement('button');
        remove.className = 'remove-btn';
        remove.type = 'button';
        remove.setAttribute('aria-label', 'Remove milestone');
        remove.textContent = '×';
        remove.addEventListener('click', () => {
            milestones.splice(i, 1);
            persist();
            renderEditor();
            renderTimeline();
        });

        row.append(label, amount, remove);
        container.appendChild(row);
    });
}

function addMilestone() {
    milestones.push({ label: 'New milestone', amount: 0 });
    persist();
    renderEditor();
    renderTimeline();
    // Focus the label of the row we just added.
    const rows = document.querySelectorAll('#editorRows .editor-row');
    const last = rows[rows.length - 1];
    if (last) last.querySelector('.label-input').focus();
}

// --- right panel: forward-looking timeline ----------------------------------

function statEl(label, value, muted) {
    const wrap = document.createElement('div');
    wrap.className = 'milestone-stat';
    const l = document.createElement('span');
    l.className = 'stat-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'stat-value';
    v.textContent = value;
    if (muted) v.style.color = 'rgba(26,26,26,0.5)';
    wrap.append(l, v);
    return wrap;
}

function buildItem(m, projectedAge, netWorthNow, currentAge, targetAge) {
    const item = document.createElement('div');
    item.className = 'milestone-item pending';

    const node = document.createElement('div');
    node.className = 'milestone-node';

    const content = document.createElement('div');
    content.className = 'milestone-content';
    const label = document.createElement('div');
    label.className = 'milestone-label';
    label.textContent = m.label || 'Milestone';
    const value = document.createElement('div');
    value.className = 'milestone-value';
    value.textContent = '₹' + formatCompact(m.amount);
    content.append(label, value);

    const details = document.createElement('div');
    details.className = 'milestone-details';

    if (projectedAge == null) {
        // Not reached even by the long-term horizon.
        details.append(
            statEl('Projected Age', '—'),
            statEl('Status', 'Not on track', true)
        );
    } else {
        const yearsAway = Math.max(0, Math.round(projectedAge - currentAge));
        details.append(
            statEl('Projected Age', `Age ${projectedAge}`),
            statEl('Time Remaining', yearsAway <= 0 ? 'This year' : `~${yearsAway} yrs`)
        );

        const pct = Math.min(100, Math.round((netWorthNow / m.amount) * 100));
        const tag = document.createElement('div');
        if (projectedAge > targetAge) {
            // Reachable, but only after the target FIRE age.
            tag.className = 'celebration-tag';
            tag.style.background = 'rgba(26,26,26,0.1)';
            tag.style.color = 'var(--text-main)';
            tag.textContent = `After age ${targetAge}`;
        } else {
            const stat = document.createElement('div');
            stat.className = 'milestone-stat';
            const sl = document.createElement('span');
            sl.className = 'stat-label';
            sl.textContent = 'Progress';
            const bar = document.createElement('div');
            bar.className = 'progress-bar-container';
            bar.style.marginTop = '8px';
            const fill = document.createElement('div');
            fill.className = 'progress-fill';
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            stat.append(sl, bar);
            details.appendChild(stat);

            tag.className = 'celebration-tag';
            tag.style.background = 'rgba(26,26,26,0.1)';
            tag.style.color = 'var(--text-main)';
            tag.textContent = `${pct}% there`;
        }
        details.appendChild(tag);
    }

    item.append(node, content, details);
    return item;
}

function renderTimeline() {
    const container = document.getElementById('timeline');
    container.innerHTML = '';

    const { inputs, series } = getProjection();
    const netWorthNow = inputs.netWorth;

    // Forward-looking only: targets not yet reached, lowest amount first.
    const upcoming = milestones
        .filter((m) => m.amount > netWorthNow)
        .sort((a, b) => a.amount - b.amount);

    if (!upcoming.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-state';
        empty.textContent = milestones.some((m) => m.amount > 0)
            ? "You've reached all your milestones — add a bigger target above."
            : 'Add a milestone target on the left to see your roadmap.';
        container.appendChild(empty);
        return;
    }

    const line = document.createElement('div');
    line.className = 'timeline-line';
    container.appendChild(line);

    for (const m of upcoming) {
        const point = series.find((p) => p.value >= m.amount);
        const projectedAge = point ? point.age : null;
        container.appendChild(
            buildItem(m, projectedAge, netWorthNow, inputs.currentAge, inputs.targetAge)
        );
    }
}

// --- init -------------------------------------------------------------------

function init() {
    renderEditor();
    renderTimeline();

    document.getElementById('addMilestoneBtn').addEventListener('click', addMilestone);

    // React to changes made on the dashboard / in another tab.
    window.addEventListener('storage', (e) => {
        if (e.key === MILESTONES_KEY) {
            milestones = loadMilestones();
            renderEditor();
            renderTimeline();
        } else if (e.key === INPUTS_KEY) {
            renderTimeline();
        }
    });
}

document.addEventListener('DOMContentLoaded', init);
