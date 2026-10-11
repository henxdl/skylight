// fetches and marks replies for whoever is signed in, account by session cookie, guest by token
import type { ReplyView } from '@skylight/core';
import { readGuestToken } from './guestToken';
import { apiCall } from './state.svelte';

export async function loadReplies(signedIn: boolean): Promise<ReplyView[]> {
	if (signedIn)
		return (await apiCall<{ replies: ReplyView[] }>('GET', '/app/api/feedback')).replies;
	const guestToken = readGuestToken();
	if (!guestToken) return [];
	return (
		await apiCall<{ replies: ReplyView[] }>('POST', '/app/api/feedback/guest', { guestToken })
	).replies;
}

export function markReplySeen(id: string, signedIn: boolean): Promise<unknown> {
	const guestToken = signedIn ? null : readGuestToken();
	return apiCall('POST', `/app/api/feedback/${id}/seen`, guestToken ? { guestToken } : undefined);
}
