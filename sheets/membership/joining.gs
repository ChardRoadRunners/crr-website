/**
 * Membership joining: pay first, then the form, with membership pending until
 * the form is in.
 *
 * Paste into the CRR Membership List's Apps Script (Extensions > Apps Script)
 * as three files side by side: rules.gs, form.gs and this one. Apps Script has
 * no imports; every file shares one scope. Full setup and the reasons behind
 * it: docs/membership.md in the website repository.
 *
 * WHAT DOES WHAT
 *   - Joining tab: one row per payment. Stripe payments arrive on their own
 *     (checked hourly). A payment made any other way (bank transfer, Connect
 *     My Club) is typed in by hand: name, email, membership, amount, paid on.
 *   - Every new row gets a reference and a welcome email with a link to the
 *     joining form, the reference already filled in. The row is Pending.
 *   - When the form comes in, the row goes to Complete, unless the emergency
 *     number is the member's own: then it stays pending and they're asked to
 *     fill it in again with someone else's number.
 *   - Pending rows are chased on the reminder days set on Joining settings,
 *     never twice in a day. After the last one the row goes to the membership
 *     secretary.
 *   - "Copy completed joiners to Members" copies a Complete row's answers into
 *     the Members tab: a new row in surname order, or the member's existing
 *     row if their email or name is already there.
 *
 * WHAT IT NEVER DOES
 *   - Write to the Members tab on its own. Copying is a menu item a person
 *     runs, after a confirmation.
 *   - Send any email while "Send emails" on Joining settings is No, or while
 *     an email's wording still contains TODO.
 *   - Keep the Stripe key in a cell. It lives in Script Properties, set from
 *     the menu, so it can't be seen by anyone the sheet is shared with or
 *     leak in a copy of the file.
 *
 * RUN AS THE CLUB ACCOUNT. Triggers belong to whoever ran Set up, and emails
 * go out from their Gmail. Set up must be run signed in as chardrunners@gmail.com.
 */

var TABS = { joining: 'Joining', settings: 'Joining settings', members: 'Members' };

var CLUB_ACCOUNT = 'chardrunners@gmail.com';

var JOINING_HEADER = ['Reference', 'Status', 'Paid on', 'Membership', 'Amount', 'Name', 'Email', 'Phone',
  'Source', 'Payment ID', 'Welcome sent', 'Reminders sent', 'Last reminder', 'Form received',
  'Form response row', 'Problem', 'Notes'];

/** How a membership type reads in an email: "your club membership". */
var MEMBERSHIP_WORDS = { 'Member': 'club', 'EA member': 'club and England Athletics' };

var WELCOME_DEFAULT = [
  'Hi {firstName},',
  '',
  'Thank you for joining Chard Road Runners. Your {membership} membership payment of {amount} has come through.',
  '',
  'Your membership is complete once you have filled in the joining form. It takes about five minutes, and it is how a run leader can reach someone for you in an emergency:',
  '',
  '{formLink}',
  '',
  'TODO: the welcome pack. What to bring, where and when we meet, and who to ask.',
  '',
  'See you on a club night,',
  'Chard Road Runners',
].join('\n');

var REMINDER_DEFAULT = [
  'Hi {firstName},',
  '',
  'A quick reminder: your Chard Road Runners membership is not complete until the joining form is in. It takes about five minutes:',
  '',
  '{formLink}',
  '',
  'If you have already filled it in, reply to this email and we will sort it out.',
  '',
  'Chard Road Runners',
].join('\n');

var EMERGENCY_DEFAULT = [
  'Hi {firstName},',
  '',
  'Thank you for filling in the joining form. The emergency contact number you gave is the same as your own phone number, so a run leader could not reach anyone else if something happened to you.',
  '',
  'Please fill the form in again with someone else\'s number:',
  '',
  '{formLink}',
  '',
  'Chard Road Runners',
].join('\n');

