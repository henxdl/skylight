import { describe, expect, it } from 'vitest';
import { detectPlatform, districtDay, installAuto, installDue, installGuide, missedDue, nextEvening, NO_MEMO, outsideSchool, phoneDue, type InstallEnv } from './install';

const IPHONE_18 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const IPHONE_26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const IPHONE_27 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const IPAD_26 = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const IOS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1';
const IOS_CHROME_OLD = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/112.0.5615.46 Mobile/15E148 Safari/604.1';
const IOS_EDGE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.0.3351.65 Mobile/15E148 Safari/604.1';
const IOS_FIREFOX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15';
const IOS_DUCK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15';
const IOS_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 389.0.0.20.100 (iPhone15,2; iOS 18_5; en_US; en; scale=3.00; 1179x2556; 742019540)';
const IOS_TIKTOK = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_40.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6';
const IOS_SNAPCHAT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/13.50.0.47 (like Safari/8621.2.5.10.8, panda)';
const IOS_GOOGLE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/379.0.768099033 Mobile/15E148 Safari/604.1';
const IOS_X = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone/11.4';
const IOS_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36';
const ANDROID_EDGE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36 EdgA/138.0.0.0';
const ANDROID_SAMSUNG = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36';
const SAMSUNG_TABLET = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Safari/537.36';
const ANDROID_OPERA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36 OPR/90.0.0.0';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:141.0) Gecko/141.0 Firefox/141.0';
const ANDROID_INSTAGRAM = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.63 Mobile Safari/537.36 Instagram 389.0.0.42.84 Android (34/14; 480dpi; 1080x2115; samsung; SM-S918B; dm1q; qcom; en_US; 750123456)';
const ANDROID_TIKTOK = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.63 Mobile Safari/537.36 trill_400505 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/40.5.5 ByteLocale/en';
const ANDROID_WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A.240205.004; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.7204.63 Mobile Safari/537.36';
const WIN_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0';
const WIN_FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:141.0) Gecko/20100101 Firefox/141.0';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const MAC_SAFARI_16 = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15';
const CHROMEBOOK = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

const on = (ua: string, touch = 0): InstallEnv => ({ ua, touch });
const guide = (ua: string, touch = 0, native = false, alerts = true) => installGuide(detectPlatform(on(ua, touch)), native, alerts);

describe('detectPlatform', () => {
	it('reads the safari generation from Version since safari 26 freezes the OS token at 18_6', () => {
		expect(detectPlatform(on(IPHONE_26))).toMatchObject({ os: 'iphone', browser: 'safari', safariMajor: 26, iosMajor: 18 });
		expect(detectPlatform(on(IPHONE_18)).safariMajor).toBe(18);
	});

	it('tells an ipad asking for a desktop site from a real mac by touch points', () => {
		expect(detectPlatform(on(IPAD_DESKTOP, 5))).toMatchObject({ os: 'ipad', browser: 'safari', tablet: true });
		expect(detectPlatform(on(MAC_SAFARI, 0))).toMatchObject({ os: 'mac', browser: 'safari' });
	});

	it('names the other ios browsers', () => {
		expect(detectPlatform(on(IOS_CHROME)).browser).toBe('chrome');
		expect(detectPlatform(on(IOS_EDGE)).browser).toBe('edge');
		expect(detectPlatform(on(IOS_FIREFOX)).browser).toBe('firefox');
		expect(detectPlatform(on(IOS_DUCK)).browser).toBe('other');
	});

	it('names android browsers that all claim to be chrome', () => {
		expect(detectPlatform(on(ANDROID_CHROME))).toMatchObject({ os: 'android', browser: 'chrome', inApp: false, tablet: false });
		expect(detectPlatform(on(ANDROID_EDGE)).browser).toBe('edge');
		expect(detectPlatform(on(ANDROID_SAMSUNG)).browser).toBe('samsung');
		expect(detectPlatform(on(ANDROID_OPERA)).browser).toBe('opera');
		expect(detectPlatform(on(ANDROID_FIREFOX)).browser).toBe('firefox');
		expect(detectPlatform(on(SAMSUNG_TABLET)).tablet).toBe(true);
	});

	it.each([
		[IOS_INSTAGRAM, 'Instagram'],
		[IOS_TIKTOK, 'TikTok'],
		[IOS_SNAPCHAT, 'Snapchat'],
		[IOS_GOOGLE, 'the Google app'],
		[IOS_X, 'X'],
		[ANDROID_INSTAGRAM, 'Instagram'],
		[ANDROID_TIKTOK, 'TikTok']
	])('spots the in-app browser in %s', (ua, name) => {
		expect(detectPlatform(on(ua))).toMatchObject({ inApp: true, appName: name });
	});

	it('treats an unnamed webview as in-app on both platforms', () => {
		expect(detectPlatform(on(IOS_WEBVIEW))).toMatchObject({ inApp: true, appName: null });
		expect(detectPlatform(on(ANDROID_WEBVIEW))).toMatchObject({ inApp: true, appName: null });
	});

	it('does not mistake plain browsers for webviews', () => {
		for (const ua of [IPHONE_18, IOS_CHROME, ANDROID_CHROME, WIN_CHROME]) expect(detectPlatform(on(ua)).inApp).toBe(false);
	});

	it('picks out chromebooks and desktops', () => {
		expect(detectPlatform(on(CHROMEBOOK))).toMatchObject({ os: 'chromeos', browser: 'chrome' });
		expect(detectPlatform(on(WIN_EDGE))).toMatchObject({ os: 'windows', browser: 'edge' });
		expect(detectPlatform(on(WIN_FIREFOX))).toMatchObject({ os: 'windows', browser: 'firefox' });
	});
});

