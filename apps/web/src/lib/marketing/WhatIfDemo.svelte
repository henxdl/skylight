<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { cubicInOut, cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import Select from '$lib/components/Select.svelte';
	import { gradeColor, letter } from '$lib/color';
	import { CALCULUS, GOAL, QUIZ, RATES, UNIT_1, UNIT_2, WEIGHTS, type Work } from '$lib/marketing/sample';
	import { ms } from '$lib/motion';

	let {
		compact = false,
		phase = 'still',
		chart
	}: {
		compact?: boolean;
		phase?: 'still' | 'before' | 'landed';
		chart?: Snippet<[number | null]>;
	} = $props();

	type Item = { id: number; name: string; cat: number; earned: number; total: number; added: boolean };

	const CATS = [
		{ name: 'Major grades', weight: WEIGHTS.major },
		{ name: 'Minor grades', weight: WEIGHTS.minor }
	];

	const tint = (p: number | null | undefined): string => (compact ? 'var(--text)' : gradeColor(p));

	const toItem = (id: number, cat: number, w: Work): Item => ({ id, name: w.name, cat, earned: w.earned, total: w.possible, added: false });
	const START: Item[] = [toItem(1, 0, UNIT_1), toItem(2, 0, UNIT_2), toItem(3, 1, QUIZ), toItem(4, 1, RATES)];

	let items = $state<Item[]>(START.map((i) => ({ ...i })));
	const NEW = 2;
	const live = $derived(phase === 'before' ? items.filter((i) => i.id !== NEW) : items);
	let nextId = $state(100);
	let target = $state(GOAL.target);
	let solveCat = $state(0);
	let solvePts = $state(100);

	const totals = $derived(
		CATS.map((_, c) =>
			live
				.filter((i) => i.cat === c)
				.reduce((a, i) => ({ e: a.e + i.earned, t: a.t + i.total }), { e: 0, t: 0 })
		)
	);

	const catPct = $derived(totals.map((t) => (t.t > 0 ? (t.e / t.t) * 100 : null)));

	const overall = $derived.by(() => {
		let w = 0;
		let sum = 0;
		CATS.forEach((c, i) => {
			const p = catPct[i];
			if (p == null) return;
			w += c.weight;
			sum += c.weight * p;
		});
		return w > 0 ? sum / w : null;
	});

	// score needed on one more assignment in solveCat to land exactly on target
	const needed = $derived.by(() => {
		const pts = Math.max(1, solvePts);
		const here = totals[solveCat] ?? { e: 0, t: 0 };
		const wc = CATS[solveCat]?.weight ?? 0;
		if (!wc) return null;
		let w = wc;
		let other = 0;
		CATS.forEach((c, i) => {
			if (i === solveCat) return;
			const p = catPct[i];
			if (p == null) return;
			w += c.weight;
			other += c.weight * p;
		});
		const neededCat = (target * w - other) / wc; // required category pct, 0-100
		const earned = (neededCat / 100) * (here.t + pts) - here.e;
		return (earned / pts) * 100;
	});

	const shown = new Tween(untrack(() => overall) ?? 0, { easing: cubicOut });
	let held = false;
	$effect(() => {
		const before = phase === 'before';
		if (overall != null) shown.set(overall, before ? { duration: 0 } : held ? { delay: ms(300), duration: ms(1000) } : { duration: ms(600) });
		held = before;
	});
	const shownPct = $derived(overall == null ? null : shown.current);

	const changed = $derived(
		items.length !== START.length ||
			items.some((i, n) => i.earned !== START[n]?.earned || i.total !== START[n]?.total)
	);

	function addItem() {
		items = [
			...items,
			{ id: nextId, name: 'What-if assignment', cat: solveCat, earned: Math.round(solvePts * 0.9), total: solvePts, added: true }
		];
		nextId += 1;
	}
	const removeItem = (id: number) => (items = items.filter((i) => i.id !== id));
	const reset = () => (items = START.map((i) => ({ ...i })));

	const num = (v: string, max = 100000) => Math.min(max, Math.max(0, Number(v) || 0));
</script>

<div class="demo card" class:compact data-nosnippet>
	<div class="result">
		<div class="big">
			<span class="faint">Grade right now</span>
			<strong class="scoreval" aria-hidden="true" style:color={tint(shownPct)}>
				{shownPct == null ? '–' : shownPct.toFixed(1)}%
			</strong>
			<span class="lt" aria-hidden="true" style:color={tint(shownPct)}>{letter(overall)}</span>
			<span class="sr" aria-live="polite">
				{overall == null ? 'No grade yet' : `Grade ${overall.toFixed(1)}%, ${letter(overall)}`}
			</span>
		</div>
		{@render chart?.(shownPct)}
		<div class="track"><i style:width="{Math.max(0, Math.min(100, shownPct ?? 0))}%" style:background={tint(shownPct)}></i></div>
	</div>
	<div class="cols">
		<div class="left">
			<div class="lefthead">
				<h3>{CALCULUS.name} <span class="faint">· sample class</span></h3>
				<button class="linkbtn" type="button" onclick={reset} disabled={!changed}>Reset</button>
			</div>

			{#each CATS as cat, c (cat.name)}
				<div class="catblock">
					<div class="cathead">
						<span class="catname">{cat.name}</span>
						<span class="faint">{cat.weight}% of the grade</span>
						<strong class="num" style:color={tint(catPct[c])}>
							{catPct[c] == null ? '–' : catPct[c].toFixed(1)}
						</strong>
					</div>

					{#each live.filter((i) => i.cat === c) as item (item.id)}
						<div
							class="item"
							class:added={item.added}
							class:fresh={phase === 'landed' && item.id === NEW}
							in:slide={{ duration: ms(500), easing: cubicInOut }}
						>
							<span class="iname">{item.name}</span>
							<span class="fields">
								<input
									type="number"
									min="0"
									step="0.5"
									value={item.earned}
									aria-label="Points earned on {item.name}"
									oninput={(e) => (item.earned = num(e.currentTarget.value))}
								/>
								<span class="slash">/</span>
								<input
									type="number"
									min="1"
									step="1"
									value={item.total}
									aria-label="Points possible on {item.name}"
									oninput={(e) => (item.total = Math.max(1, num(e.currentTarget.value)))}
								/>
							</span>
							{#if item.added}
								<button class="drop" type="button" onclick={() => removeItem(item.id)} aria-label="Remove {item.name}">
									<Icon name="x" size={14} />
								</button>
							{:else}
								<span class="drop spacer" aria-hidden="true"></span>
							{/if}
						</div>
					{/each}
				</div>
			{/each}

			<button class="btn add" type="button" onclick={addItem}>
				<Icon name="plus" size={16} /> Add a what-if assignment
			</button>
		</div>

		<div class="summary">
			<div class="solver">
				<h4>What do I need?</h4>

				<label class="fieldrow" for="wid-target">
					<span>Finish the grading period at</span>
					<output class="outnum" for="wid-target">{target.toFixed(1)}</output>
				</label>
				<input id="wid-target" type="range" min="60" max="100" step="0.5" bind:value={target} />

				{#if !compact}
					<div class="pair">
						<label>
							<span class="faint">on one more</span>
							<Select
								value={String(solveCat)}
								options={CATS.map((cat, c) => ({ value: String(c), label: cat.name }))}
								label="Category for the next assignment"
								onchange={(v) => (solveCat = Number(v))}
							/>
						</label>
						<label>
							<span class="faint">worth</span>
							<input
								type="number"
								min="1"
								step="1"
								value={solvePts}
								aria-label="Points the next assignment is worth"
								oninput={(e) => (solvePts = Math.max(1, num(e.currentTarget.value, 1000)))}
							/>
						</label>
					</div>
				{/if}

				<p class="verdict" aria-live="polite">
					{#if needed == null}
						Pick a category to solve for.
					{:else if needed <= 0}
						<strong class="ok">Already there.</strong> Even a zero on it leaves you at or above {target.toFixed(1)}.
					{:else if needed > 100}
						<strong class="hard">Out of reach on one assignment.</strong> You'd need
						{needed.toFixed(1)}%, or {(needed / 100 * solvePts).toFixed(1)} of {solvePts} points.
					{:else}
						You need <strong class="ok">{needed.toFixed(1)}%</strong>, or
						{(needed / 100 * solvePts).toFixed(1)} out of {solvePts} points{compact ? ' on the next major test' : ''}.
					{/if}
				</p>
			</div>

			{#if !compact}
				<p class="fineprint">
					Every number here was worked out in your browser. The real what-if calculator works the
					same way: nothing you type is sent anywhere.
				</p>
			{/if}
		</div>
	</div>
</div>

<style>
	.demo {
		position: relative;
		isolation: isolate;
		padding: 0;
	}
	.result {
		padding: 22px 22px 18px;
		display: grid;
		gap: 14px;
		border-bottom: 1px solid var(--border);
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
	}
	.left {
		padding: 20px 22px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
	}
	.summary {
		padding: 20px 22px;
		border-left: 1px solid var(--border);
		border-radius: 0 0 var(--radius) 0;
		background: var(--surface-2);
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}

	.lefthead {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}
	.lefthead h3 {
		font-size: var(--fs-base);
		margin: 0;
	}

	.catblock {
		display: grid;
		gap: 5px;
	}
	.cathead {
		display: flex;
		align-items: baseline;
		gap: 9px;
		padding-bottom: 3px;
	}
	.catname {
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.cathead .faint {
		font-size: var(--fs-sm);
	}
	.cathead strong {
		margin-left: auto;
		font-size: var(--fs-base);
		font-weight: 700;
	}

	.item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		border-radius: var(--radius-sm);
		transition: background-color 0.2s ease;
	}
	.item:hover {
		background: var(--surface-2);
	}
	.item.added {
		border: 1px dashed var(--border);
		padding: 4px 7px;
	}
	/* lights up when the new grade lands, then fades */
	.item.fresh { animation: fresh 1.4s 0.3s ease-out backwards; }
	@keyframes fresh {
		from { background: color-mix(in srgb, var(--good) 22%, transparent); }
	}
	.iname {
		font-size: var(--fs-sm);
		color: var(--text-2);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.fields {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.fields input {
		width: 58px;
		padding: 4px 6px;
		text-align: right;
		font-size: var(--fs-sm);
		font-variant-numeric: tabular-nums;
		border-radius: var(--radius-sm);
	}
	.slash {
		color: var(--text-3);
		font-size: var(--fs-sm);
	}
	.drop {
		width: 24px;
		height: 24px;
		display: grid;
		place-items: center;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text-3);
		cursor: pointer;
	}
	.drop:hover {
		color: var(--bad);
		background: var(--surface);
	}
	.drop.spacer {
		cursor: default;
	}
	.add {
		align-self: start;
		font-size: var(--fs-sm);
		padding: 7px 13px;
	}

	.big {
		display: flex;
		align-items: baseline;
		gap: 10px;
		flex-wrap: wrap;
	}
	.big .faint {
		font-size: var(--fs-sm);
		width: 100%;
	}
	.big strong {
		font-size: var(--fs-hero);
		font-weight: 700;
		letter-spacing: -0.045em;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.lt {
		font-size: clamp(1.25rem, 3vw, 1.75rem);
		font-weight: 700;
	}
	.track {
		height: 8px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		overflow: hidden;
	}
	.track i {
		display: block;
		height: 100%;
		border-radius: 999px;
		transition: width 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.solver {
		display: grid;
		gap: 9px;
	}
	.solver h4 {
		margin: 0;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.fieldrow {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		font-size: var(--fs-sm);
		color: var(--text-2);
	}
	.outnum {
		font-size: var(--fs-md);
		font-weight: 700;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	input[type='range'] {
		width: 100%;
		accent-color: var(--accent);
	}
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
		gap: 8px;
	}
	.pair label {
		display: grid;
		gap: 3px;
		font-size: var(--fs-sm);
		min-width: 0;
	}
	.pair :global(.dd) {
		font-size: var(--fs-sm);
		padding: 6px 8px;
		border-radius: var(--radius-sm);
	}
	.pair input {
		font-size: var(--fs-sm);
		padding: 6px 8px;
		border-radius: var(--radius-sm);
	}
	.verdict {
		margin: 2px 0 0;
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-2);
		min-height: 2.6em;
	}
	.verdict .ok {
		color: var(--good);
	}
	.compact .verdict .ok { color: var(--text); }
	.compact .item.fresh { animation-name: fresh-mono; }
	@keyframes fresh-mono {
		from { background: color-mix(in srgb, var(--text) 12%, transparent); }
	}
	.verdict .hard {
		color: var(--warn);
	}

	.fineprint {
		margin: auto 0 0;
		padding-top: 12px;
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-3);
	}

	.compact .cols { grid-template-columns: 1fr; }
	.compact .result { grid-template-columns: minmax(0, 1fr) minmax(0, 42%); align-items: end; padding: 18px 22px 16px; gap: 10px; }
	.compact .track { grid-column: 1 / -1; }
	.compact .left { padding-block: 16px; gap: 10px; }
	.compact .summary {
		padding-block: 14px;
		border-left: 0;
		border-top: 1px solid var(--border);
		border-radius: 0 0 var(--radius) var(--radius);
	}
	.compact .big strong { font-size: var(--fs-2xl); }
	.compact .item { padding-block: 2px; }
	.compact .verdict { min-height: 0; }

	@media (max-width: 860px) {
		.cols {
			grid-template-columns: 1fr;
		}
		.summary {
			border-left: 0;
			border-radius: 0 0 var(--radius) var(--radius);
			border-top: 1px solid var(--border);
		}
	}
</style>