/** Label, starting value, what it is for. The script reads settings by label. */
var SETTINGS = [
  ['Send emails', 'No', 'Yes sends emails to members. Leave at No while testing: the script then fills in the Joining tab and sends nothing.'],
  ['Membership secretary email', 'membership@chardroadrunners.com', 'Replies to every email go here, and so does the notice when somebody needs chasing in person.'],
  ['Stripe payment link ID: Member', '', 'From Stripe, Payment Links: the club membership link. Starts plink_. Empty means Stripe is not checked.'],
  ['Stripe payment link ID: EA member', '', 'From Stripe, Payment Links: the club and England Athletics link. Starts plink_.'],
  ['Joining form link', '', 'Filled in by "Build the joining form".'],
  ['Prefilled form link', '', 'Filled in by "Build the joining form". The script swaps XREFX for each member\'s reference.'],
  ['Joining form edit link', '', 'Filled in by "Build the joining form". For changing the form. Never send this one to anybody.'],
  ['Reminder days after payment', '3, 7, 14', 'Days after paying that a reminder goes, if the form is not in. One reminder per number.'],
  ['Hand to membership secretary after (days)', '21', 'Days after paying, once every reminder has gone, that the row goes to the membership secretary.'],
  ['Paid until', '', 'Date written in Paid until on Members when a joiner is copied across. Empty leaves that column alone.'],
  ['Season column heading', '', 'The Members column the payment date goes in, for example 2026/27. Must match the heading exactly. Empty leaves it alone.'],
  ['Welcome email subject', 'Welcome to Chard Road Runners', ''],
  ['Welcome email', WELCOME_DEFAULT, 'Gaps you can use: {firstName} {membership} {amount} {formLink}. Never sent while it contains TODO.'],
  ['Reminder email subject', 'Your Chard Road Runners joining form', ''],
  ['Reminder email', REMINDER_DEFAULT, 'Same gaps as the welcome email.'],
  ['Emergency contact email subject', 'Your emergency contact: one quick fix', ''],
  ['Emergency contact email', EMERGENCY_DEFAULT, 'Same gaps as the welcome email.'],
];

/** Members headings this script writes to. A missing one stops the copy. */
var MEMBERS_NEEDS = ['Name', 'Alias', 'M or F', 'Status', 'Name on published results', 'Photo consent',
  'Paid until', 'England Athletics number', 'Date of birth', 'Email', 'Phone', 'Address',
  'Name (address check)', 'Emergency contact', 'Emergency contact phone'];

// ---------------------------------------------------------------------------
// Menu and setup
// ---------------------------------------------------------------------------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Membership')
    .addItem('Copy completed joiners to Members', 'copyCompletedToMembers')
    .addItem('Check payments and send emails now', 'hourlyJoining')
    .addSeparator()
    .addItem('Set up (run once, as the club account)', 'setUpJoining')
    .addItem('Build the joining form', 'buildJoiningForm')
    .addItem('Set the Stripe key', 'setStripeKey')
    .addToUi();
}

function setUpJoining() {
  var ui = SpreadsheetApp.getUi();
  var me = Session.getEffectiveUser().getEmail();
  if (me !== CLUB_ACCOUNT) {
    var go = ui.alert('You are signed in as ' + me + ', not ' + CLUB_ACCOUNT + '.\n\n' +
      'Emails would go out from your account, and the checks would stop if you left the club. Carry on anyway?',
      ui.ButtonSet.YES_NO);
    if (go !== ui.Button.YES) return;
  }
  ensureTabs_();

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'hourlyJoining' || f === 'onJoiningFormSubmit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('hourlyJoining').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('onJoiningFormSubmit').forSpreadsheet(ss).onFormSubmit().create();

  ui.alert('Set up. The Joining and Joining settings tabs are ready, payments are checked hourly, and form answers are picked up as they arrive.\n\n' +
    'Nothing is emailed until "Send emails" on Joining settings says Yes.');
}

function setStripeKey() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Stripe key',
    'Paste a Stripe restricted key with read access to Checkout Sessions. It starts rk_test_ while testing, rk_live_ for real.\n\n' +
    'It is kept in the script\'s own settings, not in the sheet. Leave empty and press OK to remove it.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var key = r.getResponseText().trim();
  var props = PropertiesService.getScriptProperties();
  if (key === '') { props.deleteProperty('STRIPE_KEY'); ui.alert('Stripe key removed.'); return; }
  if (!/^(rk|sk)_(test|live)_/.test(key)) { ui.alert('That does not look like a Stripe key. Nothing saved.'); return; }
  props.setProperty('STRIPE_KEY', key);
  ui.alert('Saved. This is a ' + (key.indexOf('_test_') > 0 ? 'TEST' : 'LIVE') + ' key.');
}

