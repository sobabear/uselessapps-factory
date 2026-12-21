// DueBadger core logic — pure, dependency-free, testable in Node and the browser.

export const APP_NAME = "DueBadger";
export const SCHEMA_VERSION = 1;

export const CURRENCIES = [
  { code: "USD", label: "USD $" },
  { code: "CAD", label: "CAD $" },
  { code: "AUD", label: "AUD $" },
  { code: "NZD", label: "NZD $" },
  { code: "GBP", label: "GBP £" },
  { code: "EUR", label: "EUR €" },
  { code: "SGD", label: "SGD $" },
  { code: "INR", label: "INR ₹" },
  { code: "KRW", label: "KRW ₩" },
];

export const STEP_THRESHOLDS = [0, 4, 11, 21];

export const STEP_DEFINITIONS = [
  { step: 1, key: "friendly", label: "Friendly reminder", timing: "Day 0–3 after due date" },
  { step: 2, key: "firm", label: "Firm follow-up", timing: "Day 4–10 after due date" },
  { step: 3, key: "final", label: "Final reminder", timing: "Day 11–20 after due date" },
  { step: 4, key: "call", label: "Phone call script", timing: "Day 21+ after due date" },
];

export const MAX_AMOUNT_CENTS = 9999999999; // $99,999,999.99

// ---------------------------------------------------------------- dates

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86400000;

export function parseYMD(str) {
  if (typeof str !== "string") return null;
  const m = YMD_RE.exec(str.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

export function isValidYMD(str) {
  return parseYMD(str) !== null;
}

export function ymdToDayNumber(str) {
  const p = parseYMD(str);
  if (!p) return null;
  return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS);
}

export function dayNumberToYMD(n) {
  const dt = new Date(n * DAY_MS);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(ymd, n) {
  const num = ymdToDayNumber(ymd);
  if (num === null || !Number.isFinite(n)) return null;
  return dayNumberToYMD(num + Math.trunc(n));
}

export function daysBetween(fromYMD, toYMD) {
  const a = ymdToDayNumber(fromYMD);
  const b = ymdToDayNumber(toYMD);
  if (a === null || b === null) return null;
  return b - a;
}

export function todayYMD(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function utcDateFromYMD(ymd) {
  const p = parseYMD(ymd);
  if (!p) return null;
  return new Date(Date.UTC(p.y, p.m - 1, p.d));
}

export function formatDateLong(ymd) {
  const dt = utcDateFromYMD(ymd);
  if (!dt) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(dt);
}

export function formatDateShort(ymd) {
  const dt = utcDateFromYMD(ymd);
  if (!dt) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", timeZone: "UTC",
  }).format(dt);
}

function isoUtcStamp(isoOrDate) {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return "19700101T000000Z";
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  const h = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const s = String(d.getUTCSeconds()).padStart(2, "0");
  return `${y}${mo}${da}T${h}${mi}${s}Z`;
}

// ---------------------------------------------------------------- money

export function parseAmountToCents(input) {
  if (typeof input === "number" && Number.isFinite(input)) {
    if (!Number.isInteger(input * 100) || input <= 0) return null;
    const cents = Math.round(input * 100);
    return cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
  }
  if (typeof input !== "string") return null;
  let s = input.trim().replace(/\s+/g, "").replace(/^[$£€₹₩]/, "");
  if (!s) return null;
  let whole = "";
  let frac = "";
  if (s.includes(",")) {
    if (s.includes(".")) {
      // Both separators: accept US "1,234.56" or European "1.234,56" grouping only.
      if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(s)) {
        [whole, frac] = s.replace(/,/g, "").split(".");
      } else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) {
        [whole, frac] = s.replace(/\./g, "").split(",");
      } else {
        return null;
      }
    } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
      // Valid thousands grouping: 1,250 / 12,345,678
      whole = s.replace(/,/g, "");
      frac = "";
    } else if (/^\d+,\d{1,2}$/.test(s)) {
      // Decimal comma (e.g. 1250,50): only when not a valid thousands group above.
      [whole, frac] = s.split(",");
    } else {
      return null;
    }
  } else {
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    [whole, frac = ""] = s.split(".");
  }
  if (whole.length > 10 || frac.length > 2) return null;
  const wholeNum = Number(whole);
  if (!Number.isSafeInteger(wholeNum)) return null;
  const cents = wholeNum * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) return null;
  return cents;
}

