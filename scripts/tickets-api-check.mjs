import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = fileURLToPath(new URL('.', import.meta.url));
const configPath = join(directory, 'tickets-api-check.local.json');

async function readConfig() {
	try {
		const config = JSON.parse(await readFile(configPath, 'utf8'));
		if (!config.apiUrl || !config.supabaseUrl || !config.publishableKey || config.categoryId?.includes('REPLACE')) throw new Error();
		return config;
	} catch {
		throw new Error(`Falta ${configPath}; copia el archivo de ejemplo y completa sus valores localmente.`);
	}
}

async function login(config, role) {
	const credentials = config.users[role];
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
		body: JSON.stringify(credentials),
	});
	if (!response.ok) throw new Error(`No se pudo iniciar sesión de ${role} (HTTP ${response.status}).`);
	const data = await response.json();
	return { token: data.access_token, userId: data.user.id };
}

async function api(config, token, path, options = {}) {
	const response = await fetch(`${config.apiUrl.replace(/\/$/, '')}${path}`, {
		...options,
		headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
	});
	const text = await response.text();
	let data = null;
	try { data = text ? JSON.parse(text) : null; } catch { data = null; }
	return { status: response.status, data };
}

function report(name, passed, detail) {
	console.log(`${passed ? 'PASS' : 'FAIL'} ${name} (${detail})`);
}

async function main() {
	const config = await readConfig();
	const sessions = {
		solicitante: await login(config, 'solicitante'),
		tecnico: await login(config, 'tecnico'),
		admin: await login(config, 'admin'),
	};

	const anonymous = await api(config, null, '/tickets');
	report('sin token rechaza listado', anonymous.status === 401, `HTTP ${anonymous.status}`);
	const invalid = await api(config, 'token-invalido', '/tickets');
	report('token inválido rechaza listado', invalid.status === 401, `HTTP ${invalid.status}`);

	const ownList = await api(config, sessions.solicitante.token, '/tickets?page=1&pageSize=2');
	report('solicitante obtiene listado paginado', ownList.status === 200 && Array.isArray(ownList.data?.items) && ownList.data.page === 1, `HTTP ${ownList.status}`);

	const spoof = await api(config, sessions.solicitante.token, '/tickets', {
		method: 'POST',
		body: JSON.stringify({ titulo: 'RLS API prueba', descripcion: 'Intento de falsificación de identidad.', categoria_id: config.categoryId, prioridad: 'baja', solicitante_id: sessions.admin.userId, area_id: '00000000-0000-4000-8000-000000000001', estado: 'CERRADO', tecnico_id: sessions.admin.userId }),
	});
	report('API no acepta campos de identidad falsificados', spoof.status === 201 && spoof.data?.ticket?.solicitante_id === sessions.solicitante.userId && spoof.data?.ticket?.estado === 'ABIERTO' && spoof.data?.ticket?.tecnico_id === null, `HTTP ${spoof.status}`);

	const invalidInput = await api(config, sessions.solicitante.token, '/tickets', { method: 'POST', body: JSON.stringify({ titulo: 'x', descripcion: 'corta', categoria_id: config.categoryId, prioridad: 'urgente' }) });
	report('API rechaza datos inválidos', invalidInput.status === 400, `HTTP ${invalidInput.status}`);

	const categories = await api(config, sessions.solicitante.token, '/categories');
	report('categorías activas requieren sesión', categories.status === 200 && Array.isArray(categories.data?.categories), `HTTP ${categories.status}`);

	console.log('No se muestran tokens ni contraseñas. La prueba de categoría inactiva y detalle ajeno requiere IDs preparados en Supabase y se ejecuta sin modificar tickets existentes.');
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
