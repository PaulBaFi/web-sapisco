import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { z } from 'zod';

const app = express();
const port = Number.parseInt(process.env.PORT ?? '3001', 10);
const pageSizeDefault = 10;
const pageSizeMax = 50;

type UserProfile = {
	id: string;
	nombre: string;
	rol_codigo: 'SOLICITANTE' | 'TECNICO' | 'ADMIN';
	area_id: string;
	activo: boolean;
};

type AuthContext = {
	supabase: SupabaseClient;
	user: User;
	profile: UserProfile;
};

type AuthenticatedRequest = Request & { auth?: AuthContext };

const ticketIdSchema = z.uuid();
const ticketInputSchema = z.object({
	titulo: z.string().trim().min(5).max(120),
	descripcion: z.string().trim().min(10).max(3000),
	categoria_id: z.uuid(),
	prioridad: z.enum(['baja', 'media', 'alta']),
});
const resolutionSchema = z.object({ resolucion: z.string().trim().min(10).max(3000) });
const reopenSchema = z.object({ motivo: z.string().trim().min(3).max(1000) });
const assignmentSchema = z.object({ tecnico_id: z.uuid(), tecnico_actual_id: z.uuid().nullable().default(null) });
const cancellationSchema = z.object({ motivo: z.string().trim().min(3).max(1000) });

const paginationSchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	pageSize: z.coerce.number().int().min(1).max(pageSizeMax).default(pageSizeDefault),
});

function config() {
	const url = process.env.SUPABASE_URL;
	const key = process.env.SUPABASE_PUBLISHABLE_KEY;
	return url && key ? { url, key } : null;
}

function requestClient(token: string): SupabaseClient {
	const values = config();
	if (!values) throw new Error('Supabase no está configurado.');
	return createClient(values.url, values.key, {
		auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
		global: { headers: { Authorization: `Bearer ${token}` } },
	});
}

function bearerToken(request: Request): string | null {
	const header = request.header('authorization');
	if (!header?.startsWith('Bearer ')) return null;
	const token = header.slice('Bearer '.length).trim();
	return token.length > 0 ? token : null;
}

async function requireAuth(request: AuthenticatedRequest, response: Response, next: NextFunction) {
	const token = bearerToken(request);
	if (!token) {
		response.status(401).json({ error: 'Autenticación requerida.' });
		return;
	}

	try {
		const configured = Boolean(config());
		if (!configured) {
			console.error('[tickets-auth]', JSON.stringify({ route: request.path, tokenPresent: true, reason: 'configuration_missing' }));
			response.status(503).json({ error: 'El servicio no está configurado.' });
			return;
		}
		const supabase = requestClient(token);
		let userData;
		let userError;
		try {
			({ data: userData, error: userError } = await supabase.auth.getUser(token));
		} catch {
			console.error('[tickets-auth]', JSON.stringify({ route: request.path, tokenPresent: true, reason: 'supabase_auth_request_failed' }));
			response.status(503).json({ error: 'El servicio no está disponible.' });
			return;
		}
		if (userError || !userData.user) {
			response.status(401).json({ error: 'Sesión no válida.' });
			return;
		}

		const { data: profile, error: profileError } = await supabase
			.from('usuarios')
			.select('id,nombre,rol_codigo,area_id,activo')
			.eq('id', userData.user.id)
			.maybeSingle();

		if (profileError) {
			console.error('[tickets-auth]', JSON.stringify({ route: request.path, tokenPresent: true, reason: 'profile_query_failed' }));
			response.status(503).json({ error: 'No se pudo verificar el perfil.' });
			return;
		}
		if (!profile || !profile.activo) {
			response.status(403).json({ error: 'Perfil no autorizado.' });
			return;
		}

		request.auth = { supabase, user: userData.user, profile: profile as UserProfile };
		next();
	} catch {
		console.error('[tickets-auth]', JSON.stringify({ route: request.path, tokenPresent: true, reason: 'request_setup_failed' }));
		response.status(503).json({ error: 'El servicio no está disponible.' });
	}
}

function authOf(request: AuthenticatedRequest): AuthContext {
	if (!request.auth) throw new Error('Contexto de autenticación ausente.');
	return request.auth;
}

function notFound(response: Response) {
	response.status(404).json({ error: 'Recurso no encontrado.' });
}

function getTicketId(value: string): string | null {
	const result = ticketIdSchema.safeParse(value);
	return result.success ? result.data : null;
}

app.use(express.json({ limit: '32kb' }));

