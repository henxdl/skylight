<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { magnetic, rise } from '$lib/marketing/anim';

	let {
		title = 'Try it on your own grades',
		body = 'Sign in with your Skyward login, or use guest mode, which saves nothing.'
	}: { title?: string; body?: string } = $props();
</script>

<section class="band">
	<div class="wrap" use:rise={{ y: 22 }}>
		<div class="ctacard card">
			<h2>{title}</h2>
			<p class="lede">{body}</p>
			<div class="actions">
				<a class="btn primary lg" href="/app/login" use:magnetic={{ strength: 0.22 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg" href="/app/signup">Create an account</a>
				<a class="btn lg ghost" href="/app/guest">Continue as guest</a>
			</div>
		</div>
	</div>
</section>

<style>
	.ctacard {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 14px;
		padding: clamp(28px, 5vw, 48px) clamp(20px, 5vw, 48px);
	}
	.lede {
		margin-inline: auto;
	}
	.actions {
		justify-content: center;
	}
</style>
