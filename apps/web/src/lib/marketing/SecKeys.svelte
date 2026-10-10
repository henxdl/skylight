<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// which keys exist at each storage level and what they open, same facts as the tier table
	const LEVELS = [
		{
			tier: 'Guest',
			login: 'Never stored',
			grades: 'On this device only',
			note: 'Nothing is saved on my server.',
			main: false,
			srv: false
		},
		{
			tier: 'Saved & encrypted',
			login: 'Encrypted',
			grades: 'Encrypted',
			note: "Readable only while you're signed in.",
			main: true,
			srv: false
		},
		{
			tier: 'Background alerts',
			login: 'Encrypted, plus a server-key copy',
			grades: 'Encrypted, plus a server-key copy',
			note: "The default for new accounts. My server can open it to check while you're away.",
			main: true,
			srv: true
		}
	];

	const MAIN = [
		'Your Skylight password',
		'A key made from your password',
		'A data key made just for you',
		'Your Skyward login and grades, AES-256-GCM encrypted'
	];
	const SRV = ["My server's secret", 'A second copy of your key'];

	let { sel = $bindable(0) }: { sel?: number } = $props();

	const lv = $derived(LEVELS[sel] ?? LEVELS[0]!);

	let tabs: HTMLButtonElement[] = [];

	function onkey(e: KeyboardEvent) {
		const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
		if (!d) return;
		e.preventDefault();
		sel = (sel + d + LEVELS.length) % LEVELS.length;
		tabs[sel]?.focus();
	}
</script>

<div class="keys">
	<div class="tabs" role="tablist" aria-label="Storage level" tabindex="-1" onkeydown={onkey}>
		{#each LEVELS as l, i (l.tier)}
			<button
				bind:this={tabs[i]}
				type="button"
				role="tab"
				id="seckey-tab-{i}"
				class="tab"
				class:on={sel === i}
				aria-selected={sel === i}
				aria-controls="seckey-panel"
				tabindex={sel === i ? 0 : -1}
				onclick={() => (sel = i)}>{l.tier}</button
			>
		{/each}
	</div>

	<div class="panel" id="seckey-panel" role="tabpanel" aria-labelledby="seckey-tab-{sel}">
		<ol class="chain" aria-label="Your password to your data">
			{#each MAIN as t, i (t)}
				<li class="node" class:off={!lv.main} style:--i={i}>
					<span class="n">{i + 1}</span>
					<span class="t">{t}</span>
					{#if !lv.main}<span class="sr">(not used at this level)</span>{/if}
				</li>
			{/each}
		</ol>
		<ol class="chain srv" aria-label="My server's copy">
			{#each SRV as t, i (t)}
				<li class="node warn" class:off={!lv.srv} style:--i={i + 1}>
					<span class="t">{t}</span>
					{#if !lv.srv}<span class="sr">(not used at this level)</span>{/if}
				</li>
			{/each}
		</ol>
		<p class="sum" aria-live="polite">
			<strong>{lv.note}</strong>
			<span>Skyward login: {lv.login}. Grades: {lv.grades}.</span>
		</p>
	</div>
</div>

<style>
	.keys { display: grid; gap: 14px; }
	.tabs { display: flex; flex-wrap: wrap; gap: 8px; }
	.tab {
		padding: 8px 14px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-2);
		font: inherit;
		font-size: 0.88rem;
		font-weight: 500;
		cursor: pointer;
		transition:
			background 0.2s ease,
			color 0.2s ease,
			border-color 0.2s ease;
	}
	.tab:hover { color: var(--text); border-color: var(--text-3); }
	.tab.on { background: var(--text); color: var(--bg); border-color: var(--text); }
	.tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.panel {
		display: grid;
		gap: 22px;
		padding: 18px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.chain {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 26px;
	}
	.node {
		position: relative;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid var(--text-3);
		border-radius: 12px;
		background: var(--surface-2);
		font-size: 0.88rem;
		line-height: 1.4;
	}
	.node.warn { border-color: color-mix(in srgb, var(--warn) 55%, var(--border)); }
	.node.off { border-style: dashed; border-color: var(--border); opacity: 0.45; }
	.n {
		flex: none;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 999px;
		background: var(--border);
		color: var(--text-2);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
	.t { min-width: 0; }
	/* arrow to the next node, down on phones and right on wide screens */
	.node:not(:last-child)::after {
		content: '\2193';
		position: absolute;
		left: 50%;
		top: 100%;
		translate: -50% 2px;
		color: var(--text-3);
		line-height: 22px;
	}
	.sum { display: grid; gap: 4px; color: var(--text-2); font-size: 0.9rem; line-height: 1.5; }
	.sum strong { color: var(--text); }
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	@media (prefers-reduced-motion: no-preference) {
		.node {
			transition:
				opacity 0.4s ease,
				border-color 0.4s ease;
			transition-delay: calc(var(--i) * 70ms);
		}
	}
	@media (min-width: 720px) {
		.chain { grid-template-columns: repeat(4, 1fr); gap: 28px; }
		.node { align-items: flex-start; min-height: 100%; }
		.node:not(:last-child)::after {
			content: '\2192';
			left: 100%;
			top: 50%;
			translate: 4px -50%;
			line-height: 1;
		}
		.srv .node:nth-child(1) { grid-column: 2; }
		.srv .node:nth-child(2) { grid-column: 3; }
		/* the copy sits under the data key it duplicates */
		.srv .node:nth-child(2)::before {
			content: '\2191';
			position: absolute;
			left: 50%;
			bottom: 100%;
			translate: -50% -2px;
			color: var(--text-3);
			line-height: 22px;
		}
	}
</style>