app.get('/health', (_request, response) => {
	response.status(200).json({ status: 'ok', service: 'tickets' });
});

app.get('/categories', requireAuth, async (request: AuthenticatedRequest, response) => {
	try {
		const { supabase } = authOf(request);
		const { data, error } = await supabase
			.from('categorias')
			.select('id,nombre')
			.eq('activo', true)
			.order('nombre', { ascending: true });
		if (error) {
			response.status(503).json({ error: 'No se pudieron cargar las categorías.' });
			return;
		}
		response.json({ categories: data ?? [] });
	} catch {
		response.status(503).json({ error: 'No se pudieron cargar las categorías.' });
	}
});

app.get('/tickets', requireAuth, async (request: AuthenticatedRequest, response) => {
	const pagination = paginationSchema.safeParse(request.query);
	if (!pagination.success) {
		response.status(400).json({ error: 'Paginación inválida.' });
		return;
	}

	const { page, pageSize } = pagination.data;
	const from = (page - 1) * pageSize;
	const to = from + pageSize - 1;
	try {
		const { supabase, user } = authOf(request);
		const { data, error, count } = await supabase
			.from('tickets')
			.select('id,codigo,titulo,estado,prioridad,created_at', { count: 'exact' })
			.eq('solicitante_id', user.id)
			.order('created_at', { ascending: false })
			.order('id', { ascending: false })
			.range(from, to);
		if (error) {
			response.status(503).json({ error: 'No se pudieron cargar los tickets.' });
			return;
		}
		response.json({ items: data ?? [], page, pageSize, total: count ?? 0 });
	} catch {
		response.status(503).json({ error: 'No se pudieron cargar los tickets.' });
	}
});

app.get('/tickets/admin', requireAuth, async (request: AuthenticatedRequest, response) => {
	const pagination = paginationSchema.safeParse(request.query);
	if (!pagination.success) { response.status(400).json({ error: 'Paginación inválida.' }); return; }
	const { page, pageSize } = pagination.data;
	try {
		const { supabase, profile } = authOf(request);
		if (profile.rol_codigo !== 'ADMIN') { response.status(403).json({ error: 'Solo un administrador puede consultar todos los tickets.' }); return; }
		const { data, error, count } = await supabase.from('tickets').select('id,codigo,titulo,estado,prioridad,created_at,solicitante_id,tecnico_id',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:false}).range((page-1)*pageSize,page*pageSize-1);
		if (error) { response.status(503).json({ error:'No se pudieron cargar los tickets.' }); return; }
		response.json({items:data??[],page,pageSize,total:count??0});
	} catch { response.status(503).json({error:'No se pudieron cargar los tickets.'}); }
});

app.get('/technicians', requireAuth, async (request: AuthenticatedRequest, response) => {
	try {
		const { supabase, profile } = authOf(request);
		if (profile.rol_codigo !== 'ADMIN') { response.status(403).json({error:'Solo un administrador puede consultar técnicos.'}); return; }
		const {data,error}=await supabase.rpc('listar_tecnicos_activos');
		if(error){response.status(503).json({error:'No se pudieron cargar los técnicos.'});return;}
		response.json({technicians:data??[]});
	} catch { response.status(503).json({error:'No se pudieron cargar los técnicos.'}); }
});

async function getQueueTickets(request: AuthenticatedRequest, response: Response, assignedToCurrentUser: boolean) {
	const pagination = paginationSchema.safeParse(request.query);
	if (!pagination.success) {
		response.status(400).json({ error: 'Paginación inválida.' });
		return;
	}

	const { page, pageSize } = pagination.data;
	const from = (page - 1) * pageSize;
	const to = from + pageSize - 1;
	try {
		const { supabase, user, profile } = authOf(request);
		if (profile.rol_codigo !== 'TECNICO' && profile.rol_codigo !== 'ADMIN') {
			response.status(403).json({ error: 'No tienes acceso a la bandeja de soporte.' });
			return;
		}
		let query = supabase
			.from('tickets')
			.select('id,codigo,titulo,estado,prioridad,created_at,solicitante_id,tecnico_id', { count: 'exact' })
			.eq('estado', assignedToCurrentUser ? 'EN_PROGRESO' : 'ABIERTO')
			.order('created_at', { ascending: false })
			.order('id', { ascending: false })
			.range(from, to);
		query = assignedToCurrentUser ? query.eq('tecnico_id', user.id) : query.is('tecnico_id', null);
		const { data, error, count } = await query;
		if (error) {
			response.status(503).json({ error: 'No se pudo cargar la bandeja.' });
			return;
		}
		response.json({ items: data ?? [], page, pageSize, total: count ?? 0 });
	} catch {
		response.status(503).json({ error: 'No se pudo cargar la bandeja.' });
	}
}