const ZERO_DECIMAL_CURRENCIES = new Set(["KRW"]);

export function formatMoney(cents, currency = "USD") {
  if (!Number.isFinite(cents)) return "";
  const digits = ZERO_DECIMAL_CURRENCIES.has(currency) ? 0 : 2;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(digits)} ${currency}`;
  }
}

export function formatPlainAmount(cents, currency = "USD") {
  if (!Number.isFinite(cents)) return "";
  return (cents / 100).toFixed(ZERO_DECIMAL_CURRENCIES.has(currency) ? 0 : 2);
}

// ---------------------------------------------------------------- validation

function cleanText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

function validEmail(v) {
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function validPhone(v) {
  const digits = v.replace(/\D/g, "");
  return v.length <= 25 && digits.length >= 5 && /^[+0-9()\-.\s]+$/.test(v);
}

export function makeId() {
  if (typeof crypto !== "undefined" && crypto && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `inv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function validateInvoiceInput(input, { today = todayYMD(), existingId = null } = {}) {
  const errors = {};
  const raw = input || {};
  const client = cleanText(raw.client);
  if (!client) errors.client = "Add a client name.";
  else if (client.length > 80) errors.client = "Keep the client name under 80 characters.";

  const job = cleanText(raw.job);
  if (job.length > 120) errors.job = "Keep the job description under 120 characters.";

  let amountCents;
  if (raw.amount !== undefined && raw.amount !== null && raw.amount !== "") {
    amountCents = parseAmountToCents(raw.amount);
  } else if (Number.isInteger(raw.amountCents) && raw.amountCents > 0 && raw.amountCents <= MAX_AMOUNT_CENTS) {
    amountCents = raw.amountCents;
  } else {
    amountCents = null;
  }
  if (amountCents === null) errors.amount = "Enter an amount above 0, like 1250 or 1250.50.";

  const currency = String(raw.currency || "USD").toUpperCase();
  if (!CURRENCIES.some((c) => c.code === currency)) errors.currency = "Pick a supported currency.";

  const invoiceDate = String(raw.invoiceDate || "").trim();
  if (!isValidYMD(invoiceDate)) {
    errors.invoiceDate = "Enter the invoice date as YYYY-MM-DD.";
  } else {
    const future = daysBetween(today, invoiceDate);
    if (future !== null && future > 366) errors.invoiceDate = "That invoice date is more than a year ahead — check it.";
  }

  const dueDate = String(raw.dueDate || "").trim();
  if (!isValidYMD(dueDate)) {
    errors.dueDate = "Enter the due date as YYYY-MM-DD.";
  } else if (isValidYMD(invoiceDate) && ymdToDayNumber(dueDate) < ymdToDayNumber(invoiceDate)) {
    errors.dueDate = "The due date can't be before the invoice date.";
  }

  const email = cleanText(raw.email);
  if (email && !validEmail(email)) errors.email = "Check the email address.";

  const phone = cleanText(raw.phone);
  if (phone && !validPhone(phone)) errors.phone = "Check the phone number.";

  if (Object.keys(errors).length) return { ok: false, errors };

  const now = new Date().toISOString();
  const invoice = {
    id: existingId || (typeof raw.id === "string" && raw.id ? raw.id : makeId()),
    client,
    job,
    amountCents,
    currency,
    invoiceDate,
    dueDate,
    email,
    phone,
    paidAt: raw.paidAt && isValidYMD(raw.paidAt) ? raw.paidAt : null,
    remindersSent: Array.isArray(raw.remindersSent) ? sanitizeReminders(raw.remindersSent) : [],
    sample: raw.sample === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : now,
    updatedAt: now,
  };
  return { ok: true, errors: {}, invoice };
}

