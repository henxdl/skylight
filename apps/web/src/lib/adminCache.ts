import type { AnalyticsReport, FeedbackView } from '@skylight/core';

// module scope survives the remount on admin tab switches, so cached data shows instantly
export const analyticsCache = new Map<number, AnalyticsReport>();
export const feedbackCache: { items: FeedbackView[] | null } = { items: null };
