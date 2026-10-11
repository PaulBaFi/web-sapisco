import { defineMiddleware } from 'astro:middleware';
import { applyResponseHeaders, createSupabaseServerClient } from '@/lib/supabase/server';

export const onRequest = defineMiddleware(async (context, next) => {
	const responseHeaders = new Headers();

	try {
		const supabase = createSupabaseServerClient(context.request, context.cookies, responseHeaders);
		await supabase.auth.getClaims();
	} catch {
		// La página de login mostrará la configuración faltante sin exponer detalles técnicos.
	}

	const response = await next();
	applyResponseHeaders(response, responseHeaders);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
});
