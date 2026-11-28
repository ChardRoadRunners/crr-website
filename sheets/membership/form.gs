/**
 * Membership joining: builds the Google Form new members fill in after paying.
 *
 * The questions come from the Members tab's columns, one question per column
 * the member can answer for themselves. Run "Build the joining form" from the
 * Membership menu once. It makes the form in the club Drive, sends its answers
 * to a new tab in this spreadsheet, and writes the form's links on the
 * Joining settings tab. Running it again makes a second form, so don't,
 * unless the first one is deleted.
 *
 * DON'T RENAME A QUESTION IN THE FORM EDITOR without changing its title here
 * too: joining.gs finds each answer by its title. Rewording the help text
 * under a question is fine.
 */

/**
 * Every question, in order. key is what joining.gs calls the answer; column
 * is the Members heading it is copied into ('' for none).
 */
var FORM_QUESTIONS = [
  { key: 'reference', column: '', title: 'Membership reference', type: 'text', required: true,
    help: 'Filled in for you from your welcome email. Please leave it as it is.' },

  { section: 'About you' },
  { key: 'name', column: 'Name', title: 'Full name', type: 'text', required: true,
    help: 'As you would like it to appear on race results.' },
  { key: 'alias', column: 'Alias', title: 'Other names you go by', type: 'text', required: false,
    help: 'Optional. A short name, or a previous surname, so we can find your past results.' },
  { key: 'category', column: 'M or F', title: 'Results category', type: 'choice', required: true,
    choices: ["Men's (M)", "Women's (F)"],
    help: 'Club results are published as men\'s and women\'s tables.' },
  { key: 'dob', column: 'Date of birth', title: 'Date of birth', type: 'date', required: true,
    help: 'Needed for England Athletics registration and age-graded races. Never published.' },
  { key: 'phone', column: 'Phone', title: 'Your phone number', type: 'phone', required: true,
    help: 'Kept private, for club contact only.' },
  { key: 'address', column: 'Address', title: 'Home address', type: 'paragraph', required: true,
    help: 'For club records only. Never published.' },
  { key: 'eaNumber', column: 'England Athletics number', title: 'England Athletics number', type: 'text', required: false,
    help: 'Optional. Only if you are already registered with England Athletics.' },

  { section: 'Emergency contact', help: 'Only used by a run leader if something happens to you on a club run.' },
  { key: 'emergencyName', column: 'Emergency contact', title: 'Emergency contact name and relationship', type: 'text', required: true,
    help: 'For example: Jo Smith (partner).' },
  { key: 'emergencyPhone', column: 'Emergency contact phone', title: 'Emergency contact phone number', type: 'phone', required: true,
    help: 'Someone else\'s number, not your own.' },

  { section: 'Your choices' },
  { key: 'resultsConsent', column: 'Name on published results', title: 'Can your name appear on race results the club publishes?', type: 'yesno', required: true,
    help: 'Results go on the club website.' },
  { key: 'photoConsent', column: 'Photo consent', title: 'Can photos of you appear on the club website and social media?', type: 'yesno', required: true,
    help: 'You can change your mind at any time by emailing the membership secretary.' },
];

var FORM_TITLE = 'Chard Road Runners: joining form';
var FORM_DESCRIPTION =
  'Thank you for joining. Your membership is complete once this form is in.\n\n' +
  'How the club looks after your details: https://chardroadrunners.com/privacy/';

/** A phone number as people type them: digits, spaces, +, brackets, dashes. */
var PHONE_PATTERN = '^\\+?[0-9 ()\\-]{10,20}$';

function buildJoiningForm() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var settings = readSettings_();
  if (settings.formUrl) {
    ui.alert('There is already a joining form on Joining settings. Delete that row\'s link first if you really want a new one.');
    return;
  }

  var form = FormApp.create(FORM_TITLE);
  form.setDescription(FORM_DESCRIPTION);
  form.setCollectEmail(true);
  form.setAllowResponseEdits(false);
  form.setLimitOneResponsePerUser(false);
  form.setConfirmationMessage('Thank you. That completes your membership. See you on a club night.');

  var referenceItem = null;
  FORM_QUESTIONS.forEach(function (q) {
    if (q.section) {
      var page = form.addPageBreakItem().setTitle(q.section);
      if (q.help) page.setHelpText(q.help);
      return;
    }
    var item;
    if (q.type === 'text' || q.type === 'phone') {
      item = form.addTextItem();
      if (q.type === 'phone') {
        item.setValidation(FormApp.createTextValidation()
          .setHelpText('Please enter a phone number, for example 07700 900123.')
          .requireTextMatchesPattern(PHONE_PATTERN).build());
      }
      if (q.key === 'reference') {
        item.setValidation(FormApp.createTextValidation()
          .setHelpText('This should look like CRR-7K2QHM. Use the link in your welcome email.')
          .requireTextMatchesPattern('^CRR-[A-Za-z0-9]{6}$').build());
        referenceItem = item;
      }
    } else if (q.type === 'paragraph') {
      item = form.addParagraphTextItem();
    } else if (q.type === 'date') {
      item = form.addDateItem().setIncludesYear(true);
    } else if (q.type === 'choice') {
      item = form.addMultipleChoiceItem();
      item.setChoiceValues(q.choices);
    } else if (q.type === 'yesno') {
      item = form.addMultipleChoiceItem();
      item.setChoiceValues(['Yes', 'No']);
    }
    item.setTitle(q.title).setHelpText(q.help || '').setRequired(q.required);
  });

  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  // A link with the reference already typed in. "XREFX" is swapped for each
  // member's reference when their email goes out.
  var prefilled = form.createResponse()
    .withItemResponse(referenceItem.asTextItem().createResponse('XREFX'))
    .toPrefilledUrl();

  writeSetting_('Joining form link', form.getPublishedUrl());
  writeSetting_('Prefilled form link', prefilled);
  writeSetting_('Joining form edit link', form.getEditUrl());

  ui.alert('The joining form is made, and its links are on Joining settings.\n\n' +
    'Its answers go to a new tab in this spreadsheet. That tab holds dates of birth and emergency contacts: like Members, it never leaves this file.');
}

/** The question whose title the response sheet uses for an answer. */
function questionTitle_(key) {
  for (var i = 0; i < FORM_QUESTIONS.length; i++) {
    if (FORM_QUESTIONS[i].key === key) return FORM_QUESTIONS[i].title;
  }
  throw new Error('No form question called ' + key);
}
