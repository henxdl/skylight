// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { parseAttendanceGrid, parseAttendanceLegend, parseAttendanceTotals } from './attendance.js';
import { entriesOn, parseSchedule, pruneEnded, weekdayRotationCode } from './schedule.js';

/* synthetic fixtures shaped like the real Qmlativ markup (see docs/qmlativ-data-access.md) */

const cell = (v: string) =>
	`<td class="browseDataCell column2"><div class="dontWrapData">${v}</div></td>`;

const GRID = `
<div class="unlockedHeader"><table><tr>
  <td class="browseHeaderColumn"><div class="headerTextDiv">Date</div></td>
  <td class="browseHeaderColumn"><div class="headerTextDiv">0</div></td>
  <td class="browseHeaderColumn"><div class="headerTextDiv">1</div></td>
  <td class="browseHeaderColumn"><div class="headerTextDiv">2</div></td>
</tr></table></div>
<table><tbody>
<tr class="browseRow" data-targetid="900"><td class="browseRowOptions"></td>
  <td class="browseDataCell column0"><div><span class="visualLabel">09/17/2026 Thursday</span></div></td>
  ${cell('')}${cell('OC')}${cell('ADN - DR')}</tr>
<tr class="browseRow" data-targetid="901"><td class="browseRowOptions"></td>
  <td class="browseDataCell column0"><div><span class="visualLabel">8/18/2026 Tuesday</span></div></td>
  ${cell('AID - DR')}${cell('')}${cell('')}</tr>
</tbody></table>`;

const TOTALS = `<div class="fivetoppadding"><div>
 <span class="decorativeLabel visualLabel boldFont">Days Absent</span><span class="decorativeLabel visualLabel">1.50</span>
 <span class="decorativeLabel visualLabel boldFont">Days Excused</span><span class="decorativeLabel visualLabel">1.00</span>
 <span class="decorativeLabel visualLabel boldFont">Days Unexcused</span><span class="decorativeLabel visualLabel">0.50</span>
 <span class="decorativeLabel visualLabel boldFont">Days Other</span><span class="decorativeLabel visualLabel">0.00</span>
 <span class="decorativeLabel visualLabel boldFont">Tardy Count</span><span class="decorativeLabel visualLabel">2.00</span>
</div></div>`;

const LEGEND = `<div id="attendanceLegendContent"><div class="EntityDiv"><div>
 <div class="sectionHeader"><h3 class="sectionHeader__text">Attendance Types</h3></div>
 <span class="legendOptions"><span class="legendLeft">ADN</span><span class="legendRight">Dr Note-late arrive</span></span>
 <div class="sectionHeader"><h3 class="sectionHeader__text">Attendance Reasons</h3></div>
 <span class="legendOptions"><span class="legendLeft">DR</span><span class="legendRight">Doctor</span></span>
</div></div>
<div class="AttendanceIconDiv"><div class="sectionHeader"><h2 class="sectionHeader__text">Attendance Icons</h2></div>
 <span class="legendOptions">Comments</span></div></div>`;

describe('attendance', () => {
	it('parses days, splitting type from reason and lining cells up with period headers', () => {
		const days = parseAttendanceGrid(GRID);
		expect(days).toEqual([
			{
				id: '900',
				date: '2026-09-17',
				weekday: 'Thursday',
				marks: [
					{ period: '1', code: 'OC', type: 'OC', reason: null },
					{ period: '2', code: 'ADN - DR', type: 'ADN', reason: 'DR' }
				]
			},
			{
				id: '901',
				date: '2026-08-18',
				weekday: 'Tuesday',
				marks: [{ period: '0', code: 'AID - DR', type: 'AID', reason: 'DR' }]
			}
		]);
	});

	it('reads the totals strip', () => {
		expect(parseAttendanceTotals(TOTALS)).toEqual({
			daysAbsent: 1.5,
			daysExcused: 1,
			daysUnexcused: 0.5,
			daysOther: 0,
			tardies: 2
		});
	});

	it('reads the legend and ignores the icons section', () => {
		expect(parseAttendanceLegend(LEGEND)).toEqual({
			types: { ADN: 'Dr Note-late arrive' },
			reasons: { DR: 'Doctor' }
		});
	});

	it('fails loudly when the grid is missing', () => {
		expect(() => parseAttendanceGrid('<div></div>')).toThrow(/header not found/);
	});
});

const card = (cls: string, start: string, end: string, texts: string[]) =>
	`<div class="dataMatrixCell matrixCell ${cls}" data-StartDate="${start}" data-EndDate="${end}">` +
	texts.map((t) => `<span class="matrixCellText">${t}</span>`).join('') +
	'</div>';

