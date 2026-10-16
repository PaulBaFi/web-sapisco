import type { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type StateRow = { estado: string; count: number };
type Props = {
  topResolvers: Array<{ technician: string; count: number }>;
  stateDistribution: StateRow[];
  daily: Array<{ date: string; created: number; resolved: number }>;
};

const stateColors: Record<string, string> = { ABIERTO: '#3B82F6', EN_PROGRESO: '#F97316', RESUELTO: '#16A34A', CERRADO: '#6B7280', CANCELADO: '#DC2626' };
const stateLabels: Record<string, string> = { ABIERTO: 'Abierto', EN_PROGRESO: 'En progreso', RESUELTO: 'Resuelto', CERRADO: 'Cerrado', CANCELADO: 'Cancelado' };
const tooltipStyle = { borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' };
const dateLabel = (date: string) => new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'America/Lima' }).format(new Date(`${date}T12:00:00-05:00`));

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-panel border border-border bg-surface p-4" aria-label={title}><h3 className="font-semibold text-text">{title}</h3>{children}</section>;
}

function Empty({ text }: { text: string }) {
  return <p className="py-10 text-sm text-text-muted">{text}</p>;
}

export default function AdminHomeCharts({ topResolvers, stateDistribution, daily }: Props) {
  const stateTotal = stateDistribution.reduce((sum, row) => sum + row.count, 0);
  const stateChartData = stateDistribution.map((row) => ({ ...row, fill: stateColors[row.estado] ?? 'var(--primary)' }));
  return <div className="mt-6 grid gap-6">
    <div className="grid gap-6 xl:grid-cols-2">
      <Panel title="Top 5 técnicos con más tickets resueltos">
        {topResolvers.length === 0 ? <Empty text="Sin resoluciones registradas este mes." /> : <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={topResolvers} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 12 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} stroke="var(--text-muted)" tickLine={false} axisLine={false} fontSize={12} /><YAxis type="category" dataKey="technician" width={120} stroke="var(--text-muted)" tickLine={false} axisLine={false} fontSize={12} /><Tooltip formatter={(value) => [value, 'Tickets resueltos']} contentStyle={tooltipStyle} /><Bar dataKey="count" fill="var(--primary)" radius={[0, 4, 4, 0]} label={{ position: 'right', fill: 'var(--text)' }} /></BarChart></ResponsiveContainer></div>}
        <p className="mt-2 text-xs text-text-muted">Atribución por el responsable del evento de resolución; cada ticket cuenta una vez.</p>
        <ul className="sr-only">{topResolvers.map((row) => <li key={row.technician}>{row.technician}: {row.count} tickets resueltos.</li>)}</ul>
      </Panel>
      <Panel title="Estado actual de los tickets creados este mes">
        {stateTotal === 0 ? <Empty text="Sin tickets creados este mes." /> : <div className="grid items-center gap-4 sm:grid-cols-[minmax(180px,1fr)_minmax(170px,1fr)]"><div className="h-64"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stateChartData} dataKey="count" nameKey="estado" innerRadius="52%" outerRadius="76%" paddingAngle={2} fill="var(--primary)" /><Tooltip formatter={(value, _name, item) => [`${value} (${Math.round((Number(value) / stateTotal) * 100)}%)`, stateLabels[item?.payload?.estado] ?? item?.payload?.estado]} contentStyle={tooltipStyle} /></PieChart></ResponsiveContainer></div><div className="grid gap-2">{stateDistribution.map((row) => <div className="flex items-center justify-between gap-3 text-sm" key={row.estado}><span className="flex items-center gap-2 text-text"><span className="h-2.5 w-2.5 rounded-full" style={{ background: stateColors[row.estado] ?? 'var(--primary)' }} aria-hidden="true" />{stateLabels[row.estado] ?? row.estado}</span><strong className="tabular-nums text-text">{row.count} ({Math.round((row.count / stateTotal) * 100)}%)</strong></div>)}</div></div>}
        <p className="mt-2 text-xs text-text-muted">Total del denominador: {stateTotal} tickets creados en el mes.</p>
      </Panel>
    </div>
    <Panel title="Evolución diaria de tickets">
      {daily.length === 0 ? <Empty text="Sin actividad diaria para mostrar." /> : <><div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={daily} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="date" tickFormatter={dateLabel} stroke="var(--text-muted)" tickLine={false} axisLine={false} fontSize={12} /><YAxis allowDecimals={false} stroke="var(--text-muted)" tickLine={false} axisLine={false} width={32} fontSize={12} /><Tooltip labelFormatter={(value) => dateLabel(String(value))} formatter={(value, name) => [value, name === 'created' ? 'Creados' : 'Resueltos']} contentStyle={tooltipStyle} /><Legend formatter={(value) => value === 'created' ? 'Creados' : 'Resueltos'} /><Line type="monotone" dataKey="created" name="created" stroke="#3B82F6" strokeWidth={2} dot={{ r: 2 }} /><Line type="monotone" dataKey="resolved" name="resolved" stroke="#16A34A" strokeWidth={2} dot={{ r: 2 }} /></LineChart></ResponsiveContainer></div><ul className="sr-only">{daily.map((row) => <li key={row.date}>{dateLabel(row.date)}: {row.created} creados, {row.resolved} resueltos.</li>)}</ul></>}
      <p className="mt-2 text-xs text-text-muted">Los resueltos pueden haberse creado antes del mes; reaperturas no duplican el ticket.</p>
    </Panel>
  </div>;
}
