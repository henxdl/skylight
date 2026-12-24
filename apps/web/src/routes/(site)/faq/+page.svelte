<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { reducedMotion } from '$lib/motion';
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
					a: 'No. A browser-only login shows your grades and saves nothing. An account remembers your login and grades, and can send alerts.'
				},
				{
					q: "Why isn't there an email address?",
					a: "Your Skyward login proves who you are, so there's nothing to verify. You sign in with a Skylight username, which starts out as your Skyward username."
				},
				{
					q: 'I forgot my password.',
					a: 'Reset it by signing in to Skyward on the reset page. Unless push notifications are on, your saved grades get reloaded from Skyward, since they were locked with the old password.',
					more: { href: '/app/reset', label: 'Reset your password' }
				},
				{
					q: 'Do I have to sign in every time?',
					a: 'No. Sign in once with your Skylight account and it opens straight to your grades on that device. With a browser-only login you enter your Skyward login each visit, since your password is never saved.'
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
					a: 'Add Skylight to your home screen, then turn on notifications in Settings. Turning them on adds a server key, which is what lets Skylight check for new grades while the app is closed.'
				},
				{
					q: 'How often does it check?',
					a: "Every 5 minutes while you have it open. With push notifications on, it also checks every 15 minutes while it's closed."
				}
			]
		},
		{
			title: 'Privacy',
			items: [
				{
					q: 'Is my Skyward password safe?',
					a: "With a browser-only login it's never stored. With an account it's encrypted with a key from your Skylight password, which the server doesn't keep.",
					more: { href: '/security', label: 'How your login is protected' }
				},
				{
					q: "What's the downside of push notifications?",
					a: "The server keeps its own copy of your key so it can check without you. That's less private than leaving push off. Removing your last push device in Settings deletes that copy."
				},
				{
					q: 'Can the server avoid storing my Skyward login at all?',
					a: "Yes, with browser-only login in Settings, if your Skylight and Skyward passwords are the same. Your browser keeps the login and sends it with each refresh. That's less secure for your browser, and the server still sees your password while you sign in and during each refresh.",
					more: { href: '/security', label: 'How your login is protected' }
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

	const slug = (s: string): string => s.toLowerCase().replace(/\W+/g, '-').replace(/^-|-$/g, '');
	const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const hit = (it: Qa, t: string): boolean => `${it.q} ${it.a}`.toLowerCase().includes(t.toLowerCase());
	const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth');

	// several can be open at once, keyed by question slug
	let open = $state<string[]>([]);
	let query = $state('');
	let active = $state(slug(GROUPS[0]!.title));

	const term = $derived(query.trim());
	const re = $derived(term ? new RegExp(`(${esc(term)})`, 'ig') : null);
	const shown = $derived(
		GROUPS.map((g) => ({
			...g,
			id: slug(g.title),
			items: term ? g.items.filter((it) => hit(it, term)) : g.items
		})).filter((g) => g.items.length)
	);
	const total = $derived(shown.reduce((n, g) => n + g.items.length, 0));

	// splits text so matches can be wrapped in <mark> without {@html}
	function parts(txt: string): { t: string; on: boolean }[] {
		if (!re) return [{ t: txt, on: false }];
		return txt
			.split(re)
			.filter((t) => t)
			.map((t) => ({ t, on: t.toLowerCase() === term.toLowerCase() }));
	}

	function toggle(id: string) {
		open = open.includes(id) ? open.filter((x) => x !== id) : [...open, id];
	}

	function go(id: string) {
		active = id;
		document.getElementById(`g-${id}`)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
	}

	// #question-slug deep links open that question and scroll to it
	function fromHash() {
		const id = decodeURIComponent(location.hash.slice(1));
		if (!id || !GROUPS.some((g) => g.items.some((it) => slug(it.q) === id))) return;
		query = '';
		if (!open.includes(id)) open = [...open, id];
		requestAnimationFrame(() =>
			document.getElementById(id)?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
		);
	}

	onMount(() => {
		fromHash();
		addEventListener('hashchange', fromHash);
		return () => removeEventListener('hashchange', fromHash);
	});

	// highlights the category whose section is crossing the upper part of the viewport
	$effect(() => {
		void shown;
		if (typeof IntersectionObserver === 'undefined') return;
		const io = new IntersectionObserver(
			(es) => {
				for (const e of es) if (e.isIntersecting) active = (e.target as HTMLElement).dataset.g ?? active;
			},
			{ rootMargin: '-25% 0px -65% 0px' }
		);
		for (const el of document.querySelectorAll<HTMLElement>('.group[data-g]')) io.observe(el);
		return () => io.disconnect();
	});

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
	}).replace(/</g, '<');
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
	<div class="wrap narrow">
		<div class="tools" use:rise={{ y: 12 }}>
			<label class="find">
				<svg
					viewBox="0 0 24 24"
					width="16"
					height="16"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<circle cx="11" cy="11" r="7" />
					<path d="m20 20-3.5-3.5" />
				</svg>
				<input
					type="search"
					placeholder="Search questions"
					aria-label="Search questions"
					autocomplete="off"
					bind:value={query}
				/>
				{#if query}
					<button type="button" class="clr" aria-label="Clear search" onclick={() => (query = '')}>
						<span class="x"><Icon name="plus" size={14} /></span>
					</button>
				{/if}
			</label>
			<nav class="cats" aria-label="Categories">
				{#each GROUPS as g (g.title)}
					{@const id = slug(g.title)}
					{@const has = shown.some((s) => s.id === id)}
					<button
						type="button"
						class="cat"
						class:on={has && active === id}
						disabled={!has}
						onclick={() => go(id)}
					>
						{g.title}
					</button>
				{/each}
			</nav>
			<p class="count" role="status" aria-live="polite">
				{term ? `${total} ${total === 1 ? 'match' : 'matches'}` : ''}
			</p>
		</div>

		<div class="groups">
			{#each shown as g (g.id)}
				<div class="group" id="g-{g.id}" data-g={g.id} use:rise={{ y: 16 }}>
					<h2>{g.title}</h2>
					<div class="list" use:rise={{ y: 10, children: true, stagger: 0.05, start: 'top 92%' }}>
						{#each g.items as it (it.q)}
							{@const id = slug(it.q)}
							{@const on = open.includes(id) || (!!term && it.a.toLowerCase().includes(term.toLowerCase()))}
							<div class="item" class:on {id}>
								<h3>
									<button
										type="button"
										class="sum"
										id="{id}-q"
										aria-expanded={on}
										aria-controls="{id}-a"
										onclick={() => toggle(id)}
									>
										<span>{#each parts(it.q) as p}{#if p.on}<mark>{p.t}</mark>{:else}{p.t}{/if}{/each}</span>
										<span class="ic" aria-hidden="true"><Icon name="plus" size={16} /></span>
									</button>
								</h3>
								<div class="pane" id="{id}-a" role="region" aria-labelledby="{id}-q" inert={!on}>
									<div class="in">
										<p>
											{#each parts(it.a) as p}{#if p.on}<mark>{p.t}</mark>{:else}{p.t}{/if}{/each}
											{#if it.more}<a class="u" href={appHref(page.url.host, it.more.href)}>{it.more.label}</a>{/if}
										</p>
									</div>
								</div>
							</div>
						{/each}
					</div>
				</div>
			{:else}
				<div class="none">
					<p>Nothing matches "{term}".</p>
					<button type="button" class="btn" onclick={() => (query = '')}>Clear search</button>
				</div>
			{/each}
		</div>
	</div>
</section>

<CtaBand />

<style>
	.tools {
		position: sticky;
		top: 56px;
		z-index: 5;
		display: grid;
		gap: 10px;
		padding: 10px 0;
		margin-bottom: 18px;
		background: color-mix(in srgb, var(--bg) 88%, transparent);
		backdrop-filter: blur(12px);
	}
	.find {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-3);
		transition: border-color 0.2s ease;
	}
	.find:hover { border-color: var(--text-3); }
	.find:focus-within { border-color: var(--text-2); color: var(--text-2); }
	.find input {
		flex: 1;
		min-width: 0;
		padding: 11px 0;
		background: none;
		border: 0;
		outline: 0;
		color: var(--text);
		font: inherit;
	}
	.clr {
		display: grid;
		background: none;
		border: 0;
		padding: 6px;
		color: var(--text-3);
		cursor: pointer;
		border-radius: 999px;
	}
	.clr:hover { color: var(--text); }
	.clr:focus-visible { outline: 2px solid var(--text-2); }
	.x { display: grid; transform: rotate(45deg); }
	.cats {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		scrollbar-width: none;
		padding: 2px 0;
	}
	.cats::-webkit-scrollbar { display: none; }
	.cat {
		flex: none;
		padding: 7px 13px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color 0.2s ease,
			color 0.2s ease,
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.cat:hover:not(:disabled) { color: var(--text); border-color: var(--text-3); transform: translateY(-1px); }
	.cat.on { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
	.cat:disabled { opacity: 0.4; cursor: default; }
	.cat:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; }
	.count { margin: 0; min-height: 1.2em; font-size: var(--fs-sm); color: var(--text-3); }
	.groups { display: grid; gap: 40px; }
	.group { scroll-margin-top: 150px; }
	.group h2 { font-size: var(--fs-lg); margin-bottom: 10px; }
	.list { border-top: 1px solid var(--border); }
	.item { border-bottom: 1px solid var(--border); scroll-margin-top: 150px; }
	.item h3 { margin: 0; font-size: inherit; letter-spacing: inherit; font-weight: inherit; }
	.sum {
		width: 100%;
		background: none;
		border: 0;
		color: var(--text-2);
		font: inherit;
		text-align: left;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 16px 6px;
		font-weight: 600;
		cursor: pointer;
		border-radius: var(--radius-sm);
		transition:
			color 0.2s ease,
			background-color 0.2s ease,
			padding 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	.sum:hover, .item.on .sum { color: var(--text); }
	.sum:hover { background: color-mix(in srgb, var(--surface) 70%, transparent); padding-left: 10px; }
	.sum:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; }
	.ic {
		flex: none;
		color: var(--text-3);
		display: grid;
		transition:
			transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1),
			color 0.2s ease;
	}
	.sum:hover .ic { color: var(--text-2); }
	.item.on .ic { transform: rotate(45deg); color: var(--text); }
	/* 0fr -> 1fr animates to the content's real height, no measuring */
	.pane {
		display: grid;
		grid-template-rows: 0fr;
		opacity: 0;
		transition:
			grid-template-rows 0.3s ease,
			opacity 0.25s ease;
	}
	.item.on .pane { grid-template-rows: 1fr; opacity: 1; }
	.in { overflow: hidden; min-height: 0; }
	.in p {
		padding: 0 6px 18px;
		color: var(--text-2);
		line-height: 1.6;
		max-width: 64ch;
	}
	mark { background: color-mix(in srgb, var(--accent) 30%, transparent); color: inherit; border-radius: 3px; padding: 0 1px; }
	.none { display: grid; justify-items: start; gap: 14px; color: var(--text-2); padding: 24px 0; }
	@media (prefers-reduced-motion: reduce) {
		.ic, .pane, .sum, .cat { transition: none; }
		.cat:hover:not(:disabled) { transform: none; }
	}
</style>
