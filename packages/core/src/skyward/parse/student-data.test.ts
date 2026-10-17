// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { parseAttendanceGrid, parseAttendanceLegend, parseAttendanceTotals } from './attendance.js';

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
