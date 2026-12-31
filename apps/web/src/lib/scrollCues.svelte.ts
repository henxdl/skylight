// top and bottom scroll cues for an element that scrolls on its own, the top one only once scrolled
export function scrollCues(el: () => HTMLElement | null): { past: boolean; more: boolean } {
	const s = $state({ past: false, more: false });
	$effect(() => {
		const node = el();
		if (!node) return;
		const check = () => {
			s.past = node.scrollTop > 16;
			s.more = node.scrollHeight > node.clientHeight + 1 && node.scrollTop + node.clientHeight < node.scrollHeight - 1;
		};
		check();
		node.addEventListener('scroll', check, { passive: true });
		// rows rising in overhang the bottom until their animation ends, which fires nothing else
		node.addEventListener('animationend', check);
		// content arriving (the report loading, a reply opening) changes the height without any scroll
		const ro = new ResizeObserver(check);
		ro.observe(node);
		const mo = new MutationObserver(check);
		mo.observe(node, { childList: true, subtree: true });
		return () => {
			node.removeEventListener('scroll', check);
			node.removeEventListener('animationend', check);
			ro.disconnect();
			mo.disconnect();
		};
	});
	return s;
}
