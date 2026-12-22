<script lang="ts">
	import { resolve } from '$app/paths';
	import { TANGLED_URL } from '#lib/site.ts';
	import { cloneCommand } from './code.ts';
	import { forge } from './forge.svelte.ts';
	import { forgeHref, githubAt } from './link.ts';

	/**
	 * The ways to help with the site, from the least work to the most:
	 * saying what's wrong or what you'd like, asking a member to make it,
	 * picking up something someone else asked for, and changing the code.
	 * The small ways into the code are those in CONTRIBUTING.md (its "Small
	 * ways in" section), each with a link to the file it starts in.
	 */

	const SMALL: { name: string; what: string; files: string[] }[] = [
		{
			name: 'A game for the Arcade',
			what: 'A folder under the arcade’s routes, its scoring with a test, and an entry in the list of games, which gives it a card, a scoreboard and a place in the standings.',
			files: ['src/routes/arcade', 'src/lib/arcade/board.ts']
		},
		{
			name: 'An icebreaker question',
			what: 'Members add these on the Icebreakers page. The site’s own are in a list, but changing it moves which question comes up on which day.',
			files: ['src/lib/data/prompts.ts']
		},
		{
			name: 'A date on the About page',
			what: 'Its source, a mention in the essay, and a moment on the timeline. A test fails if the moment cites a source that isn’t listed.',
			files: ['src/lib/about/sources.ts', 'src/lib/about/timeline.ts']
		},
		{
			name: 'A room',
			what: 'Its place on the floor, its page, and an ink in each palette.',
			files: ['src/lib/rooms.ts', 'scripts/build-palettes.mjs']
		},
		{
			name: 'A palette',
			what: 'An entry in the palette script, which works out the colours from hues and contrasts. The tests say whether it holds its contrast.',
			files: ['scripts/build-palettes.mjs']
		}
	];

	let copied = $state(false);
	const clone = cloneCommand(TANGLED_URL ?? githubAt('main').repo);

	async function copy() {
		try {
			await navigator.clipboard.writeText(clone);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// The command is on the page to copy by hand.
		}
	}
</script>

<section class="ways" aria-labelledby="ways-title">
	<h3 id="ways-title">Ways to help</h3>

	<div class="grid">
		<article class="card way">
			<h4>Say what’s wrong, or what you’d like</h4>
			<p class="small">
				Anyone signed in with a Bluesky or Atmosphere account can file an issue from here. It goes
				on the repository on Tangled, under their own account.
			</p>
			<div class="row">
				<a
					class="btn"
					data-size="small"
					href={forgeHref({ view: 'new', kind: 'problem', about: null, from: null })}
				>
					Report a problem
				</a>
				<a
					class="btn"
					data-size="small"
					href={forgeHref({ view: 'new', kind: 'idea', about: null, from: null })}
				>
					Suggest something
				</a>
			</div>
		</article>

		<article class="card way">
			<h4>Ask a member to make it</h4>
			<p class="small">
				If you’re in the group, the Rainshare board is for what members want made. Another member
				copies the ask’s prompt for their agent, says they’re on it, and turns in a pull request.
			</p>
			<div class="row">
				<a class="btn" data-size="small" href={resolve('/rainshare?suggest')}>Ask on Rainshare</a>
			</div>
		</article>

		<article class="card way">
			<h4>Pick something up</h4>
			<p class="small">
				The open issues here, and the asks on the Rainshare board, are things someone wants done.
				Say on one that you’re taking it, so two people don’t take on the same thing.
			</p>
			<div class="row">
				<a class="btn" data-size="small" href={forgeHref({ view: 'issues', state: 'open' })}>
					Open issues
				</a>
				<a class="btn" data-size="small" href={resolve('/rainshare')}>The board</a>
			</div>
		</article>
	</div>

	<article class="card code">
		<h4>Change the code yourself</h4>
		<p class="small">
			You need Node 22.19 or newer. Copy the repository, then start the site on your own computer:
		</p>
		<div class="clone">
			<code class="mono">{clone}</code>
			<button class="btn" data-size="small" type="button" onclick={copy}>
				{copied ? 'Copied' : 'Copy'}
			</button>
		</div>
		<pre class="mono steps">npm install
npm run dev</pre>
		<p class="small">
			Before a pull request, run <code class="mono">npm run check</code>,
			<code class="mono">npm test</code> and <code class="mono">npm run lint</code>. Send it
			<a href={githubAt(forge.ref).pulls} target="_blank" rel="noopener noreferrer">on GitHub</a>:
			the repository on Tangled is a copy of main, pushed there from GitHub each time main changes,
			so a change pushed to Tangled directly would stop the copying until someone sorted it out.
		</p>

		<h5>Small ways in</h5>
		<ul class="small-ways">
			{#each SMALL as way (way.name)}
				<li>
					<strong>{way.name}.</strong>
					{way.what}
					<span class="files">
						{#each way.files as file (file)}
							<a
								class="mono"
								href={forgeHref(
									file.includes('.') ? { view: 'blob', path: file } : { view: 'tree', path: file }
								)}
							>
								{file}
							</a>
						{/each}
					</span>
				</li>
			{/each}
		</ul>
		<p class="small muted">
			The <a href={forgeHref({ view: 'blob', path: 'CONTRIBUTING.md' })}>contributing guide</a> has each
			of these step by step, and how the code is laid out.
		</p>
	</article>
</section>

<style>
	.ways {
		display: grid;
		gap: 14px;
		margin-top: calc(var(--cell) / 2);
		padding-top: var(--cell);
		border-top: 1px solid var(--border-subtle);
	}

	.grid {
		display: grid;
		gap: var(--u);
	}

	.way,
	.code {
		display: grid;
		gap: 10px;
		align-content: start;
		padding: 16px 18px;
	}

	h5 {
		margin: 6px 0 0;
		font-size: 0.95rem;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: auto;
	}

	.row .btn {
		text-decoration: none;
	}

	.clone {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		justify-content: space-between;
		padding: 8px 10px;
		background: var(--surface-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.clone code {
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: calc(0.92rem * var(--mono-scale));
	}

	.steps {
		margin: 0;
		padding: 8px 10px;
		font-size: calc(0.92rem * var(--mono-scale));
		background: var(--surface-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.small-ways {
		display: grid;
		gap: 10px;
		font-size: 0.92rem;
	}

	.files {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		margin-left: 4px;
	}

	.files a {
		font-size: calc(0.88rem * var(--mono-scale));
		overflow-wrap: anywhere;
	}
</style>
