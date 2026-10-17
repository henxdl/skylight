// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// synthetic assignment list markup mirroring the real StudentAccessAssignmentList screen and browses (no personal data)

export interface FakeRow {
	id: string;
	due: string; // yyyy-mm-dd
	name: string;
	course: string;
	code?: string;
	teacher?: string;
	category: string;
	earned: string;
	max?: string;
	weight?: string;
	sid?: string;
}

// [data-field-name, header label, column index], col 7 (grades) is hidden on the real screen
export const LIST_COLUMNS: ReadonlyArray<readonly [string, string, number]> = [
	['DueDate', 'Due Date', 0],
	['StudentFamilyAccessAttachmentCount', 'Attachments', 1],
	['Name', 'Assignment Name', 2],
	['Section.SpecifiedStudentSection.CourseOrTransferDescription', 'Class', 3],
	['Section.Code', 'Section', 4],
	['Section.StaffCurrentStoredPrimary.FamilyStudentAccessStaffNameToUse', 'Teacher', 5],
	['Category.Description', 'Category', 6],
	['StudentAssignment.CecsSafeStudentOnlineAssignmentDisplayPointsEarned', 'Score', 8],
	['CecsSafeMaxScoreDisplay', 'Max Score', 9],
	['CecsSafeWeightDisplay', 'Weight', 10],
	['StudentAssignment.CecsSafeAttemptCountDisplay', 'Attempts', 11]
];

const esc = (s: string): string =>
	s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const headerCell = (
	key: string,
	[field, label, col]: readonly [string, string, number],
	drag: boolean
): string =>
	`<td  class="browseHeaderColumn ${drag ? 'browseHeaderDraggable' : 'browseHeaderNoDrag'}" data-group-column-name="" data-field-index="${col}" data-field-name="${field}" data-column-index="${col}" style="text-align:left;" role="columnheader" aria-sort="none" aria-label="${label}">` +
	`<div id="${key}_unlockedHeaderColumn_${col}" class="browseHeader__cellContentContainer tdResizeDiv locked" data-column="${col}"><div class="iconContainerDiv"></div>` +
	`<div id="${key}_unlockedHeaderColumnText_${col}" class="headerTextContainerDiv"><div class="headerTextDiv">${label}</div></div></div></td >`;

function cellValue(r: FakeRow, field: string): string {
	switch (field) {
		case 'DueDate':
			return `${r.due}T00:00:00.0000000`;
		case 'StudentFamilyAccessAttachmentCount':
			return '0';
		case 'Name':
			return r.name;
		case 'Section.Code':
			return r.code ?? '01A-0000';
		case 'Category.Description':
			return r.category;
		case 'CecsSafeMaxScoreDisplay':
			return r.max ?? '100.00';
		case 'CecsSafeWeightDisplay':
			return r.weight ?? '1.00';
		case 'StudentAssignment.CecsSafeAttemptCountDisplay':
			return r.sid ? '1' : '';
	}
	if (field.endsWith('CourseOrTransferDescription')) return r.course;
	if (field.endsWith('StaffNameToUse')) return r.teacher ?? 'T Teacher';
	return r.earned;
}

function cellInner(r: FakeRow, field: string, v: string): string {
	if (field === 'StudentFamilyAccessAttachmentCount') {
		return `<a id="AttachmentDisplay-${r.id}" class="moreMenuButton indicatorButton chromeless button svgAnchor attachmentButton moreMenuHide" data-AssignmentIDHash="AH${r.id}=" data-AssignmentHashRoute="Gradebook/Assignment/List" data-click-action="attachmentPopup.show" data-module="Gradebook" data-object="Assignment" data-action="AttachmentsStudentAccess" data-field="StudentFamilyAccessAttachmentCount" data-id="${r.id}" data-title="Attachments" data-hide-count="false" href="javascript:void(0)" role="button" aria-haspopup="dialog" aria-label="0 Attachments"><svg class="svgTextAfter buttonSvg svg attachments svgGroup"><use href="#svg-Attachments" /></svg><span class='anchorText svgGroup fromSVG textAfter buttonText'>(0)</span></a>`;
	}
	if (field === 'DueDate') {
		const [y, m, d] = r.due.split('-');
		return `${m}/${d}/${y}`;
	}
	return v === '' ? ' ' : esc(v);
}

function dataCell(
	key: string,
	n: number,
	r: FakeRow,
	[field, , col]: readonly [string, string, number]
): string {
	const v = cellValue(r, field);
	const attempts = field.endsWith('AttemptCountDisplay')
		? ` data-StudentSectionID="${r.sid ?? ''}" data-browse.headertext="Attempt Details" data-browse.cancelButtonText="Close" data-browse.cancelButtonIcon="Close"`
		: '';
	return (
		`<td  id="${key}_row${n}_col${col}" class="browseDataCell column${col} sortDisabled" data-row="${n}" data-column="${col}"${attempts} data-field-value="${esc(v)}" style="text-align:left;"${v === '' ? ' aria-label="Blank"' : ''}>` +
		`<div class="dontWrapData" style="width:65px;">${cellInner(r, field, v)}</div></td >`
	);
}

const LOCKED = 4;