describe('installGuide', () => {
	it('points at the bottom middle on an iphone before safari 26', () => {
		const g = guide(IPHONE_18);
		expect(g).toMatchObject({ kind: 'steps' });
		expect(g.arrow).toMatchObject({ edge: 'bottom', side: 'left' });
		expect(g.landscape?.edge).toBe('top');
		expect(g.steps).toHaveLength(2);
	});

	it('goes through the menu and View More on iphone safari 26 and 27', () => {
		expect(guide(IPHONE_26).arrow).toEqual({ edge: 'bottom', side: 'right', at: '7%' });
		expect(guide(IPHONE_26).steps.map((s) => s.mark)).toEqual(['More', 'Share', 'View More', 'Add to Home Screen']);
		expect(guide(IPHONE_27).arrow).toEqual({ edge: 'bottom', side: 'left', at: '20%' });
	});

	it('points up at the top bar on ipad', () => {
		expect(guide(IPAD_DESKTOP, 5).arrow).toEqual({ edge: 'top', side: 'right', at: '11%' });
		expect(guide(IPAD_26, 5).arrow).toEqual({ edge: 'top', side: 'right', at: '9%' });
		expect(guide(IPAD_26, 5).steps.map((s) => s.mark)).toContain('View More');
	});

	it('uses the share sheet in ios chrome, edge and firefox', () => {
		for (const ua of [IOS_CHROME, IOS_EDGE, IOS_FIREFOX]) {
			expect(guide(ua).kind).toBe('steps');
			expect(guide(ua).steps.map((s) => s.mark)).toContain('Share');
			expect(guide(ua).arrow).not.toBeNull();
		}
	});

	it('sends older ios browsers to safari, they cannot add to the home screen', () => {
		expect(guide(IOS_CHROME_OLD)).toMatchObject({ kind: 'browser', title: 'Open Skylight in Safari', arrow: null });
	});

	it('has no arrow for a browser whose toolbar it can not place', () => {
		expect(guide(IOS_DUCK)).toMatchObject({ kind: 'steps', arrow: null });
	});

	it('tells webviews to open a real browser and points where the app puts its menu', () => {
		expect(guide(IOS_INSTAGRAM)).toMatchObject({ kind: 'browser', title: 'Open Skylight in Safari' });
		expect(guide(IOS_INSTAGRAM).arrow?.edge).toBe('top');
		expect(guide(IOS_X).arrow?.edge).toBe('bottom');
		expect(guide(ANDROID_TIKTOK).title).toBe('Open Skylight in Chrome');
		expect(guide(IOS_WEBVIEW).arrow).toBeNull();
	});

	it('uses the native prompt with no arrow when chromium offers one', () => {
		for (const ua of [ANDROID_CHROME, ANDROID_EDGE, ANDROID_SAMSUNG, WIN_CHROME, WIN_EDGE, CHROMEBOOK])
			expect(guide(ua, 0, true)).toMatchObject({ kind: 'native', arrow: null });
	});

	it('falls back to menu steps on chrome and edge without the event', () => {
		for (const ua of [ANDROID_CHROME, ANDROID_EDGE, WIN_CHROME, WIN_EDGE, CHROMEBOOK])
			expect(guide(ua)).toMatchObject({ kind: 'steps' });
	});

	it('falls back to menu steps per android browser', () => {
		expect(guide(ANDROID_CHROME).arrow?.edge).toBe('top');
		expect(guide(ANDROID_EDGE).arrow?.edge).toBe('bottom');
		expect(guide(ANDROID_EDGE).landscape?.edge).toBe('top');
		expect(guide(ANDROID_SAMSUNG).arrow?.edge).toBe('bottom');
		expect(guide(SAMSUNG_TABLET).arrow?.edge).toBe('top');
		expect(guide(ANDROID_FIREFOX).steps.at(-1)?.mark).toBe('Add to Home screen');
	});

	it('uses Add to Dock on macos safari 17 and says so below it', () => {
		expect(guide(MAC_SAFARI)).toMatchObject({ kind: 'steps', title: 'Add Skylight to your Dock' });
		expect(guide(MAC_SAFARI).arrow?.edge).toBe('top');
		expect(guide(MAC_SAFARI_16)).toMatchObject({ kind: 'none' });
	});

	it('tells desktop firefox it can not install and why', () => {
		const g = guide(WIN_FIREFOX);
		expect(g).toMatchObject({ kind: 'none', arrow: null });
		expect(g.lede).toContain('Firefox');
	});

	it('only mentions alerts on ios when they can actually be sent', () => {
		expect(guide(IPHONE_18, 0, false, true).lede).toContain('alerts');
		expect(guide(IPHONE_18, 0, false, false).lede).not.toContain('alerts');
	});

	it('never uses an em dash or an exclamation mark in copy', () => {
		for (const ua of [IPHONE_26, IOS_CHROME_OLD, IOS_INSTAGRAM, ANDROID_SAMSUNG, WIN_CHROME, WIN_FIREFOX, MAC_SAFARI]) {
			const g = guide(ua);
			const all = [g.title, g.lede, g.note ?? '', ...g.steps.flatMap((s) => [s.lead, s.mark, s.tail ?? ''])].join(' ');
			expect(all).not.toMatch(/[—!]/);
		}
	});
});

