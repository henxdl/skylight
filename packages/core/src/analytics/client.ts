// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { msBucket } from './buckets.js';

// client events become fixed counters here, anything that doesn't parse is refused, so nothing typed gets stored

export interface Counter {
	event: string;
	detail: string;
	n: number;
}

export interface ClientCtx {
	phone: boolean;
	// from the session, never from the request body
	tier: 1 | 2 | null;
}

export const ROUTE_ID = /^\/[\w\-/()[\].]{0,80}$/;

export const FUNNEL_STEPS = [
	'signup-submit',
	'signup-ok',
	'signup-ok-sample',
	'first-grades',
	'sample',
	'login-ok',
	'login-ok-retry',
	'login-gave-up'
] as const;
const STEPS: ReadonlySet<string> = new Set(FUNNEL_STEPS);

// qr-redeemed is only counted by the redeem handler, so a browser can't inflate it
export const PHONE_STEPS = ['prompt-shown', 'qr-shown', 'qr-redeemed', 'installed', 'push-on'] as const;
export type PhoneStep = (typeof PHONE_STEPS)[number];
const PHONE: ReadonlySet<string> = new Set(PHONE_STEPS.filter((k) => k !== 'qr-redeemed'));

export const POPUPS = ['whatsnew', 'notify', 'install', 'dopamine', 'feedback'] as const;
const POPUP: ReadonlySet<string> = new Set(POPUPS);
const OUTCOMES: ReadonlySet<string> = new Set(['act', 'dismiss', 'never']);
const PERMS: ReadonlySet<string> = new Set(['granted', 'denied', 'default']);
const DISPLAYS: ReadonlySet<string> = new Set(['pwa', 'tab']);
const PERIOD = /^(NW[1-4]|S[12]|SE[12]|FIN)$/;
const INT = /^\d{1,10}$/;

const one = (event: string, detail: string): Counter[] => [{ event, detail, n: 1 }];

function splitMs(detail: string): [string, number] | null {
	const i = detail.lastIndexOf(':');
	const ms = detail.slice(i + 1);
	return i > 0 && INT.test(ms) ? [detail.slice(0, i), Number(ms)] : null;
}

export function parseClient(type: string, detail: string, ctx: ClientCtx): Counter[] | null {
	const p = detail.split(':');
	switch (type) {
		case 'ctx': {
			if (p.length !== 2 || !DISPLAYS.has(p[0]!)) return null;
			const mode = ctx.tier ? `t${ctx.tier}` : p[1] === 'sample' ? 'sample' : 'out';
			return one('active', `${p[0]}:${ctx.phone ? 'phone' : 'desktop'}:${mode}`);
		}
		case 'funnel': {
			if (p[0] === 'first-grades' && p.length === 2 && INT.test(p[1]!))
				return [...one('funnel', 'first-grades'), ...one('first-grades', msBucket('first', Number(p[1])))];
			return p.length === 1 && STEPS.has(detail) && detail !== 'first-grades' ? one('funnel', detail) : null;
		}
		case 'dwell': {
			const r = splitMs(detail);
			return r && ROUTE_ID.test(r[0]) ? one('dwell', `${r[0]}:${msBucket('dwell', r[1])}`) : null;
		}
		case 'course': {
			if (detail === 'plain') return one('course-open', 'plain');
			return p.length === 2 && p[0] === 'alert' && PERIOD.test(p[1]!) ? one('course-open', detail) : null;
		}
		case 'push': {
			if (p.length !== 2) return null;
			if (p[0] === 'perm' && PERMS.has(p[1]!)) return one('push-perm', p[1]!);
			if (p[0] === 'click') return one('push-open', INT.test(p[1]!) ? msBucket('open', Number(p[1])) : 'unknown');
			return null;
		}
		case 'phone':
			return PHONE.has(detail) ? one('phone', detail) : null;
		case 'popup':
			return p.length === 2 && POPUP.has(p[0]!) && OUTCOMES.has(p[1]!) ? one('popup', detail) : null;
	}
	return null;
}

const APP_SEGS: ReadonlySet<string> = new Set(['', 'grades', 'gpa', 'attendance', 'activity', 'courses', 'settings', 'admin', 'login', 'signup', 'reset', 'guest', 'inbox', 'schedule']);
const SITE_SEGS: ReadonlySet<string> = new Set(['about', 'faq', 'features', 'how-it-works', 'privacy', 'security', 'terms']);

// a client error's pathname folds into a known top-level page, so a typed url can't become a counter
export function errorRoute(path: string): string {
	const m = /^\/app(?:$|\/([^/]*))/.exec(path);
	if (m) return APP_SEGS.has(m[1] ?? '') ? `/app${m[1] ? `/${m[1]}` : ''}` : 'other';
	const seg = path.split('/')[1] ?? '';
	if (seg === '') return '/';
	return SITE_SEGS.has(seg) ? `/${seg}` : APP_SEGS.has(seg) ? `/app/${seg}` : 'other';
}
