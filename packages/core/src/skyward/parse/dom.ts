// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { parseDocument } from 'htmlparser2';
import { selectOne, selectAll } from 'css-select';
import { textContent } from 'domutils';
import type { AnyNode, Document, Element } from 'domhandler';
import { SkywardError } from '../errors.js';

// tiny DOM facade over htmlparser2, since jsdom can't run on workers

export type { Document, Element };

export function parseHtml(html: string): Document {
	return parseDocument(html);
}

export function queryOne(root: AnyNode | AnyNode[], selector: string): Element | null {
	return selectOne(selector, root);
}

export function queryAll(root: AnyNode | AnyNode[], selector: string): Element[] {
	return selectAll(selector, root);
}

export function attr(el: Element | null, name: string): string | undefined {
	return el?.attribs[name];
}

export function text(node: AnyNode | AnyNode[] | null): string {
	if (!node) return '';
	return textContent(node).replace(/\s+/g, ' ').trim();
}

export interface ExtractContext {
	step: string;
	what: string;
	html?: string;
	status?: number;
}

function fail(ctx: ExtractContext): never {
	throw new SkywardError(
		'parse',
		`Could not find ${ctx.what} at step "${ctx.step}". ` +
			'The district may have changed their portal, or the response was an error page.',
		{
			step: ctx.step,
			...(ctx.status === undefined ? {} : { status: ctx.status }),
			...(ctx.html ? { snippet: snippetOf(ctx.html) } : {})
		}
	);
}

// bounds the length and strips script/style bodies, redact() handles the rest before this hits a log
function snippetOf(html: string): string {
	return html
		.replace(/<script[\s\S]*?<\/script>/gi, '')
		.replace(/<style[\s\S]*?<\/style>/gi, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 300);
}

export function requireAttr(
	root: AnyNode | AnyNode[],
	selector: string,
	attribute: string,
	ctx: ExtractContext
): string {
	const value = attr(queryOne(root, selector), attribute);
	if (value === undefined || value === '') fail(ctx);
	return value;
}

// every saml hop hands off via an auto-submit form with the assertion in a hidden SAMLResponse input
export function requireInputValue(
	root: AnyNode | AnyNode[],
	name: string,
	ctx: ExtractContext
): string {
	return requireAttr(root, `input[name="${name}"]`, 'value', ctx);
}

export function requireFormAction(
	root: AnyNode | AnyNode[],
	ctx: ExtractContext,
	selector = 'form'
): string {
	return requireAttr(root, selector, 'action', ctx);
}
