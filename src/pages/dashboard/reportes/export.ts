import type { APIRoute } from 'astro';
import { getAppAuthContext } from '@/lib/auth/server';
import { buildCurrentExportUrl, buildIncidenceExportUrl } from '@/lib/reports/api';

export const GET: APIRoute = async (context) => {
  const responseHeaders = new Headers();
  const auth = await getAppAuthContext(context, responseHeaders).catch(() => null);
  if (!auth || auth.profile.rol_codigo !== 'ADMIN') return new Response('No autorizado.', { status: 403 });
  const format = context.url.searchParams.get('format');
  if (format !== 'xlsx' && format !== 'pdf') return new Response('Formato inválido.', { status: 400 });
  const tipo = context.url.searchParams.get('tipo') ?? 'incidencias';
  if (tipo !== 'incidencias' && tipo !== 'vigentes') return new Response('Este tipo de reporte todavía está pendiente.', { status: 501 });
  if (tipo === 'vigentes') {
    const filters = Object.fromEntries(['corte', 'area_id', 'tecnico_id', 'sin_asignar', 'prioridad', 'estado'].map((key) => [key, context.url.searchParams.get(key) ?? undefined]));
    try {
      const currentFilters = { corte: filters.corte as string, area_id: filters.area_id, tecnico_id: filters.tecnico_id, sin_asignar: filters.sin_asignar === 'true', prioridad: filters.prioridad, estado: filters.estado };
      const upstream = await fetch(buildCurrentExportUrl(format, currentFilters), { headers: { Accept: 'application/octet-stream', Authorization: `Bearer ${auth.accessToken}` } });
      if (!upstream.ok) return new Response(await upstream.text(), { status: upstream.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      const headers = new Headers(); headers.set('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream'); headers.set('Content-Disposition', upstream.headers.get('content-disposition') ?? `attachment; filename="vigentes.${format}"`); return new Response(await upstream.arrayBuffer(), { headers });
    } catch { return new Response('No se pudo generar la exportación.', { status: 503 }); }
  }
  const filters = Object.fromEntries(['desde', 'hasta', 'area_id', 'estado', 'categoria_id', 'prioridad'].map((key) => [key, context.url.searchParams.get(key) ?? undefined]));
  try {
    const destination = buildIncidenceExportUrl(format, filters as { desde: string; hasta: string; area_id?: string; estado?: string; categoria_id?: string; prioridad?: string });
    const upstream = await fetch(destination, { headers: { Accept: format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf', Authorization: `Bearer ${auth.accessToken}` } });
    if (!upstream.ok) return new Response(await upstream.text(), { status: upstream.status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    const headers = new Headers(responseHeaders);
    headers.set('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
    headers.set('Content-Disposition', upstream.headers.get('content-disposition') ?? `attachment; filename="reporte-admin.${format}"`);
    return new Response(await upstream.arrayBuffer(), { status: 200, headers });
  } catch {
    return new Response('No se pudo generar la exportación.', { status: 503 });
  }
};