function ensureTabs_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var joining = ss.getSheetByName(TABS.joining);
  if (!joining) {
    joining = ss.insertSheet(TABS.joining);
    joining.getRange(1, 1, 1, JOINING_HEADER.length).setValues([JOINING_HEADER]).setFontWeight('bold');
    joining.setFrozenRows(1);
    var statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(Object.keys(JOIN_STATUS).map(function (k) { return JOIN_STATUS[k]; }), true)
      .setAllowInvalid(false).build();
    joining.getRange(2, 2, 999, 1).setDataValidation(statusRule);
    joining.getRange(2, 4, 999, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(MEMBER_TYPES, true).setAllowInvalid(false).build());
    joining.getRange(2, 3, 999, 1).setNumberFormat('d mmm yyyy');
    joining.getRange(2, 11, 999, 1).setNumberFormat('d mmm yyyy');
    joining.getRange(2, 13, 999, 2).setNumberFormat('d mmm yyyy');
  }
  var settings = ss.getSheetByName(TABS.settings);
  if (!settings) {
    settings = ss.insertSheet(TABS.settings);
    settings.getRange(1, 1, 1, 3).setValues([['Setting', 'Value', 'What it is for']]).setFontWeight('bold');
    settings.setFrozenRows(1);
    settings.getRange(2, 1, SETTINGS.length, 3).setValues(SETTINGS).setWrap(true).setVerticalAlignment('top');
    settings.setColumnWidth(1, 220);
    settings.setColumnWidth(2, 420);
    settings.setColumnWidth(3, 360);
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function settingsMap_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABS.settings);
  if (!sheet) throw new Error('No ' + TABS.settings + ' tab. Run Membership > Set up first.');
  var rows = sheet.getRange(2, 1, Math.max(sheet.getLastRow() - 1, 1), 2).getValues();
  var map = {};
  rows.forEach(function (r) { if (r[0] !== '') map[String(r[0]).trim()] = r[1]; });
  return map;
}

function readSettings_() {
  var s = settingsMap_();
  var text = function (label) { return String(s[label] === undefined ? '' : s[label]).trim(); };
  var links = {};
  if (text('Stripe payment link ID: Member')) links[text('Stripe payment link ID: Member')] = 'Member';
  if (text('Stripe payment link ID: EA member')) links[text('Stripe payment link ID: EA member')] = 'EA member';
  return {
    sendEmails: text('Send emails').toLowerCase() === 'yes',
    secretaryEmail: text('Membership secretary email'),
    stripeLinks: links,
    formUrl: text('Joining form link'),
    prefilledUrl: text('Prefilled form link'),
    reminderDays: text('Reminder days after payment'),
    handoverDay: Number(text('Hand to membership secretary after (days)')),
    paidUntil: s['Paid until'] instanceof Date ? s['Paid until'] : null,
    seasonHeading: text('Season column heading'),
    emails: {
      welcome: { subject: text('Welcome email subject'), body: String(s['Welcome email'] || '') },
      reminder: { subject: text('Reminder email subject'), body: String(s['Reminder email'] || '') },
      emergency: { subject: text('Emergency contact email subject'), body: String(s['Emergency contact email'] || '') },
    },
  };
}

function writeSetting_(label, value) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABS.settings);
  var labels = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < labels.length; i++) {
    if (String(labels[i][0]).trim() === label) { sheet.getRange(i + 2, 2).setValue(value); return; }
  }
  sheet.appendRow([label, value, '']);
}

// ---------------------------------------------------------------------------
// The Joining tab as rows
// ---------------------------------------------------------------------------

function joiningSheet_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TABS.joining);
  if (!sheet) throw new Error('No ' + TABS.joining + ' tab. Run Membership > Set up first.');
  return sheet;
}

/** Column number by heading, so a moved column doesn't break anything. */
function headerIndex_(sheet, needed) {
  var header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  var idx = {};
  needed.forEach(function (name) {
    var i = header.indexOf(name);
    if (i < 0) throw new Error('The ' + sheet.getName() + ' tab has no "' + name + '" column.');
    idx[name] = i + 1;
  });
  return idx;
}

