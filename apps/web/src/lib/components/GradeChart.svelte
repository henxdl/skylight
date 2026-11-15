<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import ChartCursor from '$lib/components/ChartCursor.svelte';
	import ChartTip from '$lib/components/ChartTip.svelte';
	import { ChartHover } from '$lib/chart.svelte';
	import { gradeColor } from '$lib/color';
	import type { HistoryPoint } from '@skylight/core';

	let {
		points,
		baseline = null
	}: { points: HistoryPoint[]; baseline?: HistoryPoint[] | null } = $props();

	const W = 640, H = 280, L = 38, R = 14, T = 14, B = 28;

	const all = $derived([...points, ...(baseline ?? [])]);
	const t = (d: string) => Date.parse(d);
	const x0 = $derived(all.length ? Math.min(...all.map((p) => t(p.date))) : 0);
	const x1 = $derived(all.length ? Math.max(...all.map((p) => t(p.date))) : 1);
	const lo = $derived(all.length ? Math.max(0, Math.floor((Math.min(...all.map((p) => p.percent)) - 3) / 5) * 5) : 60);
	const hi = $derived(Math.ceil(Math.max(100, ...all.map((p) => p.percent))));

	const px = (d: string) => (x1 === x0 ? (L + W - R) / 2 : L + ((t(d) - x0) / (x1 - x0)) * (W - L - R));
	const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
	const path = (pts: HistoryPoint[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.date).toFixed(1)},${py(p.percent).toFixed(1)}`).join('');

	const yTicks = $derived(Array.from({ length: Math.floor((hi - lo) / 5) + 1 }, (_, i) => lo + i * 5).filter((_, i, a) => a.length <= 6 || i % 2 === 0));
	const xTicks = $derived.by(() => {
		if (all.length === 0) return [];
		if (x1 === x0) return [new Date(x0).toISOString().slice(0, 10)];
		const n = Math.min(5, Math.max(2, all.length));
		return Array.from({ length: n }, (_, i) => new Date(x0 + ((x1 - x0) * i) / (n - 1)).toISOString().slice(0, 10));
	});
	const short = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
	const last = $derived(points.at(-1));

	const hv = new ChartHover(W, H);
	const hover = $derived(hv.idx != null ? points[hv.idx] : null);
	const move = (e: PointerEvent) => hv.move(e, points.map((p) => px(p.date)), points.map((p) => py(p.percent)));
</script>

<div class="wrap">
	<svg
		bind:this={hv.svg}
		viewBox="0 0 {W} {H}"
		role="img"
		aria-label="Grade over time"
		style="width:100%;height:auto;display:block;touch-action:pan-y"
		onpointerdown={move}
		onpointermove={move}
		onpointerup={move}
		onpointerleave={hv.leave}
		onpointercancel={hv.leave}
	>
		{#each yTicks as v (v)}
			<line x1={L} x2={W - R} y1={py(v)} y2={py(v)} stroke="var(--border)" stroke-width="1" />
			<text x={L - 8} y={py(v) + 4} text-anchor="end" font-size="11" fill="var(--text-3)">{v}</text>
		{/each}
		{#each xTicks as d, i (i)}
			<text x={px(d)} y={H - 6} text-anchor={xTicks.length === 1 ? 'middle' : i === xTicks.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'} font-size="11" fill="var(--text-3)">{short(d)}</text>
		{/each}
		{#if baseline && baseline.length}
			<path d={path(baseline)} fill="none" stroke="var(--text-3)" stroke-width="1.5" stroke-dasharray="4 4" />
		{/if}
		{#if points.length}
			<path d={path(points)} pathLength="1" class="draw" fill="none" stroke={gradeColor(last?.percent)} stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" />
			{#each points as p, i (i)}
				<circle class="pt" style:animation-delay="{0.5 + i * 0.06}s" cx={px(p.date)} cy={py(p.percent)} r="3" fill="var(--surface)" stroke={gradeColor(last?.percent)} stroke-width="1.5" />
			{/each}
			{#if hover}
				<ChartCursor x={hv.u} y={hv.v} top={T} bottom={H - B} color={gradeColor(hover.percent)} />
			{/if}
		{:else}
			<text x={W / 2} y={H / 2} text-anchor="middle" fill="var(--text-3)" font-size="13">No graded assignments yet</text>
		{/if}
	</svg>
	{#if hover}
		<ChartTip x={hv.x} y={hv.y} flip={hv.flip} value="{hover.percent.toFixed(1)}%" label={short(hover.date)} color={gradeColor(hover.percent)} />
	{/if}
	{#if baseline?.length && points.length}
		<p class="legend small faint">
			<span><i class="sw" style:border-color={gradeColor(last?.percent)}></i>What-if</span>
			<span><i class="sw dash"></i>Actual</span>
		</p>
	{/if}
</div>

<style>
	.wrap { position: relative; width: 100%; }
	.legend { display: flex; justify-content: flex-end; gap: 14px; margin: 4px 0 0; font-size: 0.75rem; }
	.legend span { display: inline-flex; align-items: center; gap: 6px; }
	.sw { width: 18px; border-top: 2px solid; }
	.sw.dash { border-top: 1.5px dashed var(--text-3); }
	.draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.1s 0.15s cubic-bezier(0.5, 0, 0.2, 1) forwards; }
	.pt { animation: pop 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3) both; transform-box: fill-box; transform-origin: center; }
</style>
