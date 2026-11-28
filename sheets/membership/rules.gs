/**
 * Membership joining: the rules, with nothing that touches a sheet, Gmail or
 * Stripe. Pasted into the membership list's Apps Script next to joining.gs and
 * form.gs. Apps Script has no imports: every file shares one scope.
 *
 * Kept apart so `npm run check:membership` can run these rules in plain node
 * and prove the ones with a plausible wrong answer: that an emergency number
 * typed as "+44 7700 900123" is caught as the same as "07700 900123", that a
 * reminder never goes twice in a day, and where a new member's row goes.
 */

/** Statuses on the Joining tab. The words are what Helen sees and filters on. */
var JOIN_STATUS = {
  pending: 'Pending',
  fixEmergency: 'Pending: fix emergency contact',
  needsSecretary: 'Needs membership secretary',
  complete: 'Complete',
  copied: 'Copied to Members',
  formNoPayment: 'Form in, no payment found',
};

/** Membership type, as the Members tab's Status column spells it. */
var MEMBER_TYPES = ['Member', 'EA member'];

var DAY_MS = 24 * 60 * 60 * 1000;

/** No 0/O or 1/I/L, so a reference read aloud or retyped survives. */
var REFERENCE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/**
 * A short reference for one payment, e.g. CRR-7K2QHM. It rides in the form
 * link so the answers land on the right Joining row. random is injectable so
 * the check can make it predictable.
 */
function makeReference(random) {
  var rnd = random || Math.random;
  var out = 'CRR-';
  for (var i = 0; i < 6; i++) {
    out += REFERENCE_ALPHABET.charAt(Math.floor(rnd() * REFERENCE_ALPHABET.length));
  }
  return out;
}

function isReference(text) {
  return /^CRR-[A-Z0-9]{6}$/.test(String(text || '').trim().toUpperCase());
}

/**
 * A UK phone number reduced to its digits, national form: "+44 (0)7700 900123",
 * "0044 7700 900123" and "07700-900-123" all become "07700900123".
 * Returns '' for anything with too few digits to be a number.
 */
function normalisePhone(text) {
  var s = String(text || '').trim();
  if (s === '') return '';
  var plus = s.charAt(0) === '+';
  var digits = s.replace(/\D/g, '');
  if (plus && digits.indexOf('44') === 0) digits = '0' + digits.slice(2);
  else if (digits.indexOf('0044') === 0) digits = '0' + digits.slice(4);
  else if (!plus && digits.indexOf('44') === 0 && digits.length === 12) digits = '0' + digits.slice(2);
  // "+44 (0)7700..." leaves a doubled zero once the 44 becomes 0.
  if (digits.indexOf('00') === 0 && digits.length === 12) digits = digits.slice(1);
  return digits.length >= 10 ? digits : '';
}

/** True when the emergency number is the member's own number. */
function isOwnNumber(ownPhone, emergencyPhone) {
  var a = normalisePhone(ownPhone);
  var b = normalisePhone(emergencyPhone);
  return a !== '' && a === b;
}

function firstName(fullName) {
  var parts = String(fullName || '').trim().split(/\s+/);
  return parts[0] || '';
}

/**
 * Fills {name}-style gaps in an email's wording. A gap with no value is left
 * as it is and reported, so a typo in the wording shows up instead of
 * vanishing from the email.
 */
function fillTemplate(text, values) {
  var missing = [];
  var out = String(text || '').replace(/\{(\w+)\}/g, function (whole, key) {
    if (Object.prototype.hasOwnProperty.call(values, key) && values[key] !== undefined && values[key] !== null) {
      return String(values[key]);
    }
    missing.push(key);
    return whole;
  });
  return { text: out, missing: missing };
}

/** Wording still holding TODO is never sent to anybody. */
function hasTodo(text) {
  return /\bTODO\b/.test(String(text || ''));
}

/** "3, 7, 14" from the settings tab, as [3, 7, 14]. Throws on anything else. */
function parseReminderDays(text) {
  var parts = String(text === undefined || text === null ? '' : text).split(',');
  var days = [];
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i].trim();
    if (p === '') continue;
    if (!/^\d+$/.test(p) || Number(p) < 1) throw new Error('Reminder days must be whole numbers like "3, 7, 14", not "' + text + '"');
    days.push(Number(p));
  }
  if (days.length === 0) throw new Error('Reminder days is empty. Put something like "3, 7, 14".');
  days.sort(function (a, b) { return a - b; });
  return days;
}

/** Whole days between two dates, by the calendar not the clock. */
function daysBetween(from, to) {
  var a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  var b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY_MS);
}

/**
 * What a pending row needs today: 'remind', 'handover' or null.
 *   - The nth reminder goes once the nth reminder day has passed since payment.
 *   - Never two in one day, so a sheet that missed a week catches up gently.
 *   - After the last reminder, the row goes to the membership secretary once
 *     handoverDay has passed.
 */
function chaseAction(paidOn, remindersSent, lastReminder, reminderDays, handoverDay, now) {
  var since = daysBetween(paidOn, now);
  if (lastReminder && daysBetween(lastReminder, now) < 1) return null;
  var sent = Number(remindersSent) || 0;
  if (sent < reminderDays.length) return since >= reminderDays[sent] ? 'remind' : null;
  return since >= handoverDay ? 'handover' : null;
}

/** Pence from Stripe to "£18.00". */
function penceToPounds(pence) {
  return '£' + (Number(pence) / 100).toFixed(2);
}

/**
 * One completed Stripe Checkout Session as a Joining row's payment fields.
 * links maps a payment link ID (plink_...) to a membership type. A session
 * from any other link is not a membership payment: null.
 */
function paymentFromSession(session, links) {
  if (!session || session.payment_status !== 'paid') return null;
  var type = links[session.payment_link];
  if (!type) return null;
  var who = session.customer_details || {};
  return {
    paymentId: session.id,
    paidOn: new Date(session.created * 1000),
    membership: type,
    amount: penceToPounds(session.amount_total),
    name: String(who.name || '').trim(),
    email: String(who.email || '').trim().toLowerCase(),
    phone: String(who.phone || '').trim(),
    source: 'Stripe',
  };
}

/** "Men's (M)" and "Women's (F)" from the form, as the Members tab's M or F. */
function resultsCategory(answer) {
  var m = /\((M|F)\)\s*$/.exec(String(answer || ''));
  return m ? m[1] : '';
}

/** Surname for ordering: the last word of the name, lower case. */
function surnameKey(fullName) {
  var parts = String(fullName || '').trim().toLowerCase().split(/\s+/);
  return parts.length ? parts[parts.length - 1] + ' ' + parts.slice(0, -1).join(' ') : '';
}

/**
 * Where a new member goes in a list kept in surname order: the index in names
 * to insert BEFORE (names.length means the end). Blank names are skipped over,
 * so a gap in the sheet does not decide where somebody lands.
 */
function insertIndex(names, newName) {
  var key = surnameKey(newName);
  for (var i = 0; i < names.length; i++) {
    if (String(names[i] || '').trim() === '') continue;
    if (surnameKey(names[i]) > key) return i;
  }
  return names.length;
}
