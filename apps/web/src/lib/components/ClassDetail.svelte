<script lang="ts">
	// courseId is a prop, not read from page.params, so the sheet can stay open over any page
	import CountUp from '$lib/components/CountUp.svelte';
	import GradeChart from '$lib/components/GradeChart.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import PeriodSelect from '$lib/components/PeriodSelect.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { gradeColor, letter } from '$lib/color';
	import { app } from '$lib/state.svelte';
	import { trackFeature } from '$lib/analytics';
	import { coursePeriod, fmtDate, fmtPct, fmtPts, isNineWeeks, periodLabel, periodView, prettyCourse } from '$lib/derive';
	import { neededScore, round, type SnapshotAssignment } from '@skylight/core';

	let {
		courseId,
		highlightIds = null,
		embedded = false
	}: {
		courseId: string;
		highlightIds?: readonly string[] | null;
		embedded?: boolean;
	} = $props();
	const highlightSet = $derived(highlightIds?.length ? new Set(highlightIds) : null);

	// scroll to the row too, it can be well below the fold; delayed so it doesn't fight the sheet's slide-in
	$effect(() => {
		const ids = highlightSet;
		if (!ids?.size) return;
		const t = setTimeout(() => {
			for (const id of ids) {
				const row = document.querySelector(`tr[data-assignment-id="${CSS.escape(id)}"]`);
				if (row) {
					row.scrollIntoView({ behavior: 'smooth', block: 'center' });
					break;
				}
			}
		}, 350);
		return () => clearTimeout(t);
	});

	const course = $derived(app.snapshot?.courses.find((c) => c.id === courseId));
	const period = $derived(app.period);
	const editable = $derived(isNineWeeks(period));
	const source = $derived(course?.periods[period]);

	const wi = $derived(course ? (app.whatIf[course.id]?.[period] ?? null) : null);
	const view = $derived(course ? periodView(course, period, app.whatIf[course.id]) : null);
	const base = $derived(course ? periodView(course, period, {}) : null);
	const dirty = $derived(course ? app.hasWhatIf(course.id) : false);
	const delta = $derived(view?.percent != null && base?.percent != null ? view.percent - base.percent : null);

	type Row = { item: SnapshotAssignment; original: SnapshotAssignment | null; deleted: boolean; edited: boolean };
	const rows = $derived.by<Row[]>(() => {
		if (!source) return [];
		const out: Row[] = source.assignments.map((orig) => {
			const e = wi?.edits?.[orig.id];
			return {
				original: orig,
				item: { ...orig, ...(e?.earned !== undefined ? { earned: e.earned } : {}), ...(e?.possible !== undefined ? { possible: e.possible } : {}) },
				deleted: !!wi?.deleted?.includes(orig.id),
				edited: !!e
			};
		});
		for (const a of wi?.added ?? []) out.push({ item: a, original: null, deleted: false, edited: true });
		return out;
	});
	const roItems = $derived(!editable && view ? view.items : []);

	// semester has no weight table of its own, borrows the order from the nine-weeks under it
	const wTable = $derived(source?.weights ?? Object.values(course?.periods ?? {}).find((p) => p.weights?.length)?.weights ?? []);
	type Group<T> = { category: string; weight: number | null; percent: number | null; items: T[] };
	function groupByCategory<T>(items: readonly T[], cat: (t: T) => string, due: (t: T) => string | null): Group<T>[] {
		const weightOf = new Map(wTable.map((w) => [w.category, w.weight]));
		const stats = new Map((view?.term?.categories ?? []).map((c) => [c.category, c]));
		const buckets = new Map<string, T[]>();
		for (const it of items) {
			const list = buckets.get(cat(it));
			if (list) list.push(it);
			else buckets.set(cat(it), [it]);
		}
		// undated (hypothetical) items sort as newest so an added row lands at the top of its group
		const newestFirst = (a: T, b: T) => (due(b) ?? '9999').localeCompare(due(a) ?? '9999');
		return [...buckets]
			.map(([category, list]) => ({
				category,
				weight: weightOf.get(category) ?? null,
				percent: stats.get(category)?.percent ?? null,
				items: [...list].sort(newestFirst)
			}))
			.sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1) || a.category.localeCompare(b.category));
	}
	const rowGroups = $derived(groupByCategory(rows, (r) => r.item.category, (r) => r.item.dueDate));
	const roGroups = $derived(groupByCategory(roItems, (a) => a.category, (a) => a.dueDate));
	const plural = (n: number) => `${n} assignment${n === 1 ? '' : 's'}`;

	// nobody's gradebook goes this high, so a stray extra zero can't wreck the grade
	const MAX_POINTS = 10_000;
	function num(e: Event): number | null {
		const v = (e.currentTarget as HTMLInputElement).value.trim();
		if (v === '') return null;
		const n = Number(v);
		return Number.isFinite(n) && n >= 0 && n <= MAX_POINTS ? n : null;
	}
	const pctOf = (a: SnapshotAssignment) => (a.earned != null && a.possible ? (a.earned / a.possible) * 100 : null);

	// mobile edits a percent directly, possible stays put (100 if ungraded) and only earned moves
	let whatIfMode = $state(false);
	$effect(() => {
		void courseId;
		void period;
		whatIfMode = false;
	});
	function onPctInput(e: Event, itemId: string, possible: number) {
		if (!course) return;
		const v = (e.currentTarget as HTMLInputElement).value.trim();
		if (v === '') {
			app.editScore(course.id, period, itemId, 'earned', null);
			return;
		}
		const p = Number(v);
		if (!Number.isFinite(p) || p < 0) return;
		app.editScore(course.id, period, itemId, 'earned', round((p / 100) * possible, 4));
	}

	const categories = $derived(source?.weights?.map((w) => w.category) ?? [...new Set(source?.assignments.map((a) => a.category) ?? [])]);
	let newName = $state('Hypothetical');
	let newCat = $state('');
	let newEarned = $state<number | null>(null);
	let newPossible = $state<number | null>(100);
	const catValue = $derived(newCat);
	function add() {
		if (!course || newEarned == null || !newPossible || !catValue) return;
		app.addHypothetical(course.id, period, { name: newName || 'Hypothetical', category: catValue, dueDate: null, earned: newEarned, possible: newPossible });
		newEarned = null;
	}

	let target = $state(90);
	let needCat = $state('');
	let needPossible = $state(100);
	const needCatValue = $derived(needCat);
	$effect(() => {
		if (!categories.includes(newCat)) newCat = categories[0] ?? '';
		if (!categories.includes(needCat)) needCat = categories[0] ?? '';
	});
	const need = $derived(
		view && editable && needCatValue && needPossible > 0
			? neededScore(view.items, source?.weights ?? null, { category: needCatValue, possible: needPossible, target })
			: null
	);

	const empty = $derived(!!view && view.percent == null && view.items.length === 0);
	const emptyMsg = $derived.by(() => {
		const label = periodLabel(period);
		if (!editable) return `${label} fills in once the nine weeks under it are graded.`;
		if (source) return 'Scores land here as your teacher enters them.';
		return 'Skyward has no gradebook for this class in that term yet.';
	});