describe('installAuto', () => {
	const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

	it('stays out of the way on chrome for macos and on chromebooks', () => {
		for (const ua of [MAC_CHROME, CHROMEBOOK]) expect(installAuto(detectPlatform(on(ua)))).toBe(false);
	});

	it('prompts everywhere else', () => {
		for (const ua of [IPHONE_18, IOS_CHROME, IOS_INSTAGRAM, ANDROID_CHROME, ANDROID_FIREFOX, WIN_CHROME, WIN_FIREFOX, MAC_SAFARI])
			expect(installAuto(detectPlatform(on(ua)))).toBe(true);
		expect(installAuto(detectPlatform(on(IPAD_DESKTOP, 5)))).toBe(true);
	});
});

describe('installDue', () => {
	const DAY = 86_400_000;

	it('waits for the second open on mobile', () => {
		expect(installDue({ ...NO_MEMO, opens: 1 }, 0, true, null)).toBe(false);
		expect(installDue({ ...NO_MEMO, opens: 2 }, 0, true, null)).toBe(true);
	});

	it('does not wait on desktop', () => {
		expect(installDue({ ...NO_MEMO, opens: 1 }, 0, false, null)).toBe(true);
	});

	it('comes back a week after it was last shown', () => {
		const m = { ...NO_MEMO, opens: 9, at: 1000 };
		expect(installDue(m, 1000 + 6 * DAY, true, null)).toBe(false);
		expect(installDue(m, 1000 + 7 * DAY, true, null)).toBe(true);
	});

	it('never shows again once installed or turned off', () => {
		expect(installDue({ ...NO_MEMO, opens: 9, done: true }, 400 * DAY, false, null)).toBe(false);
	});

	it('shows on the first phone open after asking from a desktop, inside a week of the last show', () => {
		const m = { ...NO_MEMO, at: 1000 };
		const until = 1000 + 30 * 60_000;
		expect(installDue(m, 2000, true, until)).toBe(true);
		expect(installDue(m, until, true, until)).toBe(false);
	});

	it('ignores the phone request on a desktop and once turned off', () => {
		expect(installDue({ ...NO_MEMO, opens: 9, at: 1000 }, 2000, false, 9e9)).toBe(false);
		expect(installDue({ ...NO_MEMO, opens: 9, done: true }, 2000, true, 9e9)).toBe(false);
	});
});

