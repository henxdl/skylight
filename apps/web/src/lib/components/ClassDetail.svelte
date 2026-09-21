<script lang="ts">
	// courseId is a prop, not read from page.params, so the sheet can stay open over any page
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import CountUp from '$lib/components/CountUp.svelte';
	import GradeChart from '$lib/components/GradeChart.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import PeriodSelect from '$lib/components/PeriodSelect.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import ToolPopup from '$lib/components/ToolPopup.svelte';
	import { gradeColor, letter } from '$lib/color';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { trackFeature } from '$lib/analytics';
	import { courseGrade, coursePeriod, fmtDate, fmtPct, isNineWeeks, periodLabel, periodView, prettyCourse } from '$lib/derive';
	import { PLANO_GPA_CONFIG as CFG, basePoints, countsInGpa, neededScore, round, weightedPoints, type SnapshotAssignment } from '@skylight/core';

	let { courseId, highlightIds = null, embedded = false }: { courseId: string; highlightIds?: readonly string[] | null; embedded?: boolean } = $props();
	const highlightSet = $derived(highlightIds?.length ? new Set(highlightIds) : null);

	// scroll to the row too, delayed so it doesn't fight the sheet's open transition
	// the table row and phone card share the attribute, only one is showing
	$effect(() => {
		const ids = highlightSet;
		if (!ids?.size) return;
		const t = setTimeout(() => {
			for (const id of ids) {
				const row = [...document.querySelectorAll<HTMLElement>(`[data-assignment-id="${CSS.escape(id)}"]`)].find((el) => el.offsetParent);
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
	// read-only, the item stands in as its own original
	const tableRows = $derived<Row[]>(editable ? rows : (view?.items ?? []).map((a) => ({ item: a, original: a, deleted: false, edited: false })));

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
	const groups = $derived(groupByCategory(tableRows, (r) => r.item.category, (r) => r.item.dueDate));
	// majors and minors read as two separate blocks, anything else (rare) trails after them
	type Section = { key: string; title: string | null; weight: number | null; groups: Group<Row>[] };
	const SECTIONS: ReadonlyArray<{ key: string; title: string }> = [
		{ key: 'major', title: 'Major grades' },
		{ key: 'minor', title: 'Minor grades' },
		{ key: 'other', title: 'Other' }
	];
	const sectionOf = (cat: string) => (/major/i.test(cat) ? 'major' : /minor/i.test(cat) ? 'minor' : 'other');
	const sections = $derived.by<Section[]>(() => {
		const out: Section[] = [];
		for (const s of SECTIONS) {
			const gs = groups.filter((g) => sectionOf(g.category) === s.key);
			if (!gs.length) continue;
			const ws = gs.map((g) => g.weight).filter((w) => w != null);
			out.push({ key: s.key, title: s.title, weight: ws.length ? ws.reduce((a, w) => a + w, 0) : null, groups: gs });
		}
		if (out.length === 1 && out[0]!.key === 'other') out[0]!.title = null;
		return out;
	});
	const plural = (n: number) => `${n} assignment${n === 1 ? '' : 's'}`;
	const gmeta = (g: Group<Row>) => [g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ');

	const pctOf = (a: SnapshotAssignment) => (a.earned != null && a.possible ? (a.earned / a.possible) * 100 : null);

	// shown as percent but the math runs on points: only earned moves, possible stays
	function setPct(it: SnapshotAssignment, p: number | null) {
		if (!course) return;
		if (p == null) {
			app.editScore(course.id, period, it.id, 'earned', null);
			return;
		}
		const possible = it.possible || 100;
		if (!it.possible) app.editScore(course.id, period, it.id, 'possible', possible);
		app.editScore(course.id, period, it.id, 'earned', round((p / 100) * possible, 4));
	}

	let whatIfMode = $state(false);
	let popup = $state<'hypo' | 'need' | null>(null);
	$effect(() => {
		void courseId;
		void period;
		whatIfMode = false;
		popup = null;
	});

	// gpa value of the shown grade from core's tables, the share is its slice of the plain mean
	const LEVELS: Record<string, string> = { ap: 'AP', honors: 'Honors', regular: 'Regular' };
	const gp = $derived.by(() => {
		const pct = view?.percent;
		if (!course || pct == null || !app.snapshot) return null;
		if (!countsInGpa(course)) return { counted: false as const };
		const lvl = CFG.classify(course.name);
		const base = basePoints(pct);
		const pts = weightedPoints(course.name, pct);
		const n = app.snapshot.courses.filter((c) => countsInGpa(c) && courseGrade(c, period, app.whatIf[c.id]) != null).length;
		return { counted: true as const, level: LEVELS[lvl] ?? 'Regular', base, bonus: pts - base, pts, n, share: n ? pts / n : null };
	});

	const categories = $derived(source?.weights?.map((w) => w.category) ?? [...new Set(source?.assignments.map((a) => a.category) ?? [])]);
	let newName = $state('Hypothetical');
	let newCat = $state('');
	let newPct = $state<number | null>(null);
	let newPossible = $state<number | null>(100);
	function add() {
		if (!course || newPct == null || !newPossible || !newCat) return;
		app.addHypothetical(course.id, period, { name: newName || 'Hypothetical', category: newCat, dueDate: null, earned: round((newPct / 100) * newPossible, 4), possible: newPossible });
		newPct = null;
	}

	let target = $state(90);
	let needCat = $state('');
	let needPossible = $state(100);
	$effect(() => {
		if (!categories.includes(newCat)) newCat = categories[0] ?? '';
		if (!categories.includes(needCat)) needCat = categories[0] ?? '';
	});
	const need = $derived(
		view && editable && needCat && needPossible > 0
			? neededScore(view.items, source?.weights ?? null, { category: needCat, possible: needPossible, target })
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
		{#snippet gpaCard()}
			{#if gp}
				<div class="card gpacard">
					<div class="gphead">
						<h2>Class GPA</h2>
						{#if gp.counted}<span class="tag lvl">{gp.level}</span>{/if}
					</div>
					{#if gp.counted}
						<div class="gpmain">
							<span class="num gpbig">{gp.pts.toFixed(2)}</span>
							<span class="faint small">weighted points</span>
						</div>
						<div class="gprows small">
							<span class="muted">Base points</span><span class="num r">{gp.base.toFixed(2)}</span>
							<span class="muted">{gp.level} bonus</span><span class="num r">{gp.bonus ? `+${gp.bonus.toFixed(2)}` : '–'}</span>
							{#if gp.share != null}
								<span class="muted">Adds to {periodLabel(period)} GPA</span><span class="num r">{gp.share.toFixed(2)}</span>
							{/if}
						</div>
						{#if gp.n > 1}<p class="faint small gpnote">One of {gp.n} classes averaged into the GPA.</p>{/if}
					{:else}
						<p class="muted small">This class isn't counted in your GPA.</p>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#snippet toolButtons()}
			{#if editable}
				<div class="tbtns">
					<button class="btn" type="button" onclick={() => (popup = 'hypo')}><Icon name="plus" size={16} />Add a hypothetical</button>
					<button class="btn" type="button" onclick={() => (popup = 'need')}><Icon name="gpa" size={16} />What do I need?</button>
				</div>
			{/if}
		{/snippet}

		<div class="top stagger desktop-only">
			<div class="main">
			<div class="card overview">
				<div class="ohead">
					<strong style:color={gradeColor(view.percent)}>{letter(view.percent)}</strong>
					<span class="num grade" style:color={gradeColor(view.percent)}>
						<CountUp value={view.percent} decimals={2} suffix="%" />
					</span>
					{#if dirty && delta != null && Math.abs(delta) >= 0.005}
						<span class="delta num" class:up={delta > 0}>{delta > 0 ? '+' : ''}{delta.toFixed(2)} vs. actual</span>
					{/if}
					<span class="faint small per">{periodLabel(period)}</span>
				</div>
				{#if view.history.length || base?.history.length}
					<GradeChart points={view.history} baseline={dirty ? base?.history : null} />
				{:else}
					<p class="muted nochart">{editable ? 'No graded assignments yet.' : 'Select a nine-weeks period to see the grade over time.'}</p>
				{/if}
			</div>

			{@render toolButtons()}
			</div>

			<div class="side">
			<div class="card summary">
				<h2>Summary</h2>
				{#if view.term}
					<table>
						<thead><tr><th>Category</th><th class="r">Grade</th><th class="r">Counts</th></tr></thead>
						<tbody>
							{#each view.term.categories as c (c.category)}
								<tr>
									<td>{c.category}</td>
									<td class="r num" style:color={gradeColor(c.percent)}>{fmtPct(c.percent)}</td>
									<td class="r num">{c.adjustedWeight == null ? '–' : `${round(c.adjustedWeight, 1)}%`}</td>
								</tr>
							{/each}
							<tr class="total"><td>Total</td><td class="r num">{fmtPct(view.percent, 2)}</td><td class="r num">100%</td></tr>
						</tbody>
					</table>
					{#if view.term.unweightedCategories.length}
						<p class="faint small">Not in the weight table, ignored: {view.term.unweightedCategories.join(', ')}</p>
					{/if}
				{:else}
					<p class="muted">{periodLabel(period)} is the average of its nine-weeks grades.</p>
				{/if}
			</div>
			{@render gpaCard()}
			</div>
		</div>

		<div class="card desktop-only">
			<div class="ahead">
				<h2>Assignments</h2>
				<div class="aacts">
					<!-- slides in from the toggle's side -->
					{#if dirty}<button class="btn" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={() => app.resetWhatIf(course.id)}><Icon name="reset" size={14} />Reset</button>{/if}
					{#if editable}<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />{/if}
				</div>
			</div>

			<table class="at" class:incog={app.incognito} class:split={sections.length > 1}>
				<thead>
					<tr><th>Assignment</th><th class="cdue">Due</th><th class="r cpct">Grade</th><th class="cact"></th></tr>
				</thead>
				{#each sections as sec, si (sec.key)}
					{#if si > 0}
						<tbody class="secdiv" aria-hidden="true"><tr><td colspan="4"></td></tr></tbody>
					{/if}
				{#each sec.groups as g (g.category)}
					<tbody class="group" data-sec={sec.key}>
						<tr class="grp">
							<th scope="rowgroup" colspan="2">
								<span class="gname">{g.category}</span>
								<span class="gmeta faint">{gmeta(g)}</span>
							</th>
							<td class="r num gpct" style:color={gradeColor(g.percent)}>{fmtPct(g.percent)}</td>
							<td></td>
						</tr>
						{#each g.items as r (r.item.id)}
							{@const pct = pctOf(r.item)}
							{@const on = editable && whatIfMode}
							<tr data-assignment-id={r.original?.id} class:deleted={r.deleted} class:edited={r.edited && editable} class:nocount={r.item.noCount} class:highlight={!!r.original && highlightSet?.has(r.original.id)}>
								<td class="nm">{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.noCount}<em class="tag" title="Your teacher marked this No Count, so it is not part of your grade.">no count</em>{/if}</td>
								<td class="muted num">{fmtDate(r.item.dueDate)}</td>
								<td class="r pc">
									<span class="pcw" class:on>
										<PctInput ghost={!on} value={pct} color={gradeColor(pct)} disabled={r.deleted || !r.original || r.item.noCount} onchange={(p) => { if (r.original) setPct(r.item, p); }} />
										<button class="xb" type="button" tabindex={on ? 0 : -1} aria-hidden={!on} title={r.original ? (r.deleted ? 'Restore' : 'Exclude from grade') : 'Remove'} aria-label={r.original ? (r.deleted ? 'Restore' : 'Exclude from grade') : 'Remove'} onclick={() => (r.original ? app.toggleDelete(course.id, period, r.item.id) : app.removeHypothetical(course.id, period, r.item.id))}>
											<Icon name={r.deleted ? 'plus' : 'x'} size={14} />
										</button>
									</span>
								</td>
								<td class="r acts">
									{#if r.edited && editable && whatIfMode && r.original}
										<button class="ico" title="Revert to actual" aria-label="Revert to actual" onclick={() => app.revertEdit(course.id, period, r.item.id)}><Icon name="reset" size={16} /></button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				{/each}
				{/each}
			</table>
			{#if tableRows.length === 0}<p class="muted">No assignments in this period.</p>{/if}
			{#if !editable}<p class="faint small hint">Pick a nine-weeks period above to edit scores and run what-ifs.</p>{/if}
		</div>

		<!-- mobile: no chart, percent only, summary below the assignments -->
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

			{#each sections as sec, si (sec.key)}
			<div class="msec" class:incog={app.incognito} class:divided={si > 0}>
			{#each sec.groups as g (g.category)}
				<div class="mgroup">
					<div class="mgrouphead">
						<span class="gname">{g.category}</span>
						<span class="gmeta faint">{gmeta(g)}</span>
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
								{#if editable && whatIfMode && !r.deleted && r.original && !r.item.noCount}
									<PctInput value={pct} color={gradeColor(pct)} onchange={(p) => setPct(r.item, p)} />
								{:else}
									<div class="num mitemstatic" style:color={gradeColor(pct)}>{fmtPct(pct)}</div>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			{/each}
			</div>
			{/each}
			{#if tableRows.length === 0}<p class="muted">No assignments in this period.</p>{/if}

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
			{@render gpaCard()}
			{@render toolButtons()}
		</div>

		{#if popup === 'hypo'}
			<ToolPopup title="Add a hypothetical" onclose={() => (popup = null)}>
				<form class="tform" onsubmit={(e) => { e.preventDefault(); add(); popup = null; }}>
					<label>Name<input type="text" bind:value={newName} /></label>
					<label>Category
						<select bind:value={newCat}>{#each categories as c (c)}<option value={c}>{c}</option>{/each}</select>
					</label>
					<div class="two">
						<label>Percent<input type="number" min="0" step="any" bind:value={newPct} /></label>
						<label>Worth (points)<input type="number" min="1" step="any" bind:value={newPossible} /></label>
					</div>
					<button class="btn primary" type="submit" disabled={newPct == null || !newPossible}><Icon name="plus" size={16} />Add</button>
				</form>
			</ToolPopup>
		{:else if popup === 'need'}
			<ToolPopup title="What do I need?" onclose={() => (popup = null)}>
				<div class="tform">
					<label>Target %<input type="number" min="0" max="200" step="0.1" bind:value={target} oninput={() => trackFeature('solver')} /></label>
					<label>On a new
						<select bind:value={needCat}>{#each categories as c (c)}<option value={c}>{c}</option>{/each}</select>
					</label>
					<label>Worth (points)<input type="number" min="1" step="1" bind:value={needPossible} oninput={() => trackFeature('solver')} /></label>
					{#if need}
						<p class="result">
							{#if need.status === 'already-met'}
								You'd stay at or above {target}% even with a zero.
							{:else if need.status === 'reachable'}
								You need at least <strong class="num">{round((need.earned / needPossible) * 100, 1)}%</strong> on it.
							{:else}
								{target}% isn't reachable with a single {needPossible}-point {needCat} assignment.
							{/if}
						</p>
					{/if}
				</div>
			</ToolPopup>
		{/if}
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
	/* both columns stretch to the row, the last card soaks up the slack */
	.top { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; margin-bottom: 16px; align-items: stretch; }
	.main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.main > .overview { flex: 1; justify-content: center; }
	.side > :last-child { flex: 1; }
	.overview { display: flex; flex-direction: column; gap: 14px; }
	.ohead { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
	.ohead strong { font-size: 2.6rem; line-height: 1; }
	.ohead .grade { font-size: 1.4rem; font-weight: 600; }
	.per { margin-left: auto; }
	.delta { font-size: 0.8rem; color: var(--bad); }
	.delta.up { color: var(--good); }
	.nochart { margin: 0; min-height: 120px; display: flex; align-items: center; }
	.summary td, .summary th { padding: 7px 8px; }
	.total td { font-weight: 600; }
	.blank { text-align: center; padding: 40px 20px; }
	.blank h2 { margin: 0 0 6px; font-size: 1.05rem; }
	.blank p { margin: 0; }
	.side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.tbtns { display: flex; flex-wrap: wrap; gap: 6px; }
	.tbtns .btn { flex: 1 1 auto; padding: 6px 10px; font-size: 0.82rem; white-space: nowrap; }
	/* tight, this is a third card in a column that already has the summary and tools */
	.gpacard { padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
	.gphead { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.gphead h2 { margin: 0; font-size: var(--fs-base); }
	.lvl { margin-left: 0; }
	.gpmain { display: flex; align-items: baseline; gap: 6px; }
	.gpbig { font-size: 1.3rem; font-weight: 700; line-height: 1; }
	/* label and value share one grid so the numbers line up in a column */
	.gprows { display: grid; grid-template-columns: 1fr auto; gap: 3px 12px; }
	.gpnote { margin: 0; }
	.tform { display: flex; flex-direction: column; gap: 12px; }
	.tform label { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; color: var(--text-2); }
	.tform .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.tform .btn { align-self: flex-end; }
	.result { margin: 0; }
	.aacts { display: flex; align-items: center; gap: 12px; }
	/* compact so the header row isn't taller than the toggle alone */
	.aacts .btn { padding: 3px 10px; gap: 6px; font-size: 0.85rem; line-height: 1.3; }
	.ahead { min-height: 34px; }
	.ahead { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
	.hint { margin: 4px 0 12px; }

	/* fixed columns so percent inputs line up down the card */
	.at { table-layout: fixed; }
	.at th.cdue { width: 96px; }
	.at th.cpct { width: 120px; }
	.at th.cact { width: 40px; }
	.at td { border-top: 0; border-bottom: 1px solid var(--border); padding: 7px 10px; }
	.at tbody.group tr:last-child td { border-bottom: 0; }
	.nm { overflow-wrap: anywhere; }
	.pc { white-space: nowrap; }
	/* the category header is a label over its rows, not a band of its own */
	.at .grp > * { border-bottom: 1px solid var(--border); padding: 18px 10px 8px; }
	.at tbody.group:first-of-type .grp > * { padding-top: 6px; }
	.grp th { font-size: var(--fs-base); color: var(--text); letter-spacing: var(--ls-md); }
	.gname { font-weight: 600; }
	.gmeta { font-weight: 400; font-size: var(--fs-sm); letter-spacing: var(--ls-sm); margin-left: 10px; }
	.gpct { font-weight: 600; }
	.msec { display: flex; flex-direction: column; gap: 14px; }
	.msec.divided { padding-top: 14px; border-top: 2px solid var(--border); }
	.secdiv td { padding: 0; border-top: 0; border-bottom: 2px solid var(--border); height: 12px; }
	/* same hover as the grades table rows: flat --surface-2 tint, accent bar slides in on the left */
	.at tbody.group tr:not(.grp) td { transition: background-color 0.18s ease, border-color 0.18s ease; }
	.at tbody.group tr:not(.grp):hover td { background: var(--surface-2); border-bottom-color: transparent; }
	.at tbody.group tr:not(.grp):hover td:first-child { border-top-left-radius: 8px; border-bottom-left-radius: 8px; }
	.at tbody.group tr:not(.grp):hover td:last-child { border-top-right-radius: 8px; border-bottom-right-radius: 8px; }
	/* bar opens from the middle with a little overshoot */
	.at tbody.group tr:not(.grp) td:first-child { position: relative; }
	.at tbody.group tr:not(.grp) td:first-child::before { content: ''; position: absolute; left: 2px; top: 8px; bottom: 8px; width: 3px; border-radius: 3px; background: var(--accent); opacity: 0; transform: scaleY(0.35); transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.at tbody.group tr:not(.grp):not(.highlight):hover td:first-child::before { opacity: 1; transform: scaleY(1); }
	/* plain text until what-if is on, the x starts off the cell edge so the row height never changes */
	.pcw { display: inline-flex; align-items: center; gap: 4px; transform: translateX(24px); transition: transform 0.7s cubic-bezier(0.3, 2.4, 0.5, 1); }
	.pcw.on { transform: none; }
	.pcw :global(input) { padding: 2px 8px; }
	.xb { display: grid; place-items: center; width: 20px; height: 20px; padding: 0; background: none; border: 0; border-radius: 6px; color: var(--text-3); cursor: pointer; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, color 0.2s ease; }
	.pcw.on .xb { opacity: 1; pointer-events: auto; transition: opacity 0.25s ease 0.3s, color 0.2s ease; }
	.xb:hover { color: var(--text); background: var(--surface-2); }
	tr.edited td:first-child { box-shadow: inset 2px 0 0 var(--text-3); }
	tr.nocount td:not(:first-child) { opacity: 0.5; }
	tr.deleted td { opacity: 0.45; text-decoration: line-through; }
	tr.deleted td.acts { text-decoration: none; opacity: 1; }
	/* flash for the row an activity click arrived at, settles to a quiet tint */
	tr.highlight td { background: color-mix(in srgb, var(--accent) 10%, transparent); animation: highlight-flash 1.1s ease-out; }
	tr.highlight td:first-child { box-shadow: inset 2px 0 0 var(--accent); }
	@keyframes highlight-flash {
		0% { background: color-mix(in srgb, var(--accent) 32%, transparent); }
		100% { background: color-mix(in srgb, var(--accent) 10%, transparent); }
	}
	.acts { white-space: nowrap; }
	.ico { background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 4px; border-radius: 6px; opacity: 0.6; transition: opacity 0.2s ease, color 0.2s ease; }
	tr:hover .ico, .ico:focus-visible { opacity: 1; }
	.ico:hover { color: var(--text); background: var(--surface-2); }
	.tag { font-style: normal; font-size: 0.7rem; margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); border: 1px solid var(--border); }

	/* incognito: only the grade cells blur (.gpct, the group total, and .pc, each assignment's own
	   percent/input), names stay readable, and each row reveals on its own hover or focus - not the
	   whole table or section at once. while blurred the real text is transparent and a fixed dark
	   green "100" sits under the blur instead, so neither the digits nor the colour show through */
	.gpct,
	.pc {
		transition: filter 0.2s ease;
	}
	.at.incog .gpct,
	.at.incog .pc,
	.at.incog .pc :global(*) { transition: filter 0.2s ease, color 0.2s ease; }
	.at.incog tr:not(:hover):not(:focus-within) :is(.gpct, .pc) {
		filter: blur(10px);
		position: relative;
		color: transparent !important;
	}
	.at.incog tr:not(:hover):not(:focus-within) .pc :global(*) { color: transparent !important; }
	.at.incog tr:not(:hover):not(:focus-within) :is(.gpct, .pc)::after {
		content: '100';
		position: absolute;
		top: 50%;
		right: 10px;
		transform: translateY(-50%);
		line-height: 1;
		color: color-mix(in srgb, var(--good) 55%, black);
	}
	.at.incog tr:not(:hover):not(:focus-within) .pc::after { right: 24px; }
	@media (prefers-reduced-motion: reduce) {
		.gpct, .pc { transition: none; }
	}

	@media (max-width: 760px) {
		.top { grid-template-columns: minmax(0, 1fr); }
	}

	.mobile-only { display: none; }

	/* mobile sheet, no display here: redeclaring it would beat .mobile-only by source order
	   and defeat the toggle */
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
	.mitem { transition: border-color 0.2s ease; }
	.mitem:hover { border-color: var(--text-3); }
	.mitemstatic { font-size: 0.95rem; font-weight: 700; flex: none; }
	.mitem.deleted { opacity: 0.45; text-decoration: line-through; }
	.mitem.highlight { background: color-mix(in srgb, var(--accent) 10%, transparent); border-color: var(--accent); animation: highlight-flash 1.1s ease-out; }
	/* incognito, same scope as the desktop table: each assignment's own percent blurs (static or the
	   PctInput's .pi) and reveals with that card's hover/focus, names stay readable. same decoy as
	   the table: real text goes transparent and a fixed green "100" shows under the blur */
	.mitem :global(.pi), .mitemstatic { transition: filter 0.2s ease; }
	.msec.incog .mitemstatic, .msec.incog :global(.pi), .msec.incog :global(.pi *) { transition: filter 0.2s ease, color 0.2s ease; }
	.msec.incog .mitem:not(:hover):not(:focus-within) :is(.mitemstatic, :global(.pi)) {
		filter: blur(10px);
		position: relative;
		color: transparent !important;
	}
	.msec.incog .mitem:not(:hover):not(:focus-within) :global(.pi *) { color: transparent !important; }
	.msec.incog .mitem:not(:hover):not(:focus-within) :is(.mitemstatic, :global(.pi))::after {
		content: '100';
		position: absolute;
		top: 50%;
		right: 0;
		transform: translateY(-50%);
		line-height: 1;
		color: color-mix(in srgb, var(--good) 55%, black);
	}
	.msec.incog .mitem:not(:hover):not(:focus-within) :global(.pi)::after { right: 22px; }
	@media (prefers-reduced-motion: reduce) {
		.mitemstatic, .mitem :global(.pi) { transition: none; }
	}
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
