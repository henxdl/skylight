<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { rise } from '$lib/marketing/anim';

	const PUSHES = [
		{
			course: 'AP Calculus BC',
			what: '100 on Unit 2 Exam',
			from: '97.8',
			to: '98.7',
			delta: '+0.9',
			up: true,
			when: 'now'
		},
		{
			course: 'AP Physics 1',
			what: '96 on Lab report',
			from: '87.4',
			to: '88.2',
			delta: '+0.8',
			up: true,
			when: '4m ago'
		},
		{
			course: 'English III',
			what: '88 on Essay 2',
			from: '95.4',
			to: '94.9',
			delta: '−0.5',
			up: false,
			when: '1h ago'
		}
	];
</script>

<div class="phone" role="img" aria-label="A phone lock screen showing three Skylight notifications. The first reads 'AP Calculus BC, 100 on Unit 2 Exam, 97.8 to 98.7, up 0.9'">
	<div class="screen">
		<div class="statusbar" aria-hidden="true">
			<span>9:41</span>
			<span class="icons"><i></i><i></i><i class="batt"></i></span>
		</div>

		<div class="clock" aria-hidden="true">
			<span class="day">Thursday, 18 September</span>
			<span class="time">9:41</span>
		</div>

		<ul class="pushes" use:rise={{ children: true, y: 16, stagger: 0.16, start: 'top 80%' }}>
			{#each PUSHES as p (p.course)}
				<li>
					<span class="app"><Logo size={22} /></span>
					<span class="copy">
						<span class="meta"><strong>Skylight</strong><span class="when">{p.when}</span></span>
						<span class="t">{p.course}</span>
						<span class="b">{p.what}</span>
						<span class="delta" class:down={!p.up}>
							<span class="nums">{p.from} → {p.to}</span>
							<span class="chip">{p.delta}</span>
						</span>
					</span>
				</li>
			{/each}
		</ul>

		<div class="bar" aria-hidden="true"></div>
	</div>
</div>

<style>
	.phone {
		width: min(288px, 100%);
		aspect-ratio: 9 / 18.5;
		border-radius: 42px;
		padding: 9px;
		background: linear-gradient(160deg, var(--surface-2), var(--border));
		border: 1px solid var(--border);
		box-shadow: 0 34px 70px rgb(0 0 0 / 0.24);
		position: relative;
	}
	.screen {
		position: relative;
		height: 100%;
		border-radius: 34px;
		background:
			radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--good) 14%, transparent), transparent 60%),
			var(--bg);
		border: 1px solid var(--border);
		overflow: hidden;
		display: flex;
		flex-direction: column;
		padding: 12px 10px 10px;
	}
	.statusbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 0 8px 4px;
		font-size: 0.68rem;
		font-weight: 600;
		color: var(--text-2);
	}
	.icons {
		display: flex;
		gap: 4px;
		align-items: center;
	}
	.icons i {
		width: 11px;
		height: 8px;
		border-radius: 2px;
		background: var(--text-3);
		display: block;
	}
	.icons i.batt {
		width: 17px;
		border-radius: 3px;
	}

	.clock {
		text-align: center;
		padding: 14px 0 18px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.day {
		font-size: 0.7rem;
		color: var(--text-2);
	}
	.time {
		font-size: 2.6rem;
		font-weight: 300;
		letter-spacing: -0.03em;
		line-height: 1;
	}

	.pushes {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	.pushes li {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 9px;
		padding: 9px 10px;
		border-radius: 15px;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		border: 1px solid var(--border);
		backdrop-filter: blur(10px);
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.1);
	}
	.app {
		display: grid;
		place-items: start;
	}
	.copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.meta {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		font-size: 0.62rem;
		color: var(--text-3);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	.meta strong {
		font-weight: 700;
	}
	.t {
		font-size: 0.78rem;
		font-weight: 600;
		line-height: 1.25;
	}
	.b {
		font-size: 0.7rem;
		color: var(--text-2);
		line-height: 1.3;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.delta {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 4px;
		font-size: 0.66rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-2);
	}
	.delta .chip {
		padding: 1px 6px;
		border-radius: 999px;
		font-weight: 700;
		color: var(--good);
		background: color-mix(in srgb, var(--good) 15%, transparent);
	}
	.delta.down .chip {
		color: var(--bad);
		background: color-mix(in srgb, var(--bad) 15%, transparent);
	}

	.bar {
		margin-top: auto;
		align-self: center;
		width: 34%;
		height: 4px;
		border-radius: 999px;
		background: var(--text-3);
		opacity: 0.5;
	}
</style>
