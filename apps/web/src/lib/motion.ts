import { cubicOut } from 'svelte/easing';
import { crossfade } from 'svelte/transition';

export const reducedMotion = (): boolean =>
	typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const ms = (n: number): number => (reducedMotion() ? 0 : n);

export const [sendCourse, receiveCourse] = crossfade({
	duration: (d) => ms(Math.sqrt(d) * 32),
	easing: cubicOut,
	fallback: (_node, _params) => ({ duration: ms(160), easing: cubicOut, css: (t: number) => `opacity: ${t}` })
});

export const courseKey = (part: 'name' | 'grade', id: string): string => `course-${part}-${id}`;
