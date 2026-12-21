import * as core from "./lib/core.mjs";

const STORAGE_KEY = "duebadger.state.v1";
const APP_VERSION = "0.1.1";

// ---------------------------------------------------------------- dom refs
const $ = (id) => document.getElementById(id);
const els = {
  invoiceList: $("invoice-list"),
  filters: document.querySelector(".filters"),
  invoiceDialog: $("invoice-dialog"),
  invoiceForm: $("invoice-form"),
  invoiceDialogTitle: $("invoice-dialog-title"),
  invoiceSaveBtn: $("invoice-save-btn"),
  formErrors: $("form-errors"),
  f: {
    client: $("f-client"), job: $("f-job"), amount: $("f-amount"), currency: $("f-currency"),
    invoiceDate: $("f-invoice-date"), dueDate: $("f-due-date"), email: $("f-email"), phone: $("f-phone"),
  },
  chaseDialog: $("chase-dialog"),
  chaseTitle: $("chase-title"), chaseSub: $("chase-sub"), chaseToday: $("chase-today"),
  chaseSteps: $("chase-steps"), chasePanel: $("chase-panel"),
  chaseMarkBtn: $("chase-mark-btn"), chaseIcsBtn: $("chase-ics-btn"),
  dataDialog: $("data-dialog"),
  importFile: $("import-file"), importErrors: $("import-errors"),
  confirmDialog: $("confirm-dialog"), confirmTitle: $("confirm-title"), confirmBody: $("confirm-body"),
  confirmOk: $("confirm-ok"), confirmCancel: $("confirm-cancel"),
  toast: $("toast"),
  recoveryBanner: $("recovery-banner"), sampleBanner: $("sample-banner"),
  printDate: $("print-date"),
};

const ui = { filter: "all", editingId: null, chaseId: null, chaseStep: null };
let state = core.defaultState();
let lastToday = core.todayYMD(new Date());
let saveFailedPending = false;

// ---------------------------------------------------------------- storage
function readRaw() {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function refreshStateFromStorage() {
  // While an unsaved in-memory change is pending after a failed write, do not
  // replace it with older storage; the user needs a chance to export/copy it.
  if (saveFailedPending) return false;
  let raw;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch { return false; }
  if (raw === null) {
    if (state.invoices.length) state = core.defaultState();
    return true;
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return false; }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.invoices)) return false;
  const res = core.loadState(raw);
  if (res.dropped) els.recoveryBanner.hidden = false;
  state = res.state;
  return true;
}

function notifySave(saved, okMessage) {
  saveFailedPending = !saved;
  if (saved) {
    if (okMessage) showToast(okMessage);
  } else {
    showToast("Couldn't save to this browser — export a backup before closing.", { sticky: true });
  }
}

function load() {
  const res = core.loadState(readRaw());
  state = res.state;
  if (res.recovered) els.recoveryBanner.hidden = false;
}

// ---------------------------------------------------------------- small helpers
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

let toastTimer = null;
const DEFAULT_TOAST_MS = 2400;

function hideToast() {
  clearTimeout(toastTimer);
  els.toast.hidden = true;
  els.toast.classList.remove("is-sticky");
  els.toast.onclick = null;
}

