// which tab to open right after signing in, a device default like theme.ts
const KEY = 'skylight:landing';

export const LANDING_TABS = [
	{ href: '/app', label: 'Dashboard' },
	{ href: '/app/grades', label: 'Grades' },
	{ href: '/app/gpa', label: 'GPA' },
	{ href: '/app/attendance', label: 'Attendance' },
	{ href: '/app/activity', label: 'Activity' }
] as const;

export type LandingTab = (typeof LANDING_TABS)[number]['href'];

export const isLandingTab = (v: unknown): v is LandingTab => LANDING_TABS.some((t) => t.href === v);

export function readLandingTab(): LandingTab {
	try {
		const v = localStorage.getItem(KEY);
		return isLandingTab(v) ? v : '/app';
	} catch {
		return '/app';
	}
}

export function writeLandingTab(tab: LandingTab): void {
	try {
		if (tab === '/app') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, tab);
	} catch {
		// storage may be blocked; the choice stays in memory for this page load
	}
}
