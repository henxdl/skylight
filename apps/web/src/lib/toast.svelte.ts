export const TOAST_MS = 2500;

export interface Toast {
	id: number;
	text: string;
}

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export const toast = $state<{ current: Toast | null }>({ current: null });

// reuses the live id because Toast.svelte keys its entrance off it
export function showToast(text: string): void {
	clearTimeout(timer);
	toast.current = { id: toast.current ? toast.current.id : ++seq, text };
	timer = setTimeout(() => (toast.current = null), TOAST_MS);
}
