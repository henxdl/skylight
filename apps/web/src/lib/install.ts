// which browser this is and how it installs a web app, no dom so it's testable

export type InstallOs = 'iphone' | 'ipad' | 'android' | 'mac' | 'windows' | 'linux' | 'chromeos' | 'other';
export type InstallBrowser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'opera' | 'other';
export type StepIcon = 'share' | 'dots' | 'kebab' | 'bars' | 'add' | 'more';

export interface InstallEnv {
	ua: string;
	touch: number;
}

export interface InstallPlatform {
	os: InstallOs;
	browser: InstallBrowser;
	inApp: boolean;
	appName: string | null;
	tablet: boolean;
	iosMajor: number | null;
	iosMinor: number;
	safariMajor: number | null;
}

export interface ArrowSpot {
	edge: 'top' | 'bottom';
	side: 'left' | 'right';
	at: string;
}

export interface InstallStep {
	lead: string;
	mark: string;
	tail?: string;
	icon?: StepIcon;
}

export type InstallKind = 'native' | 'steps' | 'browser' | 'none';

export interface InstallGuide {
	kind: InstallKind;
	title: string;
	lede: string;
	steps: readonly InstallStep[];
	note: string | null;
	arrow: ArrowSpot | null;
	landscape: ArrowSpot | null;
}

export interface InstallMemo {
	opens: number;
	at: number;
	done: boolean;
	snooze: number;
	shownDay: string;
	missedDay: string;
	sentInstalled: boolean;
	sentPush: boolean;
}

export type PhoneTrigger = 'open' | 'grades';

