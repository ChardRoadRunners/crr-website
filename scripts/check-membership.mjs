// The membership joining rules, written as something that runs.
//
// sheets/membership/rules.gs holds the rules; the membership list's Apps
// Script runs the same file. This proves the ones with a plausible wrong
// answer:
//
//   - an emergency number is caught as the member's own however it is typed
//     (+44, 0044, spaces, brackets), and two different numbers never are.
//   - a reminder goes on the right day, never twice in one day, and the row
//     goes to the membership secretary only after the last reminder.
//   - email wording with TODO in it, or a gap nobody fills, is caught.
//   - a payment from any other Stripe link is not a membership.
//   - a new member lands in surname order.
//
// Plain node, no framework. `npm run check:membership`.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../sheets/membership/rules.gs', import.meta.url), 'utf8');
const R = new Function(
	`${source}\nreturn { JOIN_STATUS, makeReference, isReference, normalisePhone, isOwnNumber, firstName, fillTemplate, hasTodo, parseReminderDays, daysBetween, chaseAction, penceToPounds, paymentFromSession, resultsCategory, surnameKey, insertIndex };`,
)();

const red = (s) => `\u001b[31m${s}\u001b[0m`;
const green = (s) => `\u001b[32m${s}\u001b[0m`;
const dim = (s) => `\u001b[2m${s}\u001b[0m`;

let failures = 0;
const check = (name, fn) => {
	try {
		fn();
		console.log(`  ${green('ok')} ${name}`);
	} catch (error) {
		failures += 1;
		console.log(`  ${red('FAIL')} ${name}`);
		console.log(dim(`       ${error.message.split('\n')[0]}`));
	}
};

const day = (d) => new Date(2027, 4, d, 10, 0); // May 2027, mid-morning

console.log('\nReferences');
check('look like CRR-XXXXXX and pass their own test', () => {
	for (let i = 0; i < 50; i++) assert.ok(R.isReference(R.makeReference()));
});
check('never use 0, O, 1, I or L', () => {
	assert.equal(R.makeReference(() => 0), 'CRR-AAAAAA');
	for (let i = 0; i < 200; i++) assert.doesNotMatch(R.makeReference().slice(4), /[0O1IL]/);
});
check('lower case typed back in still counts', () => assert.ok(R.isReference('crr-7k2qhm')));
check('anything else does not', () => {
	assert.ok(!R.isReference(''));
	assert.ok(!R.isReference('CRR-123'));
	assert.ok(!R.isReference('XREFX'));
});

console.log('\nEmergency number is not your own');
check('the same mobile typed four ways is the same number', () => {
	const own = '07700 900123';
	for (const typed of ['07700900123', '+44 7700 900123', '0044 7700 900 123', '+44 (0)7700 900123', '(07700) 900-123']) {
		assert.ok(R.isOwnNumber(own, typed), typed);
	}
});
check('a different number is fine', () => assert.ok(!R.isOwnNumber('07700 900123', '07700 900124')));
check('a landline and a mobile are different', () => assert.ok(!R.isOwnNumber('01460 123456', '07700 900123')));
check('nothing typed is never "the same"', () => {
	assert.ok(!R.isOwnNumber('', ''));
	assert.ok(!R.isOwnNumber('07700 900123', ''));
	assert.ok(!R.isOwnNumber('123', '123'));
});