function showToast(message, options = {}) {
  const sticky = Boolean(options.sticky);
  const openDialogs = document.querySelectorAll("dialog[open]");
  const host = openDialogs.length ? openDialogs[openDialogs.length - 1] : document.body;
  if (els.toast.parentElement !== host) host.appendChild(els.toast);
  els.toast.textContent = message;
  els.toast.hidden = false;
  els.toast.classList.toggle("is-sticky", sticky);
  els.toast.setAttribute("role", sticky ? "alert" : "status");
  els.toast.onclick = sticky ? hideToast : null;
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => { els.toast.hidden = true; }, DEFAULT_TOAST_MS);
}

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function slugify(value) {
  return String(value || "invoice").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "invoice";
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many || `${one}s`}`;
}

function dueLabel(invoice, today) {
  return invoice.dueDate.slice(0, 4) === today.slice(0, 4)
    ? `Due ${core.formatDateShort(invoice.dueDate)}`
    : `Due ${core.formatDateLong(invoice.dueDate)}`;
}

async function copyText(text, btn, noun = "Text") {
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch { ok = false; }
  if (!ok) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      (document.activeElement && document.activeElement.closest && document.activeElement.closest("dialog") || document.body).appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      ok = document.execCommand("copy");
      ta.remove();
    } catch { ok = false; }
  }
  if (!ok) {
    showToast("Couldn't copy automatically — select the text and copy it.");
    return;
  }
  showToast(`${noun} copied`);
  if (btn) {
    const original = btn.dataset.label || btn.textContent;
    btn.dataset.label = original;
    btn.textContent = "Copied ✓";
    btn.classList.add("is-copied");
    setTimeout(() => {
      if (btn.isConnected) {
        btn.textContent = btn.dataset.label || original;
        btn.classList.remove("is-copied");
      }
    }, 1800);
  }
}

// ---------------------------------------------------------------- confirm dialog
let confirmResolver = null;
function askConfirm({ title, body, confirmLabel = "Confirm", danger = false }) {
  els.confirmTitle.textContent = title;
  els.confirmBody.textContent = body;
  els.confirmOk.textContent = confirmLabel;
  els.confirmOk.classList.toggle("btn-danger", danger);
  els.confirmOk.classList.toggle("btn-primary", !danger);
  return new Promise((resolve) => {
    confirmResolver = resolve;
    els.confirmDialog.showModal();
  });
}
els.confirmCancel.addEventListener("click", () => els.confirmDialog.close());
els.confirmDialog.addEventListener("close", () => {
  if (confirmResolver) { confirmResolver(false); confirmResolver = null; }
});
els.confirmOk.addEventListener("click", () => {
  const resolve = confirmResolver;
  confirmResolver = null;
  els.confirmDialog.close();
  if (resolve) resolve(true);
});

// ---------------------------------------------------------------- rendering: summary + list
function nextFollowUpForAll(today) {
  let best = null;
  for (const inv of state.invoices) {
    if (inv.paidAt) continue;
    const nf = core.nextFollowUp(inv, today);
    if (!nf) continue;
    const age = core.daysOverdueFor(inv, today) || 0;
    const cand = { ...nf, invoice: inv, age };
    if (!best) { best = cand; continue; }
    if (cand.date !== best.date) {
      if (cand.date < best.date) best = cand;
      continue;
    }
    if (cand.dueToday !== best.dueToday) {
      if (cand.dueToday) best = cand;
      continue;
    }
    if (cand.age !== best.age) {
      if (cand.age > best.age) best = cand;
      continue;
    }
    if (cand.step > best.step) best = cand;
  }
  return best;
}

function setTotals(bigEl, altEl, subEl, buckets, valueKey, emptySub, makeSub) {
  const active = buckets.filter((b) => b[valueKey] > 0).sort((a, b) => b[valueKey] - a[valueKey] || a.currency.localeCompare(b.currency));
  if (!active.length) {
    bigEl.textContent = core.formatMoney(0, "USD");
    altEl.hidden = true;
    altEl.textContent = "";
    subEl.textContent = emptySub;
    return;
  }
  bigEl.textContent = core.formatMoney(active[0][valueKey], active[0].currency);
  const others = active.slice(1).map((b) => core.formatMoney(b[valueKey], b.currency)).join("  ·  ");
  altEl.hidden = !others;
  altEl.textContent = others;
  subEl.textContent = makeSub();
}

function renderSummary(today) {
  const sum = core.summarize(state.invoices, today);
  setTotals($("sum-outstanding"), $("sum-outstanding-alt"), $("sum-outstanding-sub"), sum.currencies,
    "outstandingCents", "No unpaid invoices",
    () => `${plural(sum.counts.unpaid, "unpaid invoice")}${sum.counts.overdue ? ` · ${sum.counts.overdue} overdue` : ""}`);

  setTotals($("sum-overdue"), $("sum-overdue-alt"), $("sum-overdue-sub"), sum.currencies,
    "overdueCents", "Nothing overdue", () => {
      const bits = [plural(sum.counts.overdue, "overdue invoice")];
      if (sum.counts.dueSoon) bits.push(`${sum.counts.dueSoon} due soon`);
      bits.push(`oldest ${plural(sum.oldestOverdueDays, "day")}`);
      return bits.join(" · ");
    });

  const next = nextFollowUpForAll(today);
  const nextEl = $("sum-next"), nextSub = $("sum-next-sub");
  if (next) {
    nextEl.textContent = `${next.dueToday ? "Today" : core.formatDateShort(next.date)} · ${next.invoice.client}`;
    nextSub.textContent = `Step ${next.step} · ${next.label} — ${core.formatMoney(next.invoice.amountCents, next.invoice.currency)}`;
  } else {
    nextEl.textContent = "Nothing scheduled";
    nextSub.textContent = sum.counts.unpaid
      ? "Nothing left to schedule."
      : "Add an invoice to plan your first nudge.";
  }
}

function updateFilters(today) {
  const counts = {
    all: state.invoices.length,
    overdue: core.filterInvoices(state.invoices, "overdue", today).length,
    due_soon: core.filterInvoices(state.invoices, "due_soon", today).length,
    paid: core.filterInvoices(state.invoices, "paid", today).length,
  };
  for (const btn of els.filters.querySelectorAll("[data-filter]")) {
    const key = btn.dataset.filter;
    btn.classList.toggle("is-active", key === ui.filter);
    btn.setAttribute("aria-pressed", key === ui.filter ? "true" : "false");
    const c = btn.querySelector(".count");
    if (c) c.textContent = String(counts[key] ?? 0);
  }
}

function dotsHtml(invoice, recStep) {
  const sent = new Set((invoice.remindersSent || []).map((r) => r.step));
  let html = "";
  for (let n = 1; n <= 4; n += 1) {
    const cls = ["dot", sent.has(n) ? "is-sent" : "", recStep === n ? "is-rec" : ""].filter(Boolean).join(" ");
    html += `<span class="${cls}" aria-hidden="true">${n}</span>`;
  }
  return `<span class="dots" aria-hidden="true">${html}</span>`;
}

function progressHtml(invoice, today) {
  const sent = new Set((invoice.remindersSent || []).map((r) => r.step));
  const rec = core.recommendedStep(invoice, today);
  const age = core.daysOverdueFor(invoice, today);
  let text;
  if (rec) {
    text = sent.has(rec.step)
      ? `Step ${rec.step} marked sent`
      : `Suggested today: Step ${rec.step} of 4 · ${rec.label}`;
  } else if (age !== null && age < 0) {
    text = `Not due yet — Step 1 is ready for an early reminder`;
  } else {
    const next = core.nextFollowUp(invoice, today);
    text = next ? `Next: Step ${next.step} · ${next.label}` : "All steps marked sent";
  }
  return `<span class="chase-progress">${dotsHtml(invoice, rec ? rec.step : null)}<span class="progress-text">${esc(text)}</span></span>`;
}

function cardHtml(invoice, today) {
  const st = core.invoiceStatus(invoice, today);
  const amount = core.formatMoney(invoice.amountCents, invoice.currency);
  const isPaid = Boolean(invoice.paidAt);
  const paidSent = (invoice.remindersSent || []).map((r) => r.step).sort().join(", ");
  const meta = isPaid
    ? `<span class="pill pill-paid">${esc(st.label)}</span><span class="progress-text">${paidSent ? `Reminders marked sent: ${esc(paidSent)}` : "No reminders sent"}</span>`
    : `<span class="pill pill-${st.key}">${esc(st.label)}</span>${progressHtml(invoice, today)}`;
  return `
    <article class="invoice-card status-${st.key}${isPaid ? " is-paid" : ""}" data-id="${esc(invoice.id)}">
      <div class="card-top">
        <div class="card-client-wrap">
          <h3 class="client">${esc(invoice.client)}${invoice.sample ? ' <span class="chip-sample">Sample</span>' : ""}</h3>
          <p class="job">${invoice.job ? esc(invoice.job) : "No job note"}</p>
        </div>
        <div class="amount-block">
          <span class="amount">${esc(amount)}</span>
          <span class="due-note">${esc(dueLabel(invoice, today))} · ${esc(invoice.currency)}</span>
        </div>
      </div>
      <div class="card-meta">${meta}</div>
      <div class="card-actions">
        ${isPaid ? "" : `<button type="button" class="btn btn-primary btn-sm" data-action="chase" data-id="${esc(invoice.id)}">Chase kit</button>`}
        ${isPaid
          ? `<button type="button" class="btn btn-secondary btn-sm" data-action="unpaid" data-id="${esc(invoice.id)}">Mark unpaid</button>`
          : `<button type="button" class="btn btn-secondary btn-sm" data-action="paid" data-id="${esc(invoice.id)}">Mark paid</button>`}
        <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${esc(invoice.id)}">Edit</button>
        <button type="button" class="btn btn-ghost btn-sm btn-danger-text push-right" data-action="delete" data-id="${esc(invoice.id)}">Delete</button>
      </div>
    </article>`;
}

function onboardingHtml() {
  return `
    <div class="empty-state">
      <h3>Know who owes you — and what to say next.</h3>
      <p>DueBadger keeps a simple ledger of unpaid invoices and drafts the follow-up for you. Nothing leaves this browser.</p>
      <ol class="empty-steps">
        <li><span><strong>Add an invoice</strong> with a client, amount and due date.</span></li>
        <li><span><strong>Open the chase kit</strong> when it's due or late — copy the email, text or call script.</span></li>
        <li><span><strong>Mark it paid</strong> and keep the record for next time.</span></li>
      </ol>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary" data-action="add">Add your first invoice</button>
        <button type="button" class="btn btn-secondary" data-action="samples">Try sample invoices</button>
      </div>
      <p class="empty-privacy">Free · offline · no account · no trackers</p>
    </div>`;
}

function renderList(today) {
  updateFilters(today);
  if (!state.invoices.length) {
    els.invoiceList.innerHTML = onboardingHtml();
    return;
  }
  const sorted = core.sortInvoices(core.filterInvoices(state.invoices, ui.filter, today), today);
  if (!sorted.length) {
    const labels = { overdue: "overdue invoices", due_soon: "invoices due soon", paid: "paid invoices", all: "invoices" };
    els.invoiceList.innerHTML = `
      <div class="empty-state">
        <h3>No ${esc(labels[ui.filter] || "invoices")} here</h3>
        <p>${ui.filter === "overdue" ? "Nothing is late right now. Check back tomorrow — or enjoy the quiet." : "Nothing matches this view yet. Switch back to see every invoice."}</p>
        <div class="empty-actions"><button type="button" class="btn btn-secondary" data-action="show-all">Show all invoices</button></div>
      </div>`;
    return;
  }
  els.invoiceList.innerHTML = sorted.map((inv) => cardHtml(inv, today)).join("");
}

function renderBanners() {
  els.sampleBanner.hidden = !state.invoices.some((i) => i.sample);
}

function render() {
  const today = core.todayYMD(new Date());
  lastToday = today;
  document.body.classList.toggle("is-empty", state.invoices.length === 0);
  renderSummary(today);
  renderList(today);
  renderBanners();
}

// ---------------------------------------------------------------- invoice dialog
function clearFormErrors() {
  els.formErrors.hidden = true;
  els.formErrors.innerHTML = "";
  for (const key of Object.keys(els.f)) {
    const err = $("err-" + key);
    if (err) { err.hidden = true; err.textContent = ""; }
    const input = els.f[key];
    if (input) {
      input.removeAttribute("aria-invalid");
      const field = input.closest(".field");
      if (field) field.classList.remove("has-error");
    }
  }
}

function showFormErrors(errors) {
  clearFormErrors();
  const messages = [];
  let firstInput = null;
  for (const [key, message] of Object.entries(errors)) {
    const err = $("err-" + key);
    const input = els.f[key];
    if (err) { err.textContent = message; err.hidden = false; }
    if (input) {
      input.setAttribute("aria-invalid", "true");
      const field = input.closest(".field");
      if (field) field.classList.add("has-error");
      if (!firstInput) firstInput = input;
    }
    messages.push(message);
  }
  els.formErrors.innerHTML = `<ul>${messages.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>`;
  els.formErrors.hidden = messages.length === 0;
  if (firstInput) firstInput.focus();
}

function openInvoiceDialog(invoice = null) {
  clearFormErrors();
  ui.editingId = invoice ? invoice.id : null;
  const today = core.todayYMD(new Date());
  els.invoiceDialogTitle.textContent = invoice ? "Edit invoice" : "Add invoice";
  els.invoiceSaveBtn.textContent = invoice ? "Save changes" : "Save invoice";
  if (invoice) {
    els.f.client.value = invoice.client;
    els.f.job.value = invoice.job;
    els.f.amount.value = core.formatPlainAmount(invoice.amountCents);
    els.f.currency.value = invoice.currency;
    els.f.invoiceDate.value = invoice.invoiceDate;
    els.f.dueDate.value = invoice.dueDate;
    els.f.email.value = invoice.email;
    els.f.phone.value = invoice.phone;
  } else {
    els.f.client.value = "";
    els.f.job.value = "";
    els.f.amount.value = "";
    els.f.currency.value = "USD";
    els.f.invoiceDate.value = today;
    els.f.dueDate.value = core.addDays(today, 14);
    els.f.email.value = "";
    els.f.phone.value = "";
  }
  els.invoiceDialog.showModal();
  const body = els.invoiceDialog.querySelector(".dialog-body");
  if (body) body.scrollTop = 0;
  setTimeout(() => els.f.client.focus(), 40);
}

els.invoiceDialog.addEventListener("close", () => {
  ui.editingId = null;
  clearFormErrors();
});

els.invoiceForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const today = core.todayYMD(new Date());
  refreshStateFromStorage();
  const existing = ui.editingId ? state.invoices.find((i) => i.id === ui.editingId) : null;
  const raw = {
    client: els.f.client.value,
    job: els.f.job.value,
    amount: els.f.amount.value,
    currency: els.f.currency.value,
    invoiceDate: els.f.invoiceDate.value,
    dueDate: els.f.dueDate.value,
    email: els.f.email.value,
    phone: els.f.phone.value,
  };
  if (existing) {
    raw.remindersSent = existing.remindersSent;
    raw.paidAt = existing.paidAt;
    // Editing a sample makes it the user's own invoice, so "Remove samples" keeps it.
    raw.sample = false;
    raw.createdAt = existing.createdAt;
  }
  const res = core.validateInvoiceInput(raw, { today, existingId: ui.editingId });
  if (!res.ok) {
    showFormErrors(res.errors);
    return;
  }
  const invoice = res.invoice;
  if (existing) {
    state.invoices = state.invoices.map((i) => (i.id === existing.id ? invoice : i));
  } else {
    state.invoices = [...state.invoices, invoice];
  }
  const saved = persist();
  els.invoiceDialog.close();
  render();
  notifySave(saved, existing ? "Invoice updated" : "Invoice added");
});

for (const btn of document.querySelectorAll("[data-net]")) {
  btn.addEventListener("click", () => {
    const base = core.isValidYMD(els.f.invoiceDate.value) ? els.f.invoiceDate.value : core.todayYMD(new Date());
    els.f.dueDate.value = core.addDays(base, Number(btn.dataset.net));
    if (els.f.dueDate.value) {
      const err = $("err-dueDate");
      if (err) err.hidden = true;
      const field = els.f.dueDate.closest(".field");
      if (field) field.classList.remove("has-error");
    }
  });
}

els.f.invoiceDate.addEventListener("change", () => {
  if (!els.f.dueDate.value && core.isValidYMD(els.f.invoiceDate.value)) {
    els.f.dueDate.value = core.addDays(els.f.invoiceDate.value, 14);
  }
});

// ---------------------------------------------------------------- chase dialog
function currentChaseInvoice() {
  return state.invoices.find((i) => i.id === ui.chaseId) || null;
}

function updateInvoice(id, updater) {
  refreshStateFromStorage();
  let found = false;
  state.invoices = state.invoices.map((i) => {
    if (i.id !== id) return i;
    found = true;
    return updater(i);
  });
  if (!found) return { found: false, saved: false };
  return { found: true, saved: persist() };
}

function openChase(id) {
  const inv = state.invoices.find((i) => i.id === id);
  if (!inv) return;
  ui.chaseId = id;
  ui.chaseStep = null;
  renderChase();
  els.chaseDialog.showModal();
  const body = els.chaseDialog.querySelector(".dialog-body");
  if (body) body.scrollTop = 0;
}

function renderChase() {
  const invoice = currentChaseInvoice();
  if (!invoice) { els.chaseDialog.close(); return; }
  const today = core.todayYMD(new Date());
  const age = core.daysOverdueFor(invoice, today);
  const messages = core.getChaseMessages(invoice, { today });
  const rec = core.recommendedStep(invoice, today);

  els.chaseTitle.textContent = invoice.client;
  els.chaseSub.textContent = `${invoice.job || "No job note"} · ${core.formatMoney(invoice.amountCents, invoice.currency)} · due ${core.formatDateLong(invoice.dueDate)}`;

  let callout;
  let calm = false;
  if (invoice.paidAt) {
    callout = `Paid on ${core.formatDateLong(invoice.paidAt)} — nothing left to chase.`;
    calm = true;
  } else if (age !== null && age < 0) {
    callout = `Not due yet — due in ${plural(-age, "day")} on ${core.formatDateLong(invoice.dueDate)}. Nothing to send today; Step 1 is ready if you want an early reminder.`;
    calm = true;
  } else if (rec) {
    const recMsg = messages[rec.step - 1];
    const duePart = age > 0 ? `${plural(age, "day")} overdue` : "due today";
    if (recMsg.sent) {
      const next = messages.find((m) => !m.sent && m.step >= rec.step);
      callout = `Step ${rec.step} · ${rec.label} is marked sent (${core.formatDateLong(recMsg.sentDate)}).${next ? ` Next up: Step ${next.step} · ${next.label}.` : " No later steps are left to schedule."}`;
      calm = true;
    } else {
      callout = `Suggested today · Step ${rec.step} of 4 — ${rec.label} (${duePart}).`;
    }
  } else {
    callout = `Due ${core.formatDateLong(invoice.dueDate)}.`;
    calm = true;
  }
  els.chaseToday.textContent = callout;
  els.chaseToday.classList.toggle("is-calm", calm);

  if (!ui.chaseStep || ui.chaseStep < 1 || ui.chaseStep > 4) {
    let initialStep;
    if (rec && !messages[rec.step - 1].sent) {
      initialStep = rec.step;
    } else if (rec) {
      const after = messages.find((m) => !m.sent && m.step >= rec.step);
      initialStep = after ? after.step : rec.step;
    } else {
      const first = messages.find((m) => !m.sent) || messages[0];
      initialStep = first ? first.step : 1;
    }
    ui.chaseStep = initialStep;
  }
  const active = Number(ui.chaseStep);

  els.chaseSteps.innerHTML = messages.map((m) => `
    <button type="button" class="step-btn${m.step === active ? " is-active" : ""}${m.sent ? " is-sent" : ""}"
      data-step="${m.step}" aria-pressed="${m.step === active}">
      <span class="step-num">Step ${m.step} ${m.sent ? '<span class="tick" aria-label="marked sent">✓</span>' : ""}</span>
      <span class="step-name">${esc(m.label)}</span>
      ${m.recommended ? '<span class="step-rec">Suggested</span>' : ""}
    </button>`).join("");

  const msg = messages[active - 1];
  const sentLine = `<p class="step-sent${msg.sent ? "" : " is-unsent"}">${msg.sent ? `✓ Marked sent ${core.formatDateLong(msg.sentDate)}` : "Not marked sent yet"}</p>`;
  const head = `<div class="step-head"><h3 class="step-label">${esc(msg.label)}</h3><span class="step-timing">${esc(msg.timing)} · ${esc(msg.tone)}</span></div>`;

  let bodyHtml = "";
  if (active < 4) {
    const subjectEsc = esc(msg.subject);
    const emailEsc = esc(msg.email);
    const smsEsc = esc(msg.sms);
    const mailHref = invoice.email
      ? `mailto:${encodeURIComponent(invoice.email)}?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.email)}`
      : "";
    const smsHref = invoice.phone
      ? `sms:${invoice.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(msg.sms)}`
      : "";
    bodyHtml = `
      ${head}${sentLine}
      <div class="block">
        <div class="block-head"><span class="block-label">Subject</span>
          <button type="button" class="copy-btn" data-copy-kind="subject">Copy subject</button></div>
        <div class="subject-line" id="chase-subject">${subjectEsc}</div>
      </div>
      <div class="block">
        <div class="block-head"><span class="block-label">Email draft</span>
          <button type="button" class="copy-btn" data-copy-kind="email">Copy email</button></div>
        <pre class="message" id="chase-email">${emailEsc}</pre>
        <div class="block-actions">
          ${invoice.email
            ? `<a class="btn btn-secondary btn-sm" id="chase-mailto" href="${esc(mailHref)}">Open in email app</a><span class="block-hint">Opens your mail app with this draft — nothing sends until you do.</span>`
            : `<span class="block-hint">Add an email to this invoice to open it in your mail app.</span>`}
        </div>
      </div>
      <div class="block">
        <div class="block-head"><span class="block-label">Text message</span>
          <button type="button" class="copy-btn" data-copy-kind="sms">Copy text</button></div>
        <pre class="message message-sms" id="chase-sms">${smsEsc}</pre>
        <div class="block-actions">
          ${invoice.phone
            ? `<a class="btn btn-secondary btn-sm" id="chase-sms-link" href="${esc(smsHref)}">Open in text app</a><span class="block-hint">Opens your texting app with the draft.</span>`
            : `<span class="block-hint">Add a phone number to this invoice to open it in your text app.</span>`}
        </div>
      </div>`;
  } else {
    const callEsc = esc(msg.callScript);
    const telDigits = invoice.phone ? invoice.phone.replace(/[^\d+]/g, "") : "";
    bodyHtml = `
      ${head}${sentLine}
      <div class="block">
        <div class="block-head"><span class="block-label">Call script</span>
          <button type="button" class="copy-btn" data-copy-kind="callScript">Copy call script</button></div>
        <pre class="message" id="chase-call">${callEsc}</pre>
        <div class="block-actions">
          ${invoice.phone
            ? `<a class="btn btn-secondary btn-sm" id="chase-tel" href="tel:${esc(telDigits)}">Call ${esc(invoice.phone)}</a>`
            : `<span class="block-hint">Add a phone number to this invoice to call from here.</span>`}
        </div>
      </div>`;
  }
  els.chasePanel.innerHTML = bodyHtml;

  els.chaseMarkBtn.textContent = msg.sent ? "Undo marked sent" : "Mark step sent";
  els.chaseMarkBtn.disabled = Boolean(invoice.paidAt);
  els.chaseIcsBtn.disabled = Boolean(invoice.paidAt);
}

els.chaseSteps.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-step]");
  if (!btn) return;
  ui.chaseStep = Number(btn.dataset.step);
  renderChase();
  const fresh = els.chaseSteps.querySelector(`[data-step="${ui.chaseStep}"]`);
  if (fresh) fresh.focus();
});

els.chasePanel.addEventListener("click", async (event) => {
  const btn = event.target.closest("[data-copy-kind]");
  if (!btn) return;
  const invoice = currentChaseInvoice();
  if (!invoice) return;
  const today = core.todayYMD(new Date());
  const messages = core.getChaseMessages(invoice, { today });
  const msg = messages[Number(ui.chaseStep) - 1];
  const kind = btn.dataset.copyKind;
  const map = { subject: [msg.subject, "Subject"], email: [msg.email, "Email draft"], sms: [msg.sms, "Text message"], callScript: [msg.callScript, "Call script"] };
  const [text, noun] = map[kind] || [];
  if (typeof text === "string") await copyText(text, btn, noun);
});

els.chaseMarkBtn.addEventListener("click", () => {
  const invoice = currentChaseInvoice();
  if (!invoice) return;
  const today = core.todayYMD(new Date());
  const step = Number(ui.chaseStep);
  const messages = core.getChaseMessages(invoice, { today });
  const msg = messages[step - 1];
  const res = updateInvoice(invoice.id, (inv) => (msg.sent ? core.undoStepSent(inv, step) : core.markStepSent(inv, step, today)));
  render();
  if (els.chaseDialog.open) renderChase();
  if (!res.found) {
    showToast("That invoice was changed in another tab — refreshed.");
    return;
  }
  notifySave(res.saved, msg.sent ? `Step ${step} marked not sent` : `Step ${step} marked sent — nice work`);
});

els.chaseIcsBtn.addEventListener("click", () => {
  const invoice = currentChaseInvoice();
  if (!invoice) return;
  downloadFollowUps([invoice], `duebadger-${slugify(invoice.client)}-follow-ups.ics`);
});

function downloadFollowUps(invoices, filename) {
  const today = core.todayYMD(new Date());
  const ics = core.buildICS(invoices, { today, generatedAt: new Date().toISOString() });
  const count = (ics.match(/BEGIN:VEVENT/g) || []).length;
  if (!count) {
    showToast("No unsent steps left to add to your calendar.");
    return;
  }
  download(filename, ics, "text/calendar;charset=utf-8");
  showToast(`${plural(count, "follow-up")} added to your .ics download`);
}

// ---------------------------------------------------------------- data dialog
function showImportErrors(errors) {
  els.importErrors.innerHTML = `<ul>${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
  els.importErrors.hidden = errors.length === 0;
}

