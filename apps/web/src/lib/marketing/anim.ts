// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// gsap is bundled not cdn (csp is script-src 'self'), dynamic-imported so the /app bundle stays clean
import type { Action } from 'svelte/action';
import { reducedMotion } from '$lib/motion';

// the site honours the os setting even though the app defaults to full motion
const still = (): boolean =>
	reducedMotion() ||
	(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);

const onScreen = (el: Element): boolean => {
	const r = el.getBoundingClientRect();
	return r.bottom > 0 && r.top < innerHeight;
};

async function importMotion() {
	const [core, plugin] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
	core.gsap.registerPlugin(plugin.ScrollTrigger);
	return { gsap: core.gsap, ScrollTrigger: plugin.ScrollTrigger };
}

export type Motion = Awaited<ReturnType<typeof importMotion>>;

let cached: Promise<Motion | null> | null = null;

export function loadMotion(): Promise<Motion | null> {
	if (still()) return Promise.resolve(null);
	cached ??= importMotion().catch(() => null);
	return cached;
}

export type RiseParams = {
	y?: number;
	delay?: number;
	start?: string;
	stagger?: number;
	children?: boolean;
	x?: number;
	scale?: number;
	blur?: number;
};

// hides synchronously on mount so there's no flash of the finished state, un-hides if gsap never loads
// ssr already painted what's on screen at hydrate, hiding it would flash and delay lcp
export const rise: Action<HTMLElement, RiseParams | undefined> = (node, params) => {
	if (still() || onScreen(node)) return;
	const p: RiseParams = params ?? {};
	const targets = (): Element[] => (p.children ? Array.from(node.children) : [node]);

	for (const el of targets()) (el as HTMLElement).style.opacity = '0';

	let dead = false;
	let revert: (() => void) | null = null;

	void loadMotion().then((m) => {
		const show = () => {
			for (const el of targets()) (el as HTMLElement).style.opacity = '';
		};
		if (dead) return;
		if (!m) return show();
		try {
			const ctx = m.gsap.context(() => {
				m.gsap.fromTo(
					targets(),
					{
						opacity: 0,
						y: p.y ?? 22,
						x: p.x ?? 0,
						scale: p.scale ?? 1,
						filter: p.blur ? `blur(${p.blur}px)` : 'none'
					},
					{
						opacity: 1,
						y: 0,
						x: 0,
						scale: 1,
						filter: 'none',
						duration: p.blur ? 1 : 0.75,
						delay: p.delay ?? 0,
						ease: 'power2.out',
						stagger: p.stagger ?? (p.children ? 0.08 : 0),
						clearProps: 'transform,opacity,filter',
						scrollTrigger: { trigger: node, start: p.start ?? 'top 88%', once: true }
					}
				);
			}, node);
			revert = () => ctx.revert();
		} catch {
			show();
		}
	});

	return {
		destroy() {
			dead = true;
			revert?.();
		}
	};
};
