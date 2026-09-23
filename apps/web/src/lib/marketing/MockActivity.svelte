<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import MockFrame from '$lib/marketing/MockFrame.svelte';

	// calculus numbers match MockCourse (60% major, 40% minor), so the feed adds up
	const FEED = [
		{
			course: 'AP Calculus BC',
			what: '100 on Unit 2 Exam',
			from: '88.8',
			to: '92.4',
			delta: '+3.6',
			when: '2m',
			up: true
		},
		{
			course: 'AP Calculus BC',
			what: '44/50 on Derivative quiz',
			from: '90.1',
			to: '88.8',
			delta: '−1.3',
			when: '1h',
			up: false
		},
		{
			course: 'AP Physics 1',
			what: '96 on Lab report',
			from: '87.4',
			to: '88.2',
			delta: '+0.8',
			when: '3h',
			up: true
		},
		{
			course: 'English III',
			what: '88 on Essay 2',
			from: '95.4',
			to: '94.9',
			delta: '−0.5',
			when: 'Yesterday',
			up: false
		}
	];
</script>

<MockFrame crumb="Activity">
	<div class="push">
		<span class="logo"><Icon name="bell" size={16} /></span>
		<span class="ptext">
			<span class="phead"><strong>Skylight</strong><span class="faint">now</span></span>
			<span class="pbody">AP Calculus BC: 100 on Unit 2 Exam. Your grade is 92.4.</span>
		</span>
	</div>

	<ul class="feed">
		{#each FEED as e (e.what)}
			<li>
				<span class="ico" class:down={!e.up}>
					<span class="arr"><Icon name="arrow" size={14} /></span>
				</span>
				<span class="text">
					<strong>{e.course}</strong>
					<span class="sub">{e.what}</span>
				</span>
				<span class="right">
					<span class="move" class:down={!e.up}>
						<span class="nums">{e.from} → <b>{e.to}</b></span>
						<span class="chip">{e.delta}</span>
					</span>
					<span class="when">{e.when}</span>
				</span>
			</li>
		{/each}
	</ul>
</MockFrame>

<style>
	.push {
		display: flex;
		align-items: center;
		gap: 11px;
		padding: 11px 13px;
		margin-bottom: 14px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.logo {
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: 9px;
		display: grid;
		place-items: center;
		background: var(--accent);
		color: var(--accent-text);
	}
	.ptext {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.phead {
		display: flex;
		align-items: baseline;
		gap: 8px;
		font-size: 0.78rem;
	}
	.phead .faint {
		font-size: 0.7rem;
	}
	.pbody {
		font-size: 0.8rem;
		line-height: 1.4;
		color: var(--text-2);
	}

	.feed {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
	}
	.feed li {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 12px;
		padding: 11px 2px;
		border-top: 1px solid var(--border);
	}
	.feed li:first-child {
		border-top: 0;
	}
	.ico {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		color: var(--good);
		background: color-mix(in srgb, var(--good) 14%, transparent);
	}
	.ico.down {
		color: var(--bad);
		background: color-mix(in srgb, var(--bad) 14%, transparent);
	}
	/* the arrow icon points right, turn it to read as up or down */
	.arr {
		display: grid;
		transform: rotate(-90deg);
	}
	.ico.down .arr {
		transform: rotate(90deg);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.text strong {
		font-size: 0.85rem;
		font-weight: 600;
	}
	.sub {
		font-size: 0.75rem;
		color: var(--text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.right {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 3px;
	}
	.move {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 0.74rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-3);
		white-space: nowrap;
	}
	.move b {
		color: var(--text);
		font-weight: 600;
	}
	.move .chip {
		min-width: 3.2em;
		text-align: center;
		padding: 2px 7px;
		border-radius: 999px;
		font-weight: 700;
		color: var(--good);
		background: color-mix(in srgb, var(--good) 15%, transparent);
	}
	.move.down .chip {
		color: var(--bad);
		background: color-mix(in srgb, var(--bad) 15%, transparent);
	}
	.when {
		font-size: 0.7rem;
		color: var(--text-3);
		white-space: nowrap;
	}

	@media (max-width: 420px) {
		.move .nums {
			display: none;
		}
	}
</style>
