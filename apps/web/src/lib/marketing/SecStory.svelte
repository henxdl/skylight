<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// the login's path in order, steps scroll past a pinned three.js scene
	import { onMount } from 'svelte';
	import { reducedMotion } from '$lib/motion';
	import type { StoryView } from '$lib/marketing/secStory3d';

	const STEPS: ReadonlyArray<{ h: string; p: string }> = [
		{
			h: 'You give Skylight your Skyward login',
			p: "You sign up with your Skyward username and password, and pick a Skylight password. They're sent over HTTPS."
		},
		{
			h: 'Skylight signs in to Skyward for you',
			p: 'The server signs in the way your browser would, then reads your grades, attendance, schedule and history.'
		},
		{
			h: 'Your password becomes a key',
			p: 'Your Skylight password goes through 600,000 rounds of PBKDF2-SHA256. Anyone guessing it has to do the same for every guess.'
		},
		{
			h: 'A random key locks your data',
			p: 'Your account gets its own random key. It locks your Skyward login and grades with AES-256-GCM, the cipher approved for top secret US government data.'
		},
		{
			h: 'Your password locks that key',
			p: 'The random key is then locked with the one made from your password.'
		},
		{
			h: 'Only locked data is stored',
			p: "The database gets your locked data and the locked key. The key from your password is never stored. It stays in your encrypted session cookie while you're signed in."
		},
		{
			h: 'A wrong password opens nothing',
			p: 'It makes a different key, and nothing comes back. A long, unusual password is very hard to guess.'
		},
		{
			h: 'Push needs a second key',
			p: "To check for grades while you're away, the server keeps another copy of your key, locked with a server secret. Someone with both the database and that secret could read your Skyward login. Removing your last push device in Settings deletes the copy."
		}
	];

	let root = $state<HTMLElement>();
	let host = $state<HTMLElement>();
	let els = $state<HTMLElement[]>([]);
	let cur = $state(0);
	let live = $state(false);
	let flat = $state(false);

	onMount(() => {
		let view: StoryView | null = null;
		let dead = false;
		let raf = 0;
		const still = reducedMotion();
		const wide = matchMedia('(min-width: 900px)');

		// lower on phones since the scene is pinned above the text
		function progress(): number {
			const a = innerHeight * (wide.matches ? 0.5 : 0.72);
			const cs = els.map((e) => {
				const r = e.getBoundingClientRect();
				return r.top + r.height / 2;
			});
			if (!cs.length || a <= cs[0]!) return 0;
			for (let i = 0; i < cs.length - 1; i++) {
				const c0 = cs[i]!;
				const c1 = cs[i + 1]!;
				if (a < c1) return i + (a - c0) / (c1 - c0);
			}
			return cs.length - 1;
		}

		function tick() {
			raf = 0;
			const t = progress();
			cur = Math.round(t);
			view?.set(t);
		}
		const onScroll = () => {
			raf ||= requestAnimationFrame(tick);
		};
		addEventListener('scroll', onScroll, { passive: true });
		addEventListener('resize', onScroll, { passive: true });
		tick();

		const seen = new IntersectionObserver(([e]) => view?.active(!!e?.isIntersecting));
		const mo = new MutationObserver(() => view?.theme());

		// waits for idle so the hero text paints before three.js parses
		const near = new IntersectionObserver(
			([e]) => {
				if (!e?.isIntersecting) return;
				near.disconnect();
				const go = async () => {
					try {
						const { mountStory } = await import('./secStory3d');
						if (dead || !host) return;
						view = mountStory(host, still);
					} catch {
						view = null;
					}
					if (dead) return view?.destroy();
					if (!view) {
						flat = true;
						return;
					}
					live = true;
					tick();
					if (root) seen.observe(root);
					mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
					void document.fonts?.ready.then(() => view?.theme());
				};
				if ('requestIdleCallback' in window) requestIdleCallback(() => void go(), { timeout: 800 });
				else setTimeout(() => void go(), 50);
			},
			{ rootMargin: '50% 0px' }
		);
		if (root) near.observe(root);

		return () => {
			dead = true;
			cancelAnimationFrame(raf);
			removeEventListener('scroll', onScroll);
			removeEventListener('resize', onScroll);
			near.disconnect();
			seen.disconnect();
			mo.disconnect();
			view?.destroy();
		};
	});
