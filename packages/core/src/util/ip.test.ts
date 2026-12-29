// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { ipBucket } from './ip.js';

describe('ipBucket', () => {
	it('leaves an ipv4 address alone', () => {
		expect(ipBucket('203.0.113.7')).toBe('203.0.113.7');
		expect(ipBucket('0.0.0.0')).toBe('0.0.0.0');
	});

	it('collapses a full ipv6 address to its /64', () => {
		expect(ipBucket('2001:0DB8:85a3:0042:1000:8a2e:0370:7334')).toBe('2001:db8:85a3:42::/64');
	});

	it('puts every address in one /64 in the same bucket', () => {
		const a = ipBucket('2600:1700:abcd:1230:1111:2222:3333:4444');
		expect(ipBucket('2600:1700:abcd:1230::1')).toBe(a);
		expect(ipBucket('2600:1700:abcd:1230:ffff:ffff:ffff:ffff')).toBe(a);
		expect(ipBucket('2600:1700:abcd:1231::1')).not.toBe(a);
	});

	it('expands :: wherever it sits', () => {
		expect(ipBucket('2001:db8::1')).toBe('2001:db8:0:0::/64');
		expect(ipBucket('::1')).toBe('0:0:0:0::/64');
		expect(ipBucket('::')).toBe('0:0:0:0::/64');
		expect(ipBucket('fe80::')).toBe('fe80:0:0:0::/64');
		expect(ipBucket('2001:db8:1:2:3::')).toBe('2001:db8:1:2::/64');
		expect(ipBucket('2001:db8:1::5:6:7:8')).toBe('2001:db8:1:0::/64');
	});

	it('drops a zone id', () => {
		expect(ipBucket('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
	});

	it('turns an ipv4-mapped address back into the ipv4 one', () => {
		expect(ipBucket('::ffff:203.0.113.7')).toBe('203.0.113.7');
		expect(ipBucket('::FFFF:198.51.100.1')).toBe('198.51.100.1');
		expect(ipBucket('::ffff:cb00:7107')).toBe('203.0.113.7');
	});

	it('keeps other embedded-ipv4 forms as ipv6', () => {
		expect(ipBucket('64:ff9b::192.0.2.33')).toBe('64:ff9b:0:0::/64');
	});

	it('returns anything it cannot parse unchanged', () => {
		for (const s of ['unknown', '', '1.2.3', '256.1.1.1', '1:2:3', '1::2::3', '1:2:3:4:5:6:7:8:9', '1:2:3:4:5:6:7::8', 'g::1', '12345::1', '::ffff:1.2.3.400']) {
			expect(ipBucket(s)).toBe(s);
		}
	});
});