</script>

<svelte:head><title>{course ? prettyCourse(course.name) : 'Course'} · Skylight</title></svelte:head>

{#if !course || !view}
	<p class="muted">Course not found. <a class="link" href="/app">Back to dashboard</a></p>
{:else}
	<header class:embedded>
		<div class="identity">
			{#if !embedded}<a class="back" href="/app"><Icon name="arrow" size={15} />Classes</a>{/if}
			<div class="titlerow">
				<h1>
					{prettyCourse(course.name)}
				</h1>
			</div>
			<p class="muted sub">{[coursePeriod(app.snapshot!, course) ? `Period ${coursePeriod(app.snapshot!, course)}` : '', course.teacher, course.schedule].filter(Boolean).join(' · ')}</p>
		</div>
		<PeriodSelect />
	</header>

	{#if empty}
		<div class="card blank">
			<h2>No grades in {periodLabel(period)} yet.</h2>
			<p class="muted">{emptyMsg}</p>
		</div>
	{:else}
		<div class="top stagger desktop-only">
			<div class="card score">
				<strong style:color={gradeColor(view.percent)}>{letter(view.percent)}</strong>
				<span class="num grade" style:color={gradeColor(view.percent)}>
					<CountUp value={view.percent} decimals={2} suffix="%" />
				</span>
				{#if dirty && delta != null && Math.abs(delta) >= 0.005}
					<span class="delta num" class:up={delta > 0}>{delta > 0 ? '+' : ''}{delta.toFixed(2)} vs. actual</span>
				{/if}
				<span class="faint small">{periodLabel(period)}</span>
			</div>

			<div class="card chart">
				{#if view.history.length || base?.history.length}
					<GradeChart points={view.history} baseline={dirty ? base?.history : null} />
				{:else}
					<p class="muted">{editable ? 'No graded assignments yet.' : 'Select a nine-weeks period to see the grade over time.'}</p>
				{/if}
			</div>

			<div class="card summary">
				<h2>Summary</h2>
				{#if view.term}
					<table>
						<thead><tr><th>Category</th><th class="r">Points</th><th class="r">Grade</th><th class="r">Counts</th></tr></thead>
						<tbody>
							{#each view.term.categories as c (c.category)}
								<tr>
									<td>{c.category}</td>
									<td class="r num">{c.percent == null ? '–' : `${fmtPts(c.earned)} / ${fmtPts(c.possible)}`}</td>
									<td class="r num">{fmtPct(c.percent)}</td>
									<td class="r num">{c.adjustedWeight == null ? '–' : `${round(c.adjustedWeight, 1)}%`}</td>
								</tr>
							{/each}
							<tr class="total"><td>Total</td><td></td><td class="r num">{fmtPct(view.percent, 2)}</td><td class="r num">100%</td></tr>
						</tbody>
					</table>
					{#if view.term.unweightedCategories.length}
						<p class="faint small">Not in the weight table, ignored: {view.term.unweightedCategories.join(', ')}</p>
					{/if}
				{:else}
					<p class="muted">{periodLabel(period)} is the average of its nine-weeks grades.</p>
				{/if}
			</div>
		</div>

		<div class="card desktop-only">
			<div class="ahead">
				<h2>Assignments</h2>
				{#if dirty}<button class="btn" onclick={() => app.resetWhatIf(course.id)}><Icon name="reset" size={16} />Reset what-if</button>{/if}
			</div>

			{#if editable}
				<p class="faint small hint">Edit any score to see how it would change your grade. Nothing here is sent to Skyward or saved.</p>
				<table>
					<thead><tr><th>Assignment</th><th>Due</th><th class="r">Score</th><th class="r">%</th><th></th></tr></thead>
					{#each rowGroups as g (g.category)}
					<tbody class="group">
						<tr class="grp">
							<th scope="rowgroup" colspan="3">
								<span class="gname">{g.category}</span>
								<span class="gmeta faint">{[g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ')}</span>
							</th>
							<td class="r num gpct" style:color={gradeColor(g.percent)}>{fmtPct(g.percent)}</td>
							<td></td>
						</tr>
						{#each g.items as r (r.item.id)}
							<tr data-assignment-id={r.original?.id} class:deleted={r.deleted} class:edited={r.edited} class:nocount={r.item.noCount} class:highlight={!!r.original && highlightSet?.has(r.original.id)}>
								<td>{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.noCount}<em class="tag" title="Your teacher marked this No Count, so it is not part of your grade.">no count</em>{/if}</td>
								<td class="muted num">{fmtDate(r.item.dueDate)}</td>
								<td class="r score-cell">
									<input class="mini num" type="number" min="0" step="any" aria-label="Points earned" placeholder="–"
										value={r.item.earned ?? ''} disabled={r.deleted || !r.original || r.item.noCount}
										oninput={(e) => { if (r.original) app.editScore(course.id, period, r.item.id, 'earned', num(e)); }} />
									<span class="faint">/</span>
									<input class="mini num" type="number" min="0" step="any" aria-label="Points possible" placeholder="–"
										value={r.item.possible ?? ''} disabled={r.deleted || !r.original || r.item.noCount}
										oninput={(e) => { if (r.original) app.editScore(course.id, period, r.item.id, 'possible', num(e)); }} />
								</td>
								<td class="r num" style:color={gradeColor(pctOf(r.item))}>{fmtPct(pctOf(r.item))}</td>
								<td class="r acts">
									{#if r.original}
										<button class="ico" title={r.deleted ? 'Restore' : 'Exclude from grade'} aria-label={r.deleted ? 'Restore' : 'Exclude from grade'} onclick={() => app.toggleDelete(course.id, period, r.item.id)}>
											<Icon name={r.deleted ? 'plus' : 'x'} size={16} />
										</button>
										{#if r.edited}<button class="ico" title="Revert to actual" aria-label="Revert to actual" onclick={() => app.revertEdit(course.id, period, r.item.id)}><Icon name="reset" size={16} /></button>{/if}
									{:else}
										<button class="ico" title="Remove" aria-label="Remove" onclick={() => app.removeHypothetical(course.id, period, r.item.id)}><Icon name="x" size={16} /></button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
					{/each}
				</table>
				{#if rows.length === 0}<p class="muted">No assignments in this period.</p>{/if}
			{:else}
				<table>
					<thead><tr><th>Assignment</th><th>Due</th><th class="r">Score</th><th class="r">%</th></tr></thead>
					{#each roGroups as g (g.category)}
					<tbody class="group">
						<tr class="grp">
							<th scope="rowgroup" colspan="3">
								<span class="gname">{g.category}</span>
								<span class="gmeta faint">{[g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ')}</span>
							</th>
							<td class="r num gpct" style:color={gradeColor(g.percent)}>{fmtPct(g.percent)}</td>
						</tr>
						{#each g.items as a (a.id)}
							<tr data-assignment-id={a.id} class:nocount={a.noCount} class:highlight={highlightSet?.has(a.id)}>
								<td>{a.name}{#if a.noCount}<em class="tag" title="Your teacher marked this No Count, so it is not part of your grade.">no count</em>{/if}</td><td class="muted num">{fmtDate(a.dueDate)}</td>
								<td class="r num">{fmtPts(a.earned)} / {fmtPts(a.possible)}</td>
								<td class="r num" style:color={gradeColor(pctOf(a))}>{fmtPct(pctOf(a))}</td>
							</tr>
						{/each}
					</tbody>
					{/each}
				</table>
				<p class="faint small hint">Pick a nine-weeks period above to edit scores and run what-ifs.</p>
			{/if}
		</div>

		{#if editable}
			<div class="card tools desktop-only">
				<details class="tool">
					<summary><h2>What do I need?</h2></summary>
					<div class="row">
						<label>Target %<input type="number" min="0" max="200" step="0.1" bind:value={target} oninput={() => trackFeature('solver')} /></label>
						<label>On a new
							<select bind:value={needCat}>{#each categories as c (c)}<option value={c}>{c}</option>{/each}</select>
						</label>
						<label>Out of<input type="number" min="1" step="1" bind:value={needPossible} oninput={() => trackFeature('solver')} /></label>
					</div>
					{#if need}
						<p class="result">
							{#if need.status === 'already-met'}
								You'd stay at or above {target}% even with a zero.
							{:else if need.status === 'reachable'}
								You need at least <strong class="num">{need.earned} / {needPossible}</strong> ({round((need.earned / needPossible) * 100, 1)}%).
							{:else}
								{target}% isn't reachable with a single {needPossible}-point {needCatValue} assignment.
							{/if}
						</p>
					{/if}
				</details>
				<details class="tool">
					<summary><h2>Add a hypothetical</h2></summary>
					<div class="row">
						<label>Name<input type="text" bind:value={newName} /></label>
						<label>Category
							<select bind:value={newCat}>{#each categories as c (c)}<option value={c}>{c}</option>{/each}</select>
						</label>
						<label>Score<input type="number" min="0" step="any" bind:value={newEarned} /></label>
						<label>Out of<input type="number" min="1" step="any" bind:value={newPossible} /></label>
						<button class="btn" onclick={add} disabled={newEarned == null || !newPossible}><Icon name="plus" size={16} />Add</button>
					</div>
				</details>
			</div>
		{/if}

		<!-- mobile: percent-only cards instead of the dense table, summary below the assignments -->
		<div class="mobile-only mstack stagger">
			<div class="mheadline">
				<strong class="num" style:color={gradeColor(view.percent)}>{letter(view.percent)}</strong>
				<span class="num mpct" style:color={gradeColor(view.percent)}
					><CountUp value={view.percent} decimals={1} suffix="%" /></span
				>
				{#if dirty && delta != null && Math.abs(delta) >= 0.005}
					<span class="num mdelta" class:up={delta > 0}>{delta > 0 ? '+' : ''}{delta.toFixed(1)} vs. actual</span
					>
				{/if}
			</div>

			{#if editable}
				<div class="card mwhatif">
					<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />
				</div>
				{#if dirty}
					<div class="card mhypo">
						<span class="muted small">Hypothetical grade</span>
						<div class="mhyporow">
							<span class="num" style:color={gradeColor(view.percent)}>{letter(view.percent)} · {fmtPct(view.percent)}</span>
							<button class="btn" type="button" onclick={() => app.resetWhatIf(course.id)}>Reset</button>
						</div>
					</div>
				{/if}
			{/if}

			{#if editable}
				{#each rowGroups as g (g.category)}
					<div class="mgroup">
						<div class="mgrouphead">
							<span class="gname">{g.category}</span>
							<span class="gmeta faint">{[g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ')}</span>
						</div>
						<div class="mitems">
							{#each g.items as r (r.item.id)}
								{@const pct = pctOf(r.item)}
								<div
									class="card mitem"
									data-assignment-id={r.original?.id}
									class:deleted={r.deleted}
									class:highlight={!!r.original && highlightSet?.has(r.original.id)}
								>
									<div class="mitemname">
										<span
											>{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.noCount}<em
													class="tag"
													title="Your teacher marked this No Count, so it is not part of your grade."
													>no count</em
												>{/if}</span
										>
										<span class="faint small">{fmtDate(r.item.dueDate)}</span>
									</div>
									{#if whatIfMode && !r.deleted && r.original && !r.item.noCount}
										<div class="mitempct">
											<input
												class="num"
												type="number"
												min="0"
												max="999"
												step="any"
												inputmode="decimal"
												aria-label="Percent"
												placeholder="–"
												value={pct == null ? '' : round(pct, 1)}
												oninput={(e) => onPctInput(e, r.item.id, r.item.possible ?? 100)}
											/>
											<span class="faint">%</span>
										</div>
									{:else}
										<div class="num mitemstatic" style:color={gradeColor(pct)}>{fmtPct(pct)}</div>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/each}
				{#if rows.length === 0}<p class="muted">No assignments in this period.</p>{/if}
			{:else}
				{#each roGroups as g (g.category)}
					<div class="mgroup">
						<div class="mgrouphead">
							<span class="gname">{g.category}</span>
							<span class="gmeta faint">{[g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ')}</span>
						</div>
						<div class="mitems">
							{#each g.items as a (a.id)}
								<div class="card mitem" data-assignment-id={a.id} class:highlight={highlightSet?.has(a.id)}>
									<div class="mitemname">
										<span
											>{a.name}{#if a.noCount}<em
													class="tag"
													title="Your teacher marked this No Count, so it is not part of your grade."
													>no count</em
												>{/if}</span
										>
										<span class="faint small">{fmtDate(a.dueDate)}</span>
									</div>
									<div class="num mitemstatic" style:color={gradeColor(pctOf(a))}>{fmtPct(pctOf(a))}</div>
								</div>
							{/each}
						</div>
					</div>
				{/each}
			{/if}

			<div class="msummary">
				<h2 class="small">Summary</h2>
				<div class="card">
					{#if view.term}
						{#each view.term.categories as c (c.category)}
							<div class="msumrow">
								<span class="mname">{c.category}</span>
								<span class="num mgrade" style:color={gradeColor(c.percent)}>{fmtPct(c.percent)}</span>
								<span class="num faint mcounts">{c.adjustedWeight == null ? '–' : `${round(c.adjustedWeight, 1)}%`}</span>
							</div>
						{/each}
						<div class="msumrow total">
							<span class="mname">Total</span>
							<span class="num mgrade" style:color={gradeColor(view.percent)}>{fmtPct(view.percent, 1)}</span>
							<span class="num faint mcounts">100%</span>
						</div>
					{:else}
						<p class="muted small">{periodLabel(period)} is the average of its nine-weeks grades.</p>
					{/if}
				</div>
			</div>
		</div>
	{/if}
{/if}

<style>
	header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
	.identity { min-width: 0; }
	.back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--text-2); font-size: 0.82rem; }
	.back :global(svg) { transform: rotate(180deg); }
	.back:hover { color: var(--text); }
	header.embedded { margin-bottom: 12px; }
	.titlerow { display: flex; align-items: center; gap: 10px; }
	h1 { min-width: 0; }
	.sub { margin: 4px 0 0; font-size: 0.85rem; }
	.link { text-decoration: underline; }
	.small { font-size: 0.8rem; }
	.top { display: grid; grid-template-columns: 220px minmax(0, 1fr) 380px; gap: 16px; margin-bottom: 16px; }
	.score { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 200px; }
	.score strong { font-size: 3rem; line-height: 1; }
	.score .num.grade { font-size: 1.2rem; }
	.delta { font-size: 0.8rem; color: var(--bad); }
	.delta.up { color: var(--good); }
	.chart { display: flex; align-items: center; }
	.summary td, .summary th { padding: 7px 8px; }
	.total td { font-weight: 600; }
	.blank { text-align: center; padding: 40px 20px; }
	.blank h2 { margin: 0 0 6px; font-size: 1.05rem; }
	.blank p { margin: 0; }
	.tools { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 28px; margin-top: 16px; align-items: start; }
	.tool > summary { display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; padding: 2px 0; }
	.tool > summary::-webkit-details-marker { display: none; }
	.tool > summary::after { content: "+"; color: var(--text-3); font-size: 1.2rem; line-height: 1; transition: transform 0.2s ease; }
	.tool[open] > summary::after { transform: rotate(45deg); }
	.tool > summary h2 { margin: 0; font-size: 0.95rem; color: var(--text-2); font-weight: 500; }
	.tool[open] > summary { margin-bottom: 12px; }
	.row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
	.row label { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; color: var(--text-2); flex: 1 1 110px; }
	.result { margin: 12px 0 0; }
	.ahead { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
	.hint { margin: 4px 0 12px; }
	.mini { width: 68px; padding: 5px 8px; text-align: right; }
	.score-cell { white-space: nowrap; }
	/* gap between category bands is a border in the card's own bg color since tbody can't take a margin */
	.grp > * { background: var(--surface-2); padding: 9px 10px; border-top: 0; }
	tbody.group + tbody.group .grp > * { border-top: 14px solid var(--surface); }
	.grp th { font-size: var(--fs-base); color: var(--text); letter-spacing: var(--ls-md); }
	.gname { font-weight: 600; }
	.gmeta { font-weight: 400; font-size: var(--fs-sm); letter-spacing: var(--ls-sm); margin-left: 10px; }
	.gpct { font-weight: 600; }
	tr.edited td:first-child { box-shadow: inset 2px 0 0 var(--text-3); }
	tr.nocount td:not(:first-child) { opacity: 0.5; }
	tr.deleted td { opacity: 0.45; text-decoration: line-through; }
	tr.deleted td.acts { text-decoration: none; opacity: 1; }
	/* quick flash settling into a quiet tint, so the row an activity click arrived at is easy to spot */
	tr.highlight td { background: color-mix(in srgb, var(--accent) 10%, transparent); animation: highlight-flash 1.1s ease-out; }
	tr.highlight td:first-child { box-shadow: inset 2px 0 0 var(--accent); }
	@keyframes highlight-flash {
		0% { background: color-mix(in srgb, var(--accent) 32%, transparent); }
		100% { background: color-mix(in srgb, var(--accent) 10%, transparent); }
	}
	.acts { white-space: nowrap; }
	.ico { background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 4px; border-radius: 6px; }
	.ico:hover { color: var(--text); background: var(--surface-2); }
	.tag { font-style: normal; font-size: 0.7rem; margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); border: 1px solid var(--border); }
	@media (max-width: 1200px) {
		.top { grid-template-columns: 200px minmax(0, 1fr); }
		.score { grid-row: span 2; }
		.chart { min-height: 200px; }
	}

	.mobile-only { display: none; }

	/* no display here, .mstack carries .mobile-only which sets it; redeclaring would win by source order */
	.mstack { flex-direction: column; gap: 14px; }
	.mheadline { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
	.mheadline strong { font-size: 2.2rem; font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
	.mpct { font-size: 1.05rem; font-weight: 600; }
	.mdelta { font-size: 0.82rem; font-weight: 700; color: var(--bad); }
	.mdelta.up { color: var(--good); }
	.mwhatif { padding: 13px 14px; }
	.mhypo { padding: 10px 14px; border-style: dashed; display: flex; flex-direction: column; gap: 8px; }
	.mhyporow { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.mgroup { display: flex; flex-direction: column; gap: 6px; }
	.mgrouphead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
	.mitems { display: flex; flex-direction: column; gap: 6px; }
	.mitem { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
	.mitemname { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
	.mitemname > span:first-child { font-size: 0.9rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.mitemstatic { font-size: 0.95rem; font-weight: 700; flex: none; }
	.mitempct { display: flex; align-items: center; gap: 4px; flex: none; }
	.mitempct input { width: 56px; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; text-align: right; }
	.mitem.deleted { opacity: 0.45; text-decoration: line-through; }
	.mitem.highlight { background: color-mix(in srgb, var(--accent) 10%, transparent); border-color: var(--accent); animation: highlight-flash 1.1s ease-out; }
	.msummary h2 { margin: 0 0 8px; }
	.msumrow { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--border); }
	.msumrow:first-child { border-top: 0; }
	.mname { flex: 1 1 auto; min-width: 0; font-size: 0.9rem; }
	.msumrow.total .mname { font-weight: 700; }
	.mgrade { width: 52px; text-align: right; font-weight: 700; }
	.mcounts { width: 40px; text-align: right; }

	@media (max-width: 700px) {
		.desktop-only { display: none; }
		.mobile-only { display: flex; }
	}
</style>
