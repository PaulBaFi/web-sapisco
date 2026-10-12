import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile('scripts/rls-check.local.json', 'utf8'));
const supabaseBase = config.supabaseUrl.replace(/\/$/, '');
const reportsBase = (process.env.REPORTS_API_URL ?? 'http://127.0.0.1:3002').replace(/\/$/, '');

async function login() {
  const response = await fetch(`${supabaseBase}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' }, body: JSON.stringify(config.users.admin) });
  if (!response.ok) throw new Error('No se pudo iniciar sesión ADMIN.');
  return (await response.json()).access_token;
}

async function rest(token, path) {
  const response = await fetch(`${supabaseBase}/rest/v1/${path}`, { headers: { apikey: config.publishableKey, Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const text = await response.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (!response.ok) throw new Error(`Supabase respondió HTTP ${response.status}.`);
  return data;
}

async function report(token, query = '') {
  const response = await fetch(`${reportsBase}/reports/summary${query}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const text = await response.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, data };
}

function localDate(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function filterRows(tickets, { desde = '', hasta = '', area_id = '' } = {}) {
  return tickets.filter((ticket) => {
    const date = localDate(ticket.created_at);
    return (!desde || date >= desde) && (!hasta || date <= hasta) && (!area_id || ticket.area_id === area_id);
  });
}

function independent(rows, categories) {
  const categoryNames = new Map(categories.map((category) => [category.id, category.nombre]));
  const count = (values, key) => [...values.reduce((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map())].sort(([a], [b]) => String(a).localeCompare(String(b))).map(([label, cantidad]) => ({ [key]: label, cantidad }));
  const timed = (field, valid) => {
    const validRows = rows.filter(valid);
    const minutes = validRows.map((row) => (new Date(row[field]).getTime() - new Date(row.created_at).getTime()) / 60000);
    return { averageMinutes: minutes.length ? Number((minutes.reduce((sum, value) => sum + value, 0) / minutes.length).toFixed(2)) : null, cases: minutes.length, unit: 'minutos' };
  };
  return {
    countsByStatus: count(rows.map((row) => row.estado), 'estado'),
    byCategory: count(rows.map((row) => categoryNames.get(row.categoria_id) ?? null), 'categoria'),
    byPriority: count(rows.map((row) => row.prioridad), 'prioridad'),
    averages: {
      firstAttention: timed('fecha_primera_atencion', (row) => row.fecha_primera_atencion && new Date(row.fecha_primera_atencion) >= new Date(row.created_at)),
      resolution: timed('fecha_resolucion', (row) => ['RESUELTO', 'CERRADO'].includes(row.estado) && row.resolucion && row.fecha_resolucion && new Date(row.fecha_resolucion) >= new Date(row.created_at)),
    },
  };
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  return value;
}
function equal(expected, obtained) { return JSON.stringify(canonical(expected)) === JSON.stringify(canonical(obtained)); }

async function main() {
  const token = await login();
  const [tickets, categories] = await Promise.all([
    rest(token, 'tickets?select=id,estado,prioridad,categoria_id,area_id,created_at,fecha_primera_atencion,fecha_resolucion,resolucion'),
    rest(token, 'categorias?select=id,nombre'),
  ]);
  const dates = tickets.map((ticket) => localDate(ticket.created_at)).sort();
  const fullRange = { desde: dates[0] ?? '1900-01-01', hasta: dates.at(-1) ?? '2100-01-01' };
  const areaId = tickets.find((ticket) => ticket.area_id)?.area_id ?? '';
  const cases = [
    { name: 'filtros vacíos', filters: {} },
    { name: 'rango completo en America/Lima', filters: fullRange },
    { name: 'filtro por área', filters: { ...fullRange, area_id: areaId } },
    { name: 'día límite de creación', filters: dates[0] ? { desde: dates[0], hasta: dates[0] } : { desde: '1900-01-01', hasta: '1900-01-01' } },
    { name: 'rango sin datos', filters: { desde: '1900-01-01', hasta: '1900-01-02' } },
  ];
  for (const testCase of cases) {
    const params = new URLSearchParams(Object.entries(testCase.filters).filter(([, value]) => value));
    const apiResult = await report(token, params.size ? `?${params}` : '');
    const expected = independent(filterRows(tickets, testCase.filters), categories);
    const obtained = apiResult.data;
    const matches = apiResult.status === 200 && obtained && equal(expected.countsByStatus, obtained.countsByStatus) && equal(expected.byCategory, obtained.byCategory) && equal(expected.byPriority, obtained.byPriority) && equal(expected.averages, obtained.averages);
    console.log(JSON.stringify({ name: testCase.name, httpStatus: apiResult.status, expected, obtained, matches }));
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
