import { utf8 } from './bytes.js';


export async function deriveSecretKey(
	secret: string | Uint8Array<ArrayBuffer>,
	purpose: string,
	context = ''
): Promise<Uint8Array<ArrayBuffer>> {
	const raw = typeof secret === 'string' ? utf8.encode(secret) : secret;
	const hk = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{
				name: 'HKDF',
				hash: 'SHA-256',
				salt: new Uint8Array(0),
				info: utf8.encode(`skylight/${purpose}/v1/${context}`)
			},
			hk,
			256
		)
	);
}
