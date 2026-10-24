<script lang="ts">
	// ring and dot cursor, only on hover-capable fine pointers, nothing in the DOM otherwise
	import { onMount } from 'svelte';
	import { ms, reducedMotion } from '$lib/motion';

	const LERP = 0.18; // fraction of the gap the ring closes per frame
	const HOLD_MS = 90; // pressed state stays this long so a fast click is still readable
	// buttons that act like clicks, not text entry
	const NON_TEXT = 'button,submit,reset,checkbox,radio,range,file,color,image'
		.split(',')
		.map((t) => `[type='${t}']`)
		.join(',');
	const TEXT = `input:not(${NON_TEXT}),textarea,[contenteditable=''],[contenteditable='true']`;
	const CLICK =
		"a[href],button,summary,select,label,[role='button'],[role='switch'],[role='tab'],[role='option'],[role='menuitem'],input[type='checkbox'],input[type='radio'],input[type='range']";

	let on = $state(false);
	let mode = $state<'idle' | 'click' | 'text'>('idle');
	let off = $state(false); // disabled control under the pointer
	let gone = $state(true); // pointer outside the window, or not moved yet
	// neutral surfaces invert via difference, coloured ones get a plain black or white cursor
	let tone = $state<'diff' | 'light' | 'dark'>('diff');

	let dot = $state<HTMLElement>();
	let ring = $state<HTMLElement>();
	let dpop = $state<HTMLElement>();
	let rpop = $state<HTMLElement>();
	let rip = $state<HTMLElement>();
	let rwrap = $state<HTMLElement>();

	// lifts the node to body so mix-blend-mode blends against the page, not a layout ancestor group
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const NEUTRAL = 28; // max(r,g,b) - min(r,g,b) of 255 below this counts as grey, so dim tinted themes stay neutral
	const OPAQUE = 0.5; // backgrounds fainter than this are looked through
	const BLACK_ABOVE = 0.179; // WCAG luminance where black text beats white

	// per-property durations matching transition-property below, colours fade faster than size
	const dur = (d: number): string =>
		`${[d, d, d, d, 120, d, 120].map((v) => `${ms(v)}ms`).join(', ')}`;

	let cv: CanvasRenderingContext2D | null | undefined;

	// rgb 0..255 + alpha from a computed colour, null when it can't be read
	function parseColor(v: string): [number, number, number, number] | null {
		const n = v
			.match(/-?\d*\.?\d+(?:e-?\d+)?%?/g)
			?.map((t) => parseFloat(t) / (t.endsWith('%') ? 100 : 1));
		if (v.startsWith('rgb') && n && n.length >= 3) return [n[0]!, n[1]!, n[2]!, n[3] ?? 1];
		if (v.startsWith('color(srgb') && n && n.length >= 3)
			return [n[0]! * 255, n[1]! * 255, n[2]! * 255, n[3] ?? 1];
		// lab, oklab, oklch etc: let a canvas convert it to srgb
		cv ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
		if (!cv) return null;
		cv.clearRect(0, 0, 1, 1);
		cv.fillStyle = '#000';
		cv.fillStyle = v;
		cv.fillRect(0, 0, 1, 1);
		const d = cv.getImageData(0, 0, 1, 1).data;
		return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
	}

	const lin = (c: number): number => {
		const s = Math.min(1, Math.max(0, c / 255));
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};

	// first opaque-ish background up the tree decides, nothing found means the page's neutral base
	function toneAt(t: Element | null): 'diff' | 'light' | 'dark' {
		for (let el = t; el; el = el.parentElement) {
			const c = parseColor(getComputedStyle(el).backgroundColor);
			if (!c || c[3] < OPAQUE) continue;
			const [r, g, b] = c;
			if (Math.max(r, g, b) - Math.min(r, g, b) < NEUTRAL) return 'diff';
			return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > BLACK_ABOVE ? 'dark' : 'light';
		}
		return 'diff';
	}

	onMount(() => {
		if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
		on = true;
		const root = document.documentElement;
		root.classList.add('skylight-cursor');

		let x = 0;
		let y = 0;
		let rx = 0;
		let ry = 0;
		let raf = 0;
		let last: Element | null = null;

		const place = (el: HTMLElement | undefined, px: number, py: number) => {
			if (el) el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
		};

		const frame = () => {
			raf = 0;
			const k = reducedMotion() ? 1 : LERP;
			rx += (x - rx) * k;
			ry += (y - ry) * k;
			if (Math.abs(x - rx) < 0.3 && Math.abs(y - ry) < 0.3) {
				rx = x;
				ry = y;
			} else raf = requestAnimationFrame(frame);
			place(ring, rx, ry);
		};

		const sense = (t: Element | null) => {
			if (t === last) return;
			last = t;
			tone = toneAt(t);
			if (!t) {
				mode = 'idle';
				off = false;
				return;
			}
			off = !!t.closest(":disabled,[aria-disabled='true']");
			mode = t.closest(TEXT)
				? 'text'
				: t.closest(CLICK) || getComputedStyle(t).cursor === 'pointer'
					? 'click'
					: 'idle';
		};

		const move = (e: PointerEvent) => {
			if (e.pointerType === 'touch') return;
			if (gone) {
				// first move after entering, so the ring doesn't fly in from the old spot
				rx = e.clientX;
				ry = e.clientY;
				gone = false;
			}
			x = e.clientX;
			y = e.clientY;
			place(dot, x, y);
			raf ||= requestAnimationFrame(frame);
			sense(e.target instanceof Element ? e.target : null);
		};
		let t0 = 0;
		let timer = 0;
		let held: Animation[] = [];
		const ease = 'cubic-bezier(0.22, 1.2, 0.36, 1)';
		const out = 'cubic-bezier(0.16, 1, 0.3, 1)';

		const settle = () => {
			clearTimeout(timer);
			for (const a of held) a.cancel();
			held = [];
		};
		const press = (e: PointerEvent) => {
			if (e.button !== 0 || e.pointerType === 'touch') return;
			settle();
			t0 = performance.now();
			const calm = reducedMotion();
			const f = { duration: calm ? 0 : HOLD_MS, easing: ease, fill: 'forwards' } as const;
			if (ring && rpop && dpop) {
				held = [
					rpop.animate({ scale: ['1', calm ? '0.9' : '0.7'] }, f),
					dpop.animate({ scale: ['1', calm ? '0.9' : '1.3 0.7'] }, f)
				];
			}
		};
		const rebound = () => {
			if (!rpop || !dpop) return;
			const calm = reducedMotion();
			if (!calm) {
				rpop.animate(
					{ scale: ['0.7', '1.15', '1'], offset: [0, 0.45, 1] },
					{ duration: 420, easing: ease }
				);
				dpop.animate(
					{ scale: ['1.3 0.7', '0.8 1.25', '1.05 0.95', '1'], offset: [0, 0.35, 0.7, 1] },
					{ duration: 380, easing: ease }
				);
				if (rip && rwrap) {
					rwrap.style.transform = `translate3d(${x}px, ${y}px, 0)`;
					rip.getAnimations().forEach((a) => a.cancel()); // restart, don't queue
					rip.animate(
						{ scale: [1, 2.2], opacity: [0.5, 0] },
						{ duration: 450, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' }
					);
				}
			}
			for (const a of held) a.cancel();
			held = [];
		};
		const release = () => {
			if (!held.length) return;
			clearTimeout(timer);
			const wait = Math.max(0, HOLD_MS - (performance.now() - t0));
			timer = window.setTimeout(rebound, wait);
		};
		const leave = () => {
			gone = true;
			settle();
		};

		addEventListener('pointermove', move, { passive: true });
		addEventListener('pointerdown', press, { passive: true });
		addEventListener('pointerup', release, { passive: true });
		addEventListener('pointercancel', release, { passive: true });
		document.documentElement.addEventListener('mouseleave', leave);
		addEventListener('blur', leave);

		return () => {
			cancelAnimationFrame(raf);
			settle();
			root.classList.remove('skylight-cursor');
			removeEventListener('pointermove', move);
			removeEventListener('pointerdown', press);
			removeEventListener('pointerup', release);
			removeEventListener('pointercancel', release);
			document.documentElement.removeEventListener('mouseleave', leave);
			removeEventListener('blur', leave);
		};
	});
</script>

{#if on}
	<div
		class="cur dot"
		class:gone
		class:solid={tone !== 'diff'}
		class:dk={tone === 'dark'}
		bind:this={dot}
		aria-hidden="true"
		use:portal
	>
		<b bind:this={dpop}>
			<i
				class:click={mode === 'click'}
				class:text={mode === 'text'}
				style:transition-duration={dur(160)}
			></i>
		</b>
	</div>
	<div
		class="cur ring"
		class:gone
		class:solid={tone !== 'diff'}
		class:dk={tone === 'dark'}
		bind:this={ring}
		aria-hidden="true"
		use:portal
	>
		<b bind:this={rpop}>
			<i
				class:click={mode === 'click'}
				class:text={mode === 'text'}
				class:off
				style:transition-duration={dur(220)}
			></i>
		</b>
	</div>
	<div
		class="cur"
		class:solid={tone !== 'diff'}
		class:dk={tone === 'dark'}
		bind:this={rwrap}
		aria-hidden="true"
		use:portal
	>
		<u bind:this={rip}></u>
	</div>
{/if}

<style>
	:global(html.skylight-cursor),
	:global(html.skylight-cursor *) {
		cursor: none !important;
	}
	.cur {
		position: fixed;
		top: 0;
		left: 0;
		z-index: 1000; /* above popups (80), the auth shell (100) and toast (110) */
		pointer-events: none;
		will-change: transform;
		transition: opacity 0.15s ease;
		--cur: #fff;
		mix-blend-mode: difference; /* white vs page: black on light, white on dark, splits per pixel on an edge */
	}
	/* coloured surface: difference would give a complementary colour, so draw plain black or white */
	.cur.solid {
		mix-blend-mode: normal;
	}
	.cur.solid.dk {
		--cur: #000;
	}
	/* zero-size so the pop scales pivot on the pointer, not a corner of the 30px box */
	b {
		display: block;
		width: 0;
		height: 0;
	}
	.cur.gone {
		opacity: 0;
	}
	i {
		display: block;
		/* translate property, not transform, so it applies outside scale and the centre stays put when swelling */
		translate: -50% -50%;
		transition-property:
			width, height, opacity, scale, background-color, border-width, border-color;
		transition-timing-function: cubic-bezier(0.22, 1.2, 0.36, 1);
	}
	.dot i {
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: var(--cur);
	}
	.dot i.click {
		scale: 0.5;
	}
	.dot i.text {
		opacity: 0;
	}
	.ring i {
		width: 30px;
		height: 30px;
		box-sizing: border-box;
		border: 1.5px solid var(--cur);
		border-radius: 999px;
	}
	.ring i.click {
		scale: 1.5;
	}
	/* i-beam: thin tall bar instead of a circle */
	.ring i.text {
		width: 2px;
		height: 22px;
		border-width: 0;
		background: var(--cur);
	}
	.ring i.off {
		opacity: 0.35;
	}
	u {
		display: block;
		width: 30px;
		height: 30px;
		box-sizing: border-box;
		border: 1.5px solid var(--cur);
		border-radius: 999px;
		translate: -50% -50%;
		opacity: 0; /* only visible while the ripple animation runs */
	}
</style>
