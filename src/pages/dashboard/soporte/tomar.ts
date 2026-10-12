import type { APIRoute } from 'astro';
import { getAppAuthContext } from '@/lib/auth/server';
import { isSameOrigin } from '@/lib/security/origin';
import { takeTicket } from '@/lib/tickets/api';
import { applyResponseHeaders } from '@/lib/supabase/server';

export const POST: APIRoute = async (context) => {
	const responseHeaders = new Headers();
	const auth = await getAppAuthContext(context, responseHeaders).catch(() => null);
	if (!auth) {
		return context.redirect('/login', 303);
	}

	if (!isSameOrigin(context.request)) {
		return new Response('Solicitud no autorizada.', { status: 403 });
	}

	const formData = await context.request.formData();
	const ticketId = String(formData.get('ticket_id') ?? '');
	const tab = formData.get('tab') === 'mine' ? 'mine' : 'unassigned';
	if (auth.profile.rol_codigo !== 'TECNICO') {
		return new Response('Solo un técnico puede tomar tickets.', { status: 403 });
	}

	const result = await takeTicket(auth.accessToken, ticketId).catch(() => ({ status: 503, data: null }));
	const query = result.status === 200 ? 'message=taken' : result.status === 409 ? 'error=taken' : 'error=service';
	const response = context.redirect(`/dashboard/soporte?tab=${tab}&${query}`, 303);
	applyResponseHeaders(response, responseHeaders);
	return response;
};
