// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from '../skyward/districts/plano.js';
import type { AttendanceData } from '../skyward/parse/attendance.js';
import { codeMeaning, legendEntries, unknownCodes } from './codes.js';

const att = (marks: { type: string; reason: string | null }[], types: Record<string, string> = {}): AttendanceData => ({
	days: [{ id: 'd', date: '2026-10-01', weekday: 'Thu', marks: marks.map((m) => ({ period: '1', code: m.type, ...m })) }],
	totals: { daysAbsent: null } as AttendanceData['totals'],
	legend: { types, reasons: {} }
});

describe('codeMeaning', () => {
	it('prefers the legend skyward sent', () => {
		expect(codeMeaning('A', { types: { A: 'Absence' }, reasons: {} }, PLANO_ISD)).toBe('Absence');
	});

	it('falls back to the district table (real FT field trip mark)', () => {
		expect(codeMeaning('FT', { types: {}, reasons: {} }, PLANO_ISD)).toBe('Field trip');
		expect(codeMeaning('ZZ', null, PLANO_ISD)).toBeNull();
	});

	it('explains the common plano codes without a legend', () => {
		for (const c of ['ATH', 'ILL', 'DR', 'ADN', 'DMV', 'VAC', 'ISS', 'PN', 'RH', 'T']) expect(codeMeaning(c, null, PLANO_ISD)).not.toBeNull();
		expect(codeMeaning('ATH', null, PLANO_ISD)).toBe('Athletics');
	});

	it('leaves codes with no evidence for their meaning unexplained', () => {
		for (const c of ['TS', 'MW', 'EO', 'EC', 'SO', 'MB', 'PER', 'DIF']) expect(codeMeaning(c, null, PLANO_ISD)).toBeNull();
	});
});

describe('unknownCodes', () => {
	it('lists codes neither the legend nor the table explains, once each', () => {
		const a = att([{ type: 'A', reason: 'MW' }, { type: 'AID', reason: null }, { type: 'T', reason: 'MW' }], { T: 'Tardy' });
		expect(unknownCodes(a, PLANO_ISD)).toEqual(['AID', 'MW']);
	});

	it('skips anything that is not a short code', () => {
		expect(unknownCodes(att([{ type: 'A', reason: 'note from mom' }]), PLANO_ISD)).toEqual([]);
	});
});

describe('legendEntries', () => {
	it('pairs each used code with the meaning from the student legend, once each', () => {
		const a = att([{ type: 'T', reason: 'ADN' }, { type: 'T', reason: null }, { type: 'A', reason: 'ZZ' }], { T: 'Tardy', ADN: 'Dr note-late arrive' });
		expect(legendEntries(a)).toEqual(['ADN=Dr note-late arrive', 'T=Tardy']);
	});

	it('skips codes the legend does not explain and a missing legend', () => {
		expect(legendEntries(att([{ type: 'AID', reason: null }]))).toEqual([]);
		expect(legendEntries(null)).toEqual([]);
	});
});
