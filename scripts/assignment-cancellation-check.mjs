import { readFile } from 'node:fs/promises';

async function readJson(path) { return JSON.parse(await readFile(path, 'utf8')); }
function report(name, data) { console.log(`${name}: ${JSON.stringify(data)}`); }

async function login(config, role, credentials = config.users[role]) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, { method:'POST', headers:{apikey:config.publishableKey,'Content-Type':'application/json'}, body:JSON.stringify(credentials) });
	if (!response.ok) throw new Error(`No se pudo iniciar sesión de ${role}.`);
	const data = await response.json();
	return { token:data.access_token, userId:data.user.id };
}

async function supabase(config, token, path, options = {}) {
	const response = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, { ...options, headers:{apikey:config.publishableKey,Accept:'application/json',...(token?{Authorization:`Bearer ${token}`}:{ }), ...options.headers} });
	const text = await response.text(); let data=null; try { data=text?JSON.parse(text):null; } catch {}
	return {status:response.status,data};
}

async function api(config, token, path, options = {}) {
	const response = await fetch(`${config.apiUrl.replace(/\/$/, '')}${path}`, { ...options, headers:{Accept:'application/json','Content-Type':'application/json',Authorization:`Bearer ${token}`, ...options.headers} });
	const text=await response.text(); let data=null; try { data=text?JSON.parse(text):null; } catch {}
	return {status:response.status,data};
}

async function createTicket(config, session, categoryId, label) {
	const result=await supabase(config,session.token,'rpc/crear_ticket_controlado',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({p_titulo:`RLS-ASIG-CANCEL-${label}-${Date.now()}`,p_descripcion:`Ticket nuevo para prueba de asignación y cancelación ${label}.`,p_categoria_id:categoryId,p_prioridad:'media'})});
	const ticket=Array.isArray(result.data)?result.data[0]:result.data;
	if(result.status!==200||!ticket?.id) throw new Error(`No se pudo crear ticket de prueba ${label}.`);
	return ticket.id;
}

async function ticketState(config, adminToken, id) {
	const ticket=await supabase(config,adminToken,`tickets?id=eq.${id}&select=estado,tecnico_id,fecha_primera_atencion,fecha_cancelacion,motivo_cancelacion`);
	const history=await supabase(config,adminToken,`historial_ticket?ticket_id=eq.${id}&select=evento,actor_id,detalle&order=created_at.asc`);
	return {ticket:ticket.data?.[0],history:Array.isArray(history.data)?history.data:[],ticketHttp:ticket.status,historyHttp:history.status};
}

