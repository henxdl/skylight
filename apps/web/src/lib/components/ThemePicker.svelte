<script lang="ts">
	import { slide } from 'svelte/transition';
	import Toggle from '$lib/components/Toggle.svelte';
	import { CLIPS, dopamine, lockDopamine, pickClip } from '$lib/dopamine.svelte';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { app } from '$lib/state.svelte';
	import { readTheme } from '$lib/theme';
	import { THEMES, type Theme } from '$lib/themes';

	let { onpick, fade = false }: { onpick?: (t: Theme) => void; fade?: boolean } = $props();

	// with fade the list scrolls inside its own box (the tour card) and gets edge cues
	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => (fade ? scroller : null));

	let current = $state<Theme>('dark');
	$effect(() => {
		current = readTheme();
	});

	const GROUPS = [
		{ id: 'top', label: null },
		{ id: 'dark', label: 'More dark' },
		{ id: 'light', label: 'More light' }
	] as const;
	const ORDER = GROUPS.flatMap((g) => THEMES.filter((t) => t.group === g.id).map((t) => t.id));
	const CLIP_IDS = CLIPS.map((c) => c.id);
	const tabTheme = $derived(ORDER.includes(current) ? current : ORDER[0]);
	const tabClip = $derived(CLIP_IDS.includes(dopamine.clip) ? dopamine.clip : CLIP_IDS[0]);

	function pick(t: Theme) {
		current = t;
		app.setTheme(t);
		onpick?.(t);
	}

	function rove<T extends string>(e: KeyboardEvent, ids: readonly T[], at: T, go: (id: T) => void) {
		const i = Math.max(0, ids.indexOf(at));
		const n = ids.length;
		const k = e.key;
		const to = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
		if (to < 0) return;
		e.preventDefault();
		const id = ids[to]!;
		go(id);
		(e.currentTarget as HTMLElement).closest('[role="radiogroup"]')?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();
	}
</script>

<div class="wrap">
	{#if fade}<i class="fade top" class:on={cues.past} aria-hidden="true"></i>{/if}
	<div class="themes" class:scroll={fade} role="radiogroup" aria-label="Theme" bind:this={scroller}>
		{#each GROUPS as g (g.id)}
			{#if g.label}<p class="gl">{g.label}</p>{/if}
			<div class="grid">
				{#each THEMES.filter((t) => t.group === g.id) as t (t.id)}
					<button
						class="th"
						class:on={current === t.id}
						type="button"
						role="radio"
						aria-checked={current === t.id}
						tabindex={t.id === tabTheme ? 0 : -1}
						data-id={t.id}
						onclick={() => pick(t.id)}
						onkeydown={(e) => rove(e, ORDER, current, pick)}
					>
						<span class="pv" style:background={t.swatch[0]} aria-hidden="true">
							<i style:background={t.swatch[1]}></i>
							<b style:background={t.swatch[1]}></b>
						</span>
						<span class="nm">{t.label}</span>
					</button>
				{/each}
			</div>
		{/each}
	</div>
	{#if fade}<i class="fade bottom" class:on={cues.more} aria-hidden="true"></i>{/if}
</div>
<!-- only once the word has been typed; the tour card keeps just the themes -->
{#if dopamine.on && !fade}
	<div class="dop" transition:slide={{ duration: ms(280) }}>
		<!-- off also locks it, so this row leaves with it -->
		<Toggle label="Dopamine mode" checked={dopamine.on} onchange={(v) => !v && lockDopamine()} />
		<div class="clips" role="radiogroup" aria-label="Background video">
			{#each CLIPS as c (c.id)}
				<button
					class="clip"
					class:on={dopamine.clip === c.id}
					type="button"
					role="radio"
					aria-checked={dopamine.clip === c.id}
					tabindex={c.id === tabClip ? 0 : -1}
					data-id={c.id}
					onclick={() => pickClip(c.id)}
					onkeydown={(e) => rove(e, CLIP_IDS, dopamine.clip, pickClip)}>{c.label}</button
				>
			{/each}
		</div>
	</div>
{/if}

<style>
	.wrap { position: relative; }
	.themes { display: flex; flex-direction: column; gap: 8px; }
	/* padding keeps the focus ring and selected outline from clipping, none below so the list runs right to the fade */
	.themes.scroll { max-height: min(46vh, 360px); overflow-y: auto; padding: 2px 2px 0; overscroll-behavior: contain; }
	/* scoped here, a global .fade would collide with the other components' */
	.fade {
		position: absolute;
		left: 0;
		right: 0;
		height: 32px;
		opacity: 0;
		transition: opacity 0.2s ease;
		pointer-events: none;
	}
	.fade.top { top: 0; background: linear-gradient(to top, color-mix(in srgb, var(--surface) 0%, transparent), var(--surface)); }
	.fade.bottom { bottom: 0; background: linear-gradient(to bottom, color-mix(in srgb, var(--surface) 0%, transparent), var(--surface)); }
	.fade.on { opacity: 1; }
	.gl { margin: 6px 0 0; font-size: var(--fs-sm); letter-spacing: var(--ls-sm); font-weight: 600; color: var(--text-3); }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
	.th {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 6px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--surface-2);
		cursor: pointer;
		text-align: left;
		transition:
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.th:hover { border-color: var(--text-3); }
	.th:active { transform: scale(0.97); }
	.th.on { border-color: var(--text); box-shadow: 0 0 0 1px var(--text); }
	.th:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	/* mini page: a bar and a line in the theme's own text colour on its own background */
	.pv {
		position: relative;
		display: block;
		height: 34px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
	}
	.pv i, .pv b { position: absolute; left: 8px; height: 4px; border-radius: 2px; }
	.pv i { top: 9px; width: 55%; }
	.pv b { top: 19px; width: 30%; opacity: 0.45; }
	.nm { font-size: var(--fs-sm); font-weight: 600; padding: 0 2px 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

	/* padding not margin, slide can't animate a margin so it would jump at the end */
	.dop { padding-top: 16px; }
	.clips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
	.clip {
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		font-size: var(--fs-sm);
		font-weight: 600;
		cursor: pointer;
		transition:
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.clip:hover { border-color: var(--text-3); }
	.clip:active { transform: scale(0.97); }
	.clip.on { border-color: var(--text); box-shadow: 0 0 0 1px var(--text); }
	.clip:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }

	@media (max-width: 420px) {
		.grid { grid-template-columns: repeat(3, 1fr); }
	}
</style>
