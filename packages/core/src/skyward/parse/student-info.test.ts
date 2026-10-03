import { describe, expect, it } from 'vitest';
import { parseStudentInfo } from './student-info.js';

const page = (rows: string): string =>
	`<div><sky-labeleddatalist data-labeled-data="${rows.replace(/"/g, '&quot;')}"></sky-labeleddatalist></div>`;

describe('parseStudentInfo', () => {
	it('reads the grade level from the student information card (real shape)', () => {
		const html = page('[{"labelText":"Student Number","dataText":"1"},{"labelText":"Grade Level","dataText":"10"}]');
		expect(parseStudentInfo(html)).toEqual({ gradeLevel: 10 });
	});
	it('is null when the card has no grade level or the json is broken', () => {
		expect(parseStudentInfo(page('[{"labelText":"Name","dataText":"x"}]'))).toEqual({ gradeLevel: null });
		expect(parseStudentInfo('<sky-labeleddatalist data-labeled-data="{nope"></sky-labeleddatalist>')).toEqual({ gradeLevel: null });
	});
	it('is null for a non numeric level', () => {
		expect(parseStudentInfo(page('[{"labelText":"Grade Level","dataText":"PK"}]'))).toEqual({ gradeLevel: null });
	});
});