function readJoining_() {
  var sheet = joiningSheet_();
  var col = headerIndex_(sheet, JOINING_HEADER);
  var last = sheet.getLastRow();
  var rows = [];
  if (last < 2) return { sheet: sheet, col: col, rows: rows };
  var values = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  values.forEach(function (v, i) {
    var row = { _row: i + 2 };
    JOINING_HEADER.forEach(function (h) { row[h] = v[col[h] - 1]; });
    rows.push(row);
  });
  return { sheet: sheet, col: col, rows: rows };
}

function setCell_(j, row, heading, value) {
  j.sheet.getRange(row._row, j.col[heading]).setValue(value);
  row[heading] = value;
}

// ---------------------------------------------------------------------------
// Hourly: payments in, welcome emails, reminders
// ---------------------------------------------------------------------------

function hourlyJoining() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) return;
  try {
    var settings = readSettings_();
    importStripePayments_(settings);
    var j = readJoining_();
    sendWelcomes_(j, settings);
    chase_(j, settings);
  } finally {
    lock.releaseLock();
  }
}

function importStripePayments_(settings) {
  var key = PropertiesService.getScriptProperties().getProperty('STRIPE_KEY');
  var linkIds = Object.keys(settings.stripeLinks);
  if (!key || linkIds.length === 0) return;

  var j = readJoining_();
  var seen = {};
  j.rows.forEach(function (r) { if (r['Payment ID']) seen[r['Payment ID']] = true; });

  // Look back 3 days every time rather than "since the last check": a run
  // that failed or a payment Stripe confirmed late is still picked up, and
  // the Payment ID column stops anything arriving twice.
  var since = Math.floor(Date.now() / 1000) - 3 * 24 * 60 * 60;
  linkIds.forEach(function (linkId) {
    var after = null;
    do {
      var params = { payment_link: linkId, status: 'complete', limit: 100, 'created[gt]': since };
      if (after) params.starting_after = after;
      var page = stripeGet_(key, 'checkout/sessions', params);
      page.data.forEach(function (session) {
        var p = paymentFromSession(session, settings.stripeLinks);
        if (!p || seen[p.paymentId]) return;
        seen[p.paymentId] = true;
        appendPayment_(j, p);
      });
      after = page.has_more && page.data.length ? page.data[page.data.length - 1].id : null;
    } while (after);
  });
}

function stripeGet_(key, path, params) {
  var qs = Object.keys(params).map(function (k) {
    return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
  }).join('&');
  var res = UrlFetchApp.fetch('https://api.stripe.com/v1/' + path + '?' + qs, {
    headers: { Authorization: 'Bearer ' + key },
    muteHttpExceptions: true,
  });
  var body = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200) {
    throw new Error('Stripe said no (' + res.getResponseCode() + '): ' + (body.error && body.error.message));
  }
  return body;
}

function appendPayment_(j, p) {
  var row = {};
  JOINING_HEADER.forEach(function (h) { row[h] = ''; });
  row['Reference'] = makeReference();
  row['Status'] = JOIN_STATUS.pending;
  row['Paid on'] = p.paidOn;
  row['Membership'] = p.membership;
  row['Amount'] = p.amount;
  row['Name'] = p.name;
  row['Email'] = p.email;
  row['Phone'] = p.phone;
  row['Source'] = p.source;
  row['Payment ID'] = p.paymentId;
  row['Reminders sent'] = 0;
  var line = [];
  var width = j.sheet.getLastColumn();
  for (var c = 1; c <= width; c++) line.push('');
  JOINING_HEADER.forEach(function (h) { line[j.col[h] - 1] = row[h]; });
  j.sheet.appendRow(line);
}

/** A row typed in by hand gets its reference and status here. */
function tidyManualRow_(j, row) {
  if (!row['Name'] && !row['Email']) return false;
  if (!row['Reference']) setCell_(j, row, 'Reference', makeReference());
  if (!row['Status']) setCell_(j, row, 'Status', JOIN_STATUS.pending);
  if (row['Reminders sent'] === '') setCell_(j, row, 'Reminders sent', 0);
  if (!(row['Paid on'] instanceof Date)) { setCell_(j, row, 'Problem', 'Add the date they paid in Paid on.'); return false; }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(row['Email']))) { setCell_(j, row, 'Problem', 'Add an email address.'); return false; }
  return true;
}

