/**
 * Interactive practice board: the student works through every step of the
 * chosen method on paper-like grids, and the board checks each answer.
 */

import { runMethod, isCandidate, METHOD_INFO } from './engine.js';
import { buildGroups, allFields } from './fields.js';
import { renderMatrix } from './matrix-table.js';
import { evaluate, isExpression } from './expr.js';
import { esc, fmt, clusterLabel } from './util.js';

const OK = 'ok'; const BAD = 'bad'; const REVEALED = 'revealed';

export class PracticeBoard {
  constructor({ els, toast, onProgress, onComplete }) {
    this.els = els; // { stepper, card, hint, roughNotes, roughStep, activeField, calcInput, calcResult, calcUse, stats }
    this.toast = toast;
    this.onProgress = onProgress;
    this.onComplete = onComplete;
    this.activeField = null;
    this.bindStatic();
  }

  /* ------------------------------------------------------------ setup */

  load(ctx) {
    // ctx: { names, D, method, settings }
    this.ctx = ctx;
    this.choices = [];
    this.answers = new Map();      // k -> { fieldId: text }
    this.status = new Map();       // k -> { fieldId: OK|BAD|REVEALED }
    this.pairState = new Map();    // k -> { pair, status }
    this.done = new Set();
    this.notes = new Map();
    this.stats = { correct: 0, wrong: 0, hints: 0, reveals: 0 };
    this.k = 0;
    this.recompute();
    this.render();
  }

  /** Settings that don't change the problem (decimals, tolerance, view) — keep progress. */
  updateSettings(settings) {
    const prev = this.ctx.settings;
    this.ctx = { ...this.ctx, settings };
    const structural = prev.njConvention !== settings.njConvention || prev.strict !== settings.strict || prev.labelStyle !== settings.labelStyle;
    if (structural) {
      // Q vs M and strict mode change which fields exist: clear answers of unfinished steps.
      const onlyLabels = prev.njConvention === settings.njConvention && prev.strict === settings.strict;
      for (let k = 0; k < this.steps.length; k++) {
        if (!onlyLabels && !this.done.has(k)) { this.answers.delete(k); this.status.delete(k); }
      }
      this.recompute();
    }
    this.render();
  }

  recompute() {
    const { names, D, method, settings } = this.ctx;
    const res = runMethod(names, D, method, { choices: this.choices, labelStyle: settings.labelStyle, njConvention: settings.njConvention });
    this.steps = res.steps;
    this.tree = res.tree;
    this.groupsCache = new Map();
  }

  groups(k) {
    if (!this.groupsCache.has(k)) {
      const s = this.ctx.settings;
      this.groupsCache.set(k, buildGroups(this.steps[k], { method: this.ctx.method, dp: s.dp, njConvention: s.njConvention, strict: s.strict }));
    }
    return this.groupsCache.get(k);
  }

  completedCount() {
    let c = 0;
    while (this.done.has(c)) c++;
    return c;
  }

  /* ------------------------------------------------------------ state helpers */

  ans(k) { if (!this.answers.has(k)) this.answers.set(k, {}); return this.answers.get(k); }
  st(k) { if (!this.status.has(k)) this.status.set(k, {}); return this.status.get(k); }
  pairOf(k) {
    const step = this.steps[k];
    if (!this.pairState.has(k) && step.kind !== 'triple' && step.candidates && step.candidates.length && step.n === 2) {
      this.pairState.set(k, { pair: step.pair, status: OK });
    }
    return this.pairState.get(k) || null;
  }
  pairOk(k) {
    const step = this.steps[k];
    if (step.kind === 'triple') return true;
    const p = this.pairOf(k);
    return !!p && (p.status === OK || p.status === REVEALED);
  }
  // Never stricter than the number of decimals shown: 3.3 is right when the hint says 3.3
  tol() { return Math.max(Number(this.ctx.settings.tol) || 0.01, 0.5 * 10 ** -this.ctx.settings.dp); }

  isFieldOk(k, f) {
    const s = this.st(k)[f.id];
    return s === OK || s === REVEALED;
  }

  stepComplete(k) {
    if (!this.pairOk(k)) return false;
    return allFields(this.groups(k)).every(f => this.isFieldOk(k, f));
  }