async function main() {
	const config=await readJson('scripts/rls-check.local.json');
	const apiConfig=await readJson('scripts/tickets-api-check.local.json');
	const concurrentConfig=await readJson('scripts/take-concurrency.local.json');
	const requester=await login(config,'solicitante');
	const techOne=await login(config,'tecnico');
	const techTwo=await login(config,'tecnico2',concurrentConfig.secondTechnician);
	const admin=await login(config,'admin');
	const category=await supabase(config,requester.token,'categorias?nombre=eq.Otros&activo=eq.true&select=id&limit=1');
	const categoryId=category.data?.[0]?.id;
	if(!categoryId) throw new Error('No hay categoría activa Otros.');

	const assignedId=await createTicket(config,requester,categoryId,'reasignacion');
	const firstAssign=await api(apiConfig,admin.token,`/tickets/${assignedId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techOne.userId})});
	const afterFirst=await ticketState(config,admin.token,assignedId);
	const firstDate=afterFirst.ticket?.fecha_primera_atencion;
	const reassign=await api(apiConfig,admin.token,`/tickets/${assignedId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techTwo.userId,tecnico_actual_id:techOne.userId})});
	const afterReassign=await ticketState(config,admin.token,assignedId);
	const sameTech=await api(apiConfig,admin.token,`/tickets/${assignedId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techTwo.userId})});
	report('asignacion_reasignacion',{firstAssign:firstAssign.status,reassign:reassign.status,sameTech:sameTech.status,estado:afterReassign.ticket?.estado,tecnicoFinalEsSegundo:afterReassign.ticket?.tecnico_id===techTwo.userId,primeraAtencionConservada:firstDate===afterReassign.ticket?.fecha_primera_atencion,actorAdminEnHistorial:afterReassign.history.filter((row)=>row.evento==='TECNICO'&&row.actor_id===admin.userId).length>=2});

	const concurrentId=await createTicket(config,requester,categoryId,'concurrent-assignment');
	const concurrent=await Promise.all([api(apiConfig,admin.token,`/tickets/${concurrentId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techOne.userId})}),api(apiConfig,admin.token,`/tickets/${concurrentId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techTwo.userId})})]);
	const concurrentStatuses=concurrent.map((r)=>r.status).sort((a,b)=>a-b);
	report('asignacion_concurrente',{estados:concurrentStatuses,unSoloGanador:concurrentStatuses[0]===200&&concurrentStatuses[1]===409});

	const requesterCancelId=await createTicket(config,requester,categoryId,'requester-cancel');
	const requesterCancel=await api(apiConfig,requester.token,`/tickets/${requesterCancelId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Ya no se requiere la atención.'})});
	const requesterFinal=await ticketState(config,admin.token,requesterCancelId);
	report('cancelacion_solicitante',{http:requesterCancel.status,estadoCancelado:requesterFinal.ticket?.estado==='CANCELADO',fecha:Boolean(requesterFinal.ticket?.fecha_cancelacion),motivo:Boolean(requesterFinal.ticket?.motivo_cancelacion),actorEnHistorial:requesterFinal.history.some((row)=>row.evento==='ESTADO'&&row.actor_id===requester.userId)});

	const techOwnerId=await createTicket(config,techOne,categoryId,'technician-owner');
	const techOwnerCancel=await api(apiConfig,techOne.token,`/tickets/${techOwnerId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Cancelación como solicitante propietario.'})});
	const techOtherCancel=await api(apiConfig,techOne.token,`/tickets/${requesterCancelId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Intento como técnico ajeno.'})});
	report('cancelacion_tecnico',{propietarioHttp:techOwnerCancel.status,ajenoHttp:techOtherCancel.status});

	const adminOpenId=await createTicket(config,requester,categoryId,'admin-open-cancel');
	const adminMissing=await api(apiConfig,admin.token,`/tickets/${adminOpenId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'x'})});
	const adminOpenCancel=await api(apiConfig,admin.token,`/tickets/${adminOpenId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Cancelación administrativa válida.'})});
	const adminProgressId=await createTicket(config,requester,categoryId,'admin-progress-cancel');
	await api(apiConfig,admin.token,`/tickets/${adminProgressId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techOne.userId,tecnico_actual_id:null})});
	const adminProgressCancel=await api(apiConfig,admin.token,`/tickets/${adminProgressId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Incidencia cancelada por administración.'})});
	const terminal=await ticketState(config,admin.token,adminOpenId);
	const terminalAgain=await api(apiConfig,admin.token,`/tickets/${adminOpenId}/cancelar`,{method:'POST',body:JSON.stringify({motivo:'Segundo intento.'})});
	const assignTerminal=await api(apiConfig,admin.token,`/tickets/${adminOpenId}/asignar`,{method:'POST',body:JSON.stringify({tecnico_id:techOne.userId})});
	report('cancelacion_admin',{missingMotivo:adminMissing.status,open:adminOpenCancel.status,progress:adminProgressCancel.status,terminalAgain:terminalAgain.status,assignTerminal:assignTerminal.status,estadoFinal:terminal.ticket?.estado,fecha:Boolean(terminal.ticket?.fecha_cancelacion),historialConActor:terminal.history.some((row)=>row.evento==='ESTADO'&&row.actor_id===admin.userId)});

	console.log('INACTIVE_TECHNICIAN_TEST: NOT_RUN (requiere desactivación SQL manual y restauración posterior).');
}

main().catch((error)=>{console.error(error.message);process.exitCode=1;});
