import { appUrl, type DistrictConfig } from './districts/types.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from './browse.js';
import { SkywardError } from './errors.js';
import type { HttpClient } from './http/client.js';
import {
	parseAttendanceGrid,
	parseAttendanceLegend,
	parseAttendanceTotals,
	type AttendanceData
} from './parse/attendance.js';
import { parseAcademicHistory, type AcademicHistory } from './parse/academic-history.js';
import { parseSchedule, type Schedule } from './parse/schedule.js';

const ATTENDANCE_SCREEN = '/Attendance/StudentAttendance/StudentAccess';
const SCHEDULE_SCREEN = '/Scheduling/StudentScheduleDisplay/StudentAccess';

// legend is best-effort; codes just show raw text without it
export async function fetchAttendance(
	http: HttpClient,
	district: DistrictConfig,
	options: { knownLegend?: AttendanceData['legend'] } = {}
): Promise<AttendanceData> {
	const page = await loadScreen(http, district, ATTENDANCE_SCREEN);
	const key = findBrowseKeys(page.html).find((k) => k.startsWith('Attendance-'));
	if (!key) throw new SkywardError('parse', 'Attendance grid not found on the page.', { step: 'attendance' });

	const days = parseAttendanceGrid(await fetchBrowse(http, district, page, key));
	const totals = parseAttendanceTotals(page.html);

	let legend = { types: {}, reasons: {} } as AttendanceData['legend'];
	// skip the request if the caller's legend already explains every code on screen
	const known = options.knownLegend;
	const explained =
		!!known &&
		Object.keys(known.types).length > 0 &&
		days.every((d) => d.marks.every((m) => m.type in known.types && (!m.reason || m.reason in known.reasons)));
	if (explained) return { days, totals, legend: known };
	try {
		http.beginOperation();
		const url = new URL(appUrl(district, '/Attendance/StudentAttendance/GetStudentAttendanceLegendStudentAccess/'));
		url.searchParams.set('w', page.w);
		url.searchParams.set('p', page.p);
		const res = await http.request(url, {
			step: 'attendance:legend',
			xhr: true,
			referer: page.url,
			headers: { 'X-CSRF-TOKEN': page.sessionGuidHash, 'X-Requested-With': 'XMLHttpRequest' },
			// page sends the ids of its Attendance browses, with a leading empty entry
			form: { StudentEntityYearIDs: JSON.stringify(['', key.split('-')[1] ?? '']) }
		});
		if (res.status === 200) legend = parseAttendanceLegend(res.body);
	} catch {
		/* raw codes are still usable */
	}
	return { days, totals, legend };
}

export async function fetchSchedule(http: HttpClient, district: DistrictConfig): Promise<Schedule> {
	const page = await loadScreen(http, district, SCHEDULE_SCREEN);
	return parseSchedule(page.html);
}

export async function fetchAcademicHistory(
	http: HttpClient,
	district: DistrictConfig
): Promise<AcademicHistory> {
	const page = await loadScreen(http, district, '/Grading/StudentSection/AcademicHistoryStudentAccess');
	return parseAcademicHistory(page.html);
}

export async function fetchProfilePhoto(http: HttpClient, district: DistrictConfig, photoPath: string): Promise<string | null> {
	return readImage(http, district, photoPath.replace(/&amp;/g, '&'), Infinity).catch(() => null);
}

async function readImage(http: HttpClient, district: DistrictConfig, path: string, maxBytes: number): Promise<string | null> {
	http.beginOperation();
	const res = await http.request(new URL(path, appUrl(district, '/')), {
		step: 'profile:photo',
		xhr: true,
		binary: true
	});
	const type = res.headers.get('content-type') ?? '';
	if (res.status !== 200 || !res.bytes?.length || !/^image\/(png|jpeg|gif|webp)/.test(type)) return null;
	if (res.bytes.length > maxBytes) return null;
	let bin = '';
	for (const b of res.bytes) bin += String.fromCharCode(b);
	return `data:${type.split(';')[0]};base64,${btoa(bin)}`;
}
