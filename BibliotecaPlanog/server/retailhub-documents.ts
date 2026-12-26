const FRONTEND = 'https://grupobure.github.io/RetailHub/BibliotecaPlanog/';
const API_VERSION = '2026-10-24-stores';
const API_BUILD = 'provider-pending-3';
const ORIGIN = new URL(FRONTEND).origin;
const FRONTENDS:Record<string,string> = {
 [ORIGIN]:FRONTEND,
 'https://retailhub.mx':'https://retailhub.mx/BibliotecaPlanog/',
 'https://www.retailhub.mx':'https://www.retailhub.mx/BibliotecaPlanog/'
};
const allowedOrigin=(origin:string|null)=>origin!==null&&Object.hasOwn(FRONTENDS,origin);
const env = new Proxy({}, {get:(_target,key)=>Deno.env.get(String(key))});
function injected(name:string, legacy:string) {
 const old=Deno.env.get(legacy); if(old)return old;
 try {return JSON.parse(Deno.env.get(name)||'{}').default;} catch {return undefined;}
}
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET,POST,PATCH,DELETE,OPTIONS',
 'Access-Control-Allow-Headers':'authorization,content-type,x-upload-ticket,x-upload-offset,range',
 'Access-Control-Expose-Headers':'content-range,content-length,content-disposition','Vary':'Origin'};


