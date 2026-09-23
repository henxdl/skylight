// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';

// hand-rolled parser for js object literals skyward embeds in its pages, no eval/vm on workers anyway
// (no skynet today) calls like $('#id') just get kept as an opaque marker, never need the actual dom node

export interface JsCall {
	readonly $call: string;
	readonly args: readonly JsValue[];
}

export type JsValue =
	| string
	| number
	| boolean
	| null
	| undefined
	| JsCall
	| JsValue[]
	| { [key: string]: JsValue };

export function isJsCall(v: unknown): v is JsCall {
	return typeof v === 'object' && v !== null && '$call' in v;
}

export interface ParseResult {
	value: JsValue;
	end: number;
}

export function parseJsLiteral(source: string, start = 0): ParseResult {
	const p = new Parser(source, start);
	const value = p.value();
	return { value, end: p.pos };
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

class Parser {
	pos: number;
	constructor(
		private readonly s: string,
		start: number
	) {
		this.pos = start;
	}

	private fail(msg: string): never {
		throw new SkywardError('parse', `JS literal: ${msg} at offset ${this.pos}.`, {
			snippet: this.s.slice(Math.max(0, this.pos - 30), this.pos + 30)
		});
	}

	private ws(): void {
		while (this.pos < this.s.length && /\s/.test(this.s[this.pos]!)) this.pos++;
	}

	value(): JsValue {
		this.ws();
		const c = this.s[this.pos];
		if (c === undefined) this.fail('unexpected end of input');
		if (c === '{') return this.object();
		if (c === '[') return this.array();
		if (c === '"' || c === "'") return this.string();
		if (c === '-' || (c >= '0' && c <= '9')) return this.number();
		if (IDENT_START.test(c)) return this.identifierOrCall();
		return this.fail(`unexpected character ${JSON.stringify(c)}`);
	}

	private object(): { [key: string]: JsValue } {
		const out: { [key: string]: JsValue } = {};
		this.pos++;
		for (;;) {
			this.ws();
			if (this.s[this.pos] === '}') {
				this.pos++;
				return out;
			}
			const key =
				this.s[this.pos] === '"' || this.s[this.pos] === "'" ? this.string() : this.identifier();
			this.ws();
			if (this.s[this.pos] !== ':') this.fail("expected ':'");
			this.pos++;
			out[key] = this.value();
			this.ws();
			if (this.s[this.pos] === ',') this.pos++;
			else if (this.s[this.pos] !== '}') this.fail("expected ',' or '}'");
		}
	}

	private array(): JsValue[] {
		const out: JsValue[] = [];
		this.pos++;
		for (;;) {
			this.ws();
			if (this.s[this.pos] === ']') {
				this.pos++;
				return out;
			}
			out.push(this.value());
			this.ws();
			if (this.s[this.pos] === ',') this.pos++;
			else if (this.s[this.pos] !== ']') this.fail("expected ',' or ']'");
		}
	}

	private string(): string {
		const quote = this.s[this.pos++]!;
		let out = '';
		for (;;) {
			const c = this.s[this.pos++];
			if (c === undefined) this.fail('unterminated string');
			if (c === quote) return out;
			if (c !== '\\') {
				out += c;
				continue;
			}
			const e = this.s[this.pos++];
			switch (e) {
				case 'n': out += '\n'; break;
				case 'r': out += '\r'; break;
				case 't': out += '\t'; break;
				case 'b': out += '\b'; break;
				case 'f': out += '\f'; break;
				case 'v': out += '\v'; break;
				case '0': out += '\0'; break;
				case 'u': {
					const hex = this.s.slice(this.pos, this.pos + 4);
					if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('bad \\u escape');
					out += String.fromCharCode(parseInt(hex, 16));
					this.pos += 4;
					break;
				}
				case 'x': {
					const hex = this.s.slice(this.pos, this.pos + 2);
					if (!/^[0-9a-fA-F]{2}$/.test(hex)) this.fail('bad \\x escape');
					out += String.fromCharCode(parseInt(hex, 16));
					this.pos += 2;
					break;
				}
				case undefined: this.fail('unterminated escape'); break;
				default: out += e; // \" \' \\ \/ and any other escaped char stands for itself
			}
		}
	}

	private number(): number {
		const m = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.pos));
		if (!m) this.fail('bad number');
		this.pos += m[0].length;
		return Number(m[0]);
	}

	private identifier(): string {
		const start = this.pos;
		if (!IDENT_START.test(this.s[this.pos] ?? '')) this.fail('expected identifier');
		while (this.pos < this.s.length && IDENT_PART.test(this.s[this.pos]!)) this.pos++;
		return this.s.slice(start, this.pos);
	}

	private identifierOrCall(): JsValue {
		const name = this.identifier();
		this.ws();
		if (this.s[this.pos] === '(') {
			this.pos++;
			const args: JsValue[] = [];
			for (;;) {
				this.ws();
				if (this.s[this.pos] === ')') {
					this.pos++;
					return { $call: name, args };
				}
				args.push(this.value());
				this.ws();
				if (this.s[this.pos] === ',') this.pos++;
				else if (this.s[this.pos] !== ')') this.fail("expected ',' or ')'");
			}
		}
		switch (name) {
			case 'true': return true;
			case 'false': return false;
			case 'null': return null;
			case 'undefined': return undefined;
			default: return this.fail(`unsupported bare identifier "${name}"`);
		}
	}
}