app.get('/tickets/bandeja/sin-asignar', requireAuth, (request: AuthenticatedRequest, response) => getQueueTickets(request, response, false));
app.get('/tickets/bandeja/asignados', requireAuth, (request: AuthenticatedRequest, response) => getQueueTickets(request, response, true));

app.get('/tickets/:id', requireAuth, async (request: AuthenticatedRequest, response) => {
	const rawTicketId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
	const ticketId = getTicketId(rawTicketId);
	if (!ticketId) {
		notFound(response);
		return;
	}

	try {
		const { supabase } = authOf(request);
		const { data: ticket, error: ticketError } = await supabase
			.from('tickets')
			.select('id,codigo,titulo,descripcion,categoria_id,prioridad,estado,solicitante_id,area_id,tecnico_id,created_at,fecha_primera_atencion,fecha_resolucion,fecha_cierre,fecha_cancelacion,resolucion,motivo_cancelacion')
			.eq('id', ticketId)
			.maybeSingle();

		if (ticketError || !ticket) {
			notFound(response);
			return;
		}

		const [categoryResult, areaResult, historyResult] = await Promise.all([
			supabase.from('categorias').select('nombre').eq('id', ticket.categoria_id).maybeSingle(),
			supabase.from('areas').select('nombre').eq('id', ticket.area_id).maybeSingle(),
			supabase
				.from('historial_ticket')
				.select('id,actor_id,evento,estado_anterior,estado_nuevo,prioridad_anterior,prioridad_nueva,tecnico_anterior,tecnico_nuevo,detalle,created_at')
				.eq('ticket_id', ticketId)
				.order('created_at', { ascending: true }),
		]);

		if (historyResult.error) {
			response.status(503).json({ error: 'No se pudo cargar el historial.' });
			return;
		}
		response.json({
			ticket: { ...ticket, categoria_nombre: categoryResult.data?.nombre ?? null, area_nombre: areaResult.data?.nombre ?? null },
			history: historyResult.data ?? [],
		});
	} catch {
		response.status(503).json({ error: 'No se pudo cargar el ticket.' });
	}
});

app.post('/tickets/:id/tomar', requireAuth, async (request: AuthenticatedRequest, response) => {
	const rawTicketId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
	const ticketId = getTicketId(rawTicketId);
	if (!ticketId) {
		notFound(response);
		return;
	}

	try {
		const { supabase, profile } = authOf(request);
		if (profile.rol_codigo !== 'TECNICO') {
			response.status(403).json({ error: 'Solo un técnico puede tomar tickets.' });
			return;
		}
		const { data, error } = await supabase.rpc('tomar_ticket_controlado', { p_ticket_id: ticketId });
		if (error) {
			if (error.code === 'P0002') {
				response.status(409).json({ error: 'El ticket ya fue tomado o no está disponible.' });
				return;
			}
			if (error.code === '42501') {
				response.status(403).json({ error: 'No tienes permiso para tomar este ticket.' });
				return;
			}
			response.status(400).json({ error: 'No se pudo tomar el ticket.' });
			return;
		}
		const ticket = Array.isArray(data) ? data[0] : data;
		response.status(200).json({ ticket });
	} catch {
		response.status(503).json({ error: 'No se pudo tomar el ticket.' });
	}
});

app.post('/tickets/:id/asignar', requireAuth, async (request: AuthenticatedRequest, response) => {
	const raw = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
	const ticketId = getTicketId(raw);
	const input = assignmentSchema.safeParse(request.body);
	if (!ticketId) { notFound(response); return; }
	if (!input.success) { response.status(400).json({error:'Técnico inválido.'}); return; }
	try {
		const {supabase,profile}=authOf(request);
		if(profile.rol_codigo!=='ADMIN'){response.status(403).json({error:'Solo un administrador puede asignar tickets.'});return;}
		const {data,error}=await supabase.rpc('asignar_ticket_controlado',{p_ticket_id:ticketId,p_tecnico_id:input.data.tecnico_id,p_tecnico_actual_id:input.data.tecnico_actual_id});
		if(error){const status=error.code==='42501'?403:error.code==='P0002'?409:400;response.status(status).json({error:status===403?'No tienes permiso para asignar este ticket.':status===409?'El ticket ya no está disponible.':'No se pudo asignar el ticket.'});return;}
		response.json({ticket:Array.isArray(data)?data[0]:data});
	} catch { response.status(503).json({error:'No se pudo asignar el ticket.'}); }
});

