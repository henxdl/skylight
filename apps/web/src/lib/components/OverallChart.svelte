<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import ChartCursor from '$lib/components/ChartCursor.svelte';
	import ChartTip from '$lib/components/ChartTip.svelte';
	import { ChartHover } from '$lib/chart.svelte';
	import { gradeColor } from '$lib/color';

	let { points }: { points: Array<{ label: string; percent: number }> } = $props();

	const W = 300,
		H = 120,
		L = 30,
		R = 12,
		T = 10,
		B = 24;

	const lo = $derived(
		points.length
			? Math.max(0, Math.floor((Math.min(...points.map((p) => p.percent)) - 5) / 10) * 10)
			: 60
	);
	const hi = $derived(
		points.length
			? Math.max(100, Math.ceil(Math.max(...points.map((p) => p.percent)) / 10) * 10)
			: 100
	);
	const step = $derived(hi - lo <= 20 ? 5 : 10);
	const yTicks = $derived(
		Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step)
	);

	const px = (i: number) =>
		points.length < 2 ? (L + W - R) / 2 : L + (i / (points.length - 1)) * (W - L - R);
	const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

	// catmull-rom -> cubic bezier, a flowing curve through the same points
	function smooth(pts: { x: number; y: number }[]): string {
		if (pts.length < 2) return '';
		const first = pts[0]!;
		if (pts.length === 2) {
			const second = pts[1]!;
			return `M${first.x.toFixed(1)},${first.y.toFixed(1)}L${second.x.toFixed(1)},${second.y.toFixed(1)}`;
		}
		let d = `M${first.x.toFixed(1)},${first.y.toFixed(1)}`;
		for (let i = 0; i < pts.length - 1; i++) {
			const p1 = pts[i]!;
			const p2 = pts[i + 1]!;
			const p0 = pts[i - 1] ?? p1;
			const p3 = pts[i + 2] ?? p2;
			const c1x = p1.x + (p2.x - p0.x) / 6;
			const c1y = p1.y + (p2.y - p0.y) / 6;
			const c2x = p2.x - (p3.x - p1.x) / 6;
			const c2y = p2.y - (p3.y - p1.y) / 6;
			d += `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
		}
		return d;
	}

	const pts = $derived(points.map((p, i) => ({ x: px(i), y: py(p.percent) })));
	const path = $derived(smooth(pts));
	const baseline = H - B;
	const area = $derived(
		pts.length > 1
			? `${smooth(pts)}L${pts[pts.length - 1]!.x.toFixed(1)},${baseline}L${pts[0]!.x.toFixed(1)},${baseline}Z`
			: ''
	);
	const gid = `oc-${Math.random().toString(36).slice(2)}`;
	const last = $derived(points.at(-1));

	// one label per assignment would overlap into dozens, keep a handful
	const MAX_LABELS = 5;
	const labelStep = $derived(Math.max(1, Math.ceil(points.length / MAX_LABELS)));
	const showLabel = (i: number) => i === 0 || i === points.length - 1 || i % labelStep === 0;
	// markers thin out the same way past a point; the line already carries the full shape
	const MAX_MARKERS = 24;
	const markerStep = $derived(Math.max(1, Math.ceil(points.length / MAX_MARKERS)));
	const showMarker = (i: number) => i === points.length - 1 || i % markerStep === 0;

	const hv = new ChartHover(W, H);
	const hover = $derived(hv.idx != null ? points[hv.idx] : null);
	// value read back off the curve at the shown y, not the nearest point's own value
	const hoverPct = $derived(lo + (1 - (hv.v - T) / (H - T - B)) * (hi - lo));
</script>

<div class="wrap">
<svg
	bind:this={hv.svg}
	viewBox="0 0 {W} {H}"
	role="img"
	aria-label="Overall average over time"
	style="width:100%;height:100%;display:block;touch-action:pan-y"
	onpointermove={(e) => hv.move(e, pts.map((p) => p.x), pts.map((p) => p.y), true)}
	onpointerleave={hv.leave}
>
	<defs>
		<linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
			<stop offset="0%" stop-color={gradeColor(last?.percent)} stop-opacity="0.22" />
			<stop offset="100%" stop-color={gradeColor(last?.percent)} stop-opacity="0" />
		</linearGradient>
	</defs>
	{#each yTicks as v (v)}
		<line x1={L} x2={W - R} y1={py(v)} y2={py(v)} stroke="var(--border)" stroke-width="1" />
		<text x={L - 6} y={py(v) + 4} text-anchor="end" font-size="11" fill="var(--text-3)">{v}</text>
	{/each}
	{#each points as p, i (p.label)}
		{#if showLabel(i)}
			<text x={px(i)} y={H - 6} text-anchor="middle" font-size="11" fill="var(--text-3)"
				>{p.label}</text
			>
		{/if}
	{/each}
	{#if points.length}
		{#if points.length > 1}
			<path d={area} class="fill" fill="url(#{gid})" stroke="none" />
			<path
				d={path}
				pathLength="1"
				class="draw"
				fill="none"
				stroke={gradeColor(last?.percent)}
				stroke-width="2.25"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{/if}
		{#each points as p, i (p.label)}
			{#if showMarker(i)}
				<circle
					class="pt"
					style:animation-delay="{0.5 + i * 0.06}s"
					cx={px(i)}
					cy={py(p.percent)}
					r="3.5"
					fill="var(--surface)"
					stroke={gradeColor(p.percent)}
					stroke-width="1.5"
				/>
			{/if}
		{/each}
		{#if hover}
			<ChartCursor x={hv.u} y={hv.v} top={T} bottom={baseline} color={gradeColor(hoverPct)} />
		{/if}
	{:else}
		<text x={W / 2} y={H / 2} text-anchor="middle" fill="var(--text-3)" font-size="12"
			>No grading periods with grades yet</text
		>
	{/if}
</svg>
{#if hover}
		<ChartTip x={hv.x} y={hv.y} flip={hv.flip} value="{hoverPct.toFixed(1)}%" label={hover.label} color={gradeColor(hoverPct)} />
	{/if}
</div>

<style>
	.wrap { position: relative; width: 100%; height: 100%; }
	.draw {
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: draw 1.1s 0.15s cubic-bezier(0.5, 0, 0.2, 1) forwards;
	}
	.pt {
		animation: pop 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
		transform-box: fill-box;
		transform-origin: center;
	}
	.fill {
		opacity: 0;
		animation: fillIn 0.9s 0.25s ease forwards;
	}
	@keyframes fillIn {
		to {
			opacity: 1;
		}
	}
</style>
