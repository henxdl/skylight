<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import Stat from '$lib/marketing/Stat.svelte';
	import TierTable from '$lib/marketing/TierTable.svelte';

	const HARDENING = [
		{
			icon: 'settings' as const,
			title: 'Envelope encryption',
			body: 'AES-256-GCM under a data key generated for you alone. That key is itself wrapped by a key that comes from your Skylight password, so the stored ciphertext is useless without you.'
		},
		{
			icon: 'reset' as const,
			title: 'PBKDF2-SHA256, 600,000 iterations',
			body: 'Your Skylight password is stretched 600,000 times before it becomes a key, which is what makes guessing it expensive.'
		},
		{
			icon: 'check' as const,
			title: 'Sealed session cookies',
			body: 'Sessions are HttpOnly and SameSite, and the cookie itself is encrypted. JavaScript cannot read it and another site cannot borrow it.'
		},
		{
			icon: 'x' as const,
			title: 'Rate limiting',
			body: 'Sign-in, sign-up, account changes and the sync that takes credentials are all rate limited, so Skylight cannot be turned into a password-guessing proxy aimed at the school.'
		},
		{
			icon: 'eye' as const,
			title: 'Strict CSP with nonces, and HSTS',
			body: 'Only Skylight\'s own scripts can run, each page load marks them with a fresh nonce, and browsers are told to reach the site over HTTPS only.'
		},
		{
			icon: 'bell' as const,
			title: 'Encrypted push',
			body: 'Push messages are encrypted to your device, so the service relaying them cannot read them.'
		}
	];
</script>

<Seo
	title="Security · Skylight"
	description="How Skylight protects a Skyward login: AES-256-GCM envelope encryption with a per-user data key, PBKDF2-SHA256 at 600,000 iterations, sealed HttpOnly session cookies, rate limiting, a strict CSP and HSTS, plus what the one weaker setting gives up."
	path="/security"
/>

<PageHero
	eyebrow="Security"
	title="What protects your Skyward login"
	lede="Skylight has to sign in to Skyward as you, so it holds your login. Everything here comes from keeping as little as possible, and making what is kept useless to anyone who only has the database."
/>

<section class="band">
	<div class="wrap">
		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			<Stat
				value={600000}
				display="600,000"
				label="PBKDF2-SHA256 iterations"
				note="Before your Skylight password becomes a key."
			/>
			<Stat
				value={256}
				display="256"
				suffix="-bit"
				label="AES-GCM encryption"
				note="Envelope encryption with a data key generated for you alone."
			/>
			<Stat
				value={0}
				display="0"
				label="Extra personal data"
				note="You sign in with a Skylight username. No email address, and nothing else collected."
			/>
			<Stat
				value={1}
				display="1"
				label="Button to delete it all"
				note="Delete everything removes every row Skylight holds about you."
			/>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">The core idea</span>
			<h2>Your password is the key, and the server doesn't keep it</h2>
			<p class="lede">
				When you sign in, your password is stretched into a key that never leaves the request.
				That key unwraps the data key, and the data key opens your encrypted Skyward login and
				grades. Sign out and the server is back to holding ciphertext.
			</p>
		</div>

		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			{#each HARDENING as h (h.title)}
				<div class="card tile lift">
					<span class="ico"><Icon name={h.icon} size={19} /></span>
					<h3>{h.title}</h3>
					<p>{h.body}</p>
				</div>
			{/each}
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">Storage tiers</span>
			<h2>The three levels</h2>
			<p class="lede">
				You pick one in Settings and can change it whenever you like. Stepping back down deletes
				what was stored.
			</p>
		</div>
		<div use:rise={{ y: 22 }}><TierTable /></div>

		<div class="note warn" use:rise={{ y: 16 }}>
			<span class="mark"><Icon name="bell" size={18} /></span>
			<p>
				<strong>Background alerts are the weaker option, on purpose.</strong> To check for new
				grades while you are asleep, the server has to open your vault without you, so a second
				copy of your data key is locked with a server secret. Anyone who got hold of
				<em>both</em> the database <em>and</em> that secret could read the Skyward login. That is weaker than Saved &amp; encrypted on its own, which is why the setting starts off and
 says so before you switch it on.
			</p>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap narrow">
		<div class="head" use:rise>
			<span class="eyebrow">Limits</span>
			<h2>What none of this covers</h2>
		</div>
		<div class="prose" use:rise={{ y: 18 }}>
			<p>
				<strong>Your Skyward password is only ever used to sign in to Skyward.</strong> In guest
				mode it is never stored. With an account it is stored only as ciphertext that your
				Skylight password opens.
			</p>
			<p>
				<strong>Skylight cannot be safer than Skyward.</strong> Anyone who knows a student's
				Skyward login can already read everything Skylight shows by signing in to Skyward
				directly, and could use it to reset that student's Skylight password. Guard the school
				login first.
			</p>
			<p>
				<strong>A security page is not proof.</strong> Skylight is a small independent project,
				it has not been audited, and it is not affiliated with Skyward, Qmlativ or Plano ISD. If
				you would rather no copy of your login existed anywhere, use guest mode. It needs no
				account and saves nothing, and that is what it is there for.
			</p>
		</div>
	</div>
</section>

<CtaBand
	title="Pick the level you are comfortable with"
	body="Guest mode saves nothing at all, and you can change your mind later without losing your account."
/>
