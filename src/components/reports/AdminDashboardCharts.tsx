import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ReactNode } from 'react';

type WeeklyPoint = { week: string; created: number; resolved: number };
type CountPoint = { label: string | null; count: number };
type TechnicianPoint = { technician: string; count: number };

interface Props {
  weekly: WeeklyPoint[];
  technicians: TechnicianPoint[];
  areas: CountPoint[];
  categories: CountPoint[];
  mode?: 'incidencias' | 'atencion' | 'carga' | 'distribucion';
}

const colors = { primary: 'var(--primary)', secondary: 'var(--text-muted)', grid: 'var(--border)', text: 'var(--text-muted)' };

function formatWeek(value: string) {
  return new Intl.DateTimeFormat('es-PE', { month: 'short', day: 'numeric', timeZone: 'America/Lima' }).format(new Date(`${value}T12:00:00-05:00`));
}

function TooltipContent({ active, payload, label }: { active?: boolean; payload?: Array<{ name?: string; value?: number; color?: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-control border border-border bg-surface px-3 py-2 text-sm shadow-sm"><p className="font-semibold text-text">{label}</p>{payload.map((item) => <p style={{ color: item.color }} key={item.name}>{item.name}: {item.value}</p>)}</div>;
}

function ChartPanel({ title, description, children, empty }: { title: string; description: string; children?: ReactNode; empty: boolean }) {
  return <section className="rounded-panel border border-border bg-surface p-4" aria-label={title}>
    <h3 className="font-semibold text-text">{title}</h3>
    <p className="mt-1 text-sm text-text-muted">{description}</p>
    {empty ? <p className="mt-6 py-8 text-sm text-text-muted">Sin datos para mostrar.</p> : <div className="mt-4 h-64 w-full">{children}</div>}
  </section>;
}

export default function AdminDashboardCharts({ weekly, technicians, areas, categories, mode = 'incidencias' }: Props) {
  const showWeekly = mode === 'incidencias' || mode === 'distribucion';
  const showTechnicians = mode === 'carga';
  const showDistribution = mode === 'distribucion';
  return <div className="mt-6 grid gap-6 xl:grid-cols-2">
    {showWeekly && <ChartPanel title="Creados frente a resueltos por semana" description="Los resueltos pueden haberse creado antes del periodo." empty={weekly.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={weekly} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="week" tickFormatter={formatWeek} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} stroke={colors.text} tickLine={false} axisLine={false} width={32} fontSize={12} />
          <Tooltip content={<TooltipContent />} />
          <Legend />
          <Line name="Creados" type="monotone" dataKey="created" stroke={colors.primary} strokeWidth={2} dot={{ r: 3 }} />
          <Line name="Resueltos" type="monotone" dataKey="resolved" stroke={colors.secondary} strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
      <ul className="sr-only">{weekly.map((row) => <li key={row.week}>{formatWeek(row.week)}: {row.created} creados, {row.resolved} resueltos.</li>)}</ul>
    </ChartPanel>}

    {showTechnicians && <ChartPanel title="Carga pendiente por técnico" description="Fotografía actual; incluye Sin asignar." empty={technicians.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={technicians} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 12 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" allowDecimals={false} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="technician" width={110} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip content={<TooltipContent />} />
          <Bar name="Pendientes" dataKey="count" fill={colors.primary} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <ul className="sr-only">{technicians.map((row) => <li key={row.technician}>{row.technician}: {row.count} pendientes.</li>)}</ul>
    </ChartPanel>}

    {showDistribution && <ChartPanel title="Incidencias por área" description="Actividad creada dentro del periodo y área seleccionada." empty={areas.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={areas} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 12 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" allowDecimals={false} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="label" width={110} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip content={<TooltipContent />} />
          <Bar name="Creados" dataKey="count" fill={colors.primary} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <ul className="sr-only">{areas.map((row) => <li key={row.label}>{row.label ?? 'Sin área'}: {row.count} incidencias.</li>)}</ul>
    </ChartPanel>}

    {showDistribution && <ChartPanel title="Incidencias por categoría" description="Actividad creada dentro del periodo y área seleccionada." empty={categories.length === 0}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 12 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" allowDecimals={false} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="label" width={110} stroke={colors.text} tickLine={false} axisLine={false} fontSize={12} />
          <Tooltip content={<TooltipContent />} />
          <Bar name="Creados" dataKey="count" fill={colors.primary} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <ul className="sr-only">{categories.map((row) => <li key={row.label}>{row.label ?? 'Sin categoría'}: {row.count} incidencias.</li>)}</ul>
    </ChartPanel>}
  </div>;
}
