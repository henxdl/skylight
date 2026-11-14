// one Escape closes only the topmost popup, not every one stacked under it
const stack: Array<() => void> = [];
const traps: HTMLElement[] = [];
let bound = false;

const FOCUSABLE =
	'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function onTab(e: KeyboardEvent): void {
	const el = traps.at(-1);
	if (!el) return;
	const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.getClientRects().length > 0 && !n.closest('[inert]'));
	const first = items[0];
	const last = items.at(-1);
	const at = document.activeElement;
	if (!first || !last) {
		e.preventDefault();
		el.focus();
	} else if (!el.contains(at)) {
		e.preventDefault();
		first.focus();
	} else if (e.shiftKey && (at === first || at === el)) {
		e.preventDefault();
		last.focus();
	} else if (!e.shiftKey && at === last) {
		e.preventDefault();
		first.focus();
	}
}

function onKey(e: KeyboardEvent): void {
	if (e.defaultPrevented) return;
	if (e.key === 'Tab') return onTab(e);
	if (e.key !== 'Escape') return;
	const top = stack.at(-1);
	if (!top) return;
	e.preventDefault();
	top();
}

function bind(): void {
	if (bound || typeof window === 'undefined') return;
	window.addEventListener('keydown', onKey);
	bound = true;
}

export function layer(close: () => void): () => void {
	bind();
	const fn = (): void => close();
	stack.push(fn);
	return () => {
		const i = stack.lastIndexOf(fn);
		if (i >= 0) stack.splice(i, 1);
	};
}

export function trap(el: HTMLElement): () => void {
	bind();
	traps.push(el);
	return () => {
		const i = traps.lastIndexOf(el);
		if (i >= 0) traps.splice(i, 1);
	};
}

export const layerCount = (): number => stack.length;