function sanitizeReminders(list) {
  const seen = new Set();
  const out = [];
  for (const r of list || []) {
    if (!r || typeof r !== "object") continue;
    const step = Number(r.step);
    if (!Number.isInteger(step) || step < 1 || step > 4 || seen.has(step)) continue;
    if (!isValidYMD(r.date)) continue;
    seen.add(step);
    out.push({ step, date: r.date });
  }
  return out.sort((a, b) => a.step - b.step);
}

// ---------------------------------------------------------------- state & storage

export function defaultState() {
  return { schemaVersion: SCHEMA_VERSION, invoices: [] };
}

function normalizeStoredInvoice(obj, { strict = false } = {}) {
  const errors = [];
  if (!obj || typeof obj !== "object") return { errors: ["Not an invoice object."] };
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  if (!id || id.length > 80) errors.push("Missing or invalid id.");
  const client = cleanText(obj.client);
  if (!client || client.length > 80) errors.push("Missing or invalid client.");
  const job = cleanText(obj.job);
  if (job.length > 120) errors.push("Job too long.");
  const amountCents = obj.amountCents;
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > MAX_AMOUNT_CENTS) errors.push("Invalid amount.");
  const currency = String(obj.currency || "").toUpperCase();
  if (!CURRENCIES.some((c) => c.code === currency)) errors.push("Invalid currency.");
  if (!isValidYMD(obj.invoiceDate)) errors.push("Invalid invoice date.");
  if (!isValidYMD(obj.dueDate)) errors.push("Invalid due date.");
  if (isValidYMD(obj.invoiceDate) && isValidYMD(obj.dueDate) && ymdToDayNumber(obj.dueDate) < ymdToDayNumber(obj.invoiceDate)) {
    errors.push("Due date before invoice date.");
  }
  if (obj.paidAt !== null && obj.paidAt !== undefined && !isValidYMD(obj.paidAt)) errors.push("Invalid paid date.");
  const email = cleanText(obj.email || "");
  if (email && !validEmail(email)) errors.push("Invalid email.");
  const phone = cleanText(obj.phone || "");
  if (phone && !validPhone(phone)) errors.push("Invalid phone.");
  if (obj.remindersSent !== undefined && !Array.isArray(obj.remindersSent)) errors.push("Invalid reminders.");
  if (errors.length) return { errors };
  const now = new Date().toISOString();
  return {
    errors: [],
    invoice: {
      id, client, job, amountCents, currency,
      invoiceDate: obj.invoiceDate, dueDate: obj.dueDate, email, phone,
      paidAt: obj.paidAt || null,
      remindersSent: sanitizeReminders(obj.remindersSent || []),
      sample: obj.sample === true,
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : now,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : now,
      ...(strict ? {} : {}),
    },
  };
}

export function loadState(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return { state: defaultState(), recovered: false, dropped: 0 };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { state: defaultState(), recovered: true, dropped: 0 };
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.invoices)) {
    return { state: defaultState(), recovered: true, dropped: 0 };
  }
  const invoices = [];
  let dropped = 0;
  for (const item of parsed.invoices) {
    const res = normalizeStoredInvoice(item);
    if (res.invoice) invoices.push(res.invoice);
    else dropped += 1;
  }
  return { state: { schemaVersion: SCHEMA_VERSION, invoices }, recovered: dropped > 0, dropped };
}

export function buildBackup(state, { exportedAt = new Date().toISOString() } = {}) {
  return JSON.stringify({
    app: "duebadger",
    schemaVersion: SCHEMA_VERSION,
    kind: "backup",
    exportedAt,
    invoices: (state && state.invoices) || [],
  }, null, 2) + "\n";
}

