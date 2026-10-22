<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gradeColor, letter } from '$lib/color';
	import MockFrame from '$lib/marketing/MockFrame.svelte';

	const COURSES = [
		{ name: 'AP Calculus BC', period: 1, pct: 98.7 },
		{ name: 'AP Physics 1', period: 2, pct: 88.2 },
		{ name: 'English III', period: 4, pct: 95.8 },
		{ name: 'AP US History', period: 5, pct: 84.4 },
		{ name: 'Spanish III', period: 6, pct: 93.1 },
		{ name: 'Band', period: 7, pct: 99.0 }
	];
	const spark = (seed: number) =>
		Array.from({ length: 8 }, (_, i) => 18 - Math.sin(i * 0.9 + seed) * 6 - i * 1.1)
			.map((y, i) => `${i ? 'L' : 'M'}${i * 9},${y.toFixed(1)}`)
			.join(' ');
</script>

<MockFrame crumb="Dashboard · 9 Weeks 2">
	<div class="strip">
		<div><span class="k">Ranked GPA</span><strong class="num">4.83</strong></div>
		<div><span class="k">Cumulative</span><strong class="num">4.61</strong></div>
		<div><span class="k">Unweighted</span><strong class="num">3.94</strong></div>
		<div><span class="k">Courses</span><strong class="num">6</strong></div>
	</div>

	<ul class="grid">
		{#each COURSES as c, i (c.name)}
			<li>
				<div class="line1">
					<span class="per">{c.period}</span>
					<span class="nm">{c.name}</span>
				</div>
				<div class="line2">
					<svg class="spark" viewBox="0 0 63 22" aria-hidden="true">
						<path d={spark(i)} fill="none" stroke={gradeColor(c.pct)} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
					<strong class="num" style:color={gradeColor(c.pct)}>{c.pct.toFixed(1)}</strong>
					<span class="lt" style:color={gradeColor(c.pct)}>{letter(c.pct)}</span>
				</div>
			</li>
		{/each}
	</ul>
</MockFrame>

<style>
	.strip {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		margin-bottom: 14px;
	}
	.strip div {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 9px 11px;
		border-radius: 10px;
		background: var(--surface-2);
	}
	.k {
		font-size: 0.68rem;
		color: var(--text-3);
	}
	.strip strong {
		font-size: 1.05rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}

	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.grid li {
		border: 1px solid var(--border);
		border-radius: 11px;
		padding: 10px 12px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		transition: border-color 0.2s ease, transform 0.2s ease;
	}
	.grid li:hover {
		border-color: var(--text-3);
		transform: translateY(-2px);
	}
	.line1 {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.per {
		flex: none;
		width: 19px;
		height: 19px;
		display: grid;
		place-items: center;
		border-radius: 6px;
		background: var(--surface-2);
		color: var(--text-3);
		font-size: 0.68rem;
		font-weight: 600;
	}
	.nm {
		font-size: 0.83rem;
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.line2 {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.spark {
		width: 63px;
		height: 22px;
		flex: none;
	}
	.line2 strong {
		margin-left: auto;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}
	.lt {
		font-size: 0.78rem;
		font-weight: 700;
		opacity: var(--m-letter, 0.8);
	}

	/* has to fit the phone screen it's stuck to, so rows collapse and the last course drops off */
	@media (max-width: 520px) {
		.strip {
			grid-template-columns: repeat(2, 1fr);
		}
		.strip div:nth-child(2),
		.strip div:nth-child(4) {
			display: none;
		}
		.grid {
			grid-template-columns: 1fr;
			gap: 6px;
		}
		.grid li {
			flex-direction: row;
			align-items: center;
			gap: 10px;
			padding: 7px 10px;
		}
		.grid li:nth-child(n + 6) {
			display: none;
		}
		.line1 {
			flex: 1;
		}
		.line2 {
			flex: none;
			gap: 8px;
		}
		.spark {
			width: 44px;
			height: 18px;
		}
		.line2 strong {
			margin-left: 0;
		}
	}
</style>
