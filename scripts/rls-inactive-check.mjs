import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDirectory = fileURLToPath(new URL('.', import.meta.url));
const configPath = join(scriptsDirectory, 'rls-check.local.json');
const sessionPath = join(scriptsDirectory, 'rls-inactive-session.local.json');
const phase = process.argv[2];
const phases = new Set(['active', 'inactive', 'reactivated']);

function stop(message) {
	console.error(message);
	process.exit(2);
}

async function readJson(path, description) {
	try {
		return JSON.parse(await readFile(path, 'utf8'));
	} catch {
		stop(`No se pudo leer ${description}.`);
	}
}

function apiBase(config) {
	return `${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/`;
}

async function restRequest(config, path, token) {
	const response = await fetch(`${apiBase(config)}${path}`, {
		headers: {
			apikey: config.publishableKey,
			Authorization: `Bearer ${token}`,
			Accept: 'application/json',
		},
	});
	const text = await response.text();
	let data = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = null;
	}
	return {
		status: response.status,
		rows: Array.isArray(data) ? data.length : 0,
	};
}

async function login(config) {
	const user = config.users?.solicitante;
	if (!user?.email || !user.password || !config.supabaseUrl || !config.publishableKey) {
		stop('Falta la configuración local del solicitante.');
	}
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: {
			apikey: config.publishableKey,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ email: user.email, password: user.password }),
	});
	if (!response.ok) stop(`No se pudo iniciar sesión del solicitante (HTTP ${response.status}).`);
	const data = await response.json();
	if (!data.access_token || !data.user?.id) stop('La sesión del solicitante no devolvió los datos esperados.');
	await writeFile(sessionPath, JSON.stringify({ accessToken: data.access_token, userId: data.user.id }, null, 2), 'utf8');
	return { accessToken: data.access_token, userId: data.user.id };
}

async function loadSavedSession() {
	const session = await readJson(sessionPath, 'la sesión local guardada');
	if (!session.accessToken || !session.userId) stop('La sesión local guardada está incompleta.');
	return session;
}

async function runPhase(config, session) {
	const ticketIds = Object.values(config.testTicketIds ?? {});
	if (ticketIds.length !== 4 || ticketIds.some((id) => id.includes('REPLACE'))) {
		stop('Faltan los cuatro UUID de tickets en la configuración local.');
	}
	const filter = ticketIds.join(',');
	const resources = {
		roles: 'roles?select=codigo',
		areas: 'areas?select=id&activo=eq.true',
		categorias: 'categorias?select=id&activo=eq.true',
		tickets: `tickets?id=in.(${filter})&select=id`,
		historial: `historial_ticket?ticket_id=in.(${filter})&select=id`,
	};
	const results = {};
	for (const [name, path] of Object.entries(resources)) {
		results[name] = await restRequest(config, path, session.accessToken);
		console.log(JSON.stringify({ phase, resource: name, httpStatus: results[name].status, rows: results[name].rows }));
	}

	const expectedActive = Object.values(results).every((result) => result.status === 200 && result.rows > 0);
	const expectedInactive = Object.values(results).every((result) => result.rows === 0);
	const passed = phase === 'inactive' ? expectedInactive : expectedActive;
	console.log(JSON.stringify({ phase, passed }));
	if (!passed) process.exitCode = 1;
}

async function main() {
	if (!phases.has(phase)) stop('Uso: node scripts/rls-inactive-check.mjs active|inactive|reactivated');
	const config = await readJson(configPath, 'scripts/rls-check.local.json');
	const session = phase === 'active' ? await login(config) : await loadSavedSession();
	await runPhase(config, session);
}

main().catch(() => {
	console.error('No se pudo completar la comprobación de usuario inactivo.');
	process.exitCode = 1;
});