function sendWelcomes_(j, settings) {
  j.rows.forEach(function (row) {
    if (row['Status'] !== '' && row['Status'] !== JOIN_STATUS.pending) return;
    if (!tidyManualRow_(j, row)) return;
    if (row['Welcome sent']) return;
    if (sendTo_(j, row, settings, settings.emails.welcome)) setCell_(j, row, 'Welcome sent', new Date());
  });
}

function chase_(j, settings) {
  // A bad setting throws: Apps Script then emails the club account that the
  // hourly run failed, and says why. Better than chasing on a guess.
  var days = parseReminderDays(settings.reminderDays);
  var now = new Date();
  j.rows.forEach(function (row) {
    var st = row['Status'];
    if (st !== JOIN_STATUS.pending && st !== JOIN_STATUS.fixEmergency) return;
    if (!row['Welcome sent'] || !(row['Paid on'] instanceof Date)) return;
    var last = row['Last reminder'] instanceof Date ? row['Last reminder'] : null;
    // Somebody asked to fix their emergency number is chased from when the
    // form came in, not from when they paid.
    var from = st === JOIN_STATUS.fixEmergency && row['Form received'] instanceof Date ? row['Form received'] : row['Paid on'];
    var action = chaseAction(from, row['Reminders sent'], last, days, settings.handoverDay || 21, now);
    if (action === 'remind') {
      var email = st === JOIN_STATUS.fixEmergency ? settings.emails.emergency : settings.emails.reminder;
      if (sendTo_(j, row, settings, email)) {
        setCell_(j, row, 'Reminders sent', (Number(row['Reminders sent']) || 0) + 1);
        setCell_(j, row, 'Last reminder', now);
      }
    } else if (action === 'handover') {
      setCell_(j, row, 'Status', JOIN_STATUS.needsSecretary);
      notify_(settings, row['Name'] + ' (' + row['Email'] + ') paid on ' +
        Utilities.formatDate(row['Paid on'], Session.getScriptTimeZone(), 'd MMM yyyy') +
        ' and has not finished the joining form after every reminder. Row ' + row._row + ' of the Joining tab.');
    }
  });
}

/**
 * Sends one email to the row's member. Returns true only if it went. Why it
 * didn't go is written in Problem, so the Joining tab says what is waiting.
 */
function sendTo_(j, row, settings, email) {
  if (!settings.prefilledUrl) { setCell_(j, row, 'Problem', 'No joining form yet: run Build the joining form.'); return false; }
  if (hasTodo(email.body) || hasTodo(email.subject)) { setCell_(j, row, 'Problem', 'Email wording on Joining settings still says TODO.'); return false; }
  var filled = fillTemplate(email.body, {
    firstName: firstName(row['Name']) || 'there',
    membership: MEMBERSHIP_WORDS[row['Membership']] || '',
    amount: row['Amount'],
    formLink: settings.prefilledUrl.replace('XREFX', encodeURIComponent(row['Reference'])),
  });
  if (filled.missing.length) { setCell_(j, row, 'Problem', 'Email wording has a gap nobody fills: {' + filled.missing.join('}, {') + '}'); return false; }
  if (!settings.sendEmails) { setCell_(j, row, 'Problem', 'Waiting: Send emails is No on Joining settings.'); return false; }
  if (MailApp.getRemainingDailyQuota() < 1) { setCell_(j, row, 'Problem', 'Daily email limit reached; tries again in an hour.'); return false; }
  MailApp.sendEmail({
    to: String(row['Email']),
    subject: email.subject,
    body: filled.text,
    name: 'Chard Road Runners',
    replyTo: settings.secretaryEmail,
  });
  if (row['Problem']) setCell_(j, row, 'Problem', '');
  return true;
}

/** A note to the membership secretary. Held back with everything else while Send emails is No. */
function notify_(settings, message) {
  if (!settings.secretaryEmail || !settings.sendEmails) return;
  MailApp.sendEmail(settings.secretaryEmail, 'Membership joining: needs you', message +
    '\n\n' + SpreadsheetApp.getActiveSpreadsheet().getUrl());
}

// ---------------------------------------------------------------------------
// The form comes in
// ---------------------------------------------------------------------------

