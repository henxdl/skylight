// Copyright (c) 2024 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// per-district strings, kept out of the auth chain so hostnames don't get mixed up with protocol

export interface ClassLinkConfig {
	tenantCode: string;
	launchpadPath: string;
	// base64 module selector for the skyward tile, found by watching idp.classlink.com/sso/select/...
	idpModuleSelector: string;
}

export interface AdfsConfig {
	host: string;
	// joined with a backslash before submit, adfs rejects a bare username for a qualified domain
	domainPrefix: string;
}

export interface SkywardConfig {
	host: string;
	appPath: string;
	stsPath: string;
	sessionCookieName: string;
}

export interface DistrictConfig {
	id: string;
	label: string;
	classlink: ClassLinkConfig;
	adfs: AdfsConfig;
	skyward: SkywardConfig;
	// fills in attendance codes the district's own legend leaves out
	attendanceCodes: Readonly<Record<string, string>>;
}

export function appUrl(district: DistrictConfig, path = ''): string {
	return `https://${district.skyward.host}${district.skyward.appPath}${path}`;
}

export function stsUrl(district: DistrictConfig, path = ''): string {
	return `https://${district.skyward.host}${district.skyward.stsPath}${path}`;
}
