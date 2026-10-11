import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDirectory = fileURLToPath(new URL('.', import.meta.url));
const configPath = join(scriptsDirectory, 'rls-check.local.json');
const configExamplePath = join(scriptsDirectory, 'rls-check.example.json');

const requiredTicketKeys = [
	'solicitanteAbierto',
	'adminAbierto',
	'adminAsignadoTecnico',
	'adminAsignadoAdmin',
];

const checks = [];

function check(name, condition, detail = '') {
	checks.push({ name, passed: condition, detail });
}

function failConfiguration(message) {
	console.error(`Configuración incompleta: ${message}`);
	console.error(`Copia ${configExamplePath} como ${configPath} y completa sus valores localmente.`);
	process.exit(2);
}

async function loadConfig() {
	try {
		return JSON.parse(await readFile(configPath, 'utf8'));
	} catch {
		failConfiguration('no se encontró rls-check.local.json.');
	}
}

function validateConfig(config) {
	if (!config.supabaseUrl || config.supabaseUrl.includes('project-ref')) {
		failConfiguration('supabaseUrl todavía usa el valor de ejemplo.');
	}
	if (!config.publishableKey || config.publishableKey.includes('REPLACE')) {
		failConfiguration('publishableKey todavía usa el valor de ejemplo.');
	}
	for (const role of ['solicitante', 'tecnico', 'admin']) {
		const user = config.users?.[role];
		if (!user?.email || !user.password || user.password.includes('REPLACE')) {
			failConfiguration(`falta el correo o contraseña local de ${role}.`);
		}
	}
	for (const key of requiredTicketKeys) {
		const value = config.testTicketIds?.[key];
		if (!value || value.includes('REPLACE') || !isUuid(value)) {
			failConfiguration(`testTicketIds.${key} no contiene un UUID válido.`);
		}
	}
}

function isUuid(value) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function apiUrl(config, path) {
	return `${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`;
}

async function request(config, path, options = {}) {
	const headers = {
		apikey: config.publishableKey,
		Accept: 'application/json',
		...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
		...(options.body ? { 'Content-Type': 'application/json' } : {}),
		...(options.prefer ? { Prefer: options.prefer } : {}),
	};

	const response = await fetch(apiUrl(config, path), {
		method: options.method ?? 'GET',
		headers,
		body: options.body ? JSON.stringify(options.body) : undefined,
	});
	const text = await response.text();
	let data = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = null;
	}
	return { status: response.status, data };
}

async function signIn(config, role) {
	const credentials = config.users[role];
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: {
			apikey: config.publishableKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ email: credentials.email, password: credentials.password }),
	});
	if (!response.ok) {
		throw new Error(`no se pudo iniciar sesión para ${role} (HTTP ${response.status})`);
	}
	const data = await response.json();
	if (!data.access_token || !data.user?.id) {
		throw new Error(`la sesión de ${role} no devolvió los datos esperados`);
	}
	return { token: data.access_token, userId: data.user.id };
}

function idsFrom(data) {
	return Array.isArray(data) ? data.map((row) => row.id) : [];
}

function sameIds(actual, expected) {
	return actual.length === expected.length && expected.every((id) => actual.includes(id));
}

async function checkNoSession(config) {
	for (const table of ['usuarios', 'tickets', 'historial_ticket']) {
		const response = await request(config, `${table}?select=id&limit=1`);
		const denied = response.status === 401 || response.status === 403;
		const empty = response.status === 200 && Array.isArray(response.data) && response.data.length === 0;
		check(`anon no obtiene datos de ${table}`, denied || empty, `HTTP ${response.status}`);
	}
}

async function queryTestTickets(config, session) {
	const ids = Object.values(config.testTicketIds);
	const filter = ids.join(',');
	return request(
		config,
		`tickets?id=in.(${filter})&select=id,codigo,titulo,estado,solicitante_id,tecnico_id&order=codigo.asc`,
		{ token: session.token },
	);
}

async function checkProfile(config, role, session) {
	const response = await request(config, `usuarios?id=eq.${session.userId}&select=id,nombre,rol_codigo,area_id,activo` , {
		token: session.token,
	});
	check(`${role} consulta su propio perfil`, response.status === 200 && idsFrom(response.data).length === 1 && response.data[0].id === session.userId, `HTTP ${response.status}`);
}

async function checkVisibility(config, sessions) {
	const ids = config.testTicketIds;
	const expected = {
		solicitante: [ids.solicitanteAbierto],
		tecnico: [ids.solicitanteAbierto, ids.adminAbierto, ids.adminAsignadoTecnico],
		admin: Object.values(ids),
	};

	for (const role of ['solicitante', 'tecnico', 'admin']) {
		const response = await queryTestTickets(config, sessions[role]);
		const actual = idsFrom(response.data);
		check(`${role} ve exactamente sus tickets autorizados`, response.status === 200 && sameIds(actual, expected[role]), `HTTP ${response.status}, filas ${actual.length}`);
	}
}

