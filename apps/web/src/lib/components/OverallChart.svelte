<script lang="ts">
	import { backOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import { gradeColor } from '$lib/color';
	import { ms } from '$lib/motion';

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

	// one point per assignment would pack dozens of overlapping labels, so only a few stay
	const MAX_LABELS = 5;
	const labelStep = $derived(Math.max(1, Math.ceil(points.length / MAX_LABELS)));
	const showLabel = (i: number) => i === 0 || i === points.length - 1 || i % labelStep === 0;
	const MAX_MARKERS = 24;
	const markerStep = $derived(Math.max(1, Math.ceil(points.length / MAX_MARKERS)));
	const showMarker = (i: number) => i === points.length - 1 || i % markerStep === 0;

	// nearest point by x only, so the whole plot width is live; the svg letterboxes (aspect ratio is
	// kept), so pointer math and tooltip position use the actual rendered rect, not the box
	let svg = $state<SVGSVGElement | null>(null);
	let at = $state<number | null>(null);
	let hx = $state(0);
	let hy = $state(0);
	function onMove(e: PointerEvent) {
		if (!svg || points.length < 2) return;
		const rect = svg.getBoundingClientRect();
		const k = Math.min(rect.width / W, rect.height / H);
		const ox = (rect.width - W * k) / 2;
		const oy = (rect.height - H * k) / 2;
		const x = (e.clientX - rect.left - ox) / k;
		let best = 0;
		let dist = Infinity;
		for (let i = 0; i < points.length; i++) {
			const d = Math.abs(px(i) - x);
			if (d < dist) {
				dist = d;
				best = i;
			}
		}
		at = best;
		hx = px(best) * k + ox;
		hy = py(points[best]!.percent) * k + oy;
	}
	function onLeave() {
		at = null;
	}
	const hover = $derived(at != null ? points[at] : null);
	const hoverPt = $derived(at != null ? pts[at] : null);
	const hoverRight = $derived(hoverPt != null && hoverPt.x > W * 0.65);
</script>

<div class="wrap">
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		role="img"
		aria-label="Overall average over time"
		class="chart"
		onpointermove={onMove}
		onpointerleave={onLeave}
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
			{#if hoverPt}
				<g in:fade={{ duration: ms(120) }} out:fade={{ duration: ms(100) }}>
					<line
						class="hoverline"
						x1={hoverPt.x}
						x2={hoverPt.x}
						y1={T}
						y2={baseline}
						stroke="var(--text-3)"
						stroke-width="1"
						stroke-dasharray="3 3"
					/>
					<circle
						class="hoverdot"
						cx={hoverPt.x}
						cy={hoverPt.y}
						r="4.5"
						fill={gradeColor(hover!.percent)}
						stroke="var(--surface)"
						stroke-width="2"
					/>
				</g>
			{/if}
		{:else}
			<text x={W / 2} y={H / 2} text-anchor="middle" fill="var(--text-3)" font-size="12"
				>No graded periods yet</text
			>
		{/if}
	</svg>
	{#if hover && hoverPt}
		<div
			class="tip"
			class:right={hoverRight}
			style:left="{hx}px"
			style:top="{hy}px"
			in:scale={{ duration: ms(220), start: 0.75, easing: backOut }}
			out:fade={{ duration: ms(100) }}
		>
			<strong class="num" style:color={gradeColor(hover.percent)}>{hover.percent.toFixed(1)}%</strong>
			<span>{hover.label}</span>
		</div>
	{/if}
</div>

<style>
	.chart { width: 100%; height: 100%; display: block; }
	/* glide between points, the g's fade only covers entering and leaving the chart */
	.hoverline { transition: x1 0.12s ease, x2 0.12s ease; }
	.hoverdot { transition: cx 0.12s ease, cy 0.12s ease, fill 0.12s ease; }
	.wrap { position: relative; width: 100%; height: 100%; }
	/* left/top are already in rendered pixels, corrected for letterboxing */
	.tip {
		position: absolute;
		z-index: 1;
		transition: left 0.12s ease, top 0.12s ease;
		transform: translate(-50%, -100%) translateY(-10px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		padding: 5px 9px;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		font-size: 0.78rem;
		white-space: nowrap;
		pointer-events: none;
	}
	.tip.right { transform: translate(-80%, -100%) translateY(-10px); }
	.tip strong { font-weight: 700; font-size: 0.85rem; }
	.tip span { color: var(--text-3); font-size: 0.7rem; }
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
	.fill { opacity: 0; animation: fillIn 0.9s 0.25s ease forwards; }
	@keyframes fillIn { to { opacity: 1; } }
</style>
