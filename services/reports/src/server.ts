import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { z } from 'zod';
import { getAdminReport, getCurrentReport, getIncidenceReport, makeCurrentExcel, makeCurrentPdf, makeExcel, makeIncidenceExcel, makeIncidencePdf, makePdf } from './admin-report.js';

const app = express();
const port = Number.parseInt(process.env.PORT ?? '3002', 10);
const filterSchema = z.object({ desde: z.iso.date().optional(), hasta: z.iso.date().optional(), area_id: z.uuid().optional() });
const detailFilterSchema = filterSchema.extend({ tipo: z.enum(['incidencias', 'atencion', 'carga', 'distribucion']).default('incidencias'), categoria_id: z.uuid().optional(), prioridad: z.enum(['baja', 'media', 'alta']).optional(), tecnico_id: z.uuid().optional() });
const incidenceFilterSchema = z.object({ desde: z.iso.date(), hasta: z.iso.date(), area_id: z.uuid().optional(), estado: z.enum(['ABIERTO','EN_PROGRESO','RESUELTO','CERRADO','CANCELADO']).optional(), categoria_id: z.uuid().optional(), prioridad: z.enum(['baja','media','alta']).optional(), page: z.coerce.number().int().min(1).default(1), export: z.coerce.boolean().default(false) });
const currentFilterSchema = z.object({ corte: z.iso.datetime(), area_id: z.uuid().optional(), tecnico_id: z.uuid().optional(), sin_asignar: z.coerce.boolean().default(false), prioridad: z.enum(['baja','media','alta']).optional(), estado: z.enum(['ABIERTO','EN_PROGRESO']).optional(), page: z.coerce.number().int().min(1).default(1), export: z.coerce.boolean().default(false) });
type Profile = { id: string; rol_codigo: string; activo: boolean };
type AuthRequest = Request & { auth?: { supabase: SupabaseClient; user: User; profile: Profile } };

function makeClient(token: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase no configurado.');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
}
function tokenFrom(request: Request) { const header = request.header('authorization'); return header?.startsWith('Bearer ') ? header.slice(7).trim() || null : null; }

async function requireAdmin(request: AuthRequest, response: Response, next: NextFunction) {
  const token = tokenFrom(request);
  if (!token) { response.status(401).json({ error: 'Autenticación requerida.' }); return; }
  try {
    const supabase = makeClient(token);
    const { data: auth, error: authError } = await supabase.auth.getUser(token);
    if (authError || !auth.user) { response.status(401).json({ error: 'Sesión no válida.' }); return; }
    const { data: profile, error } = await supabase.from('usuarios').select('id,rol_codigo,activo').eq('id', auth.user.id).maybeSingle();
    if (error) { response.status(503).json({ error: 'No se pudo verificar el perfil.' }); return; }
    if (!profile?.activo || profile.rol_codigo !== 'ADMIN') { response.status(403).json({ error: 'Solo ADMIN puede consultar reportes.' }); return; }
    request.auth = { supabase, user: auth.user, profile };
    next();
  } catch { response.status(503).json({ error: 'El servicio no está disponible.' }); }
}

