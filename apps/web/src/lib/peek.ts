import { getContext } from 'svelte';
import { ms } from './motion';

// set by PeekPage around a tab rendered beside the live one during a swipe
export const PEEK = 'skylight:peek';
// set when the peeked settings page must show its menu list whatever the url says
export const PEEK_LIST = 'skylight:peek-list';

// true inside a peek, so a page can skip effects that must only run for the page the user is on (mark seen, fetches, focus)
export const isPeek = (): boolean => getContext<boolean>(PEEK) === true;
export const peekList = (): boolean => getContext<boolean>(PEEK_LIST) === true;

// window scroll of the live settings list when a submenu opened over it, so the swipe-back peek shows the list where it was
// the settings page owns it, 0 whenever no list sits under a submenu
export const listScroll = { y: 0 };

// true from a committed swipe-back until the page underneath has taken over, the real page appears with no transition
// read when a transition starts, so a plain object is enough
export const handoff = { on: false };
export const handoffMs = (n: number): number => (handoff.on ? 0 : ms(n));