// chromium only, not in lib.dom
export interface InstallPromptEvent extends Event {
	prompt(): Promise<unknown>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const NO_MEMO: InstallMemo = { opens: 0, at: 0, done: false, snooze: 0, shownDay: '', missedDay: '', sentInstalled: false, sentPush: false };
const MOBILE_OPENS = 2;
const WAIT_MS = 7 * 86_400_000;
const DISTRICT_TZ = 'America/Chicago';
const SCHOOL_START = 7 * 60 + 30;
const SCHOOL_END = 16 * 60 + 15;
const EVENING_HOUR = 18;
// plano's winter break, mm-dd, wraps the new year
const BREAK_FROM = '12-19';
const BREAK_TO = '01-05';
// first ios that lets browsers other than safari add to the home screen
const OTHER_BROWSERS_IOS = [16, 4] as const;

const IN_APPS: ReadonlyArray<{ name: string; re: RegExp }> = [
	{ name: 'Messenger', re: /FBAN\/Messenger|FB_IAB\/Orca/ },
	{ name: 'Instagram', re: /Instagram/ },
	{ name: 'Threads', re: /Barcelona/ },
	{ name: 'Facebook', re: /FBAN|FBAV|FB_IAB/ },
	{ name: 'TikTok', re: /musical_ly|BytedanceWebview|TikTok|trill_/ },
	{ name: 'Snapchat', re: /Snapchat/ },
	{ name: 'X', re: /Twitter/ },
	{ name: 'LinkedIn', re: /LinkedInApp/ },
	{ name: 'Pinterest', re: /Pinterest/ },
	{ name: 'Reddit', re: /Reddit/ },
	{ name: 'Discord', re: /Discord/ },
	{ name: 'WeChat', re: /MicroMessenger/ },
	{ name: 'LINE', re: /\bLine\// },
	{ name: 'the Google app', re: /\bGSA\// }
];

const spot = (edge: ArrowSpot['edge'], side: ArrowSpot['side'], at: string): ArrowSpot => ({ edge, side, at });
const TOP_RIGHT = spot('top', 'right', '14px');
const BOTTOM_RIGHT = spot('bottom', 'right', '18px');

const major = (ua: string, re: RegExp): number | null => {
	const m = re.exec(ua);
	return m ? Number(m[1]) : null;
};

function osOf(ua: string, touch: number): InstallOs {
	if (/iPad/.test(ua)) return 'ipad';
	if (/iPhone|iPod/.test(ua)) return 'iphone';
	// ipados asks for desktop sites and reports itself as a mac, touch points give it away
	if (/Macintosh/.test(ua)) return touch > 1 ? 'ipad' : 'mac';
	if (/Android/.test(ua)) return 'android';
	if (/CrOS/.test(ua)) return 'chromeos';
	if (/Windows/.test(ua)) return 'windows';
	return /Linux|X11/.test(ua) ? 'linux' : 'other';
}

function browserOf(ua: string): InstallBrowser {
	if (/EdgiOS|EdgA|Edg\//.test(ua)) return 'edge';
	if (/OPiOS|OPT\/|OPR\/|Opera/.test(ua)) return 'opera';
	if (/SamsungBrowser/.test(ua)) return 'samsung';
	if (/FxiOS|Firefox\//.test(ua)) return 'firefox';
	if (/DuckDuckGo|Ddg\/|Brave|YaBrowser|Vivaldi|MiuiBrowser|Focus\//.test(ua)) return 'other';
	if (/CriOS|Chrome\/|Chromium\//.test(ua)) return 'chrome';
	return /Version\/\d+.*Safari\//.test(ua) ? 'safari' : 'other';
}

export function detectPlatform({ ua, touch }: InstallEnv): InstallPlatform {
	const os = osOf(ua, touch);
	const ios = os === 'iphone' || os === 'ipad';
	const named = IN_APPS.find((a) => a.re.test(ua));
	// wkwebviews drop the Safari token, android webviews add wv
	const webview = (ios && !/Safari\//.test(ua)) || (os === 'android' && /; wv\)/.test(ua));
	const browser = browserOf(ua);
	const os4 = /OS (\d+)_(\d+)/.exec(ua);
	return {
		os,
		browser,
		inApp: !!named || webview,
		appName: named?.name ?? null,
		tablet: os === 'ipad' || (os === 'android' && !/Mobile/.test(ua)),
		iosMajor: ios && os4 ? Number(os4[1]) : null,
		iosMinor: ios && os4 ? Number(os4[2]) : 0,
		// safari 26 froze the OS token at 18_6, Version/ is the real generation
		safariMajor: browser === 'safari' ? major(ua, /Version\/(\d+)/) : null
	};
}

const SHARE: InstallStep = { lead: 'Tap', mark: 'Share', icon: 'share' };
const VIEW_MORE: InstallStep = { lead: 'Tap', mark: 'View More', icon: 'more' };
const ADD_HOME: InstallStep = { lead: 'Choose', mark: 'Add to Home Screen', tail: ', then Add.', icon: 'add' };
const ANDROID_LEDE = 'It opens from your home screen like any other app.';
const DESKTOP_LEDE = 'It opens in its own window, without the tabs and address bar.';
const IOS_NOTE = 'The Home Screen app signs in separately from your browser, so you will log in once there.';

function quiet(title: string, lede: string, kind: InstallKind = 'none'): InstallGuide {
	return { kind, title, lede, steps: [], note: null, arrow: null, landscape: null };
}

function iosLede(alerts: boolean): string {
	return alerts
		? 'It opens full screen, and iPhones and iPads only send grade alerts to the Home Screen app.'
		: 'It opens full screen, like any other app.';
}

function inAppGuide(p: InstallPlatform): InstallGuide {
	const ios = p.os === 'iphone' || p.os === 'ipad';
	const real = ios ? 'Safari' : 'Chrome';
	const where = p.appName ? `${p.appName}'s browser` : "this app's browser";
	const known = !!p.appName && !(ios && p.appName === 'the Google app');
	const atBottom = ios && p.appName === 'X';
	return {
		kind: 'browser',
		title: `Open Skylight in ${real}`,
		lede: `Skylight can't be installed from ${where}.`,
		steps: known
			? [
					{ lead: 'Tap the', mark: 'menu', tail: atBottom ? ' at the bottom right.' : ' at the top right.', icon: 'dots' },
					{ lead: 'Choose', mark: `Open in ${ios ? 'Safari' : 'browser'}`, tail: ', or something close to it.' }
				]
			: [
					{ lead: 'Look for', mark: `Open in ${real}`, tail: " in this app's menu." },
					{ lead: 'If there is none,', mark: 'copy the link', tail: ` and paste it into ${real}.` }
				],
		note: 'Then come back here to install it.',
		arrow: !known ? null : atBottom ? BOTTOM_RIGHT : TOP_RIGHT,
		landscape: null
	};
}

function safariGuide(p: InstallPlatform, alerts: boolean): InstallGuide {
	const v = p.safariMajor ?? 0;
	const base = { kind: 'steps', title: 'Add Skylight to your Home Screen', lede: iosLede(alerts) } as const;
	if (p.os === 'ipad')
		return {
			...base,
			steps: v >= 26 ? [SHARE, VIEW_MORE, ADD_HOME] : [SHARE, ADD_HOME],
			note: IOS_NOTE,
			arrow: spot('top', 'right', v >= 26 ? '9%' : '11%'),
			landscape: spot('top', 'right', v >= 26 ? '9%' : '11%')
		};
	if (v >= 26)
		return {
			...base,
			steps: [
				v >= 27
					? { lead: 'Tap the', mark: 'menu', tail: ' in the toolbar.', icon: 'bars' }
					: { lead: 'Tap', mark: 'More', tail: ' in the toolbar.', icon: 'dots' },
				SHARE,
				VIEW_MORE,
				ADD_HOME
			],
			note: `If you can see Share in the toolbar, start there. ${IOS_NOTE}`,
			arrow: v >= 27 ? spot('bottom', 'left', '20%') : spot('bottom', 'right', '7%'),
			landscape: null
		};
	return {
		...base,
		steps: [{ ...SHARE, tail: ' in the toolbar.' }, { ...ADD_HOME, tail: ', then Add. You may need to scroll.' }],
		note: IOS_NOTE,
		arrow: spot('bottom', 'left', 'calc(50% - 22px)'),
		landscape: spot('top', 'right', '12%')
	};
}

function iosGuide(p: InstallPlatform, alerts: boolean): InstallGuide {
	if (p.browser === 'safari') return safariGuide(p, alerts);
	const [wantMajor, wantMinor] = OTHER_BROWSERS_IOS;
	const old = (p.iosMajor ?? 0) < wantMajor || (p.iosMajor === wantMajor && p.iosMinor < wantMinor);
	const home = 'Add Skylight to your Home Screen';
	if (old)
		return {
			...quiet('Open Skylight in Safari', 'This version of iOS only installs web apps from Safari.', 'browser'),
			steps: [
				{ lead: 'Tap', mark: 'Copy link', tail: ' below.' },
				{ lead: 'Open', mark: 'Safari', tail: ' and paste it into the address bar.' }
			],
			note: 'You can install Skylight from there.'
		};
	const base = { kind: 'steps', title: home, lede: iosLede(alerts), note: IOS_NOTE, landscape: null } as const;
	if (p.browser === 'chrome')
		return { ...base, steps: [{ ...SHARE, tail: ' in the address bar.' }, ADD_HOME], arrow: TOP_RIGHT, landscape: TOP_RIGHT };
	if (p.browser === 'edge')
		return {
			...base,
			steps: [{ lead: 'Tap the', mark: 'menu', tail: ' in the toolbar.', icon: 'dots' }, SHARE, ADD_HOME],
			arrow: p.os === 'ipad' ? TOP_RIGHT : BOTTOM_RIGHT,
			landscape: TOP_RIGHT
		};
	if (p.browser === 'firefox')
		return { ...base, steps: [SHARE, ADD_HOME], arrow: spot('top', 'right', '60px'), landscape: spot('top', 'right', '60px') };
	return {
		...base,
		steps: [{ lead: "Open your browser's", mark: 'Share', tail: ' menu.', icon: 'share' }, ADD_HOME],
		note: `If it isn't listed, open this page in Safari. ${IOS_NOTE}`,
		arrow: null
	};
}

function androidGuide(p: InstallPlatform, native: boolean): InstallGuide {
	const title = 'Install Skylight';
	if (native) return { ...quiet(title, ANDROID_LEDE, 'native') };
	const menu = (tail: string): InstallStep => ({ lead: 'Tap the', mark: 'menu', tail, icon: 'kebab' });
	const base = { kind: 'steps', title, lede: ANDROID_LEDE, note: null, landscape: TOP_RIGHT } as const;
	switch (p.browser) {
		case 'chrome':
			return {
				...base,
				steps: [menu(' at the top right.'), { lead: 'Choose', mark: 'Add to Home screen', tail: ', then Install.', icon: 'add' }],
				arrow: TOP_RIGHT
			};
		case 'edge':
			return {
				...base,
				steps: [menu(' in the toolbar.'), { lead: 'Choose', mark: 'Add to phone', tail: ', then Install.', icon: 'add' }],
				arrow: p.tablet ? TOP_RIGHT : BOTTOM_RIGHT
			};
		case 'samsung':
			return {
				...base,
				steps: [
					{ lead: 'Tap the', mark: 'menu', tail: ' in the toolbar.', icon: 'bars' },
					{ lead: 'Choose', mark: 'Add page to', icon: 'add' },
					{ lead: 'Choose', mark: 'Home screen' }
				],
				arrow: p.tablet ? TOP_RIGHT : BOTTOM_RIGHT
			};
		case 'opera':
			return {
				...base,
				steps: [menu(' at the top right.'), { lead: 'Choose', mark: 'Add to', icon: 'add' }, { lead: 'Choose', mark: 'Home screen' }],
				arrow: TOP_RIGHT
			};
		case 'firefox':
			return {
				...base,
				steps: [menu(' in the toolbar.'), { lead: 'Choose', mark: 'Add to Home screen', tail: ', then Add.', icon: 'add' }],
				note: 'You may find it under More.',
				arrow: BOTTOM_RIGHT,
				landscape: null
			};
		default:
			return {
				...base,
				steps: [{ lead: "Open your browser's", mark: 'menu', icon: 'kebab' }, { lead: 'Choose', mark: 'Add to Home screen', tail: ' or Install.', icon: 'add' }],
				arrow: null,
				landscape: null
			};
	}
}

function desktopGuide(p: InstallPlatform, native: boolean): InstallGuide {
	const title = 'Install Skylight';
	if (p.browser === 'safari') {
		if (p.os !== 'mac' || (p.safariMajor ?? 0) < 17)
			return quiet('Skylight stays in this tab', 'Add to Dock needs Safari 17 or newer. Chrome and Edge can install Skylight too.');
		return {
			kind: 'steps',
			title: 'Add Skylight to your Dock',
			lede: DESKTOP_LEDE,
			steps: [
				{ lead: 'Click', mark: 'Share', tail: ' in the toolbar.', icon: 'share' },
				{ lead: 'Choose', mark: 'Add to Dock', tail: ', then Add.', icon: 'add' }
			],
			note: 'You can also use File, then Add to Dock.',
			arrow: spot('top', 'right', '88px'),
			landscape: spot('top', 'right', '88px')
		};
	}
	if (native) return { ...quiet(title, DESKTOP_LEDE, 'native') };
	const menu: InstallStep = { lead: 'Open the', mark: 'menu', tail: ' at the top right.', icon: p.browser === 'edge' ? 'dots' : 'kebab' };
	const base = { kind: 'steps', title, lede: DESKTOP_LEDE, arrow: TOP_RIGHT, landscape: TOP_RIGHT } as const;
	if (p.browser === 'chrome')
		return {
			...base,
			steps: [menu, { lead: 'Choose', mark: 'Cast, save, and share' }, { lead: 'Choose', mark: 'Install page as app', icon: 'add' }],
			note: 'If an install icon shows at the end of the address bar, that works too.'
		};
	if (p.browser === 'edge')
		return {
			...base,
			steps: [menu, { lead: 'Choose', mark: 'Apps' }, { lead: 'Choose', mark: 'Install this site as an app', icon: 'add' }],
			note: null
		};
	if (p.browser === 'firefox')
		return quiet('Skylight stays in this tab', "Firefox on a computer can't install Skylight as an app. It works fine in this tab, or you can install it from Chrome or Edge.");
	return quiet('Skylight stays in this tab', "This browser can't install Skylight as an app. It works fine in this tab, or you can install it from Chrome or Edge.");
}

export function installGuide(p: InstallPlatform, native: boolean, alerts: boolean): InstallGuide {
	if (p.inApp) return inAppGuide(p);
	if (p.os === 'iphone' || p.os === 'ipad') return iosGuide(p, alerts);
	return p.os === 'android' ? androidGuide(p, native) : desktopGuide(p, native);
}

export const installAuto = (p: InstallPlatform): boolean =>
	p.os !== 'chromeos' && !(p.os === 'mac' && p.browser === 'chrome');

export function installDue(m: InstallMemo, now: number, mobile: boolean, phoneUntil: number | null): boolean {
	if (m.done) return false;
	if (mobile && phoneUntil != null && now < phoneUntil) return true;
	if (m.at && now - m.at < WAIT_MS) return false;
	return !mobile || m.opens >= MOBILE_OPENS;
}

export function isInstalled(): boolean {
	const nav = navigator as Navigator & { standalone?: boolean };
	if (nav.standalone === true || document.referrer.startsWith('android-app://')) return true;
	const modes = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
	return modes.some((m) => matchMedia(`(display-mode: ${m})`).matches);
}

const WALL = new Intl.DateTimeFormat('en-US', {
	timeZone: DISTRICT_TZ,
	hourCycle: 'h23',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	weekday: 'short'
});
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function wall(now: number): { day: string; md: string; dow: number; min: number; y: number; m: number; d: number } {
	const p = Object.fromEntries(WALL.formatToParts(now).map((x) => [x.type, x.value]));
	const y = Number(p.year);
	const m = Number(p.month);
	const d = Number(p.day);
	return { day: `${p.year}-${p.month}-${p.day}`, md: `${p.month}-${p.day}`, dow: DAYS.indexOf(p.weekday ?? ''), min: Number(p.hour) * 60 + Number(p.minute), y, m, d };
}

export const districtDay = (now: number): string => wall(now).day;

export function outsideSchool(now: number): boolean {
	const w = wall(now);
	if (w.md >= BREAK_FROM || w.md <= BREAK_TO) return true;
	return w.dow === 0 || w.dow === 6 || w.min < SCHOOL_START || w.min >= SCHOOL_END;
}

export function nextEvening(now: number, days = 1): number {
	const w = wall(now);
	const guess = Date.UTC(w.y, w.m - 1, w.d + days, EVENING_HOUR);
	const at = wall(guess);
	const off = Date.UTC(at.y, at.m - 1, at.d, Math.floor(at.min / 60), at.min % 60) - guess;
	return guess - off;
}

export function phoneDue(m: InstallMemo, now: number, why: PhoneTrigger): boolean {
	if (m.done || now < m.snooze || m.shownDay === districtDay(now)) return false;
	return why === 'grades' || outsideSchool(now);
}

export const missedDue = (m: InstallMemo, now: number): boolean =>
	!m.done && now >= m.snooze && m.missedDay !== districtDay(now);
