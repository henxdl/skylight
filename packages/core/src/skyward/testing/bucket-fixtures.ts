// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// synthetic fragments mirroring the structure of the real skyward ones (no personal data)

export const HEADER_HTML = `<div id="GradeBucketAssignmentsSegmentedOuterContainer">
<div class="SegmentedAssignmentsReferenceInformation white makeRoomForButtons">
  <div class="SegmentedAssignmentsInformationCell left">
    <div class="boldFont">BIOLOGY H</div><div class="fivetoppadding"><a class="anchorText">J Pork</a></div>
    <div class="fivetoppadding ellipsisHiddenOverflow">Period 2 - Year</div></div>
  <div class="SegmentedAssignmentsInformationCell"><div>NW1</div><div class="fivetoppadding">08/11/2026-10/09/2026</div></div>
  <div class="SegmentedAssignmentsInformationCell grademarkWithPercentage">
    <div class="boldFont grademarkWithPercentage__container">91</div><div class="boldFont">91.25 %</div></div>
</div>
<a class="button referenceCalculationButton" data-click-action="progressreport.viewGradeBucketCalculation"
   data-screen="GradeBucketCalculationDetailsStudentAccess" data-student-grade-bucket-id-hash="HASH1"
   data-student-grade-bucket-id="777" href="javascript:void(0)"></a></div>`;

const G = 'detailsPanel_SegmentedGradeBucketAssignments';
const tr = (n: number, cls: string, cells: string[], link = '') =>
	`<tr id="${G}_unlockedRow${n}" class="${cls}">` +
	`<td><div></div></td><td>${link}${cells[0]}</td><td>${cells[1] ?? ''}</td><td>${cells[2] ?? ''}</td><td>${cells[3] ?? ''}</td><td>${cells[4] ?? ''}</td></tr>`;
const a = (id: string, name: string) =>
	`<a data-assignment-id="${id}" data-assignment-id-hash="AH${id}"><span class="anchorText">${name}</span></a>`;

export const ASSIGNMENTS_HTML = `<table>
<tr id="${G}_unlockedHeaderRow"></tr>
${tr(0, 'segmentedBrowseParentRow0', ['Major Grades', '', '90.00%', '180.00 / 200.00', ''])}
${tr(1, 'browseRow', ['Unit 1 Test', '08/19/2026', '90.00%', '90.00 / 100.00', '1'], '')}
${tr(2, 'browseRow', ['Unit 2 Test', '09/04/2026', '90.00%', '90.00 / 100.00', '1'])}
${tr(3, 'segmentedBrowseParentRow1', ['Minor Grades', '', '', '', ''])}
${tr(4, 'browseRow', ['Quiz | Cells', '09/18/2026', '', '', ''])}
</table>`.replace('Unit 1 Test', a('11', 'Unit 1 Test'));

export const WEIGHTS_HTML = `<table>
<tr><td id="CG_unlockedHeaderColumnText_0"><div>Category Description</div></td>
<td id="CG_unlockedHeaderColumnText_1"><div>Weight Percent</div></td>
<td id="CG_unlockedHeaderColumnText_2"><div>Adjusted Weight</div></td>
<td id="CG_unlockedHeaderColumnText_3"><div>Percent Earned</div></td>
<td id="CG_unlockedHeaderColumnText_4"><div>Adjusted Weight Formula</div></td></tr>
<tr id="CG_unlockedRow0"><td>Major Grades</td><td>60.00</td><td>100.00</td><td>90.00</td><td>100 X 90%</td></tr>
<tr id="CG_unlockedRow1"><td>Minor Grades</td><td>40.00</td><td></td><td></td><td></td></tr>
</table>`;

// mirrors a real flagged row: skyward runs `data-load-action` and `type` together with no space
const flaggedRow = (n: number, id: string, name: string, score: string, points: string, flagged: boolean) =>
	`<tr id="${G}_unlockedRow${n}" class="browseRow neverHighlight" data-targetid="">` +
	`<td class="browseDataCell column0"><div class="dontWrapData segmentedAssignmentButtonContainerButtonColumn">` +
	(flagged
		? '<div class="inlineBlock assignmentRowRendererExclamationIcon"><svg class="svg exclamation svgGroup svgLabel"><use href="#svg-Exclamation" /></svg></div>'
		: '') +
	`</div></td><td class="browseDataCell column0"><div class="dontWrapData"><a data-click-action="progressreport.assignmentPopup" data-student-section-id="900" data-student-grade-bucket-id="901" data-assignment-id="${id}" data-assignment-id-hash="AH${id}" data-module="Gradebook" data-object="Assignment" data-screen="StudentAssignmentDetailsPopupStudentAccess" href="javascript:void(0)"><span class="anchorText">${name}</span></a></div></td>` +
	`<td><div class="dontWrapData"><span class="disabled-link-column">08/31/2026</span></div></td>` +
	`<td><div class="dontWrapData">${score}</div></td><td><div class="dontWrapData">${points}</div></td><td><div class="dontWrapData"></div></td></tr>`;

export const FLAGGED_ASSIGNMENTS_HTML = `<table>
${tr(0, 'segmentedBrowseParentRow0', ['Major Grades', '', '95.00%', '190.00 / 200.00', ''])}
${flaggedRow(1, '21', 'Biome Presentations', '100.00%', '100.00 / 100.00', false)}
${flaggedRow(2, '22', 'Test cover EC', '', '', true)}
${flaggedRow(3, '23', 'Unit 1 Test', '90.00%', '90.00 / 100.00', true)}
${flaggedRow(4, '24', 'Unit 2 Test FRQ', '', '', false)}
</table>`;

const box = (label: string, on: boolean, decorative = false) =>
	`<div class="fieldWrapper"><svg class="${on ? 'assignmentDetailsPopupWarningIcon' : 'assignmentDetailsPopupIconHidden'} svg exclamation svgGroup svgLabel"><use href="#svg-Exclamation" /></svg>` +
	(decorative ? `<span class="decorativeLabel visualLabel title js-title-margin">${label}</span>` : `<label class="labelTag visualLabel title">${label}</label>`) +
	`<input class="checkbox ui-disabled js-load-action" data-load-action="checkbox.init"type="checkbox" ${on ? 'checked="checked" ' : ''}value="true" aria-readonly="true" data-original-value="${on}"/></div>`;

export const detailsPopup = (flags: { noCount?: boolean; missing?: boolean; dropped?: boolean }) =>
	`<div class="fieldWrapper"><label class="labelTag visualLabel title">Points Earned</label><input class="text" type="text" readonly="readonly" value=""/></div>` +
	box('Missing Assignment', !!flags.missing, !!flags.missing) +
	box('Is Dropped', !!flags.dropped, !!flags.dropped) +
	box('No Count', !!flags.noCount, !!flags.noCount) +
	`<div class="fieldWrapper"><label class="labelTag visualLabel title">Teacher Comment</label><textarea class="text" readonly="readonly"></textarea></div>`;
