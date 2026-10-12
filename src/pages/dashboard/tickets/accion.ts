import type { APIRoute } from 'astro';
import { getAppAuthContext } from '@/lib/auth/server';
import { assignTicket, cancelTicket, closeTicket, reopenTicket, resolveTicket } from '@/lib/tickets/api';
import { isSameOrigin } from '@/lib/security/origin';
import { applyResponseHeaders } from '@/lib/supabase/server';
import { z } from 'zod';

const resolutionSchema = z.string().trim().min(10).max(3000);
const reopenSchema = z.string().trim().min(3).max(1000);
const assignmentSchema = z.object({ tecnico_id: z.uuid() });

export const POST: APIRoute = async (context) => {
	const responseHeaders = new Headers();
	const auth = await getAppAuthContext(context, responseHeaders).catch(() => null);
	if (!auth) return context.redirect('/login', 303);
	if (!isSameOrigin(context.request)) return new Response('Solicitud no autorizada.', { status: 403 });

	const formData = await context.request.formData();
	const ticketId = String(formData.get('ticket_id') ?? '');
	const action = String(formData.get('action') ?? '');
	let result: { status: number; data: unknown | null };

	if (action === 'resolver') {
		const parsed = resolutionSchema.safeParse(String(formData.get('resolucion') ?? ''));
		if (!parsed.success) return context.redirect(`/dashboard/tickets/${ticketId}?error=resolution`, 303);
		result = await resolveTicket(auth.accessToken, ticketId, parsed.data).catch(() => ({ status: 503, data: null }));
	} else if (action === 'reabrir') {
		const parsed = reopenSchema.safeParse(String(formData.get('motivo') ?? ''));
		if (!parsed.success) return context.redirect(`/dashboard/tickets/${ticketId}?error=reopen`, 303);
		result = await reopenTicket(auth.accessToken, ticketId, parsed.data).catch(() => ({ status: 503, data: null }));
	} else if (action === 'asignar') {
		const parsed = assignmentSchema.safeParse({ tecnico_id: String(formData.get('tecnico_id') ?? '') });
		if (!parsed.success) return context.redirect(`/dashboard/tickets/${ticketId}?error=assignment`, 303);
		result = await assignTicket(auth.accessToken, ticketId, parsed.data.tecnico_id, String(formData.get('tecnico_actual_id') ?? '') || null).catch(() => ({ status: 503, data: null }));
	} else if (action === 'cancelar') {
		const parsed = reopenSchema.safeParse(String(formData.get('motivo') ?? ''));
		if (!parsed.success) return context.redirect(`/dashboard/tickets/${ticketId}?error=cancel`, 303);
		result = await cancelTicket(auth.accessToken, ticketId, parsed.data).catch(() => ({ status: 503, data: null }));
	} else if (action === 'cerrar') {
		result = await closeTicket(auth.accessToken, ticketId).catch(() => ({ status: 503, data: null }));
	} else {
		return new Response('Acción no válida.', { status: 400 });
	}

	if (result.status === 200) {
		const response = context.redirect(`/dashboard/tickets/${ticketId}?message=${action}`, 303);
		applyResponseHeaders(response, responseHeaders);
		return response;
	}
	const error = result.status === 403 ? 'forbidden' : result.status === 409 ? 'conflict' : result.status === 400 ? action : 'service';
	const response = context.redirect(`/dashboard/tickets/${ticketId}?error=${error}`, 303);
	applyResponseHeaders(response, responseHeaders);
	return response;
};
