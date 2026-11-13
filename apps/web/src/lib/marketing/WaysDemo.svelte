<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gradeColor, letter } from '$lib/color';
	import { loadMotion } from '$lib/marketing/anim';
	import Logo from '$lib/marketing/Logo.svelte';

	const WAYS = [
		{
			name: 'In Skyward',
			steps: [
				'Sign in to ClassLink.',
				'Sign in through the district.',
				'Sign in to Skyward.',
				'Open each screen to find the number you wanted.'
			]
		},
		{
			name: 'In Skylight',
			steps: [
				'Open the page.',
				'Your grades, GPA and recent changes are on one screen.'
			]
		}
	];

	const SCREENS = [
		{ name: 'ClassLink', table: false, rot: -4 },
		{ name: 'District sign-in', table: false, rot: -1.5 },
		{ name: 'Skyward', table: false, rot: 1 },
		{ name: 'Skyward', table: true, rot: 3 }
	];

	const CLASSES = [
		{ name: 'AP Calculus BC', percent: 98.7 },
		{ name: 'AP Physics 1', percent: 88.2 },
		{ name: 'English III', percent: 94.9 }
	];

	const REST = `${SCREENS.length} screens`;

	let root: HTMLElement;
	let ready = $state(false);

	$effect(() => {
		let dead = false;
		let undo = () => {};

		void loadMotion().then((m) => {
			if (dead) return;
			if (!m || !matchMedia('(scripting: enabled)').matches) {
				ready = true;
				return;
			}
			const { gsap, ScrollTrigger } = m;
			const q = gsap.utils.selector(root);
			const scr = q('.scr');
			const cap = q('.cap.a')[0]!;
			const count = q('.count.a')[0]!;
			const side = q('.side.b')[0]!;
			const card = q('.sky')[0]!;
			const badge = q('.count.b')[0]!;
			let done = false;

			const mid = (el: Element) => {
				const r = el.getBoundingClientRect();
				return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
			};
			const ends = () => {
				gsap.set([...scr, side], { x: 0, y: 0 });
				const d = mid(q('.deck')[0]!);
				const k = mid(card);
				const c = { x: (d.x + k.x) / 2, y: (d.y + k.y) / 2 };
				return {
					card: { x: c.x - k.x, y: c.y - k.y },
					scr: scr.map((el, i) => {
						const p = mid(el);
						return { x: c.x - p.x - (SCREENS.length - i) * 9, y: c.y - p.y + (SCREENS.length - i) * 7, rotation: -SCREENS[i]!.rot - (SCREENS.length - i) * 1.5 };
					})
				};
			};

			const ctx = gsap.context(() => {
				gsap.set(scr, { autoAlpha: 0, x: 26, y: -30, rotation: 8, scale: 0.92 });
				gsap.set(side, { autoAlpha: 0 });
				count.textContent = '';

				const tl = gsap.timeline({ paused: true });
				scr.forEach((el, i) => {
					tl.to(el, { autoAlpha: 1, x: 0, y: 0, rotation: 0, scale: 1, duration: 0.55, ease: 'back.out(1.5)' }, i * 0.5).call(
						() => {
							count.textContent = `${i + 1} of ${SCREENS.length}`;
						},
						[],
						i * 0.5 + 0.1
					);
				});
				tl.call(
					() => {
						ctx.add(() => {
							const e = ends();
							gsap
								.timeline({ onComplete: () => (done = true) })
								.to(cap, { autoAlpha: 0, duration: 0.3 }, 0)
								.to(scr, { x: (i: number) => e.scr[i]!.x, y: (i: number) => e.scr[i]!.y, rotation: (i: number) => e.scr[i]!.rotation, scale: 0.94, duration: 0.85, ease: 'power3.inOut', stagger: 0.06 }, 0)
								.fromTo(side, { autoAlpha: 0, x: e.card.x, y: e.card.y + 26, scale: 0.95 }, { autoAlpha: 1, y: e.card.y, scale: 1, duration: 0.75, ease: 'power3.out' }, 0.5)
								.fromTo(badge, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'back.out(2.2)' }, 1);
						});
					},
					[],
					`+=0.7`
				);

				ScrollTrigger.create({ trigger: root, start: 'top 72%', end: 'max', once: true, onEnter: () => void tl.play() });
			}, root);

			// the end state is in pixels, so a resize after it re-measures
			const onResize = () => {
				if (!done) return;
				const e = ends();
				gsap.set(side, e.card);
				scr.forEach((el, i) => gsap.set(el, { x: e.scr[i]!.x, y: e.scr[i]!.y }));
			};
			addEventListener('resize', onResize);

			ready = true;
			undo = () => {
				removeEventListener('resize', onResize);
				ctx.revert();
				count.textContent = REST;
			};
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div class="ways" class:ready bind:this={root} data-nosnippet>
	<div class="stage" aria-hidden="true">
		<div class="side a">
			<p class="cap a"><span>In Skyward</span><span class="count a num">{REST}</span></p>
			<div class="deck">
				{#each SCREENS as s, i (i)}
					<div class="scr" style:--i={i} style:rotate="{s.rot}deg">
						<div class="tb"><span class="dot"></span>{s.name}</div>
						{#if s.table}
							<div class="tbl">{#each [0, 1, 2, 3] as r (r)}<span class="tr"></span>{/each}</div>
						{:else}
							<div class="form"><span class="field"></span><span class="field"></span><span class="go"></span></div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
		<div class="side b">
			<p class="cap"><span>In Skylight</span><span class="count b num">1 screen</span></p>
			<div class="card sky">
				<div class="tb"><Logo size={14} />Skylight</div>
				{#each CLASSES as c (c.name)}
					<div class="row">
						<span class="cn">{c.name}</span>
						<span class="pct num" style:color={gradeColor(c.percent)}>{c.percent.toFixed(1)}</span>
						<span class="lt">{letter(c.percent)}</span>
					</div>
				{/each}
			</div>
		</div>
	</div>

	<div class="lists">
		{#each WAYS as w (w.name)}
			<div class="list">
				<h3>{w.name}</h3>
				<ol>
					{#each w.steps as s (s)}<li>{s}</li>{/each}
				</ol>
			</div>
		{/each}
	</div>
</div>

<style>
	.ways {
		container-type: inline-size;
		display: grid;
		gap: 28px;
		min-width: 0;
	}
	@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
		.ways:not(.ready) .stage { visibility: hidden; }
	}
	.stage {
		display: grid;
		gap: 28px;
		justify-items: center;
	}
	.side {
		position: relative;
		width: 100%;
		max-width: 300px;
		display: grid;
		gap: 12px;
		align-content: start;
	}
	.side.a { z-index: 1; }
	.side.b { z-index: 2; }
	.cap {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		font-size: 0.8rem;
		font-weight: 600;
	}
	.count {
		color: var(--text-3);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}

	.deck {
		position: relative;
		height: 204px;
	}
	.scr {
		position: absolute;
		left: calc(var(--i) * 14px);
		top: calc(var(--i) * 24px);
		width: calc(100% - 42px);
		height: 132px;
		display: flex;
		flex-direction: column;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		box-shadow: var(--m-lift-2, 0 14px 30px rgb(0 0 0 / 0.3));
		overflow: hidden;
	}
	.tb {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 5px 9px;
		border-bottom: 1px solid var(--border);
		font-size: 0.68rem;
		color: var(--text-3);
		white-space: nowrap;
	}
	.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--m-lamp, var(--border)); }
	.form {
		flex: 1;
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 8px;
		padding: 10px;
	}
	.field { width: 72%; height: 11px; border-radius: 4px; background: var(--surface); border: 1px solid var(--border); }
	.go { width: 38%; height: 13px; border-radius: 4px; background: color-mix(in srgb, var(--text) 20%, transparent); }
	.tbl { display: grid; gap: 7px; padding: 12px 10px; }
	.tr {
		height: 9px;
		background: linear-gradient(90deg, var(--border) 0 44%, transparent 44% 54%, var(--border) 54% 72%, transparent 72% 80%, var(--border) 80%);
		border-radius: 3px;
	}

	.sky {
		padding: 0;
		overflow: hidden;
		box-shadow:
			var(--m-lift-3, 0 30px 70px rgb(0 0 0 / 0.35)),
			0 0 0 1px color-mix(in srgb, var(--text) 6%, transparent);
	}
	.sky .tb {
		font-size: 0.74rem;
		font-weight: 600;
		color: var(--text-2);
		padding: 8px 12px;
		background: var(--surface-2);
	}
	.sky .tb :global(svg) { border-radius: 4px; }
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 2.2em;
		align-items: center;
		gap: 10px;
		padding: 12px 14px;
		font-size: 0.84rem;
	}
	.row + .row { border-top: 1px solid var(--border); }
	.cn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.pct { font-weight: 700; font-variant-numeric: tabular-nums; }
	.lt {
		text-align: center;
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--text-2);
		padding: 2px 0;
		border-radius: 6px;
		background: var(--surface-2);
	}

	.lists {
		display: grid;
		gap: 16px;
		font-size: 0.84rem;
		color: var(--text-3);
	}
	.list h3 { font-size: 0.84rem; margin-bottom: 4px; color: var(--text-2); }
	.list ol {
		margin: 0;
		padding-left: 1.2em;
		display: grid;
		gap: 2px;
		line-height: 1.5;
	}

	@container (min-width: 420px) {
		.stage { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; align-items: start; }
		.lists { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
	}
</style>
