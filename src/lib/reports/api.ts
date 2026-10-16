export type ReportSummary = {
  filters: { desde: string | null; hasta: string | null; area_id: string | null; timezone: string };
  countsByStatus: Array<{ estado: string; cantidad: number }>;
  byCategory: Array<{ categoria: string | null; cantidad: number }>;
  byPriority: Array<{ prioridad: string; cantidad: number }>;
  averages: {
    firstAttention: { averageMinutes: number | null; cases: number; unit: string };
    resolution: { averageMinutes: number | null; cases: number; unit: string };
  };
};

export type AdminDashboard = {
	filters: { desde: string | null; hasta: string | null; area_id: string | null; timezone: string };
	kpis: {
		pending: number;
		unassigned: number;
		oldestPending: { ageMinutes: number | null; createdAt: string | null };
		firstAttention: { averageMinutes: number | null; cases: number; unit: string };
		resolution: { averageMinutes: number | null; cases: number; unit: string };
	};
	activity: {
		createdResolvedByWeek: Array<{ week: string; created: number; resolved: number }>;
		byArea: Array<{ label: string | null; count: number }>;
		byCategory: Array<{ label: string | null; count: number }>;
	};
	pendingByTechnician: Array<{ technician: string; count: number }>;
	attentionQueue: Array<{ id: string; codigo: string; titulo: string; prioridad: string; estado: string; createdAt: string; area: string | null; technician: string }>;
};

export type AdminHome = {
	period: { desde: string; hasta: string; timezone: string };
	kpis: {
		created: number;
		resolved: number;
		cancelled: number;
		currentPending: number;
		firstAttention: { averageMinutes: number | null; cases: number; unit: string };
	};
	stateDistribution: Array<{ estado: string; count: number }>;
	topResolvers: Array<{ technician: string; count: number }>;
	daily: Array<{ date: string; created: number; resolved: number }>;
};

export type IncidenceReport = {
	filters: { desde: string; hasta: string; area_id: string | null; estado: string | null; categoria_id: string | null; prioridad: string | null; timezone: string };
	total: number;
	page: number;
	pageSize: number;
	details: Array<{ id: string; codigo: string; titulo: string; created_at: string; solicitante: string; area: string | null; categoria: string | null; prioridad: string; estado: string; tecnico: string | null }>;
};
export type CurrentReport = { cutoff: string; filters: Record<string, string | boolean | null>; total: number; page: number; pageSize: number; byPriority: Array<{ label: string; count: number }>; details: Array<{ id: string; codigo: string; titulo: string; created_at: string; prioridad: string; estado: string; area: string | null; tecnico: string | null; age_hours: number }> };

export type AdminReport = {
	filters: { tipo: 'incidencias' | 'atencion' | 'carga' | 'distribucion'; desde: string | null; hasta: string | null; area_id: string | null; categoria_id: string | null; prioridad: string | null; tecnico_id: string | null; timezone: string };
	limit: { maxRows: number; total: number; returned: number; truncated: boolean };
	executive: { created: number; resolved: number; closed: number; cancelled: number; pendingCurrent: number; unassignedCurrent: number };
	kpis: { firstAttention: { averageMinutes: number | null; cases: number; unit: string }; resolution: { averageMinutes: number | null; cases: number; unit: string } };
	activity: AdminDashboard['activity'];
	technicians: Array<{ technician: string; pending: number; resolved: number; first_attention_minutes: number | null; first_attention_cases: number }>;
	details: Array<{ id: string; codigo: string; createdAt: string; firstAttentionAt: string | null; resolvedAt: string | null; area: string | null; category: string | null; priority: string; status: string; technician: string }>;
};

export function buildReportsUrl(base: string, filters: { desde?: string; hasta?: string; area_id?: string }) {
  return buildReportsEndpointUrl(base, '/reports/summary', filters);
}

function buildReportsEndpointUrl(base: string, endpointPath: string, filters: Record<string, string | undefined>) {
  const baseUrl = new URL(base);
  const currentPath = baseUrl.pathname.replace(/\/+$/, '');
  const knownEndpoint = currentPath === '/reports/summary' || currentPath === '/reports/admin-dashboard';
  const endpointIndex = currentPath.indexOf('/reports');
  const rootPath = knownEndpoint ? currentPath.slice(0, endpointIndex) : currentPath;
  baseUrl.pathname = currentPath === endpointPath ? currentPath : `${rootPath}${endpointPath}`;
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
  baseUrl.search = params.toString();
  return baseUrl;
}

