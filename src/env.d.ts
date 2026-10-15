declare namespace App {
	interface Locals {
		authAttempted?: boolean;
		authClaims?: Record<string, unknown> | null;
		authTransientError?: boolean;
	}
}