function openDataDialog() {
  showImportErrors([]);
  const hasSamples = state.invoices.some((i) => i.sample);
  $("data-remove-samples").hidden = !hasSamples;
  $("data-reset").disabled = state.invoices.length === 0;
  els.dataDialog.showModal();
}

$("open-data").addEventListener("click", openDataDialog);

$("data-export-json").addEventListener("click", () => {
  const today = core.todayYMD(new Date());
  download(`duebadger-backup-${today}.json`, core.buildBackup(state, { exportedAt: new Date().toISOString() }), "application/json");
  showToast("Backup downloaded — keep it somewhere safe");
});

$("data-export-csv").addEventListener("click", () => {
  if (!state.invoices.length) { showToast("Add an invoice first — there's nothing to export yet."); return; }
  const today = core.todayYMD(new Date());
  download(`duebadger-aging-${today}.csv`, core.toCSV(state.invoices, today), "text/csv;charset=utf-8");
  showToast("Aging report downloaded");
});

$("data-export-ics").addEventListener("click", () => {
  const today = core.todayYMD(new Date());
  downloadFollowUps(state.invoices, `duebadger-follow-ups-${today}.ics`);
});

$("data-print").addEventListener("click", () => {
  const today = core.todayYMD(new Date());
  const sum = core.summarize(state.invoices, today);
  const outText = sum.currencies.filter((c) => c.outstandingCents > 0)
    .map((c) => `${core.formatMoney(c.outstandingCents, c.currency)} outstanding`).join(" · ") || "nothing outstanding";
  const overdueText = sum.currencies.filter((c) => c.overdueCents > 0)
    .map((c) => `${core.formatMoney(c.overdueCents, c.currency)} overdue`).join(" · ") || "nothing overdue";
  els.printDate.textContent = `Prepared ${core.formatDateLong(today)} · ${plural(state.invoices.length, "invoice")} on file · ${outText} · ${overdueText} · local-only records`;
  const prevFilter = ui.filter;
  ui.filter = "all";
  render();
  els.dataDialog.close();
  setTimeout(() => {
    window.print();
    ui.filter = prevFilter;
    render();
  }, 100);
});

