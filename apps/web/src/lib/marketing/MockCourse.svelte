<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import MockFrame from '$lib/marketing/MockFrame.svelte';
	import { CALC, CALCULUS, GOAL, WEIGHTS } from '$lib/marketing/sample';

	const LINE = 'M4 88 L48 80 L92 90 L136 66 L180 58 L224 62 L268 34 L312 22 L356 8';

	const CATS = [
		{ name: 'Major grades', weight: WEIGHTS.major, pct: CALC.major },
		{ name: 'Minor grades', weight: WEIGHTS.minor, pct: CALC.minor }
	];
</script>

<MockFrame crumb="{CALCULUS.name} · Period {CALCULUS.period}">
	<div class="total">
		<span class="faint">9 Weeks 2</span>
		<strong class="num">{CALC.now.toFixed(1)}</strong>
	</div>

	<svg class="chart" viewBox="0 0 360 100" aria-hidden="true">
		<path class="area" d="{LINE} V100 H4 Z" />
		<path class="line" d={LINE} />
	</svg>

	<div class="cats">
		{#each CATS as c (c.name)}
			<div class="cat">
				<div class="row">
					<span class="nm">{c.name}</span>
					<span class="w">{c.weight}% of grade</span>
					<strong class="num">{c.pct.toFixed(1)}</strong>
				</div>
				<div class="meter"><i style:width="{c.pct}%"></i></div>
			</div>
		{/each}
	</div>

	<div class="whatif">
		<b class="tag">What-if</b>
		<p>Change any score and the grade updates.</p>
		<div class="ask">
			<span>To finish 9 Weeks 2 at <strong>{GOAL.target}</strong>, you need</span>
			<span class="answer">{GOAL.need} <span class="faint">out of 100 on the next major grade</span></span>
		</div>
	</div>
</MockFrame>

<style>
	.total {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: 14px;
		font-size: var(--fs-sm);
	}
	.total strong {
		font-size: var(--fs-xl);
		font-weight: 700;
		letter-spacing: -0.03em;
	}
	.chart { display: block; width: 100%; height: auto; margin-bottom: 16px; overflow: visible; }
	.line { fill: none; stroke: var(--text); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
	.area { fill: color-mix(in srgb, var(--text) 7%, transparent); }
	.cats {
		display: grid;
		gap: 12px;
	}
	.cat .row {
		display: flex;
		align-items: baseline;
		gap: 10px;
		margin-bottom: 6px;
	}
	.nm {
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.w {
		font-size: var(--fs-sm);
		color: var(--text-3);
	}
	.cat strong {
		margin-left: auto;
		font-size: var(--fs-base);
		font-weight: 700;
	}
	.meter {
		height: 7px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.meter i {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--good);
		opacity: 0.85;
	}

	.whatif {
		margin-top: 16px;
		padding: 14px 16px;
		border: 1px dashed var(--border);
		border-radius: var(--radius-md);
		display: grid;
		gap: 10px;
	}
	.tag { font-size: var(--fs-sm); font-weight: 600; }
	.whatif p {
		margin: 0;
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-2);
	}
	.ask {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
		padding-top: 10px;
		border-top: 1px solid var(--border);
		font-size: var(--fs-sm);
		color: var(--text-2);
	}
	.ask strong {
		color: var(--text);
	}
	.answer {
		font-size: var(--fs-md);
		font-weight: 700;
		color: var(--good);
		font-variant-numeric: tabular-nums;
	}
	.answer .faint {
		font-size: var(--fs-sm);
		font-weight: 500;
	}
</style>
