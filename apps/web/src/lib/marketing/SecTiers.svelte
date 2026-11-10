<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// the tier table with selectable rows, selection drives the key diagram next to it
	const ROWS = [
		{
			tier: 'Browser-only login',
			account: 'Yes',
			login: 'Only in your browser',
			grades: 'Encrypted',
			background: 'No',
			note: 'The server keeps only a hash of your password.'
		},
		{
			tier: 'Your account',
			account: 'Yes',
			login: 'Encrypted',
			grades: 'Encrypted',
			background: 'No',
			note: "Readable only while you're signed in."
		},
		{
			tier: 'With push on',
			account: 'Yes',
			login: 'Encrypted, plus a server-key copy',
			grades: 'Encrypted, plus a server-key copy',
			background: 'Every 15 min',
			note: 'The server can open it without you to check for new grades.'
		}
	];

	let { sel = $bindable(0) }: { sel?: number } = $props();
</script>

<div class="tablewrap">
	<table>
		<caption class="sr">Skylight's three storage levels and what each one keeps</caption>
		<thead>
			<tr>
				<th scope="col">Level</th>
				<th scope="col">Account</th>
				<th scope="col">Skyward login</th>
				<th scope="col">Grades</th>
				<th scope="col">Background checks</th>
				<th scope="col">In short</th>
			</tr>
		</thead>
		<tbody>
			{#each ROWS as r, i (r.tier)}
				<tr class:on={sel === i}>
					<th scope="row"><button type="button" aria-pressed={sel === i} onclick={() => (sel = i)}>{r.tier}</button></th>
					<td>{r.account}</td>
					<td class:yes={r.login === 'Never stored'}>{r.login}</td>
					<td>{r.grades}</td>
					<td>{r.background}</td>
					<td>{r.note}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	tbody tr td,
	tbody tr th {
		transition: background 0.2s ease;
	}
	@media (hover: hover) {
		tbody tr:hover td,
		tbody tr:hover th { background: color-mix(in srgb, var(--text) 4%, transparent); }
	}
	tbody tr.on td,
	tbody tr.on th { background: color-mix(in srgb, var(--text) 7%, transparent); }
	tbody tr.on td { color: var(--text); }
	tbody tr.on th { box-shadow: inset 3px 0 0 var(--accent); }
	button {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: inherit;
		text-align: left;
		cursor: pointer;
	}
	button:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; border-radius: 4px; }
</style>