$("data-import-json").addEventListener("click", () => {
  els.importFile.value = "";
  els.importFile.click();
});

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files && els.importFile.files[0];
  if (!file) return;
  let text;
  try {
    text = await file.text();
  } catch {
    showImportErrors(["Couldn't read that file. Try exporting a fresh backup."]);
    return;
  }
  if (text.length > 8 * 1024 * 1024) {
    showImportErrors(["That file is too large to be a DueBadger backup."]);
    return;
  }
  const today = core.todayYMD(new Date());
  const res = core.importBackup(text, { today });
  if (!res.ok) {
    showImportErrors(res.errors);
    return;
  }
  showImportErrors([]);
  const ok = await askConfirm({
    title: "Replace local data?",
    body: `Import ${plural(res.count, "invoice")} and replace the ${plural(state.invoices.length, "invoice")} currently in this browser? This can't be undone — export a backup first if you're unsure.`,
    confirmLabel: "Import & replace",
    danger: state.invoices.length > 0,
  });
  if (!ok) return;
  state = res.state;
  const saved = persist();
  render();
  els.dataDialog.close();
  notifySave(saved, `Imported ${plural(res.count, "invoice")}`);
});

async function removeSamples() {
  const samples = state.invoices.filter((i) => i.sample);
  if (!samples.length) return;
  const ok = await askConfirm({
    title: "Remove sample invoices?",
    body: `Remove the ${plural(samples.length, "sample invoice")}? Your own invoices stay untouched.`,
    confirmLabel: "Remove samples",
    danger: false,
  });
  if (!ok) return;
  refreshStateFromStorage();
  state.invoices = state.invoices.filter((i) => !i.sample);
  const saved = persist();
  render();
  openDataDialogRefresh();
  notifySave(saved, "Sample invoices removed");
}

