// fetches and marks replies for the signed-in account, by session cookie
import type { ReplyView } from '@skylight/core';
import { apiCall } from './state.svelte';

export async function loadReplies(): Promise<ReplyView[]> {
	return (await apiCall<{ replies: ReplyView[] }>('GET', '/app/api/feedback')).replies;
}

export function markReplySeen(id: string): Promise<unknown> {
	return apiCall('POST', `/app/api/feedback/${id}/seen`);
}
