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
