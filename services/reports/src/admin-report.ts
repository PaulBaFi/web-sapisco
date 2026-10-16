import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { SupabaseClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type AdminReportType = 'incidencias' | 'atencion' | 'carga' | 'distribucion';
export type AdminReportFilters = { tipo?: AdminReportType; desde?: string; hasta?: string; area_id?: string; categoria_id?: string; prioridad?: string; tecnico_id?: string };
export type IncidenceFilters = { desde: string; hasta: string; area_id?: string; estado?: string; categoria_id?: string; prioridad?: string };
export type CurrentFilters = { corte: string; area_id?: string; tecnico_id?: string; sin_asignar?: boolean; prioridad?: string; estado?: string };

export type IncidenceReport = {
  filters: { desde: string; hasta: string; area_id: string | null; estado: string | null; categoria_id: string | null; prioridad: string | null; timezone: string };
  total: number;
  page: number;
  pageSize: number;
  details: Array<{ id: string; codigo: string; titulo: string; created_at: string; solicitante: string; area: string | null; categoria: string | null; prioridad: string; estado: string; tecnico: string | null }>;
};
export type CurrentReport = { cutoff: string; filters: Record<string, string | boolean | null>; total: number; page: number; pageSize: number; byPriority: Array<{ label: string; count: number }>; details: Array<{ id: string; codigo: string; titulo: string; created_at: string; prioridad: string; estado: string; area: string | null; tecnico: string | null; age_hours: number }> };

export async function getCurrentReport(client: SupabaseClient, filters: CurrentFilters, page = 1, pageSize = 10): Promise<CurrentReport> {
  const { data, error } = await client.rpc('obtener_reporte_vigentes_admin', { p_corte: filters.corte, p_area_id: filters.area_id ?? null, p_tecnico_id: filters.tecnico_id ?? null, p_sin_asignar: filters.sin_asignar ?? false, p_prioridad: filters.prioridad ?? null, p_estado: filters.estado ?? null, p_page: page, p_page_size: pageSize });
  if (error) throw error;
  return data as CurrentReport;
}

export async function makeCurrentExcel(report: CurrentReport) {
  const workbook = new ExcelJS.Workbook(); const parameters = workbook.addWorksheet('Parámetros'); addExcelLogo(workbook, parameters);
  parameters.addRows([['Reporte','Tickets vigentes'],['Fecha de corte',dateValue(report.cutoff)],['Total',report.total],['Definición','ABIERTO o EN_PROGRESO al momento de generar el reporte.']]); parameters.getColumn(1).width=24;parameters.getColumn(2).width=60;parameters.getColumn(1).eachCell((cell)=>{cell.font={bold:true};}); styleExcelSheet(parameters);
  const detail=workbook.addWorksheet('Detalle');detail.columns=[{header:'Código',key:'codigo',width:16},{header:'Título',key:'titulo',width:42},{header:'Creación',key:'created_at',width:22},{header:'Área',key:'area',width:22},{header:'Prioridad',key:'prioridad',width:14},{header:'Estado',key:'estado',width:18},{header:'Técnico',key:'tecnico',width:24},{header:'Antigüedad (horas)',key:'age_hours',width:20}];report.details.forEach((row)=>detail.addRow({...row,codigo:safeCell(row.codigo),titulo:safeCell(row.titulo),created_at:dateValue(row.created_at),area:safeCell(row.area),prioridad:safeCell(row.prioridad),estado:safeCell(row.estado),tecnico:safeCell(row.tecnico)}));detail.autoFilter={from:'A1',to:'H1'};detail.views=[{state:'frozen',ySplit:1}];detail.getRow(1).font={bold:true};styleExcelSheet(detail);return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function makeCurrentPdf(report: CurrentReport) {
  const document=new PDFDocument({size:'A4',layout:'landscape',margin:36,bufferPages:true});const chunks:Buffer[]=[];const result=new Promise<Buffer>((resolve)=>{document.on('data',(chunk)=>chunks.push(chunk));document.on('end',()=>resolve(Buffer.concat(chunks)));});pdfHeader(document,'Tickets vigentes',`Corte: ${new Date(report.cutoff).toLocaleString('es-PE',{timeZone:'America/Lima'})} · Total: ${report.total}`);const cols=[['Código',70],['Título',190],['Creación',86],['Área',100],['Prioridad',65],['Estado',75],['Técnico',120],['Edad (h)',55]] as const;const header=()=>{let x=36;document.rect(36,document.y,761,20).fill('#333333');cols.forEach(([label,width])=>{document.fontSize(8).fillColor('#FFFFFF').text(label,x,document.y+6,{width,lineBreak:false});x+=width;});document.moveDown(1.4);};header();report.details.forEach((row,index)=>{if(document.y>550){document.addPage();header();}const vals=[row.codigo,row.titulo,row.created_at,row.area??'Sin área',row.prioridad,row.estado,row.tecnico??'Sin asignar',row.age_hours];let x=36;const y=document.y;if(index%2===1)document.rect(36,y-2,761,18).fill('#F4F5F6');cols.forEach(([,width],i)=>{document.fontSize(7.5).fillColor('#252525').text(String(vals[i]),x,y,{width,lineBreak:false,ellipsis:true});x+=width;});document.moveDown(1.2);});pdfFooter(document,'Tickets vigentes');document.end();return result;
}

export type AdminReport = {
  filters: { tipo: AdminReportType; desde: string | null; hasta: string | null; area_id: string | null; categoria_id: string | null; prioridad: string | null; tecnico_id: string | null; timezone: string };
  limit: { maxRows: number; total: number; returned: number; truncated: boolean };
  executive: { created: number; resolved: number; closed: number; cancelled: number; pendingCurrent: number; unassignedCurrent: number };
  kpis: { firstAttention: { averageMinutes: number | null; cases: number; unit: string }; resolution: { averageMinutes: number | null; cases: number; unit: string } };
  activity: { createdResolvedByWeek: Array<{ week: string; created: number; resolved: number }>; byArea: Array<{ label: string | null; count: number }>; byCategory: Array<{ label: string | null; count: number }> };
  technicians: Array<{ technician: string; pending: number; resolved: number; first_attention_minutes: number | null; first_attention_cases: number }>;
  details: Array<{ id: string; codigo: string; createdAt: string; firstAttentionAt: string | null; resolvedAt: string | null; area: string | null; category: string | null; priority: string; status: string; technician: string }>;
};

const maxRows = 5000;
const logoPath = join(process.cwd(), 'assets', 'logo.png');

function styleExcelSheet(sheet: ExcelJS.Worksheet) {
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF333333' } };
  sheet.getRow(1).alignment = { vertical: 'middle', wrapText: true };
  sheet.getRow(1).height = 24;
  sheet.eachRow((row, index) => { if (index > 1) { row.alignment = { vertical: 'top', wrapText: true }; if (index % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F5F6' } }; } });
  sheet.pageSetup.orientation = 'landscape';
  sheet.pageSetup.fitToPage = true;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 0;
  sheet.pageSetup.printTitlesRow = '1:1';
}

function addExcelLogo(workbook: ExcelJS.Workbook, sheet: ExcelJS.Worksheet) {
  if (!existsSync(logoPath)) return;
  const imageId = workbook.addImage({ filename: logoPath, extension: 'png' });
  sheet.addImage(imageId, 'A1:B4');
}

function pdfHeader(document: PDFKit.PDFDocument, title: string, metadata: string) {
  if (existsSync(logoPath)) document.image(logoPath, 36, 30, { fit: [130, 36] });
  document.fontSize(16).fillColor('#333333').text('SACOS PISCO S.A.C.', 180, 30);
  document.fontSize(10).fillColor('#626970').text('Gestión de incidencias TI', 180, 50);
  document.fontSize(14).fillColor('#333333').text(title, 36, 82);
  document.fontSize(8).fillColor('#626970').text(metadata, 36, 102);
  document.moveDown(2);
}

function pdfFooter(document: PDFKit.PDFDocument, title: string) {
  const range = document.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page++) {
    document.switchToPage(page);
    document.fontSize(8).fillColor('#626970').text(`${title} · Página ${page - range.start + 1} de ${range.count}`, 36, document.page.height - 28, { align: 'right', width: document.page.width - 72 });
  }
}

export async function getIncidenceReport(client: SupabaseClient, filters: IncidenceFilters, page = 1, pageSize = 10): Promise<IncidenceReport> {
  const { data, error } = await client.rpc('obtener_reporte_incidencias_admin', {
    p_desde: filters.desde, p_hasta: filters.hasta, p_area_id: filters.area_id ?? null,
    p_estado: filters.estado ?? null, p_categoria_id: filters.categoria_id ?? null,
    p_prioridad: filters.prioridad ?? null, p_page: page, p_page_size: pageSize,
  });
  if (error) throw error;
  return data as IncidenceReport;
}

export async function makeIncidenceExcel(report: IncidenceReport, generatedAt = new Date()) {
  const workbook = new ExcelJS.Workbook();
  const summary = workbook.addWorksheet('Parámetros');
  addExcelLogo(workbook, summary);
  summary.addRows([
    ['Reporte', 'Incidencias del periodo'],
    ['Desde', dateValue(report.filters.desde)], ['Hasta', dateValue(report.filters.hasta)],
    ['Zona horaria', report.filters.timezone], ['Generado', generatedAt], ['Total', report.total],
    ['Definición', 'Tickets cuya creación ocurrió entre las fechas, con filtros aplicados.'],
  ]);
  summary.getColumn(1).width = 24; summary.getColumn(2).width = 60;
  summary.getColumn(1).eachCell((cell) => { cell.font = { bold: true }; });
  styleExcelSheet(summary);
  const detail = workbook.addWorksheet('Detalle');
  detail.columns = [
    { header: 'Código', key: 'codigo', width: 16 }, { header: 'Título', key: 'titulo', width: 42 }, { header: 'Creación', key: 'created_at', width: 22 },
    { header: 'Solicitante', key: 'solicitante', width: 28 }, { header: 'Área', key: 'area', width: 22 }, { header: 'Categoría', key: 'categoria', width: 22 },
    { header: 'Prioridad', key: 'prioridad', width: 14 }, { header: 'Estado actual', key: 'estado', width: 18 }, { header: 'Técnico actual', key: 'tecnico', width: 28 },
  ];
  report.details.forEach((row) => detail.addRow({ ...row, codigo: safeCell(row.codigo), titulo: safeCell(row.titulo), created_at: dateValue(row.created_at), solicitante: safeCell(row.solicitante), area: safeCell(row.area), categoria: safeCell(row.categoria), prioridad: safeCell(row.prioridad), estado: safeCell(row.estado), tecnico: safeCell(row.tecnico) }));
  detail.autoFilter = { from: 'A1', to: 'I1' }; detail.views = [{ state: 'frozen', ySplit: 1 }]; detail.getRow(1).font = { bold: true }; styleExcelSheet(detail);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function makeIncidencePdf(report: IncidenceReport, generatedAt = new Date()) {
  const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve) => { document.on('data', (chunk) => chunks.push(chunk)); document.on('end', () => resolve(Buffer.concat(chunks))); });
  pdfHeader(document, 'Incidencias del periodo', `Periodo: ${report.filters.desde} a ${report.filters.hasta} · America/Lima · Generado: ${generatedAt.toLocaleString('es-PE', { timeZone: 'America/Lima' })} · Total: ${report.total}`);
  const columns = [['Código', 65], ['Título', 180], ['Creación', 75], ['Solicitante', 110], ['Área', 85], ['Categoría', 90], ['Prioridad', 55], ['Estado', 70], ['Técnico', 100]] as const;
  const header = () => { let x = 36; document.rect(36, document.y, 830, 20).fill('#333333'); columns.forEach(([label, width]) => { document.fontSize(8).fillColor('#FFFFFF').text(label, x, document.y + 6, { width, lineBreak: false }); x += width; }); document.moveDown(1.4); };
  header();
  report.details.forEach((row, index) => { if (document.y > 550) { document.addPage(); header(); } const values = [row.codigo,row.titulo,row.created_at,row.solicitante,row.area ?? 'Sin área',row.categoria ?? 'Sin categoría',row.prioridad,row.estado.replaceAll('_',' '),row.tecnico ?? 'Sin técnico']; let x=36; const y=document.y;if(index%2===1)document.rect(36,y-2,830,18).fill('#F4F5F6'); columns.forEach(([,width],index)=>{ document.fontSize(7.5).fillColor('#252525').text(String(values[index]),x,y,{width,lineBreak:false,ellipsis:true}); x+=width; }); document.moveDown(1.2); });
  pdfFooter(document,'Incidencias del periodo'); document.end(); return result;
}

export async function getAdminReport(client: SupabaseClient, filters: AdminReportFilters): Promise<AdminReport> {
  const { data, error } = await client.rpc('obtener_reporte_admin_detalle', {
    p_desde: filters.desde ?? null,
    p_hasta: filters.hasta ?? null,
    p_area_id: filters.area_id ?? null,
    p_categoria_id: filters.categoria_id ?? null,
    p_prioridad: filters.prioridad ?? null,
    p_tecnico_id: filters.tecnico_id ?? null,
    p_tipo: filters.tipo ?? 'incidencias',
    p_limite: maxRows,
  });
  if (error) throw error;
  return data as AdminReport;
}

function safeCell(value: string | number | null) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function dateValue(value: string | null) {
  return value ? new Date(value) : null;
}

const reportNames: Record<string, string> = {
  incidencias: 'Incidencias del periodo',
  atencion: 'Atención y resolución',
  carga: 'Carga de soporte',
  distribucion: 'Incidencias por área y categoría',
};

export async function makeExcel(report: AdminReport) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SACOS PISCO · Soporte TI';
  const summary = workbook.addWorksheet('Resumen');
  summary.columns = [{ width: 30 }, { width: 24 }, { width: 18 }, { width: 18 }];
  summary.addRow([reportNames[report.filters.tipo] ?? 'Reporte gerencial ADMIN']);
  summary.addRow(['Generado', new Date()]);
  summary.addRow(['Periodo desde', dateValue(report.filters.desde)]);
  summary.addRow(['Periodo hasta', dateValue(report.filters.hasta)]);
  summary.addRow(['Zona horaria', report.filters.timezone]);
  summary.addRow([]);
  summary.addRow(['Resumen ejecutivo', 'Cantidad']);
  Object.entries(report.executive).forEach(([label, value]) => summary.addRow([label, value]));
  summary.addRow([]);
  summary.addRow(['Tiempos', 'Promedio', 'Casos', 'Unidad']);
  summary.addRow(['Primera atención', report.kpis.firstAttention.averageMinutes, report.kpis.firstAttention.cases, report.kpis.firstAttention.unit]);
  summary.addRow(['Resolución vigente', report.kpis.resolution.averageMinutes, report.kpis.resolution.cases, report.kpis.resolution.unit]);
  summary.addRow([]);
  summary.addRow(['Técnico', 'Pendientes', 'Resueltos', 'Primera atención (min)', 'Casos atención']);
  report.technicians.forEach((row) => summary.addRow([safeCell(row.technician), row.pending, row.resolved, row.first_attention_minutes, row.first_attention_cases]));
  summary.getRow(1).font = { bold: true, size: 16 };
  summary.getRow(7).font = { bold: true };
  summary.getRow(12).font = { bold: true };
  summary.getRow(15).font = { bold: true };

  const details = workbook.addWorksheet('Detalle');
  const columns = report.filters.tipo === 'atencion'
    ? [{ header: 'Código', key: 'codigo', width: 16 }, { header: 'Creado', key: 'createdAt', width: 22 }, { header: 'Primera atención', key: 'firstAttentionAt', width: 22 }, { header: 'Resolución', key: 'resolvedAt', width: 22 }, { header: 'Área', key: 'area', width: 22 }, { header: 'Prioridad', key: 'priority', width: 14 }, { header: 'Estado', key: 'status', width: 16 }, { header: 'Técnico', key: 'technician', width: 24 }]
    : report.filters.tipo === 'distribucion'
      ? [{ header: 'Código', key: 'codigo', width: 16 }, { header: 'Creado', key: 'createdAt', width: 22 }, { header: 'Área', key: 'area', width: 22 }, { header: 'Categoría', key: 'category', width: 22 }, { header: 'Prioridad', key: 'priority', width: 14 }, { header: 'Estado', key: 'status', width: 16 }, { header: 'Técnico', key: 'technician', width: 24 }]
      : [{ header: 'Código', key: 'codigo', width: 16 }, { header: 'Creado', key: 'createdAt', width: 22 }, { header: 'Área', key: 'area', width: 22 }, { header: 'Categoría', key: 'category', width: 22 }, { header: 'Prioridad', key: 'priority', width: 14 }, { header: 'Estado', key: 'status', width: 16 }, { header: 'Técnico', key: 'technician', width: 24 }];
  details.columns = columns;
  report.details.forEach((row) => details.addRow({ ...row, codigo: safeCell(row.codigo), createdAt: dateValue(row.createdAt), firstAttentionAt: dateValue(row.firstAttentionAt), resolvedAt: dateValue(row.resolvedAt), area: safeCell(row.area), category: safeCell(row.category), priority: safeCell(row.priority), status: safeCell(row.status), technician: safeCell(row.technician) }));
  details.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + columns.length)}1` };
  details.views = [{ state: 'frozen', ySplit: 1 }];
  details.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

function drawBars(document: PDFKit.PDFDocument, title: string, rows: Array<{ label: string; value: number }>) {
  document.fontSize(12).fillColor('#252525').text(title);
  const max = Math.max(1, ...rows.map((row) => row.value));
  rows.slice(0, 10).forEach((row) => {
    const width = Math.max(2, (row.value / max) * 220);
    const y = document.y + 3;
    document.fontSize(9).fillColor('#626970').text(`${row.label}: ${row.value}`, 40, y, { width: 150, lineBreak: false });
    document.fillColor('#B84D00').roundedRect(200, y + 1, width, 9, 2).fill();
    document.y = y + 16;
  });
  document.moveDown(0.8);
}

export async function makePdf(report: AdminReport) {
  const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve) => { document.on('data', (chunk) => chunks.push(chunk)); document.on('end', () => resolve(Buffer.concat(chunks))); });
  document.fontSize(18).fillColor('#252525').text(reportNames[report.filters.tipo] ?? 'Reporte gerencial ADMIN');
  document.fontSize(9).fillColor('#626970').text(`Generado: ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}`);
  document.text(`Periodo: ${report.filters.desde ?? 'inicio'} a ${report.filters.hasta ?? 'hoy'} · America/Lima`);
  document.moveDown();
  document.fontSize(13).fillColor('#252525').text('Resumen ejecutivo');
  document.fontSize(10).fillColor('#626970').text(`Creados: ${report.executive.created} · Resueltos: ${report.executive.resolved} · Cerrados: ${report.executive.closed} · Cancelados: ${report.executive.cancelled}`);
  document.text(`Pendientes actuales: ${report.executive.pendingCurrent} · Sin asignar: ${report.executive.unassignedCurrent}`);
  document.text(`Primera atención: ${report.kpis.firstAttention.averageMinutes ?? 'Sin casos'} ${report.kpis.firstAttention.unit} (${report.kpis.firstAttention.cases} casos)`);
  document.text(`Resolución vigente: ${report.kpis.resolution.averageMinutes ?? 'Sin casos'} ${report.kpis.resolution.unit} (${report.kpis.resolution.cases} casos)`);
  document.moveDown();
  drawBars(document, 'Carga pendiente por técnico', report.technicians.map((row) => ({ label: row.technician, value: row.pending })));
  drawBars(document, 'Incidencias por área', report.activity.byArea.map((row) => ({ label: row.label ?? 'Sin área', value: row.count })));
  drawBars(document, 'Incidencias por categoría', report.activity.byCategory.map((row) => ({ label: row.label ?? 'Sin categoría', value: row.count })));
  document.addPage();
  const detailColumns = report.filters.tipo === 'atencion'
    ? [['Código', 70], ['Creado', 86], ['Atención', 86], ['Resolución', 86], ['Área', 100], ['Prioridad', 62], ['Estado', 75], ['Técnico', 130]] as const
    : [['Código', 70], ['Creado', 86], ['Área', 110], ['Categoría', 110], ['Prioridad', 62], ['Estado', 75], ['Técnico', 145]] as const;
  const drawDetailHeader = () => {
    document.fontSize(13).fillColor('#252525').text('Detalle del reporte');
    document.fontSize(8).fillColor('#626970').text(`Filas: ${report.details.length} · Periodo: ${report.filters.desde ?? 'inicio'} a ${report.filters.hasta ?? 'hoy'} · America/Lima`);
    document.moveDown(0.5);
    let x = document.page.margins.left;
    detailColumns.forEach(([label, width]) => { document.fontSize(8).fillColor('#626970').text(label, x, document.y, { width, lineBreak: false }); x += width; });
    document.moveDown(0.6);
  };
  drawDetailHeader();
  report.details.forEach((row) => {
    if (document.y > document.page.height - document.page.margins.bottom - 24) { document.addPage(); drawDetailHeader(); }
    const values = report.filters.tipo === 'atencion'
      ? [row.codigo, row.createdAt, row.firstAttentionAt, row.resolvedAt, row.area ?? 'Sin área', row.priority, row.status, row.technician]
      : [row.codigo, row.createdAt, row.area ?? 'Sin área', row.category ?? 'Sin categoría', row.priority, row.status, row.technician];
    let x = document.page.margins.left;
    const y = document.y;
    detailColumns.forEach(([, width], index) => { const value = values[index]; document.fontSize(8).fillColor('#252525').text(String(value ?? '—'), x, y, { width, lineBreak: false, ellipsis: true }); x += width; });
    document.moveDown(1.2);
  });
  document.end();
  return result;
}