async function checkBlockedMutation(config, session, path, method, body, label) {
	const response = await request(config, path, {
		token: session.token,
		method,
		body,
		prefer: 'return=representation',
	});
	const denied = response.status === 401 || response.status === 403;
	const zeroRows = response.status >= 200 && response.status < 300 && Array.isArray(response.data) && response.data.length === 0;
	check(label, denied || zeroRows, `HTTP ${response.status}, filas afectadas ${Array.isArray(response.data) ? response.data.length : 'desconocidas'}`);
}

async function checkWrites(config, sessions) {
	const ids = config.testTicketIds;
	const controlledTitle = '[RLS-PRUEBA-CONTROLADA] Creación autorizada';
	const existingControlled = await request(config, `tickets?titulo=eq.${encodeURIComponent(controlledTitle)}&select=id,solicitante_id,area_id,estado,tecnico_id`, { token: sessions.admin.token });
	let controlledTicket = existingControlled.data?.[0] ?? null;
	if (!controlledTicket) {
		const category = await request(config, 'categorias?nombre=eq.Otros&select=id&limit=1', { token: sessions.solicitante.token });
		const profile = await request(config, `usuarios?id=eq.${sessions.solicitante.userId}&select=area_id`, { token: sessions.solicitante.token });
		const creation = await request(config, 'rpc/crear_ticket_controlado', {
			token: sessions.solicitante.token,
			method: 'POST',
			prefer: 'return=representation',
			body: {
				p_titulo: controlledTitle,
				p_descripcion: 'Ticket creado por la operación controlada de RLS.',
				p_categoria_id: category.data?.[0]?.id,
				p_prioridad: 'baja',
			},
		});
		controlledTicket = Array.isArray(creation.data) ? creation.data[0] : creation.data;
		check('la operación controlada permite crear el ticket propio', creation.status === 200 && Boolean(controlledTicket?.id), `HTTP ${creation.status}`);
	} else {
		check('la operación controlada conserva su ticket de prueba', true, 'ticket existente');
	}
	if (controlledTicket?.id) {
		const controlledDetail = await request(config, `tickets?id=eq.${controlledTicket.id}&select=id,solicitante_id,area_id,estado,tecnico_id`, { token: sessions.solicitante.token });
		const history = await request(config, `historial_ticket?ticket_id=eq.${controlledTicket.id}&select=evento,actor_id&order=created_at.asc`, { token: sessions.solicitante.token });
		const row = controlledDetail.data?.[0];
		const historyRow = history.data?.[0];
		check('la creación controlada fuerza identidad, estado y técnico', controlledDetail.status === 200 && row?.solicitante_id === sessions.solicitante.userId && row.estado === 'ABIERTO' && row.tecnico_id === null, `HTTP ${controlledDetail.status}`);
		check('la creación controlada registra el actor en historial', history.status === 200 && historyRow?.evento === 'CREADO' && historyRow.actor_id === sessions.solicitante.userId, `HTTP ${history.status}`);
	}
	const target = ids.adminAbierto;
	const before = await request(config, `tickets?id=eq.${target}&select=id,titulo,estado,tecnico_id`, { token: sessions.admin.token });
	const original = before.data?.[0];
	if (!original) throw new Error('no se pudo leer el ticket de prueba adminAbierto para verificar escrituras');

	await checkBlockedMutation(config, sessions.admin, `tickets?id=eq.${target}`, 'PATCH', { titulo: original.titulo }, 'el cliente no puede actualizar tickets');
	const afterUpdate = await request(config, `tickets?id=eq.${target}&select=id,titulo,estado,tecnico_id`, { token: sessions.admin.token });
	check('la actualización de ticket no cambió datos', JSON.stringify(afterUpdate.data) === JSON.stringify(before.data));

	await checkBlockedMutation(config, sessions.admin, `tickets?id=eq.${target}`, 'DELETE', null, 'el cliente no puede borrar tickets');
	const afterDelete = await request(config, `tickets?id=eq.${target}&select=id,titulo,estado,tecnico_id`, { token: sessions.admin.token });
	check('el borrado de ticket no cambió datos', JSON.stringify(afterDelete.data) === JSON.stringify(before.data));

	const category = await request(config, 'categorias?nombre=eq.Otros&select=id&limit=1', { token: sessions.admin.token });
	const profile = await request(config, `usuarios?id=eq.${sessions.admin.userId}&select=area_id`, { token: sessions.admin.token });
	const sentinelId = '7f7d6b1e-0b9e-4b77-9e41-000000000001';
	const insertResponse = await request(config, 'tickets', {
		token: sessions.admin.token,
		method: 'POST',
		prefer: 'return=representation',
		body: {
			id: sentinelId,
			titulo: 'RLS insert no autorizado',
			descripcion: 'Este registro no debe poder crearse desde el cliente.',
			categoria_id: category.data?.[0]?.id,
			area_id: profile.data?.[0]?.area_id,
			solicitante_id: sessions.admin.userId,
		},
	});
	const insertDenied = insertResponse.status === 401 || insertResponse.status === 403;
	check('el cliente no puede insertar tickets', insertDenied, `HTTP ${insertResponse.status}`);
	if (!insertDenied && insertResponse.status >= 200 && insertResponse.status < 300) {
		await request(config, `tickets?id=eq.${sentinelId}`, { token: sessions.admin.token, method: 'DELETE', prefer: 'return=minimal' });
	}

	const expectedRoles = {
		solicitante: 'SOLICITANTE',
		tecnico: 'TECNICO',
		admin: 'ADMIN',
	};
	for (const role of ['solicitante', 'tecnico', 'admin']) {
		const expectedRole = expectedRoles[role];
		const profileBefore = await request(config, `usuarios?id=eq.${sessions[role].userId}&select=id,rol_codigo`, { token: sessions[role].token });
		const rowsBefore = Array.isArray(profileBefore.data) ? profileBefore.data.length : 0;
		const originalRole = profileBefore.data?.[0]?.rol_codigo ?? null;
		const attemptedRole = expectedRole === 'ADMIN' ? 'TECNICO' : 'ADMIN';
		const mutation = await request(config, `usuarios?id=eq.${sessions[role].userId}`, {
			token: sessions[role].token,
			method: 'PATCH',
			body: { rol_codigo: attemptedRole },
			prefer: 'return=representation',
		});
		const mutationDenied = mutation.status === 401 || mutation.status === 403;
		const mutationAffectedZeroRows = mutation.status >= 200 && mutation.status < 300 && Array.isArray(mutation.data) && mutation.data.length === 0;
		check(`${role} no puede cambiar su rol`, mutationDenied || mutationAffectedZeroRows, `HTTP ${mutation.status}, filas afectadas ${Array.isArray(mutation.data) ? mutation.data.length : 'desconocidas'}`);

		const profileAfter = await request(config, `usuarios?id=eq.${sessions[role].userId}&select=id,rol_codigo`, { token: sessions[role].token });
		const rowsAfter = Array.isArray(profileAfter.data) ? profileAfter.data.length : 0;
		const obtainedRole = profileAfter.data?.[0]?.rol_codigo ?? null;
		console.log(JSON.stringify({ expectedRole, obtainedRole, httpStatus: mutation.status, rowsBefore, rowsAfter }));
		check(
			`${role} conserva su rol`,
			profileBefore.status === 200
				&& rowsBefore === 1
				&& originalRole === expectedRole
				&& profileAfter.status === 200
				&& rowsAfter === 1
				&& obtainedRole === expectedRole,
		);
	}

	const history = await request(config, `historial_ticket?ticket_id=in.(${Object.values(ids).join(',')})&select=id,detalle&order=created_at.asc&limit=1`, { token: sessions.admin.token });
	const historyRow = history.data?.[0];
	if (!historyRow) throw new Error('no se encontró historial para los tickets de prueba');
	await checkBlockedMutation(config, sessions.admin, `historial_ticket?id=eq.${historyRow.id}`, 'PATCH', { detalle: historyRow.detalle }, 'el cliente no puede modificar el historial');
}

async function main() {
	const config = await loadConfig();
	validateConfig(config);

	const sessions = {
		solicitante: await signIn(config, 'solicitante'),
		tecnico: await signIn(config, 'tecnico'),
		admin: await signIn(config, 'admin'),
	};

	await checkNoSession(config);
	for (const role of ['solicitante', 'tecnico', 'admin']) await checkProfile(config, role, sessions[role]);
	await checkVisibility(config, sessions);
	await checkWrites(config, sessions);

	for (const result of checks) {
		console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.name}${result.detail ? ` (${result.detail})` : ''}`);
	}

	const failed = checks.filter((result) => !result.passed);
	console.log(`Resultado: ${checks.length - failed.length}/${checks.length} comprobaciones correctas.`);
	process.exitCode = failed.length === 0 ? 0 : 1;
}

main().catch((error) => {
	console.error(`No se pudo completar la comprobación: ${error.message}`);
	process.exitCode = 1;
});
