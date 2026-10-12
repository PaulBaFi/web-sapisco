import { readFile } from 'node:fs/promises';

async function readJson(path) { return JSON.parse(await readFile(path, 'utf8')); }
function report(name, value) { console.log(`${name}: ${JSON.stringify(value)}`); }

async function login(config, role) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
		method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' }, body: JSON.stringify(config.users[role]),
	});
	if (!response.ok) throw new Error(`No se pudo iniciar sesión de ${role}.`);
	const data = await response.json();
	return { token: data.access_token, userId: data.user.id };
}

async function supabase(config, token, path, options = {}) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, {
		...options, headers: { apikey: config.publishableKey, Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
	});
	const text = await response.text();
	let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
	return { status: response.status, data };
}

async function api(config, token, path, options = {}) {
	const response = await fetch(`${config.apiUrl.replace(/\/$/, '')}${path}`, {
		...options, headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers },
	});
	const text = await response.text();
	let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
	return { status: response.status, data };
}

async function main() {
	const config = await readJson('scripts/rls-check.local.json');
	const apiConfig = await readJson('scripts/tickets-api-check.local.json');
	const [requester, technician, admin] = await Promise.all([
		login(config, 'solicitante'), login(config, 'tecnico'), login(config, 'admin'),
	]);

	const migrationProbe = await api(apiConfig, technician.token, '/tickets/00000000-0000-4000-8000-000000000001/resolver', { method: 'POST', body: JSON.stringify({ resolucion: 'Prueba de disponibilidad de la operación.' }) });
	if (migrationProbe.status === 400) {
		console.log('MIGRATION_PENDING: aplicar 20261011000500_ticket_lifecycle.sql antes de crear el ticket de prueba.');
		return;
	}

	const category = await supabase(config, requester.token, 'categorias?nombre=eq.Otros&activo=eq.true&select=id&limit=1');
	const created = await supabase(config, requester.token, 'rpc/crear_ticket_controlado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_titulo: `RLS-CICLO-${Date.now()}`, p_descripcion: 'Ticket nuevo para comprobar el ciclo de resolución, reapertura y cierre.', p_categoria_id: category.data?.[0]?.id, p_prioridad: 'media' }) });
	const ticket = Array.isArray(created.data) ? created.data[0] : created.data;
	if (created.status !== 200 || !ticket?.id) throw new Error('No se pudo crear el ticket nuevo.');
	const id = ticket.id;

	const take = await api(apiConfig, technician.token, `/tickets/${id}/tomar`, { method: 'POST' });
	const requesterResolve = await api(apiConfig, requester.token, `/tickets/${id}/resolver`, { method: 'POST', body: JSON.stringify({ resolucion: 'No autorizado.' }) });
	const invalidResolve = await api(apiConfig, technician.token, `/tickets/${id}/resolver`, { method: 'POST', body: JSON.stringify({ resolucion: 'corta' }) });
	const resolve = await api(apiConfig, technician.token, `/tickets/${id}/resolver`, { method: 'POST', body: JSON.stringify({ resolucion: 'Se reemplazó el componente y se verificó el funcionamiento.' }) });
	const adminClose = await api(apiConfig, admin.token, `/tickets/${id}/cerrar`, { method: 'POST' });
	const technicianReopen = await api(apiConfig, technician.token, `/tickets/${id}/reabrir`, { method: 'POST', body: JSON.stringify({ motivo: 'El usuario solicita una corrección.' }) });
	const reopen = await api(apiConfig, requester.token, `/tickets/${id}/reabrir`, { method: 'POST', body: JSON.stringify({ motivo: 'La solución requiere una corrección adicional.' }) });
	const adminResolve = await api(apiConfig, admin.token, `/tickets/${id}/resolver`, { method: 'POST', body: JSON.stringify({ resolucion: 'Se aplicó la corrección y se confirmó el funcionamiento.' }) });
	const close = await api(apiConfig, requester.token, `/tickets/${id}/cerrar`, { method: 'POST' });
	const terminalReopen = await api(apiConfig, requester.token, `/tickets/${id}/reabrir`, { method: 'POST', body: JSON.stringify({ motivo: 'Intento posterior al cierre.' }) });

	report('estados', { take: take.status, requesterResolve: requesterResolve.status, invalidResolve: invalidResolve.status, resolve: resolve.status, adminClose: adminClose.status, technicianReopen: technicianReopen.status, reopen: reopen.status, adminResolve: adminResolve.status, close: close.status, terminalReopen: terminalReopen.status });
	for (const diagnostic of [{ operation: 'adminClose', expected: 403, result: adminClose }, { operation: 'technicianReopen', expected: 403, result: technicianReopen }]) {
		if (diagnostic.result.status !== diagnostic.expected) {
			console.log(JSON.stringify({ operation: diagnostic.operation, expectedHttp: diagnostic.expected, obtainedHttp: diagnostic.result.status, message: typeof diagnostic.result.data?.error === 'string' ? diagnostic.result.data.error : 'Sin mensaje sanitizado.' }));
		}
	}

	const finalTicket = await supabase(config, admin.token, `tickets?id=eq.${id}&select=estado,tecnico_id,fecha_primera_atencion,fecha_resolucion,fecha_cierre`);
	const history = await supabase(config, admin.token, `historial_ticket?ticket_id=eq.${id}&select=evento,actor_id,detalle&order=created_at.asc`);
	const rows = Array.isArray(history.data) ? history.data : [];
	const final = finalTicket.data?.[0];
	report('resultado', {
		flujoCorrecto: take.status === 200 && requesterResolve.status === 403 && invalidResolve.status === 400 && resolve.status === 200 && adminClose.status === 403 && technicianReopen.status === 403 && reopen.status === 200 && adminResolve.status === 200 && close.status === 200 && terminalReopen.status === 409,
		estadoFinalCerrado: final?.estado === 'CERRADO',
		fechasRegistradas: Boolean(final?.fecha_primera_atencion && final?.fecha_resolucion && final?.fecha_cierre),
		historialFilas: rows.length,
		historialIncluyeReapertura: rows.some((row) => row.evento === 'ESTADO' && row.detalle === 'La solución requiere una corrección adicional.'),
		actoresRegistrados: rows.every((row) => Boolean(row.actor_id)),
	});
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
