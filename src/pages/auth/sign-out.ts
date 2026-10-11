import type { APIRoute } from 'astro';
import { isSameOrigin } from '@/lib/security/origin';
import { applyResponseHeaders, createSupabaseServerClient } from '@/lib/supabase/server';

export const POST: APIRoute = async (context) => {
	if (!isSameOrigin(context.request)) {
		return new Response('Solicitud no autorizada.', { status: 403 });
	}

	const responseHeaders = new Headers();
	try {
		const supabase = createSupabaseServerClient(context.request, context.cookies, responseHeaders);
		await supabase.auth.signOut();
	} catch {
		// El cierre local debe continuar aunque la sesión ya no exista en Auth.
	}

	const response = context.redirect('/login', 303);
	applyResponseHeaders(response, responseHeaders);
	return response;
};