function openDataDialogRefresh() {
  if (els.dataDialog.open) {
    const hasSamples = state.invoices.some((i) => i.sample);
    $("data-remove-samples").hidden = !hasSamples;
    $("data-reset").disabled = state.invoices.length === 0;
  }
}

$("data-remove-samples").addEventListener("click", removeSamples);
$("remove-samples-banner").addEventListener("click", removeSamples);
$("dismiss-recovery").addEventListener("click", () => { els.recoveryBanner.hidden = true; });

$("data-reset").addEventListener("click", async () => {
  if (!state.invoices.length) return;
  const ok = await askConfirm({
    title: "Reset all local data?",
    body: `Delete all ${plural(state.invoices.length, "invoice")} from this browser? Export a backup first — this can't be undone.`,
    confirmLabel: "Delete everything",
    danger: true,
  });
  if (!ok) return;
  state = core.defaultState();
  const saved = persist();
  ui.filter = "all";
  render();
  els.dataDialog.close();
  notifySave(saved, "All local data cleared");
});

// ---------------------------------------------------------------- global actions
document.addEventListener("click", async (event) => {
  const closer = event.target.closest("[data-close-dialog]");
  if (closer) {
    const dlg = closer.closest("dialog");
    if (dlg) dlg.close();
    return;
  }

  const filterBtn = event.target.closest("[data-filter]");
  if (filterBtn) {
    ui.filter = filterBtn.dataset.filter;
    render();
    return;
  }

  const actionEl = event.target.closest("[data-action]");
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  const id = actionEl.dataset.id;
  const today = core.todayYMD(new Date());

  if (action === "add") { openInvoiceDialog(); return; }
  if (action === "samples") {
    const samples = core.makeSampleInvoices(today);
    refreshStateFromStorage();
    state.invoices = [...state.invoices.filter((i) => !i.sample), ...samples];
    const saved = persist();
    ui.filter = "all";
    render();
    notifySave(saved, "Sample invoices added");
    return;
  }
  if (action === "show-all") { ui.filter = "all"; render(); return; }
  if (!id) return;
  refreshStateFromStorage();
  const invoice = state.invoices.find((i) => i.id === id);
  if (!invoice) {
    render();
    showToast("That invoice was changed in another tab — refreshed.");
    return;
  }

  if (action === "chase") { openChase(id); return; }
  if (action === "edit") { openInvoiceDialog(invoice); return; }
  if (action === "paid") {
    const res = updateInvoice(id, (inv) => ({ ...inv, paidAt: today, updatedAt: new Date().toISOString() }));
    render();
    if (!res.found) showToast("That invoice was changed in another tab — refreshed.");
    else notifySave(res.saved, `${invoice.client} marked paid`);
    return;
  }
  if (action === "unpaid") {
    const res = updateInvoice(id, (inv) => ({ ...inv, paidAt: null, updatedAt: new Date().toISOString() }));
    render();
    if (!res.found) showToast("That invoice was changed in another tab — refreshed.");
    else notifySave(res.saved, `${invoice.client} moved back to unpaid`);
    return;
  }
  if (action === "delete") {
    const ok = await askConfirm({
      title: `Delete invoice for ${invoice.client}?`,
      body: `${core.formatMoney(invoice.amountCents, invoice.currency)} · due ${core.formatDateLong(invoice.dueDate)}. This removes it from this browser permanently.`,
      confirmLabel: "Delete invoice",
      danger: true,
    });
    if (!ok) return;
    refreshStateFromStorage();
    state.invoices = state.invoices.filter((i) => i.id !== id);
    const saved = persist();
    render();
    notifySave(saved, "Invoice deleted");
  }
});

// clicking the backdrop closes only non-form dialogs (chase/data)
for (const dlg of [els.chaseDialog, els.dataDialog]) {
  dlg.addEventListener("click", (event) => {
    if (event.target === dlg) {
      const rect = dlg.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) dlg.close();
    }
  });
}

// ---------------------------------------------------------------- init
function populateCurrencies() {
  els.f.currency.innerHTML = core.CURRENCIES.map((c) => `<option value="${esc(c.code)}">${esc(c.label)}</option>`).join("");
}

$("add-invoice-top").addEventListener("click", () => openInvoiceDialog());

setInterval(() => {
  const now = core.todayYMD(new Date());
  if (now !== lastToday) {
    lastToday = now;
    render();
    if (els.chaseDialog.open) renderChase();
  }
}, 60000);

populateCurrencies();
load();
render();

window.addEventListener("storage", (event) => {
  if (event.key !== STORAGE_KEY || saveFailedPending) return;
  const loaded = core.loadState(event.newValue);
  state = loaded.state;
  if (loaded.dropped) els.recoveryBanner.hidden = false;
  render();
  if (els.chaseDialog.open) renderChase();
  openDataDialogRefresh();
});

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

window.__duebadger = { version: APP_VERSION };
