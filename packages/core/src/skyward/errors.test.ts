import { describe, expect, it } from 'vitest';
import { SkywardError } from './errors.js';

describe('SkywardError.userMessage', () => {
	it('distinguishes an account lockout from rejected credentials', () => {
		expect(
			new SkywardError('credentials', 'login rejected', { locked: true }).userMessage
		).toContain('locked this account');
		expect(new SkywardError('credentials', 'login rejected').userMessage).toContain(
			'username or password was not accepted'
		);
	});
});
