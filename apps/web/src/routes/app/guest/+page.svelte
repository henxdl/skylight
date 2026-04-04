<script lang="ts">
	let { form }: { form?: { error?: string; ok?: boolean; username?: string } | null } = $props();
</script>

<form method="POST">
	<label>Username <input name="username" /></label>
	<label>Password <input name="password" type="password" /></label>
	<button>Sign in</button>
	{#if form?.error}<p>{form.error}</p>{/if}
	{#if form?.ok}<p>Signed in as {form.username}.</p>{/if}
</form>
