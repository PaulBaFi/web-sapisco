export type TicketListItem = {
	id: string;
	codigo: string;
	titulo: string;
	estado: string;
	prioridad: string;
	created_at: string;
};

export type TicketDetail = TicketListItem & {
	descripcion: string;
	categoria_id: string;
	categoria_nombre: string | null;
	area_id: string;
	area_nombre: string | null;
	solicitante_id: string;
	tecnico_id: string | null;
	fecha_primera_atencion: string | null;
	fecha_resolucion: string | null;
	fecha_cierre: string | null;
	fecha_cancelacion: string | null;
	resolucion: string | null;
	motivo_cancelacion: string | null;
};

export type TicketHistory = {
	id: string;
	actor_id: string | null;
	actor_nombre: string | null;
	evento: string;
	estado_anterior: string | null;
	estado_nuevo: string | null;
	prioridad_anterior: string | null;
	prioridad_nueva: string | null;
	tecnico_anterior: string | null;
	tecnico_anterior_nombre: string | null;
	tecnico_nuevo: string | null;
	tecnico_nuevo_nombre: string | null;
	detalle: string | null;
	created_at: string;
	tecnico_actual_nombre: string | null;
};

type ApiResult<T> = { status: number; data: T | null };

function apiUrl(path: string) {
	const base = import.meta.env.TICKETS_API_URL;
	if (!base) {
		console.error('[tickets-api-config]', JSON.stringify({ configured: false }));
		throw new Error('La API de tickets no está configurada.');
	}
	return `${base.replace(/\/$/, '')}${path}`;
}

async function request<T>(token: string, path: string, options?: RequestInit): Promise<ApiResult<T>> {
	console.info('[tickets-api-request]', JSON.stringify({ tokenPresent: Boolean(token), path }));
	let response: Response;
	try {
		response = await fetch(apiUrl(path), {
			...options,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
				...options?.headers,
			},
		});
	} catch (error) {
		console.info('[tickets-api-transport-error]', JSON.stringify({ tokenPresent: Boolean(token), path }));
		throw error;
	}
	console.info('[tickets-api-response]', JSON.stringify({ tokenPresent: Boolean(token), path, httpStatus: response.status, contentType: response.headers.get('content-type') ?? null }));
	const text = await response.text();
	let data: T | null = null;
	try {
		data = text ? (JSON.parse(text) as T) : null;
	} catch {
		data = null;
	}
	return { status: response.status, data };
}

export async function getCategories(token: string) {
	return request<{ categories: Array<{ id: string; nombre: string }> }>(token, '/categories');
}

export async function getTickets(token: string, page: number, pageSize: number) {
	return request<{ items: TicketListItem[]; page: number; pageSize: number; total: number }>(token, `/tickets?page=${page}&pageSize=${pageSize}`);
}

export async function getAdminTickets(token: string, page: number, pageSize: number) {
	return request<{ items: TicketListItem[]; page: number; pageSize: number; total: number }>(token, `/tickets/admin?page=${page}&pageSize=${pageSize}`);
}

export async function getTechnicians(token: string) {
	return request<{ technicians: Array<{ id: string; nombre: string; area_id: string }> }>(token, '/technicians');
}

export async function getSupportTickets(token: string, tab: 'unassigned' | 'mine', page: number, pageSize: number) {
	const path = tab === 'unassigned' ? '/tickets/bandeja/sin-asignar' : '/tickets/bandeja/asignados';
	return request<{ items: TicketListItem[]; page: number; pageSize: number; total: number }>(token, `${path}?page=${page}&pageSize=${pageSize}`);
}

export async function takeTicket(token: string, id: string) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/tomar`, { method: 'POST' });
}

export async function resolveTicket(token: string, id: string, resolucion: string) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/resolver`, { method: 'POST', body: JSON.stringify({ resolucion }) });
}

export async function closeTicket(token: string, id: string) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/cerrar`, { method: 'POST' });
}

export async function reopenTicket(token: string, id: string, motivo: string) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/reabrir`, { method: 'POST', body: JSON.stringify({ motivo }) });
}

export async function assignTicket(token: string, id: string, tecnico_id: string, tecnico_actual_id: string | null) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/asignar`, { method: 'POST', body: JSON.stringify({ tecnico_id, tecnico_actual_id }) });
}

export async function cancelTicket(token: string, id: string, motivo: string) {
	return request<{ ticket: TicketDetail }>(token, `/tickets/${encodeURIComponent(id)}/cancelar`, { method: 'POST', body: JSON.stringify({ motivo }) });
}

export async function getTicket(token: string, id: string) {
	return request<{ ticket: TicketDetail; history: TicketHistory[] }>(token, `/tickets/${encodeURIComponent(id)}`);
}

export async function createTicket(token: string, input: { titulo: string; descripcion: string; categoria_id: string; prioridad: string }) {
	return request<{ ticket: TicketDetail }>(token, '/tickets', { method: 'POST', body: JSON.stringify(input) });
}
