import { defineMiddleware } from 'astro:middleware';
import type { APIContext } from 'astro';
import { applyResponseHeaders, createSupabaseServerClient } from '@/lib/supabase/server';

export const onRequest = defineMiddleware(async (context, next) => {
	const responseHeaders = new Headers();
	context.locals.authAttempted = true;
	context.locals.authClaims = null;

	try {
		const supabase = createSupabaseServerClient(context.request, context.cookies, responseHeaders);
		const { data, error } = await supabase.auth.getClaims();
		if (data?.claims) {
			context.locals.authClaims = data.claims as Record<string, unknown>;
		} else if (error && isRevokedSessionError(error)) {
			clearSupabaseAuthCookies(context);
		} else if (error) {
			context.locals.authTransientError = true;
		}
	} catch (error) {
		if (isRevokedSessionError(error)) clearSupabaseAuthCookies(context);
		else context.locals.authTransientError = true;
	}

	const response = await next();
	applyResponseHeaders(response, responseHeaders);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
});

function isRevokedSessionError(error: unknown) {
	const value = error && typeof error === 'object' ? error as { name?: string; code?: string; message?: string } : {};
	const text = `${value.name ?? ''} ${value.code ?? ''} ${value.message ?? ''}`.toLowerCase();
	return text.includes('refresh_token_not_found') || text.includes('invalid refresh token') || text.includes('auth session missing');
}

function clearSupabaseAuthCookies(context: APIContext) {
	const cookieHeader = context.request.headers.get('cookie') ?? '';
	const names = cookieHeader.split(';').map((cookie: string) => cookie.trim().split('=')[0]).filter((name: string) => /^sb-[^-]+-auth-token(?:\.\d+)?$/.test(name));
	names.forEach((name: string) => context.cookies.delete(name, { path: '/' }));
}
