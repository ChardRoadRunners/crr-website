// Guards the club race results parsing (the mile, 1500m, 3k).
//
// The timing page decides positions and winners. This checks the seam, where
// the CRR Handicap sheet's Race history tab turns into a page with people's
// names on it. Names here are made up.
//
// Plain node, no test framework, like the other checks. `npm run check:club-races`.

import assert from 'node:assert/strict';

const load = (path) => import(new URL(path, import.meta.url).href);
const { parseCsv } = await load('../src/utils/csv.ts');
const { fillRace, parseClubRaces, raceHref, sheetDateToIso } = await load('../src/utils/club-races.ts');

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

const HEADER = 'Date,Race,Distance,Runner,M or F,Time,Position,Age grade %,Winner,Clock time,Note';
const row = (runner, sex, time, position, winner = '', date = '27 Dec 2026', distance = 'Mile') =>
	`${date},x,${distance},${runner},${sex},${time},${position},,${winner},,`;
const parse = (rows, names) => parseClubRaces(parseCsv([HEADER, ...rows].join('\r\n')), names);
const mile = [row('Cy', 'M', '6:03', 3), row('Al', 'M', '4:45', 1, 'TRUE'), row('Bea', 'F', '6:02', 2, 'TRUE'), row('Di', 'F', '', '')];

console.log('Club races');

check('a race reads in finishing order, with both winners', () => {
	const [race] = parse(mile).races;
	assert.deepEqual(race.finishers.map((f) => f.name), ['Al', 'Bea', 'Cy', 'Di']);
	assert.deepEqual([race.mensWinner.name, race.womensWinner.name], ['Al', 'Bea']);
	assert.equal(raceHref(race), '/results/races/2026-12-27-mile/');
	assert.equal(race.finishers[3].time, null);
});

check('a race goes by its name in results.md, and otherwise its distance', () => {
	const names = [{ date: new Date('2026-12-27'), distance: 'mile', name: 'Country Mile' }];
	assert.equal(parse(mile, names).races[0].name, 'Country Mile');
	assert.equal(parse(mile).races[0].name, 'Mile');
	assert.equal(fillRace('{race}, {count} ran', parse(mile, names).races[0]), 'Country Mile, 4 ran');
});

check('a name for a race that is not on the sheet fails the build', () => {
	assert.throws(() => parse(mile, [{ date: new Date('2026-12-28'), distance: 'Mile', name: 'Typo' }]), /Typo/);
});

check('two distances on one day are two races, newest day first', () => {
	const { races } = parse([row('Al', 'M', '5:00', 1), row('Al', 'M', '10:00', 1, '', '27 Dec 2026', '3k'), row('Al', 'M', '5:00', 1, '', '3 Jan 2027')]);
	assert.deepEqual(races.map((r) => r.slug), ['2027-01-03-mile', '2026-12-27-mile', '2026-12-27-3k']);
});

check('a race with no winners marked names nobody', () => {
	const [race] = parse([row('Al', 'M', '5:00', 1)]).races;
	assert.deepEqual([race.mensWinner, race.womensWinner], [null, null]);
});

check('dates: as the sheet shows them or YYYY-MM-DD, and nothing else', () => {
	assert.equal(sheetDateToIso('3 Jan 2027'), '2027-01-03');
	assert.equal(sheetDateToIso('2027-01-03'), '2027-01-03');
	for (const bad of ['27/12/2026', '31 Feb 2026', '1 Foo 2026', '']) assert.equal(sheetDateToIso(bad), null, bad);
	assert.throws(() => parse([row('Al', 'M', '5:00', 1, '', '27/12/2026')]), /Al/);
});

check('columns are found by name; a missing one fails the build, naming it', () => {
	const { races } = parseClubRaces(parseCsv('Winner,Runner,Time,Extra,Position,M or F,Distance,Date\nTRUE,Al,4:45,x,1,M,Mile,27 Dec 2026'));
	assert.equal(races[0].mensWinner.time, '4:45');
	assert.throws(() => parseClubRaces(parseCsv('Date,Distance,Runner,M or F,Position,Winner')), /"Time"/);
	assert.throws(() => parseClubRaces([]), /"Date"/);
});

check('two men marked as winner, or a winner with no M or F, fails the build', () => {
	assert.throws(() => parse([row('Al', 'M', '5:00', 1, 'TRUE'), row('Cy', 'M', '5:01', 2, 'TRUE')]), /Al and Cy/);
	assert.throws(() => parse([row('Al', '', '5:00', 1, 'TRUE')]), /Al .*no M or F/);
});

check('a shared or unreadable position fails the build', () => {
	assert.throws(() => parse([row('Al', 'M', '5:00', 1), row('Cy', 'M', '5:01', 1)]), /position 1/);
	assert.throws(() => parse([row('Al', 'M', '5:00', 'first')]), /"first"/);
});

check('a header with no rows is no races; blank rows are skipped', () => {
	assert.deepEqual(parse([]).races, []);
	assert.deepEqual(parse([',,,,,,,,,,']).races, []);
});

console.log('');
if (failures > 0) {
	console.log(red(`${failures} club race check${failures === 1 ? '' : 's'} failed.\n`));
	process.exit(1);
}
console.log(green('All club race checks passed.\n'));
