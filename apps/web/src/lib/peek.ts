import { getContext } from 'svelte';

// set by PeekPage around a tab rendered beside the live one during a swipe
export const PEEK = 'skylight:peek';

// true inside a peek, so a page can skip effects that must only run for the page the user is on (mark seen, fetches, focus)
export const isPeek = (): boolean => getContext<boolean>(PEEK) === true;
