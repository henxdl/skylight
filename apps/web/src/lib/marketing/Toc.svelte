<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// sticky table of contents, side list on desktop and a chip bar on phones, highlights the section in view
	import { onMount } from 'svelte';
	import { reducedMotion } from '$lib/motion';

	let {
		sections,
		label = 'On this page'
	}: { sections: { id: string; label: string }[]; label?: string } = $props();

	let active = $state('');
	let bar: HTMLElement | undefined = $state();

	function go(e: MouseEvent, id: string) {
		const el = document.getElementById(id);
		if (!el) return;
		e.preventDefault();
		el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
		active = id;
		try {
			history.replaceState(null, '', `#${id}`);
		} catch {
			/* sandboxed frame, the scroll still happened */
		}
		(e.currentTarget as HTMLElement).blur();
	}

	// keeps the active chip visible in the phone bar without scrolling the page itself
	$effect(() => {
		const b = bar;
		if (!b || !active) return;
		const a = b.querySelector<HTMLElement>('a[aria-current="true"]');
		if (!a || b.scrollWidth <= b.clientWidth) return;
		b.scrollTo({
			left: a.offsetLeft - (b.clientWidth - a.offsetWidth) / 2,
			behavior: reducedMotion() ? 'auto' : 'smooth'
		});
	});

	onMount(() => {
		const els = sections.map((s) => document.getElementById(s.id)).filter((e) => e != null);
		if (!els.length) return;
		// room under the sticky header and the phone chip bar, so a section counts once its heading clears them
		for (const el of els) el.style.scrollMarginTop = '128px';
		active = els[0]!.id;
		const seen = new Set<string>();
		const io = new IntersectionObserver(
			(es) => {
				for (const e of es) {
					if (e.isIntersecting) seen.add(e.target.id);
					else seen.delete(e.target.id);
				}
				// first heading still inside the band wins, otherwise keep whatever was active
				const hit = els.find((el) => seen.has(el.id));
				if (hit) active = hit.id;
			},
			{ rootMargin: '-120px 0px -55% 0px' }
		);
		for (const el of els) io.observe(el);
		return () => io.disconnect();
	});
</script>

<nav class="toc" aria-label={label}>
	<p class="cap">{label}</p>
	<ol bind:this={bar}>
		{#each sections as s (s.id)}
			<li>
				<a
					href={`#${s.id}`}
					aria-current={active === s.id ? 'true' : undefined}
					onclick={(e) => go(e, s.id)}>{s.label}</a
				>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.toc {
		position: sticky;
		top: 76px;
		align-self: start;
		z-index: 5;
	}
	.cap {
		font-size: var(--fs-xs);
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-3);
		margin-bottom: 10px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	a {
		position: relative;
		display: block;
		padding: 7px 12px;
		border-radius: 8px;
		font-size: var(--fs-sm);
		color: var(--text-3);
		transition:
			color 0.2s ease,
			background-color 0.2s ease;
	}
	/* bar inside the padding, grows from the middle like the nav underline */
	a::before {
		content: '';
		position: absolute;
		left: 0;
		top: 8px;
		bottom: 8px;
		width: 2px;
		border-radius: 2px;
		background: var(--text);
		transform: scaleY(0);
		transition: transform 0.25s cubic-bezier(0.3, 1.3, 0.5, 1);
	}
	a:hover,
	a:focus-visible {
		color: var(--text);
	}
	a[aria-current='true'] {
		color: var(--text);
		background: var(--surface);
	}
	a[aria-current='true']::before,
	a:hover::before,
	a:focus-visible::before {
		transform: scaleY(1);
	}
	a:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 1px;
	}

	@media (max-width: 899px) {
		.toc {
			top: 62px;
			margin: 0 -16px 20px;
			padding: 10px 16px;
			background: color-mix(in srgb, var(--bg) 82%, transparent);
			backdrop-filter: blur(14px);
			border-bottom: 1px solid var(--border);
		}
		.cap {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		ol {
			flex-direction: row;
			gap: 8px;
			overflow-x: auto;
			scrollbar-width: none;
		}
		ol::-webkit-scrollbar {
			display: none;
		}
		a {
			white-space: nowrap;
			padding: 7px 14px;
			border: 1px solid var(--border);
			border-radius: 999px;
		}
		a::before {
			display: none;
		}
		a[aria-current='true'] {
			border-color: var(--text-3);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		a,
		a::before {
			transition: none;
		}
	}
</style>
