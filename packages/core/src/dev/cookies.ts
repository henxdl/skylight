// scratch cookie jar, fetch doesn't keep cookies between requests
export class Jar {
	#cookies = new Map<string, string>();

	store(res: Response): void {
		const h = res.headers.get('set-cookie');
		if (!h) return;
		const [pair] = h.split(';');
		const eq = pair!.indexOf('=');
		this.#cookies.set(pair!.slice(0, eq), pair!.slice(eq + 1));
	}

	header(): string {
		return [...this.#cookies].map(([k, v]) => `${k}=${v}`).join('; ');
	}
}