app.post('/tickets/:id/cancelar', requireAuth, async (request: AuthenticatedRequest, response: Response) => {
	const raw = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
	const ticketId = getTicketId(raw);
	const input = cancellationSchema.safeParse(request.body);
	if (!ticketId) { notFound(response); return; }
	if (!input.success) { response.status(400).json({error:'El motivo debe tener entre 3 y 1000 caracteres.'});return; }
	try {
		const {supabase}=authOf(request);
		const {data,error}=await supabase.rpc('cancelar_ticket_controlado',{p_ticket_id:ticketId,p_motivo:input.data.motivo});
		if(error){const status=error.code==='42501'?403:error.code==='P0002'?409:400;response.status(status).json({error:status===403?'No tienes permiso para cancelar este ticket.':status===409?'El ticket ya no está disponible para cancelar.':'No se pudo cancelar el ticket.'});return;}
		response.json({ticket:Array.isArray(data)?data[0]:data});
	} catch { response.status(503).json({error:'No se pudo cancelar el ticket.'}); }
});

async function lifecycleAction(request: AuthenticatedRequest, response: Response, action: 'resolver' | 'cerrar' | 'reabrir') {
	const rawTicketId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
	const ticketId = getTicketId(rawTicketId);
	if (!ticketId) {
		notFound(response);
		return;
	}
	try {
		const { supabase } = authOf(request);
		let functionName = '';
		let args: Record<string, string> = { p_ticket_id: ticketId };
		if (action === 'resolver') {
			const parsed = resolutionSchema.safeParse(request.body);
			if (!parsed.success) {
				response.status(400).json({ error: 'La resolución debe tener entre 10 y 3000 caracteres.' });
				return;
			}
			functionName = 'resolver_ticket_controlado';
			args = { ...args, p_resolucion: parsed.data.resolucion };
		} else if (action === 'reabrir') {
			const parsed = reopenSchema.safeParse(request.body);
			if (!parsed.success) {
				response.status(400).json({ error: 'El motivo debe tener entre 3 y 1000 caracteres.' });
				return;
			}
			functionName = 'reabrir_ticket_controlado';
			args = { ...args, p_motivo: parsed.data.motivo };
		} else {
			functionName = 'cerrar_ticket_controlado';
		}

		const { data, error } = await supabase.rpc(functionName, args);
		if (error) {
			if (error.code === '42501') {
				response.status(403).json({ error: 'No tienes permiso para esta acción.' });
				return;
			}
			if (error.code === 'P0002') {
				response.status(409).json({ error: 'El ticket ya no está disponible para esta transición.' });
				return;
			}
			response.status(400).json({ error: 'No se pudo completar la transición.' });
			return;
		}
		response.status(200).json({ ticket: Array.isArray(data) ? data[0] : data });
	} catch {
		response.status(503).json({ error: 'No se pudo completar la transición.' });
	}
}

app.post('/tickets/:id/resolver', requireAuth, (request: AuthenticatedRequest, response) => lifecycleAction(request, response, 'resolver'));
app.post('/tickets/:id/cerrar', requireAuth, (request: AuthenticatedRequest, response) => lifecycleAction(request, response, 'cerrar'));
app.post('/tickets/:id/reabrir', requireAuth, (request: AuthenticatedRequest, response) => lifecycleAction(request, response, 'reabrir'));

app.post('/tickets', requireAuth, async (request: AuthenticatedRequest, response) => {
	const input = ticketInputSchema.safeParse(request.body);
	if (!input.success) {
		response.status(400).json({ error: 'Los datos del ticket no son válidos.' });
		return;
	}

	try {
		const { supabase } = authOf(request);
		const { data, error } = await supabase.rpc('crear_ticket_controlado', {
			p_titulo: input.data.titulo,
			p_descripcion: input.data.descripcion,
			p_categoria_id: input.data.categoria_id,
			p_prioridad: input.data.prioridad,
		});
		if (error || !data) {
			const status = error?.code === '42501' ? 403 : 400;
			response.status(status).json({ error: status === 403 ? 'Perfil no autorizado.' : 'No se pudo registrar el ticket.' });
			return;
		}
		const ticket = Array.isArray(data) ? data[0] : data;
		response.status(201).json({ ticket });
	} catch {
		response.status(503).json({ error: 'No se pudo registrar el ticket.' });
	}
});

app.listen(port, '0.0.0.0', () => {
	console.log(`Tickets service listening on port ${port}`);
});