// unlocked body first with every column, then the frozen-column body repeating the first four, like skyward
export function listBrowse(
	key: string,
	rows: readonly FakeRow[],
	cols: ReadonlyArray<readonly [string, string, number]> = LIST_COLUMNS
): string {
	const head = (id: string, cs: typeof cols, drag: boolean) =>
		`<table class="fillWidth"><tr id="${key}_${id}" class="unlockedHeaderTableRow" data-browse-id="${key}">${cs.map((c) => headerCell(key, c, drag)).join('')}</tr></table>`;
	const body = (cs: typeof cols, prefix: string) =>
		rows
			.map(
				(r, n) =>
					`<tr id="${key}_${prefix}Row${n}" class="browseRow ${n % 2 ? 'odd' : 'even'} neverHighlight" data-targetid="">${cs.map((c) => dataCell(key, n, r, c)).join('')}</tr>`
			)
			.join('');
	const locked = cols.slice(0, LOCKED);
	return (
		`<div class="containerToolbar"><div id="${key}Label" class="sectionHeader browse__sectionHeader"><h3 class="sectionHeader__text">Assignments</h3></div></div>` +
		`<div id="${key}_header" class="browseHeader"><div id="${key}_unlockedHeader" class="unlockedHeader fillWidth">${head('unlockedHeaderRow', cols, true)}</div>` +
		`<div id="${key}_lockedHeader" class="lockedHeader">${head('lockedHeaderRow', locked, false)}</div></div>` +
		`<div id="${key}_body" class="browseBody"><div id="${key}_unlockedBody"><table>${body(cols, 'unlocked')}</table></div>` +
		`<div id="${key}_lockedBody"><table>${body(locked, 'locked')}</table></div></div>`
	);
}

const browseCfg = (key: string, name: string) =>
	`skyward.browse.browseList['${key}'] = { browse:$('#${key}'),id:'${key}',browseId:974,pageModule:"Gradebook",pageObject:"StudentAssignment",pageScreen:"StudentAccessAssignmentList",pageTab:'',browseName:"${name}",routeModule:"Gradebook",routeObject:"Assignment",dataModule:"Gradebook",dataObject:"Assignment",selectMode:false,data:{"RenderScoreColumn":"True","IsDetailsScreen":"True","hideIfEmpty":"false"},queryParameterData:{},queryParameterDataHash:'QH',displayName:"Assignments",headerNumber:3,requestDataHash:"RH-${name}",hideBrowseControl:true,rowsPerPageCap:null };skyward.browse.openBrowses.unshift('${key}');`;

const filterTag = (selected: string | null) =>
	selected === null
		? ''
		: `<label class="labelTag visualLabel boldFont" for="DateRangeModeAssignment">Filter By</label><sky-filteroptionselector class="filterOptionSelector js-load-action" data-load-action="filterOptionSelector.load;familyAccess.initDateRangeModeAssignment" data-options="[{&quot;label&quot;:&quot;Current Term&quot;,&quot;value&quot;:&quot;Current&quot;,&quot;disabled&quot;:false},{&quot;label&quot;:&quot;All Year&quot;,&quot;value&quot;:&quot;AllYear&quot;,&quot;disabled&quot;:false}]" data-selected="${selected}" data-name="DateRangeModeAssignment" data-triggers-page-refresh="True" role="group"></sky-filteroptionselector>`;

export const LIST_KEYS = {
	upcoming: 'StudentUpcomingAssignments-500',
	missing: 'StudentMissingAssignments-500',
	past: 'StudentPastAssignments-500'
};

export function listScreen(
	selected: string | null = 'AllYear',
	keys: readonly string[] = Object.values(LIST_KEYS)
): string {
	const names: Record<string, string> = {
		StudentUpcomingAssignments: 'StudentAccessUpcomingAssignments',
		StudentMissingAssignments: 'StudentAccessMissingAssignments',
		StudentPastAssignments: 'StudentAccessPastAssignments'
	};
	return (
		`<html><body><div class="toolbar" role="toolbar">${filterTag(selected)}` +
		`<sky-filteroptionselector class="filterOptionSelector js-load-action" data-load-action="filterOptionSelector.load;familyAccess.initAssignmentSortMode" data-options="[]" data-selected="Date" data-name="AssignmentSortMode" role="group"></sky-filteroptionselector></div>` +
		`<script>skyward.global = {virtualDir:"/PlanoISDTXSky/",sessionGuidHash:"guid-hash",windowGuid:"x"};` +
		keys.map((k) => browseCfg(k, names[k.split('-')[0]!] ?? 'Unknown')).join('') +
		`</script></body></html>`
	);
}

export const PAST_ROWS: FakeRow[] = [
	{
		id: '1001',
		due: '2026-10-26',
		name: 'Lab Report 4',
		course: 'BIOLOGY H',
		category: 'Minor Grades',
		earned: '',
		sid: ''
	},
	{
		id: '1002',
		due: '2026-10-23',
		name: 'Unit 3 Test',
		course: 'BIOLOGY H',
		category: 'Major Grades',
		earned: '92.00',
		sid: '9001'
	},
	{
		id: '1003',
		due: '2026-10-20',
		name: 'Pride & Prejudice Essay',
		course: 'ENGLISH II H',
		category: 'Major Grades',
		earned: '88.50',
		sid: '9002'
	},
	{
		id: '1004',
		due: '2026-10-15',
		name: 'Vocab Quiz "B"',
		course: 'ENGLISH II H',
		category: 'Minor Grades',
		earned: 'M',
		sid: '9002'
	},
	{
		id: '1005',
		due: '2026-10-09',
		name: 'Warmups',
		course: 'ALGEBRA II H',
		category: 'Daily',
		earned: '*',
		max: '10.00',
		weight: '0.50',
		sid: '9003'
	}
];

export const UPCOMING_ROWS: FakeRow[] = [
	{
		id: '2001',
		due: '2026-11-02',
		name: 'Unit 4 Test',
		course: 'BIOLOGY H',
		category: 'Major Grades',
		earned: '',
		sid: '9001'
	},
	// same id as a past row, the fetch keeps one copy
	{
		id: '1001',
		due: '2026-10-26',
		name: 'Lab Report 4',
		course: 'BIOLOGY H',
		category: 'Minor Grades',
		earned: '',
		sid: ''
	}
];