const column = (day: string, rows: Array<[string, string[]]>) =>
	`<div class="matrixColumnLegend"><h2 class="legendHeader">Day: ${day}</h2><fieldset class="matrixColumn">` +
	rows
		.map(
			([p, cards]) =>
				`<div class="primaryMatrixCell"><div class="displayPeriodCodeDiv"><span>${p}</span></div>${cards.join('')}</div>`
		)
		.join('') +
	'</fieldset></div>';

const SCHEDULE = `<div id="scheduleMatrix">${['M', 'T'].map((d) =>
	column(d, [
		['1', [card('dropped', '08/11/2026', '08/11/2026', ['OLD CLASS', '1 / A', 'T Old', '101', 'YR']),
			card('adjusted', '08/12/2026', '05/21/2027', ['MATH', '2 / B', 'A Teach', '202', 'YR'])]],
		['2', [card('', '08/11/2026', '12/18/2026', ['ART', '3 / C', 'B Teach', '303', 'S1'])]]
	])
).join('')}</div>`;

describe('schedule', () => {
	const s = parseSchedule(SCHEDULE);

	it('reads the day and period axes', () => {
		expect(s.days).toEqual(['M', 'T']);
		expect(s.periods).toEqual(['1', '2']);
	});

	it('drops dropped sections and flags adjusted ones', () => {
		expect(s.entries.map((e) => e.course)).toEqual(['MATH', 'ART', 'MATH', 'ART']);
		expect(s.entries[0]).toMatchObject({
			day: 'M', period: '1', teacher: 'A Teach', room: '202', term: 'YR',
			startDate: '2026-08-12', endDate: '2027-05-21', adjusted: true
		});
	});

	it('finds what is in effect on a given day', () => {
		expect(entriesOn(s, 'M', '2026-09-01').map((e) => e.course)).toEqual(['MATH', 'ART']);
		expect(entriesOn(s, 'M', '2027-01-15').map((e) => e.course)).toEqual(['MATH']);
		expect(entriesOn(s, 'M', '2026-08-10')).toEqual([]);
	});

	it('joins the teachers of a co-taught section into one list', () => {
		const html = `<div id="scheduleMatrix">${column('M', [['4', [card('', '08/11/2026', '05/21/2027', ['PHYSICS', '5 / D', 'A Teach;\nB Teach', '404', 'YR'])]]])}</div>`;
		expect(parseSchedule(html).entries[0]!.teacher).toBe('A Teach, B Teach');
	});

	it('keeps a section that has no teacher listed', () => {
		const html = `<div id="scheduleMatrix">${column('M', [['4', [card('', '08/11/2026', '05/21/2027', ['STUDY HALL', '5 / D'])]]])}</div>`;
		expect(parseSchedule(html).entries[0]).toMatchObject({ course: 'STUDY HALL', teacher: '', room: '', term: '' });
	});

	it('skips a card with no course name, like a lunch slot', () => {
		const html = `<div id="scheduleMatrix">${column('M', [['3', [card('', '08/11/2026', '05/21/2027', [''])]]])}</div>`;
		expect(parseSchedule(html).entries).toEqual([]);
	});

	it('orders periods numerically when a grade level starts its day at period 0', () => {
		const html = `<div id="scheduleMatrix">${column('M', [
			['2', [card('', '08/11/2026', '05/21/2027', ['ART', '3 / C', 'B Teach', '303', 'YR'])]],
			['0', [card('', '08/11/2026', '05/21/2027', ['BAND', '1 / A', 'C Teach', '101', 'YR'])]]
		])}</div>`;
		expect(parseSchedule(html).periods).toEqual(['0', '2']);
	});

	it('reads the weekday from the date itself, whatever timezone the machine is in', () => {
		expect(weekdayRotationCode('2026-09-17')).toBe('R');
		expect(weekdayRotationCode('2026-09-14')).toBe('M');
		expect(weekdayRotationCode('2026-09-19')).toBeNull();
	});

	it('prunes sections that ended before a day, keeping open-ended ones', () => {
		const kept = pruneEnded(s, '2027-01-15');
		expect(kept.entries.map((e) => e.course)).toEqual(['MATH', 'MATH']);
		expect(kept.days).toEqual(s.days);
	});

	it('fails loudly when the matrix is missing', () => {
		expect(() => parseSchedule('<div></div>')).toThrow(/matrix not found/);
	});
});