/** Installable trigger: runs for every joining form response. */
function onJoiningFormSubmit(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30 * 1000);
  try {
    var answers = answersAt_(e.range.getSheet(), e.range.getRow());
    var settings = readSettings_();
    var j = readJoining_();
    var ref = String(answers.reference || '').trim().toUpperCase();
    var email = String(answers.email || '').trim().toLowerCase();

    var row = null;
    j.rows.forEach(function (r) { if (!row && isReference(ref) && String(r['Reference']).toUpperCase() === ref) row = r; });
    if (!row) {
      j.rows.forEach(function (r) {
        if (!row && email && String(r['Email']).toLowerCase() === email &&
          r['Status'] !== JOIN_STATUS.copied && r['Status'] !== JOIN_STATUS.complete) row = r;
      });
    }
    if (!row) {
      var line = [];
      for (var c = 1; c <= j.sheet.getLastColumn(); c++) line.push('');
      line[j.col['Status'] - 1] = JOIN_STATUS.formNoPayment;
      line[j.col['Name'] - 1] = answers.name || '';
      line[j.col['Email'] - 1] = email;
      line[j.col['Form received'] - 1] = new Date();
      line[j.col['Form response row'] - 1] = e.range.getRow();
      line[j.col['Problem'] - 1] = 'Form came in with reference "' + ref + '", which matches no payment. Check whether they have paid.';
      j.sheet.appendRow(line);
      notify_(settings, (answers.name || email) + ' filled in the joining form, but it matches no payment on the Joining tab.');
      return;
    }

    setCell_(j, row, 'Form received', new Date());
    setCell_(j, row, 'Form response row', e.range.getRow());
    if (isOwnNumber(answers.phone, answers.emergencyPhone)) {
      setCell_(j, row, 'Status', JOIN_STATUS.fixEmergency);
      setCell_(j, row, 'Problem', 'Emergency contact number is their own number. They have been asked to fill the form in again.');
      setCell_(j, row, 'Reminders sent', 0);
      setCell_(j, row, 'Last reminder', '');
      if (sendTo_(j, row, settings, settings.emails.emergency)) setCell_(j, row, 'Last reminder', new Date());
    } else {
      setCell_(j, row, 'Status', JOIN_STATUS.complete);
      setCell_(j, row, 'Problem', '');
    }
  } finally {
    lock.releaseLock();
  }
}

/** One form response as { key: answer }, read by question title. */
function answersAt_(sheet, rowNumber) {
  var header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  var values = sheet.getRange(rowNumber, 1, 1, header.length).getValues()[0];
  var out = {};
  FORM_QUESTIONS.forEach(function (q) {
    if (!q.key) return;
    var i = header.indexOf(q.title);
    out[q.key] = i < 0 ? '' : values[i];
  });
  var e = header.indexOf('Email address');
  if (e < 0) e = header.indexOf('Email Address');
  out.email = e < 0 ? '' : values[e];
  return out;
}

// ---------------------------------------------------------------------------
// Copy to Members (a person runs this)
// ---------------------------------------------------------------------------

