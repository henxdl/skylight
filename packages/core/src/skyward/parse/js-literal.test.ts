// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { isJsCall, parseJsLiteral } from './js-literal.js';

describe('parseJsLiteral', () => {
	it('parses a Skyward-shaped browse config', () => {
		const src =
			`{ browse:$('#StudentGrades-1'),id:'StudentGrades-1',browseId:4942,pageTab:'',` +
			`data:{"EntityID":"9","filter":"{\\"@Type\\":\\"X\\",\\"@Value\\":\\"9871\\"}"},` +
			`rowDataDefinitions:undefined,rowsPerPage:null,hideIfEmpty:false,primaryKeys:[],` +
			`dynamicFilterValues:{},headerNumber:3 };skyward.browse.openBrowses.unshift('x');`;
		const { value, end } = parseJsLiteral(src);
		const v = value as Record<string, unknown>;
		expect(isJsCall(v.browse)).toBe(true);
		expect(v.id).toBe('StudentGrades-1');
		expect(v.browseId).toBe(4942);
		expect(v.pageTab).toBe('');
		expect(v.rowDataDefinitions).toBeUndefined();
		expect('rowDataDefinitions' in v).toBe(true);
		expect(v.rowsPerPage).toBeNull();
		expect(v.hideIfEmpty).toBe(false);
		expect(v.primaryKeys).toEqual([]);
		const filter = (v.data as Record<string, string>).filter!;
		expect(JSON.parse(filter)).toEqual({ '@Type': 'X', '@Value': '9871' });
		expect(src.slice(end)).toBe(";skyward.browse.openBrowses.unshift('x');");
	});

	it('is not fooled by braces inside strings', () => {
		const { value, end } = parseJsLiteral(`{a:"}{",b:'{'} tail`);
		expect(value).toEqual({ a: '}{', b: '{' });
		expect(end).toBe(`{a:"}{",b:'{'}`.length);
	});

	it('handles numbers, negatives, unicode escapes and trailing commas', () => {
		expect(parseJsLiteral('[1,-2.5,3e2,"\\u0041\\n",]').value).toEqual([1, -2.5, 300, 'A\n']);
	});

	it('records call expressions without executing anything', () => {
		const v = parseJsLiteral(`$('#x')`).value;
		expect(isJsCall(v) && v.$call).toBe('$');
	});

	it('fails loudly on unsupported syntax instead of guessing', () => {
		expect(() => parseJsLiteral('{a:foo}')).toThrow(/unsupported bare identifier/);
		expect(() => parseJsLiteral('{a:"unterminated')).toThrow(/unterminated/);
	});
});