export function importBackup(text, { today = todayYMD() } = {}) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["That file isn't valid JSON."], state: null };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errors: ["That doesn't look like a DueBadger backup file."], state: null };
  }
  if (parsed.app !== "duebadger") {
    return { ok: false, errors: ["That backup is missing the DueBadger app marker."], state: null };
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, errors: [`Unsupported backup version: ${String(parsed.schemaVersion)}.`], state: null };
  }
  if (!Array.isArray(parsed.invoices)) {
    return { ok: false, errors: ["The backup has no invoices list."], state: null };
  }
  const errors = [];
  const invoices = [];
  const ids = new Set();
  parsed.invoices.forEach((raw, idx) => {
    const res = normalizeStoredInvoice(raw, { strict: true });
    if (res.errors.length) {
      errors.push(`Invoice ${idx + 1}: ${res.errors.join(" ")}`);
      return;
    }
    if (ids.has(res.invoice.id)) {
      errors.push(`Invoice ${idx + 1}: duplicate id.`);
      return;
    }
    ids.add(res.invoice.id);
    invoices.push(res.invoice);
  });
  if (errors.length) return { ok: false, errors: errors.slice(0, 8), state: null };
  return { ok: true, errors: [], state: { schemaVersion: SCHEMA_VERSION, invoices }, count: invoices.length };
}

// ---------------------------------------------------------------- invoice status & summaries

export function daysOverdueFor(invoice, today = todayYMD()) {
  return daysBetween(invoice.dueDate, today);
}

export function invoiceStatus(invoice, today = todayYMD()) {
  if (invoice.paidAt) {
    return { key: "paid", label: `Paid ${formatDateLong(invoice.paidAt)}`, daysOverdue: null, daysUntil: null };
  }
  const daysOverdue = daysOverdueFor(invoice, today);
  if (daysOverdue === null) {
    return { key: "upcoming", label: "Due date invalid", daysOverdue: null, daysUntil: null };
  }
  if (daysOverdue > 0) {
    const n = daysOverdue;
    return { key: "overdue", label: `Overdue by ${n} day${n === 1 ? "" : "s"}`, daysOverdue, daysUntil: null };
  }
  if (daysOverdue === 0) {
    return { key: "due_today", label: "Due today", daysOverdue: 0, daysUntil: 0 };
  }
  const until = -daysOverdue;
  if (until <= 7) {
    return { key: "due_soon", label: until === 1 ? "Due tomorrow" : `Due in ${until} days`, daysOverdue: 0, daysUntil: until };
  }
  return { key: "upcoming", label: `Due in ${until} days`, daysOverdue: 0, daysUntil: until };
}

export function isUnpaid(invoice) {
  return !invoice.paidAt;
}

export function summarize(invoices, today = todayYMD()) {
  const byCurrency = {};
  const counts = { total: invoices.length, unpaid: 0, overdue: 0, dueSoon: 0, paid: 0 };
  let oldestOverdueDays = 0;
  const ensure = (code) => {
    if (!byCurrency[code]) byCurrency[code] = { currency: code, outstandingCents: 0, overdueCents: 0, unpaidCount: 0, overdueCount: 0 };
    return byCurrency[code];
  };
  for (const inv of invoices) {
    const st = invoiceStatus(inv, today);
    if (st.key === "paid") {
      counts.paid += 1;
      continue;
    }
    counts.unpaid += 1;
    const bucket = ensure(inv.currency);
    bucket.outstandingCents += inv.amountCents;
    bucket.unpaidCount += 1;
    if (st.key === "overdue") {
      counts.overdue += 1;
      bucket.overdueCents += inv.amountCents;
      bucket.overdueCount += 1;
      if (st.daysOverdue > oldestOverdueDays) oldestOverdueDays = st.daysOverdue;
    } else if (st.key === "due_today" || st.key === "due_soon") {
      counts.dueSoon += 1;
    }
  }
  const currencies = Object.values(byCurrency).sort((a, b) => b.outstandingCents - a.outstandingCents || a.currency.localeCompare(b.currency));
  return { byCurrency, currencies, counts, oldestOverdueDays };
}

export function filterInvoices(invoices, filter = "all", today = todayYMD()) {
  if (filter === "all") return invoices.slice();
  if (filter === "paid") return invoices.filter((i) => i.paidAt);
  if (filter === "overdue") return invoices.filter((i) => invoiceStatus(i, today).key === "overdue");
  if (filter === "due_soon") {
    return invoices.filter((i) => {
      const k = invoiceStatus(i, today).key;
      return k === "due_today" || k === "due_soon";
    });
  }
  if (filter === "unpaid") return invoices.filter((i) => !i.paidAt);
  return invoices.slice();
}

