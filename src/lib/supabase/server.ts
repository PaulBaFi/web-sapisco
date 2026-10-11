import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { APIContext } from 'astro';

type AstroCookieStore = APIContext['cookies'];

function getPublicConfig() {
	const url = import.meta.env.PUBLIC_SUPABASE_URL;
	const key = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;

	if (!url || !key) {
		throw new Error('Supabase no está configurado.');
	}

	return { url, key };
}

export function createSupabaseServerClient(
	request: Request,
	cookies: AstroCookieStore,
	responseHeaders: Headers,
) {
	const { url, key } = getPublicConfig();

	return createServerClient(url, key, {
		cookies: {
			getAll() {
				return parseCookieHeader(request.headers.get('Cookie') ?? '');
			},
			setAll(cookiesToSet, cacheHeaders) {
				cookiesToSet.forEach(({ name, value, options }) => cookies.set(name, value, options));
				Object.entries(cacheHeaders).forEach(([name, value]) => responseHeaders.set(name, value));
			},
		},
	});
}

export function applyResponseHeaders(response: { headers: Headers }, headers: Headers) {
	headers.forEach((value, name) => response.headers.set(name, value));
}
