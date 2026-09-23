// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import js from '@eslint/js';
import ts from 'typescript-eslint';

// packages/core can only use whatwg standards so it stays portable across workers/node/vercel/deno/bun
const corePortability = {
	files: ['packages/core/**/*.ts'],
	ignores: ['packages/core/**/*.test.ts'],
	rules: {
		'no-restricted-imports': [
			'error',
			{
				patterns: [
					{
						group: ['node:*', 'cloudflare:*', '@skylight/adapter-*'],
						message:
							'packages/core must stay platform-agnostic (WHATWG standards only). ' +
							'Put platform code behind a port in @skylight/ports and implement it in an adapter.'
					}
				],
				paths: [
					{ name: 'fs', message: 'packages/core must stay platform-agnostic.' },
					{ name: 'path', message: 'packages/core must stay platform-agnostic.' },
					{ name: 'crypto', message: 'Use globalThis.crypto (WebCrypto), not node crypto.' },
					{ name: 'buffer', message: 'Use Uint8Array / TextEncoder, not Buffer.' }
				]
			}
		],
		'no-restricted-globals': [
			'error',
			{ name: 'Buffer', message: 'Use Uint8Array / TextEncoder, Buffer is Node-only.' },
			{ name: 'process', message: 'Pass configuration in explicitly; process is Node-only.' },
			{ name: '__dirname', message: 'Node-only.' }
		]
	}
};

export default ts.config(
	{
		ignores: [
			'**/dist/**',
			'**/.svelte-kit/**',
			'**/build/**',
			'**/node_modules/**',
			'**/.wrangler/**',
			'fixtures/**'
		]
	},
	js.configs.recommended,
	...ts.configs.recommended,
	{
		rules: {
			'@typescript-eslint/consistent-type-imports': 'error',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			]
		}
	},
	// push sw and the cloudflare entry run in worker scopes, not a window
	{
		files: ['apps/web/static/**/*.js', 'apps/cron/**/*.mjs'],
		languageOptions: {
			globals: { self: 'readonly', URL: 'readonly', Request: 'readonly', Response: 'readonly', fetch: 'readonly', console: 'readonly' }
		}
	},
	corePortability
);
