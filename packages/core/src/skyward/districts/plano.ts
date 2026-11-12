// Copyright (c) 2024 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { DistrictConfig } from './types.js';

// values verified against a live capture
// this is qmlativ behind an sts, not the legacy family access product
export const PLANO_ISD: DistrictConfig = {
	id: 'plano-isd-tx',
	label: 'Plano ISD',
	classlink: {
		tenantCode: 'plano',
		launchpadPath: '/pisd',
		idpModuleSelector: 'YW9adUh6V2NONEk9'
	},
	adfs: {
		host: 'dirsync.pisd.edu',
		domainPrefix: 'ad.pisd.edu'
	},
	skyward: {
		host: 'skyward.iscorp.com',
		appPath: '/PlanoISDTXSky',
		stsPath: '/PlanoISDTXSkySTS',
		sessionCookieName: 'SessionIDPlanoISDTXSky'
	},
	attendanceCodes: {
		A: 'Absent',
		ADN: 'Dr note-late arrive',
		ATH: 'Athletics',
		BC: 'Board approved competition',
		DMV: 'DMV appointment',
		DR: 'Doctor',
		FT: 'Field trip',
		ILL: 'Illness',
		ISS: 'In-school suspension',
		OC: 'Off campus',
		PN: 'Parent note',
		RH: 'Religious holy day',
		T: 'Tardy',
		VAC: 'Vacation'
	}
};

export const DISTRICTS: Record<string, DistrictConfig> = {
	[PLANO_ISD.id]: PLANO_ISD
};

export const DEFAULT_DISTRICT = PLANO_ISD;

export function districtById(id: string): DistrictConfig {
	const district = DISTRICTS[id];
	if (!district) throw new Error(`Unknown district: ${id}`);
	return district;
}