app.use(express.json({ limit: '8kb' }));
app.get('/health', (_request, response) => response.status(200).json({ status: 'ok', service: 'reports' }));
app.get('/reports/summary', requireAdmin, async (request: AuthRequest, response) => {
  const filters = filterSchema.safeParse(request.query);
  if (!filters.success || (filters.data.desde && filters.data.hasta && filters.data.desde > filters.data.hasta)) { response.status(400).json({ error: 'Rango de fechas inválido.' }); return; }
  try {
    const { data, error } = await request.auth!.supabase.rpc('obtener_reportes_admin', { p_desde: filters.data.desde ?? null, p_hasta: filters.data.hasta ?? null, p_area_id: filters.data.area_id ?? null });
    if (error) { response.status(400).json({ error: 'No se pudo calcular el reporte.' }); return; }
    response.json(data);
  } catch { response.status(503).json({ error: 'No se pudo calcular el reporte.' }); }
});
app.get('/reports/admin-dashboard', requireAdmin, async (request: AuthRequest, response) => {
  const filters = filterSchema.safeParse(request.query);
  if (!filters.success || (filters.data.desde && filters.data.hasta && filters.data.desde > filters.data.hasta)) { response.status(400).json({ error: 'Rango de fechas inválido.' }); return; }
  try {
    const { data, error } = await request.auth!.supabase.rpc('obtener_dashboard_admin', { p_desde: filters.data.desde ?? null, p_hasta: filters.data.hasta ?? null, p_area_id: filters.data.area_id ?? null });
    if (error) { response.status(400).json({ error: 'No se pudo calcular el dashboard.' }); return; }
    response.json(data);
  } catch { response.status(503).json({ error: 'No se pudo calcular el dashboard.' }); }
});
app.get('/reports/admin-home', requireAdmin, async (request: AuthRequest, response) => {
  const desde = z.iso.date().safeParse(request.query.desde);
  const hasta = z.iso.date().safeParse(request.query.hasta);
  if (!desde.success || !hasta.success || desde.data > hasta.data) { response.status(400).json({ error: 'Periodo mensual inválido.' }); return; }
  try {
    const { data, error } = await request.auth!.supabase.rpc('obtener_inicio_admin', { p_desde: desde.data, p_hasta: hasta.data });
    if (error) { response.status(400).json({ error: 'No se pudo calcular el inicio administrativo.' }); return; }
    response.json(data);
  } catch { response.status(503).json({ error: 'No se pudo calcular el inicio administrativo.' }); }
});
async function adminReport(request: AuthRequest, response: Response) {
  const filters = detailFilterSchema.safeParse(request.query);
  if (!filters.success || (filters.data.desde && filters.data.hasta && filters.data.desde > filters.data.hasta)) { response.status(400).json({ error: 'Filtros de reporte inválidos.' }); return; }
  try {
    const report = await getAdminReport(request.auth!.supabase, filters.data);
    return report;
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === '54000') { response.status(413).json({ error: 'El resultado supera el límite de 5000 registros. Reduce el periodo o los filtros.' }); return null; }
    response.status(400).json({ error: 'No se pudo generar el reporte.' }); return null;
  }
}
app.get('/reports/admin-report', requireAdmin, async (request: AuthRequest, response: Response) => {
  const report = await adminReport(request, response);
  if (report) response.json(report);
});
app.get('/reports/admin-report.xlsx', requireAdmin, async (request: AuthRequest, response: Response) => {
  const report = await adminReport(request, response);
  if (!report) return;
  const file = await makeExcel(report);
  response.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  response.setHeader('Content-Disposition', 'attachment; filename="reporte-admin.xlsx"');
  response.send(file);
});
app.get('/reports/admin-report.pdf', requireAdmin, async (request: AuthRequest, response: Response) => {
  const report = await adminReport(request, response);
  if (!report) return;
  const file = await makePdf(report);
  response.type('application/pdf');
  response.setHeader('Content-Disposition', 'attachment; filename="reporte-admin.pdf"');
  response.send(file);
});
async function incidenceReport(request: AuthRequest, response: Response) {
  const filters = incidenceFilterSchema.safeParse(request.query);
  if (!filters.success || filters.data.desde > filters.data.hasta) { response.status(400).json({ error: 'Los filtros de incidencias son inválidos.' }); return null; }
  try { return await getIncidenceReport(request.auth!.supabase, filters.data, filters.data.export ? 1 : filters.data.page, filters.data.export ? 5000 : 10); }
  catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === '54000') { response.status(413).json({ error: 'El resultado supera 5000 registros. Reduce el periodo o los filtros.' }); return null; }
    response.status(400).json({ error: 'No se pudo generar el reporte de incidencias.' }); return null;
  }
}
app.get('/reports/admin-incidencias', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await incidenceReport(request, response); if (report) response.json(report); });
app.get('/reports/admin-incidencias.xlsx', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await incidenceReport(request, response); if (!report) return; response.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); response.setHeader('Content-Disposition', 'attachment; filename="incidencias.xlsx"'); response.send(await makeIncidenceExcel(report)); });
app.get('/reports/admin-incidencias.pdf', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await incidenceReport(request, response); if (!report) return; response.type('application/pdf'); response.setHeader('Content-Disposition', 'attachment; filename="incidencias.pdf"'); response.send(await makeIncidencePdf(report)); });
async function currentReport(request: AuthRequest, response: Response) {
  const filters = currentFilterSchema.safeParse(request.query);
  if (!filters.success) { response.status(400).json({ error: 'Filtros de vigentes inválidos.' }); return null; }
  try { return await getCurrentReport(request.auth!.supabase, filters.data, filters.data.export ? 1 : filters.data.page, filters.data.export ? 5000 : 10); }
  catch (error) { const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''; if (code === '54000') { response.status(413).json({ error: 'El resultado supera 5000 registros. Reduce los filtros.' }); return null; } response.status(400).json({ error: 'No se pudo generar el reporte de vigentes.' }); return null; }
}
app.get('/reports/admin-vigentes', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await currentReport(request, response); if (report) response.json(report); });
app.get('/reports/admin-vigentes.xlsx', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await currentReport(request, response); if (!report) return; response.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); response.setHeader('Content-Disposition','attachment; filename="vigentes.xlsx"'); response.send(await makeCurrentExcel(report)); });
app.get('/reports/admin-vigentes.pdf', requireAdmin, async (request: AuthRequest, response: Response) => { const report = await currentReport(request, response); if (!report) return; response.type('application/pdf'); response.setHeader('Content-Disposition','attachment; filename="vigentes.pdf"'); response.send(await makeCurrentPdf(report)); });

app.listen(port, '0.0.0.0', () => console.log(`Reports service listening on port ${port}`));
