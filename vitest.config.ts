// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: [
			'packages/*/src/**/*.test.ts',
			'tools/*/src/**/*.test.ts',
			'apps/web/src/lib/*.test.ts',
			'apps/web/src/lib/server/*.test.ts'
		],
		environment: 'node'
	}
});
