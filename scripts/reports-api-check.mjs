import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile('scripts/rls-check.local.json', 'utf8'));
const reportsUrl = (process.env.REPORTS_API_URL ?? 'http://127.0.0.1:3002').replace(/\/$/, '');
async function login(credentials) { const r = await fetch(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, { method:'POST', headers:{apikey:config.publishableKey,'Content-Type':'application/json'}, body:JSON.stringify(credentials) }); if(!r.ok) throw new Error('login'); return (await r.json()).access_token; }
async function call(token, path) { const r=await fetch(`${reportsUrl}${path}`,{headers:{Accept:'application/json',...(token?{Authorization:`Bearer ${token}`}:{})}}); const t=await r.text(); let d=null; try{d=t?JSON.parse(t):null}catch{} return {status:r.status,data:d}; }
const [admin, requester, technician] = await Promise.all([login(config.users.admin), login(config.users.solicitante), login(config.users.tecnico)]);
for (const [role, token] of [['anon', null], ['solicitante', requester], ['tecnico', technician], ['admin', admin]]) {
  const result = await call(token, '/reports/summary');
  console.log(JSON.stringify({ role, httpStatus: result.status, error: typeof result.data?.error === 'string' ? result.data.error : null, hasSummary: Boolean(result.data?.countsByStatus) }));
}
