<script lang="ts">
	import { app } from '$lib/state.svelte';
</script>

<h1>Settings</h1>
<p class="muted">{app.snapshot ? 'Signed in.' : 'Not signed in.'}</p>
