<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import MockFrame from '$lib/marketing/MockFrame.svelte';
	import { MOVES, signed, type Move } from '$lib/marketing/sample';

	const DAYS: ReadonlyArray<{ label: string; sets: ReadonlyArray<{ at: string; fresh: boolean; moves: readonly Move[] }> }> = [
		{
			label: 'Today',
			sets: [
				{ at: '3:42 PM', fresh: true, moves: [MOVES.exam] },
				{ at: '10:15 AM', fresh: false, moves: [MOVES.quiz] }
			]
		},
		{ label: 'Yesterday', sets: [{ at: '4:05 PM', fresh: false, moves: [MOVES.lab, MOVES.essay] }] }
	];
</script>

<MockFrame crumb="Activity">
	{#each DAYS as d (d.label)}
		<p class="day">{d.label}</p>
		{#each d.sets as s (s.at)}
			<div class="set">
				<p class="at">{s.at}{#if s.fresh}<i class="newdot"></i>{/if}</p>
				{#each s.moves as m (m.name)}
					<div class="ev">
						<div class="sum">
							<span class="t"><strong>{m.course}</strong><span class="line">{m.earned}/{m.possible} on {m.name}</span></span>
							<span class="move num">
								<span class="faint lab">Nine weeks 2</span>
								<span class="faint">{m.from.toFixed(1)}%</span>
								<Icon name="arrow" size={12} />
								<b style:color={gradeColor(m.to)}>{m.to.toFixed(1)}%</b>
								<em class="delta" class:up={m.to > m.from} class:down={m.to < m.from}>{signed(m.to - m.from)}</em>
							</span>
						</div>
						<div class="item">
							<span>{m.name} <span class="faint">· {m.category}</span></span>
							<span class="num" style:color={gradeColor((m.earned / m.possible) * 100)}>{m.earned}/{m.possible}</span>
						</div>
					</div>
				{/each}
			</div>
		{/each}
	{/each}
</MockFrame>

<style>
	p { margin: 0; }
	.day { margin-bottom: 7px; font-size: var(--fs-sm); font-weight: 600; color: var(--text-2); }
	.set { padding: 12px 14px; margin-bottom: 10px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-2); }
	.set:last-child { margin-bottom: 0; }
	.at { display: flex; align-items: center; gap: 7px; margin-bottom: 7px; font-size: var(--fs-sm); font-weight: 600; }
	.newdot { width: 6px; height: 6px; border-radius: 50%; background: var(--good); }
	.ev + .ev { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); }
	.sum { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.t { display: flex; flex-direction: column; min-width: 0; }
	.t strong { font-size: var(--fs-sm); font-weight: 600; }
	.line { font-size: var(--fs-sm); color: var(--text-2); }
	.move { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-sm); white-space: nowrap; }
	.move b { font-weight: 650; }
	.lab { font-size: var(--fs-sm); }
	.delta { font-style: normal; font-size: var(--fs-sm); font-weight: 650; }
	.delta.up { color: var(--good); }
	.delta.down { color: var(--bad); }
	.item { display: flex; justify-content: space-between; gap: 8px; margin-top: 7px; font-size: var(--fs-sm); color: var(--text-2); }
	@media (max-width: 520px) {
		.lab { display: none; }
	}
	@media (max-width: 400px) {
		.sum { flex-direction: column; align-items: flex-start; gap: 4px; }
	}
</style>