export class PortalError extends Error { constructor(public status:number, message:string){super(message);} }
class DropboxNotFound extends PortalError {constructor(){super(404,'El archivo o la carpeta ya no existe en Dropbox.');}}
export const config = () => {
 const e=env as unknown as Record<string,string|undefined>;
 return {url:e.SUPABASE_URL?.replace(/\/$/,''),anon:injected('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY'),service:injected('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY'),
 dbxKey:e.DROPBOX_APP_KEY,dbxSecret:e.DROPBOX_APP_SECRET,refresh:e.DROPBOX_REFRESH_TOKEN,
 secret:e.RH_ENCRYPTION_SECRET||injected('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY'),root:(e.RH_DROPBOX_ROOT||'/Retail Hub/Portal').replace(/\/$/,'')};
};
export const authReady=()=>{const c=config();return !!(c.url&&c.anon&&c.service);};
export const json=(data:unknown,status=200,extra:HeadersInit={})=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store',...extra}});
// Encode raster bytes natively: spreading multi-MB arrays into JS strings exhausts Edge CPU.
export function sameOrigin(r:Request){const o=r.headers.get('origin');if(o && !allowedOrigin(o))throw new PortalError(403,'Solicitud no permitida.');}
const bearer=(r:Request)=>r.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]||'';
function membership(u:any,admin=false){
 if(!u?.app_metadata?.rh_portal||u.app_metadata.disabled)throw new PortalError(403,'Este usuario no tiene acceso al portal.');
 if(admin&&u.app_metadata.role!=='admin')throw new PortalError(403,'Esta acción es solo para administradores.');
 return u;
}
async function bounded(r:Request|Response,max:number){
 if(Number(r.headers.get('content-length'))>max)throw new PortalError(413,'El bloque es demasiado grande.');
 const reader=r.body?.getReader();if(!reader)return new Uint8Array();
 const parts:Uint8Array[]=[];let total=0;
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw new PortalError(413,'El bloque es demasiado grande.');}parts.push(value);}
 const result=new Uint8Array(total);let at=0;for(const part of parts){result.set(part,at);at+=part.length;}return result;
}
async function bodyJSON(r:Request,max=16384){try{return JSON.parse(new TextDecoder().decode(await bounded(r,max)));}catch(e){if(e instanceof PortalError)throw e;throw new PortalError(400,'Solicitud no válida.');}}
export async function supa(path:string,init:RequestInit={},bearer?:string,timeoutMs=30000):Promise<any>{
 const c=config();if(!authReady())throw new PortalError(503,'La conexión de usuarios está pendiente de activación.');
 const h=new Headers(init.headers);h.set('apikey',c.anon!);const auth=bearer||c.service!;if(!auth.startsWith('sb_'))h.set('Authorization','Bearer '+auth);h.set('Content-Type','application/json');
 if(!bearer)h.set('apikey',c.service!);
 const r=await fetch(c.url+path,{...init,headers:h,signal:AbortSignal.timeout(timeoutMs)});
 if(!r.ok){const e=await r.json().catch(()=>({})) as any;
 if(r.status===429)throw new PortalError(429,'Demasiados intentos. Espera unos minutos y vuelve a intentar.');
 if(r.status===401||r.status===403)throw new PortalError(401,'La sesión no es válida. Vuelve a iniciar sesión.');
 if(e.code==='23505'||String(e.message||'').includes('quote_conflict'))throw new PortalError(409,'Este comparativo cambió o ya fue autorizado. Actualiza la página.');
 if(String(e.message||'').includes('quote_has_approvals'))throw new PortalError(409,'Este comparativo tiene autorizaciones registradas y se conserva como historial.');
 if(String(e.message||'').includes('quote_access'))throw new PortalError(403,'No tienes permiso para autorizar esta tienda.');
 if(String(e.message||'').includes('quote_incomplete')||String(e.message||'').includes('quote_partial'))throw new PortalError(400,'Falta confirmar el alcance, los importes o el plazo de esta propuesta.');
 if(e.code==='email_exists'||e.code==='email_conflict'||e.code==='user_already_exists')throw new PortalError(409,'Ese nombre de usuario ya está en uso. Elige otro.');
 if(e.code==='42P01'||e.code==='PGRST205')throw new PortalError(503,'Falta preparar la base de datos. Revisa Conexiones.');
 throw new PortalError(400,'No se pudo completar la operación en la cuenta de usuarios.');}
 const text=await r.text();return text?JSON.parse(text):null;
}
export async function requireUser(r:Request,admin=false){
 const t=bearer(r);if(!t)throw new PortalError(401,'Inicia sesión para continuar.');
 return membership(await supa('/auth/v1/user',{},t),admin);
}
function providerDocumentPermission(u:any){if(u.app_metadata?.role==='admin')return 'edit';if(u.app_metadata?.role==='viewer')return 'view';if(u.app_metadata?.module_access?.['provider-documents']===false)return 'none';const v=u.app_metadata?.provider_document_permission;return ['none','view','edit'].includes(v)?v:'none';}
function validateProviderDocumentPermission(v:unknown){if(v!=='none'&&v!=='view'&&v!=='edit')throw new PortalError(400,'Permiso de Control documental no válido.');return v;}
export function username(v:unknown){if(typeof v!=='string'||!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(v.toLowerCase()))throw new PortalError(400,'Usa de 3 a 40 letras sin acentos, números, puntos o guiones para el usuario.');return v.toLowerCase();}
const email=(v:unknown)=>username(v)+'@usuarios.retailhub.invalid';
export {email};
export async function encrypted(value:string,decrypt=false){
 const secret=config().secret;if(!secret)throw new PortalError(503,'Falta activar la protección de la conexión.');
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)),{name:'AES-GCM'},false,['encrypt','decrypt']);
 if(decrypt){const [a,b]=value.split('.');const iv=Uint8Array.from(atob(a),c=>c.charCodeAt(0));const data=Uint8Array.from(atob(b),c=>c.charCodeAt(0));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,data));}
 const iv=crypto.getRandomValues(new Uint8Array(12));const data=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(value)));
 return btoa(String.fromCharCode(...iv))+'.'+btoa(String.fromCharCode(...data));
}
export async function setting(key:string,value?:string){
 if(value!==undefined){await supa('/rest/v1/rh_settings?on_conflict=key',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({key,value})});return value;}
 const rows=await supa('/rest/v1/rh_settings?select=value&key=eq.'+encodeURIComponent(key));return rows[0]?.value;
}
let tokenCache:{token:string;until:number}|undefined;
let tokenPending:Promise<string>|undefined;
export async function dbxToken(){
 if(tokenCache&&Date.now()<tokenCache.until)return tokenCache.token;
 if(!tokenPending)tokenPending=refreshDbxToken();
 try{return await tokenPending;}finally{tokenPending=undefined;}
}
async function refreshDbxToken(){
 if(tokenCache&&Date.now()<tokenCache.until)return tokenCache.token;
 const c=config();if(!c.dbxKey||!c.dbxSecret)throw new PortalError(503,'Falta configurar la aplicación de Dropbox.');
 const stored=c.refresh||await setting('dropbox_refresh');const refresh=c.refresh?stored:stored?await encrypted(stored,true):null;
 if(!refresh)throw new PortalError(503,'Conecta Dropbox desde el panel de administración.');
 const r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh,client_id:c.dbxKey,client_secret:c.dbxSecret})});
 const d=await r.json() as any;if(!r.ok||!d.access_token)throw new PortalError(503,'Dropbox necesita que vuelvas a autorizar la conexión.');
 tokenCache={token:d.access_token,until:Date.now()+Math.max(60,d.expires_in-120)*1000};return tokenCache.token;
}
export const headerJSON=(x:unknown)=>JSON.stringify(x).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
export async function dbx(path:string,args:any){
 const r=await fetch('https://api.dropboxapi.com/2/'+path,{method:'POST',headers:{Authorization:'Bearer '+await dbxToken(),'Content-Type':'application/json'},body:JSON.stringify(args)});
 const d=await r.json().catch(()=>({})) as any;
 if(!r.ok){if(r.status===429)throw new PortalError(429,'Dropbox está ocupado. Intenta de nuevo en unos minutos.');if(d.error_summary?.includes('not_found'))throw new DropboxNotFound();if(d.error_summary?.includes('conflict'))throw new PortalError(409,'Ya existe una carpeta o archivo con ese nombre en Dropbox.');throw new PortalError(400,d.error_summary?.includes('not_found')?'No se encontró la carpeta o el documento en Dropbox.':'Dropbox no pudo completar la operación.');}return d;
}
export async function content(path:string,args:any,body:BodyInit|null=null,range?:string){
 const h:Record<string,string>={Authorization:'Bearer '+await dbxToken(),'Dropbox-API-Arg':headerJSON(args),'Content-Type':'application/octet-stream'};
 if(range)h.Range=range;
 const r=await fetch('https://content.dropboxapi.com/2/'+path,{method:'POST',headers:h,body});
 if(!r.ok&&r.status!==416)throw new PortalError(r.status===429?429:502,'No se pudo transferir el archivo con Dropbox. Intenta nuevamente.');return r;
}const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
async function dropboxDelivery(path:string,revision?:string){
 const result=await dbx('files/get_temporary_link',{path});
 if(revision!==undefined&&result.metadata?.rev!==revision)throw new PortalError(409,'El archivo cambió. Actualiza la página e intenta de nuevo.');
 const url=new URL(result.link);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.dropboxusercontent.com'))throw new PortalError(502,'Dropbox no devolvió un enlace válido.');
 return url.href;
}
const providerDocumentSlots=['quote','invoice','complement','payment','settlement','final_payment'];
function providerDocText(value:unknown,max:number,required=true){
 const v=typeof value==='string'?value.trim():'';
 if((required&&!v)||v.length>max)throw new PortalError(400,'Revisa los campos del registro.');
 return v;
}
async function providerDocRow(id:unknown){
 if(!uuid(id))throw new PortalError(404,'Registro no disponible.');
 const rows=await supa('/rest/v1/rh_provider_documents?id=eq.'+id+'&select=*');
 if(!rows[0])throw new PortalError(404,'Registro no disponible.');return rows[0];
}
async function providerDocumentsRoutes(r:Request,p:string[],user:any){
 membership(user);const method=r.method,permission=providerDocumentPermission(user);
 if(permission==='none'||(permission!=='edit'&&!(p.length===1&&method==='GET')&&!(p.length===3&&p[2]==='delivery'&&method==='POST')))throw new PortalError(403,'No tienes permiso para esta acción de Control documental.');
 const rowsPath='/rest/v1/rh_provider_documents',filesPath='/rest/v1/rh_provider_document_files';
 if(p.length===1&&method==='GET'){
  const rows=await supa(rowsPath+'?select=*&order=created_at.desc&limit=1000');
  const files=await supa(filesPath+'?archived_at=is.null&select=id,row_id,slot,filename,created_at&order=created_at.asc&limit=1000');
  return json({rows,files});
 }
 if(p.length===1&&method==='POST'){
  const b=await bodyJSON(r);
  const rows=await supa(rowsPath,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({project:providerDocText(b.project,160),provider:providerDocText(b.provider,160),description:providerDocText(b.description,2000,false),created_by:user.id})});
  return json({row:rows[0]},201);
 }
 if(p.length===2&&method==='PATCH'){
  const row=await providerDocRow(p[1]),b=await bodyJSON(r);
  if(b.updated_at!==row.updated_at)throw new PortalError(409,'El registro cambió. Actualiza la tabla.');
  const update:any={updated_at:new Date().toISOString()};
  if(typeof b.closed==='boolean'){update.closed=b.closed;update.closed_at=b.closed?update.updated_at:null;update.closed_by=b.closed?user.id:null;}
  else{update.project=providerDocText(b.project,160);update.provider=providerDocText(b.provider,160);update.description=providerDocText(b.description,2000,false);}
  const rows=await supa(rowsPath+'?id=eq.'+row.id+'&updated_at=eq.'+encodeURIComponent(row.updated_at),{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(update)});
  if(!rows.length)throw new PortalError(409,'El registro cambió. Actualiza la tabla.');return json({row:rows[0]});
 }
 if(p.length===3&&p[2]==='upload'&&method==='POST'){
  const row=await providerDocRow(p[1]);if(row.closed)throw new PortalError(409,'Reabre el registro antes de adjuntar archivos.');
  const url=new URL(r.url),slot=url.searchParams.get('slot'),name=url.searchParams.get('name')||'';
  if(!providerDocumentSlots.includes(slot||'')||!name||name.length>150||/[\/\\\u0000-\u001f]/.test(name)||!/^.+\.(pdf|xml|xlsx?|png|jpe?g|webp)$/i.test(name))throw new PortalError(400,'Adjunta PDF, XML, Excel o imagen.');
  const bytes=await bounded(r,10*1024*1024);if(!bytes.length)throw new PortalError(400,'El archivo está vacío.');
  const root=config().root.replace(/\/[^/]+$/,'')+'/Control documental';
  for(const path of [root,root+'/'+row.id,root+'/'+row.id+'/'+slot]){
   try{await dbx('files/create_folder_v2',{path,autorename:false});}catch(e){if(!(e instanceof PortalError)||e.status!==409)throw e;const m=await dbx('files/get_metadata',{path});if(m['.tag']!=='folder')throw e;}
  }
  const id=crypto.randomUUID(),path=root+'/'+row.id+'/'+slot+'/'+id+'_'+name;
  const response=await content('files/upload',{path,mode:'add',autorename:false,mute:false},bytes),meta=await response.json();
  if(!meta.id||!meta.rev)throw new PortalError(502,'Dropbox no confirmó la carga.');
  const files=await supa(filesPath,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({id,row_id:row.id,slot,filename:name,dropbox_id:meta.id,revision:meta.rev})});
  return json({file:{id:files[0].id,row_id:row.id,slot,filename:name,created_at:files[0].created_at}},201);
 }
 if(p.length===3&&p[2]==='archive'&&method==='PATCH'){
  if(!uuid(p[1]))throw new PortalError(404,'Archivo no disponible.');
  const files=await supa(filesPath+'?id=eq.'+p[1]+'&archived_at=is.null&select=*'),file=files[0];
  if(!file)throw new PortalError(404,'Archivo no disponible.');
  const row=await providerDocRow(file.row_id);if(row.closed)throw new PortalError(409,'Reabre el registro antes de retirar archivos.');
  const result=await supa(filesPath+'?id=eq.'+file.id+'&archived_at=is.null',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({archived_at:new Date().toISOString(),archived_by:user.id})});
  if(!result.length)throw new PortalError(409,'El archivo ya fue retirado.');return json({ok:true});
 }
 if(p.length===3&&p[2]==='delivery'&&method==='POST'){
  if(!uuid(p[1]))throw new PortalError(404,'Archivo no disponible.');
  const files=await supa(filesPath+'?id=eq.'+p[1]+'&archived_at=is.null&select=*'),file=files[0];
  if(!file)throw new PortalError(404,'Archivo no disponible.');
  return json({url:await dropboxDelivery(file.dropbox_id,file.revision),filename:file.filename});
 }
 throw new PortalError(404,'Ruta no disponible.');
}