export function sortInvoices(invoices, today = todayYMD()) {
  const rank = { overdue: 0, due_today: 1, due_soon: 2, upcoming: 3, paid: 4 };
  return invoices.slice().sort((a, b) => {
    const sa = invoiceStatus(a, today), sb = invoiceStatus(b, today);
    const ra = rank[sa.key] ?? 9, rb = rank[sb.key] ?? 9;
    if (ra !== rb) return ra - rb;
    if (sa.key === "overdue" && sb.key === "overdue") return (sb.daysOverdue - sa.daysOverdue) || a.client.localeCompare(b.client);
    if (sa.key === "paid" && sb.key === "paid") return (b.paidAt || "").localeCompare(a.paidAt || "");
    if (sa.key !== "paid" && sb.key !== "paid") return (a.dueDate.localeCompare(b.dueDate)) || a.client.localeCompare(b.client);
    return a.client.localeCompare(b.client);
  });
}

export function agingBucket(invoice, today = todayYMD()) {
  const st = invoiceStatus(invoice, today);
  if (st.key === "paid") return "paid";
  if (st.key === "overdue") {
    const d = st.daysOverdue;
    if (d <= 14) return "1-14";
    if (d <= 30) return "15-30";
    if (d <= 60) return "31-60";
    return "61+";
  }
  return "current";
}

// ---------------------------------------------------------------- chase kit

export function recommendedStep(invoice, today = todayYMD()) {
  if (invoice.paidAt) return null;
  const age = daysOverdueFor(invoice, today);
  if (age === null) return null;
  let found = null;
  for (let i = 0; i < STEP_THRESHOLDS.length; i += 1) {
    if (age >= STEP_THRESHOLDS[i]) found = STEP_DEFINITIONS[i];
  }
  return found;
}

export function stepDate(invoice, step) {
  const th = STEP_THRESHOLDS[step - 1];
  if (th === undefined) return null;
  return addDays(invoice.dueDate, th);
}

// Unsent steps from the currently suggested step forward. Steps whose nominal
// date has already passed are due TODAY (never silently skipped as "nothing
// scheduled" while an overdue invoice still needs action).
export function plannedFollowUps(invoice, today = todayYMD()) {
  if (invoice.paidAt) return [];
  const sent = new Set((invoice.remindersSent || []).map((r) => r.step));
  const rec = recommendedStep(invoice, today);
  const minStep = rec ? rec.step : 1;
  const todayNum = ymdToDayNumber(today);
  const out = [];
  for (const def of STEP_DEFINITIONS) {
    if (def.step < minStep || sent.has(def.step)) continue;
    const scheduledDate = stepDate(invoice, def.step);
    if (!scheduledDate) continue;
    const dueToday = ymdToDayNumber(scheduledDate) <= todayNum;
    out.push({
      step: def.step,
      label: def.label,
      scheduledDate,
      date: dueToday ? today : scheduledDate,
      dueToday,
    });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.step - b.step);
  return out;
}

export function nextFollowUp(invoice, today = todayYMD()) {
  const list = plannedFollowUps(invoice, today);
  if (!list.length) return null;
  const { step, label, date, scheduledDate, dueToday } = list[0];
  return { step, label, date, scheduledDate, dueToday };
}

function greetingName(client) {
  return cleanText(client || "") || "there";
}

function signOff(senderName) {
  const name = cleanText(senderName || "");
  return name ? `\n\nThanks,\n${name}` : "\n\nThanks,";
}

function smsSign(senderName) {
  const name = cleanText(senderName || "");
  return name ? ` — ${name}` : "";
}

function duePhrase(invoice, age) {
  const due = formatDateLong(invoice.dueDate);
  if (age === null) return `was due on ${due}`;
  if (age > 0) return `was due on ${due} — that's ${age} day${age === 1 ? "" : "s"} ago now`;
  if (age === 0) return `is due today (${due})`;
  const until = -age;
  return `is due on ${due} (${until} day${until === 1 ? "" : "s"} from now)`;
}

