<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// table of contents built from the h2s inside root, sidebar on wide screens, chip bar on phones
	import { reducedMotion } from '$lib/motion';

	interface Item {
		id: string;
		label: string;
	}

	let { root }: { root?: HTMLElement | undefined } = $props();

	let items = $state<Item[]>([]);
	let cur = $state('');
	let nav = $state<HTMLElement>();

	const slug = (s: string): string =>
		s
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '');

	$effect(() => {
		if (!root) return;
		const hs = Array.from(root.querySelectorAll('h2'));
		const seen = new Set<string>();
		items = hs.map((h) => {
			const label = h.textContent?.trim() ?? '';
			let id = h.id || slug(label);
			while (seen.has(id)) id += '-2';
			seen.add(id);
			h.id = id;
			return { id, label };
		});
		cur = hs[0]?.id ?? '';

		// the heading band is near the top, the current section is the last heading that has passed it
		const pick = () => {
			let at = hs[0]?.id ?? '';
			for (const h of hs) if (h.getBoundingClientRect().top <= 150) at = h.id;
			cur = at;
		};
		const io = new IntersectionObserver(pick, { rootMargin: '-140px 0px -70% 0px' });
		for (const h of hs) io.observe(h);
		pick();
		return () => io.disconnect();
	});

	// keeps the active chip visible in the phone bar
	$effect(() => {
		if (!nav || !cur) return;
		const a = nav.querySelector<HTMLElement>('a[aria-current="true"]');
		if (!a) return;
		nav.scrollTo({
			left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2,
			behavior: reducedMotion() ? 'auto' : 'smooth'
		});
	});
</script>

{#if items.length}
	<nav bind:this={nav} aria-label="On this page">
		<ul>
			{#each items as it (it.id)}
				<li>
					<a
						href="#{it.id}"
						class:on={cur === it.id}
						aria-current={cur === it.id ? 'true' : undefined}
						onclick={() => (cur = it.id)}>{it.label}</a
					>
				</li>
			{/each}
		</ul>
	</nav>
{/if}

<style>
	nav {
		position: sticky;
		top: 62px;
		z-index: 5;
		margin: 0 -16px;
		padding: 10px 16px;
		overflow-x: auto;
		scrollbar-width: none;
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		backdrop-filter: blur(14px);
		border-bottom: 1px solid var(--border);
	}
	nav::-webkit-scrollbar { display: none; }
	ul { display: flex; gap: 8px; margin: 0; padding: 0; list-style: none; width: max-content; }
	a {
		display: block;
		padding: 7px 13px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-2);
		font-size: 0.85rem;
		white-space: nowrap;
		transition:
			background 0.2s ease,
			color 0.2s ease,
			border-color 0.2s ease;
	}
	a:hover { color: var(--text); border-color: var(--text-3); }
	a.on { background: var(--text); border-color: var(--text); color: var(--bg); }
	a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	@media (min-width: 900px) {
		nav {
			top: 92px;
			align-self: start;
			margin: 0;
			padding: 0;
			overflow: visible;
			background: none;
			backdrop-filter: none;
			border: 0;
		}
		ul { flex-direction: column; gap: 2px; width: auto; border-left: 1px solid var(--border); }
		a {
			padding: 6px 0 6px 14px;
			margin-left: -1px;
			border: 0;
			border-left: 2px solid transparent;
			border-radius: 0;
			background: none;
			white-space: normal;
			font-size: 0.88rem;
		}
		a.on { background: none; color: var(--text); border-left-color: var(--accent); }
	}
	@media (prefers-reduced-motion: reduce) {
		a { transition: none; }
	}
</style>