</script>

<section class="story" class:flat bind:this={root} aria-label="What happens to your login, step by step">
	<div class="wrap grid">
		<div class="stage" aria-hidden="true">
			<div class="cv" class:live bind:this={host}></div>
			<div class="rail">
				<span class="num cnt">{cur + 1} / {STEPS.length}</span>
				{#each STEPS as s, i (s.h)}<i class:on={cur === i} class:past={i < cur}></i>{/each}
			</div>
		</div>
		<ol class="steps">
			{#each STEPS as s, i (s.h)}
				<li class="step" class:on={cur === i} bind:this={els[i]}>
					<span class="n num">{String(i + 1).padStart(2, '0')}</span>
					<h2>{s.h}</h2>
					<p>{s.p}</p>
				</li>
			{/each}
		</ol>
	</div>
</section>

<style>
	.story { position: relative; padding-bottom: clamp(24px, 6vh, 64px); }
	.grid { display: grid; }
	.stage {
		position: sticky;
		top: 60px;
		z-index: 2;
		height: 44svh;
		background: var(--bg);
	}
	/* steps slide under the pinned scene on phones, the fade hides the hard edge */
	.stage::after {
		content: '';
		position: absolute;
		inset: 100% 0 auto;
		height: 28px;
		background: linear-gradient(var(--bg), transparent);
		pointer-events: none;
	}
	.cv {
		position: absolute;
		inset: 0;
		opacity: 0;
		transition: opacity 0.8s ease;
	}
	.cv.live { opacity: 1; }
	.cv :global(canvas) { display: block; width: 100%; height: 100%; }
	.rail {
		position: absolute;
		left: 0;
		bottom: 8px;
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.rail i {
		width: 14px;
		height: 3px;
		border-radius: 999px;
		background: var(--border);
		transition:
			width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			background 0.3s ease;
	}
	.rail i.past { background: var(--text-3); }
	.rail i.on { width: 26px; background: var(--text); }
	.cnt { margin-right: 6px; font-size: var(--fs-sm); color: var(--text-3); }
	.num {
		font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
		font-variant-numeric: tabular-nums;
	}
	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		position: relative;
		z-index: 1;
	}
	.step {
		display: grid;
		align-content: center;
		justify-items: start;
		gap: 10px;
		min-height: 64svh;
		padding: 24px 0;
		opacity: 0.32;
		transition: opacity 0.4s ease;
	}
	.step.on { opacity: 1; }
	.step:first-child { min-height: 50svh; }
	.step:last-child { min-height: 70svh; }
	.n { font-size: var(--fs-sm); color: var(--text-3); }
	h2 { margin: 0; font-size: clamp(1.25rem, 3.2vw, 1.75rem); line-height: 1.2; max-width: 22ch; }
	p { margin: 0; max-width: 46ch; color: var(--text-2); line-height: 1.65; }
	.flat .stage { display: none; }
	.flat .step { min-height: 0; opacity: 1; }
	@media (min-width: 900px) {
		.grid {
			grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
			gap: 40px;
		}
		.stage {
			order: 2;
			height: calc(100svh - 60px);
			background: none;
		}
		.stage::after { display: none; }
		.rail { bottom: 28px; left: 8px; }
		.steps { order: 1; }
		.step { min-height: 86svh; }
		.step:first-child { min-height: 70svh; }
		.step:last-child { min-height: 92svh; }
	}
	@media (prefers-reduced-motion: reduce) {
		.cv,
		.step,
		.rail i { transition: none; }
	}
</style>
