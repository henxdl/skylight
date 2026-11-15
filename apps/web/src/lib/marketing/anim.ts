// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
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

export const parallax: Action<HTMLElement, { distance?: number } | undefined> = (node, params) => {
	if (still()) return;
	let dead = false;
	let revert: (() => void) | null = null;

	void loadMotion().then((m) => {
		if (dead || !m) return;
		try {
			const ctx = m.gsap.context(() => {
				m.gsap.to(node, {
					y: params?.distance ?? -70,
					ease: 'none',
					scrollTrigger: { trigger: node, start: 'top bottom', end: 'bottom top', scrub: 0.6 }
				});
			}, node);
			revert = () => ctx.revert();
		} catch {
			/* leave it where it is */
		}
	});

	return {
		destroy() {
			dead = true;
			revert?.();
		}
	};
};

export const magnetic: Action<HTMLElement, { strength?: number } | undefined> = (node, params) => {
	if (still() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
	const strength = params?.strength ?? 0.32;
	let dead = false;
	let cleanup: (() => void) | null = null;

	void loadMotion().then((m) => {
		if (dead || !m) return;
		const xTo = m.gsap.quickTo(node, 'x', { duration: 0.45, ease: 'power3.out' });
		const yTo = m.gsap.quickTo(node, 'y', { duration: 0.45, ease: 'power3.out' });
		const move = (e: PointerEvent) => {
			const r = node.getBoundingClientRect();
			xTo((e.clientX - (r.left + r.width / 2)) * strength);
			yTo((e.clientY - (r.top + r.height / 2)) * strength);
		};
		const reset = () => {
			xTo(0);
			yTo(0);
		};
		node.addEventListener('pointermove', move);
		node.addEventListener('pointerleave', reset);
		cleanup = () => {
			node.removeEventListener('pointermove', move);
			node.removeEventListener('pointerleave', reset);
			m.gsap.set(node, { clearProps: 'transform' });
		};
	});

	return {
		destroy() {
			dead = true;
			cleanup?.();
		}
	};
};

export const tilt: Action<HTMLElement, { max?: number } | undefined> = (node, params) => {
	if (still() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
	const max = params?.max ?? 5;
	let dead = false;
	let cleanup: (() => void) | null = null;

	void loadMotion().then((m) => {
		if (dead || !m) return;
		const rx = m.gsap.quickTo(node, 'rotationX', { duration: 0.6, ease: 'power3.out' });
		const ry = m.gsap.quickTo(node, 'rotationY', { duration: 0.6, ease: 'power3.out' });
		m.gsap.set(node, { transformPerspective: 1100, transformStyle: 'preserve-3d' });
		const move = (e: PointerEvent) => {
			const r = node.getBoundingClientRect();
			ry(((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * max);
			rx(((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * -max);
		};
		const reset = () => {
			rx(0);
			ry(0);
		};
		node.addEventListener('pointermove', move);
		node.addEventListener('pointerleave', reset);
		cleanup = () => {
			node.removeEventListener('pointermove', move);
			node.removeEventListener('pointerleave', reset);
			m.gsap.set(node, { clearProps: 'transform' });
		};
	});

	return {
		destroy() {
			dead = true;
			cleanup?.();
		}
	};
};
