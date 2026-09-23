<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import MockFrame from '$lib/marketing/MockFrame.svelte';

	const CATS = [
		{ name: 'Major grades', weight: 60, pct: 94.0 }, // 188/200
		{ name: 'Minor grades', weight: 40, pct: 90.0 } // 72/80
	];

	// weighted average of the rows above: .6 * 94.0 + .4 * 90.0
	const OVERALL = CATS.reduce((a, c) => a + (c.weight * c.pct) / 100, 0);
</script>

<MockFrame crumb="AP Calculus BC · Period 1">
	<div class="total">
		<span class="faint">9 Weeks 2</span>
		<strong class="num">{OVERALL.toFixed(1)}</strong>
	</div>

	<div class="cats">
		{#each CATS as c (c.name)}
			<div class="cat">
				<div class="row">
					<span class="nm">{c.name}</span>
					<span class="w">{c.weight}% of grade</span>
					<strong class="num">{c.pct.toFixed(1)}</strong>
				</div>
				<div class="bar"><i style:width="{c.pct}%"></i></div>
			</div>
		{/each}
	</div>

	<div class="whatif">
		<div class="tag">What-if</div>
		<p>Change any score and the grade updates.</p>
		<div class="ask">
			<span>To finish 9 Weeks 2 at <strong>93</strong>, you need</span>
			<span class="answer">97 <span class="faint">out of 100 on the next major grade</span></span>
		</div>
	</div>
</MockFrame>

<style>
	.total {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: 14px;
		font-size: 0.8rem;
	}
	.total strong {
		font-size: 1.7rem;
		font-weight: 700;
		letter-spacing: -0.03em;
	}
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
		font-size: 0.86rem;
		font-weight: 600;
	}
	.w {
		font-size: 0.72rem;
		color: var(--text-3);
	}
	.cat strong {
		margin-left: auto;
		font-size: 0.95rem;
		font-weight: 700;
	}
	.bar {
		height: 7px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}
	.bar i {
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
		border-radius: 12px;
		display: grid;
		gap: 10px;
	}
	.tag {
		justify-self: start;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--text-3);
		padding: 3px 9px;
		border-radius: 999px;
		background: var(--surface-2);
	}
	.whatif p {
		margin: 0;
		font-size: 0.85rem;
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
		font-size: 0.85rem;
		color: var(--text-2);
	}
	.ask strong {
		color: var(--text);
	}
	.answer {
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--good);
		font-variant-numeric: tabular-nums;
	}
	.answer .faint {
		font-size: 0.75rem;
		font-weight: 500;
	}
</style>