console.log('\nChasing an unfinished form');
const days = R.parseReminderDays('3, 7, 14');
check('"3, 7, 14" reads, in any order', () => {
	assert.deepEqual(days, [3, 7, 14]);
	assert.deepEqual(R.parseReminderDays('14,3 , 7'), [3, 7, 14]);
});
check('a bad setting is an error, not a guess', () => {
	assert.throws(() => R.parseReminderDays(''));
	assert.throws(() => R.parseReminderDays('three'));
	assert.throws(() => R.parseReminderDays('3, 0'));
});
check('nothing before day 3', () => assert.equal(R.chaseAction(day(1), 0, null, days, 21, day(3)), null));
check('first reminder on day 3 after paying', () => assert.equal(R.chaseAction(day(1), 0, null, days, 21, day(4)), 'remind'));
check('second waits for day 7', () => {
	assert.equal(R.chaseAction(day(1), 1, day(4), days, 21, day(7)), null);
	assert.equal(R.chaseAction(day(1), 1, day(4), days, 21, day(8)), 'remind');
});
check('never two in one day, even when behind', () => {
	assert.equal(R.chaseAction(day(1), 1, day(20), days, 21, new Date(2027, 4, 20, 23, 0)), null);
	assert.equal(R.chaseAction(day(1), 1, day(20), days, 21, day(21)), 'remind');
});
check('after the last reminder, waits for the handover day', () => {
	assert.equal(R.chaseAction(day(1), 3, day(15), days, 21, day(21)), null);
	assert.equal(R.chaseAction(day(1), 3, day(15), days, 21, day(22)), 'handover');
});
check('days count by the calendar, not 24-hour blocks', () => {
	assert.equal(R.daysBetween(new Date(2027, 4, 1, 23, 50), new Date(2027, 4, 2, 0, 10)), 1);
	// The clocks go back on 31 Oct 2027: still one day.
	assert.equal(R.daysBetween(new Date(2027, 9, 30, 12), new Date(2027, 9, 31, 12)), 1);
});

console.log('\nEmail wording');
check('gaps fill', () => {
	const r = R.fillTemplate('Hi {firstName}, {amount}', { firstName: 'Jo', amount: '£18.00' });
	assert.equal(r.text, 'Hi Jo, £18.00');
	assert.deepEqual(r.missing, []);
});
check('a misspelt gap is reported, not dropped', () => {
	const r = R.fillTemplate('Hi {firstname}', { firstName: 'Jo' });
	assert.equal(r.text, 'Hi {firstname}');
	assert.deepEqual(r.missing, ['firstname']);
});
check('TODO blocks sending; "today" does not', () => {
	assert.ok(R.hasTodo('TODO: the welcome pack'));
	assert.ok(!R.hasTodo('See you today'));
});
check('first name from a full name', () => {
	assert.equal(R.firstName('  Jo  Smith '), 'Jo');
	assert.equal(R.firstName(''), '');
});

console.log('\nStripe payments');
const links = { plink_member: 'Member', plink_ea: 'EA member' };
const session = {
	id: 'cs_test_1', payment_status: 'paid', payment_link: 'plink_ea', created: 1806000000, amount_total: 4100,
	customer_details: { name: ' Jo Smith ', email: 'Jo@Example.com', phone: '+447700900123' },
};
check('a paid session from the EA link is an EA membership', () => {
	const p = R.paymentFromSession(session, links);
	assert.equal(p.membership, 'EA member');
	assert.equal(p.amount, '£41.00');
	assert.equal(p.name, 'Jo Smith');
	assert.equal(p.email, 'jo@example.com');
	assert.equal(p.paymentId, 'cs_test_1');
	assert.equal(p.paidOn.getTime(), 1806000000 * 1000);
});
check('another Stripe link is not a membership', () => assert.equal(R.paymentFromSession({ ...session, payment_link: 'plink_kit' }, links), null));
check('unpaid is not a payment', () => assert.equal(R.paymentFromSession({ ...session, payment_status: 'unpaid' }, links), null));

console.log('\nCopying to Members');
check('results category becomes M or F', () => {
	assert.equal(R.resultsCategory("Men's (M)"), 'M');
	assert.equal(R.resultsCategory("Women's (F)"), 'F');
	assert.equal(R.resultsCategory(''), '');
});
const names = ['Ann Abbott', 'Tom Baker', '', 'Kim Jones', 'Sam Young'];
check('a new member goes in surname order', () => {
	assert.equal(R.insertIndex(names, 'Pat Carter'), 3);
	assert.equal(R.insertIndex(names, 'Zoe Zane'), 5);
	assert.equal(R.insertIndex(names, 'Al Aaron'), 0);
});
check('same surname sorts by first name', () => assert.equal(R.insertIndex(names, 'Amy Jones'), 3));
check('a blank row does not decide where somebody goes', () => assert.equal(R.insertIndex(['', 'Tom Baker'], 'Ann Abbott'), 1));

console.log('');
if (failures > 0) {
	console.log(red(`${failures} check${failures === 1 ? '' : 's'} failed.`));
	process.exit(1);
}
console.log(green('All membership checks passed.'));
