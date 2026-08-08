export const TOAST_MS = 2500;

export interface Toast {
	id: number;
	text: string;
}

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export const toast = $state<{ current: Toast | null }>({ current: null });

// a new toast replaces whatever is showing and restarts the timeout
export function showToast(text: string): void {
	clearTimeout(timer);
	toast.current = { id: ++seq, text };
	timer = setTimeout(() => (toast.current = null), TOAST_MS);
}