  /* ------------------------------------------------------------ rendering */

  render() {
    if (!this.steps) return;
    this.renderStepper();
    this.renderStep();
    this.renderStats();
    this.renderRough();
    this.onProgress && this.onProgress(this.completedCount(), this.steps.length, this.lastJoinedNode());
  }

  lastJoinedNode() {
    const c = this.completedCount();
    return c > 0 ? this.steps[c - 1].newNode : null;
  }

  renderStepper() {
    const reach = this.completedCount();
    this.els.stepper.innerHTML = this.steps.map((s, k) => {
      const cls = [this.done.has(k) ? 'is-done' : '', k === this.k ? 'is-current' : '', k > reach ? 'is-locked' : ''].join(' ');
      const label = s.isFinal ? 'Final' : `Step ${k + 1}`;
      return `<button type="button" class="stepper-chip ${cls}" data-goto="${k}" ${k > reach ? 'disabled' : ''} aria-current="${k === this.k ? 'step' : 'false'}">${this.done.has(k) ? '✓ ' : ''}${label}</button>`;
    }).join('<span class="stepper-sep" aria-hidden="true"></span>');
  }

  renderStats() {
    const s = this.stats;
    const c = this.completedCount();
    const pct = Math.round((c / this.steps.length) * 100);
    this.els.stats.innerHTML = `
      <div class="progress-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="stats-row">
        <span title="Steps finished">🏁 ${c}/${this.steps.length} steps</span>
        <span title="Answers correct when checked">✅ ${s.correct}</span>
        <span title="Wrong attempts">❌ ${s.wrong}</span>
        <span title="Hints used">💡 ${s.hints}</span>
        <span title="Steps revealed">👁️ ${s.reveals}</span>
      </div>`;
  }

