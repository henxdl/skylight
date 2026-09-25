// top and bottom scroll cues for a page that scrolls with the window, the top one only once scrolled
export function scrollCues(): { past: boolean; more: boolean } {
	const s = $state({ past: false, more: false });
	$effect(() => {
		const check = () => {
			const doc = document.documentElement;
			s.past = window.scrollY > 16;
			const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 1;
			s.more = doc.scrollHeight > window.innerHeight + 1 && !atBottom;
		};
		check();
		window.addEventListener('scroll', check, { passive: true });
		window.addEventListener('resize', check);
		const ro = new ResizeObserver(check);
		ro.observe(document.body);
		return () => {
			window.removeEventListener('scroll', check);
			window.removeEventListener('resize', check);
			ro.disconnect();
		};
	});
	return s;
}
