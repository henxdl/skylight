// which grade the phone home screen shows for each class, a device default like defaultGpa.ts
const KEY = 'skylight:phone-grade';

export const PHONE_GRADES = [
	{ id: 'nineweeks', label: 'Nine weeks' },
	{ id: 'semester', label: 'Semester' },
	{ id: 'year', label: 'Year' }
] as const;

export type PhoneGrade = (typeof PHONE_GRADES)[number]['id'];

export const isPhoneGrade = (v: unknown): v is PhoneGrade => PHONE_GRADES.some((g) => g.id === v);

export function readPhoneGrade(): PhoneGrade {
	try {
		const v = localStorage.getItem(KEY);
		return isPhoneGrade(v) ? v : 'nineweeks';
	} catch {
		return 'nineweeks';
	}
}

export function writePhoneGrade(id: PhoneGrade): void {
	try {
		if (id === 'nineweeks') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, id);
	} catch {
		// storage may be blocked; the choice stays in memory for this page load
	}
}
