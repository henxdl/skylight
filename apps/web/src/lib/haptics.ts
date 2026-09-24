// short vibration on phones that have it, silent no-op everywhere else

const PATTERNS = {
	tap: 8,
	select: 12,
	success: [10, 40, 16],
	warn: [24, 50, 24]
} as const;

export function haptic(kind: keyof typeof PATTERNS = 'tap'): void {
	try {
		navigator.vibrate?.(PATTERNS[kind] as number | number[]);
	} catch {
		/* unsupported or blocked */
	}
}