async function handle(r:Request){
  let result:Response;
  try{
    sameOrigin(r);
    if(r.method==='OPTIONS')result=new Response(null,{status:204,headers:cors});
    else{
      const user=await requireUser(r),parts=new URL(r.url).pathname.split('/').filter(Boolean);
      const idx=parts.indexOf('retailhub-documents'),p=idx>=0?parts.slice(idx+1):parts;
      if(p.length===1&&p[0]==='access'&&r.method==='GET')result=json({permission:providerDocumentPermission(user)});
      else if(p[0]==='permissions'){
        membership(user,true);
        if(p.length===1&&r.method==='GET'){
          const items:any[]=[];for(let page=1;page<=20;page++){const d=await supa('/auth/v1/admin/users?page='+page+'&per_page=100');items.push(...d.users.filter((u:any)=>u.app_metadata?.rh_portal).map((u:any)=>({id:u.id,permission:providerDocumentPermission(u)})));if(d.users.length<100)break;}
          result=json({permissions:items});
        }else if(p.length===2&&uuid(p[1])&&r.method==='PATCH'){
          const target=await supa('/auth/v1/admin/users/'+p[1]);
          if(!target.app_metadata?.rh_portal)throw new PortalError(404,'Usuario no encontrado.');
          if(target.app_metadata.role==='admin')throw new PortalError(400,'Los administradores conservan acceso completo.');
          const b=await bodyJSON(r),permission=validateProviderDocumentPermission(b.permission);
          await supa('/auth/v1/admin/users/'+p[1],{method:'PUT',body:JSON.stringify({app_metadata:{...target.app_metadata,provider_document_permission:permission}})});
          result=json({permission});
        }else throw new PortalError(404,'Ruta no disponible.');
      }else if(p[0]==='provider-documents')result=await providerDocumentsRoutes(r,p,user);
      else throw new PortalError(404,'Ruta no disponible.');
    }
  }catch(e){result=e instanceof PortalError?json({error:e.message},e.status):json({error:'No se pudo completar la solicitud.'},500);}
  const h=new Headers(result.headers),origin=r.headers.get('origin');if(allowedOrigin(origin))h.set('Access-Control-Allow-Origin',origin!);else if(origin)h.delete('Access-Control-Allow-Origin');
  return new Response(result.body,{status:result.status,headers:h});
}
Deno.serve(handle);
