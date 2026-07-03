<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import MockFrame from '$lib/marketing/MockFrame.svelte';

	const FEED = [
		{
			course: 'AP Calculus BC',
			what: '100 on Unit 2 Exam',
			from: '90.3',
			to: '91.5',
			delta: '+1.2',
			when: '2m',
			up: true
		},
		{
			course: 'AP Calculus BC',
			what: '44/50 on Derivative quiz',
			from: '91.5',
			to: '91.1',
			delta: '−0.4',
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
	<ul class="feed">
		{#each FEED as e (e.what)}
			<li>
				<span class="ico" class:up={e.up}><Icon name="bell" size={15} /></span>
				<span class="text">
					<strong>{e.course}</strong>
					<span class="sub">{e.what}</span>
				</span>
				<span class="right">
					<span class="move" class:down={!e.up}>
						<span class="nums">{e.from} → {e.to}</span>
						<span class="chip">{e.delta}</span>
					</span>
					<span class="when">{e.when}</span>
				</span>
			</li>
		{/each}
	</ul>
	<p class="foot">Every change also lands in your browser or on your phone, in the same shape.</p>
</MockFrame>

<style>
	.feed {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 6px;
	}
	.feed li {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
		border-radius: 11px;
		background: var(--surface-2);
	}
	.ico {
		width: 30px;
		height: 30px;
		border-radius: 9px;
		display: grid;
		place-items: center;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-3);
	}
	.ico.up {
		color: var(--good);
		border-color: color-mix(in srgb, var(--good) 40%, var(--border));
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
		gap: 2px;
	}
	.move {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 0.74rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-2);
		white-space: nowrap;
	}
	.move .chip {
		padding: 1px 6px;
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
		font-size: 0.72rem;
		color: var(--text-3);
		white-space: nowrap;
	}

	@media (max-width: 420px) {
		.move .nums {
			display: none;
		}
	}
	.foot {
		margin: 14px 0 0;
		font-size: 0.8rem;
		color: var(--text-3);
		line-height: 1.5;
	}
</style>