function shortDue(invoice, age) {
  const due = formatDateShort(invoice.dueDate);
  if (age === null) return `was due ${due}`;
  if (age > 0) return `was due ${due} (${age}d ago)`;
  if (age === 0) return `is due today`;
  return `is due ${due}`;
}

function subjectFact(invoice) {
  return invoice.job ? `${invoice.job}` : "the recent work";
}

function amountText(invoice) {
  return formatMoney(invoice.amountCents, invoice.currency);
}

function overageNote(age) {
  if (age === null || age <= 0) return "";
  return ` (${age} day${age === 1 ? "" : "s"} past due)`;
}

export function getChaseMessages(invoice, { today = todayYMD(), senderName = "" } = {}) {
  const age = daysOverdueFor(invoice, today);
  const rec = recommendedStep(invoice, today);
  const recStep = rec ? rec.step : null;
  const sentByStep = new Map((invoice.remindersSent || []).map((r) => [r.step, r.date]));
  const first = greetingName(invoice.client);
  const amount = amountText(invoice);
  const job = invoice.job || "recent work";
  const dueLong = formatDateLong(invoice.dueDate);
  const dueShort = formatDateShort(invoice.dueDate);
  const sign = signOff(senderName);
  const smsTxtSign = smsSign(senderName);

  const steps = [];

  // Step 1 — Friendly reminder
  steps.push({
    step: 1,
    label: "Friendly reminder",
    timing: "Day 0–3 after due date",
    tone: "Warm and low-pressure",
    subject: `Quick reminder: ${amount} invoice for ${job}`,
    email: `Hi ${first},

Just a friendly reminder that ${amount} for ${job} ${duePhrase(invoice, age)}.

If it's already on your list, thank you — no need to reply. If you're not sure which invoice this is, or need it resent, just reply and I'll sort it out. Could you let me know roughly when you expect to send payment?

Thanks again,${senderName ? `\n${cleanText(senderName)}` : ""}`,
    sms: `Hi ${first}, a friendly reminder that ${amount} for ${job} ${shortDue(invoice, age)}. Could you let me know when payment is coming? Thanks!${smsTxtSign}`,
    recommended: !invoice.paidAt && recStep === 1,
    sentDate: sentByStep.get(1) || null,
    sent: sentByStep.has(1),
  });

  // Step 2 — Firm follow-up
  steps.push({
    step: 2,
    label: "Firm follow-up",
    timing: "Day 4–10 after due date",
    tone: "Clear and direct",
    subject: `Following up: ${amount} invoice${overageNote(age)}`,
    email: `Hi ${first},

I'm following up on the invoice for ${amount} (${job}), which ${duePhrase(invoice, age)}. I don't have a record of payment yet.

Could you send payment by the end of the week, or let me know a specific date you can commit to? If something about the invoice or the work needs attention first, tell me and I'll take a look today.

Appreciate it,${senderName ? `\n${cleanText(senderName)}` : ""}`,
    sms: `Hi ${first}, following up on ${amount} for ${job} — ${"it " + shortDue(invoice, age)} and I don't have payment yet. Can you send it this week, or give me a date you can commit to? Thanks${smsTxtSign}`,
    recommended: !invoice.paidAt && recStep === 2,
    sentDate: sentByStep.get(2) || null,
    sent: sentByStep.has(2),
  });

  // Step 3 — Final reminder
  steps.push({
    step: 3,
    label: "Final reminder",
    timing: "Day 11–20 after due date",
    tone: "Firm, still professional",
    subject: age > 0
      ? `Needs your attention: ${amount} invoice is now ${age} ${age === 1 ? "day" : "days"} past due`
      : `Heads-up: ${amount} invoice for ${job} is due ${dueLong}`,
    email: `Hi ${first},

I still haven't received payment for ${amount} (${job}), which ${duePhrase(invoice, age)}. I need to get this one resolved this week.

Please either send payment now, or reply today with a specific date and method you can commit to. If there's a problem with the work or the invoice, let me know right away so we can talk it through.

I'd rather sort this out directly with you than let it drag on.

Regards,${senderName ? `\n${cleanText(senderName)}` : ""}`,
    sms: `Hi ${first}, ${amount} for ${job} is still unpaid (${shortDue(invoice, age)}). I need to get this resolved this week — please send payment or reply with a date you can commit to today. Thanks${smsTxtSign}`,
    recommended: !invoice.paidAt && recStep === 3,
    sentDate: sentByStep.get(3) || null,
    sent: sentByStep.has(3),
  });

  // Step 4 — Phone call script
  steps.push({
    step: 4,
    label: "Phone call script",
    timing: "Day 21+ after due date",
    tone: "Calm, direct conversation guide",
    callScript: `Call ${invoice.client}${invoice.phone ? ` at ${invoice.phone}` : ""} — best time is early in the day.

GOAL: Leave the call with a specific payment date, or a clear next step.

OPEN
"Hi ${first}, it's ${cleanText(senderName) || "[your name]"}${invoice.job ? ` about the ${invoice.job}` : ""}. I'm calling to sort out the invoice for ${amount}, which ${duePhrase(invoice, age)}. Do you have a couple of minutes?"

IF THEY SAY THEY'LL PAY SOON
"I appreciate that. What exact date can you send it by? I'll mark it down and send you a short text to confirm."

IF THEY SAY THEY HAVEN'T GOT THE INVOICE / MONEY IS TIGHT
"Let me resend it right now while we're on the phone. If paying it all today isn't possible, what date works for the first payment, and can we agree on the rest?"

IF THEY DISPUTE THE WORK OR INVOICE
"Thanks for telling me. What specifically needs sorting? I want to fix it fairly. Can we agree on what happens next and by when?"

IF THEY PUSH BACK ON THE CALL
"I understand — I'd rather sort this out directly with you than let it sit. I just need a realistic date for payment."

BEFORE YOU HANG UP
1. Confirm the exact amount and date out loud.
2. Send a short text or email: "Thanks — confirming payment of ${amount} by [date]."
3. Log the date in DueBadger (mark this step sent) and set a calendar reminder for the day after.

TONE: Slow down, stay neutral, don't threaten. If the call gets heated, say you'll follow up in writing and end the call. This script is general guidance, not legal advice.`,
    recommended: !invoice.paidAt && recStep === 4,
    sentDate: sentByStep.get(4) || null,
    sent: sentByStep.has(4),
  });

  return steps;
}