const t = (iso: string) => Date.parse(iso);

describe('outsideSchool', () => {
	it('counts a weekday from 7:30 to 16:15 chicago time as school hours', () => {
		expect(outsideSchool(t('2026-10-14T12:29:00Z'))).toBe(true);
		expect(outsideSchool(t('2026-10-14T12:30:00Z'))).toBe(false);
		expect(outsideSchool(t('2026-10-14T21:14:00Z'))).toBe(false);
		expect(outsideSchool(t('2026-10-14T21:15:00Z'))).toBe(true);
	});

	it('follows the shift back to central standard time', () => {
		expect(outsideSchool(t('2026-11-04T13:15:00Z'))).toBe(true);
		expect(outsideSchool(t('2026-11-04T13:30:00Z'))).toBe(false);
	});

	it('treats weekends and winter break as outside school hours', () => {
		expect(outsideSchool(t('2026-10-17T16:00:00Z'))).toBe(true);
		expect(outsideSchool(t('2026-12-18T16:00:00Z'))).toBe(false);
		expect(outsideSchool(t('2026-12-21T16:00:00Z'))).toBe(true);
		expect(outsideSchool(t('2027-01-05T16:00:00Z'))).toBe(true);
		expect(outsideSchool(t('2027-01-06T16:00:00Z'))).toBe(false);
	});
});

describe('nextEvening', () => {
	it('lands on 18:00 chicago time the next day', () => {
		expect(nextEvening(t('2026-10-14T15:00:00Z'))).toBe(t('2026-10-15T23:00:00Z'));
		expect(nextEvening(t('2026-10-15T03:00:00Z'))).toBe(t('2026-10-15T23:00:00Z'));
	});

	it('handles month ends and the clocks going back', () => {
		expect(nextEvening(t('2026-10-31T15:00:00Z'))).toBe(t('2026-11-02T00:00:00Z'));
		expect(nextEvening(t('2026-12-31T20:00:00Z'))).toBe(t('2027-01-02T00:00:00Z'));
		expect(nextEvening(t('2026-10-14T15:00:00Z'), 5)).toBe(t('2026-10-19T23:00:00Z'));
	});
});

describe('phoneDue', () => {
	const evening = t('2026-10-14T23:00:00Z');
	const school = t('2026-10-14T15:00:00Z');

	it('shows on an open outside school hours but not during class', () => {
		expect(phoneDue(NO_MEMO, evening, 'open')).toBe(true);
		expect(phoneDue(NO_MEMO, school, 'open')).toBe(false);
	});

	it('shows after new grades at any hour, once a district day', () => {
		expect(phoneDue(NO_MEMO, school, 'grades')).toBe(true);
		const m = { ...NO_MEMO, shownDay: districtDay(school) };
		expect(phoneDue(m, evening, 'grades')).toBe(false);
		expect(phoneDue(m, t('2026-10-15T15:00:00Z'), 'grades')).toBe(true);
	});

	it('waits out a snooze and never comes back once turned off', () => {
		const snooze = nextEvening(school);
		expect(phoneDue({ ...NO_MEMO, snooze }, evening, 'open')).toBe(false);
		expect(phoneDue({ ...NO_MEMO, snooze }, snooze, 'open')).toBe(true);
		expect(phoneDue({ ...NO_MEMO, done: true }, evening, 'grades')).toBe(false);
	});
});

describe('missedDue', () => {
	it('shows once a district day, not while snoozed or turned off', () => {
		const now = t('2026-10-14T15:00:00Z');
		expect(missedDue(NO_MEMO, now)).toBe(true);
		expect(missedDue({ ...NO_MEMO, missedDay: '2026-10-14' }, now)).toBe(false);
		expect(missedDue({ ...NO_MEMO, snooze: now + 1 }, now)).toBe(false);
		expect(missedDue({ ...NO_MEMO, done: true }, now)).toBe(false);
	});
});