  renderStep() {
    const k = this.k;
    const step = this.steps[k];
    const { names, method, settings } = this.ctx;
    const groups = this.groups(k);
    const dp = settings.dp;
    const view = settings.view;
    const ans = this.ans(k);
    const st = this.st(k);
    const pairSt = this.pairOf(k);
    const pairOk = this.pairOk(k);
    const info = METHOD_INFO[method];
    let num = 0;

    const inputHTML = (f, extraCls = '') => {
      const val = ans[f.id] ?? '';
      const s = st[f.id] || '';
      const evald = val && isExpression(val) ? evaluate(val) : NaN;
      return `<span class="ans-wrap ${s ? `is-${s}` : ''} ${extraCls}">
        <input type="text" inputmode="decimal" class="ans" data-field="${f.id}" value="${esc(val)}" placeholder="?" autocomplete="off" spellcheck="false" aria-label="${esc(stripTags(f.label))}" title="${esc(stripTags(f.label))}" />
        ${Number.isFinite(evald) ? `<span class="ans-eval">= ${fmt(evald, dp)}</span>` : ''}
      </span>`;
    };
    const groupHead = (g, ok, locked) => {
      num++;
      return `<div class="task-head"><span class="task-num ${ok ? 'is-ok' : ''}">${ok ? '✓' : num}</span><div><div class="task-title">${g.title}</div><div class="task-instr">${g.instruction}</div></div></div>${locked ? '<div class="task-locked">🔒 Choose the correct pair above first.</div>' : ''}`;
    };
    const groupOk = g => g.fields.every(f => this.isFieldOk(k, f));

    const parts = [];
    parts.push(`<div class="step-title-row">
      <div>
        <div class="step-kicker">${esc(info.short)} · ${step.isFinal ? 'Final step' : `Step ${k + 1} of ${this.steps.length}`}</div>
        <h3 class="step-title">${step.kind === 'triple' ? 'Three clusters left — finish the tree' : `${step.n} clusters → ${step.n - 1}`}</h3>
      </div>
      ${this.done.has(k) ? '<span class="badge badge-ok">✓ Step complete</span>' : ''}
    </div>`);

    const gR = groups.find(g => g.id === 'r');
    const gQ = groups.find(g => g.id === 'q');
    const gPair = groups.find(g => g.id === 'pair');
    const gCalc = groups.find(g => g.id === 'calc');
    const gRed = groups.find(g => g.id === 'reduce');
    const gFinal = groups.find(g => g.id === 'final');
    const pairSel = pairSt ? pairSt.pair : null;
    const isSel = (a, b) => pairSel && ((pairSel[0] === a && pairSel[1] === b) || (pairSel[0] === b && pairSel[1] === a));

    // ---- current distance matrix (+ r column for NJ, pair picking for non-NJ)
    const pickOnD = gPair && !gQ && step.n > 2;
    const rFields = gR ? new Map(gR.fields.map(f => [f.i, f])) : null;
    const dTable = renderMatrix({
      labels: step.labels, members: step.members, names, D: step.D, dp, view,
      corner: 'd',
      cls: pickOnD ? 'mx-pickable' : '',
      cell: (hi, lo) => {
        const sel = isSel(hi, lo);
        const cls = `${pickOnD ? 'mx-pick' : ''} ${sel ? `mx-selected ${pairSt.status === BAD ? 'is-bad' : ''}` : ''}`;
        return { cls, attrs: pickOnD ? `data-pick="${lo},${hi}" tabindex="0" role="button" aria-label="Join ${esc(step.labels[lo])} and ${esc(step.labels[hi])}"` : '' };
      },
      extraCol: gR ? { title: 'r = Σ row', cell: i => inputHTML(rFields.get(i), 'ans-sm') } : null,
    });

    if (gR) {
      parts.push(`<section class="task" data-group="r">${groupHead(gR, groupOk(gR), false)}${dTable}</section>`);
    } else if (step.kind === 'triple') {
      parts.push(`<section class="task task-plain"><div class="task-subtitle">Current distance matrix</div>${dTable}</section>`);
    } else {
      parts.push(`<section class="task" data-group="pair">${groupHead(gPair, pairOk, false)}${dTable}${this.pairMessage(k)}</section>`);
    }

    if (gQ) {
      const qFields = new Map(gQ.fields.map(f => [`${f.i}-${f.j}`, f]));
      const qName = settings.njConvention === 'M' ? 'M' : 'Q';
      const qTable = renderMatrix({
        labels: step.labels, members: step.members, names, D: null, dp, view: 'lower', corner: qName,
        cls: 'mx-pickable mx-input-grid',
        cell: (hi, lo) => {
          const f = qFields.get(`${hi}-${lo}`);
          const sel = isSel(hi, lo);
          return {
            html: `${inputHTML(f, 'ans-sm')}<button type="button" class="pick-btn" data-pick="${lo},${hi}" title="Join ${esc(step.labels[lo])} and ${esc(step.labels[hi])}" aria-label="Choose ${esc(step.labels[lo])} and ${esc(step.labels[hi])} as the pair to join">${sel ? '★' : '☆'}</button>`,
            cls: `mx-incell ${sel ? `mx-selected ${pairSt.status === BAD ? 'is-bad' : ''}` : ''}`,
          };
        },
      });
      parts.push(`<section class="task" data-group="q">${groupHead(gQ, groupOk(gQ), false)}${qTable}</section>`);
      parts.push(`<section class="task" data-group="pair">${groupHead(gPair, pairOk, false)}<p class="task-note">Click the ☆ in the ${qName}-matrix cell you want to join (or fill the matrix first, then pick).</p>${this.pairMessage(k)}</section>`);
    }

    // ---- calc fields
    const calcGroup = gFinal || gCalc;
    if (calcGroup && calcGroup.fields.length) {
      const locked = !pairOk;
      parts.push(`<section class="task ${locked ? 'is-locked' : ''}" data-group="${calcGroup.id}">${groupHead(calcGroup, groupOk(calcGroup), locked)}
        ${locked ? '' : `<div class="calc-list">${calcGroup.fields.map(f => `
          <label class="calc-row">
            <span class="calc-label">${f.label}</span>
            ${inputHTML(f)}
            <button type="button" class="btn-why" data-why="${f.id}" title="Show the formula for this value">ƒ</button>
          </label>`).join('')}</div>`}
      </section>`);
    }

    // ---- reduced matrix
    if (gRed) {
      const locked = !pairOk;
      let body = '';
      if (!locked) {
        const fmap = new Map(gRed.fields.map(f => [`${f.p}-${f.q}`, f]));
        const nextMembers = step.order.map(o => (o === null ? step.members[step.pair[0]].concat(step.members[step.pair[1]]) : step.members[o]));
        body = renderMatrix({
          labels: step.nextLabels, members: nextMembers, names, D: step.nextD, dp, view, corner: 'd′',
          cls: 'mx-input-grid',
          cell: (hi, lo, i, j) => {
            const f = fmap.get(`${hi}-${lo}`);
            if (!f) return { cls: 'mx-copied' };
            if (i < j) { // mirror cell in full view
              const v = ans[f.id];
              return { html: v ? esc(Number.isFinite(evaluate(v)) ? fmt(evaluate(v), dp) : v) : '·', cls: 'mx-mirror' };
            }
            return { html: inputHTML(f, 'ans-sm'), cls: `mx-incell ${f.involves ? 'mx-newrow' : ''}` };
          },
        });
      }
      parts.push(`<section class="task ${locked ? 'is-locked' : ''}" data-group="reduce">${groupHead(gRed, groupOk(gRed), locked)}${body}</section>`);
    }

    // ---- actions
    const last = k === this.steps.length - 1;
    parts.push(`<div class="step-actions">
      <button type="button" class="btn btn-secondary" data-act="prev" ${k === 0 ? 'disabled' : ''}>◀ Prev</button>
      <span class="spacer"></span>
      <button type="button" class="btn btn-secondary" data-act="clear" title="Clear your answers for this step">↺ Clear step</button>
      <button type="button" class="btn btn-secondary" data-act="hint" title="Fill the next missing or wrong value and explain it">💡 Hint</button>
      <button type="button" class="btn btn-secondary" data-act="reveal" title="Fill in every answer for this step">👁️ Reveal step</button>
      <button type="button" class="btn btn-primary" data-act="check" title="Check every value you entered in this step">✅ Check step</button>
      <button type="button" class="btn ${this.done.has(k) ? 'btn-success pulse' : 'btn-secondary'}" data-act="next" ${this.done.has(k) && !last ? '' : 'disabled'}>${last ? 'Last step' : 'Next ▶'}</button>
    </div>`);

    if (this.done.has(k) && last) {
      parts.push(`<div class="complete-banner">🎉 <b>Tree complete!</b> You built the whole ${esc(info.name)} tree. Scroll down to explore it, or open <b>Show Full Solution</b> / <b>Compare Methods</b>.</div>`);
    }

    this.els.card.innerHTML = parts.join('');
    this.els.card.dataset.step = String(k);
  }