export function markStepSent(invoice, step, today = todayYMD()) {
  const n = Number(step);
  if (!Number.isInteger(n) || n < 1 || n > 4) return invoice;
  const list = (invoice.remindersSent || []).filter((r) => r.step !== n);
  list.push({ step: n, date: today });
  list.sort((a, b) => a.step - b.step);
  return { ...invoice, remindersSent: list, updatedAt: new Date().toISOString() };
}

export function undoStepSent(invoice, step) {
  const n = Number(step);
  return { ...invoice, remindersSent: (invoice.remindersSent || []).filter((r) => r.step !== n), updatedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------- CSV & ICS

export function csvEscape(value) {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

// Spreadsheet formula-injection guard: prefix a literal apostrophe when a cell
// starts with a character Excel/Sheets may interpret as a formula.
export function csvTextCell(value) {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return csvEscape(s);
}

export function toCSV(invoices, today = todayYMD()) {
  const header = ["Client", "Job", "Invoice date", "Due date", "Status", "Days overdue", "Amount", "Currency", "Paid date", "Reminders sent"];
  const rows = [header.map(csvEscape).join(",")];
  for (const inv of sortInvoices(invoices, today)) {
    const st = invoiceStatus(inv, today);
    const days = st.key === "overdue" ? String(st.daysOverdue) : "";
    const reminders = (inv.remindersSent || []).map((r) => r.step).join(" ");
    rows.push([
      inv.client, inv.job, inv.invoiceDate, inv.dueDate, st.label, days,
      formatPlainAmount(inv.amountCents, inv.currency), inv.currency, inv.paidAt || "", reminders,
    ].map(csvTextCell).join(","));
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}

export function icsEscape(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function foldIcsLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = "";
  let limit = 75;
  for (const ch of Array.from(line)) {
    if (enc.encode(cur + ch).length > limit) {
      parts.push(cur);
      cur = ch;
      limit = 74;
    } else {
      cur += ch;
    }
  }
  if (cur) parts.push(cur);
  return parts.join("\r\n ");
}

export function buildICS(invoices, { today = todayYMD(), generatedAt = new Date().toISOString(), senderName = "" } = {}) {
  const stamp = isoUtcStamp(generatedAt);
  const events = [];
  for (const inv of invoices) {
    if (inv.paidAt) continue;
    for (const plan of plannedFollowUps(inv, today)) {
      const def = STEP_DEFINITIONS.find((d) => d.step === plan.step);
      if (!def) continue;
      const summary = `Chase ${inv.client}: ${formatMoney(inv.amountCents, inv.currency)} (${def.label})`;
      const dueLine = plan.dueToday
        ? `Scheduled ${formatDateLong(plan.scheduledDate)} — overdue, do it today`
        : `Scheduled ${formatDateLong(plan.scheduledDate)}`;
      const desc = [
        `Step ${def.step} of ${STEP_DEFINITIONS.length} — ${def.label} (${def.timing}).`,
        `Client: ${inv.client}`,
        inv.job ? `Job: ${inv.job}` : null,
        `Amount: ${formatMoney(inv.amountCents, inv.currency)} · due ${formatDateLong(inv.dueDate)}`,
        dueLine,
        "Open DueBadger to copy the message. Nothing is sent automatically.",
      ].filter(Boolean).join("\n");
      const safeId = String(inv.id).replace(/[^A-Za-z0-9._-]/g, "-");
      events.push({ date: plan.date, summary, desc, uid: `${safeId}-step-${def.step}@duebadger.local`, step: def.step });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.summary.localeCompare(b.summary));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DueBadger//Follow-ups//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:DueBadger follow-ups",
  ];
  for (const ev of events) {
    const end = addDays(ev.date, 1);
    const compact = ev.date.replace(/-/g, "");
    const compactEnd = end.replace(/-/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact}`,
      `DTEND;VALUE=DATE:${compactEnd}`,
      `SUMMARY:${icsEscape(ev.summary)}`,
      `DESCRIPTION:${icsEscape(ev.desc)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- samples

export function makeSampleInvoices(today = todayYMD()) {
  const now = new Date().toISOString();
  const mk = (over) => ({
    id: `sample-${over.idPart}`,
    client: over.client,
    job: over.job,
    amountCents: over.amountCents,
    currency: "USD",
    invoiceDate: addDays(today, over.invoiceOffset),
    dueDate: addDays(today, over.dueOffset),
    email: over.email || "",
    phone: over.phone || "",
    paidAt: over.paidOffset !== undefined ? addDays(today, over.paidOffset) : null,
    remindersSent: (over.reminders || []).map((r) => ({ step: r.step, date: addDays(today, r.offset) })),
    sample: true,
    createdAt: now,
    updatedAt: now,
  });
  return [
    mk({
      idPart: "harbor", client: "Harbor Electric", job: "Panel upgrade — 42 Oak St",
      amountCents: 125000, invoiceOffset: -39, dueOffset: -9,
      email: "billing@harborelectric.example", phone: "+1 (555) 010-0142",
      reminders: [{ step: 1, offset: -9 }],
    }),
    mk({
      idPart: "nora", client: "Nora's Bakery", job: "Walk-in cooler outlet + GFCI",
      amountCents: 48000, invoiceOffset: -12, dueOffset: 2,
      email: "nora@norasbakery.example", phone: "",
    }),
    mk({
      idPart: "cedar", client: "Cedar & Pine Builders", job: "Rough-in inspection fix",
      amountCents: 240000, invoiceOffset: -60, dueOffset: -27,
      email: "accounts@cedarpine.example", phone: "+1 (555) 010-0199",
      reminders: [{ step: 1, offset: -27 }, { step: 2, offset: -23 }, { step: 3, offset: -16 }],
    }),
    mk({
      idPart: "westside", client: "Westside Dental", job: "Reception dimmers",
      amountCents: 31000, invoiceOffset: -34, dueOffset: -20, paidOffset: -4,
      email: "", phone: "",
    }),
  ];
}