function copyCompletedToMembers() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var j = readJoining_();
  var ready = j.rows.filter(function (r) { return r['Status'] === JOIN_STATUS.complete && r['Form response row']; });
  if (ready.length === 0) { ui.alert('Nobody is Complete and waiting to be copied.'); return; }

  var go = ui.alert('Copy ' + ready.length + ' completed joiner' + (ready.length === 1 ? '' : 's') + ' to Members?\n\n' +
    ready.map(function (r) { return r['Name'] || r['Email']; }).join('\n') + '\n\n' +
    'Somebody already on Members (same email, or same name) has their row updated. Anyone else gets a new row in surname order.',
    ui.ButtonSet.YES_NO);
  if (go !== ui.Button.YES) return;

  var responses = responseSheet_();
  var settings = readSettings_();
  var members = ss.getSheetByName(TABS.members);
  var col = headerIndex_(members, MEMBERS_NEEDS);
  var header = members.getRange(1, 1, 1, members.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  var seasonCol = settings.seasonHeading ? header.indexOf(settings.seasonHeading) + 1 : 0;
  var ageCol = header.indexOf('Age') + 1;

  ready.forEach(function (r) {
    var a = answersAt_(responses, r['Form response row']);
    var notes = [];
    var target = findMember_(members, col, String(a.email || r['Email']), String(a.name || ''));
    var isNew = target === 0;
    if (isNew) target = insertMemberRow_(members, col, ageCol, String(a.name));

    var put = function (heading, value, onlyIfBlank) {
      if (value === '' || value === null || value === undefined) return;
      var cell = members.getRange(target, col[heading]);
      if (onlyIfBlank && cell.getValue() !== '') return;
      cell.setValue(value);
    };
    var existingName = members.getRange(target, col['Name']).getValue();
    if (isNew) {
      put('Name', a.name);
    } else if (String(a.name).trim() !== '' && String(a.name).trim() !== String(existingName).trim()) {
      notes.push('Form gave the name "' + a.name + '"; Members keeps "' + existingName + '". Rename by hand if it should change.');
    }
    put('Name (address check)', members.getRange(target, col['Name']).getValue());
    put('Alias', a.alias, true);
    put('M or F', resultsCategory(a.category));
    put('Status', r['Membership']);
    put('Name on published results', a.resultsConsent);
    put('Photo consent', a.photoConsent);
    put('England Athletics number', a.eaNumber, true);
    put('Date of birth', a.dob, true);
    put('Email', String(a.email || r['Email']).toLowerCase());
    put('Phone', a.phone);
    put('Address', a.address);
    put('Emergency contact', a.emergencyName);
    put('Emergency contact phone', a.emergencyPhone);
    if (settings.paidUntil) put('Paid until', settings.paidUntil); else notes.push('Paid until left alone: no date on Joining settings.');
    if (seasonCol > 0 && r['Paid on'] instanceof Date) members.getRange(target, seasonCol).setValue(r['Paid on']);
    else if (settings.seasonHeading) notes.push('No "' + settings.seasonHeading + '" column on Members, so the payment date was not copied.');
    if (r['Membership'] === 'EA member') notes.push('Register them with England Athletics.');

    setCell_(j, r, 'Status', JOIN_STATUS.copied);
    setCell_(j, r, 'Notes', (isNew ? 'New row ' : 'Updated row ') + target + ' on Members. ' + notes.join(' '));
  });
  ui.alert('Done. The Notes column on Joining says what was copied where, and anything left to do by hand.');
}

/** The tab the joining form writes to: the one whose header has the reference question. */
function responseSheet_() {
  var title = questionTitle_('reference');
  var sheets = SpreadsheetApp.getActiveSpreadsheet().getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var s = sheets[i];
    if (s.getLastColumn() < 1) continue;
    var header = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    if (header.indexOf(title) >= 0) return s;
  }
  throw new Error('Can\'t find the joining form\'s answers tab.');
}

/** Row number on Members for this email, or failing that this exact name. 0 for nobody. */
function findMember_(members, col, email, name) {
  var last = members.getLastRow();
  if (last < 2) return 0;
  var emails = members.getRange(2, col['Email'], last - 1, 1).getValues();
  var names = members.getRange(2, col['Name'], last - 1, 1).getValues();
  var e = email.trim().toLowerCase();
  for (var i = 0; i < emails.length; i++) {
    if (e && String(emails[i][0]).trim().toLowerCase() === e) return i + 2;
  }
  var n = name.trim().toLowerCase();
  for (var k = 0; k < names.length; k++) {
    if (n && String(names[k][0]).trim().toLowerCase() === n) return k + 2;
  }
  return 0;
}

/**
 * A new, empty row in surname order. Returns its number. Age is one
 * ARRAYFORMULA sitting in row 2, so a new first row can't simply be inserted
 * above row 2: that would push the formula down. Instead the old first member
 * moves down one, around the Age column, and row 2 is reused.
 */
function insertMemberRow_(members, col, ageCol, name) {
  var last = members.getLastRow();
  var names = last < 2 ? [] : members.getRange(2, col['Name'], last - 1, 1).getValues().map(function (r) { return r[0]; });
  while (names.length && String(names[names.length - 1]).trim() === '') names.pop();
  var at = insertIndex(names, name) + 2;
  if (at > 2 || !ageCol || names.length === 0) {
    if (at > names.length + 1) { return names.length + 2; }
    members.insertRowBefore(at);
    return at;
  }
  var width = members.getLastColumn();
  members.insertRowAfter(2);
  if (ageCol > 1) members.getRange(2, 1, 1, ageCol - 1).moveTo(members.getRange(3, 1));
  if (ageCol < width) members.getRange(2, ageCol + 1, 1, width - ageCol).moveTo(members.getRange(3, ageCol + 1));
  return 2;
}
