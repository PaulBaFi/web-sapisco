import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { z } from 'zod';

const app = express();
const port = Number.parseInt(process.env.PORT ?? '3002', 10);
const filterSchema = z.object({ desde: z.iso.date().optional(), hasta: z.iso.date().optional(), area_id: z.uuid().optional() });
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

app.listen(port, '0.0.0.0', () => console.log(`Reports service listening on port ${port}`));
