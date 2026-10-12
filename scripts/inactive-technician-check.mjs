import { readFile, writeFile } from 'node:fs/promises';

const statePath = 'scripts/inactive-technician-check.local.json';

async function config() {
	return {
		rls: JSON.parse(await readFile('scripts/rls-check.local.json', 'utf8')),
		api: JSON.parse(await readFile('scripts/tickets-api-check.local.json', 'utf8')),
		second: JSON.parse(await readFile('scripts/take-concurrency.local.json', 'utf8')).secondTechnician,
	};
}

async function login(config, credentials) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
	if (!response.ok) throw new Error('No se pudo iniciar la sesión de prueba.');
	const data = await response.json();
	return { token: data.access_token, userId: data.user.id };
}

async function rest(config, token, path, options = {}) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, { ...options, headers: { apikey: config.publishableKey, Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
	const text = await response.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
	return { status: response.status, data };
}

async function api(config, token, path, options = {}) {
	const response = await fetch(`${config.apiUrl.replace(/\/$/, '')}${path}`, { ...options, headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers } });
	const text = await response.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
	return { status: response.status, data };
}

async function prepare(values) {
	const requester = await login(values.rls, values.rls.users.solicitante);
	const technician = await login(values.rls, values.second);
	const category = await rest(values.rls, requester.token, 'categorias?nombre=eq.Otros&activo=eq.true&select=id&limit=1');
	const created = await rest(values.rls, requester.token, 'rpc/crear_ticket_controlado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_titulo: `RLS-TECNICO-INACTIVO-${Date.now()}`, p_descripcion: 'Ticket nuevo para probar un técnico inactivo.', p_categoria_id: category.data?.[0]?.id, p_prioridad: 'media' }) });
	const ticket = Array.isArray(created.data) ? created.data[0] : created.data;
	if (created.status !== 200 || !ticket?.id) throw new Error('No se pudo crear el ticket de prueba.');
	await writeFile(statePath, JSON.stringify({ ticketId: ticket.id, technicianId: technician.userId }, null, 2), 'utf8');
	console.log(JSON.stringify({ prepared: true }));
}

async function verifyInactive(values) {
	const state = JSON.parse(await readFile(statePath, 'utf8'));
	const admin = await login(values.rls, values.rls.users.admin);
	const before = await rest(values.rls, admin.token, `tickets?id=eq.${state.ticketId}&select=estado,tecnico_id,fecha_primera_atencion`);
	const historyBefore = await rest(values.rls, admin.token, `historial_ticket?ticket_id=eq.${state.ticketId}&select=evento,tecnico_nuevo&order=created_at.asc`);
	const attempt = await api(values.api, admin.token, `/tickets/${state.ticketId}/asignar`, { method: 'POST', body: JSON.stringify({ tecnico_id: state.technicianId, tecnico_actual_id: null }) });
	const after = await rest(values.rls, admin.token, `tickets?id=eq.${state.ticketId}&select=estado,tecnico_id,fecha_primera_atencion`);
	const historyAfter = await rest(values.rls, admin.token, `historial_ticket?ticket_id=eq.${state.ticketId}&select=evento,tecnico_nuevo&order=created_at.asc`);
	console.log(JSON.stringify({ attemptHttp: attempt.status, ticketUnchanged: JSON.stringify(before.data) === JSON.stringify(after.data), historyUnchanged: JSON.stringify(historyBefore.data) === JSON.stringify(historyAfter.data) }));
}

async function verifyReactivated(values) {
	const state = JSON.parse(await readFile(statePath, 'utf8'));
	const admin = await login(values.rls, values.rls.users.admin);
	const technicians = await api(values.api, admin.token, '/technicians');
	const visible = technicians.data?.technicians?.some((technician) => technician.id === state.technicianId) ?? false;
	console.log(JSON.stringify({ techniciansHttp: technicians.status, technicianVisible: visible }));
}

const values = await config();
const phase = process.argv[2];
if (phase === 'prepare') await prepare(values);
else if (phase === 'inactive') await verifyInactive(values);
else if (phase === 'reactivated') await verifyReactivated(values);
else throw new Error('Uso: prepare|inactive|reactivated');
