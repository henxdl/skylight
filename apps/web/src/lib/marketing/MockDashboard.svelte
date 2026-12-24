<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor, letter } from '$lib/color';
	import MockFrame from '$lib/marketing/MockFrame.svelte';
	import { COURSES, GPA, semOf } from '$lib/marketing/sample';

	const TRIO = [
		{ name: 'Ranked', value: GPA.ranked },
		{ name: 'Cumulative', value: GPA.cumulative },
		{ name: 'Unweighted', value: GPA.unweighted }
	];
</script>

<MockFrame crumb="Dashboard · Sem 1">
	<div class="gpa">
		<h3>GPA</h3>
		<div class="gpas">
			{#each TRIO as g (g.name)}
				<div><b class="num">{g.value.toFixed(2)}</b><span>{g.name}</span></div>
			{/each}
		</div>
	</div>

	<h3 class="sem">1st Semester grades</h3>
	<div class="thead">
		<span></span><span>Class</span><span class="r nw">NW1</span><span class="r">NW2</span><span class="r">Sem</span><span class="go"></span>
	</div>
	{#each COURSES as c (c.name)}
		{@const sem = semOf(c)}
		<div class="trow">
			<span class="per">{c.period}</span>
			<span class="name">{c.name}</span>
			<span class="r num nw" style:color={gradeColor(c.nw1)}>{c.nw1.toFixed(1)}%</span>
			<span class="r num" style:color={gradeColor(c.nw2)}>{c.nw2.toFixed(1)}%</span>
			<span class="r num semcell" style:color={gradeColor(sem)}><b>{sem.toFixed(1)}%</b><i>{letter(sem)}</i></span>
			<span class="go"><Icon name="arrow" size={13} /></span>
		</div>
	{/each}
</MockFrame>

<style>
	h3 { font-size: var(--fs-sm); line-height: 1.2; }
	.gpa { padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid var(--border); }
	.gpas { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
	.gpas b { display: block; font-size: var(--fs-md); font-weight: 650; line-height: 1.2; }
	.gpas span { font-size: var(--fs-sm); color: var(--text-3); }
	.sem { margin-bottom: 8px; }
	.thead, .trow { display: grid; grid-template-columns: 26px minmax(0, 1fr) 50px 50px 82px 14px; gap: 10px; align-items: center; }
	.thead { padding-bottom: 4px; font-size: var(--fs-sm); color: var(--text-3); }
	.trow { padding: 8px 0; font-size: var(--fs-sm); }
	.r { text-align: right; }
	.per { display: grid; place-items: center; width: 26px; height: 26px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); font-weight: 650; }
	.name { font-size: var(--fs-base); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.semcell { display: flex; align-items: baseline; justify-content: flex-end; gap: 7px; }
	.semcell b { font-size: var(--fs-base); font-weight: 700; }
	.semcell i { width: 1.5em; text-align: left; font-style: normal; font-size: var(--fs-sm); font-weight: 700; }
	.go { display: grid; color: var(--text-3); }
	@media (max-width: 520px) {
		.thead, .trow { grid-template-columns: 26px minmax(0, 1fr) 46px 80px; gap: 8px; }
		.nw, .go { display: none; }
	}
</style>
