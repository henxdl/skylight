<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { slide } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import { page } from '$app/state';
	import { appHref } from '$lib/site';

	interface Qa {
		q: string;
		a: string;
		more?: { href: string; label: string };
	}

	const GROUPS: ReadonlyArray<{ title: string; items: Qa[] }> = [
		{
			title: 'Getting started',
			items: [
				{
					q: 'Who can use Skylight?',
					a: "Students with a Plano ISD Skyward login. Accounts from other districts won't work."
				},
				{
					q: 'Do I need an account?',
					a: 'No. Guest mode shows your grades and saves nothing. An account remembers your login and grades, and can send alerts.'
				},
				{
					q: "Why isn't there an email address?",
					a: "Your Skyward login proves who you are, so there's nothing to verify. You sign in with a Skylight username, which starts out as your Skyward username."
				},
				{
					q: 'I forgot my password.',
					a: 'Reset it by signing in to Skyward on the reset page. Unless background alerts are on, your saved grades get reloaded from Skyward, since they were locked with the old password.',
					more: { href: '/app/reset', label: 'Reset your password' }
				},
				{
						q: 'Do I have to sign in every time?',
						a: 'No. Sign in once with your Skylight account and it opens straight to your grades on that device. In guest mode you enter your Skyward login each visit, since nothing is saved.'
					},
					{ q: 'Is it free?', a: 'Yes.' }
			]
		},
		{
			title: 'Grades',
			items: [
				{
					q: 'Are these my real grades?',
					a: 'They come from your Skyward account, and Skylight calculates each grade from your assignments. Skyward is the official record.'
				},
				{
					q: 'Is the GPA official?',
					a: "No. It's calculated from the district's own formula, and it's matched official numbers every time it's been checked. Skyward's record is still the one that counts for anything official, like rank or a scholarship application, and Skylight carries no liability if a number here is ever wrong."
				},
				{
					q: 'Why is my dashboard empty at the start of a semester?',
					a: 'Skyward can take a day or so to post new classes. Skylight fills in once they show up, without flooding you with alerts.'
				},
				{
					q: 'Is there a class rank?',
					a: "No. Skyward doesn't share it, and Skylight can't see other students."
				}
			]
		},
		{
			title: 'Notifications',
			items: [
				{
					q: 'How do I get notifications on my phone?',
					a: 'Add Skylight to your home screen, then turn on notifications in Settings. For them to arrive while the app is closed, background alerts need to be on.'
				},
				{
					q: 'How often does it check?',
					a: 'Every 15 minutes, with background alerts on. Otherwise it checks while you have it open.'
				}
			]
		},
		{
			title: 'Privacy',
			items: [
				{
					q: 'Is my Skyward password safe?',
					a: "In guest mode it's never stored. With an account it's encrypted with a key from your Skylight password, which the server doesn't keep.",
					more: { href: '/security', label: 'How your login is protected' }
				},
				{
					q: "What's the downside of background alerts?",
					a: "The server keeps its own copy of your key so it can check without you. That's less private than leaving them off, and you can turn them off any time."
				},
				{
					q: 'Does Incognito mode hide my grades from the server?',
					a: 'No. It only blurs them on your screen, and the setting is stored in your browser.',
					more: { href: '/features#incognito', label: 'What Incognito mode does' }
				},
				{
					q: 'How do I delete my data?',
					a: 'Settings, then Delete everything. It removes your account and everything tied to it.'
				}
			]
		},
		{
			title: 'The project',
			items: [
				{
					q: 'Is this made by Skyward or the school?',
					a: "No, it's an independent project."
				},
				{
					q: 'Will it break?',
					a: 'Maybe. If Skyward changes its site, Skylight can stop working until it gets updated.'
				}
			]
		}
	];

	// one open at a time, keyed by question
	let open = $state<string | null>(null);

	const jsonld = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'FAQPage',
		mainEntity: GROUPS.flatMap((g) =>
			g.items.map((it) => ({
				'@type': 'Question',
				name: it.q,
				acceptedAnswer: { '@type': 'Answer', text: it.a }
			}))
		)
	}).replace(/</g, '\u003c');
</script>

<Seo
	title="FAQ · Skylight"
	description="Who can use Skylight, why there's no email, whether the grades and GPA are official, how phone notifications work, and how to delete your data."
	path="/faq"
/>

<svelte:head>
	{@html `<script type="application/ld+json">${jsonld}</script>`}
</svelte:head>

<PageHero title="FAQ" />

<section class="band plain">
	<div class="wrap narrow groups">
		{#each GROUPS as g (g.title)}
			<div class="group" use:rise={{ y: 16 }}>
				<h2>{g.title}</h2>
				<div class="list">
					{#each g.items as it, i (it.q)}
						{@const on = open === it.q}
						{@const id = `faq-${g.title.toLowerCase().replace(/\W+/g, '-')}-${i}`}
						<div class="item">
							<button
								type="button"
								class="sum"
								id="{id}-q"
								aria-expanded={on}
								aria-controls="{id}-a"
								onclick={() => (open = on ? null : it.q)}
							>
								<span>{it.q}</span>
								<span class="ic" class:on aria-hidden="true"><Icon name="plus" size={16} /></span>
							</button>
							{#if on}
								<div id="{id}-a" role="region" aria-labelledby="{id}-q" transition:slide={{ duration: ms(250) }}>
									<p>
										{it.a}
										{#if it.more}<a class="u" href={appHref(page.url.host, it.more.href)}>{it.more.label}</a>{/if}
									</p>
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</section>

<CtaBand />

<style>
	.groups { display: grid; gap: 40px; }
	.group h2 { font-size: 1.2rem; margin-bottom: 10px; }
	.list { border-top: 1px solid var(--border); }
	.item { border-bottom: 1px solid var(--border); }
	.sum {
		width: 100%;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: left;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 16px 2px;
		font-weight: 600;
		cursor: pointer;
		transition: color 0.2s ease;
	}
	.sum:hover { color: var(--text); }
	.sum:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; border-radius: 6px; }
	.ic { flex: none; color: var(--text-3); display: grid; transition: transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.ic.on { transform: rotate(45deg); }
	.item p {
		margin: 0;
		padding: 0 2px 18px;
		color: var(--text-2);
		line-height: 1.6;
		max-width: 64ch;
	}
	@media (prefers-reduced-motion: reduce) {
		.ic { transition: none; }
	}
</style>
