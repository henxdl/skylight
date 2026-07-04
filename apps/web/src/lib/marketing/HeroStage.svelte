<script lang="ts">
	import CountUp from '$lib/components/CountUp.svelte';
	import { tilt } from '$lib/marketing/anim';

	// entrance is plain css so it plays before gsap loads, use:tilt is pointer-only
	const LINE = 'M10 120 L54 112 L98 122 L142 98 L186 90 L230 94 L274 66 L318 54 L350 34';
	const AREA = `${LINE} L350 150 L10 150 Z`;
	const PTS = [
		[10, 120],
		[54, 112],
		[98, 122],
		[142, 98],
		[186, 90],
		[230, 94],
		[274, 66],
		[318, 54],
		[350, 34]
	];
</script>

<div class="stage">
	<div class="glow" aria-hidden="true"></div>

	<div class="mock" use:tilt={{ max: 5 }}>
		<div class="card sheet">
			<div class="sheettop">
				<span class="lamp"></span><span class="lamp"></span><span class="lamp"></span>
				<span class="crumb">Dashboard / AP Calculus BC</span>
			</div>

			<div class="body">
				<div class="hdr">
					<div>
						<p class="cname">AP Calculus BC</p>
						<p class="faint">Period 1 · 9 Weeks 2</p>
					</div>
					<div class="score">
						<strong class="num"><CountUp value={91.5} suffix="%" /></strong>
						<span class="letter">A</span>
					</div>
				</div>

				<svg class="chart" viewBox="0 0 360 150" role="img" aria-label="A sample course grade rising from about 86 percent to 91.5 percent over the grading period">
					<g class="grid" aria-hidden="true">
						<line x1="10" x2="350" y1="36" y2="36" />
						<line x1="10" x2="350" y1="76" y2="76" />
						<line x1="10" x2="350" y1="116" y2="116" />
					</g>
					<path class="area" d={AREA} />
					<path class="line" d={LINE} pathLength="1" />
					{#each PTS as [x, y], i (i)}
						<circle class="pt" cx={x} cy={y} r="3.2" style:animation-delay="{1.1 + i * 0.09}s" />
					{/each}
				</svg>

				<div class="rows">
					<div class="row">
						<span class="what">Unit 2 Exam</span>
						<span class="cat">Major · 50%</span>
						<span class="pill good">100 / 100</span>
					</div>
					<div class="row">
						<span class="what">Derivative quiz</span>
						<span class="cat">Minor · 30%</span>
						<span class="pill">44 / 50</span>
					</div>
					<div class="row ghost">
						<span class="what">What-if: next test</span>
						<span class="cat">Major · 50%</span>
						<span class="pill dashed">88 / 100</span>
					</div>
				</div>

				<div class="terms">
					<div><span class="faint">9 Weeks 1</span><strong class="num">89.4</strong></div>
					<div><span class="faint">9 Weeks 2</span><strong class="num">91.5</strong></div>
					<div><span class="faint">Sem. exam</span><strong class="faint">–</strong></div>
					<div><span class="faint">Semester</span><strong class="num">90.5</strong></div>
				</div>
			</div>
		</div>

		<span class="float f1">100 on Unit 2 Exam</span>
		<span class="float f2">Ovr 90.3 → 91.5</span>
		<span class="float f3">Computed in your browser</span>
	</div>
</div>

<style>
	.stage {
		position: relative;
		isolation: isolate;
	}
	.glow {
		position: absolute;
		inset: -12% -6% -18%;
		z-index: -1;
		background: radial-gradient(
			55% 55% at 62% 40%,
			color-mix(in srgb, var(--good) 22%, transparent),
			transparent 70%
		);
		filter: blur(46px);
		opacity: 0.85;
		animation: breathe 9s ease-in-out infinite alternate;
	}
	@keyframes breathe {
		from {
			transform: scale(1) translateY(0);
			opacity: 0.6;
		}
		to {
			transform: scale(1.12) translateY(-10px);
			opacity: 0.95;
		}
	}

	.mock {
		position: relative;
		will-change: transform;
	}
	.sheet {
		padding: 0;
		overflow: hidden;
		box-shadow: 0 30px 70px rgb(0 0 0 / 0.16);
		animation: rise 0.8s 0.1s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.sheettop {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 11px 14px;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
	}
	.lamp {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--border);
	}
	.crumb {
		margin-left: 10px;
		font-size: 0.74rem;
		color: var(--text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.body {
		padding: 18px 20px 20px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.hdr {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 14px;
	}
	.hdr .cname {
		font-size: 1.05rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		margin: 0;
	}
	.hdr .faint {
		margin: 3px 0 0;
		font-size: 0.8rem;
	}
	.score {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.score strong {
		font-size: 1.85rem;
		font-weight: 700;
		letter-spacing: -0.03em;
		color: var(--good);
		line-height: 1;
	}
	.letter {
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		border-radius: 9px;
		background: color-mix(in srgb, var(--good) 16%, transparent);
		color: var(--good);
		font-weight: 700;
		font-size: 0.95rem;
	}

	.chart {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.grid line {
		stroke: var(--border);
		stroke-width: 1;
	}
	.area {
		fill: color-mix(in srgb, var(--good) 15%, transparent);
		opacity: 0;
		animation: fade 1s 1.6s ease forwards;
	}
	.line {
		fill: none;
		stroke: var(--good);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: draw 1.8s 0.45s cubic-bezier(0.5, 0, 0.2, 1) forwards;
	}
	.pt {
		fill: var(--surface);
		stroke: var(--good);
		stroke-width: 1.8;
		transform-box: fill-box;
		transform-origin: center;
		animation: pop 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}

	.rows {
		display: grid;
		gap: 6px;
	}
	.row {
		display: grid;
		grid-template-columns: 1fr auto auto;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 0.82rem;
		animation: slide-in 0.45s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.row:nth-child(1) {
		animation-delay: 1.9s;
	}
	.row:nth-child(2) {
		animation-delay: 2.02s;
	}
	.row:nth-child(3) {
		animation-delay: 2.14s;
	}
	.row.ghost {
		background: transparent;
		border: 1px dashed var(--border);
		color: var(--text-3);
	}
	.cat {
		font-size: 0.72rem;
		color: var(--text-3);
		white-space: nowrap;
	}
	.pill {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		white-space: nowrap;
	}
	.pill.good {
		color: var(--good);
		border-color: color-mix(in srgb, var(--good) 40%, var(--border));
	}
	.pill.dashed {
		border-style: dashed;
		background: transparent;
	}

	.terms {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--border);
	}
	.terms div {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 0.72rem;
		animation: fade 0.5s 2.3s ease both;
	}
	.terms strong {
		font-size: 0.95rem;
		font-weight: 600;
	}

	.float {
		position: absolute;
		display: inline-flex;
		align-items: center;
		padding: 8px 14px;
		border-radius: 999px;
		font-size: 0.82rem;
		font-weight: 600;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.16);
		white-space: nowrap;
		animation:
			pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) both,
			float 6s ease-in-out infinite;
	}
	.f1 {
		right: -18px;
		top: 26%;
		animation-delay: 2.5s, 3s;
	}
	.f2 {
		left: -22px;
		top: 58%;
		gap: 7px;
		font-variant-numeric: tabular-nums;
		color: var(--text-2);
		animation-delay: 2.8s, 3.4s;
	}
	.f2 .chip {
		padding: 1px 7px;
		border-radius: 999px;
		font-weight: 700;
		color: var(--good);
		background: color-mix(in srgb, var(--good) 15%, transparent);
	}
	.f3 {
		right: 8%;
		bottom: -18px;
		color: var(--text-2);
		font-weight: 500;
		animation-delay: 3.1s, 3.8s;
	}

	@media (max-width: 1000px) {
		.f1 {
			right: -6px;
		}
		.f2 {
			left: -6px;
		}
	}
	@media (max-width: 560px) {
		.body {
			padding: 14px 14px 16px;
		}
		.float {
			font-size: 0.74rem;
			padding: 6px 11px;
		}
		.f1 {
			right: -4px;
			top: 20%;
		}
		.f2 {
			left: -4px;
		}
		.f3 {
			display: none;
		}
		.terms {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
