// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// tab switch concepts, dev compares them via ?tabanim=, prod always plays DEFAULT_TAB_ANIM
export type TabAnimId = 'a' | 'b' | 'c' | 'd' | 'e';

export interface TabMove {
	dir: -1 | 1;
	w: number;
	h: number;
	narrow: boolean;
	from: { x: number; o: number };
}

export interface Track {
	kf: Keyframe[];
	ms: number;
	ease: string;
	delay?: number;
}

export interface TabAnim {
	label: string;
	in: (m: TabMove) => Track[];
	out: (m: TabMove) => Track[];
	sync?: boolean;
	stretch?: boolean;
}

const KEY = 'skylight:tabanim';
const QUINT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const QUART = 'cubic-bezier(0.25, 1, 0.5, 1)';
const EMPH = 'cubic-bezier(0.2, 0, 0, 1)';
const BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const SHEET = 'cubic-bezier(0.34, 1.2, 0.64, 1)';
// SHEET played backwards, so leaving lifts a hair before it drops, the opening's overshoot in reverse
export const SHEET_AWAY = 'cubic-bezier(0.36, 0, 0.66, -0.2)';
export const SHEET_MS = 360;
const IN = 'cubic-bezier(0.4, 0, 1, 1)';
const DRIFT = 'cubic-bezier(0.3, 1.15, 0.45, 1)';

const tx = (x: number): string => `translateX(${x}px)`;
const fade = (from: number, to: number, ms: number, ease = 'ease-out', delay = 0): Track => ({
	kf: [{ opacity: from }, { opacity: to }],
	ms,
	ease,
	delay
});
const inset = (dir: -1 | 1, p: number): string =>
	dir < 0 ? `inset(0 0 0 ${p}%)` : `inset(0 ${p}% 0 0)`;
const slideBy = (w: number, narrow: boolean): number => (narrow ? w * 0.2 : 48);

export const TAB_ANIMS: Record<TabAnimId, TabAnim> = {
	a: {
		label: 'Slide',
		in: ({ dir, w, narrow }) => [
			{
				kf: [
					{ transform: `${tx(-dir * slideBy(w, narrow) * 2)} scale(0.97)` },
					{ transform: `${tx(0)} scale(1)` }
				],
				ms: 320,
				ease: DRIFT
			},
			fade(0, 1, 180)
		],
		out: ({ dir, w, narrow, from }) => [
			{
				kf: [
					{ transform: `${tx(from.x)} scale(1)` },
					{ transform: `${tx(from.x + dir * slideBy(w, narrow) * 1.4)} scale(0.95)` }
				],
				ms: 260,
				ease: QUINT
			},
			fade(from.o, 0, 160)
		]
	},
	b: {
		label: 'Shared axis',
		in: ({ dir }) => [
			{ kf: [{ transform: tx(-dir * 24) }, { transform: tx(0) }], ms: 200, ease: EMPH },
			fade(0, 1, 150, 'ease-out', 30)
		],
		out: ({ dir, from }) => [
			{
				kf: [
					{ transform: `${tx(from.x)} scale(1)` },
					{ transform: `${tx(from.x + dir * 24)} scale(0.99)` }
				],
				ms: 200,
				ease: EMPH
			},
			fade(from.o, 0, 90, IN)
		]
	},
	c: {
		label: 'Lift',
		in: ({ narrow }) => [
			{
				kf: [
					{ transform: 'translateY(10px) scale(0.98)' },
					{ transform: 'translateY(0) scale(1)' }
				],
				ms: 240,
				ease: BACK
			},
			fade(0, 1, 140),
			// blur repaints the whole page every frame, too heavy for phones
			...(narrow
				? []
				: [{ kf: [{ filter: 'blur(4px)' }, { filter: 'blur(0)' }], ms: 160, ease: 'ease-out' }])
		],
		out: ({ from }) => [
			{
				kf: [
					{ transform: `${tx(from.x)} translateY(0)` },
					{ transform: `${tx(from.x)} translateY(-6px)` }
				],
				ms: 160,
				ease: QUART
			},
			fade(from.o, 0, 100, IN)
		]
	},
	d: {
		label: 'Wipe',
		sync: true,
		in: ({ dir }) => [
			{
				kf: [
					{ clipPath: inset(dir, 100), opacity: 1 },
					{ clipPath: inset(dir, 0), opacity: 1 }
				],
				ms: 240,
				ease: QUART
			}
		],
		out: ({ dir, from }) => [
			{
				kf: [{ clipPath: inset(-dir as -1 | 1, 0) }, { clipPath: inset(-dir as -1 | 1, 100) }],
				ms: 240,
				ease: QUART
			},
			fade(from.o, from.o * 0.5, 240, QUART)
		]
	},
	e: {
		label: 'Pill',
		stretch: true,
		in: () => [fade(0, 1, 120)],
		out: ({ from }) => [fade(from.o, 0, 80, IN)]
	}
};

export const DEFAULT_TAB_ANIM: TabAnimId = 'a';

export const SHEET_OPEN: TabAnim = {
	label: 'Sheet open',
	in: ({ h }) => [
		{
			kf: [
				{ transform: `translateY(${h}px)`, opacity: 1 },
				{ transform: 'translateY(0)', opacity: 1 }
			],
			ms: SHEET_MS,
			ease: SHEET
		}
	],
	out: ({ from }) => [
		{
			kf: [
				{ transform: `${tx(from.x)} scale(1)`, opacity: from.o },
				{ transform: `${tx(from.x)} scale(0.96)`, opacity: from.o * 0.5 }
			],
			ms: 360,
			ease: QUINT
		}
	]
};

export const SHEET_CLOSE: TabAnim = {
	label: 'Sheet close',
	in: () => [
		{
			kf: [
				{ transform: 'scale(0.97)', opacity: 0.5 },
				{ transform: 'scale(1)', opacity: 1 }
			],
			ms: 240,
			ease: QUINT
		}
	],
	out: ({ h, from }) => [
		{
			kf: [
				{ transform: `${tx(from.x)} translateY(0)` },
				{ transform: `${tx(from.x)} translateY(${h}px)` }
			],
			ms: SHEET_MS,
			ease: SHEET_AWAY
		}
	]
};

const isId = (v: string | null): v is TabAnimId => v != null && Object.hasOwn(TAB_ANIMS, v);

export function setTabAnim(id: TabAnimId): TabAnimId {
	try {
		sessionStorage.setItem(KEY, id);
	} catch {
		/* blocked, the pick still holds until a reload */
	}
	return id;
}

export function pickTabAnim(q: string | null): TabAnimId {
	if (!import.meta.env.DEV) return DEFAULT_TAB_ANIM;
	if (isId(q)) return setTabAnim(q);
	try {
		const v = sessionStorage.getItem(KEY);
		return isId(v) ? v : DEFAULT_TAB_ANIM;
	} catch {
		return DEFAULT_TAB_ANIM;
	}
}
