<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	const ROWS = [
		{
			tier: 'Guest',
			account: 'None',
			login: 'Never stored',
			grades: 'On this device only',
			background: 'No',
			note: 'Nothing is saved on my server.'
		},
		{
			tier: 'Saved & encrypted',
			account: 'Yes',
			login: 'Encrypted',
			grades: 'Encrypted',
			background: 'No',
			note: "Readable only while you're signed in."
		},
		{
			tier: 'Background alerts',
			account: 'Yes',
			login: 'Encrypted, plus a server-key copy',
			grades: 'Encrypted, plus a server-key copy',
			background: 'Every 15 min',
			note: "The default for new accounts. My server can open it to check while you're away."
		}
	];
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
			{#each ROWS as r (r.tier)}
				<tr>
					<th scope="row">{r.tier}</th>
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
</style>
