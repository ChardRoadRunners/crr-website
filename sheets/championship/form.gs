/**
 * CRR Club Championship — form setup
 *
 * Paste this into the championship sheet: Extensions → Apps Script, replace
 * everything in Code.gs, save, then reload the sheet. A "Championship" menu
 * appears. Run "Create results form" once per season.
 *
 * What it does:
 *  - creates a Google Form, owned by whoever runs it (use the club account)
 *  - links the form to this sheet and renames its tab to "Form responses",
 *    which is the name the Scored tab reads from
 *  - fills the name and race dropdowns from the Runners and Races tabs
 *
 * "Update form lists" re-reads Runners and Races and refreshes the dropdowns.
 * Run it whenever a runner or race is added or renamed.
 */

var RESPONSES_TAB = 'Form responses';
var Q_NAME = 'Your name';
var Q_RACE = 'Which race?';
var PB_TIME = 'Your finish time';
var PB_PARKRUN = 'Your parkrun age grade';
var PB_BONUS = 'Bonus point';
var BONUS_CHOICES = ['Bonus: marathon', 'Bonus: ultra (50k / 32 miles or more)'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Championship')
    .addItem('Create results form', 'createForm')
    .addItem('Update form lists', 'updateFormLists')
    .addToUi();
}

function createForm() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  if (ss.getFormUrl()) {
    ui.alert('This sheet already has a form linked:\n\n' + ss.getFormUrl());
    return;
  }
  var season = ss.getSheetByName('Settings').getRange('B6').getValue();

  var form = FormApp.create('CRR Club Championship ' + season);
  form.setDescription(
      'Ran a championship race? Submit your result here to get your points.\n' +
      'No form, no points. Made a mistake? Just submit again — only your latest entry for each race counts.')
    .setCollectEmail(false)
    .setShowLinkToRespondAgain(true)
    .setConfirmationMessage('Thanks! Your points will show in the standings after the next website update.');

  // Page 1: who and which race. The race answer decides the next page.
  form.addListItem().setTitle(Q_NAME).setRequired(true)
    .setHelpText('Not on the list? Message the results secretary to be added.');
  form.addListItem().setTitle(Q_RACE).setRequired(true);

  // Page 2: races are scored on time
  form.addPageBreakItem().setTitle(PB_TIME);
  form.addDurationItem().setTitle('Finish time').setRequired(true)
    .setHelpText('Hours, minutes, seconds. Use your chip time if the results give one.');

  // Page 3: parkruns are scored on age grade. Finishing page 2 submits.
  form.addPageBreakItem().setTitle(PB_PARKRUN)
    .setGoToPage(FormApp.PageNavigationType.SUBMIT);
  form.addTextItem().setTitle('Age grade %').setRequired(true)
    .setHelpText('It\'s in your parkrun results email. Just the number, e.g. 62.45')
    .setValidation(FormApp.createTextValidation()
      .requireNumberBetween(0, 100)
      .setHelpText('Just the number, e.g. 62.45')
      .build());

  // Page 4: bonus points. Finishing page 3 submits.
  form.addPageBreakItem().setTitle(PB_BONUS)
    .setGoToPage(FormApp.PageNavigationType.SUBMIT)
    .setHelpText('One bonus point for a marathon and one for an ultra, per year.');
  form.addTextItem().setTitle('Which event, and when?').setRequired(true);

  // Link to this sheet. Google adds a new tab for the responses.
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  SpreadsheetApp.flush();
  renameResponsesTab_(ss.getId(), form.getId());

  updateFormLists();

  ui.alert('Form created.\n\nShare this link with members:\n' + form.getPublishedUrl() +
    '\n\nEdit the form here:\n' + form.getEditUrl());
}

function renameResponsesTab_(ssId, formId) {
  var ss = SpreadsheetApp.openById(ssId);
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var url = sheets[i].getFormUrl();
    if (url && url.indexOf(formId) !== -1) {
      sheets[i].setName(RESPONSES_TAB);
      return;
    }
  }
  SpreadsheetApp.getUi().alert(
    'The form was linked, but its responses tab could not be found to rename. ' +
    'Rename the new "Form responses" tab to exactly: ' + RESPONSES_TAB);
}

function updateFormLists() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var url = ss.getFormUrl();
  if (!url) {
    SpreadsheetApp.getUi().alert('No form is linked yet. Use Championship → Create results form first.');
    return;
  }
  var form = FormApp.openByUrl(url);

  var nameItem = findItem_(form, Q_NAME).asListItem();
  var raceItem = findItem_(form, Q_RACE).asListItem();
  var pbTime = findItem_(form, PB_TIME).asPageBreakItem();
  var pbParkrun = findItem_(form, PB_PARKRUN).asPageBreakItem();
  var pbBonus = findItem_(form, PB_BONUS).asPageBreakItem();

  // Names: every non-blank row on Runners, alphabetical
  var runners = ss.getSheetByName('Runners').getRange('A2:A').getValues()
    .map(function (r) { return String(r[0]).trim(); })
    .filter(function (n) { return n !== ''; })
    .sort(function (a, b) { return a.localeCompare(b); });
  nameItem.setChoiceValues(runners);

  // Races: in the order listed, each sent to the right next page
  var rows = ss.getSheetByName('Races').getRange('A2:C').getValues()
    .filter(function (r) { return String(r[0]).trim() !== ''; });
  var choices = rows.map(function (r) {
    var page = String(r[2]).trim() === 'Parkrun' ? pbParkrun : pbTime;
    return raceItem.createChoice(String(r[0]).trim(), page);
  });
  BONUS_CHOICES.forEach(function (b) { choices.push(raceItem.createChoice(b, pbBonus)); });
  raceItem.setChoices(choices);

  ss.toast(runners.length + ' runners and ' + rows.length + ' races on the form.', 'Form updated');
}

function findItem_(form, title) {
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) {
    if (items[i].getTitle() === title) return items[i];
  }
  throw new Error('Could not find "' + title + '" on the form. Has a question been renamed?');
}
