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

export const toast = $state<{ current: Toast | null }>({ current: null });

// reuses the live id because Toast.svelte keys its entrance off it
export function closeToast(): void {
	clearTimeout(timer);
	toast.current = null;
}

export function showToast(text: string, kind: Toast['kind'] = 'ok', opts: ToastOpts = {}): void {
	clearTimeout(timer);
	haptic(kind === 'ok' ? 'tap' : 'warn');
	const life = opts.life ?? (kind === 'error' ? ERROR_TOAST_MS : TOAST_MS);
	toast.current = {
		id: toast.current ? toast.current.id : ++seq,
		text,
		kind,
		life,
		...(opts.action ? { action: opts.action } : {})
	};
	timer = setTimeout(() => (toast.current = null), life);
}
