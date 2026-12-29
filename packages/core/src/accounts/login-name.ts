// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
const DOMAIN = '@mypisd.net';

export const hasSkywardDomain = (raw: string): boolean => raw.trim().toLowerCase().endsWith(DOMAIN);

// students often type their school email; adfs wants only the part before @mypisd.net
export function loginName(raw: string): string {
	const t = raw.trim();
	return hasSkywardDomain(t) ? t.slice(0, -DOMAIN.length).trim() : t;
}