  pairMessage(k) {
    const step = this.steps[k];
    const ps = this.pairOf(k);
    if (step.n === 2) return `<div class="pair-msg is-ok">Only ${clusterLabel(step.labels[0], step.members[0], this.ctx.names)} and ${clusterLabel(step.labels[1], step.members[1], this.ctx.names)} remain — they are joined at the root.</div>`;
    if (!ps) return '<div class="pair-msg">No pair chosen yet.</div>';
    const [a, b] = ps.pair;
    const L = x => clusterLabel(step.labels[x], step.members[x], this.ctx.names);
    if (ps.status === BAD) return `<div class="pair-msg is-bad">✗ ${L(a)} + ${L(b)} is not the smallest value. Look again for the minimum.</div>`;
    const tieNote = step.tie ? ` <span class="muted">(Tie: ${step.candidates.length} pairs share the minimum — your choice is used from here on.)</span>` : '';
    return `<div class="pair-msg is-ok">✓ Join ${L(a)} and ${L(b)} (minimum = ${fmt(step.minValue, this.ctx.settings.dp)}).${tieNote}</div>`;
  }

  renderRough() {
    const k = this.k;
    this.els.roughStep.textContent = this.steps[k].isFinal ? 'Final step' : `Step ${k + 1}`;
    if (document.activeElement !== this.els.roughNotes) this.els.roughNotes.value = this.notes.get(k) || '';
    this.renderActiveField();
  }