async function requestReport<T>(token: string, destination: URL) {
  console.info('[reports-api-request]', JSON.stringify({ tokenPresent: Boolean(token), hostname: destination.hostname, pathname: destination.pathname }));
  let response: Response;
  try {
    response = await fetch(destination, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
  } catch {
    console.info('[reports-api-transport-error]', JSON.stringify({ tokenPresent: Boolean(token), hostname: destination.hostname, pathname: destination.pathname }));
    throw new Error('No se pudo conectar con la API de reportes.');
  }
  const responseUrl = new URL(response.url);
  console.info('[reports-api-response]', JSON.stringify({ tokenPresent: Boolean(token), hostname: responseUrl.hostname, pathname: responseUrl.pathname, redirected: response.redirected, httpStatus: response.status, contentType: response.headers.get('content-type') ?? null }));
  const text = await response.text();
  let data: T | null = null;
  try { data = text ? JSON.parse(text) as T : null; } catch { data = null; }
  return { status: response.status, data };
}

export async function getReportSummary(token: string, filters: { desde?: string; hasta?: string; area_id?: string }) {
  const base = import.meta.env.REPORTS_API_URL;
  if (!base) {
    console.info('[reports-api-config]', JSON.stringify({ configured: false }));
    throw new Error('La API de reportes no está configurada.');
  }
  let destination: URL;
  try {
    destination = buildReportsUrl(base, filters);
  } catch {
    console.info('[reports-api-config]', JSON.stringify({ configured: false }));
    throw new Error('La URL de reportes no es válida.');
  }
  try {
    return await requestReport<ReportSummary>(token, destination);
  } catch {
    throw new Error('No se pudo conectar con la API de reportes.');
  }
}

export async function getAdminDashboard(token: string, filters: { desde?: string; hasta?: string; area_id?: string }) {
  const base = import.meta.env.REPORTS_API_URL;
  if (!base) throw new Error('La API de reportes no está configurada.');
  const destination = buildReportsEndpointUrl(base, '/reports/admin-dashboard', filters);
  return requestReport<AdminDashboard>(token, destination);
}

export async function getAdminHome(token: string, desde: string, hasta: string) {
	const base = import.meta.env.REPORTS_API_URL;
	if (!base) throw new Error('La API de reportes no está configurada.');
	return requestReport<AdminHome>(token, buildReportsEndpointUrl(base, '/reports/admin-home', { desde, hasta }));
}

export async function getIncidenceReport(token: string, filters: { desde: string; hasta: string; area_id?: string; estado?: string; categoria_id?: string; prioridad?: string }, page = 1) {
	const base = import.meta.env.REPORTS_API_URL;
	if (!base) throw new Error('La API de reportes no está configurada.');
	return requestReport<IncidenceReport>(token, buildReportsEndpointUrl(base, '/reports/admin-incidencias', { ...filters, page: String(page) }));
}

export function buildIncidenceExportUrl(format: 'xlsx' | 'pdf', filters: { desde: string; hasta: string; area_id?: string; estado?: string; categoria_id?: string; prioridad?: string }) {
	const base = import.meta.env.REPORTS_API_URL;
	if (!base) throw new Error('La API de reportes no está configurada.');
	return buildReportsEndpointUrl(base, `/reports/admin-incidencias.${format}`, { ...filters, export: 'true' });
}

export async function getCurrentReport(token: string, filters: { corte: string; area_id?: string; tecnico_id?: string; sin_asignar?: boolean; prioridad?: string; estado?: string }, page = 1) {
  const base = import.meta.env.REPORTS_API_URL;
  if (!base) throw new Error('La API de reportes no está configurada.');
  return requestReport<CurrentReport>(token, buildReportsEndpointUrl(base, '/reports/admin-vigentes', { ...filters, sin_asignar: String(filters.sin_asignar ?? false), page: String(page) }));
}

export function buildCurrentExportUrl(format: 'xlsx' | 'pdf', filters: { corte: string; area_id?: string; tecnico_id?: string; sin_asignar?: boolean; prioridad?: string; estado?: string }) {
  const base = import.meta.env.REPORTS_API_URL;
  if (!base) throw new Error('La API de reportes no está configurada.');
  return buildReportsEndpointUrl(base, `/reports/admin-vigentes.${format}`, { ...filters, sin_asignar: String(filters.sin_asignar ?? false), export: 'true' });
}

export function buildAdminReportExportUrl(format: 'xlsx' | 'pdf', filters: { tipo?: string; desde?: string; hasta?: string; area_id?: string; categoria_id?: string; prioridad?: string; tecnico_id?: string }) {
	const base = import.meta.env.REPORTS_API_URL;
	if (!base) throw new Error('La API de reportes no está configurada.');
	return buildReportsEndpointUrl(base, `/reports/admin-report.${format}`, filters);
}

export async function getAdminReport(token: string, filters: { tipo?: string; desde?: string; hasta?: string; area_id?: string; categoria_id?: string; prioridad?: string; tecnico_id?: string }) {
	const base = import.meta.env.REPORTS_API_URL;
	if (!base) throw new Error('La API de reportes no está configurada.');
	return requestReport<AdminReport>(token, buildReportsEndpointUrl(base, '/reports/admin-report', filters));
}
