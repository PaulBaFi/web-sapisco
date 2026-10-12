import { readFile } from 'node:fs/promises';

const rlsConfigPath = 'scripts/rls-check.local.json';
const localConfigPath = 'scripts/take-concurrency.local.json';

async function readJson(path) {
	return JSON.parse(await readFile(path, 'utf8'));
}

function printResult(name, data) {
	console.log(`${name}: ${JSON.stringify(data)}`);
}

async function login(config, role, credentials = config.users[role]) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
		body: JSON.stringify(credentials),
	});
	if (!response.ok) throw new Error(`No se pudo iniciar sesión de ${role}.`);
	const data = await response.json();
	return { token: data.access_token, userId: data.user.id };
}

async function supabaseRequest(config, token, path, options = {}) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, {
		...options,
		headers: { apikey: config.publishableKey, Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
	});
	const text = await response.text();
	let data = null;
	try { data = text ? JSON.parse(text) : null; } catch { data = null; }
	return { status: response.status, data };
}

async function apiRequest(base, token, path, options = {}) {
	const response = await fetch(`${base.replace(/\/$/, '')}${path}`, {
		...options,
		headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers },
	});
	const text = await response.text();
	let data = null;
	try { data = text ? JSON.parse(text) : null; } catch { data = null; }
	return { status: response.status, data };
}

async function main() {
	const rlsConfig = await readJson(rlsConfigPath);
	const localConfig = await readJson(localConfigPath);
	if (!localConfig.secondTechnician?.email || !localConfig.secondTechnician.password || localConfig.secondTechnician.password.includes('REPLACE')) {
		throw new Error(`Completa las credenciales de la segunda cuenta en ${localConfigPath}.`);
	}

	const requester = await login(rlsConfig, 'solicitante');
	const technicianOne = await login(rlsConfig, 'tecnico');
	const technicianTwo = await login(rlsConfig, 'tecnico2', localConfig.secondTechnician);
	const admin = await login(rlsConfig, 'admin');

	const category = await supabaseRequest(rlsConfig, requester.token, 'categorias?nombre=eq.Otros&activo=eq.true&select=id&limit=1');
	const categoryId = category.data?.[0]?.id;
	if (category.status !== 200 || !categoryId) throw new Error('No se encontró una categoría activa para la prueba.');

	const marker = `RLS-TOMA-CONCURRENTE-${Date.now()}`;
	const created = await supabaseRequest(rlsConfig, requester.token, 'rpc/crear_ticket_controlado', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			p_titulo: marker,
			p_descripcion: 'Ticket nuevo para comprobar la toma concurrente de dos técnicos.',
			p_categoria_id: categoryId,
			p_prioridad: 'media',
		}),
	});
	const createdTicket = Array.isArray(created.data) ? created.data[0] : created.data;
	if (created.status !== 200 || !createdTicket?.id || createdTicket.estado !== 'ABIERTO' || createdTicket.tecnico_id !== null) {
		throw new Error('No se pudo crear el ticket nuevo en estado inicial esperado.');
	}
	printResult('ticket_nuevo', { creado: true, estadoInicialCorrecto: true });

	const takePath = `/tickets/${createdTicket.id}/tomar`;
	const [takeOne, takeTwo] = await Promise.all([
		apiRequest(localConfig.apiUrl, technicianOne.token, takePath, { method: 'POST' }),
		apiRequest(localConfig.apiUrl, technicianTwo.token, takePath, { method: 'POST' }),
	]);
	const statuses = [takeOne.status, takeTwo.status].sort((a, b) => a - b);
	printResult('toma_concurrente', { estadosHttp: statuses, unGanador: statuses[0] === 200 && statuses[1] === 409 });

	const finalTicket = await supabaseRequest(rlsConfig, admin.token, `tickets?id=eq.${createdTicket.id}&select=estado,tecnico_id,fecha_primera_atencion`);
	const final = finalTicket.data?.[0];
	const winnerIsTechnician = final?.tecnico_id === technicianOne.userId || final?.tecnico_id === technicianTwo.userId;
	printResult('ticket_final', {
		consultaHttp: finalTicket.status,
		estadoEnProgreso: final?.estado === 'EN_PROGRESO',
		tecnicoAsignado: winnerIsTechnician,
		primeraAtencionRegistrada: Boolean(final?.fecha_primera_atencion),
	});

	const history = await supabaseRequest(rlsConfig, admin.token, `historial_ticket?ticket_id=eq.${createdTicket.id}&select=evento,actor_id&order=created_at.asc`);
	const historyRows = Array.isArray(history.data) ? history.data : [];
	const actorEvents = historyRows.filter((row) => row.actor_id === final?.tecnico_id).map((row) => row.evento);
	printResult('historial', {
		consultaHttp: history.status,
		incluyeEstado: actorEvents.includes('ESTADO'),
		incluyeTecnico: actorEvents.includes('TECNICO'),
		actorEsGanador: actorEvents.length >= 2,
	});

	const requesterAttempt = await apiRequest(localConfig.apiUrl, requester.token, takePath, { method: 'POST' });
	const adminAttempt = await apiRequest(localConfig.apiUrl, admin.token, takePath, { method: 'POST' });
	printResult('rechazos', { solicitanteHttp: requesterAttempt.status, adminHttp: adminAttempt.status, ambosRechazados: requesterAttempt.status === 403 && adminAttempt.status === 403 });
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
