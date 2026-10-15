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

export function buildReportsUrl(base: string, filters: { desde?: string; hasta?: string; area_id?: string }) {
  const baseUrl = new URL(base);
  const endpointPath = '/reports/summary';
  const hasEndpointPath = baseUrl.pathname.replace(/\/+$/, '') === endpointPath;
  if (!hasEndpointPath) {
    const rootPath = baseUrl.pathname.replace(/\/+$/, '');
    baseUrl.pathname = `${rootPath}${endpointPath}`;
  }
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
  baseUrl.search = params.toString();
  return baseUrl;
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
  let data: ReportSummary | null = null;
  try { data = text ? JSON.parse(text) as ReportSummary : null; } catch { data = null; }
  return { status: response.status, data };
}
