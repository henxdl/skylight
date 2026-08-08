export const reducedMotion = (): boolean =>
	typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const ms = (n: number): number => (reducedMotion() ? 0 : n);
