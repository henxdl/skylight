import { haptic } from './haptics';

export const TOAST_MS = 2500;
export const ERROR_TOAST_MS = 6000;

export interface Toast {
	id: number;
	text: string;
	kind: 'ok' | 'warn' | 'error';
	life: number;
	action?: { label: string; run: () => void };
}

export interface ToastOpts {
	action?: { label: string; run: () => void };
	life?: number;
}

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let left = 0;
let since = 0;

export const toast = $state<{ current: Toast | null; paused: boolean; offset: number }>({ current: null, paused: false, offset: 0 });

function arm(ms: number): void {
	clearTimeout(timer);
	left = ms;
	since = performance.now();
	timer = setTimeout(() => (toast.current = null), ms);
}

export const toastLeft = (): number => (toast.paused ? left : Math.max(0, left - (performance.now() - since)));

// reuses the live id because Toast.svelte keys its entrance off it
export function closeToast(): void {
	clearTimeout(timer);
	toast.current = null;
	toast.paused = false;
}

export function showToast(text: string, kind: Toast['kind'] = 'ok', opts: ToastOpts = {}): void {
	haptic(kind === 'ok' ? 'tap' : 'warn');
	const life = opts.life ?? (kind === 'error' ? ERROR_TOAST_MS : TOAST_MS);
	toast.current = {
		id: toast.current ? toast.current.id : ++seq,
		text,
		kind,
		life,
		...(opts.action ? { action: opts.action } : {})
	};
	if (!toast.paused) return arm(life);
	clearTimeout(timer);
	left = life;
}

export function pauseToast(): void {
	if (!toast.current || toast.paused) return;
	clearTimeout(timer);
	left = toastLeft();
	toast.paused = true;
}

export function resumeToast(): void {
	if (!toast.paused) return;
	toast.paused = false;
	if (toast.current) arm(Math.max(left, 1500));
}
