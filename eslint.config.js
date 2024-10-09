import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
	{ ignores: ['**/dist/**', '**/.svelte-kit/**', '**/node_modules/**'] },
	js.configs.recommended,
	...ts.configs.recommended
);