  renderActiveField(showFormula = false, showWorked = false) {
    const el = this.els.activeField;
    const f = this.activeField && this.activeField.k === this.k ? this.findField(this.k, this.activeField.id) : null;
    if (!f) {
      el.innerHTML = '<div class="af-empty">Click any answer box to see what it asks for and get its formula.</div>';
      return;
    }
    el.innerHTML = `
      <div class="af-label">${f.label}</div>
      ${showFormula || showWorked ? `<div class="af-formula"><span class="muted">Formula:</span> ${f.formula}</div>` : ''}
      ${showWorked ? `<div class="af-worked">${f.hint}</div>` : ''}
      <div class="af-actions">
        ${showFormula || showWorked ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-af="formula">ƒ Show formula</button>'}
        ${showWorked ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-af="worked">💡 Worked answer</button>'}
      </div>`;
  }

  findField(k, id) {
    return allFields(this.groups(k)).find(f => f.id === id) || null;
  }

  /* ------------------------------------------------------------ events */

  bindStatic() {
    const { card, stepper, roughNotes, calcInput, calcResult, calcUse, activeField } = this.els;

    stepper.addEventListener('click', e => {
      const b = e.target.closest('[data-goto]');
      if (!b || b.disabled) return;
      this.goTo(Number(b.dataset.goto));
    });

    card.addEventListener('input', e => {
      const inp = e.target.closest('input.ans');
      if (!inp) return;
      const k = this.k;
      this.ans(k)[inp.dataset.field] = inp.value;
      const wrap = inp.parentElement;
      delete this.st(k)[inp.dataset.field];
      wrap.classList.remove('is-ok', 'is-bad', 'is-revealed');
      let ev = wrap.querySelector('.ans-eval');
      const v = inp.value && isExpression(inp.value) ? evaluate(inp.value) : NaN;
      if (Number.isFinite(v)) {
        if (!ev) { ev = document.createElement('span'); ev.className = 'ans-eval'; wrap.appendChild(ev); }
        ev.textContent = `= ${fmt(v, this.ctx.settings.dp)}`;
      } else if (ev) ev.remove();
      if (this.done.has(k) && !this.stepComplete(k)) { this.done.delete(k); this.invalidateAfter(k); this.renderStepper(); this.renderStats(); this.onProgress && this.onProgress(this.completedCount(), this.steps.length, this.lastJoinedNode()); }
    });

    card.addEventListener('focusin', e => {
      const inp = e.target.closest('input.ans');
      if (!inp) return;
      this.activeField = { k: this.k, id: inp.dataset.field, el: inp };
      this.renderActiveField();
    });

    card.addEventListener('keydown', e => {
      const inp = e.target.closest('input.ans');
      if (inp && e.key === 'Enter') {
        e.preventDefault();
        const all = [...card.querySelectorAll('input.ans')];
        const idx = all.indexOf(inp);
        if (e.shiftKey) { if (idx > 0) all[idx - 1].focus(); } else if (idx < all.length - 1) all[idx + 1].focus();
        else this.check();
      }
      const pick = e.target.closest('td[data-pick]');
      if (pick && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.pick(pick.dataset.pick); }
    });

    card.addEventListener('click', e => {
      const pick = e.target.closest('[data-pick]');
      if (pick) { this.pick(pick.dataset.pick); return; }
      const act = e.target.closest('[data-act]');
      if (act && !act.disabled) {
        const a = act.dataset.act;
        if (a === 'check') this.check();
        else if (a === 'hint') this.hint();
        else if (a === 'reveal') this.reveal();
        else if (a === 'clear') this.clearStep();
        else if (a === 'next') this.goTo(this.k + 1);
        else if (a === 'prev') this.goTo(this.k - 1);
        return;
      }
      const why = e.target.closest('[data-why]');
      if (why) {
        e.preventDefault();
        const inp = card.querySelector(`input.ans[data-field="${why.dataset.why}"]`);
        this.activeField = { k: this.k, id: why.dataset.why, el: inp };
        this.renderActiveField(true);
        this.els.activeField.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });

    activeField.addEventListener('click', e => {
      const b = e.target.closest('[data-af]');
      if (!b) return;
      if (b.dataset.af === 'formula') this.renderActiveField(true);
      else { this.stats.hints++; this.renderStats(); this.renderActiveField(true, true); }
    });

    roughNotes.addEventListener('input', () => this.notes.set(this.k, roughNotes.value));

    const runCalc = () => {
      const v = evaluate(calcInput.value);
      calcResult.textContent = calcInput.value.trim() ? (Number.isFinite(v) ? `= ${fmt(v, 6)}` : 'Not a valid expression') : '';
      calcResult.classList.toggle('is-bad', !!calcInput.value.trim() && !Number.isFinite(v));
      return v;
    };
    calcInput.addEventListener('input', runCalc);
    calcInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runCalc(); } });
    calcUse.addEventListener('click', () => {
      const v = runCalc();
      if (!Number.isFinite(v)) { this.toast('Type an arithmetic expression first, e.g. (17 + 21) / 2', 'warning'); return; }
      if (!this.activeField || this.activeField.k !== this.k) { this.toast('Click an answer box first, then use the result.', 'warning'); return; }
      const inp = this.els.card.querySelector(`input.ans[data-field="${this.activeField.id}"]`);
      if (!inp) return;
      inp.value = String(Number(v.toFixed(6)));
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.focus();
    });
  }

  goTo(k) {
    if (k < 0 || k >= this.steps.length || k > this.completedCount()) return;
    this.k = k;
    this.activeField = null;
    this.render();
    this.els.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** Steps after k depend on k's answers; when k becomes un-done, so do they. */
  invalidateAfter(k) {
    for (const d of [...this.done]) if (d > k) this.done.delete(d);
  }

  pick(str) {
    const k = this.k;
    const step = this.steps[k];
    if (step.n === 2 || step.kind === 'triple') return;
    const pair = str.split(',').map(Number);
    const prev = this.pairOf(k);
    if (isCandidate(step, pair)) {
      const changed = !prev || !prev.pair || prev.status !== OK || !(step.pair[0] === Math.min(...pair) && step.pair[1] === Math.max(...pair));
      const differsFromStep = !(step.pair[0] === Math.min(...pair) && step.pair[1] === Math.max(...pair));
      if (differsFromStep) {
        // A tied alternative: recompute this and all following steps with the new choice.
        this.choices[k] = [Math.min(...pair), Math.max(...pair)];
        this.choices.length = k + 1;
        this.resetFrom(k);
        this.recompute();
      }
      this.pairState.set(k, { pair: [Math.min(...pair), Math.max(...pair)], status: OK });
      if (changed) { this.stats.correct++; }
      this.afterChange(k);
      this.toast(step.tie ? 'Correct — that is one of the tied minimum pairs.' : 'Correct pair! Now compute the branch lengths and the new matrix.', 'success');
    } else {
      this.pairState.set(k, { pair, status: BAD });
      this.stats.wrong++;
      this.render();
      this.toast('That pair is not the minimum. Look for the smallest value.', 'error');
    }
  }

  /** Clear the calc/reduce answers of step k and everything after it (pair changed). */
  resetFrom(k) {
    const keep = ['r-', 'q-'];
    const a = this.ans(k); const s = this.st(k);
    for (const id of Object.keys(a)) if (!keep.some(p => id.startsWith(p))) { delete a[id]; delete s[id]; }
    for (let x = k + 1; x < this.steps.length; x++) { this.answers.delete(x); this.status.delete(x); this.pairState.delete(x); this.notes.delete(x); }
    for (const d of [...this.done]) if (d >= k) this.done.delete(d);
  }

  afterChange(k) {
    if (this.stepComplete(k) && !this.done.has(k)) {
      this.done.add(k);
      if (k === this.steps.length - 1) {
        this.toast('🎉 Tree complete! Every step is correct.', 'success');
        this.onComplete && this.onComplete();
      }
    }
    this.render();
  }

  check() {
    const k = this.k;
    const fields = allFields(this.groups(k));
    const a = this.ans(k); const s = this.st(k);
    let correct = 0; let wrong = 0; let missing = 0; let invalid = 0;
    const pairNeeded = !this.pairOk(k);
    for (const f of fields) {
      if (s[f.id] === REVEALED) continue;
      const raw = a[f.id];
      if (raw === undefined || raw === '') { missing++; continue; }
      const v = evaluate(raw);
      if (!Number.isFinite(v)) { s[f.id] = BAD; invalid++; wrong++; continue; }
      if (Math.abs(v - f.expected) <= this.tol() + 1e-9) {
        if (s[f.id] !== OK) this.stats.correct++;
        s[f.id] = OK; correct++;
      } else { s[f.id] = BAD; wrong++; this.stats.wrong++; }
    }
    const wasDone = this.done.has(k);
    this.afterChange(k);
    if (this.done.has(k)) {
      if (!wasDone) this.toast(k === this.steps.length - 1 ? '🎉 All correct — the tree is finished!' : '✅ Step complete! Press Next ▶ to continue.', 'success');
      else this.toast('Everything in this step is correct.', 'success');
      return;
    }
    const msg = [];
    if (pairNeeded) msg.push('choose the pair to join');
    if (correct) msg.push(`${correct} correct`);
    if (wrong) msg.push(`${wrong} wrong${invalid ? ` (${invalid} not a number)` : ''}`);
    if (missing) msg.push(`${missing} still empty`);
    this.toast(msg.length ? `Checked: ${msg.join(' · ')}.` : 'Nothing to check yet — fill in some values first.', wrong ? 'error' : 'info');
    const firstBad = this.els.card.querySelector('.ans-wrap.is-bad input');
    if (firstBad) firstBad.focus();
  }

  hint() {
    const k = this.k;
    const step = this.steps[k];
    const groups = this.groups(k);
    this.stats.hints++;
    // order: r, q, pair, calc/final, reduce
    const order = ['r', 'q', 'pair', 'calc', 'final', 'reduce'];
    for (const gid of order) {
      const g = groups.find(x => x.id === gid);
      if (!g) continue;
      if (gid === 'pair') {
        if (!this.pairOk(k) && step.n > 2) {
          this.pairState.set(k, { pair: step.pair, status: REVEALED });
          this.showHint(g.title, g.hint);
          this.afterChange(k);
          return;
        }
        continue;
      }
      for (const f of g.fields) {
        if (this.isFieldOk(k, f)) continue;
        this.ans(k)[f.id] = fmt(f.expected, 6).replace('−', '-');
        this.st(k)[f.id] = REVEALED;
        this.showHint(f.label, f.hint);
        this.activeField = { k, id: f.id };
        this.afterChange(k);
        const inp = this.els.card.querySelector(`input.ans[data-field="${f.id}"]`);
        if (inp) { inp.parentElement.classList.add('hint-pulse'); inp.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        return;
      }
    }
    this.stats.hints--;
    this.toast('This step is already complete!', 'success');
  }

  showHint(title, html) {
    const h = this.els.hint;
    h.innerHTML = `<div class="hint-head"><span>💡 Hint — ${title}</span><button type="button" class="btn btn-secondary btn-sm" data-close-hint>✕ Close</button></div><div class="hint-body">${html}</div>`;
    h.classList.remove('hidden');
    h.querySelector('[data-close-hint]').addEventListener('click', () => h.classList.add('hidden'));
  }

  reveal() {
    const k = this.k;
    const step = this.steps[k];
    if (this.done.has(k)) { this.toast('This step is already complete.', 'info'); return; }
    this.stats.reveals++;
    if (!this.pairOk(k) && step.kind !== 'triple') this.pairState.set(k, { pair: step.pair, status: REVEALED });
    for (const f of allFields(this.groups(k))) {
      if (this.isFieldOk(k, f)) continue;
      this.ans(k)[f.id] = fmt(f.expected, 6).replace('−', '-');
      this.st(k)[f.id] = REVEALED;
    }
    this.afterChange(k);
    this.toast('Step revealed. Answers shown in amber — check the hints (ƒ) to see how each was computed.', 'info');
  }

  clearStep() {
    const k = this.k;
    this.answers.delete(k); this.status.delete(k);
    if (this.steps[k].n > 2) this.pairState.delete(k);
    for (const d of [...this.done]) if (d >= k) this.done.delete(d);
    this.els.hint.classList.add('hidden');
    this.render();
    this.toast('Cleared this step.', 'info');
  }

  /** Pairs chosen so far (for the solution view, so ties follow the student's choices). */
  getChoices() { return this.choices.slice(); }
}

function stripTags(s) { return String(s).replace(/<[^>]+>/g, ''); }
