import { cubicOut } from 'svelte/easing';
import { crossfade } from 'svelte/transition';

export const reducedMotion = (): boolean => false;

export const ms = (n: number): number => n;

export const [sendCourse, receiveCourse] = crossfade({
	duration: (d) => ms(Math.sqrt(d) * 32),
	easing: cubicOut,
	fallback: (_node, _params) => ({ duration: ms(160), easing: cubicOut, css: (t: number) => `opacity: ${t}` })
});

export const courseKey = (part: 'name' | 'grade', id: string): string => `course-${part}-${id}`;
