import { Buffer } from 'node:buffer';
// Retail Hub · Supabase Edge Function: retailhub-api
// No credentials belong in this file. Deploy with gateway Verify JWT OFF;
// protected routes verify the caller with Supabase Auth below.
const FRONTEND = 'https://grupobure.github.io/RetailHub/BibliotecaPlanog/';
const API_VERSION = '2026-10-24-stores';
const API_BUILD = 'mount-group-all-actions-v2';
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
export const rasterDataURL=(bytes:Uint8Array,mime:string)=>'data:'+mime+';base64,'+Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength).toString('base64');
export function sameOrigin(r:Request){const o=r.headers.get('origin');if(o && !allowedOrigin(o))throw new PortalError(403,'Solicitud no permitida.');}
const bearer=(r:Request)=>r.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]||'';
function membership(u:any,admin=false){
 if(!u?.app_metadata?.rh_portal||u.app_metadata.disabled)throw new PortalError(403,'Este usuario no tiene acceso al portal.');
 if(admin&&u.app_metadata.role!=='admin')throw new PortalError(403,'Esta acción es solo para administradores.');
 return u;
}
const portalViewer=(u:any)=>u?.app_metadata?.role==='viewer';
// A module switch can restrict, but never expand, a user's existing resource privileges.
const menuModules=['graphics','accessories','library','receiving','receipt','mounting','dashboard','provider-documents','quotes','provider-pending','truper-images','exhibitors','mail','activity','users','connections'] as const;
const downloadModules=['library','graphics','accessories','receipt'] as const;
export function moduleEnabled(u:any,name:string){return u.app_metadata?.role==='admin'||u.app_metadata?.role==='viewer'||u.app_metadata?.module_access?.[name]!==false;}
export function moduleDownload(u:any,name:string){return moduleEnabled(u,name)&&(u.app_metadata?.role==='admin'||u.app_metadata?.role==='viewer'||(name==='receipt'?u.app_metadata?.module_downloads?.[name]===true:u.app_metadata?.module_downloads?.[name]!==false));}
function requireMenu(u:any,name:string){if(!moduleEnabled(u,name))throw new PortalError(403,'No tienes acceso a este módulo.');}
function requireDownload(u:any,name:string){if(!moduleDownload(u,name))throw new PortalError(403,'No tienes permiso para descargar en este módulo.');}
export function validateModuleSwitches(input:any,keys:readonly string[],previous:any={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k)||typeof input[k]!=='boolean'))throw new PortalError(400,'Permisos de módulo no válidos.');
 return {...previous,...input};
}
const moduleNames=['accessories','receiving','dashboard','receipt'] as const;
type ManagedModule=typeof moduleNames[number];
type ModuleAction='view'|'create'|'edit'|'delete'|'correct';
type ModuleGrant=Record<Exclude<ModuleAction,'correct'>,boolean>&{correct?:boolean};
const moduleActions=['view','create','edit','delete'] as const;
function explicitModule(user:any,name:ManagedModule):ModuleGrant|undefined{
 const g=user?.app_metadata?.module_permissions?.[name];
 return g&&moduleActions.every(a=>typeof g[a]==='boolean')?g:undefined;
}
export function modulePermission(user:any,name:ManagedModule,action:ModuleAction):boolean{
 const meta=user?.app_metadata||{};
 if(meta.role==='admin')return true;
 if(meta.role==='viewer')return action==='view';
 if(!moduleEnabled(user,name))return false;
 const g=explicitModule(user,name);
 if(g)return action==='view'?g.view||g.create||g.edit||g.delete||g.correct===true:g[action]===true&&g.view;
 if(name==='receipt'||action==='correct')return false;
 if(name==='accessories')return action==='view'?['accessories_view_all','accessories_create','accessories_edit','accessories_delete'].some(k=>meta[k]===true):meta['accessories_'+action]===true;
 return action==='view'; // preserve previously authorized store readers; requireStore still limits stores.
}
function moduleGrants(user:any){return Object.fromEntries(moduleNames.map(name=>[name,Object.fromEntries([...moduleActions,...(name==='receipt'?['correct' as const]:[])].map(a=>[a,modulePermission(user,name,a)]))]));}
function configuredModules(user:any){return moduleNames.filter(name=>!!explicitModule(user,name));}
function requireModule(user:any,name:ManagedModule,action:ModuleAction){
 if(!modulePermission(user,name,action))throw new PortalError(403,'No tienes permiso para '+({view:'consultar',create:'crear en',edit:'modificar',delete:'eliminar en',correct:'corregir conteos en'}[action])+' este módulo.');
}
export function validateModuleGrants(input:any,previous:any={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!moduleNames.includes(k as ManagedModule)))throw new PortalError(400,'Permisos de módulo no válidos.');
 const next={...previous};
 for(const name of moduleNames){if(!Object.hasOwn(input,name))continue;const g=input[name];
 if(!g||typeof g!=='object'||Array.isArray(g)||Object.keys(g).some(k=>!moduleActions.includes(k as any)&&!(name==='receipt'&&k==='correct'))||!moduleActions.every(a=>typeof g[a]==='boolean')||(name==='receipt'&&g.correct!==undefined&&typeof g.correct!=='boolean'))throw new PortalError(400,'Revisa los cuatro permisos del módulo.');
 next[name]={view:g.view||g.create||g.edit||g.delete||(name==='receipt'&&g.correct===true),create:g.create,edit:g.edit,delete:g.delete,...(name==='receipt'?{correct:g.correct===true}:{})};}
 return next;
}
const receivingBaseName=(name:string)=>/^(?:listadocodigosxgondola|listadocodigosporgondola|baserecepcion)/.test(name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''))&&/\.xlsx$/i.test(name);
const sessionData=(d:any)=>({user:safeUser(d.user),session:{access_token:d.access_token,refresh_token:d.refresh_token,expires_in:d.expires_in}});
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
export const safeUser=(u:any)=>({id:u.id,name:u.user_metadata?.name||u.email?.split('@')[0],username:u.email?.split('@')[0],role:u.app_metadata?.role==='admin'?'admin':u.app_metadata?.role==='viewer'?'viewer':'reader',enabled:!u.app_metadata?.disabled,module_access:u.app_metadata?.module_access||{},module_downloads:u.app_metadata?.module_downloads||{},module_permissions:moduleGrants(u),module_permissions_configured:configuredModules(u),graphics_access:graphicAccess(u),graphics_manage:canManageGraphics(u),accessories_view_all:accessoryPermission(u,'view'),accessories_create:accessoryPermission(u,'create'),accessories_edit:accessoryPermission(u,'edit'),accessories_delete:accessoryPermission(u,'delete'),last_sign_in_at:u.last_sign_in_at,store_ids:storeIds(u),exhibit_store_ids:exhibitStoreIds(u),exhibit_edit_store_ids:exhibitEditStoreIds(u),exhibit_mount_view:exhibitMountPermission(u,'view'),exhibit_mount_edit:exhibitMountPermission(u,'edit'),exhibit_mount_export:exhibitMountPermission(u,'export'),quote_view_store_ids:quoteStoreIds(u),quote_approve_store_ids:quoteStoreIds(u,true),mounting_worker_store_ids:mountGrant(u,false),mounting_supervisor_store_ids:mountGrant(u,true)});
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
}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
function storeIds(u:any):string[]{return Array.isArray(u?.app_metadata?.store_ids)?[...new Set((u.app_metadata.store_ids.filter(uuid) as string[]).map(v=>v.toLowerCase()))]:[];}
function mountGrant(u:any,supervisor:boolean):string[]{const values=u?.app_metadata?.[supervisor?'mounting_supervisor_store_ids':'mounting_worker_store_ids'];return Array.isArray(values)?[...new Set((values.filter(uuid) as string[]).map(v=>v.toLowerCase()))]:[];}
function mountAllowed(u:any,id:string,supervisor:boolean){return u.app_metadata.role==='admin'||(!portalViewer(u)&&mountGrant(u,supervisor).includes(id));}
function mountStoreIds(u:any){return [...new Set([...storeIds(u),...mountGrant(u,false),...mountGrant(u,true)])];}
function quoteStoreIds(u:any,approve=false):string[]{const values=u?.app_metadata?.[approve?'quote_approve_store_ids':'quote_view_store_ids'];return Array.isArray(values)?[...new Set((values.filter(uuid) as string[]).map(v=>v.toLowerCase()))]:[];}
async function validateQuotePermissions(b:any,current:any={}){
 if(b.quote_approval===true)throw new PortalError(400,'Actualiza el portal y selecciona las tiendas donde podrá ver y autorizar cotizaciones.');
 const view=await validateStoreIds(b.quote_view_store_ids??quoteStoreIds({app_metadata:current}));
 const approve=await validateStoreIds(b.quote_approve_store_ids??quoteStoreIds({app_metadata:current},true));
 if(approve.some(id=>!view.includes(id)))throw new PortalError(400,'Para autorizar una tienda también debes permitir ver sus cotizaciones.');
 return {quote_view_store_ids:view,quote_approve_store_ids:approve,quote_approval:false};
}
function validStoreName(value:unknown){const name=typeof value==='string'?value.trim().normalize('NFC'):'';if(!name||name.length>100||/[\/\\\u0000-\u001f]/.test(name)||name==='.'||name==='..'||name.toLowerCase()==='_accesorios')throw new PortalError(400,'Escribe un nombre de tienda válido, sin diagonales.');return name;}
type Section='Planogramas'|'Listados';
const fileSection=(name:string):Section|null=>/\.pdf$/i.test(name)?'Planogramas':/\.(xlsx|xls)$/i.test(name)?'Listados':null;
function sectionName(value:unknown):Section|null{const v=typeof value==='string'?value.toLowerCase():'';return v==='planogramas'?'Planogramas':v==='listados'?'Listados':null;}
function sectionForPath(path:string,storePath:string,filename:string):Section|null{
 const prefix=storePath.toLowerCase()+'/';if(!path.toLowerCase().startsWith(prefix))return null;const parts=path.slice(prefix.length).split('/');if(parts.length<2||parts[0].toLowerCase()==='planogramas'&&parts[1].toLowerCase()==='etiquetado')return null;
 const section=sectionName(parts[0]);return section&&section===fileSection(filename)?section:null;
}
const fileMime=(filename:string)=>/\.pdf$/i.test(filename)?'application/pdf':/\.xlsx$/i.test(filename)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/vnd.ms-excel';
async function ensureSectionFolders(folder:any){
 for(const section of ['planogramas','listados']){
 const path=folder.path_display+'/'+section;let info;
 try{info={...(await dbx('files/create_folder_v2',{path,autorename:false})).metadata,'.tag':'folder'};}
 catch(error){if(!(error instanceof PortalError)||error.status!==409)throw error;info=await dbx('files/get_metadata',{path});}
 if(info['.tag']!=='folder'||String(info.path_lower).toLowerCase()!==path.toLowerCase())throw new PortalError(400,'No se pudo preparar la carpeta '+section+'. Revisa si existe un archivo con ese nombre en Dropbox.');
 }
}
const safeStore=(s:any)=>({id:s.id,name:s.name,enabled:s.enabled});
function folderIsStore(e:any){const root=config().root.toLowerCase()+'/';return e?.['.tag']==='folder'&&String(e.path_lower||'').startsWith(root)&&!String(e.path_lower).slice(root.length).includes('/')&&e.path_lower!==root+'_accesorios';}
async function saveStoreFolder(e:any){
 if(!folderIsStore(e))throw new PortalError(400,'La tienda debe ser una carpeta directamente dentro de Retail Hub/Portal.');
 const rows=await supa('/rest/v1/rh_stores?on_conflict=dropbox_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify({dropbox_id:e.id,name:e.name,path_lower:e.path_lower,updated_at:new Date().toISOString()})});return rows[0];
}
async function requireStore(id:unknown,user:any,scope='library'){
 if(!uuid(id))throw new PortalError(404,'Tienda no disponible.');
 if(user.app_metadata.role!=='admin'&&!portalViewer(user)&&!(scope==='quotes'?quoteStoreIds(user):scope==='exhibitors'?exhibitStoreIds(user):scope==='mounting'?mountStoreIds(user):storeIds(user)).includes(id))throw new PortalError(404,'Tienda no disponible.');
 const rows=await supa('/rest/v1/rh_stores?id=eq.'+id+'&select=id,name,dropbox_id,path_lower,enabled');const store=rows[0];
 if(!store||!store.enabled)throw new PortalError(404,'Tienda no disponible.');return store;
}
async function validateStoreIds(value:unknown){
 if(!Array.isArray(value)||value.length>100||value.some(v=>!uuid(v)))throw new PortalError(400,'Selecciona tiendas válidas (hasta 100 por usuario).');
 const ids=[...new Set((value as string[]).map(v=>v.toLowerCase()))];if(!ids.length)return ids;
 const rows=await supa('/rest/v1/rh_stores?select=id&id=in.('+ids.join(',')+')&enabled=eq.true');
 if(rows.length!==ids.length)throw new PortalError(400,'Alguna tienda ya no está disponible. Actualiza la lista.');return ids;
}
// Dashboard content is private per store. Only administrators may change it.
const dashboardStates=['Pendiente','En proceso','En revisión','Terminado','Bloqueado','No aplica'];
export function validateDashboard(value:unknown){
 if(!Array.isArray(value)||value.length>500)throw new PortalError(400,'El dashboard admite hasta 500 elementos.');
 const ids=new Set<string>();const items=value.map((v:any)=>{
 if(!v||typeof v!=='object'||!uuid(v.id)||ids.has(v.id))throw new PortalError(400,'Hay elementos duplicados o no válidos.');ids.add(v.id);
 const text=(key:string,max:number,required=false)=>{if(typeof v[key]!=='string'||v[key].length>max||(required&&!v[key].trim()))throw new PortalError(400,'Revisa el campo '+key+'.');return v[key].trim();};
 if(v.parent_id!==null&&!uuid(v.parent_id))throw new PortalError(400,'La etapa seleccionada no es válida.');
 if(!dashboardStates.includes(v.status))throw new PortalError(400,'Selecciona un estado válido.');
 const due=text('due',10);if(due&&(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(Date.parse(due+'T12:00:00Z'))||new Date(due+'T12:00:00Z').toISOString().slice(0,10)!==due))throw new PortalError(400,'La fecha objetivo no es válida.');
 return {id:v.id,parent_id:v.parent_id,title:text('title',300,true),status:v.status,owner:text('owner',120),due,notes:text('notes',2000)};
 });
 const byId=new Map(items.map(v=>[v.id,v]));
 for(const item of items){const seen=new Set([item.id]);let parent=item.parent_id,depth=1;while(parent!==null){const node=byId.get(parent);if(!node||seen.has(parent)||++depth>6)throw new PortalError(400,'La estructura debe tener hasta 6 niveles y no puede contener ciclos.');seen.add(parent);parent=node.parent_id;}}
 return items.map(v=>items.some(c=>c.parent_id===v.id)?{...v,status:'Pendiente'}:v);
}

export function cleanDashboardTemplate(value:unknown){
 const items=validateDashboard(value);const ids=new Map(items.map(v=>[v.id,crypto.randomUUID()]));
 return items.map(v=>({id:ids.get(v.id)!,parent_id:v.parent_id===null?null:ids.get(v.parent_id)!,title:v.title,status:'Pendiente',owner:'',due:'',notes:''}));
}
export function dashboardChanges(before:any[],after:any[]){
 const old=new Map(before.map(x=>[x.id,x])),next=new Map(after.map(x=>[x.id,x]));
 const create=after.some(x=>!old.has(x.id)),remove=before.some(x=>!next.has(x.id));
 let edit=after.some(x=>{const prev=old.get(x.id);if(!prev)return false;
 const automaticStatus=!before.some(c=>c.parent_id===x.id)&&after.some(c=>c.parent_id===x.id)&&x.status==='Pendiente';
 return ['title','parent_id','status','owner','due','notes'].some(k=>k==='status'&&automaticStatus?false:prev[k]!==x[k]);});
 const oldOrder=before.filter(x=>next.has(x.id)).map(x=>x.id),newOrder=after.filter(x=>old.has(x.id)).map(x=>x.id);
 if(oldOrder.some((id,i)=>id!==newOrder[i]))edit=true;
 return {create,edit,delete:remove};
}
async function authorizeDashboardWrite(user:any,storeId:string,revision:any,items:any[]){
 if(user.app_metadata.role==='admin')return;
 requireModule(user,'dashboard','view');
 if(revision===null){requireModule(user,'dashboard','create');return;}
 const rows=await supa('/rest/v1/rh_dashboards?store_id=eq.'+storeId+'&select=items,revision');
 const current=rows[0];if(!current||current.revision!==revision)throw new PortalError(409,'El dashboard cambió. Actualiza antes de guardar.');
 const changes=dashboardChanges(validateDashboard(current.items),items);
 if(!changes.create&&!changes.edit&&!changes.delete)requireModule(user,'dashboard','edit');
 for(const a of ['create','edit','delete'] as const)if(changes[a])requireModule(user,'dashboard',a);
}
async function writeDashboard(storeId:string,uid:string,revision:any,items:any[]){
 const path='/rest/v1/rh_dashboards',fields='store_id,revision,items,updated_at';let rows;
 const now=new Date().toISOString();
 if(revision===null){
 // Ignore conflicts, never overwrite another administrator's initialized store.
 rows=await supa(path+'?on_conflict=store_id&select='+fields,{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify({store_id:storeId,revision:1,items,updated_at:now,updated_by:uid})});
 }else{
 if(!Number.isSafeInteger(revision)||revision<1||revision>=2147483647)throw new PortalError(400,'Versión del dashboard no válida.');
 // Compare-and-swap prevents silent lost updates across tabs/administrators.
 rows=await supa(path+'?store_id=eq.'+storeId+'&revision=eq.'+revision+'&select='+fields,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({revision:revision+1,items,updated_at:now,updated_by:uid})});
 }
 if(!rows?.length)throw new PortalError(409,'Otro administrador modificó este dashboard. Pulsa Actualizar y vuelve a aplicar tu cambio.');
 return rows[0];
}

async function liveFolder(store:any){const folder=await dbx('files/get_metadata',{path:store.dropbox_id});if(!folderIsStore(folder))throw new PortalError(404,'La carpeta de esta tienda cambió. Sincroniza Dropbox.');return folder;}
export async function record(e:any,cache=new Map<string,any>()){
 const root=config().root.toLowerCase()+'/';const path=String(e.path_lower||'');
 if(!path.startsWith(root)||!fileSection(String(e.name)))return null;
 const parts=(e.path_display||e.path_lower).slice(config().root.length+1).split('/');
 // Files must be in a store and its matching fixed section.
 if(parts.length<3||parts[1].toLowerCase()==='planogramas'&&parts[2].toLowerCase()==='etiquetado')return null;
 const section=sectionName(parts[1]);if(!section||section!==fileSection(e.name))return null;
 const storePath=root+path.slice(root.length).split('/')[0];let store=cache.get(storePath);
 if(!store){const folder=await dbx('files/get_metadata',{path:storePath});store=await saveStoreFolder(folder);if(store.enabled)await ensureSectionFolders(folder);cache.set(storePath,store);}
 return {store_id:store.id,dropbox_id:e.id,title:e.name.replace(/\.(pdf|xlsx|xls)$/i,'').replace(/_/g,' '),filename:e.name,category:section,size:e.size,revision:e.rev,modified_at:e.server_modified,updated_at:new Date().toISOString()};
}
export async function syncBatch(cursor?:string){
 const c=config();if(!c.root.startsWith('/')||c.root==='/')throw new PortalError(503,'Selecciona una carpeta dedicada para el portal.');
 const d=await dbx(cursor?'files/list_folder/continue':'files/list_folder',cursor?{cursor}:{path:c.root,recursive:true,include_deleted:false,limit:50});
 const cache=new Map<string,any>();
 for(const e of d.entries)if(folderIsStore(e)){const store=await saveStoreFolder(e);if(store.enabled)await ensureSectionFolders(e);cache.set(e.path_lower,store);}
 const rows=[];let skipped=0;for(const e of d.entries)if(e['.tag']==='file'){const row=await record(e,cache);if(row)rows.push(row);else if(fileSection(String(e.name)))skipped++;}
 if(rows.length)await supa('/rest/v1/rh_documents?on_conflict=dropbox_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify(rows)});
 return {count:rows.length,skipped,cursor:d.has_more?d.cursor:null};
}

// A scoped, complete snapshot detects edits, moves and deletions without granting sync rights.
const storeRefreshes=new Map<string,Promise<void>>();
async function refreshStoreDocuments(store:any){
 const running=storeRefreshes.get(store.id);if(running)return running;
 const refresh=(async()=>{
  const key='library-sync:'+store.id;const checked=Number(await setting(key));
  if(checked&&Date.now()-checked<15000)return;
  // Capture candidates first: a file uploaded during the scan must never be deleted as missing.
  const before=await supa('/rest/v1/rh_documents?store_id=eq.'+store.id+'&select=id,dropbox_id,filename,revision&limit=10001');
  if(before.length>10000)throw new PortalError(413,'Esta tienda supera el límite de sincronización automática.');
  const folder=await liveFolder(store),entries:any[]=[];let cursor:string|undefined;
  do{const page=await dbx(cursor?'files/list_folder/continue':'files/list_folder',cursor?{cursor}:{path:folder.id,recursive:true,include_deleted:false,limit:2000});entries.push(...page.entries);if(entries.length>20000)throw new PortalError(413,'La carpeta supera el límite de sincronización automática.');cursor=page.has_more?page.cursor:undefined;}while(cursor);
  const live=new Set<string>(),changes:any[]=[],cache=new Map([[folder.path_lower,store]]),previous=new Map(before.map((d:any)=>[d.dropbox_id,d]));
  for(const file of entries){if(file['.tag']!=='file'||!sectionForPath(String(file.path_lower||''),folder.path_lower,String(file.name)))continue;const row=await record(file,cache);if(!row)continue;live.add(row.dropbox_id);const old:any=previous.get(row.dropbox_id);if(!old||old.revision!==row.revision||old.filename!==row.filename)changes.push(row);}
  for(let i=0;i<changes.length;i+=200)await supa('/rest/v1/rh_documents?on_conflict=dropbox_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify(changes.slice(i,i+200))});
  const missing=before.filter((d:any)=>!live.has(d.dropbox_id));
  for(let i=0;i<missing.length;i+=100)await supa('/rest/v1/rh_documents?store_id=eq.'+store.id+'&id=in.('+missing.slice(i,i+100).map((d:any)=>d.id).join(',')+')',{method:'DELETE'});
  await setting(key,String(Date.now()));
 })();storeRefreshes.set(store.id,refresh);try{await refresh;}finally{storeRefreshes.delete(store.id);}
}

async function seal(type:string,value:Record<string,unknown>){return encrypted(JSON.stringify({...value,type}));}
async function unseal(type:string,value:string){try{const data=JSON.parse(await encrypted(value,true));if(data.type!==type||!Number.isFinite(data.expires)||data.expires<Date.now())throw Error();return data;}catch{throw new PortalError(403,'La autorización venció. Vuelve a intentarlo.');}}
async function digest(v:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');}
const endpoint=(r:Request)=>config().url+'/functions/v1/retailhub-api';
async function documentRecord(id:string,user:any){
 if(!/^[a-f0-9-]{36}$/.test(id))throw new PortalError(404,'Documento no encontrado.');
 const rows=await supa('/rest/v1/rh_documents?id=eq.'+id+'&select=dropbox_id,filename,published,store_id,category');const d=rows[0];
 if(!d||(!d.published&&user.app_metadata.role!=='admin'&&!(receivingBaseName(d.filename)&&modulePermission(user,'receiving','edit'))))throw new PortalError(404,'Documento no disponible.');
 if(receivingBaseName(d.filename))requireModule(user,'receiving','view');else requireMenu(user,'library');
 const store=await requireStore(d.store_id,user);
 // Re-check Dropbox location: a moved file must not inherit its former store's access.
 const [folder,file]=await Promise.all([liveFolder(store),dbx('files/get_metadata',{path:d.dropbox_id})]);
 const section=sectionForPath(String(file.path_lower||''),folder.path_lower,String(file.name));
 if(file['.tag']!=='file'||!section||section!==sectionName(d.category))throw new PortalError(404,'Archivo no disponible en esta sección. Sincroniza Dropbox.');if(receivingBaseName(file.name))requireModule(user,'receiving','view');return {...d,filename:file.name,category:section,revision:file.rev};
}
// Expiring settings records contain only ticket hashes, never readable file links.
let cleanedAt=0;
async function transient(key:string,data:any){
 await setting(key,JSON.stringify(data));
 if(Date.now()-cleanedAt>3600000){cleanedAt=Date.now();
 const rows=await supa('/rest/v1/rh_settings?or=(key.like.file:*,key.like.oauth:*)&select=key,value&limit=100').catch(()=>[]);
 for(const row of rows){try{if(JSON.parse(row.value).expires<Date.now())await supa('/rest/v1/rh_settings?key=eq.'+encodeURIComponent(row.key),{method:'DELETE'});}catch{}}
 }

}
async function ticketUser(r:Request,id:string){
 const token=new URL(r.url).searchParams.get('ticket');if(!token)return requireUser(r);
 if(token.length>100)throw new PortalError(403,'Enlace no válido.');
 const saved=await setting('file:'+await digest(token));let data:any;
 try{data=JSON.parse(saved||'null');}catch{}
 if(!data||data.doc!==id||data.expires<Date.now())throw new PortalError(403,'El enlace venció. Abre otra vez el documento.');
 return membership(await supa('/auth/v1/admin/users/'+data.uid));
}

export type QRequest={id:string;title:string;material:string;width:string;height:string;quantity:number|null;unit:string;group:string;details?:string;attributes?:string};
export type QLine={id:string;request_id:string|null;description:string;material:string;width:string;height:string;quantity:number|null;amount:number|null;review:'pending'|'confirmed'|'clarify';note:string;attributes?:string};
export type QOffer={id:string;supplier:string;lead_days:number|null;lead_basis:string;terms:string;source:string;reported_subtotal:number|null;tax_bp:number;shipping:number|null;lines:QLine[]};
export type QData={title:string;requests:QRequest[];offers:QOffer[];notes:string;currency?:string};
export const qNormalize=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function qIssues(request:QRequest,line:QLine){const issues:string[]=[];if(request.attributes!==undefined&&line.attributes!==undefined&&qNormalize(request.attributes)!==qNormalize(line.attributes))issues.push('Características distintas');if(line.quantity!==request.quantity)issues.push('Cantidad distinta o sin confirmar');if(line.material&&qNormalize(line.material)!==qNormalize(request.material))issues.push('Material distinto');if(line.width&&line.width!==request.width||line.height&&line.height!==request.height)issues.push('Medidas distintas');return issues;}
export function qTotals(data:QData,offer:QOffer){
 const priced=offer.lines.filter(l=>l.amount!==null);const subtotal=priced.reduce((n,l)=>n+l.amount!,0),tax=Math.round(subtotal*offer.tax_bp/10000),total=subtotal+tax+(offer.shipping??0);
 const covered=new Set(priced.filter(l=>l.request_id).map(l=>l.request_id));const missing=data.requests.filter(r=>!covered.has(r.id));
 const errors:string[]=[];if(data.requests.some(r=>covered.has(r.id)&&r.quantity===null))errors.push('Hay cantidades de referencia por confirmar');if(data.requests.some(r=>covered.has(r.id)&&(r.width||r.height)&&(!r.unit.trim()||/confirmar|pendiente/i.test(r.unit))))errors.push('Unidades de medida por confirmar');if(offer.shipping===null)errors.push('Envío por confirmar');if(offer.lines.some(l=>l.quantity===null))errors.push('Hay cantidades por confirmar');if(!priced.length)errors.push('Sin conceptos con precio');if(offer.lines.some(l=>l.amount===null))errors.push('Hay conceptos sin importe');
 if(offer.lines.some(l=>l.review!=='confirmed'))errors.push('Hay conceptos pendientes de revisión');
 if(offer.lines.some(l=>l.request_id&&qIssues(data.requests.find(r=>r.id===l.request_id)!,l).length&&!l.note.trim()))errors.push('Hay diferencias sin aclaración');
 if(offer.reported_subtotal!==null&&Math.abs(offer.reported_subtotal-subtotal)>1)errors.push('Los importes no coinciden con el subtotal del proveedor');
 if(offer.lead_days===null||!offer.lead_basis.trim())errors.push('Tiempo de elaboración por confirmar');
 return {subtotal,tax,total,missing,errors,extras:priced.filter(l=>l.request_id===null).length};
}
export function validateQData(value:any):QData{
 const fail=(message:string):never=>{throw Error(message);};
 const text=(v:any,max:number,required=false)=>typeof v==='string'&&v.length<=max&&(!required||!!v.trim())?v.trim():fail('Revisa los textos y campos obligatorios.');
 const id=(v:any)=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v)?v:fail('Identificador no válido.');
 const num=(v:any,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:fail('Cantidad o importe no válido.');
 const cents=(v:any)=>Number.isSafeInteger(v)?num(v,0,100000000000):fail('Usa importes válidos con hasta dos decimales.');
 if(!value||!Array.isArray(value.requests)||value.requests.length>300||!Array.isArray(value.offers)||value.offers.length>10)fail('Máximo 300 conceptos y 10 proveedores por comparativo.');
 const ids=new Set<string>(),unique=(v:any)=>{const key=id(v);if(ids.has(key))fail('Hay identificadores duplicados.');ids.add(key);return key;};
 const requests:QRequest[]=value.requests.map((r:any)=>({id:unique(r.id),title:text(r.title,300,true),material:text(r.material,200),width:text(r.width,30),height:text(r.height,30),quantity:r.quantity===null?null:num(r.quantity,0.0001,1000000),unit:text(r.unit,60),group:text(r.group,100),...(r.details!==undefined?{details:text(r.details,20000)}:{}),...(r.attributes!==undefined?{attributes:text(r.attributes,20000)}:{})}));
 const requestIds=new Set(requests.map(r=>r.id));
 const offers:QOffer[]=value.offers.map((o:any)=>{if(!Array.isArray(o.lines)||o.lines.length>400)fail('Máximo 400 renglones por proveedor.');const mapped=new Set<string>();
 const lines:QLine[]=o.lines.map((l:any)=>{const ref=l.request_id===null?null:id(l.request_id);if(ref&&(!requestIds.has(ref)||mapped.has(ref)))fail('Cada renglón debe corresponder a un concepto distinto de la solicitud.');if(ref)mapped.add(ref);if(!['pending','confirmed','clarify'].includes(l.review))fail('Estado de revisión no válido.');return {id:unique(l.id),request_id:ref,description:text(l.description,500,true),material:text(l.material,200),width:text(l.width,30),height:text(l.height,30),quantity:l.quantity===null?null:num(l.quantity,0.0001,1000000),amount:l.amount===null?null:cents(l.amount),review:l.review,note:text(l.note,22000),...(l.attributes!==undefined?{attributes:text(l.attributes,20000)}:{})};});
 return {id:unique(o.id),supplier:text(o.supplier,150,true),lead_days:o.lead_days===null?null:num(o.lead_days,0,1000),lead_basis:text(o.lead_basis,200),terms:text(o.terms,2000),source:text(o.source,200),reported_subtotal:o.reported_subtotal===null?null:cents(o.reported_subtotal),tax_bp:num(o.tax_bp,0,10000),shipping:o.shipping===null?null:cents(o.shipping),lines};});
 return {title:text(value.title,200,true),notes:text(value.notes,3000),requests,offers,currency:value.currency===undefined?'MXN':['MXN','USD','EUR'].includes(value.currency)?value.currency:fail('Moneda no válida.')};
}

function checkedQuote(value:any){try{return validateQData(value);}catch(e){throw new PortalError(400,(e as Error).message);}}

async function quoteBoardFor(id:unknown,user:any){if(!uuid(id))throw new PortalError(404,'Comparativo no disponible.');const rows=await supa('/rest/v1/rh_quote_boards?id=eq.'+id+'&deleted_at=is.null&select=id,store_id,published');const board=rows[0];if(!board||!board.published&&user.app_metadata.role!=='admin')throw new PortalError(404,'Comparativo no disponible.');const store=await requireStore(board.store_id,user,'quotes');return {board,store};}
async function quoteFileFor(id:string,user:any){if(!uuid(id))throw new PortalError(404,'Respaldo no disponible.');const rows=await supa('/rest/v1/rh_quote_files?id=eq.'+id+'&select=id,board_id,document_id,dropbox_id,filename,revision');const file=rows[0];if(!file)throw new PortalError(404,'Respaldo no disponible.');const {store}=file.document_id?{store:await requireStore((await quoteRecordFor(file.document_id,user)).store_id,user,'quotes')}:await quoteBoardFor(file.board_id,user);const [folder,meta]=await Promise.all([liveFolder(store),dbx('files/get_metadata',{path:file.dropbox_id})]);if(meta['.tag']!=='file'||meta.rev!==file.revision||!String(meta.path_lower||'').startsWith(folder.path_lower+'/cotizaciones/'))throw new PortalError(404,'El respaldo cambió de ubicación.');return file;}

// Shared standalone quotation model. Keep the server copy identical.
export type RecordRole='description'|'quantity'|'unit_price'|'amount'|'attribute'|'ignore';
export type RecordColumn={id:string;label:string;role:RecordRole};
export type RecordRow={id:string;cells:string[]};
export type QuoteRecordData={title:string;type:'quote'|'request';supplier_id:string|null;supplier:string;currency:string;lead_days:number|null;lead_basis:string;terms:string;tax_bp:number;shipping:number|null;source:string;notes:string;columns:RecordColumn[];rows:RecordRow[]};
export type QuoteRecord={id:string;store_id:string;kind:'quote'|'request'|'template'|'comparison-template';title:string;revision:number;data:QuoteRecordData;updated_at:string};
export type SavedSupplier={id:string;name:string;revision:number;defaults:{lead_days:number|null;lead_basis:string;terms:string;tax_bp:number;shipping:number|null;currency:string}};
export const recordKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function recordNumber(text:string):number|null{let v=text.trim().replace(/[$\s]/g,'');if(!v)return null;if(v.includes(',')&&v.includes('.'))v=v.lastIndexOf(',')>v.lastIndexOf('.')?v.replace(/\./g,'').replace(',','.'):v.replace(/,/g,'');else if(v.includes(','))v=/^\d{1,3}(,\d{3})+$/.test(v)?v.replace(/,/g,''):v.replace(',','.');if(!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(v))return null;const n=Number(v);return Number.isFinite(n)?n:null;}
export function recordCell(d:QuoteRecordData,r:RecordRow,role:RecordRole){const i=d.columns.findIndex(c=>c.role===role);return i<0?'':r.cells[i]||'';}
export function recordAmount(d:QuoteRecordData,r:RecordRow){
 const rawTotal=recordCell(d,r,'amount');
 // A supplied total (including zero) wins; only an empty total is automatic.
 if(rawTotal.trim()){const total=recordNumber(rawTotal);return total===null?null:Math.round(total*100);}
 const price=recordNumber(recordCell(d,r,'unit_price')),qty=recordNumber(recordCell(d,r,'quantity'));
 return price===null||qty===null?null:Math.round(price*qty*100);
}
export function recordTotals(d:QuoteRecordData){const amounts=d.rows.map(r=>recordAmount(d,r)),subtotal=amounts.reduce<number>((a,v)=>a+(v??0),0);return {subtotal,total:subtotal+Math.round(subtotal*d.tax_bp/10000)+(d.shipping??0),missing:amounts.filter(a=>a===null).length,priced:amounts.filter(a=>a!==null).length};}
export function validateQuoteRecord(v:any,allowMissingSupplier=false):QuoteRecordData{
 const fail=(m:string):never=>{throw Error(m);};const text=(s:any,max:number,required=false)=>typeof s==='string'&&s.length<=max&&(!required||!!s.trim())?s.trim():fail('Revisa los textos de la cotización.');
 const num=(n:any,max:number,nullable=false)=>nullable&&n===null?null:typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max?n:fail('Revisa los importes y plazos.');
 if(!v||!['quote','request'].includes(v.type)||!Array.isArray(v.columns)||!v.columns.length||v.columns.length>30||!Array.isArray(v.rows)||v.rows.length>300)fail('Usa hasta 30 columnas y 300 renglones.');
 const columns:RecordColumn[]=v.columns.map((c:any)=>({id:text(c.id,80,true),label:text(c.label,100,true),role:['description','quantity','unit_price','amount','attribute','ignore'].includes(c.role)?c.role:fail('Tipo de columna no válido.')}));
 for(const role of ['quantity','unit_price','amount'])if(columns.filter(c=>c.role===role).length>1)fail('Asigna una sola columna a '+role+'.');
 if(columns.filter(c=>c.role==='description').length!==1)fail('Elige una columna de descripción.');if(new Set(columns.map(c=>c.id)).size!==columns.length)fail('Hay columnas duplicadas.');
 const ids=new Set<string>();const rows:RecordRow[]=v.rows.map((r:any)=>{const id=text(r.id,80,true);if(ids.has(id))fail('Hay renglones duplicados.');ids.add(id);if(!Array.isArray(r.cells)||r.cells.length!==columns.length)fail('Revisa las columnas de cada renglón.');const row={id,cells:r.cells.map((c:any)=>text(c,500))};if(!row.cells[columns.findIndex(c=>c.role==='description')])fail('Cada renglón necesita una descripción.');for(const role of ['quantity','unit_price','amount'] as RecordRole[]){const raw=recordCell({columns} as QuoteRecordData,row,role),n=recordNumber(raw);if(raw&&(n===null||n<0||(role==='quantity'&&(n===0||n>1000000))||n>1000000000))fail('Revisa la cantidad o el precio del renglón '+(ids.size)+'.');}return row;});
 const data:QuoteRecordData={title:text(v.title,200,true),type:v.type,supplier_id:v.supplier_id===null?null:/^[a-f0-9-]{36}$/i.test(v.supplier_id)?v.supplier_id:fail('Proveedor no válido.'),supplier:text(v.supplier,150,v.type==='quote'&&!allowMissingSupplier),currency:['MXN','USD','EUR'].includes(v.currency)?v.currency:fail('Moneda no válida.'),lead_days:num(v.lead_days,1000,true),lead_basis:text(v.lead_basis,200),terms:text(v.terms,2000),tax_bp:num(v.tax_bp,10000)!,shipping:num(v.shipping,100000000000,true),source:text(v.source,200),notes:text(v.notes,3000),columns,rows};
 if(!Number.isInteger(data.tax_bp)||(data.shipping!==null&&!Number.isSafeInteger(data.shipping)))fail('Revisa los decimales de impuestos y envío.');
 if(rows.some(r=>recordAmount(data,r)!==null&&!Number.isSafeInteger(recordAmount(data,r))))fail('Importe fuera de rango.');return data;
}

async function quoteRecordFor(id:unknown,user:any){membership(user,true);if(!uuid(id))throw new PortalError(404,'Cotización no disponible.');const rows=await supa('/rest/v1/rh_quote_records?id=eq.'+id+'&deleted_at=is.null&select=id,store_id,kind,title,revision,data,updated_at');if(!rows[0])throw new PortalError(404,'Cotización no disponible.');await requireStore(rows[0].store_id,user,'quotes');return rows[0];}

export async function activityRecord(token:string,user:any,kind:string){
 try{const payload=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(!uuid(payload.session_id)||payload.sub!==user.id)return false;
 const u=safeUser(user);await supa('/rest/v1/rpc/rh_activity_record',{method:'POST',body:JSON.stringify({p_user:user.id,p_session:payload.session_id,p_name:String(u.name||'').slice(0,100),p_username:String(u.username||'').slice(0,100),p_kind:kind})},undefined,4000);return true;}catch{return false;}
}
// Shared exhibitor validation. Keep the server copy identical.
export type ExhibitZone={x:number;y:number;w:number;h:number};
export type ExhibitProduct={id:string;code:string;description:string;key:string;brand:string;dimensions:string;installation:string;source:string;image:string;drawing:string;specs:{label:string;value:string}[];zone:ExhibitZone|null;placement:string};
export type ExhibitData={name:string;project:string;family?:string;notes:string;referenceNote:string;photo:string;plan:string;planNote:string;products:ExhibitProduct[];published:boolean};
export type ExhibitRecord={id:string;revision:string;updatedAt:string;data:ExhibitData};
export const EXHIBIT_REFERENCE='Fotografía de referencia. Las zonas indican dónde se propone colocar los artículos actuales. Fabricar conforme al plano y al listado de este proyecto.';
export const exhibitAssetName=(v:unknown,allowPdf=false):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/.test(v)&&(allowPdf||!v.endsWith('.pdf'));
export function validateExhibit(v:any):ExhibitData{
 const fail=(message:string):never=>{throw Error(message);};
 const text=(s:unknown,max:number,required=false)=>typeof s==='string'&&s.length<=max&&(!required||!!s.trim())?s.trim():fail('Revisa los textos del exhibidor.');
 const asset=(s:unknown,plan=false)=>s===''?'':exhibitAssetName(s,plan)?s:fail(plan?'Plano no válido. Usa PDF, JPG, PNG o WebP.':'Imagen no válida.');
 const uuid=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s)?s:fail('Identificador no válido.');
 if(!v||!Array.isArray(v.products)||v.products.length>100||typeof v.published!=='boolean')fail('Usa hasta 100 artículos por exhibidor.');
 const ids=new Set<string>();const products=v.products.map((p:any)=>{
  const id=uuid(p.id);if(ids.has(id))fail('Hay artículos duplicados.');ids.add(id);
  const source=text(p.source,1500);if(source){let u:URL;try{u=new URL(source);}catch{fail('Usa un enlace oficial de Truper.');}if(u!.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u!.hostname)||u!.username||u!.password)fail('Usa un enlace oficial de Truper.');}
  let zone:ExhibitZone|null=null;if(p.zone!==null){if(!p.zone||['x','y','w','h'].some(k=>typeof p.zone[k]!=='number'||!Number.isFinite(p.zone[k]))||p.zone.x<0||p.zone.y<0||p.zone.w<.005||p.zone.h<.005||p.zone.x+p.zone.w>1.000001||p.zone.y+p.zone.h>1.000001)fail('La zona debe quedar dentro de la foto.');zone={x:p.zone.x,y:p.zone.y,w:p.zone.w,h:p.zone.h};}
  if(!Array.isArray(p.specs)||p.specs.length>40)fail('Revisa las características del artículo.');
  if(v.published&&(!String(p.code||'').trim()||!String(p.description||'').trim()))fail('Completa el código y la descripción de cada artículo para publicar, o usa Guardar borrador para terminar después.');
  return {id,code:text(p.code,40,v.published),description:text(p.description,2000,v.published),key:text(p.key,100),brand:text(p.brand,100),dimensions:text(p.dimensions,2000),installation:text(p.installation,2000),source,image:asset(p.image),drawing:asset(p.drawing),specs:p.specs.map((s:any)=>({label:text(s.label,150,v.published),value:text(s.value,1000,v.published)})),zone,placement:text(p.placement,1000)};
 });
 const data={name:text(v.name,160,true),project:text(v.project,160),...(v.family===undefined?{}:{family:text(v.family,120)}),notes:text(v.notes,6000),referenceNote:text(v.referenceNote,2000,v.published),photo:asset(v.photo),plan:asset(v.plan,true),planNote:text(v.planNote,2000),products,published:v.published};
 if(data.published&&(!data.photo||!data.products.length))fail('Agrega una fotografía y artículos antes de publicar.');
 return data;
}
export function exhibitAssets(d:ExhibitData){return [...new Set([d.photo,d.plan,...d.products.flatMap(p=>[p.image,p.drawing])].filter(Boolean))];}
export function zoneFromDrag(a:{x:number;y:number},b:{x:number;y:number}):ExhibitZone|null{
 const clamp=(n:number)=>Math.min(1,Math.max(0,n)),x=Math.min(clamp(a.x),clamp(b.x)),y=Math.min(clamp(a.y),clamp(b.y)),w=Math.abs(clamp(a.x)-clamp(b.x)),h=Math.abs(clamp(a.y)-clamp(b.y));return w<.005||h<.005?null:{x,y,w,h};
}

// Public Truper HTML only. This module is copied into the standalone Edge Function.
export type TruperWarrantySeal={url:string;label:string};
export type TruperProduct={code:string;description:string;key:string;brand:string;dimensions:string;installation:string;source:string;warranty:string;warrantySeals:TruperWarrantySeal[];specs:{label:string;value:string}[]};
export type TruperCatalogResult={product:TruperProduct;imageURL:string;drawingURL:string;drawingURLs?:string[];pdfURL?:string;warnings:string[]};
export type TruperResult={product:TruperProduct;imageDataUrl:string;drawingDataUrl:string;warnings:string[]};
export function truperText(s:string){const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ',uuml:'ü',Aacute:'Á',Eacute:'É',Iacute:'Í',Oacute:'Ó',Uacute:'Ú',Ntilde:'Ñ',Uuml:'Ü',deg:'°',times:'×',Oslash:'Ø',oslash:'ø'};return s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,n)=>{if(n[0]==='#'){const code=n[1].toLowerCase()==='x'?parseInt(n.slice(2),16):Number(n.slice(1));return code>0&&code<=0x10ffff?String.fromCodePoint(code):all;}return entities[n]??all;}).replace(/\s+/g,' ').trim();}
export function truperURL(value:string,kind:'page'|'image'='page'){let u:URL;try{u=new URL(value);}catch{throw Error('Usa una ficha HTML oficial de Truper.');}if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||!(kind==='image'?/^\/media\/import\/imagenes\/[A-Za-z0-9_%+().-]+\.(?:jpg|png|webp)$/i.test(u.pathname):u.pathname.startsWith('/ficha_tecnica/')))throw Error('Solo se permiten fichas e imágenes oficiales de Truper.');if(kind==='image'&&(/%2f|%5c|%2e/i.test(u.pathname)||u.search))throw Error('Imagen oficial no válida.');u.hash='';return u.href;}
// These codes are identifiers, not years: GAR-4 is the verified five-year seal.
const verifiedWarranty:Record<string,string>={'GAR-1':'1 año','GAR-2':'2 años','GAR-3':'3 años','GAR-4':'5 años'};
export function truperWarrantySeals(html:string,source:string):TruperWarrantySeal[]{
 const seals:TruperWarrantySeal[]=[];
 for(const m of html.matchAll(/<img\b[^>]*?\s(?:src|data-src)=["']([^"']+)["']/gi)){
  try{
   const raw=truperText(m[1]).replace(/^__DIR__\/(?:\.\.\/)+/,'https://www.truper.com/');
   const u=new URL(raw,source),id=u.pathname.match(/^\/admin\/images\/vinietas\/(GAR[-_][A-Z0-9_-]+)\.(?:svg|png|jpg|webp)$/i)?.[1]?.toUpperCase();
   if(!id||u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash||seals.some(x=>x.url===u.href))continue;
   seals.push({url:u.href,label:verifiedWarranty[id]||''});if(seals.length>=8)break;
  }catch{}
 }
 return seals;
}
export function parseTruperProduct(html:string,code:string,source:string){
 if(!/^\d{4,8}$/.test(code))throw Error('Escribe un código numérico de Truper.');
 const safe=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--[\s\S]*?-->/gi,'');
 const actual=truperText(safe.match(/C(?:o|ó|&oacute;|&#243;)digo\s*:\s*(?:<[^>]+>\s*){0,3}(\d{4,8})\b/i)?.[1]||'');
 if(actual!==code)throw Error('La ficha encontrada no corresponde al código solicitado. No se reemplazaron sus datos.');
 const key=truperText(safe.match(/Clave\s*:\s*(?:<[^>]+>\s*){1,3}([^<]+)</i)?.[1]||'').slice(0,100);
 const description=truperText(safe.match(/class=["'][^"']*tamanio_text_titulo[^"']*["'][^>]*>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]||safe.match(/class=["'][^"']*ft-product-name[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||safe.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').slice(0,2000);
 if(!key||!description||/^ficha\s+t[eé]cnica$/i.test(description))throw Error('Truper no devolvió una ficha completa. Puedes pegar su enlace HTML oficial e intentar de nuevo.');
 const section=safe.match(/\bid=["'](?:fill-tabpanel-1|espec)["'][^>]*>([\s\S]*?)(?=\bid=["']fill-tabpanel-[023456789]["']|$)/i)?.[1]||'';
 const specSection=/\bid=["']espec["']/i.test(safe)?section.slice(0,section.indexOf('</table>')+8):section;
 const specs:{label:string;value:string}[]=[];for(const row of specSection.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){const cells=[...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>truperText(c[1]));if(cells.length===2&&cells.every(Boolean)&&!specs.some(s=>s.label===cells[0]&&s.value===cells[1])&&specs.length<38)specs.push({label:cells[0].slice(0,150),value:cells[1].slice(0,1000)});}
 const dimensions=specs.filter(s=>/dimensi[oó]n|di[aá]metro|altura|\balto\b|ancho|largo|fondo|medida|longitud|profundidad|espesor/i.test(s.label)&&!/empaque|caja|m[aá]ster|inner|pallet|corte|empotramiento/i.test(s.label)).map(s=>s.label+': '+s.value).join('\n').slice(0,2000);
 const installation=specs.filter(s=>/corte|empotramiento|instalaci[oó]n|montaje/i.test(s.label)).map(s=>s.label+': '+s.value).join('\n').slice(0,2000);
 const warrantySeals=truperWarrantySeals(safe,source);
 const warranty=specs.find(s=>/^garant[ií]a(?:\s|$)/i.test(s.label))?.value||[...new Set(warrantySeals.map(s=>s.label).filter(Boolean))].join(' / ');
 const brandName=safe.match(/BibliotecaMarcas\/svg\/([a-z0-9_-]+)\.svg/i)?.[1];const brand=brandName?brandName.replace(/[-_]+/g,' ').toUpperCase().slice(0,100):'';
 const names=[...safe.matchAll(/<(?:img|a)\b[^>]*\b(?:src|href|data-src|data-zoom-image)=["'][^"']*media\/import\/imagenes\/([^"'/?]+)\.(jpg|png|webp)["']/gi)].map(m=>({name:m[1],ext:m[2]}));
 const main=names.find(n=>n.name.toUpperCase()===key.toUpperCase()),drawing=['D','FC'].map(kind=>names.find(n=>n.name.toUpperCase().startsWith(key.toUpperCase()+'+'+kind)&&new RegExp('\\+'+kind+'\\d+$','i').test(n.name))).find(Boolean);
 const image=(n:typeof main)=>n?truperURL('https://www.truper.com/media/import/imagenes/'+n.name+'.'+n.ext,'image'):'';
 const drawingURLs=[...new Set(names.filter(n=>n.name.toUpperCase().startsWith(key.toUpperCase()+'+')&&/\+(?:D|FC)\d+$/i.test(n.name)).map(image))].slice(0,6);
 let pdfURL='';
 for(const link of safe.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)){
  try{const u=new URL(truperText(link[1]),source);if(u.protocol==='https:'&&['www.truper.com','truper.com'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname==='/ficha_tecnica_pdf/views/ficha-print.php'&&/^\d{1,12}$/.test(u.searchParams.get('id')||'')&&[...u.searchParams.keys()].length===1){pdfURL=u.href;break;}}catch{}
 }
 return {product:{code,description,key,brand,dimensions,installation,source:truperURL(source),specs,warranty,warrantySeals},imageURL:image(main),drawingURL:image(drawing),drawingURLs,pdfURL};
}
export function truperProductPage(value:string){try{const u=new URL(truperURL(value));return /^\/ficha_tecnica\/[A-Za-z0-9_%()-]+(?:\.html)?$/i.test(u.pathname)&&!/^\/ficha_tecnica\/search(?:\.html)?$/i.test(u.pathname);}catch{return false;}}
export function truperSearchLinks(html:string,code:string,base:string){
 const links:{url:string;score:number}[]=[];
 function add(raw:string,label:string,index:number,priority=0){try{const href=truperText(raw).replace(/^__DIR__\/(?:\.\.\/)+/,'https://www.truper.com/'),u=new URL(href,base);if(!truperProductPage(u.href))return;const explicit=u.searchParams.get('code')||u.searchParams.get('codigo');if(explicit&&explicit!==code)return;const nearby=html.slice(Math.max(0,index-250),index+label.length+750),score=explicit===code?100+priority:new RegExp('\\b'+code+'\\b').test(truperText(label))?80+priority:new RegExp('\\b'+code+'\\b').test(nearby)?60+priority:0;if(!links.some(l=>l.url===u.href))links.push({url:u.href,score});}catch{}}
 // The official search uses clickable table rows, not anchors, and extensionless ?codigo= URLs.
 for(const m of html.matchAll(/<tr\b[^>]*\bdata-href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/tr>/gi))add(m[1],m[2],m.index||0,20);
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))add(m[1],m[2],m.index||0);
 return links.sort((a,b)=>b.score-a.score).slice(0,3).map(l=>l.url);
}
class TruperTemporaryError extends Error { constructor(message:string,readonly retryAfter=0){super(message);} }
export function fetchTruperProduct(code:string,source?:string,linksOnly?:false):Promise<TruperResult>;
export function fetchTruperProduct(code:string,source:string,linksOnly:true):Promise<TruperCatalogResult>;
export async function fetchTruperProduct(code:string,source='',linksOnly=false):Promise<TruperResult|TruperCatalogResult>{
 if(!/^\d{4,8}$/.test(code))throw Error('Escribe un código numérico de Truper.');
 if(source){const u=new URL(source);if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port)throw Error('Solo se permiten fichas oficiales de Truper.');if(!truperProductPage(source))source='';}
 const deadline=Date.now()+25000;
 const signal=AbortSignal.timeout(25000);
 for(let attempt=0;;attempt++){
  try{return await lookup();}catch(e){
   if(!(e instanceof TruperTemporaryError))throw e;
   const delay=Math.max(500*(attempt+1),e.retryAfter);
   if(attempt>=2||signal.aborted||Date.now()+delay+1000>=deadline)throw e;
   await new Promise(resolve=>setTimeout(resolve,delay));
   signal.throwIfAborted();
  }
 }
 async function lookup():Promise<TruperResult|TruperCatalogResult>{
 const cookies=new Map<string,string>();
 async function request(url:string,init:RequestInit={},kind:'page'|'image'='page'){
  let target=truperURL(url,kind);
  for(let i=0;i<4;i++){
   let r:Response;
   try{r=await fetch(target,{...init,redirect:'manual',signal,headers:{Accept:kind==='image'?'image/jpeg,image/png,image/webp':'text/html',...(cookies.size?{Cookie:[...cookies.values()].join('; ')}:{}),...init.headers}});}
   catch(e){if(signal.aborted)throw signal.reason;if(e instanceof TypeError&&kind==='page'){console.warn('Truper lookup: network failure');throw new TruperTemporaryError('No se pudo conectar temporalmente con Truper. Intenta más tarde.');}throw e;}
   for(const cookie of r.headers.getSetCookie?.()||[]){
    const pair=cookie.split(';')[0],eq=pair.indexOf('=');
    if(eq>0){const name=pair.slice(0,eq).trim();if(/;\s*max-age=0(?:;|$)/i.test(cookie))cookies.delete(name);else cookies.set(name,pair);}
   }
   if(r.status>=300&&r.status<400){const location=r.headers.get('location');await r.body?.cancel();if(!location)throw Error('Truper devolvió una redirección incompleta.');target=truperURL(new URL(location,target).href,kind);if(r.status===301||r.status===302||r.status===303)init={};continue;}
   if(!r.ok){
    const retryHeader=r.headers.get('retry-after');
    const retryAfter=retryHeader===null?0:/^\d+$/.test(retryHeader.trim())?Number(retryHeader)*1000:Math.max(0,Date.parse(retryHeader)-Date.now());
    await r.body?.cancel().catch(()=>{});
    if(kind==='page')console.warn('Truper lookup: HTTP '+r.status+' '+(init.method==='POST'?'search':'page'));
    if(r.status===429)throw Error('Truper limitó temporalmente las consultas (HTTP 429). Espera antes de volver a buscar.');
    if(kind==='page'&&[408,419,500,502,503,504].includes(r.status))throw new TruperTemporaryError('Truper no está disponible temporalmente (HTTP '+r.status+'). Intenta más tarde.',Number.isFinite(retryAfter)?retryAfter:Infinity);
    throw Error('Truper no permitió consultar la ficha (HTTP '+r.status+'). Intenta más tarde o captura los datos manualmente.');
   }
   return {r,url:target};
  }
  throw Error('No se pudo abrir la ficha oficial.');
 }
 async function bytes(r:Response,max:number){if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();throw Error('La respuesta de Truper es demasiado grande.');}const reader=r.body?.getReader();if(!reader)throw Error('Truper devolvió una respuesta vacía.');const parts:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('La respuesta de Truper es demasiado grande.');}parts.push(value);}const out=new Uint8Array(size);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;}
 async function page(url:string,init?:RequestInit){const {r,url:final}=await request(url,init);if(!/text\/html/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('Pega el enlace de la ficha HTML de Truper; el PDF no se importa automáticamente.');}return {html:new TextDecoder().decode(await bytes(r,2000000)),url:final};}
 const entry=source?truperURL(source):'https://www.truper.com/ficha_tecnica/Taladro-3-8-12-V-brushless-bateria-2Ah-TRUPER-PRO?origen=pub';
 let doc=await page(entry),parsed:ReturnType<typeof parseTruperProduct>|null=null;
 const direct=!!source;
 if(direct){const linked=new URL(entry).searchParams.get('code')||new URL(entry).searchParams.get('codigo');if(linked&&linked!==code)throw Error('La liga indica el código '+linked+', pero el artículo tiene '+code+'. Corrige uno de los dos.');parsed=parseTruperProduct(doc.html,code,doc.url);}
 else try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
 if(!parsed){const token=doc.html.match(/<input\b(?=[^>]*\bname=["']_token["'])(?=[^>]*\bvalue=["']([^"']+)["'])[^>]*>/i)?.[1];if(!token)throw Error('No se pudo iniciar la búsqueda oficial. Pega el enlace HTML del código e intenta de nuevo.');const form=new URLSearchParams({buscador:code,_token:token});doc=await page('https://www.truper.com/ficha_tecnica/search',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Referer:doc.url},body:form.toString()});try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
  if(!parsed){const candidates=truperSearchLinks(doc.html,code,doc.url);for(const link of candidates){const candidate=await page(link);try{parsed=parseTruperProduct(candidate.html,code,candidate.url);break;}catch{}}if(!parsed)throw Error('La búsqueda no logró resolver una ficha para ese código. Esto no significa que no exista: pega su liga oficial para consultarla directamente.');}

 }
 const warnings:string[]=[];
 // The catalog image module uses the same exact-code resolver, but sends only
 // metadata + official image URLs, never image bytes through Supabase.
 if(linksOnly){if(!parsed.imageURL)warnings.push('La ficha no contiene una fotografía principal identificable.');return {...parsed,warnings};}
 async function image(url:string){if(!url)return '';try{const {r}=await request(url,{},'image'),b=await bytes(r,4000000);const mime=b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)?'image/png':new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP'?'image/webp':'';if(!mime)throw Error('No es una imagen compatible.');let binary='';for(let i=0;i<b.length;i+=32768)binary+=String.fromCharCode(...b.subarray(i,i+32768));return 'data:'+mime+';base64,'+btoa(binary);}catch{warnings.push('No se pudo descargar una imagen oficial. Puedes incorporarla manualmente.');return '';}}
 const imageDataUrl=await image(parsed.imageURL),drawingDataUrl=await image(parsed.drawingURL);
 if(!parsed.product.dimensions)warnings.push(drawingDataUrl?'Las medidas están en la imagen oficial adjunta; la tabla no las incluye en texto. Captura sus valores si los necesitas como datos editables.':'No se pudieron extraer medidas de la tabla. Revisa las imágenes y la ficha oficial antes de marcarlas como pendientes.');if(!parsed.product.installation)warnings.push('La ficha no publica una medida de corte identificable. No usar la medida exterior como perforación.');if(!imageDataUrl)warnings.push('Fotografía de producto pendiente.');if(!drawingDataUrl)warnings.push('Sin imagen de dimensiones disponible; se mostrará la ficha visual con los datos publicados.');
 return {product:parsed.product,imageDataUrl,drawingDataUrl,warnings};
}
}

// Shared by browser uploads and the standalone Edge Function.
export const EXHIBIT_IMAGE_LIMIT=10000000;
export class ExhibitImageError extends Error{constructor(message:string,public status=400){super(message);}}
export function decodeExhibitImage(dataUrl:string){
 if(typeof dataUrl!=='string')throw new ExhibitImageError('Selecciona una imagen JPG, PNG o WebP.');
 const header=dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/);if(!header)throw new ExhibitImageError('Selecciona una imagen JPG, PNG o WebP.');
 const encoded=dataUrl.slice(header[0].length);if(encoded.length>Math.ceil(EXHIBIT_IMAGE_LIMIT/3)*4)throw new ExhibitImageError('La imagen supera 10 MB.',413);
 let binary:string;try{binary=atob(encoded);}catch{throw new ExhibitImageError('No se pudo leer el contenido de la imagen.');}
 if(binary.length>EXHIBIT_IMAGE_LIMIT)throw new ExhibitImageError('La imagen supera 10 MB.',413);
 // Do not use Uint8Array.from(string, callback): it creates a large intermediate list.
 const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return {mime:header[1],bytes};
}
export function checkExhibitImage(mime:string,bytes:Uint8Array){
 if(bytes.length>EXHIBIT_IMAGE_LIMIT)throw new ExhibitImageError('La imagen supera 10 MB.',413);
 const good=mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):mime==='image/webp'&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';
 if(!good)throw new ExhibitImageError('El contenido no corresponde al formato de imagen.');
}
export function exhibitImageRequest(dataUrl:string,binary:boolean,original?:Blob):RequestInit{
 if(!binary)return {method:'POST',body:JSON.stringify({dataUrl})};
 if(original){if(original.size>EXHIBIT_IMAGE_LIMIT)throw new ExhibitImageError('La imagen supera 10 MB.',413);if(!/^image\/(jpeg|png|webp)$/.test(original.type))throw new ExhibitImageError('Selecciona una imagen JPG, PNG o WebP.');return {method:'POST',headers:{'Content-Type':original.type},body:original};}
 const {mime,bytes}=decodeExhibitImage(dataUrl);checkExhibitImage(mime,bytes);return {method:'POST',headers:{'Content-Type':mime},body:new Blob([bytes],{type:mime})};
}

function exhibitStoreIds(u:any):string[]{return Array.isArray(u?.app_metadata?.exhibit_store_ids)?[...new Set((u.app_metadata.exhibit_store_ids.filter(uuid) as string[]).map(v=>v.toLowerCase()))]:[];}
export function exhibitEditStoreIds(u:any):string[]{
 const allowed=u?.app_metadata?.exhibit_edit_store_ids;
 return Array.isArray(allowed)?exhibitStoreIds(u).filter(id=>allowed.some(value=>uuid(value)&&value.toLowerCase()===id)):[];
}
async function exhibitRoot(store:any){const folder=await liveFolder(store);return folder.path_display+'/exhibidores';}
async function ensureExhibitFolders(root:string){for(const path of [root,root+'/registros',root+'/imagenes']){try{await dbx('files/create_folder_v2',{path,autorename:false});}catch(e){if(!(e instanceof PortalError)||e.status!==409)throw e;const f=await dbx('files/get_metadata',{path});if(f['.tag']!=='folder')throw new PortalError(409,'Hay un archivo ocupando la carpeta de exhibidores.');}}}
const exhibitReadCache=new Map<string,{record:ExhibitRecord;size:number;until:number}>();let exhibitReadCacheBytes=0;
async function exhibitRead(root:string,id:string,listedMeta?:any){
 if(!uuid(id))throw new PortalError(404,'Exhibidor no disponible.');
 let meta:any;try{meta=listedMeta||await dbx('files/get_metadata',{path:root+'/registros/'+id+'.json'});}catch(e){if(e instanceof DropboxNotFound)throw new PortalError(404,'Exhibidor no disponible.');throw e;}
 if(meta['.tag']!=='file'||meta.size>800000||String(meta.path_lower)!==(root+'/registros/'+id+'.json').toLowerCase())throw new PortalError(404,'Exhibidor no disponible.');
 const cacheKey=root+'/'+id+':'+meta.rev;const cached=exhibitReadCache.get(cacheKey);if(cached&&Date.now()<cached.until)return structuredClone(cached.record);
 const response=await content('files/download',{path:meta.id});const bytes=await bounded(response,800000);let saved:any;try{saved=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new PortalError(502,'El archivo del exhibidor no se puede leer.');}
 const record={id,revision:meta.rev,updatedAt:meta.server_modified,data:validateExhibit(saved.data)} as ExhibitRecord;
 for(const [key,value]of exhibitReadCache){if(value.until<Date.now()||exhibitReadCacheBytes+bytes.length>8000000||exhibitReadCache.size>=64){exhibitReadCache.delete(key);exhibitReadCacheBytes-=value.size;}}
 if(exhibitReadCache.has(cacheKey)){exhibitReadCacheBytes-=exhibitReadCache.get(cacheKey)!.size;exhibitReadCache.delete(cacheKey);}
 exhibitReadCache.set(cacheKey,{record:structuredClone(record),size:bytes.length,until:Date.now()+300000});exhibitReadCacheBytes+=bytes.length;return record;
}
async function exhibitWrite(path:string,bytes:Uint8Array,revision?:string){
 const response=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{Authorization:'Bearer '+await dbxToken(),'Dropbox-API-Arg':headerJSON({path,mode:revision?{'.tag':'update',update:revision}:'add',autorename:false,mute:true,strict_conflict:true}),'Content-Type':'application/octet-stream'},body:bytes});
 if(response.status===409)throw new PortalError(409,'El exhibidor cambió en otra sesión. Vuelve a abrirlo antes de guardar.');
 if(!response.ok)throw new PortalError(response.status===429?429:502,'No se pudo guardar el exhibidor en Dropbox.');return await response.json();
}
const accessoryCode=(v:unknown)=>typeof v==='string'&&/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(v);
const accessoryAsset=(v:unknown)=>typeof v==='string'&&/^[a-f0-9-]{36}\.(?:pdf|jpg|png|webp)$/.test(v);
type AccessoryPermission='view'|'create'|'edit'|'delete';
function accessoryPermission(user:any,permission:AccessoryPermission){return modulePermission(user,'accessories',permission);}
function accessoryCanRead(user:any,data:any){return accessoryPermission(user,'view')||!explicitModule(user,'accessories')&&Array.isArray(data?.readers)&&data.readers.includes(user.id);}
const graphicSpecs:Record<string,[string,string,number,number]>={"Bombas Andrew BM-G": ["FichasTecnicasControlesBombasP", "PVC 3ml", 15, 9], "Gatos y torres": ["FichasGatosHidraulicos", "PVC 3ml", 14, 9], "Mallas Andrew": ["FichasTecnicasMayas", "PVC 3ml", 11, 16.5], "Desbozadoras": ["FichasTecnicasDesmalezadorasyD", "PVC 3ml", 17.5, 30], "fichas supermaq3": ["FichasTecnicasSupermaqDobles", "PVC 3ml", 14.5, 14.5], "fichas supermaq": ["FichasTecnicasSupermaq", "PVC 3ml", 9.5, 14.5], "Aspiradoras": ["FichasAspira", "PVC 3ml", 22, 15], "Lijadoras-cepillos": ["FichasLijaCepilloSierraInglete", "PVC 3ml", 20, 12], "PASILLOS": ["Indicadores de pasillo", "PVC 3ml", 30, 36], "Poliuretano": ["FichaPoliuretano", "PVC 3ml", 39, 7], "Sopladoras y cortadoras": ["FichaSopladora", "PVC 3ml", 29, 17.5], "Bombas sumergibles": ["FichasTecnicasBombasSumEhidro", "PVC 3ml", 10, 15], "Lonas Andrew": ["FichasTecnicasLonas", "PVC 3ml", 7.5, 30], "Inversores": ["FichasInversores", "PVC 3ml", 12, 12], "Tanques de gas": ["FichastecnicasTanquesGas", "Iman 1 ml", 15, 20], "mallas1-109x42.jpg": ["Mallas1", "Estireno 1 ml", 120, 42], "mallas2-119x67.jpg": ["Mallas2", "Estireno 1 ml", 120, 67], "calentadores-86.50x15.5.jpg": ["CalentadorAltoValor", "Estireno 1 ml", 80, 15.5], "horario.jpg": ["Horario", "Recorte de Vinil para vidrio 2 colores", 29, 29], "abierto.jpg": ["Abierto/Cerrado", "Estireno 1 ml impreso ambos lados", 28, 21], "cerrado.jpg": ["Abierto/Cerrado", "Estireno 1 ml impreso ambos lados", 28, 21], "metodosdepago.jpg": ["Metodosdepago", "Estireno 1 ml", 30, 40], "precaucion-supermaq.jpg": ["precaucion smaq", "PVC 3ml", 40.5, 5]};
type StoredGraphicSpec=[string,string,number|null,number|null,(number|null)?,string?,string?,string?];
async function commitGraphicSpecs(expected:string|null|undefined,next:Record<string,StoredGraphicSpec>,backup=false){
 const ok=await supa('/rest/v1/rpc/rh_commit_graphic_specs',{method:'POST',body:JSON.stringify({p_expected:expected??null,p_value:JSON.stringify(next),p_backup:backup})});
 if(ok!==true)throw new PortalError(409,'Las especificaciones cambiaron. Actualiza y vuelve a revisar antes de guardar.');
}
const graphicExt=/\.(jpe?g|png|psd|pdf)$/i;
function graphicRoot(){return config().root.replace(/\/[^/]+$/,'')+'/Gráficos';}
function canManageGraphics(user:any){return user.app_metadata?.role==='admin'||!portalViewer(user)&&user.app_metadata?.graphics_manage===true;}
function requireGraphicManager(user:any){if(!canManageGraphics(user))throw new PortalError(403,'No tienes permiso para administrar gráficos.');}
function graphicAccess(user:any){return moduleEnabled(user,'graphics')&&(portalViewer(user)||canManageGraphics(user)||(user.app_metadata?.graphics_access??String(env.RH_GRAPHICS_READERS||'').split(',').some(id=>id.trim()===user.id))===true);}
function graphicFile(e:any){return e?.['.tag']==='file'&&typeof e.name==='string'&&graphicExt.test(e.name)&&typeof e.path_lower==='string'&&e.path_lower.startsWith(graphicRoot().toLowerCase()+'/')&&!e.path_lower.split('/').includes('guías de impresión');}
function graphicPrintQuantity(spec:unknown){const q=Array.isArray(spec)?spec[4]:null;return typeof q==='number'&&Number.isSafeInteger(q)&&q>0?q:0;}
function graphicVisible(user:any,spec:unknown){return user.app_metadata?.role==='admin'||graphicPrintQuantity(spec)>0;}
async function requireVisibleGraphic(user:any,file:any,enabledOnly=false){
 if(!graphicFile(file))throw new PortalError(404,'Gráfico no disponible.');
 if(user.app_metadata?.role==='admin'&&!enabledOnly)return;
 const overrides=JSON.parse(await setting('graphics:specs')||'{}');
 if(!graphicVisible(user,overrides[file.id]))throw new PortalError(404,'Gráfico no disponible.');
 if(enabledOnly&&graphicPrintQuantity(overrides[file.id])===0)throw new PortalError(409,'El gráfico ya no está habilitado para imprimir. Actualiza la lista y vuelve a descargar.');
}
function graphicFolder(e:any){return e.path_display.slice(graphicRoot().length+1).split('/').slice(0,-1).join('/');}
function graphicFolderKeys(folder:string){
 const parts=folder.split('/');
 return parts.map((_,i)=>'folder:'+parts.slice(0,i+1).join('/'));
}
async function recordGraphicMetadata(operation:'upload'|'edit'|'download',keys:string[]){
 return await supa('/rest/v1/rpc/rh_record_graphic_metadata',{
  method:'POST',body:JSON.stringify({p_keys:[...new Set(keys)],p_operation:operation})
 });
}
const graphicDownloadKey=(id:string,revision:string)=>'download:'+id+':'+revision;
async function graphicFolderSnapshot(folder:unknown){
 if(typeof folder!=='string'||!folder||folder.length>1000||folder.split('/').some(part=>!part||part==='.'||part==='..'||part.toLowerCase()==='guías de impresión'||/[\\\u0000-\u001f]/.test(part)))throw new PortalError(400,'Carpeta no válida.');
 const path=graphicRoot()+'/'+folder,meta=await dbx('files/get_metadata',{path});
 if(meta['.tag']!=='folder'||meta.path_lower!==path.toLowerCase())throw new PortalError(404,'Carpeta no disponible.');
 const entries:any[]=[];let page=await dbx('files/list_folder',{path:meta.id,recursive:true,limit:500});
 for(;;){entries.push(...page.entries);if(!page.has_more)break;page=await dbx('files/list_folder/continue',{cursor:page.cursor});}
 const fingerprint=await digest(JSON.stringify(entries.map(e=>[e.id,e.path_lower,e.rev??'',e['.tag']]).sort((a,b)=>String(a[1]).localeCompare(String(b[1])))));
 return {meta,entries,fingerprint,files:entries.filter(e=>e['.tag']==='file').length,folders:entries.filter(e=>e['.tag']==='folder').length};
}
function validateGraphicDelivery(data:any){
 const str=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
 if(!data||!str(data.name,220)||!data.name.trim()||!str(data.folder,240)||!str(data.origin,240)||
  !str(data.family,300)||!str(data.sourceStatus,120)||!str(data.path,1000)||(data.notes!==undefined&&!str(data.notes,2000))||
  !Array.isArray(data.articles)||data.articles.length>200||
  data.articles.some((a:any)=>!a||!str(a.description,350)||!str(a.key,100)||!str(a.code,32)||
   !str(a.status,150)||!str(a.evidence,180)||!str(a.source,950)||!(a.description.trim()||a.key.trim()||a.code.trim())))throw new PortalError(400,'Revisa los datos de la fila y sus artículos.');
 return {name:data.name.trim(),folder:data.folder.trim(),origin:data.origin.trim(),family:data.family.trim(),sourceStatus:data.sourceStatus,path:data.path,notes:data.notes?.trim()??'',
  articles:data.articles.map((a:any)=>({description:a.description.trim(),key:a.key.trim(),code:a.code.trim(),status:a.status,evidence:a.evidence,source:a.source}))};
}

async function graphicDeliveryRoutes(r:Request,p:string[],user:any){
 const store=await requireStore(p[2],user);
 const table='/rest/v1/rh_graphic_deliveries';
 const scoped=table+'?store_id=eq.'+store.id;
 const fields='id,data,delivered_at,delivered_by,revision';
 if(p.length===3&&r.method==='GET'){
  const rows=[];
  for(let offset=0;;offset+=500){
   const page=await supa(scoped+'&select='+fields+'&order=position.asc,id.asc&limit=500&offset='+offset);
   rows.push(...page);
   if(page.length<500)break;
  }
  return json({rows});
 }
 if(!canManageGraphics(user))throw new PortalError(403,'No tienes permiso para editar entregas de gráficos.');
 if(p.length===4&&p[3]==='replace'&&r.method==='POST'){
  const body=await bodyJSON(r,3000000);
  if(!Array.isArray(body?.rows)||!body.rows.length||body.rows.length>4000||
     !Array.isArray(body.expected)||body.expected.length>10000||!body.expected.every(uuid)||
     body.rows.some((x:any)=>!x||(x.id!=null&&!uuid(x.id))))throw new PortalError(400,'La lista de reemplazo no es válida.');
  const ids=body.rows.flatMap((x:any)=>x.id?[x.id]:[]);
  if(new Set(ids).size!==ids.length)throw new PortalError(400,'Hay identificadores de gráfico duplicados.');
  const incoming=body.rows.map((x:any)=>({id:x.id??null,data:validateGraphicDelivery(x.data)}));
  const count=await supa('/rest/v1/rpc/rh_replace_graphic_deliveries',{method:'POST',body:JSON.stringify({p_store:store.id,p_expected:body.expected,p_rows:incoming})});
  if(count===-1)throw new PortalError(409,'La lista cambió. Actualízala y revisa el archivo antes de reemplazar.');
  return json({count});
 }
 const create=p.length===3&&r.method==='POST';
 const change=p.length===4&&uuid(p[3])&&['PATCH','DELETE'].includes(r.method);
 if(!create&&!change)throw new PortalError(404,'Acción no disponible.');
 const body=await bodyJSON(r,65536);
 if(!body||typeof body!=='object'||Array.isArray(body))throw new PortalError(400,'Solicitud no válida.');
 const revision=body?.revision;
 if(change&&!uuid(revision))throw new PortalError(400,'Actualiza la fila antes de cambiarla.');
 const rowPath=scoped+'&id=eq.'+p[3]+'&revision=eq.'+revision;
 let patch:Record<string,unknown>={};
 if(r.method!=='DELETE'&&(create||body.data!==undefined)){
  patch.data=validateGraphicDelivery(body.data);
 }
 if(r.method!=='DELETE'&&body.delivered!==undefined){
  if(typeof body.delivered!=='boolean')throw new PortalError(400,'El estado de entrega no es válido.');
  patch.delivered_at=body.delivered?new Date().toISOString():null;
  patch.delivered_by=body.delivered?safeUser(user).username:null;
 }
 if(r.method!=='DELETE'&&!Object.keys(patch).length)throw new PortalError(400,'No hay cambios que guardar.');
 const rows=await supa(create?table+'?select='+fields:rowPath+'&select='+fields,{
  method:r.method,headers:{Prefer:'return=representation'},
  ...(r.method==='DELETE'?{}:{body:JSON.stringify(create?{...patch,store_id:store.id}:{...patch,revision:crypto.randomUUID()})})
 });
 if(!rows.length)throw new PortalError(409,'Esta fila cambió. Actualiza la lista e intenta de nuevo.');
 return json({row:rows[0]},create?201:200);
}

const graphicImage=/\.(jpe?g|png)$/i;
async function dropboxDelivery(path:string,revision?:string){
 const result=await dbx('files/get_temporary_link',{path});
 if(revision!==undefined&&result.metadata?.rev!==revision)throw new PortalError(409,'El archivo cambió. Actualiza la página e intenta de nuevo.');
 const url=new URL(result.link);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.dropboxusercontent.com'))throw new PortalError(502,'Dropbox no devolvió un enlace válido.');
 return url.href;
}
async function graphicPreview(file:any,detail:boolean){
 if(!graphicImage.test(file.name)||file.size>20_000_000)return null;
 const size=detail?'w640h480':'w256h256';
 const directory=graphicRoot().replace(/\/[^/]+$/,'')+'/_vistas_previas';
 const revision=String(file.rev);
 const target=directory+'/'+await digest(JSON.stringify([file.id,revision,size]))+'.jpg';
 try{return await dropboxDelivery(target);}catch(e){if(!(e instanceof DropboxNotFound))throw e;}
 const args={resource:{'.tag':'path',path:file.path_display||file.path_lower},format:{'.tag':'jpeg'},size:{'.tag':size}};
 const thumb=await fetch('https://content.dropboxapi.com/2/files/get_thumbnail_v2',{
  method:'POST',headers:{Authorization:'Bearer '+await dbxToken(),'Dropbox-API-Arg':headerJSON(args)}
 });
 if(!thumb.ok){
  const issue=await thumb.json().catch(()=>null);
  console.warn('Dropbox thumbnail',thumb.status,issue?.error_summary?.split('/').slice(0,3).join('/'));
  throw new PortalError(thumb.status===429?429:502,'Dropbox no pudo generar la miniatura ('+thumb.status+').');
 }
 const result=JSON.parse(thumb.headers.get('Dropbox-API-Result')||'null');
 if(result?.file_metadata?.id!==file.id||result.file_metadata.rev!==revision){await thumb.body?.cancel();throw new PortalError(409,'El gráfico cambió. Actualiza la página e intenta de nuevo.');}
 const bytes=await thumb.arrayBuffer();
 try{await dbx('files/get_metadata',{path:directory});}catch(e){
  if(!(e instanceof DropboxNotFound))throw e;
  try{await dbx('files/create_folder_v2',{path:directory,autorename:false});}
  catch(createError){if(!(createError instanceof PortalError)||createError.status!==409)throw createError;}
 }
 await content('files/upload',{path:target,mode:{'.tag':'overwrite'},mute:true},bytes);
 return await dropboxDelivery(target);
}
const graphicPricePrefix='graphics:price:';
function parseGraphicPrice(value:unknown){try{const p=JSON.parse(String(value));return p&&typeof p.amount==='number'&&Number.isFinite(p.amount)&&p.amount>=0&&typeof p.source==='string'?{amount:p.amount,source:p.source}:null;}catch{return null;}}
async function graphicsRoutes(r:Request,p:string[],user:any){
 if(r.method==='GET'&&p.length===2&&p[1]==='access')return json({allowed:graphicAccess(user),manage:canManageGraphics(user)});
 if(!graphicAccess(user))throw new PortalError(403,'No tienes acceso a Gráficos.');
 if(['original','link','download'].includes(p[1])||p[1]==='delivery'&&!new URL(r.url).searchParams.has('preview'))requireDownload(user,'graphics');
 if(r.method==='PATCH'&&p.length===2&&p[1]==='price'){
  if(user.app_metadata?.role!=='admin')throw new PortalError(403,'Solo administradores pueden modificar precios.');
  const {id,amount}=await bodyJSON(r,2048);
  if(typeof id!=='string'||!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(400,'Gráfico no válido.');
  if(amount!==null&&(typeof amount!=='number'||!Number.isFinite(amount)||amount<0||amount>1000000||Math.abs(amount*100-Math.round(amount*100))>0.000001))throw new PortalError(400,'Precio unitario no válido.');
  const file=await dbx('files/get_metadata',{path:id});await requireVisibleGraphic(user,file);
  const price=amount===null?null:{amount,source:'Captura manual'};
  await setting(graphicPricePrefix+id,JSON.stringify(price));return json({unitPrice:price});
 }
 if(r.method==='POST'&&p.length===2&&(p[1]==='preview'||p[1]==='delivery')){
  const {id,revision,detail,enabledOnly}=await bodyJSON(r,2048);
  if(typeof id!=='string'||!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(404,'Gráfico no disponible.');
  const file=await dbx('files/get_metadata',{path:id});
  await requireVisibleGraphic(user,file,p[1]==='delivery'&&enabledOnly===true);
  if(p[1]==='delivery'&&new URL(r.url).searchParams.has('preview')&&!/\.pdf$/i.test(file.name))requireDownload(user,'graphics');
  if(revision!==undefined&&revision!==file.rev)throw new PortalError(409,'El gráfico cambió. Actualiza la página para consultar la nueva versión.');
  return json({url:p[1]==='preview'?await graphicPreview(file,detail===true):await dropboxDelivery(id,file.rev)});
 }
 if(p[1]==='deliveries')return await graphicDeliveryRoutes(r,p,user);
 if(r.method==='POST'&&p.length===2&&p[1]==='folders'){
  requireGraphicManager(user);
  const {name:input}=await bodyJSON(r,2048);
  const name=typeof input==='string'?input.trim().normalize('NFC'):'';
  if(!name||name.length>100||/[<>:"/\\|?*\u0000-\u001f]/.test(name)||name.endsWith('.')||name.toLowerCase()==='guías de impresión'){
   throw new PortalError(400,'Escribe un nombre de carpeta válido, sin diagonales ni caracteres especiales de ruta.');
  }
  const root=graphicRoot();
  const path=root+'/'+name;
  let folder;
  try{
   folder={...(await dbx('files/create_folder_v2',{path,autorename:false})).metadata,'.tag':'folder'};
  }catch(error){
   if(!(error instanceof PortalError)||error.status!==409)throw error;
   folder=await dbx('files/get_metadata',{path});
  }
  if(folder['.tag']!=='folder'||typeof folder.path_display!=='string'||folder.path_display.toLowerCase()!==path.toLowerCase()){
   throw new PortalError(409,'Ya existe un archivo con ese nombre o Dropbox no confirmó la carpeta.');
  }
  return json({folder:folder.path_display.slice(root.length+1)});
 }
 if(p.length===2&&p[1]==='folder'&&(r.method==='POST'||r.method==='DELETE')){
  if(user.app_metadata?.role!=='admin')throw new PortalError(403,'Solo administradores pueden eliminar carpetas.');
  const b=await bodyJSON(r,8192);
  if(r.method==='POST'){
   const snapshot=await graphicFolderSnapshot(b.folder);
   const ticket=await seal('graphics-folder-delete',{uid:user.id,folder:b.folder,id:snapshot.meta.id,fingerprint:snapshot.fingerprint,expires:Date.now()+300000});
   return json({ticket,folder:b.folder,files:snapshot.files,folders:snapshot.folders});
  }
  if(typeof b.ticket!=='string')throw new PortalError(400,'Revisa la carpeta antes de eliminarla.');
  const t=await unseal('graphics-folder-delete',b.ticket);
  if(t.uid!==user.id||b.confirm_folder!==t.folder)throw new PortalError(400,'Confirma el nombre completo de la carpeta.');
  const snapshot=await graphicFolderSnapshot(t.folder);
  if(snapshot.meta.id!==t.id||snapshot.fingerprint!==t.fingerprint)throw new PortalError(409,'La carpeta cambió. Revisa de nuevo su contenido antes de eliminarla.');
  if(typeof b.backup!=='boolean')throw new PortalError(400,'Elige si deseas resguardar la carpeta antes de eliminarla.');
  if(b.backup){
   const backupRoot=graphicRoot().replace(/\/[^/]+$/,'')+'/RespaldoGraficos';
   try{await dbx('files/create_folder_v2',{path:backupRoot,autorename:false});}catch(e){
    if(!(e instanceof PortalError)||e.status!==409)throw e;
    const existing=await dbx('files/get_metadata',{path:backupRoot});if(existing['.tag']!=='folder')throw new PortalError(409,'RespaldoGraficos está ocupado por un archivo. No se eliminó la carpeta.');
   }
   const leaf=String(t.folder).split('/').at(-1)!.slice(0,120),target=backupRoot+'/'+leaf+' - '+new Date().toISOString().replace(/[:.]/g,'-')+' - '+crypto.randomUUID();
   // Archive the complete folder atomically; never delete the source if archiving fails.
   const moved=await dbx('files/move_v2',{from_path:snapshot.meta.id,to_path:target,autorename:false,allow_shared_folder:false,allow_ownership_transfer:false});
   if(moved.metadata?.id!==snapshot.meta.id||moved.metadata?.path_lower!==target.toLowerCase())throw new PortalError(502,'No se pudo confirmar el resguardo. Actualiza el catálogo y revisa RespaldoGraficos antes de reintentar.');
   await recordGraphicMetadata('edit',graphicFolderKeys(t.folder));
   return json({ok:true,folder:t.folder,files:snapshot.files,backup_path:moved.metadata.path_display});
  }
  await dbx('files/delete_v2',{path:snapshot.meta.id});
  await recordGraphicMetadata('edit',graphicFolderKeys(t.folder));
  return json({ok:true,folder:t.folder,files:snapshot.files,backup_path:null});
 }
 if(r.method==='PATCH'&&p.length===2&&p[1]==='group'){
  requireGraphicManager(user);
  const {group,label,id}=await bodyJSON(r,4096);
  if(typeof group!=='string'||group.length>1024)throw new PortalError(400,'Familia no válida.');
  if(id!==undefined){
   const file=typeof id==='string'&&/^id:[A-Za-z0-9_-]+$/.test(id)?await dbx('files/get_metadata',{path:id}):null;
   await requireVisibleGraphic(user,file);
   const assignments=JSON.parse(await setting('graphics:assignments')||'{}');
   const folder=graphicFolder(file);
   await setting('graphics:assignments',JSON.stringify({...assignments,[id]:group}));
   await recordGraphicMetadata('edit',[id,...graphicFolderKeys(folder),'folder:'+(assignments[id]??folder),'folder:'+group]);
   return json({group});
  }
  if(typeof label!=='string'||!label.trim()||label.length>100)throw new PortalError(400,'Escribe un nombre de familia válido.');
  const names=JSON.parse(await setting('graphics:groups')||'{}');
  await setting('graphics:groups',JSON.stringify({...names,[group]:label.trim()}));
  await recordGraphicMetadata('edit',['folder:'+group]);
  return json({label:label.trim()});
 }
 if(r.method==='DELETE'&&p.length===2){
  requireGraphicManager(user);const b=await bodyJSON(r,2048);const id=decodeURIComponent(p[1]);
  if(!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(404,'Gráfico no disponible.');
  const file=await dbx('files/get_metadata',{path:id});await requireVisibleGraphic(user,file);
  if(b.confirm_filename!==file.name||typeof b.revision!=='string'||b.revision!==file.rev)throw new PortalError(409,'El gráfico cambió. Actualiza antes de eliminarlo.');
  const assignments=JSON.parse(await setting('graphics:assignments')||'{}'),folder=graphicFolder(file);
  await dbx('files/delete_v2',{path:file.id,parent_rev:file.rev});
  await recordGraphicMetadata('edit',[...graphicFolderKeys(folder),'folder:'+(assignments[id]??folder)]);
  return json({ok:true});
 }
 if(p[1]==='upload'&&r.method==='POST'){
  requireGraphicManager(user);
  if(p[2]==='start'){
   const b=await bodyJSON(r,4096),size=Number(b.size);let filename=String(b.filename||'').normalize('NFC'),folder=String(b.folder||'').normalize('NFC'),replaceId:string|undefined,replaceRevision:string|undefined;
   if(!Number.isSafeInteger(size)||size<=0||size>500*1024*1024)throw new PortalError(413,'Selecciona un original de hasta 500 MB.');
   if(b.replace_id){
    const file=await dbx('files/get_metadata',{path:String(b.replace_id)});await requireVisibleGraphic(user,file);
    if(typeof b.revision!=='string'||b.revision!==file.rev)throw new PortalError(409,'El gráfico cambió. Actualiza antes de reemplazarlo.');
    if(filename.split('.').at(-1)?.toLowerCase().replace('jpeg','jpg')!==file.name.split('.').at(-1)?.toLowerCase().replace('jpeg','jpg'))throw new PortalError(400,'El reemplazo debe conservar el formato del original.');
    filename=file.name;folder=file.path_display.slice(graphicRoot().length+1).split('/').slice(0,-1).join('/');replaceId=file.id;replaceRevision=file.rev;
   }
   if(!filename||filename.length>180||/[\/\\\u0000-\u001f]/.test(filename)||!graphicExt.test(filename))throw new PortalError(400,'Usa un archivo JPG, PNG, PSD o PDF con un nombre válido.');
   if(!folder||folder.length>1000||folder.split('/').some((part:string)=>!part||part==='.'||part==='..'||part.toLowerCase()==='guías de impresión'||/[\\\u0000-\u001f]/.test(part)))throw new PortalError(400,'Selecciona una carpeta válida para el gráfico.');
   const parent=await dbx('files/get_metadata',{path:graphicRoot()+'/'+folder});if(parent['.tag']!=='folder'||String(parent.path_lower)!==(graphicRoot()+'/'+folder).toLowerCase())throw new PortalError(404,'La carpeta ya no está disponible.');
   const response=await content('files/upload_session/start',{close:false},new Uint8Array()),session=await response.json();
   const ticket=await seal('graphics-upload',{uid:user.id,sid:session.session_id,path:parent.path_display+'/'+filename,folder,size,replaceId,replaceRevision,expires:Date.now()+3600000});return json({ticket});
  }
  if(p[2]==='chunk'||p[2]==='finish'){
   const ticket=r.headers.get('X-Upload-Ticket');if(!ticket)throw new PortalError(400,'Falta la sesión de subida.');const t=await unseal('graphics-upload',ticket);
   if(t.uid!==user.id)throw new PortalError(403,'La subida pertenece a otra cuenta.');
   const offset=Number(r.headers.get('X-Upload-Offset'));if(!Number.isSafeInteger(offset)||offset<0||offset>t.size)throw new PortalError(400,'Posición de subida no válida.');
   if(!String(t.path).startsWith(graphicRoot()+'/'))throw new PortalError(403,'El destino de gráficos cambió. Inicia otra vez la subida.');
   const bytes=await bounded(r,4*1024*1024);if(offset+bytes.length>t.size)throw new PortalError(413,'El archivo supera el tamaño indicado.');
   if(offset===0&&bytes.length){
    const ext=String(t.path).split('.').at(-1)!.toLowerCase();const head=new TextDecoder().decode(bytes.slice(0,8));
    const valid=ext==='pdf'?head.startsWith('%PDF-'):ext==='psd'?head.startsWith('8BPS'):ext==='png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(!valid)throw new PortalError(400,'El contenido no corresponde al formato del archivo.');
   }
   if(p[2]==='chunk'){if(!bytes.length)throw new PortalError(400,'Bloque vacío.');await content('files/upload_session/append_v2',{cursor:{session_id:t.sid,offset},close:false},bytes);return json({ok:true});}
   if(bytes.length||offset!==t.size)throw new PortalError(400,'La subida todavía no está completa.');
   const parentPath=String(t.path).slice(0,String(t.path).lastIndexOf('/'));const parent=await dbx('files/get_metadata',{path:parentPath});if(parent['.tag']!=='folder'||parent.path_lower!==parentPath.toLowerCase())throw new PortalError(409,'La carpeta cambió durante la subida.');
   if(t.replaceId){const current=await dbx('files/get_metadata',{path:t.replaceId});await requireVisibleGraphic(user,current);if(current.rev!==t.replaceRevision||current.path_lower!==String(t.path).toLowerCase())throw new PortalError(409,'Otro usuario modificó el gráfico. Actualiza antes de reemplazarlo.');}
   const response=await content('files/upload_session/finish',{cursor:{session_id:t.sid,offset},commit:{path:t.path,mode:t.replaceRevision?{'.tag':'update',update:t.replaceRevision}:'add',autorename:false,mute:false,strict_conflict:true}},bytes),file=await response.json();
   const rows=await recordGraphicMetadata(t.replaceRevision?'edit':'upload',[file.id,...graphicFolderKeys(t.folder)]);
   const history=rows.find((row:any)=>row.key===file.id);
   return json({graphic:{id:file.id,name:file.name,folder:t.folder,group:t.folder,size:file.size,revision:file.rev,uploadedAt:history?.uploaded_at,editedAt:history?.edited_at,modifiedAt:file.server_modified,downloads:0}});
  }
  throw new PortalError(404,'Operación de subida no válida.');
 }
 const rawSpecs=(r.method==='PATCH'||p.length===1)?await setting('graphics:specs'):null;
 const overrides:Record<string,StoredGraphicSpec>=rawSpecs?JSON.parse(rawSpecs):{};
 if(r.method==='PATCH'&&p.length===2&&(p[1]==='import'||p[1]==='reset-quantities')){
  if(user.app_metadata?.role!=='admin')throw new PortalError(403,'Solo administradores pueden realizar cambios masivos.');
  const b=await bodyJSON(r,1500000),next={...overrides};
  if(p[1]==='reset-quantities'){
   if(b.confirm!==true)throw new PortalError(400,'Confirma el reinicio de cantidades.');
   let changed=0;
   for(const [id,s] of Object.entries(overrides)){if(s[4]!==0){const copy=[...s] as StoredGraphicSpec;copy[4]=0;next[id]=copy;changed++;}}
   if(changed)await commitGraphicSpecs(rawSpecs,next,true);
   return json({ok:true,changed});
  }
  if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>1000)throw new PortalError(400,'Importa de 1 a 1000 gráficos.');
  const sourceLines=b.sourceLines;
  if(!Array.isArray(sourceLines)||!sourceLines.length||sourceLines.length>1000||sourceLines.some((line:any)=>!Number.isSafeInteger(line)||line<2)||new Set(sourceLines).size!==sourceLines.length)throw new PortalError(400,'Actualiza la página y vuelve a cargar todo el Excel. No se permiten importaciones parciales.');
  const included=b.rows.flatMap((row:any)=>Array.isArray(row?.lines)&&row.lines.length?row.lines:[null]);
  if(included.length!==sourceLines.length||new Set(included).size!==included.length||included.some((line:any)=>!sourceLines.includes(line)))throw new PortalError(400,'Hay filas sin resolver. No se guardó ningún cambio.');
  const files=new Map<string,any>();let page=await dbx('files/list_folder',{path:graphicRoot(),recursive:true,limit:500});
  for(;;){for(const e of page.entries.filter(graphicFile))files.set(e.id,e);if(!page.has_more)break;page=await dbx('files/list_folder/continue',{cursor:page.cursor});}
  const seen=new Set<string>(),keys:string[]=[];
  for(const row of b.rows){
   const e=files.get(row?.id),spec=row?.spec;
   if(!e||seen.has(row.id))throw new PortalError(400,'Hay gráficos duplicados o no disponibles.');
   seen.add(row.id);
   if(e.rev!==row.revision||JSON.stringify(overrides[row.id]??null)!==JSON.stringify(row.expected??null))throw new PortalError(409,'Cambió un gráfico desde la vista previa. Actualiza e importa de nuevo.');
   if(!Array.isArray(spec)||spec.length!==8||typeof spec[0]!=='string'||!spec[0].trim()||spec[0].length>160||typeof spec[1]!=='string'||spec[1].length>160||![spec[2],spec[3]].every(v=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>0)||!Number.isSafeInteger(spec[4])||spec[4]<0||spec[4]>10000||typeof spec[5]!=='string'||spec[5].length>1000||typeof spec[6]!=='string'||spec[6].length>2000||typeof spec[7]!=='string'||spec[7].length>80)throw new PortalError(400,'Hay especificaciones o cantidades no válidas.');
   const previous=overrides[row.id];
   const reverse=/(?:^|\n)\[retailhub:reverso=(id:[A-Za-z0-9_-]+|none)\]$/;
   if((spec[5].match(reverse)?.[1]??null)!==(previous?.[5]?.match(reverse)?.[1]??null))throw new PortalError(400,'La importación no puede cambiar el reverso de un gráfico.');
   next[row.id]=spec;keys.push(row.id,...graphicFolderKeys(graphicFolder(e)));
  }
  await commitGraphicSpecs(rawSpecs,next,true);
  // Specification changes are saved atomically; metadata is ancillary.
  try{await recordGraphicMetadata('edit',keys);}catch(error){console.error('graphic import metadata',error);}
  return json({ok:true,changed:seen.size});
 }
 if(r.method==='PATCH'&&p.length===2&&p[1]==='spec'){
  requireGraphicManager(user);
  const {id,name,material,width,height,quantity,notes}=await bodyJSON(r,4096);
  if(typeof id!=='string'||!/^id:[A-Za-z0-9_-]+$/.test(id)||typeof name!=='string'||!name.trim()||name.length>160||typeof material!=='string'||!material.trim()||material.length>160||typeof width!=='number'||!Number.isFinite(width)||width<=0||typeof height!=='number'||!Number.isFinite(height)||height<=0)throw new PortalError(400,'Completa nombre, material y medidas positivas.');
  const e=await dbx('files/get_metadata',{path:id});
  if(!graphicFile(e)||!graphicVisible(user,overrides[id]))throw new PortalError(404,'Gráfico no disponible.');
  if(quantity!==undefined&&quantity!==null&&(!Number.isSafeInteger(quantity)||quantity<0||quantity>10000))throw new PortalError(400,'Indica una cantidad entera de 0 a 10000 piezas.');
  if(notes!==undefined&&(typeof notes!=='string'||notes.length>1000))throw new PortalError(400,'Usa indicaciones de hasta 1000 caracteres.');
  const previous=overrides[id];
  const spec:StoredGraphicSpec=[name.trim(),material.trim(),width,height,quantity===undefined?graphicPrintQuantity(previous):quantity??0,notes===undefined?(previous?.[5]||''):notes.trim()];
  if(previous?.[6]!==undefined)spec[6]=previous[6];if(previous?.[7]!==undefined)spec[7]=previous[7];
  await commitGraphicSpecs(rawSpecs,{...overrides,[id]:spec});
  const rows=await recordGraphicMetadata('edit',[id,...graphicFolderKeys(graphicFolder(e))]);
  return json({spec,editedAt:rows.find((row:any)=>row.key===id)?.edited_at});
 }
 if(r.method==='GET'&&p.length===1){
  const graphics=[],folders:string[]=[];
  const prices=new Map<string,{amount:number;source:string}|null>();
  if(user.app_metadata?.role==='admin'){
   for(let offset=0;;offset+=500){
    const priceRows=await supa('/rest/v1/rh_settings?select=key,value&key=like.graphics%3Aprice%3A*&order=key.asc&limit=500&offset='+offset);
    for(const row of priceRows)prices.set(row.key.slice(graphicPricePrefix.length),parseGraphicPrice(row.value));
    if(priceRows.length<500)break;
   }
  }
  const history=new Map<string,any>(),folderDates:Record<string,string>=Object.create(null);
  for(let offset=0;;offset+=500){
   const rows=await supa('/rest/v1/rh_graphic_metadata?select=key,uploaded_at,edited_at,downloads&order=key.asc&limit=500&offset='+offset);
   for(const row of rows){
    if(row.key.startsWith('folder:'))folderDates[row.key.slice(7)]=row.edited_at;
    else history.set(row.key,row);
   }
   if(rows.length<500)break;
  }
  const [labels,assignments]=await Promise.all([setting('graphics:groups'),setting('graphics:assignments')]).then(v=>v.map(x=>JSON.parse(x||'{}')));
  let l=await dbx('files/list_folder',{path:graphicRoot(),recursive:true,limit:500});
  for(;;){
   for(const e of l.entries)if(e['.tag']==='folder'&&String(e.path_lower).startsWith(graphicRoot().toLowerCase()+'/')&&!String(e.path_lower).split('/').includes('guías de impresión'))folders.push(e.path_display.slice(graphicRoot().length+1));
   for(const e of l.entries.filter(graphicFile)){
    const folder=e.path_display.slice(graphicRoot().length+1).split('/').slice(0,-1).join('/');
    const spec=overrides[e.id]||graphicSpecs[e.name.toLowerCase()]||Object.entries(graphicSpecs).find(([k])=>folder.toLowerCase().startsWith(k.toLowerCase()))?.[1];
    if(!graphicVisible(user,overrides[e.id]))continue;
    const stamp=history.get(e.id);
    const downloads=history.get(graphicDownloadKey(e.id,e.rev))?.downloads??0;
    graphics.push({id:e.id,name:e.name,folder,size:e.size,revision:e.rev,spec,...(user.app_metadata?.role==='admin'?{override:overrides[e.id]??null,unitPrice:prices.get(e.id)??null}:{}),group:assignments[e.id]??folder,uploadedAt:stamp?.uploaded_at,editedAt:stamp?.edited_at,modifiedAt:e.server_modified,downloads});
   }
   if(!l.has_more)break;
   l=await dbx('files/list_folder/continue',{cursor:l.cursor});
  }
  if(user.app_metadata?.role!=='admin'){
   const visibleFolders=new Set<string>(),visibleGroups=new Set<string>();
   for(const graphic of graphics){
    const parts=graphic.folder.split('/');
    parts.forEach((_,i)=>visibleFolders.add(parts.slice(0,i+1).join('/')));
    visibleGroups.add(graphic.group);
   }
   const visibleKeys=new Set([...visibleFolders,...visibleGroups]);
   return json({graphics,labels:Object.fromEntries(Object.entries(labels).filter(([k])=>visibleKeys.has(k))),folders:folders.filter(f=>visibleFolders.has(f)),folderDates:Object.fromEntries(Object.entries(folderDates).filter(([k])=>visibleKeys.has(k)))});
  }
  return json({graphics,labels,folders,folderDates});
 }
 if(r.method==='POST'&&p.length===2&&p[1]==='download'){
  const {id,revision}=await bodyJSON(r,2048);
  const file=typeof id==='string'&&/^id:[A-Za-z0-9_-]+$/.test(id)?await dbx('files/get_metadata',{path:id}):null;
  await requireVisibleGraphic(user,file);
  if(typeof revision!=='string'||revision!==file.rev)throw new PortalError(409,'El gráfico cambió. Actualiza la página para consultar la nueva versión.');
  const [row]=await recordGraphicMetadata('download',[graphicDownloadKey(id,revision)]);
  return json({downloads:row.downloads});
 }
 if(r.method==='POST'&&p.length===2&&p[1]==='original'){
  const {id,revision}=await bodyJSON(r,2048);
  if(typeof id!=='string'||!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(404,'Gráfico no disponible.');
  const e=await dbx('files/get_metadata',{path:id});
  await requireVisibleGraphic(user,e);
  if(revision!==undefined&&revision!==e.rev)throw new PortalError(409,'El gráfico cambió. Actualiza la página para descargar la nueva versión.');
  const upstream=await content('files/download',{path:id});
  const served=JSON.parse(upstream.headers.get('Dropbox-API-Result')||'null');
  if(revision!==undefined&&served?.rev&&served.rev!==revision){
   await upstream.body?.cancel();
   throw new PortalError(409,'El gráfico cambió durante la descarga. Actualiza la página e intenta de nuevo.');
  }
  return new Response(upstream.body,{headers:{...cors,'Content-Type':'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(r.method==='POST'&&p.length===2&&p[1]==='link'){
  const {id}=await bodyJSON(r,2048);
  if(typeof id!=='string'||!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(404,'Gráfico no disponible.');
  const e=await dbx('files/get_metadata',{path:id});
  await requireVisibleGraphic(user,e);
  const ticket=await seal('graphic-file',{uid:user.id,id,expires:Date.now()+5*60000});
  const url=new URL(r.url);url.pathname=url.pathname.replace(/\/link$/,'/file');url.searchParams.set('ticket',ticket);
  return json({url:url.href,download:url.href+'&download=1'});
 }
 throw new PortalError(404,'Ruta no encontrada.');
}

const labelingStoreId='20495f4b-dbe5-4aea-b025-a885ad817a83';
const labelingArchive='RV__Catalogo_2020_Bartender.zip';
const labelingExtensions=/\.(?:btw|pdf|xlsx|jpg|otf|ttf)$/i;
const labelingFile=(file:any,root:string)=>file?.['.tag']==='file'
 &&String(file.path_lower||'').startsWith(root.toLowerCase()+'/')
 &&(labelingExtensions.test(String(file.name))
  ||String(file.path_lower)===(root+'/'+labelingArchive).toLowerCase())
 &&/^id:[A-Za-z0-9_-]+$/.test(String(file.id))
 &&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=10000000;
async function labelingRoutes(r:Request,p:string[],user:any){
 if(r.method!=='GET')membership(user,true);
 const store=await requireStore(labelingStoreId,user);
 const folder=await liveFolder(store);
 const root=folder.path_display+'/planogramas/Etiquetado';
 if(r.method==='POST'&&p.length===1){
  const params=new URL(r.url).searchParams;
  const name=(params.get('name')||'').normalize('NFC');
  const validSegment=(part:string)=>!!part.trim()&&part===part.trim()&&part!=='.'&&part!=='..'&&part.length<=180&&!/[\\/\u0000-\u001f]/.test(part);
  const relativeFolder=params.get('folder')||'';
  if(!validSegment(name)||(relativeFolder&&!relativeFolder.split('/').every(validSegment)))throw new PortalError(400,'Revisa el nombre del archivo y la carpeta.');
  const archive=params.get('archive')==='1';
  if(archive?!/\.zip$/i.test(name):!labelingExtensions.test(name))throw new PortalError(400,archive?'Selecciona un archivo ZIP.':'Selecciona un archivo BTW, PDF, XLSX, JPG, OTF o TTF.');
  const replaceId=params.get('replace');
  let path=archive?root+'/'+labelingArchive:[root,relativeFolder,name].filter(Boolean).join('/');
  let mode:string|{'.tag':string;update:string}='add';
  if(replaceId){
   if(!/^id:[A-Za-z0-9_-]+$/.test(replaceId))throw new PortalError(400,'Archivo no válido.');
   const file=await dbx('files/get_metadata',{path:replaceId});
   if(!labelingFile(file,root))throw new PortalError(404,'Archivo no disponible en Etiquetado.');
   if(file.name.split('.').at(-1)?.toLowerCase()!==name.split('.').at(-1)?.toLowerCase())throw new PortalError(400,'El reemplazo debe tener la misma extensión.');
   path=file.path_lower;
   mode={'.tag':'update',update:file.rev};
  }
  const bytes=await bounded(r,10000000);
  if(!bytes.length)throw new PortalError(400,'Selecciona un archivo que no esté vacío.');
  await content('files/upload',{path,mode,autorename:false,strict_conflict:true},bytes);
  return json({ok:true});
 }
 if(p.length===1){
  if(r.method!=='GET')throw new PortalError(404,'Ruta no disponible.');
  let page=await dbx('files/list_folder',{path:root,recursive:true,limit:200});
  const files=[];
  while(true){
   for(const file of page.entries){
    if(labelingFile(file,root))files.push({id:file.id,path:String(file.path_display||file.path_lower).slice(root.length+1)});
   }
   if(!page.has_more)break;
   page=await dbx('files/list_folder/continue',{cursor:page.cursor});
  }
  return json({files});
 }
 const id=p.length===2?p[1].replace(/^id%3a/i,'id:'):'';
 if(!/^id:[A-Za-z0-9_-]+$/.test(id))throw new PortalError(404,'Archivo no disponible.');
 const file=await dbx('files/get_metadata',{path:id});
 if(!labelingFile(file,root))throw new PortalError(404,'Archivo no disponible en Etiquetado.');
 if(r.method==='DELETE'){
  await dbx('files/delete_v2',{path:id,parent_rev:file.rev});
  return json({ok:true});
 }
 if(r.method!=='GET')throw new PortalError(404,'Ruta no disponible.');
 if(new URL(r.url).searchParams.has('delivery'))return json({url:await dropboxDelivery(id,file.rev)});
 const upstream=await content('files/download',{path:file.path_lower});
 return new Response(upstream.body,{headers:{...cors,'Content-Type':'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}

const pendingSections=['delivery','improvements','designs'] as const;
const pendingTables={providers:'/rest/v1/rh_pending_providers',grants:'/rest/v1/rh_pending_permissions',items:'/rest/v1/rh_provider_pending'};
const pendingFields='id,provider_id,section,title,description,location,suggestion,solution,photo,updated_at,completed_at,completed_by,completion_note';
function pendingText(value:unknown,max:number,required=false){
 if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new PortalError(400,'Revisa los campos del pendiente.');
 return value.trim();
}
async function providerPendingRoutes(r:Request,p:string[],user:any){
 const admin=user.app_metadata.role==='admin',viewAll=admin||portalViewer(user),method=r.method;
 const [_,provider,action,item]=p;
 const grants=viewAll?[]:await supa(pendingTables.grants+'?user_id=eq.'+user.id+'&select=provider_id,section,can_edit');
 if(p.length===1&&method==='GET'){
  const ids=[...new Set(grants.map((g:any)=>g.provider_id))];
  if(!viewAll&&!ids.length)return json({providers:[]});
  const rows=await supa(pendingTables.providers+'?select=id,name&order=name'+(viewAll?'':'&id=in.('+ids.join(',')+')'));
  return json({providers:rows.map((row:any)=>({...row,sections:viewAll?pendingSections.map(section=>({section,can_edit:admin})):grants.filter((g:any)=>g.provider_id===row.id).map(({section,can_edit}:any)=>({section,can_edit}))}))});
 }
 if(p.length===1&&method==='POST'){
  membership(user,true);const b=await bodyJSON(r,2048);
  const rows=await supa(pendingTables.providers,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({name:pendingText(b.name,100,true)})});
  return json({provider:rows[0]},201);
 }
 if(!uuid(provider))throw new PortalError(404,'Proveedor no disponible.');
 if(action==='permissions'&&p.length===3){
  membership(user,true);
  const filter='?provider_id=eq.'+provider;
  if(method==='GET')return json({permissions:await supa(pendingTables.grants+filter+'&select=user_id,section,can_edit')});
  if(method==='PUT'){
   const b=await bodyJSON(r,2048);
   if(!uuid(b.user_id)||!pendingSections.includes(b.section)||!['none','view','edit'].includes(b.mode))throw new PortalError(400,'Revisa el permiso.');
   if(b.mode==='none'){
    await supa(pendingTables.grants+filter+'&user_id=eq.'+b.user_id+'&section=eq.'+b.section,{method:'DELETE'});
   }else{
    const account=await supa('/auth/v1/admin/users/'+b.user_id);
    membership(account);
    await supa(pendingTables.grants+'?on_conflict=provider_id,user_id,section',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify({provider_id:provider,user_id:b.user_id,section:b.section,can_edit:b.mode==='edit'})});
   }
   return json({ok:true});
  }
 }
 if(action!=='items'||p.length>4)throw new PortalError(404,'Ruta no disponible.');
 const section=new URL(r.url).searchParams.get('section') as typeof pendingSections[number];
 const permission=grants.find((g:any)=>g.provider_id===provider&&g.section===section);
 if(!pendingSections.includes(section)||(!viewAll&&!permission))throw new PortalError(404,'Sección no disponible.');
 const filter='provider_id=eq.'+provider+'&section=eq.'+section;
 if(method==='GET'&&p.length===3){
  const completed=new URL(r.url).searchParams.get('state')==='completed';
  return json({items:await supa(pendingTables.items+'?'+filter+'&completed_at='+ (completed?'not.is.null':'is.null')+'&select='+pendingFields+'&order=sort_order.desc,id.asc&limit=250')});
 }
 if(!admin&&(!permission||!permission.can_edit))throw new PortalError(403,'No tienes permiso para editar esta sección.');
 if(method==='POST'&&p.length===3||method==='PATCH'&&p.length===4&&uuid(item)){
  const b=await bodyJSON(r,840000);
  if(method==='PATCH'&&b.direction!==undefined){
   if(!['up','down'].includes(b.direction))throw new PortalError(400,'Dirección no válida.');
   await supa('/rest/v1/rpc/rh_move_provider_pending',{method:'POST',body:JSON.stringify({p_provider:provider,p_section:section,p_item:item,p_completed:new URL(r.url).searchParams.get('state')==='completed',p_direction:b.direction})});
   return json({ok:true});
  }
  const values:Record<string,unknown>={updated_at:new Date().toISOString()};
  if(typeof b.completed==='boolean'&&method==='PATCH'){
   values.completed_at=b.completed?values.updated_at:null;
   values.completed_by=b.completed?String(safeUser(user).username||'Usuario').slice(0,100):null;
   values.completion_note=b.completed?pendingText(b.completion_note??'',3000):'';
  }else{
   if(method==='PATCH'&&b.section!==undefined){
    if(!pendingSections.includes(b.section))throw new PortalError(400,'Sección no válida.');
    if(!admin&&!grants.some((g:any)=>g.provider_id===provider&&g.section===b.section&&g.can_edit))throw new PortalError(403,'No tienes permiso para editar la sección de destino.');
    values.section=b.section;
   }
   for(const [key,max,required] of [['title',120,true],['description',3000,true],['location',160,false],['suggestion',3000,false],['solution',3000,false]] as const)values[key]=pendingText(b[key]??'',max,required);
   if(b.photo!==undefined){
    if(b.photo!==null&&(typeof b.photo!=='string'||b.photo.length>800000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.photo)))throw new PortalError(400,'Adjunta una foto JPEG válida.');
    values.photo=b.photo;
   }
  }
  if(method==='POST')Object.assign(values,{provider_id:provider,section});
  if(method==='PATCH'&&(typeof b.updated_at!=='string'||!Number.isFinite(Date.parse(b.updated_at))))throw new PortalError(400,'Vuelve a abrir el pendiente.');
  const path=pendingTables.items+(method==='PATCH'?'?'+filter+'&id=eq.'+item+'&updated_at=eq.'+encodeURIComponent(b.updated_at):'');
  const rows=await supa(path,{method,headers:{Prefer:'return=representation'},body:JSON.stringify(values)});
  if(!rows.length)throw new PortalError(409,'El pendiente cambió. Actualiza la lista y vuelve a intentarlo.');
  return json({item:rows[0]},method==='POST'?201:200);
 }
 throw new PortalError(404,'Ruta no disponible.');
}

async function accessoryRoutes(r:Request,p:string[],user:any){
 const root=config().root+'/_accesorios',admin=user.app_metadata.role==='admin',code=p[1];
 if(p.length===2&&p[1]==='access'&&r.method==='GET')return json({view_all:accessoryPermission(user,'view'),create:accessoryPermission(user,'create'),edit:accessoryPermission(user,'edit'),delete:accessoryPermission(user,'delete')});
 if(p.length===1&&r.method==='GET'){
  if(explicitModule(user,'accessories'))requireModule(user,'accessories','view');
  const path=root+'/registros', accessories:{code:string;name:string;pdf_name:string;has_pdf:boolean;pdf_path?:string;reference_image?:string}[]=[];
  let listing:any;
  try{listing=await dbx('files/list_folder',{path,recursive:false,limit:100});}
  catch(e){if(e instanceof DropboxNotFound)return json({accessories});throw e;}
  for(;;){
   const entries=listing.entries.filter((e:any)=>e['.tag']==='file'&&typeof e.name==='string'&&e.name.endsWith('.json')&&accessoryCode(e.name.slice(0,-5))&&e.path_lower===(path+'/'+e.name).toLowerCase());
   for(let i=0;i<entries.length;i+=6){
    await Promise.all(entries.slice(i,i+6).map(async(e:any)=>{
     let data:any;
     try{data=JSON.parse(new TextDecoder().decode(await bounded(await content('files/download',{path:e.id}),32000)));}
     catch(err){if(err instanceof SyntaxError||err instanceof DropboxNotFound)return;throw err;}
     if(data?.code===e.name.slice(0,-5)&&typeof data.name==='string'&&Array.isArray(data.images)&&Array.isArray(data.readers)&&accessoryCanRead(user,data)){const has_pdf=typeof data.pdf==='string'&&data.pdf.endsWith('.pdf');accessories.push({code:data.code,name:data.name,pdf_name:typeof data.pdf_name==='string'?data.pdf_name:'',has_pdf,reference_image:accessoryAsset(data.reference_image)&&!data.reference_image.endsWith('.pdf')?data.reference_image:'',...(admin&&has_pdf?{pdf_path:root+'/imagenes/'+data.pdf}:{})});}
    }));
   }
   if(!listing.has_more)break;
   listing=await dbx('files/list_folder/continue',{cursor:listing.cursor});
  }
  return json({accessories:accessories.sort((a,b)=>a.code.localeCompare(b.code,'es',{numeric:true}))});
 }
 if(code==='archivo'&&p.length===2&&r.method==='POST'){
  if(!accessoryPermission(user,'create')&&!accessoryPermission(user,'edit'))throw new PortalError(403,'No tienes permiso para subir archivos de accesorios.');const mime=(r.headers.get('content-type')||'').split(';')[0];
  const ext=({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as Record<string,string>)[mime];
  if(typeof ext!=='string')throw new PortalError(415,'Sube PDF, JPG, PNG o WebP.');
  const bytes=await bounded(r,10000000);
  if(ext==='pdf'){if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new PortalError(400,'El archivo no es un PDF válido.');}
  else try{checkExhibitImage(mime,bytes);}catch(e){if(e instanceof ExhibitImageError)throw new PortalError(e.status,e.message);throw e;}
  await ensureExhibitFolders(root);const asset=crypto.randomUUID()+'.'+ext;
  await exhibitWrite(root+'/imagenes/'+asset,bytes);return json({asset},201);
 }
 if(!accessoryCode(code))throw new PortalError(404,'Accesorio no disponible.');
 const path=root+'/registros/'+code+'.json';
 if(p.length===2&&['POST','PATCH'].includes(r.method)){
  const creating=r.method==='POST';
  if(!accessoryPermission(user,creating?'create':'edit'))throw new PortalError(403,creating?'No tienes permiso para crear accesorios.':'No tienes permiso para modificar accesorios.');
  const b=await bodyJSON(r,32000),nextCode=typeof b.code==='string'?b.code.trim().toUpperCase():code;
  if(!accessoryCode(nextCode)||(creating&&nextCode!==code))throw new PortalError(400,'Indica un código válido para el accesorio.');
  const name=typeof b.name==='string'?b.name.trim():'',details=typeof b.details==='string'?b.details.trim():'';
  const pdf=b.pdf||'',pdf_name=typeof b.pdf_name==='string'?b.pdf_name.trim():'',images=b.images;
  let previous:any=null,previousMeta:any=null;
  if(!creating){
   try{const existing=await dbx('files/get_metadata',{path});previousMeta=existing;previous=JSON.parse(new TextDecoder().decode(await bounded(await content('files/download',{path:existing.id}),32000)));}
   catch(e){if(e instanceof DropboxNotFound)throw new PortalError(404,'Accesorio no disponible.');throw e;}
  }
  const readers=admin&&Array.isArray(b.readers)?b.readers:Array.isArray(previous?.readers)?previous.readers:[];
  const reference_image=b.reference_image===undefined?(previous?.reference_image||''):b.reference_image;
  if(typeof reference_image!=='string'||reference_image&&(!accessoryAsset(reference_image)||reference_image.endsWith('.pdf')))throw new PortalError(400,'La imagen de referencia no es válida.');
  if(!name||name.length>160||details.length>6000||!Array.isArray(images)||images.length>12||images.some(x=>!accessoryAsset(x)||x.endsWith('.pdf'))||new Set(images).size!==images.length||(pdf&&(!accessoryAsset(pdf)||!pdf.endsWith('.pdf')))||(pdf_name&&(!pdf||pdf_name.length>180||/[\/\\\u0000-\u001f]/.test(pdf_name)||!pdf_name.toLowerCase().endsWith('.pdf')))||!Array.isArray(readers)||readers.length>500||readers.some(x=>!uuid(x)))throw new PortalError(400,'Revisa los datos, archivos y permisos del accesorio.');
  if(r.method==='PATCH'&&(typeof b.revision!=='string'||!b.revision))throw new PortalError(409,'Vuelve a abrir la ficha antes de guardar.');
  await ensureExhibitFolders(root);
  for(const asset of new Set([...images,...(pdf?[pdf]:[]),...(reference_image?[reference_image]:[])])){const f=await dbx('files/get_metadata',{path:root+'/imagenes/'+asset});if(f['.tag']!=='file'||f.path_lower!==(root+'/imagenes/'+asset).toLowerCase())throw new PortalError(400,'Un archivo de la ficha no está disponible.');if(asset===reference_image&&f.size>200000)throw new PortalError(400,'La imagen de referencia debe pesar menos de 200 KB.');}
  const data={code:nextCode,name,details,pdf,pdf_name,images,reference_image,readers:[...new Set(readers)]},bytes=new TextEncoder().encode(JSON.stringify(data));let meta:any;
  if(!creating&&nextCode!==code){
   if(b.revision!==previousMeta?.rev)throw new PortalError(409,'La ficha cambió. Ábrela nuevamente antes de modificar el código.');
   const nextPath=root+'/registros/'+nextCode+'.json';try{await dbx('files/get_metadata',{path:nextPath});throw new PortalError(409,'Ya existe un accesorio con ese código.');}catch(e){if(!(e instanceof DropboxNotFound))throw e;}
   meta=await exhibitWrite(nextPath,bytes);try{await dbx('files/delete_v2',{path:previousMeta.id,parent_rev:previousMeta.rev});}catch(e){try{await dbx('files/delete_v2',{path:meta.id,parent_rev:meta.rev});}catch{}throw e;}
  }else meta=await exhibitWrite(path,bytes,r.method==='PATCH'?b.revision:undefined);
  const {readers:privateReaders,...visible}=data;return json({accessory:admin?{...data,revision:meta.rev}:{...visible,revision:meta.rev}},r.method==='POST'?201:200);
 }
 if(p.length===2&&r.method==='DELETE'){
  if(!accessoryPermission(user,'delete'))throw new PortalError(403,'No tienes permiso para eliminar accesorios.');
  const b=await bodyJSON(r),confirmCode=typeof b.confirm_code==='string'?b.confirm_code.trim().toUpperCase():'';
  if(confirmCode!==code)throw new PortalError(400,'Escribe el código exacto para confirmar.');
  let meta:any;try{meta=await dbx('files/get_metadata',{path});}catch(e){if(e instanceof DropboxNotFound)return json({ok:true});throw e;}
  if(meta['.tag']!=='file'||meta.path_lower!==path.toLowerCase())throw new PortalError(404,'Accesorio no disponible.');
  if(typeof b.revision!=='string'||b.revision!==meta.rev)throw new PortalError(409,'La ficha cambió. Ábrela nuevamente antes de eliminarla.');
  await dbx('files/delete_v2',{path:meta.id,parent_rev:meta.rev});
  return json({ok:true});
 }
 if(r.method!=='GET')throw new PortalError(404,'Ruta no encontrada.');
 let meta:any;try{meta=await dbx('files/get_metadata',{path});}catch(e){if(e instanceof DropboxNotFound)throw new PortalError(404,'Accesorio no disponible.');throw e;}
 if(meta['.tag']!=='file'||meta.path_lower!==path.toLowerCase())throw new PortalError(404,'Accesorio no disponible.');
 const data=JSON.parse(new TextDecoder().decode(await bounded(await content('files/download',{path:meta.id}),32000)));
 if(data.code!==code||!Array.isArray(data.images)||!Array.isArray(data.readers)||!accessoryCanRead(user,data))throw new PortalError(404,'Accesorio no disponible.');
 if(p.length===2){const {readers,...visible}=data,pdf_path=typeof data.pdf==='string'&&data.pdf.endsWith('.pdf')?root+'/imagenes/'+data.pdf:'';return json({accessory:admin?{...visible,pdf_path,readers,revision:meta.rev}:{...visible,revision:meta.rev}});}
 const asset=p[3];
 if(p.length!==4||p[2]!=='archivo'||!accessoryAsset(asset)||![data.pdf,...data.images,data.reference_image].includes(asset))throw new PortalError(404,'Archivo no disponible.');
 const f=await dbx('files/get_metadata',{path:root+'/imagenes/'+asset});
 if(f['.tag']!=='file'||f.path_lower!==(root+'/imagenes/'+asset).toLowerCase()||f.size>10000000)throw new PortalError(404,'Archivo no disponible.');
 if(new URL(r.url).searchParams.has('delivery'))return json({url:await dropboxDelivery(f.id,f.rev)});
 const bytes=await bounded(await content('files/download',{path:f.id}),10000000);let binary='';
 for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
 const mime=asset.endsWith('.pdf')?'application/pdf':asset.endsWith('.jpg')?'image/jpeg':asset.endsWith('.png')?'image/png':'image/webp';
 return json({dataUrl:'data:'+mime+';base64,'+btoa(binary)});
}


type ExhibitAssignment={home:string;stores:string[]};
const exhibitAssignmentKey=(id:string)=>'exhibit:assignment:'+id;
function exhibitMountPermission(u:any,kind:'view'|'edit'|'export'){return u.app_metadata?.role==='admin'||!portalViewer(u)&&(u.app_metadata?.['exhibit_mount_'+kind]===true||(kind==='view'&&u.app_metadata?.exhibit_mount_edit===true));}
async function exhibitAssignments(){
 const result=new Map<string,ExhibitAssignment>();
 for(let offset=0;;offset+=500){
  const rows=await supa('/rest/v1/rh_settings?select=key,value&key=like.exhibit%3Aassignment%3A*&order=key.asc&limit=500&offset='+offset);
  for(const row of rows){const id=row.key.slice('exhibit:assignment:'.length),v=JSON.parse(row.value);if(uuid(id)&&uuid(v.home)&&Array.isArray(v.stores)&&v.stores.every(uuid))result.set(id,v);}
  if(rows.length<500)break;
 }
 return result;
}
async function exhibitAssignment(id:string,home:string):Promise<ExhibitAssignment>{
 const raw=await setting(exhibitAssignmentKey(id));return raw?JSON.parse(raw):{home,stores:[home]};
}
async function exhibitAssignedRoot(assignment:ExhibitAssignment,store:any){
 if(!assignment.stores.includes(store.id))throw new PortalError(404,'Exhibidor no asignado a esta tienda.');
 if(assignment.home===store.id)return exhibitRoot(store);
 const rows=await supa('/rest/v1/rh_stores?id=eq.'+assignment.home+'&select=id,name,dropbox_id,path_lower,enabled');
 if(!rows[0])throw new PortalError(404,'No existe la tienda de origen del exhibidor.');
 return exhibitRoot(rows[0]);
}
type MountPart={code:string;description:string;quantity:number;source:string;imageURL:string};
type ExhibitPointMount={code:string;parts:MountPart[];extras:MountPart[];notes:string};
async function readExhibitMount(root:string,id:string){
 const path=root+'/registros/'+id+'.mount.json';
 try{const f=await dbx('files/get_metadata',{path});if(f['.tag']!=='file'||f.size>800000)throw new PortalError(409,'Archivo de montaje no válido.');
 const data=JSON.parse(new TextDecoder().decode(await bounded(await content('files/download',{path:f.id}),800000)));
 return {revision:f.rev,points:data.points||{}};}
 catch(e){if(e instanceof DropboxNotFound)return {revision:null,points:{}};throw e;}
}
async function validateMountPoint(v:any,old:ExhibitPointMount|undefined,code:string,user:any){
 if(!v||v.code!==code||typeof v.notes!=='string'||v.notes.length>2000||!Array.isArray(v.parts)||!Array.isArray(v.extras)||v.parts.length>30||v.extras.length>30)throw new PortalError(400,'Revisa los componentes y complementos del punto.');
 const read=async(rows:any[])=>{
  const result:MountPart[]=[];
  for(const row of rows){if(!row||typeof row.code!=='string'||!/^\d{4,8}$/.test(row.code)||!Number.isSafeInteger(row.quantity)||row.quantity<1||row.quantity>10000)throw new PortalError(400,'Cada material necesita un código Truper y una cantidad entera de empaques de 1 a 10,000.');
   const prior=[...(old?.parts||[]),...(old?.extras||[])].find(p=>p.code===row.code);
   let details=prior;
   if(row.proof){const t=await unseal('exhibit-mount-code',row.proof);if(t.uid!==user.id||t.code!==row.code)throw new PortalError(400,'La ficha no corresponde al código.');details=t;}
   if(!details)throw new PortalError(400,'Consulta y confirma en Truper el código '+row.code+' antes de guardar.');
   result.push({code:row.code,description:details!.description,source:details!.source,imageURL:details!.imageURL,quantity:row.quantity});
  }return result;
 };
 return {code,parts:await read(v.parts),extras:await read(v.extras),notes:v.notes.trim()};
}

function validateExhibitWrite(data:unknown){
 try{return validateExhibit(data);}
 catch(e){throw new PortalError(400,e instanceof Error?e.message:'Revisa el exhibidor antes de guardar.');}
}
async function exhibitRoutes(r:Request,p:string[],user:any){
 const method=r.method,query=new URL(r.url).searchParams;
 const store=await requireStore(query.get('store'),user,'exhibitors'),admin=user.app_metadata.role==='admin';
 const canEdit=admin||!portalViewer(user)&&exhibitEditStoreIds(user).includes(store.id);
 if(p.length===2&&p[1]==='truper'&&method==='POST'){if(!canEdit&&!portalViewer(user))membership(user,true);const b=await bodyJSON(r);if(typeof b.code!=='string'||(b.source!==undefined&&typeof b.source!=='string')||String(b.source||'').length>1500)throw new PortalError(400,'Revisa el código y la ficha oficial.');try{return json(await fetchTruperProduct(b.code.trim(),b.source?.trim()||''));}catch(e){throw new PortalError(422,(e as Error).name==='TimeoutError'?'Truper tardó demasiado en responder. Intenta de nuevo más tarde.':(e as Error).message);}}
 let root=await exhibitRoot(store);
 const assignment=uuid(p[1])?await exhibitAssignment(p[1],store.id):query.has('exhibit')&&uuid(query.get('exhibit'))?await exhibitAssignment(query.get('exhibit')!,store.id):null;
 if(assignment){if(!assignment.stores.includes(store.id))throw new PortalError(404,'Exhibidor no asignado a esta tienda.');if(assignment.home!==store.id)root=await exhibitAssignedRoot(assignment,store);if(query.has('exhibit'))await exhibitRead(root,query.get('exhibit')!);}
 const sharedEdit=canEdit&&(!assignment||admin||assignment.stores.every(s=>exhibitEditStoreIds(user).includes(s)));
 if(p.length===2&&p[1]==='mount-lookup'&&method==='POST'){
  if(!exhibitMountPermission(user,'edit'))throw new PortalError(403,'No tienes permiso para editar montaje.');
  const b=await bodyJSON(r);if(typeof b.code!=='string'||!/^\d{4,8}$/.test(b.code))throw new PortalError(400,'Escribe un código Truper.');
  let f:TruperCatalogResult;try{f=await fetchTruperProduct(b.code,'',true) as TruperCatalogResult;}catch(e){throw new PortalError(422,(e as Error).message);}if(f.product.code!==b.code||!f.product.description)throw new PortalError(422,'No se encontró una ficha válida de ese código.');
  const details={code:b.code,description:f.product.description,source:f.product.source,imageURL:f.imageURL||''};
  return json({...details,product:f.product,warnings:f.warnings,proof:await seal('exhibit-mount-code',{...details,uid:user.id,expires:Date.now()+86400000})});
 }
 if(p.length===1&&method==='GET'){
  let listing:any;const cursor=query.get('cursor');
  const links=await exhibitAssignments();
  try{if(cursor){const t=await unseal('exhibit-list',cursor);if(t.uid!==user.id||t.store!==store.id||t.expires<Date.now())throw new PortalError(400,'Actualiza la lista de exhibidores.');listing=await dbx('files/list_folder/continue',{cursor:t.cursor});}else listing=await dbx('files/list_folder',{path:root+'/registros',limit:100,recursive:false});}catch(e){if(e instanceof DropboxNotFound)listing={entries:[],has_more:false};else throw e;}
  const items=[];const entries=listing.entries.filter((f:any)=>f['.tag']==='file'&&uuid(String(f.name).replace(/\.json$/,'')));
  for(let i=0;i<entries.length;i+=6){const group=await Promise.all(entries.slice(i,i+6).map(async(f:any)=>{const rec=await exhibitRead(root,String(f.name).replace(/\.json$/,''),cursor?undefined:f);const link=links.get(rec.id);if(link&&!link.stores.includes(store.id))return null;return admin||rec.data.published?{id:rec.id,revision:rec.revision,updatedAt:rec.updatedAt,name:rec.data.name,project:rec.data.project,family:rec.data.family||'',count:rec.data.products.length,published:rec.data.published,photo:rec.data.photo}:null;}));items.push(...group.filter(Boolean));}
  if(!cursor){
   const shared=[...links].filter(([,link])=>link.home!==store.id&&link.stores.includes(store.id));
   // Resolve each origin once per request; read shared records in bounded batches, just like local records.
   const origins=new Map<string,Promise<string>>();
   for(let i=0;i<shared.length;i+=6){
    const batch=await Promise.all(shared.slice(i,i+6).map(async([id,link])=>{
     try{
      let origin=origins.get(link.home);if(!origin){origin=exhibitAssignedRoot(link,store);origins.set(link.home,origin);}
      const rec=await exhibitRead(await origin,id);
      return admin||rec.data.published?{id:rec.id,revision:rec.revision,updatedAt:rec.updatedAt,name:rec.data.name,project:rec.data.project,family:rec.data.family||'',count:rec.data.products.length,published:rec.data.published,photo:rec.data.photo}:null;
     }catch(e){if(e instanceof PortalError&&e.status===404)return null;throw e;}
    }));items.push(...batch.filter(Boolean));
   }
  }
  return json({exhibitors:items,next:listing.has_more?await seal('exhibit-list',{uid:user.id,store:store.id,cursor:listing.cursor,expires:Date.now()+900000}):null});
 }
 if(p.length===2&&p[1]==='assets'&&method==='POST'){
  if(!sharedEdit)membership(user,true);let mime:string,bytes:Uint8Array;const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(type==='application/pdf'){
   if(query.get('target')!=='plan')throw new PortalError(415,'El PDF solo se permite como plano.');
   const pdf=await bounded(r,EXHIBIT_IMAGE_LIMIT);
   if(new TextDecoder().decode(pdf.subarray(0,5))!=='%PDF-')throw new PortalError(400,'El archivo no es un PDF válido.');
   await ensureExhibitFolders(root);const asset=crypto.randomUUID()+'.pdf';
   await exhibitWrite(root+'/imagenes/'+asset,pdf);return json({asset},201);
  }
  try{if(/^image\/(jpeg|png|webp)$/.test(type)){mime=type;bytes=await bounded(r,EXHIBIT_IMAGE_LIMIT);}else if(type==='application/json'||!type){const b=await bodyJSON(r,14000000);({mime,bytes}=decodeExhibitImage(b.dataUrl));}else throw new ExhibitImageError('Selecciona una imagen JPG, PNG o WebP.',415);checkExhibitImage(mime,bytes);}catch(e){if(e instanceof ExhibitImageError)throw new PortalError(e.status,e.message);throw e;}
  await ensureExhibitFolders(root);const name=crypto.randomUUID()+'.'+(mime==='image/jpeg'?'jpg':mime==='image/png'?'png':'webp');await exhibitWrite(root+'/imagenes/'+name,bytes);return json({asset:name},201);
 }
 if(p.length===1&&method==='POST'){
  membership(user,true);const b=await bodyJSON(r,800000);const data=validateExhibitWrite(b.data);await ensureExhibitFolders(root);
  for(const asset of exhibitAssets(data)){const f=await dbx('files/get_metadata',{path:root+'/imagenes/'+asset});if(f['.tag']!=='file')throw new PortalError(400,'Falta un archivo del exhibidor.');}
  const id=crypto.randomUUID(),meta=await exhibitWrite(root+'/registros/'+id+'.json',new TextEncoder().encode(JSON.stringify({data})));return json({record:{id,revision:meta.rev,updatedAt:meta.server_modified,data}},201);
 }
 const rec=await exhibitRead(root,p[1]);if(!admin&&!rec.data.published)throw new PortalError(404,'Exhibidor no disponible.');
 if(p.length===2&&method==='GET')return json({record:rec,canEdit:sharedEdit,...(admin?{assignedStores:assignment?.stores||[store.id]}:{})});
 if(p.length===3&&p[2]==='assignments'&&method==='PATCH'){
  membership(user,true);const b=await bodyJSON(r),stores=await validateStoreIds(b.stores);if(!stores.length)throw new PortalError(400,'Selecciona al menos una tienda.');
  const previous=assignment||{home:store.id,stores:[store.id]};
  if(JSON.stringify(previous.stores)!==JSON.stringify(b.expected))throw new PortalError(409,'Las tiendas asignadas cambiaron. Vuelve a abrir el exhibidor.');
  await setting(exhibitAssignmentKey(rec.id),JSON.stringify({home:previous.home,stores}));return json({stores});
 }
 if(p.length===3&&(p[2]==='mount'||p[2]==='mount-order')){
  const exporting=p[2]==='mount-order';
  if(!exhibitMountPermission(user,exporting?'export':method==='PATCH'?'edit':'view'))throw new PortalError(403,'No tienes el permiso de montaje requerido.');
  const saved=await readExhibitMount(root,rec.id);
  if(method==='GET'){
   if(exporting)return json({data:rec.data,points:saved.points});
   return json({...saved,canEdit:exhibitMountPermission(user,'edit')&&(admin||!assignment||assignment.stores.every(s=>exhibitStoreIds(user).includes(s)))});
  }
  if(method==='PATCH'&&!exporting){
   if(!admin&&assignment&&!assignment.stores.every(s=>exhibitStoreIds(user).includes(s)))throw new PortalError(403,'Para modificar un montaje compartido necesitas acceso a todas sus tiendas.');
   const b=await bodyJSON(r,800000);if(b.revision!==saved.revision||b.exhibitRevision!==rec.revision)throw new PortalError(409,'El montaje o exhibidor cambió. Vuelve a abrir el punto.');
   const product=rec.data.products.find(p=>p.id===b.pointId);if(!product)throw new PortalError(404,'El punto ya no existe.');
   const value=await validateMountPoint(b.point,saved.points[b.pointId],product.code,user);
   const points={...saved.points,[b.pointId]:value};for(const key of Object.keys(points))if(!rec.data.products.some(p=>p.id===key))delete points[key];
   const bytes=new TextEncoder().encode(JSON.stringify({points}));if(bytes.length>800000)throw new PortalError(400,'El montaje excede el tamaño permitido.');
   const meta=await exhibitWrite(root+'/registros/'+rec.id+'.mount.json',bytes,saved.revision||undefined);return json({revision:meta.rev,points});
  }
 }
 if(p.length===4&&p[2]==='assets'&&method==='GET'){
  if(!exhibitAssetName(p[3],p[3]===rec.data.plan)||!exhibitAssets(rec.data).includes(p[3]))throw new PortalError(404,'Archivo no disponible.');
  const f=await dbx('files/get_metadata',{path:root+'/imagenes/'+p[3]});if(f['.tag']!=='file'||f.size>10000000||String(f.path_lower)!==(root+'/imagenes/'+p[3]).toLowerCase())throw new PortalError(404,'Imagen no disponible.');
  if(new URL(r.url).searchParams.has('delivery'))return json({url:await dropboxDelivery(f.id,f.rev)});
 const bytes=await bounded(await content('files/download',{path:f.id}),10000000);const mime=p[3].endsWith('.pdf')?'application/pdf':p[3].endsWith('.jpg')?'image/jpeg':p[3].endsWith('.png')?'image/png':'image/webp';return json({dataUrl:rasterDataURL(bytes,mime)});
 }
 if(p.length===2&&(method==='PATCH'||method==='DELETE')){
  if(method==='DELETE'||!sharedEdit)membership(user,true);const b=await bodyJSON(r,800000);if(b.revision!==rec.revision)throw new PortalError(409,'El exhibidor cambió. Vuelve a abrirlo antes de guardar.');
  if(method==='DELETE'){if(b.confirm_name!==rec.data.name)throw new PortalError(400,'Confirma el nombre del exhibidor.');await dbx('files/delete_v2',{path:root+'/registros/'+rec.id+'.json',parent_rev:rec.revision});return json({ok:true});}
  const data=validateExhibitWrite(b.data);if(!admin&&data.published!==rec.data.published)throw new PortalError(403,'Solo un administrador puede cambiar la visibilidad.');for(const asset of exhibitAssets(data)){const f=await dbx('files/get_metadata',{path:root+'/imagenes/'+asset});if(f['.tag']!=='file')throw new PortalError(400,'Falta un archivo del exhibidor.');}
  const meta=await exhibitWrite(root+'/registros/'+rec.id+'.json',new TextEncoder().encode(JSON.stringify({data})),rec.revision);return json({record:{id:rec.id,revision:meta.rev,updatedAt:meta.server_modified,data}});
 }
 throw new PortalError(404,'Ruta de exhibidores no disponible.');
}

export type MountEvent={kind:'submitted'|'approved'|'adjust'|'reopened'|'evidence_added';at:string;by:string;userId:string;note:string;photos?:string[];adminOverride?:true};
export type MountStep=MountEvent[];
export const MOUNT_WORKFLOW='evidence-v1';
export const EVIDENCE_STAGES=['Armado','Planogramado','Etiquetado'];
export const EVIDENCE_LABELS=['Sin avance','Armado validado','Planogramado validado','Etiquetado validado'];
export function stepStatus(events:MountStep=[]):Exclude<MountEvent['kind'],'evidence_added'>|'pending'{for(let i=events.length-1;i>=0;i--){const kind=events[i].kind;if(kind!=='evidence_added')return kind;}return 'pending';}
export function approvedStage(steps:MountStep[]=[]):0|1|2|3{let n=0;while(n<3&&stepStatus(steps[n])==='approved')n++;return n as 0|1|2|3;}
export function stagePhotos(events:MountStep=[]){let photos:string[]=[];for(const e of events){if(e.kind==='submitted')photos=[...(e.photos||[])];else if(e.kind==='evidence_added')photos.push(...(e.photos||[]));}return photos;}
export type MountZone={id:string;number:string;family:string;x:number;y:number;w:number;h:number;stage:0|1|2|3;note:string;steps?:MountStep[]};
export type MountData={name:string;image:string;original:string;zones:MountZone[];workflow?:typeof MOUNT_WORKFLOW};
export type MountRecord={id:string;revision:string;updatedAt:string;data:MountData};
export const MOUNT_STAGES=['Sin avance','Accesorios colocados','Producto colocado','Precios colocados'];
export const MOUNT_COLORS=['#64748b','#eab308','#16a34a','#2563eb'];
export function validateMount(value:unknown):MountData{
 const v=value as MountData,fail=()=>{throw Error('Revisa el nombre, el plano y las zonas de las góndolas.');};
 const text=(s:unknown,max:number)=>typeof s==='string'&&s.length<=max;
 const asset=(s:unknown)=>typeof s==='string'&&(/^[a-f0-9-]{36}\.(?:jpg|png|webp|pdf)$/.test(s)||s==='');
 if(!v||!text(v.name,120)||!v.name.trim()||!asset(v.image)||!v.image||!/\.(jpg|png|webp)$/.test(v.image)||!asset(v.original)||!Array.isArray(v.zones)||v.zones.length>1000)fail();
 const ids=new Set(),numbers=new Set();
 const zones=v.zones.map(z=>{if(!z||!text(z.id,60)||!/^[a-zA-Z0-9-]+$/.test(z.id)||ids.has(z.id)||!text(z.number,30)||!z.number.trim()||numbers.has(z.number.trim().toLowerCase())||!text(z.family,120)||!text(z.note,1500)||![0,1,2,3].includes(z.stage)||![z.x,z.y,z.w,z.h].every(n=>typeof n==='number'&&Number.isFinite(n))||z.x<0||z.y<0||z.w<.002||z.h<.002||z.x+z.w>1.000001||z.y+z.h>1.000001)fail();ids.add(z.id);numbers.add(z.number.trim().toLowerCase());return {id:z.id,number:z.number.trim(),family:z.family.trim(),note:z.note,stage:z.stage,x:z.x,y:z.y,w:z.w,h:z.h};});
 if(v.workflow!==undefined&&v.workflow!==MOUNT_WORKFLOW)fail();
 if(v.workflow===MOUNT_WORKFLOW){
  for(let i=0;i<zones.length;i++){
   const raw=v.zones[i].steps??[[],[],[]];if(!Array.isArray(raw)||raw.length!==3)fail();
   const steps=raw.map(events=>{if(!Array.isArray(events)||events.length>500)fail();return events.map(e=>{if(!e||!['submitted','approved','adjust','reopened','evidence_added'].includes(e.kind)||!text(e.at,40)||!text(e.by,100)||!text(e.userId,60)||!text(e.note,1500))fail();if((e.kind==='submitted'||e.kind==='evidence_added')&&(!Array.isArray(e.photos)||e.photos.length<1||e.photos.length>3||new Set(e.photos).size!==e.photos.length||!e.photos.every(x=>/^[a-f0-9-]{36}\.jpg$/.test(x))))fail();return {kind:e.kind,at:e.at,by:e.by,userId:e.userId,note:e.note,...((e.kind==='submitted'||e.kind==='evidence_added')?{photos:e.photos}: {}),...(e.kind==='approved'&&e.adminOverride===true?{adminOverride:true as const}:{})};});});
   Object.assign(zones[i],{steps,stage:approvedStage(steps)});
  }
 }
 return {name:v.name.trim(),image:v.image,original:v.original,zones,...(v.workflow===MOUNT_WORKFLOW?{workflow:MOUNT_WORKFLOW}: {})};
}
export function mountStage(checked:boolean,index:1|2|3,current:0|1|2|3):0|1|2|3{return (checked?index:Math.min(current,index-1)) as 0|1|2|3;}


async function mountRoot(store:any){return (await liveFolder(store)).path_display+'/montaje';}
async function mountFolders(root:string){for(const path of [root,root+'/registros',root+'/archivos']){try{await dbx('files/create_folder_v2',{path,autorename:false});}catch(e){if(!(e instanceof PortalError)||e.status!==409)throw e;const f=await dbx('files/get_metadata',{path});if(f['.tag']!=='folder')throw new PortalError(409,'Hay un archivo ocupando la carpeta de montaje.');}}}
async function mountRead(root:string,id:string):Promise<MountRecord>{
 if(!uuid(id))throw new PortalError(404,'Plano no disponible.');
 let meta:any;try{meta=await dbx('files/get_metadata',{path:root+'/registros/'+id+'.json'});}catch(e){if(e instanceof DropboxNotFound)throw new PortalError(404,'Plano no disponible.');throw e;}
 if(meta['.tag']!=='file'||meta.size>8000000)throw new PortalError(404,'Plano no disponible.');
 const bytes=await bounded(await content('files/download',{path:meta.id}),8000000);let data:MountData;try{data=validateMount(JSON.parse(new TextDecoder().decode(bytes)).data);}catch{throw new PortalError(502,'No se pudo leer el plano de montaje.');}
 return {id,revision:meta.rev,updatedAt:meta.server_modified,data};
}
async function mountWrite(path:string,bytes:Uint8Array,revision?:string){
 const response=await fetch('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{Authorization:'Bearer '+await dbxToken(),'Dropbox-API-Arg':headerJSON({path,mode:revision?{'.tag':'update',update:revision}:'add',autorename:false,mute:true,strict_conflict:true}),'Content-Type':'application/octet-stream'},body:bytes});
 if(response.status===409)throw new PortalError(409,'Otra persona actualizó este plano. Recarga para consultar su avance antes de guardar.');
 if(!response.ok)throw new PortalError(response.status===429?429:502,'No se pudo guardar el avance en Dropbox.');return await response.json();
}
// Receipt orders: all writes are store-scoped, permission checked and compare-and-swap.
// Data contains only compact checklist rows and the audit log, never photos or PDF bytes.
type ReceiptEvent={id:string;delta:number;at:string;by:string;userId:string;note:string};
type ReceiptLine={id:string;concept:string;expected:number;reference:string;received:number;notes?:string;events:ReceiptEvent[]};
function validatedReceiptLines(value:unknown):ReceiptLine[]{
 if(!Array.isArray(value)||!value.length||value.length>1500)throw new PortalError(400,'La orden debe contener entre 1 y 1,500 partidas.');
 const ids=new Set<string>();
 return value.map((l:any)=>{
  const concept=typeof l?.concept==='string'?l.concept.trim():'',reference=typeof l?.reference==='string'?l.reference.trim():'';
  if(!uuid(l?.id)||ids.has(l.id)||!concept||concept.length>500||reference.length>1000||!Number.isSafeInteger(l.expected)||l.expected<1||l.expected>1000000)throw new PortalError(400,'Revisa los conceptos y las cantidades solicitadas.');
  ids.add(l.id);return {id:l.id,concept,expected:l.expected,reference,received:0,events:[]};
 });
}
function receiptSummary(row:any){const items=row.data.items as ReceiptLine[];return {id:row.id,name:row.name,revision:row.revision,updated_at:row.updated_at,partidas:items.length,expected:items.reduce((n,l)=>n+l.expected,0),received:items.reduce((n,l)=>n+l.received,0)};}
async function receiptRoutes(r:Request,p:string[],user:any){
 requireModule(user,'receipt','view');
 const method=r.method,store=await requireStore(new URL(r.url).searchParams.get('store'),user);
 const query='/rest/v1/rh_receipt_orders?store_id=eq.'+store.id+'&archived=eq.false';
 if(p.length===1&&method==='GET'){
  const rows=await supa(query+'&select=id,name,data,revision,updated_at&order=updated_at.desc&limit=500');return json({orders:rows.map(receiptSummary)});
 }
 if(p.length===1&&method==='POST'){
  requireModule(user,'receipt','create');const b=await bodyJSON(r,1200000);
  const name=typeof b.name==='string'?b.name.trim():'',source=typeof b.source==='string'?b.source.trim().slice(0,240):'';
  if(!name||name.length>120)throw new PortalError(400,'Escribe un nombre de orden.');
  const items=validatedReceiptLines(b.items);
  const existing=await supa(query+'&select=id&name=ilike.'+encodeURIComponent(name.replace(/[%_*]/g,'\\$&'))+'&limit=1');
  if(existing.length)throw new PortalError(409,'Ya existe una orden con este nombre.');
  const rows=await supa('/rest/v1/rh_receipt_orders',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({store_id:store.id,name,data:{source,items}})});return json({order:rows[0]},201);
 }
 if(!uuid(p[1]))throw new PortalError(404,'Orden no disponible.');
 const path=query+'&id=eq.'+p[1];
 const read=async()=>{const rows=await supa(path+'&select=*');if(!rows[0])throw new PortalError(404,'Orden no disponible.');return rows[0];};
 if(p.length===2&&method==='GET')return json({order:await read()});
 if(p.length===3&&p[2]==='export'&&method==='GET'){requireDownload(user,'receipt');return json({order:await read()});}
 if(p.length===2&&method==='DELETE'){
  requireModule(user,'receipt','delete');const b=await bodyJSON(r),row=await read();
  if(b.confirm!==row.name||b.revision!==row.revision)throw new PortalError(409,'La orden cambió. Actualiza y confirma su nombre.');
  const rows=await supa(path+'&revision=eq.'+row.revision,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({archived:true,revision:row.revision+1,updated_at:new Date().toISOString()})});
  if(!rows.length)throw new PortalError(409,'La orden cambió. Actualiza e inténtalo de nuevo.');return json({ok:true});
 }
 if(p.length===3&&p[2]==='notes'&&method==='POST'){
  requireModule(user,'receipt','edit');const b=await bodyJSON(r,16000);
  if(!uuid(b.item)||typeof b.notes!=='string'||typeof b.previous!=='string'||b.notes.length>1000||b.previous.length>1000)throw new PortalError(400,'Escribe una nota de máximo 1,000 caracteres.');
  const notes=b.notes.trim();
  // A concurrent count can be retried; a note changed by someone else must never be overwritten.
  for(let attempt=0;attempt<5;attempt++){
   const row=await read(),items=row.data.items as ReceiptLine[],item=items.find(l=>l.id===b.item);
   if(!item)throw new PortalError(404,'Partida no disponible.');
   const current=item.notes||'';
   if(current===notes)return json({order:row});
   if(current!==b.previous)throw new PortalError(409,'Otra persona cambió esta nota. Actualiza y vuelve a abrirla antes de guardar.');
   const next={...row.data,items:items.map(l=>l.id===b.item?{...l,notes}:l)};
   if(JSON.stringify(next).length>5000000)throw new PortalError(400,'Esta orden alcanzó el límite de datos.');
   const rows=await supa(path+'&revision=eq.'+row.revision,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({data:next,revision:row.revision+1,updated_at:new Date().toISOString()})});
   if(rows.length)return json({order:rows[0]});
  }
  throw new PortalError(409,'La orden está siendo actualizada. Reintenta guardar la nota.');
 }
 if(p.length===3&&p[2]==='count'&&method==='POST'){
  const b=await bodyJSON(r),delta=b.delta,note=typeof b.note==='string'?b.note.trim():'';
  if(!uuid(b.item)||!uuid(b.event)||!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>1000000||note.length>500)throw new PortalError(400,'Ingresa una cantidad entera válida.');
  if(delta<0){requireModule(user,'receipt','correct');if(!note)throw new PortalError(400,'Escribe el motivo de la corrección.');}else requireModule(user,'receipt','edit');
  // Retry only on a concurrent revision change. Each event has a client-generated idempotency key.
  for(let attempt=0;attempt<5;attempt++){
   const row=await read(),items=row.data.items as ReceiptLine[],item=items.find(l=>l.id===b.item);if(!item)throw new PortalError(404,'Partida no disponible.');
   const previous=items.flatMap(l=>l.events.map(e=>({line:l.id,event:e}))).find(e=>e.event.id===b.event);
   if(previous){if(previous.line!==b.item||previous.event.delta!==delta||previous.event.note!==note)throw new PortalError(409,'El identificador de conteo ya fue utilizado.');return json({order:row});}
   if(item.received+delta<0||item.received+delta>10000000)throw new PortalError(400,'La corrección no puede dejar una cantidad negativa o exceder el límite.');
   const event:ReceiptEvent={id:b.event,delta,at:new Date().toISOString(),by:String(user.user_metadata?.name||user.email?.split('@')[0]||'Usuario').slice(0,100),userId:user.id,note};
   const next={...row.data,items:items.map(l=>l.id===b.item?{...l,received:l.received+delta,events:[...l.events,event]}:l)};
   if(JSON.stringify(next).length>5000000)throw new PortalError(400,'El historial de esta orden alcanzó el límite. Exporta y crea una nueva orden.');
   const rows=await supa(path+'&revision=eq.'+row.revision,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({data:next,revision:row.revision+1,updated_at:event.at})});
   if(rows.length)return json({order:rows[0]});
  }
  throw new PortalError(409,'La orden está siendo actualizada. Reintenta el mismo conteo.');
 }
 throw new PortalError(404,'Ruta de recepción no disponible.');
}

async function mountingRoutes(r:Request,p:string[],user:any){
 const method=r.method,query=new URL(r.url).searchParams;
 if(p.length===2&&p[1]==='stores'&&method==='GET'){
  const rows=await supa('/rest/v1/rh_stores?select=id,name,enabled&enabled=eq.true');
  return json({stores:rows.filter((s:any)=>user.app_metadata.role==='admin'||portalViewer(user)||mountStoreIds(user).includes(s.id)).map(safeStore)});
 }
 const evidenceRoute=p.length>=5&&p[2]==='zone',groupRoute=p.length===5&&p[2]==='group';
 if(method!=='GET'&&!evidenceRoute&&!groupRoute)membership(user,true);
 const store=await requireStore(query.get('store'),user,'mounting'),root=await mountRoot(store);
 if(p.length===1&&method==='GET'){
  let page:any;try{page=await dbx('files/list_folder',{path:root+'/registros',limit:100});}catch(e){if(e instanceof DropboxNotFound)return json({plans:[]});throw e;}
  const plans=[];for(;;){for(const f of page.entries){const id=String(f.name).replace(/\.json$/,'');if(f['.tag']!=='file'||!uuid(id))continue;const rec=await mountRead(root,id);plans.push({id,revision:rec.revision,updatedAt:rec.updatedAt,name:rec.data.name,total:rec.data.zones.length,complete:rec.data.zones.filter(z=>z.stage===3).length});}if(!page.has_more)break;page=await dbx('files/list_folder/continue',{cursor:page.cursor});}return json({plans});
 }
 if(p.length===2&&p[1]==='assets'&&method==='POST'){
  const mime=(r.headers.get('content-type')||'').split(';')[0],pdf=mime==='application/pdf';if(!pdf&&!/^image\/(jpeg|png|webp)$/.test(mime))throw new PortalError(415,'Usa PDF, JPG, PNG o WebP.');
  const bytes=await bounded(r,pdf?50000000:10000000);if(pdf){if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new PortalError(400,'El archivo no es un PDF válido.');}else try{checkExhibitImage(mime,bytes);}catch(e){throw new PortalError(400,(e as Error).message);}
  await mountFolders(root);const asset=crypto.randomUUID()+'.'+(pdf?'pdf':mime==='image/jpeg'?'jpg':mime==='image/png'?'png':'webp');await mountWrite(root+'/archivos/'+asset,bytes);return json({asset},201);
 }
 if(p.length===1&&method==='POST'){
  const b=await bodyJSON(r,800000);let data:MountData;try{data=validateMount({...b.data,workflow:MOUNT_WORKFLOW,zones:b.data?.zones?.map((z:any)=>({...z,stage:0,steps:[[],[],[]]}))});}catch(e){throw new PortalError(400,(e as Error).message);}await mountFolders(root);for(const asset of [data.image,data.original].filter(Boolean))await dbx('files/get_metadata',{path:root+'/archivos/'+asset});
  const id=crypto.randomUUID(),meta=await mountWrite(root+'/registros/'+id+'.json',new TextEncoder().encode(JSON.stringify({data})));return json({record:{id,revision:meta.rev,updatedAt:meta.server_modified,data}},201);
 }
 const rec=await mountRead(root,p[1]);
 if(groupRoute){
  if(method!=='POST'||rec.data.workflow!==MOUNT_WORKFLOW)throw new PortalError(409,'Este plano no admite acciones grupales.');
  const index=Number(p[3]),action=p[4],admin=user.app_metadata.role==='admin',attaching=action==='attach',worker=action==='submit'||attaching,reopen=action==='reopen',supervisor=action==='approve'||action==='adjust'||reopen;
  if(attaching&&!admin)throw new PortalError(403,'Solo administradores pueden agregar evidencia a etapas validadas.');
  if(!Number.isInteger(index)||index<0||index>2||String(index)!==p[3]||!worker&&!supervisor)throw new PortalError(404,'Acción grupal no disponible.');
  if(!mountAllowed(user,store.id,supervisor))throw new PortalError(403,'No tienes este permiso de montaje para la tienda.');
  const b=await bodyJSON(r,150000),note=typeof b.note==='string'?b.note.trim():'';
  if(note.length>1500||(action==='adjust'||reopen)&&!note)throw new PortalError(400,'Escribe el motivo del ajuste o reapertura (máximo 1500 caracteres).');
  if(!Array.isArray(b.targets)||b.targets.length<2||b.targets.length>1000)throw new PortalError(400,'Selecciona de 2 a 1,000 góndolas.');
  const seen=new Set<string>(),targets:{zone:MountZone;events:MountStep}[]=[];
  for(const t of b.targets){
   if(!t||typeof t.id!=='string'||seen.has(t.id)||!Number.isSafeInteger(t.stageVersion))throw new PortalError(400,'La selección tiene góndolas duplicadas o no válidas.');
   seen.add(t.id);const zone=rec.data.zones.find(z=>z.id===t.id),events=zone?.steps?.[index];
   if(!zone||!events||(!reopen&&!attaching&&zone.stage!==index)||events.length!==t.stageVersion)throw new PortalError(409,'Una góndola cambió de etapa o historial. Actualiza la selección antes de continuar.');
   if(reopen&&(!Array.isArray(t.stepVersions)||t.stepVersions.length!==3||zone.steps!.some((es,i)=>es.length!==t.stepVersions[i])))throw new PortalError(409,'Una etapa posterior cambió. Actualiza la selección antes de reabrir.');
   const status=stepStatus(events);
   if(attaching?status!=='approved'||stagePhotos(events).length>=3:worker?!['pending','adjust','reopened'].includes(status):reopen?status!=='approved':status!=='submitted'&&!(admin&&action==='approve'&&['pending','adjust','reopened'].includes(status)))throw new PortalError(409,'La góndola '+zone.number+' no está disponible para esta acción.');
   if(events.length>=500||reopen&&zone.steps!.slice(index).some(es=>es.length>=500))throw new PortalError(413,'Una de las góndolas alcanzó su límite de historial.');
   targets.push({zone,events});
  }
  const photos:string[]=[];
  if(worker){
   if(!Array.isArray(b.tickets)||b.tickets.length<1||b.tickets.length>3||attaching&&targets.some(t=>stagePhotos(t.events).length+b.tickets.length>3))throw new PortalError(400,'Carga de una a tres fotos sin superar tres por etapa y góndola.');
   const used=new Set(rec.data.zones.flatMap(z=>z.steps?.flatMap(es=>es.flatMap(e=>e.photos??[]))??[]));
   const anchor=targets[0];
   for(const ticket of b.tickets){
    let v:any;try{v=JSON.parse(await encrypted(ticket,true));}catch{throw new PortalError(400,'Evidencia no válida.');}
    if(v.purpose!=='mount-evidence'||v.user!==user.id||v.store!==store.id||v.plan!==rec.id||v.zone!==anchor.zone.id||v.index!==index||v.stageVersion!==anchor.events.length||v.exp<Date.now()||!/^([a-f0-9-]{36})\.jpg$/.test(v.photo)||photos.includes(v.photo)||used.has(v.photo))throw new PortalError(400,'Una foto no pertenece a esta selección o ya se utilizó.');
    const meta=await dbx('files/get_metadata',{path:root+'/archivos/'+v.photo}).catch(e=>{if(e instanceof DropboxNotFound)throw new PortalError(409,'Dropbox no confirmó la foto. Vuelve a enviar la evidencia.');throw e;});
    if(meta['.tag']!=='file'||meta.size<1||meta.size>10000000)throw new PortalError(400,'La foto no existe o supera 10 MB.');photos.push(v.photo);
   }
  }
  // Store the same immutable photo names in each independent history. One revision-guarded write applies the entire group.
  const event={at:new Date().toISOString(),by:String(safeUser(user).name||user.id).slice(0,100),userId:user.id,note};
  for(const {zone,events} of targets){
   if(worker)events.push({...event,kind:attaching?'evidence_added':'submitted',photos:[...photos]});
   else if(reopen){for(let i=index;i<3;i++)if(zone.steps![i].length)zone.steps![i].push({...event,kind:'reopened',note:i===index?note:'Reapertura por corrección de una etapa anterior: '+note.slice(0,1400)});}
   else events.push({...event,kind:action==='approve'?'approved':'adjust',...(action==='approve'&&admin&&stepStatus(events)!=='submitted'?{adminOverride:true as const}:{})});
   zone.stage=approvedStage(zone.steps!);
  }
  const bytes=new TextEncoder().encode(JSON.stringify({data:rec.data}));if(bytes.length>8000000)throw new PortalError(413,'El historial del plano alcanzó su límite.');
  const meta=await mountWrite(root+'/registros/'+rec.id+'.json',bytes,rec.revision);
  return json({record:{...rec,revision:meta.rev,updatedAt:meta.server_modified},affected:targets.length});
 }
 if(evidenceRoute){
  if(rec.data.workflow!==MOUNT_WORKFLOW)throw new PortalError(409,'Este plano conserva el procedimiento histórico.');
  const zone=rec.data.zones.find(z=>z.id===p[3]),index=Number(p[4]);if(!zone||!Number.isInteger(index)||index<0||index>2||String(index)!==p[4])throw new PortalError(404,'Etapa no disponible.');
  const steps=zone.steps!,events=steps[index],status=stepStatus(events),action=p[5],active=index===zone.stage;
  if(method==='GET'&&action==='photo'&&p.length===7){const photo=p[6];if(!events.some(e=>e.photos?.includes(photo)))throw new PortalError(404,'Evidencia no disponible.');return json({url:await dropboxDelivery(root+'/archivos/'+photo)});}
  if(method!=='POST'||p.length!==6)throw new PortalError(404,'Acción no disponible.');
  const admin=user.app_metadata.role==='admin',attaching=action==='attach',worker=action==='upload'||action==='submit'||attaching,supervisor=['approve','adjust','reopen'].includes(action);
  if(attaching&&!admin)throw new PortalError(403,'Solo administradores pueden agregar evidencia a etapas validadas.');
  if(!worker&&!supervisor)throw new PortalError(404,'Acción no disponible.');
  if(!mountAllowed(user,store.id,supervisor))throw new PortalError(403,'No tienes este permiso de montaje para la tienda.');
  const binaryUpload=action==='upload'&&(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()==='image/jpeg';
  const b=binaryUpload?{stageVersion:query.has('stageVersion')?Number(query.get('stageVersion')):-1}:await bodyJSON(r,20000);if(b.stageVersion!==events.length)throw new PortalError(409,'El plano cambió. Actualiza y vuelve a intentar.');
  const late=admin&&status==='approved'&&stagePhotos(events).length<3;
  if(worker&&(attaching?!late:action==='upload'&&late?false:!active||!['pending','adjust','reopened'].includes(status)))throw new PortalError(409,'Esta etapa no está disponible para cargar evidencia.');
  if(action==='upload'){
   const photo=crypto.randomUUID()+'.jpg',path=root+'/archivos/'+photo;
   // JPEGs are streamed through the authenticated function to Dropbox; no Supabase Storage or database copy.
   // Return a ticket only once Dropbox confirms the file, avoiding opaque browser upload responses.
   if(binaryUpload){
    const bytes=await bounded(r,10000000);try{checkExhibitImage('image/jpeg',bytes);}catch(e){throw new PortalError(400,(e as Error).message);}
    const response=await content('files/upload',{path,mode:'add',autorename:false,mute:true,strict_conflict:true},bytes as BodyInit),meta=await response.json();
    if(!meta.id||!meta.rev||meta.size!==bytes.length)throw new PortalError(502,'Dropbox no confirmó la foto completa. Intenta de nuevo.');
    const ticket=await encrypted(JSON.stringify({purpose:'mount-evidence',user:user.id,store:store.id,plan:rec.id,zone:zone.id,index,stageVersion:events.length,photo,exp:Date.now()+900000}));
    return json({ticket},201);
   }
   // Compatibilidad temporal para pestañas antiguas; el cliente nuevo no usa enlaces opacos.
   const link=await dbx('files/get_temporary_upload_link',{commit_info:{path,mode:'add',autorename:false,mute:true,strict_conflict:true},duration:900});
   const ticket=await encrypted(JSON.stringify({purpose:'mount-evidence',user:user.id,store:store.id,plan:rec.id,zone:zone.id,index,stageVersion:events.length,photo,exp:Date.now()+900000}));
   return json({url:link.link,ticket});
  }
  const note=typeof b.note==='string'?b.note.trim():'';if(note.length>1500||(['adjust','reopen'].includes(action)&&!note))throw new PortalError(400,'Escribe una nota de corrección o reapertura (máximo 1500 caracteres).');
  const event={at:new Date().toISOString(),by:String(safeUser(user).name||user.id).slice(0,100),userId:user.id,note};
  if(action==='submit'||attaching){
   if(!Array.isArray(b.tickets)||b.tickets.length<1||b.tickets.length>3||attaching&&stagePhotos(events).length+b.tickets.length>3)throw new PortalError(400,'Carga de una a tres fotos sin superar tres por etapa.');
   const photos:string[]=[];
   for(const ticket of b.tickets){let v:any;try{v=JSON.parse(await encrypted(ticket,true));}catch{throw new PortalError(400,'Evidencia no válida.');}
    if(v.purpose!=='mount-evidence'||v.user!==user.id||v.store!==store.id||v.plan!==rec.id||v.zone!==zone.id||v.index!==index||v.stageVersion!==events.length||v.exp<Date.now()||!/^([a-f0-9-]{36})\.jpg$/.test(v.photo)||photos.includes(v.photo)||steps.some(es=>es.some(e=>e.photos?.includes(v.photo))))throw new PortalError(400,'La evidencia no pertenece a esta etapa o ya se utilizó.');
    const meta=await dbx('files/get_metadata',{path:root+'/archivos/'+v.photo}).catch(e=>{if(e instanceof DropboxNotFound)throw new PortalError(409,'Dropbox no confirmó la foto. Actualiza la página y vuelve a enviar la evidencia.');throw e;});if(meta['.tag']!=='file'||meta.size<1||meta.size>10000000)throw new PortalError(400,'La foto no existe o supera 10 MB.');photos.push(v.photo);
   }
   events.push({...event,kind:attaching?'evidence_added':'submitted',photos});
  }else if(action==='reopen'){
   if(status!=='approved')throw new PortalError(409,'Solo se puede reabrir una etapa aprobada.');
   for(let i=index;i<3;i++)if(steps[i].length)steps[i].push({...event,kind:'reopened',note:i===index?note:'Reapertura por corrección de una etapa anterior: '+note.slice(0,1400)});
  }else{
   if(!active||status!=='submitted'&&!(admin&&action==='approve'&&['pending','adjust','reopened'].includes(status)))throw new PortalError(409,'Primero se necesita evidencia pendiente de validación.');
   events.push({...event,kind:action==='approve'?'approved':'adjust',...(action==='approve'&&admin&&status!=='submitted'?{adminOverride:true as const}:{})});
  }
  zone.stage=approvedStage(steps);
  if(steps.some(es=>es.length>500))throw new PortalError(413,'La etapa alcanzó su límite de historial.');const bytes=new TextEncoder().encode(JSON.stringify({data:rec.data}));if(bytes.length>8000000)throw new PortalError(413,'El historial del plano alcanzó su límite.');
  const meta=await mountWrite(root+'/registros/'+rec.id+'.json',bytes,rec.revision);
  return json({record:{...rec,revision:meta.rev,updatedAt:meta.server_modified}});
 }

 if(p.length===2&&method==='GET')return json({record:rec});
 if(p.length===3&&p[2]==='image'&&method==='GET'){
  if(new URL(r.url).searchParams.has('delivery'))return json({url:await dropboxDelivery(root+'/archivos/'+rec.data.image)});
  const bytes=await bounded(await content('files/download',{path:root+'/archivos/'+rec.data.image}),10000000);const ext=rec.data.image.split('.').at(-1);return json({dataUrl:rasterDataURL(bytes,'image/'+(ext==='jpg'?'jpeg':ext))});
 }
 if(p.length===3&&p[2]==='original'&&method==='GET'){const asset=rec.data.original||rec.data.image;const link=await dbx('files/get_temporary_link',{path:root+'/archivos/'+asset});return json({url:link.link});}
 if(p.length===2&&(method==='PATCH'||method==='DELETE')){
  const b=await bodyJSON(r,800000);if(b.revision!==rec.revision)throw new PortalError(409,'Otra persona actualizó este plano. Recarga antes de guardar.');
  if(method==='DELETE'){if(rec.data.workflow===MOUNT_WORKFLOW&&rec.data.zones.some(z=>z.steps?.some(e=>e.length)))throw new PortalError(409,'No se puede eliminar un plano con historial de evidencias.');if(b.confirm_name!==rec.data.name)throw new PortalError(400,'Confirma el nombre del plano.');await dbx('files/delete_v2',{path:root+'/registros/'+rec.id+'.json',parent_rev:rec.revision});return json({ok:true});}
  let data:MountData;try{
   if(rec.data.workflow===MOUNT_WORKFLOW){
    if(rec.data.zones.some(z=>z.steps?.some(e=>e.length)&&!b.data?.zones?.some((n:any)=>n.id===z.id)))throw Error('No puedes eliminar una góndola que tenga historial.');
    data=validateMount({...b.data,workflow:MOUNT_WORKFLOW,zones:b.data?.zones?.map((z:any)=>({...z,stage:0,steps:rec.data.zones.find(n=>n.id===z.id)?.steps??[[],[],[]]}))});
   }else data=validateMount({...b.data,workflow:undefined});
  }catch(e){throw new PortalError(400,(e as Error).message);}for(const asset of [data.image,data.original].filter(Boolean))await dbx('files/get_metadata',{path:root+'/archivos/'+asset});
  const meta=await mountWrite(root+'/registros/'+rec.id+'.json',new TextEncoder().encode(JSON.stringify({data})),rec.revision);return json({record:{id:rec.id,revision:meta.rev,updatedAt:meta.server_modified,data}});
 }
 throw new PortalError(404,'Ruta de montaje no disponible.');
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
 membership(user,true);const method=r.method;
 const rowsPath='/rest/v1/rh_provider_documents',filesPath='/rest/v1/rh_provider_document_files';
 if(p.length===1&&method==='GET'){
  const rows=await supa(rowsPath+'?select=*&order=created_at.desc&limit=1000');
  const files=await supa(filesPath+'?select=id,row_id,slot,filename,created_at&order=created_at.asc&limit=1000');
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
 if(p.length===3&&p[2]==='delivery'&&method==='POST'){
  if(!uuid(p[1]))throw new PortalError(404,'Archivo no disponible.');
  const files=await supa(filesPath+'?id=eq.'+p[1]+'&select=*'),file=files[0];
  if(!file)throw new PortalError(404,'Archivo no disponible.');
  return json({url:await dropboxDelivery(file.dropbox_id,file.revision),filename:file.filename});
 }
 throw new PortalError(404,'Ruta no disponible.');
}

async function handleRequest(r:Request){
 try{
 const segments=new URL(r.url).pathname.split('/').filter(Boolean);const index=segments.indexOf('retailhub-api');const p=index>=0?segments.slice(index+1):segments;const route=p.join('/'); const method=r.method;
 if(method==='OPTIONS'){sameOrigin(r);return new Response(null,{status:204,headers:cors});}
 if(method!=='GET')sameOrigin(r);
 if(route==='status'&&method==='GET')return json({version:API_VERSION,build:API_BUILD,features:{receiptOrders:true,modulePermissionMatrix:true,modulePermissions:true,mounting:true,mountingEvidence:true,graphicsFolderDeletion:true,graphicsManagement:true,liveDocuments:true,replaceReceivingBase:true,graphicsPermissions:true,accessories:true,accessoryPermissions:true,exhibitImageBinary:true,exhibitTruper:true,truperCatalog:true,exhibitors:true,exhibitMount:true,activity:true,deleteStores:true,editStores:true,storeSections:true,deleteDocuments:true,storeDashboard:true,dashboardTemplates:true,quotes:true,quotePermissions:true,quoteTools:true,quoteRecords:true},auth:authReady(),dropboxApp:!!(config().dbxKey&&config().dbxSecret),root:authReady()?undefined:null});
 if(route==='login'&&method==='POST'){
 const b:any=await bodyJSON(r);if(typeof b.password!=='string'||b.password.length>256)throw new PortalError(400,'Revisa tu usuario y contraseña.');
 let data:any;
 try{data=await supa('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:email(b.username),password:b.password})},config().anon);}catch(e){if(e instanceof PortalError&&e.status!==429&&e.status!==503)throw new PortalError(401,'Usuario o contraseña incorrectos.');throw e;}
 if(!data.user?.app_metadata?.rh_portal||data.user?.app_metadata?.disabled)throw new PortalError(403,'Este usuario no tiene acceso al portal.');
 await activityRecord(data.access_token,data.user,'login');
 return json(sessionData(data));}
 if(route==='refresh'&&method==='POST'){
 const b=await bodyJSON(r);const t=typeof b.refresh_token==='string'&&b.refresh_token.length<4096?b.refresh_token:'';if(!t)throw new PortalError(401,'Vuelve a iniciar sesión.');
 const d=await supa('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:t})},config().anon);
 if(!d.user?.app_metadata?.rh_portal||d.user?.app_metadata?.disabled)throw new PortalError(403,'Acceso desactivado.');
 return json(sessionData(d));}
 if(route==='logout'&&method==='POST'){
 const t=bearer(r);let exiting:any;try{exiting=await requireUser(r);}catch{}
 if(t)await supa('/auth/v1/logout?scope=local',{method:'POST'},t);
 if(exiting)await activityRecord(t,exiting,'logout');
 return json({ok:true});}
 // OAuth callback and short-lived file tickets authenticate independently.
 if(route==='dropbox/callback'&&method==='GET'){
 const u=new URL(r.url);const state=await unseal('oauth',u.searchParams.get('state')||'');
 const rows=await supa('/rest/v1/rh_settings?key=eq.'+encodeURIComponent('oauth:'+state.nonce),{method:'DELETE',headers:{Prefer:'return=representation'}});
 if(!rows?.length)throw new PortalError(403,'La autorización ya se utilizó o venció.');
 membership(await supa('/auth/v1/admin/users/'+state.uid),true);
 if(!u.searchParams.get('code'))throw new PortalError(400,'No se autorizó Dropbox.');
 const c=config();const result=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({code:u.searchParams.get('code')!,grant_type:'authorization_code',client_id:c.dbxKey!,client_secret:c.dbxSecret!,redirect_uri:endpoint(r)+'/dropbox/callback'})});
 const data=await result.json();if(!result.ok||!data.refresh_token)throw new PortalError(400,'No se pudo finalizar la autorización de Dropbox.');
 await setting('dropbox_refresh',await encrypted(data.refresh_token));tokenCache=undefined;
 return new Response(null,{status:302,headers:{...cors,Location:(Object.values(FRONTENDS).includes(state.frontend)?state.frontend:FRONTEND)+'?conexion=dropbox','Cache-Control':'no-store'}});}
 if(p[0]==='documents'&&p[1]&&p[2]==='file'&&method==='GET'){
 const user=await ticketUser(r,p[1]);const d=await documentRecord(p[1],user);if(new URL(r.url).searchParams.has('download')||d.category==='Listados'&&!receivingBaseName(d.filename))requireDownload(user,'library');
 const range=r.headers.get('range');if(range&&!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))throw new PortalError(416,'Rango no válido.');
 const upstream=await content('files/download',{path:d.dropbox_id},null,range||undefined);
 const headers=new Headers({...cors,'Content-Type':fileMime(d.filename),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Accept-Ranges':'bytes','Content-Disposition':`${d.category==='Listados'||new URL(r.url).searchParams.has('download')?'attachment':'inline'}; filename="documento.${d.filename.split('.').at(-1)}"; filename*=UTF-8''${encodeURIComponent(d.filename).replace(/'/g,'%27')}`});
 for(const k of ['content-length','content-range'])if(upstream.headers.has(k))headers.set(k,upstream.headers.get(k)!);
 return new Response(upstream.body,{status:upstream.status,headers});}
 if(p[0]==='quote-files'&&p.length===3&&p[2]==='file'&&method==='GET'){
 const token=new URL(r.url).searchParams.get('ticket')||'';if(!token||token.length>100)throw new PortalError(403,'Enlace no válido.');let saved:any;try{saved=JSON.parse(await setting('file:'+await digest(token))||'null');}catch{}
 if(!saved||saved.qfile!==p[1]||saved.expires<Date.now())throw new PortalError(403,'El enlace venció. Abre otra vez el respaldo.');const caller=membership(await supa('/auth/v1/admin/users/'+saved.uid));requireMenu(caller,'quotes');const file=await quoteFileFor(p[1],caller);const upstream=await content('files/download',{path:file.dropbox_id});return new Response(upstream.body,{headers:{...cors,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename).replace(/'/g,'%27'),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
 }
 if(route==='graphics/file'&&method==='GET'){
  const url=new URL(r.url),token=url.searchParams.get('ticket')||'';
  if(token.length>1500)throw new PortalError(403,'Enlace no válido.');
  const t=await unseal('graphic-file',token);
  const caller=membership(await supa('/auth/v1/admin/users/'+t.uid));
  if(!graphicAccess(caller))throw new PortalError(403,'No tienes acceso a Gráficos.');requireDownload(caller,'graphics');
  const e=await dbx('files/get_metadata',{path:t.id});
  await requireVisibleGraphic(caller,e);
  const original=await content('files/download',{path:t.id});
  const mime=/\.jpe?g$/i.test(e.name)?'image/jpeg':/\.png$/i.test(e.name)?'image/png':'application/octet-stream';
  return new Response(original.body,{headers:{...cors,'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Disposition':(url.searchParams.has('download')||mime==='application/octet-stream'?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(e.name).replace(/'/g,'%27')}});
 }
 const admin=['sync','dropbox'].includes(p[0]); const user=await requireUser(r,admin);
 const moduleRoute=({graphics:'graphics',accessories:'accessories',mounting:'mounting',receipt:'receipt',exhibitors:'exhibitors','provider-documents':'provider-documents','provider-pending':'provider-pending','truper-images':'truper-images','quote-files':'quotes','quote-suppliers':'quotes','quote-records':'quotes','quote-templates':'quotes','quote-boards':'quotes','dashboard-templates':'dashboard',etiquetado:'library',users:'users',connections:'connections'} as Record<string,string>)[p[0]];
 if(moduleRoute)requireMenu(user,moduleRoute);
 if(p[0]==='etiquetado')requireDownload(user,'library');
 if(route==='activity')requireMenu(user,'activity');
 if(p[0]==='stores'&&p[2]==='dashboard')requireMenu(user,'dashboard');
 if(p[0]==='documents'&&p.length===1){const scope=new URL(r.url).searchParams.get('scope');requireMenu(user,scope==='receiving'?'receiving':'library');}

 if((p[0]==='users'||p[0]==='connections')&&user.app_metadata.role!=='admin'&&!portalViewer(user))throw new PortalError(403,'No tienes acceso a este módulo.');
 if(p[0]==='provider-documents')return await providerDocumentsRoutes(r,p,user);
 if(p[0]==='provider-pending')return await providerPendingRoutes(r,p,user);
 if(p[0]==='etiquetado')return await labelingRoutes(r,p,user);
 if(p[0]==='graphics')return await graphicsRoutes(r,p,user);
 if(p[0]==='accessories')return await accessoryRoutes(r,p,user);
 if(p[0]==='mounting')return await mountingRoutes(r,p,user);
 if(p[0]==='receipt')return await receiptRoutes(r,p,user);
 if(p[0]==='exhibitors')return await exhibitRoutes(r,p,user);
 if(route==='truper-images/dimension-media'&&method==='POST'){
  if(user.app_metadata.role!=='admin'&&!portalViewer(user)&&user.app_metadata?.module_access?.['truper-images']!==true)throw new PortalError(403,'No tienes acceso al módulo de imágenes.');
  const b=await bodyJSON(r);let u:URL;
  try{u=new URL(String(b.url||''));}catch{throw new PortalError(400,'Archivo no válido.');}
  const pdf=u.pathname==='/ficha_tecnica_pdf/views/ficha-print.php'&&/^\d{1,12}$/.test(u.searchParams.get('id')||'')&&[...u.searchParams.keys()].length===1;
  if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||u.hash)throw new PortalError(400,'Solo se permiten archivos oficiales.');
  if(!pdf){try{truperURL(u.href,'image');}catch{throw new PortalError(400,'Imagen no válida.');}if(!/\+(?:D|FC)\d+\.(?:jpg|png|webp)$/i.test(u.pathname))throw new PortalError(400,'Solo se permiten imágenes de cotas.');}
  const limit=Math.min(pdf?2000000:800000,Number(b.maxBytes));if(!Number.isSafeInteger(limit)||limit<1)throw new PortalError(400,'Límite de archivo no válido.');
  const upstream=await fetch(u.href,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Accept:pdf?'application/pdf':'image/jpeg,image/png,image/webp'}});
  if(!upstream.ok){await upstream.body?.cancel();throw new PortalError(422,'Truper no permitió leer el archivo de cotas (HTTP '+upstream.status+').');}
  const mime=(upstream.headers.get('content-type')||'').split(';')[0].toLowerCase();
  if(pdf?mime!=='application/pdf':!/^image\/(jpeg|png|webp)$/.test(mime)){await upstream.body?.cancel();throw new PortalError(415,'El archivo de cotas no es compatible.');}
  const bytes=await bounded(upstream,limit);
  if(pdf){if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new PortalError(415,'PDF no válido.');}else try{checkExhibitImage(mime,bytes);}catch{throw new PortalError(415,'Imagen no válida.');}
  return new Response(bytes,{headers:{...cors,'Content-Type':mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(route==='truper-images/lookup'&&method==='POST'){
  if(user.app_metadata.role!=='admin'&&!portalViewer(user)&&user.app_metadata?.module_access?.['truper-images']!==true)throw new PortalError(403,'No tienes acceso al módulo de imágenes.');
  const b=await bodyJSON(r);if(typeof b.code!=='string'||(b.source!==undefined&&typeof b.source!=='string')||String(b.source||'').length>1500)throw new PortalError(400,'Revisa el código y la ficha oficial.');
  try{return json(await fetchTruperProduct(b.code.trim(),b.source?.trim()||'',true));}catch(e){throw new PortalError(422,(e as Error).name==='TimeoutError'?'Truper tardó demasiado en responder. Intenta de nuevo más tarde.':(e as Error).message);}
 }

 if(route==='me'&&method==='GET')return json({user:safeUser(user)});
 if(route==='activity/heartbeat'&&method==='POST')return json({recorded:await activityRecord(bearer(r),user,(r.body?await bodyJSON(r):{}).active===true?'pulse':'idle')});
 if(route==='activity'&&method==='GET'){
 if(user.app_metadata.role!=='admin'&&!portalViewer(user))throw new PortalError(403,'No tienes acceso a la actividad.');const query=new URL(r.url).searchParams;const from=query.get('from'),to=query.get('to'),who=query.get('user'),offset=Number(query.get('offset')||0);
 if(!from||!to||!Number.isFinite(Date.parse(from))||!Number.isFinite(Date.parse(to))||(who&&!uuid(who))||!Number.isInteger(offset)||offset<0||offset>1000000)throw new PortalError(400,'Filtros no válidos.');
 return json(await supa('/rest/v1/rpc/rh_activity_report',{method:'POST',body:JSON.stringify({p_admin:user.id,p_from:from,p_to:to,p_user:who||null,p_offset:offset})}));}

 if(route==='stores'&&method==='GET'){
 const scope=new URL(r.url).searchParams.get('scope');if(scope&&scope!=='quotes'&&scope!=='exhibitors')throw new PortalError(400,'Ámbito de tiendas no válido.');const ids=scope==='quotes'?quoteStoreIds(user):scope==='exhibitors'?exhibitStoreIds(user):storeIds(user);if(user.app_metadata.role!=='admin'&&!portalViewer(user)&&!ids.length)return json({stores:[]});
 const filter=user.app_metadata.role==='admin'||portalViewer(user)?'':'&id=in.('+ids.join(',')+')';
 return json({stores:(await supa('/rest/v1/rh_stores?select=id,name,enabled&enabled=eq.true&order=name.asc&limit=1000'+filter)).map(safeStore)});}
 if(route==='stores'&&method==='POST'){
 await requireUser(r,true);const b=await bodyJSON(r);const name=validStoreName(b.name);
 const path=config().root+'/'+name;let folder;
 // create_folder_v2 returns concrete FolderMetadata, without the union .tag.
 try{folder={...(await dbx('files/create_folder_v2',{path,autorename:false})).metadata,'.tag':'folder'};}catch{folder=await dbx('files/get_metadata',{path});}
 const store=await saveStoreFolder(folder);if(!store.enabled)throw new PortalError(409,'La carpeta pertenece a una tienda retirada del portal. Usa otro nombre.');await ensureSectionFolders(folder);return json({store:safeStore(store)},201);}
 if(p[0]==='stores'&&p.length===2&&method==='PATCH'){
 await requireUser(r,true);const store=await requireStore(p[1],user);const b=await bodyJSON(r);const name=validStoreName(b.name);let folder=await liveFolder(store);
 if(folder.name!==name){
 const target=config().root+'/'+name;const original=folder.path_display;
 // Dropbox does not support case-only moves. Use a unique intermediate folder
 // name in the same root, and restore the original name if the second move fails.
 const caseOnly=folder.path_lower===target.toLowerCase();
 if(caseOnly)await dbx('files/move_v2',{from_path:store.dropbox_id,to_path:config().root+'/.rh-rename-'+crypto.randomUUID(),autorename:false});
 try{await dbx('files/move_v2',{from_path:store.dropbox_id,to_path:target,autorename:false});}
 catch(error){if(caseOnly)await dbx('files/move_v2',{from_path:store.dropbox_id,to_path:original,autorename:false}).catch(()=>{});throw error;}
 folder=await liveFolder(store);
 }
 const updated=await saveStoreFolder(folder);if(!updated.enabled)throw new PortalError(404,'Tienda no disponible.');return json({store:safeStore(updated)});}
 if(p[0]==='stores'&&p.length===2&&method==='DELETE'){
 await requireUser(r,true);const store=await requireStore(p[1],user);const b=await bodyJSON(r);
 if(b.confirm_name!==store.name)throw new PortalError(400,'Escribe el nombre exacto de la tienda para confirmar.');
 // Retire from the portal, never delete Dropbox content. Sync omits enabled and
 // therefore cannot republish this store or reactivate its former assignments.
 await supa('/rest/v1/rh_stores?id=eq.'+store.id,{method:'PATCH',body:JSON.stringify({enabled:false,updated_at:new Date().toISOString()})});
 return json({ok:true});}
 if(p[0]==='quote-files'){
 if(p.length===3&&p[2]==='delivery'&&method==='POST'){const file=await quoteFileFor(p[1],user);return json({url:await dropboxDelivery(file.dropbox_id,file.revision),filename:file.filename});}
 if(p.length===3&&p[2]==='link'&&method==='POST'){await quoteFileFor(p[1],user);const token=crypto.randomUUID()+crypto.randomUUID();await transient('file:'+await digest(token),{qfile:p[1],uid:user.id,expires:Date.now()+900000});return json({url:endpoint(r)+'/quote-files/'+p[1]+'/file?ticket='+token});}
 membership(user,true);
 if(route==='quote-files/start'&&method==='POST'){
 const b=await bodyJSON(r);const {board,store}=b.document_id?{board:{id:null},store:await requireStore((await quoteRecordFor(b.document_id,user)).store_id,user,'quotes')}:await quoteBoardFor(b.board_id,user);const name=typeof b.filename==='string'?b.filename.normalize('NFC'):'';
 if(!name||name.length>150||/[\/\\\u0000-\u001f]/.test(name)||!/^.+\.(pdf|xlsx|csv|tsv|txt|png|jpe?g)$/i.test(name)||!Number.isSafeInteger(b.size)||b.size<1||b.size>20000000)throw new PortalError(400,'Adjunta PDF, XLSX, CSV, TSV, TXT, PNG o JPG de hasta 20 MB.');
 const folder=await liveFolder(store),path=folder.path_display+'/cotizaciones';try{await dbx('files/create_folder_v2',{path,autorename:false});}catch(e){if(!(e instanceof PortalError)||e.status!==409)throw e;const existing=await dbx('files/get_metadata',{path});if(existing['.tag']!=='folder')throw new PortalError(400,'La carpeta de cotizaciones no está disponible.');}
 const id=crypto.randomUUID(),upstream=await content('files/upload_session/start',{close:false},new Uint8Array());const d=await upstream.json();const ticket=await seal('quote-upload',{id,uid:user.id,board_id:board.id,document_id:b.document_id||null,store_id:store.id,filename:name,size:b.size,sid:d.session_id,path:path+'/'+id+'_'+name,expires:Date.now()+3600000});return json({ticket});
 }
 if((route==='quote-files/chunk'||route==='quote-files/finish')&&method==='POST'){
 const t=await unseal('quote-upload',r.headers.get('X-Upload-Ticket')||'');if(t.uid!==user.id)throw new PortalError(403,'Sesión de carga no válida.');const {store}=t.document_id?{store:await requireStore((await quoteRecordFor(t.document_id,user)).store_id,user,'quotes')}:await quoteBoardFor(t.board_id,user);const folder=await liveFolder(store);if(!String(t.path).toLowerCase().startsWith(folder.path_lower+'/cotizaciones/'))throw new PortalError(409,'La tienda cambió. Inicia otra vez la carga.');const offset=Number(r.headers.get('X-Upload-Offset'));if(!Number.isSafeInteger(offset)||offset<0||offset>t.size)throw new PortalError(400,'Posición de carga no válida.');
 const bytes=await bounded(r,8*1024*1024);if(offset+bytes.length>t.size)throw new PortalError(413,'El respaldo supera el tamaño esperado.');
 if(route==='quote-files/chunk'){await content('files/upload_session/append_v2',{cursor:{session_id:t.sid,offset},close:false},bytes);return json({ok:true});}
 if(offset!==t.size||bytes.length)throw new PortalError(400,'La carga está incompleta.');
 let meta:any;try{meta=await dbx('files/get_metadata',{path:t.path});}catch(error){if(!(error instanceof DropboxNotFound))throw error;}if(!meta){const response=await content('files/upload_session/finish',{cursor:{session_id:t.sid,offset},commit:{path:t.path,mode:'add',autorename:false,mute:false}},new Uint8Array());meta={...(await response.json()),'.tag':'file'};}if(meta['.tag']!=='file'||typeof meta.id!=='string'||typeof meta.rev!=='string')throw new PortalError(409,'El destino del respaldo no es un archivo.');await supa('/rest/v1/rh_quote_files?on_conflict=id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify({id:t.id,board_id:t.board_id,document_id:t.document_id||null,dropbox_id:meta.id,revision:meta.rev,filename:t.filename})});return json({ok:true});
 }
 throw new PortalError(404,'Ruta no encontrada.');
 }
 if(p[0]==='quote-suppliers'){
 membership(user,true);const fields='id,name,defaults,revision,updated_at';
 if(route==='quote-suppliers'&&method==='GET'){const before=new URL(r.url).searchParams.get('before');if(before&&!uuid(before))throw new PortalError(400,'Página no válida.');const rows=await supa('/rest/v1/rh_quote_suppliers?select='+fields+'&order=id.desc&limit=100'+(before?'&id=lt.'+before:''));return json({suppliers:rows,next:rows.length===100?rows.at(-1).id:null});}
 if(route==='quote-suppliers'&&method==='POST'||p.length===2&&method==='PATCH'){
 const b=await bodyJSON(r),name=typeof b.name==='string'?b.name.trim():'';const nameKey=recordKey(name);if(!name||name.length>150||!nameKey)throw new PortalError(400,'Escribe el nombre del proveedor.');
 let defaults:any;try{const v=validateQuoteRecord({title:name,type:'quote',supplier_id:null,supplier:name,columns:[{id:'d',label:'Concepto',role:'description'}],rows:[],source:'',notes:'',...b.defaults});defaults={lead_days:v.lead_days,lead_basis:v.lead_basis,terms:v.terms,tax_bp:v.tax_bp,shipping:v.shipping,currency:v.currency};}catch(e){throw new PortalError(400,(e as Error).message);}
 if(method==='POST'){await supa('/rest/v1/rh_quote_suppliers?on_conflict=name_key',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates'},body:JSON.stringify({name,name_key:nameKey,defaults,created_by:user.id})});const rows=await supa('/rest/v1/rh_quote_suppliers?name_key=eq.'+nameKey+'&select='+fields);return json({supplier:rows[0]},201);}
 if(!uuid(p[1])||!Number.isSafeInteger(b.revision)||b.revision<1)throw new PortalError(400,'Revisa la versión del proveedor.');
 const rows=await supa('/rest/v1/rh_quote_suppliers?id=eq.'+p[1]+'&revision=eq.'+b.revision+'&select='+fields,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({defaults,revision:b.revision+1,updated_at:new Date().toISOString()})});if(!rows.length)throw new PortalError(409,'El proveedor cambió. Actualiza la lista.');return json({supplier:rows[0]});
 }
 throw new PortalError(404,'Ruta no encontrada.');
 }
 if(p[0]==='quote-records'){
 membership(user,true);const fields='id,store_id,kind,title,revision,updated_at';
 if(route==='quote-records'&&method==='GET'){const params=new URL(r.url).searchParams,store=await requireStore(params.get('store'),user,'quotes'),before=params.get('before');if(before&&!uuid(before))throw new PortalError(400,'Página no válida.');const rows=await supa('/rest/v1/rh_quote_records?store_id=eq.'+store.id+'&deleted_at=is.null&select='+fields+',supplier:data->>supplier,type:data->>type&order=id.desc&limit=100'+(before?'&id=lt.'+before:''));return json({records:rows,next:rows.length===100?rows.at(-1).id:null});}
 if(route==='quote-records'&&method==='POST'||p.length===2&&method==='PATCH'){
 const b=await bodyJSON(r,2097152);let current:any;
 if(method==='PATCH'){current=await quoteRecordFor(p[1],user);if(b.kind!==current.kind||b.store_id!==current.store_id)throw new PortalError(400,'No puedes cambiar el tipo o la tienda del registro.');if(!Number.isSafeInteger(b.revision)||b.revision<1)throw new PortalError(400,'Revisa la versión del registro.');}
 const store=await requireStore(b.store_id,user,'quotes');if(!['quote','request','template','comparison-template'].includes(b.kind))throw new PortalError(400,'Tipo de registro no válido.');let data:QuoteRecordData;try{data=validateQuoteRecord(b.data,b.kind==='template');}catch(e){throw new PortalError(400,(e as Error).message);}
 if((b.kind==='quote'||b.kind==='request')&&data.type!==b.kind)throw new PortalError(400,'El tipo de documento no coincide.');
 if(data.supplier_id){const suppliers=await supa('/rest/v1/rh_quote_suppliers?id=eq.'+data.supplier_id+'&select=id,name');if(!suppliers[0]||suppliers[0].name!==data.supplier)throw new PortalError(400,'Selecciona el proveedor guardado o registra uno nuevo.');}
 const value={store_id:store.id,kind:b.kind,title:data.title,data,revision:current?b.revision+1:1,updated_at:new Date().toISOString()};
 const rows=await supa('/rest/v1/rh_quote_records?'+(current?'id=eq.'+current.id+'&deleted_at=is.null&revision=eq.'+b.revision+'&':'')+'select='+fields+',data',{method:current?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(current?value:{...value,created_by:user.id})});if(!rows.length)throw new PortalError(409,'El registro cambió. Vuelve a abrirlo antes de editar.');return json({record:rows[0]},current?200:201);
 }
 if(p.length===2&&method==='GET'){const record=await quoteRecordFor(p[1],user);const files=await supa('/rest/v1/rh_quote_files?document_id=eq.'+record.id+'&select=id,filename&order=created_at.asc');return json({record,files});}
 if(p.length===2&&method==='DELETE'){const record=await quoteRecordFor(p[1],user),b=await bodyJSON(r);if(b.revision!==record.revision||b.confirm_title!==record.title)throw new PortalError(409,'Confirma el nombre y versión actuales.');const rows=await supa('/rest/v1/rh_quote_records?id=eq.'+record.id+'&revision=eq.'+b.revision+'&deleted_at=is.null&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({deleted_at:new Date().toISOString(),revision:b.revision+1})});if(!rows.length)throw new PortalError(409,'El registro cambió. Actualiza la lista.');return json({ok:true});}
 throw new PortalError(404,'Ruta no encontrada.');
 }

 if(p[0]==='quote-templates'){
 membership(user,true);const fields='id,name,revision,request_count,created_at,updated_at';
 if(route==='quote-templates'&&method==='GET'){
 const before=new URL(r.url).searchParams.get('before');if(before&&!uuid(before))throw new PortalError(400,'Página de machotes no válida.');
 const rows=await supa('/rest/v1/rh_quote_templates?deleted_at=is.null&select='+fields+'&order=id.desc&limit=100'+(before?'&id=lt.'+before:''));return json({templates:rows,next:rows.length===100?rows.at(-1).id:null});
 }
 if(route==='quote-templates'&&method==='POST'||p.length===2&&method==='PATCH'){
 if(method==='PATCH'&&!uuid(p[1]))throw new PortalError(404,'Machote no disponible.');
 const b=await bodyJSON(r,2097152);const name=typeof b.name==='string'?b.name.trim():'';if(!name||name.length>100)throw new PortalError(400,'Escribe un nombre de hasta 100 caracteres para el machote.');
 const data=checkedQuote({title:name,notes:'',offers:[],requests:b.requests});if(!data.requests.length)throw new PortalError(400,'Agrega al menos un concepto para guardar un machote.');
 const requests=data.requests.map(v=>({...v,id:crypto.randomUUID()}));
 if(method==='POST'){const rows=await supa('/rest/v1/rh_quote_templates?select='+fields,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({name,requests,request_count:requests.length,created_by:user.id,revision:1})});return json({template:rows[0]},201);}
 if(!Number.isSafeInteger(b.revision)||b.revision<1||b.confirm_replace!==true)throw new PortalError(400,'Confirma que deseas actualizar este machote.');
 const rows=await supa('/rest/v1/rh_quote_templates?id=eq.'+p[1]+'&deleted_at=is.null&revision=eq.'+b.revision+'&select='+fields,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({name,requests,request_count:requests.length,revision:b.revision+1,updated_at:new Date().toISOString()})});if(!rows.length)throw new PortalError(409,'El machote cambió. Vuelve a abrir la lista.');return json({template:rows[0]});
 }
 if(p.length===2&&uuid(p[1])&&method==='GET'){
 const rows=await supa('/rest/v1/rh_quote_templates?id=eq.'+p[1]+'&deleted_at=is.null&select='+fields+',requests');if(!rows[0])throw new PortalError(404,'Machote no disponible.');return json({template:rows[0]});
 }
 if(p.length===2&&uuid(p[1])&&method==='DELETE'){
 const b=await bodyJSON(r);const rows=await supa('/rest/v1/rh_quote_templates?id=eq.'+p[1]+'&deleted_at=is.null&select=name,revision');if(!rows[0])throw new PortalError(404,'Machote no disponible.');if(b.confirm_name!==rows[0].name||b.revision!==rows[0].revision)throw new PortalError(409,'Confirma el nombre y la versión actual del machote.');
 const deleted=await supa('/rest/v1/rh_quote_templates?id=eq.'+p[1]+'&deleted_at=is.null&revision=eq.'+b.revision+'&select=id',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({deleted_at:new Date().toISOString(),revision:b.revision+1})});if(!deleted.length)throw new PortalError(409,'El machote cambió. Vuelve a abrir la lista.');return json({ok:true});
 }
 throw new PortalError(404,'Ruta no encontrada.');
 }
 if(p[0]==='quote-boards'){
 const fields='id,store_id,title,revision,published,data,updated_at';
 if(route==='quote-boards'&&method==='GET'){
 const store=await requireStore(new URL(r.url).searchParams.get('store'),user,'quotes');
 return json({boards:await supa('/rest/v1/rh_quote_boards?store_id=eq.'+store.id+'&deleted_at=is.null&select=id,title,revision,published,updated_at&order=updated_at.desc&limit=200'+(user.app_metadata.role==='admin'?'':'&published=eq.true'))});
 }
 if(route==='quote-boards'&&method==='POST'){
 membership(user,true);const b=await bodyJSON(r,2097152);const store=await requireStore(b.store_id,user,'quotes');const data=checkedQuote(b.data);
 if(b.source_records!==undefined){if(!Array.isArray(b.source_records)||!b.source_records.length||b.source_records.length>11||b.source_records.some((v:any)=>!uuid(v.id)||!Number.isSafeInteger(v.revision)||v.revision<1)||new Set(b.source_records.map((v:any)=>v.id)).size!==b.source_records.length)throw new PortalError(400,'Revisa las cotizaciones elegidas.');const id=await supa('/rest/v1/rpc/rh_create_record_comparison',{method:'POST',body:JSON.stringify({p_store:store.id,p_data:data,p_sources:b.source_records,p_user:user.id})});const saved=await supa('/rest/v1/rh_quote_boards?id=eq.'+id+'&select='+fields);return json({board:saved[0]},201);}
 const rows=await supa('/rest/v1/rh_quote_boards?select='+fields,{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({store_id:store.id,title:data.title,data,published:false,revision:1})});return json({board:rows[0]},201);
 }
 if(!uuid(p[1]))throw new PortalError(404,'Comparativo no disponible.');
 const rows=await supa('/rest/v1/rh_quote_boards?id=eq.'+p[1]+'&deleted_at=is.null&select='+fields);const board=rows[0];if(!board||(!board.published&&user.app_metadata.role!=='admin'))throw new PortalError(404,'Comparativo no disponible.');await requireStore(board.store_id,user,'quotes');
 if(p.length===4&&p[2]==='approvals'&&method==='GET'){
 if(!uuid(p[3]))throw new PortalError(404,'Autorización no disponible.');const rows=await supa('/rest/v1/rh_quote_approvals?board_id=eq.'+board.id+'&id=eq.'+p[3]+'&select=id,board_revision,offer_id,approved_name,approved_at,snapshot');if(!rows[0])throw new PortalError(404,'Autorización no disponible.');return json({approval:rows[0]});
 }
 if(p.length===2&&method==='GET'){
 const approvals=await supa('/rest/v1/rh_quote_approvals?board_id=eq.'+board.id+'&select=id,board_revision,offer_id,approved_name,approved_at&order=approved_at.desc');const files=await supa('/rest/v1/rh_quote_files?board_id=eq.'+board.id+'&select=id,filename,created_at&order=created_at.asc');return json({board,approvals,files});
 }
 if(p.length===2&&method==='DELETE'){
 membership(user,true);const b=await bodyJSON(r);if(b.confirm_title!==board.title)throw new PortalError(400,'Confirma el nombre del comparativo.');if(b.revision!==board.revision)throw new PortalError(409,'El comparativo cambió. Actualiza antes de eliminar.');
 await supa('/rest/v1/rpc/rh_remove_quote',{method:'POST',body:JSON.stringify({p_board:board.id,p_revision:board.revision,p_user:user.id})});return json({ok:true});
 }
 if(p.length===2&&method==='PATCH'){
 membership(user,true);const b=await bodyJSON(r,2097152);if(!Number.isSafeInteger(b.revision)||b.revision!==board.revision)throw new PortalError(409,'El comparativo cambió. Actualiza antes de editar.');const data=checkedQuote(b.data);
 const updated=await supa('/rest/v1/rh_quote_boards?id=eq.'+board.id+'&deleted_at=is.null&revision=eq.'+b.revision+'&select='+fields,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({data,title:data.title,published:false,revision:b.revision+1,updated_at:new Date().toISOString()})});
 if(!updated?.length)throw new PortalError(409,'El comparativo cambió. Actualiza antes de editar.');return json({board:updated[0]});
 }
 if(p.length===3&&p[2]==='publish'&&method==='POST'){
 membership(user,true);const b=await bodyJSON(r);if(b.revision!==board.revision)throw new PortalError(409,'El comparativo cambió. Actualiza antes de publicar.');
 if(!board.data.requests?.length||!board.data.offers?.length)throw new PortalError(400,'Agrega la solicitud y al menos un proveedor.');
 const updated=await supa('/rest/v1/rh_quote_boards?id=eq.'+board.id+'&deleted_at=is.null&revision=eq.'+b.revision+'&select='+fields,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({published:true})});if(!updated?.length)throw new PortalError(409,'El comparativo cambió. Actualiza antes de publicar.');return json({board:updated[0]});
 }
 if(p.length===3&&p[2]==='approve'&&method==='POST'){
 if(user.app_metadata.role!=='admin'&&!quoteStoreIds(user,true).includes(board.store_id))throw new PortalError(403,'Tu usuario puede consultar, pero no autorizar cotizaciones.');
 const b=await bodyJSON(r);if(!board.published||b.revision!==board.revision)throw new PortalError(409,'La versión del comparativo cambió. Actualiza antes de autorizar.');
 const data=checkedQuote(board.data),offer=data.offers.find(v=>v.id===b.offer_id);if(!offer)throw new PortalError(404,'Proveedor no disponible.');const totals=qTotals(data,offer);
 if(totals.errors.length)throw new PortalError(400,totals.errors.join('. '));if(b.confirm!==true||totals.missing.length&&b.confirm_partial!==true)throw new PortalError(400,'Confirma la autorización y los conceptos que quedan fuera.');
 const approval=await supa('/rest/v1/rpc/rh_approve_quote',{method:'POST',body:JSON.stringify({p_board:board.id,p_revision:board.revision,p_offer:offer.id,p_user:user.id,p_name:safeUser(user).name,p_partial:totals.missing.length>0})});return json({ok:true,approval});
 }
 throw new PortalError(404,'Ruta no encontrada.');
 }
 if(p[0]==='dashboard-templates'){
 requireModule(user,'dashboard','create');
 if(route==='dashboard-templates'&&method==='GET'){
 const cursor=new URL(r.url).searchParams.get('before');
 if(cursor&&!uuid(cursor))throw new PortalError(400,'Página de machotes no válida.');
 const rows=await supa('/rest/v1/rh_dashboard_templates?select=id,name,item_count,created_at&order=id.desc&limit=100'+(cursor?'&id=lt.'+cursor:''));
 return json({templates:rows,next:rows.length===100?rows.at(-1).id:null});
 }
 if(route==='dashboard-templates'&&method==='POST'){
 const b=await bodyJSON(r);const store=await requireStore(b.store_id,user);
 const name=typeof b.name==='string'?b.name.trim():'';if(!name||name.length>100)throw new PortalError(400,'Escribe un nombre de hasta 100 caracteres para el machote.');
 const rows=await supa('/rest/v1/rh_dashboards?store_id=eq.'+store.id+'&select=items,revision');const source=rows[0];
 if(!source)throw new PortalError(404,'Primero inicia el dashboard de esta tienda.');
 if(source.revision!==b.revision)throw new PortalError(409,'El dashboard cambió. Actualiza antes de guardar el machote.');
 const items=cleanDashboardTemplate(source.items);
 const saved=await supa('/rest/v1/rh_dashboard_templates?select=id,name,item_count,created_at',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({name,items,item_count:items.length,created_by:user.id})});
 return json({template:saved[0]},201);
 }
 if(p.length===3&&p[2]==='apply'&&method==='POST'){
 if(!uuid(p[1]))throw new PortalError(404,'Machote no disponible.');
 const b=await bodyJSON(r);const store=await requireStore(b.store_id,user);
 if(b.revision!==null&&b.confirm_replace!==true)throw new PortalError(400,'Confirma que deseas reemplazar el dashboard de destino.');
 const rows=await supa('/rest/v1/rh_dashboard_templates?id=eq.'+p[1]+'&select=items');if(!rows[0])throw new PortalError(404,'Machote no disponible.');
 const items=cleanDashboardTemplate(rows[0].items);
 await authorizeDashboardWrite(user,store.id,b.revision,items);
 const dashboard=await writeDashboard(store.id,user.id,b.revision,items);
 return json({dashboard});
 }
 throw new PortalError(404,'Ruta no encontrada.');
 }
 if(p[0]==='stores'&&p.length===3&&p[2]==='dashboard'&&['GET','POST','PATCH'].includes(method)){
 // Validate role before processing mutations and always re-check the store grant.
 requireModule(user,'dashboard','view');
 if(method!=='GET'&&!(['create','edit','delete'] as const).some(a=>modulePermission(user,'dashboard',a)))throw new PortalError(403,'No tienes permiso para modificar el dashboard.');
 const store=await requireStore(p[1],user);
 const path='/rest/v1/rh_dashboards';const fields='store_id,revision,items,updated_at';
 if(method==='GET'){const rows=await supa(path+'?store_id=eq.'+store.id+'&select='+fields);return json({dashboard:rows[0]||null});}
 const b=await bodyJSON(r,262144);const items=validateDashboard(b.items);
 if(method==='POST'&&b.revision!==null||method==='PATCH'&&b.revision===null)throw new PortalError(400,'Versión del dashboard no válida.');
 await authorizeDashboardWrite(user,store.id,b.revision,items);
 const dashboard=await writeDashboard(store.id,user.id,b.revision,items);
 return json({dashboard},method==='POST'?201:200);
 }
 if(route==='documents'&&method==='GET'){
 const q=new URL(r.url).searchParams,id=q.get('store'),receiving=q.get('scope')==='receiving';if(receiving)requireModule(user,'receiving','view');if(!id)return json({documents:[]});const store=await requireStore(id,user);await refreshStoreDocuments(store);
 const fields='id,title,filename,category,size,modified_at,published,store_id,revision';
 const rows=await supa('/rest/v1/rh_documents?select='+fields+'&store_id=eq.'+id+'&category=in.(Planogramas,Listados)'+(user.app_metadata.role==='admin'||receiving&&modulePermission(user,'receiving','edit')?'':'&published=eq.true')+'&order=modified_at.desc&limit=5000');
 return json({documents:rows.filter((d:any)=>sectionName(d.category)===fileSection(String(d.filename))&&fileSection(String(d.filename))!==null&&(!receiving||receivingBaseName(d.filename))&&(!receivingBaseName(d.filename)||modulePermission(user,'receiving','view')))});}
 if(p[0]==='documents'&&p.length===3&&p[2]==='delivery'&&method==='POST'){
 const d=await documentRecord(p[1],user);if(!receivingBaseName(d.filename)&&(d.category==='Listados'||new URL(r.url).searchParams.has('download')))requireDownload(user,'library');return json({url:await dropboxDelivery(d.dropbox_id,d.revision)});}
 if(p[0]==='documents'&&p[1]&&p[2]==='link'&&method==='POST'){
 await documentRecord(p[1],user);const token=crypto.randomUUID()+crypto.randomUUID();
 const expires=Date.now()+15*60*1000;await transient('file:'+await digest(token),{uid:user.id,doc:p[1],expires});
 const url=endpoint(r)+'/documents/'+p[1]+'/file?ticket='+encodeURIComponent(token);return json({url,download:url+'&download=1',expires});}
 if(p[0]==='documents'&&p.length===2&&method==='DELETE'){
 if(!uuid(p[1]))throw new PortalError(404,'Documento no encontrado.');const b=await bodyJSON(r);const receiving=b.scope==='receiving';if(receiving)requireModule(user,'receiving','delete');else membership(user,true);
 const rows=await supa('/rest/v1/rh_documents?id=eq.'+p[1]+'&select=id,dropbox_id,filename,store_id,category');const d=rows[0];if(!d)return json({ok:true});
 const store=await requireStore(d.store_id,user);
 if(receiving&&(d.category!=='Listados'||!receivingBaseName(d.filename)))throw new PortalError(403,'Solo puedes eliminar la base de ubicación autorizada.');
 if(b.confirm_filename!==d.filename)throw new PortalError(409,'El archivo cambió. Actualiza la biblioteca y confirma de nuevo.');
 if(!sectionName(d.category)||fileSection(d.filename)!==sectionName(d.category))throw new PortalError(400,'Solo se pueden eliminar PDF de planogramas y Excel de listados.');
 let file:any;try{file=await dbx('files/get_metadata',{path:d.dropbox_id});}catch(error){if(!(error instanceof DropboxNotFound))throw error;}
 if(file){
 const folder=await liveFolder(store);const section=sectionForPath(String(file.path_lower||''),folder.path_lower,String(file.name));
 if(file['.tag']!=='file'||section!==sectionName(d.category))throw new PortalError(404,'El archivo cambió de ubicación. Sincroniza Dropbox antes de eliminarlo.');
 if(file.name!==b.confirm_filename)throw new PortalError(409,'El nombre del archivo cambió. Sincroniza y confirma de nuevo.');
 if(receiving&&b.revision!==file.rev)throw new PortalError(409,'La base cambió. Actualiza y confirma de nuevo.');
 if(typeof file.rev!=='string'||!/^[a-f0-9]{9,}$/i.test(file.rev))throw new PortalError(502,'No se pudo verificar la versión del archivo. Intenta nuevamente.');
 // Pin the file ID and revision. Dropbox parent_rev does not permit folder deletion.
 try{await dbx('files/delete_v2',{path:d.dropbox_id,parent_rev:file.rev});}catch(error){if(!(error instanceof DropboxNotFound))throw error;}
 }
 // Retry-safe cleanup if Dropbox deletion succeeded but the prior database call failed.
 await supa('/rest/v1/rh_documents?id=eq.'+p[1],{method:'DELETE'});return json({ok:true});}
 if(p[0]==='documents'&&p[1]&&method==='PATCH'){
 await requireUser(r,true);if(!/^[a-f0-9-]{36}$/.test(p[1]))throw new PortalError(404,'Documento no encontrado.');const b:any=await bodyJSON(r);
 if(typeof b.published!=='boolean')throw new PortalError(400,'Estado no válido.');
 await supa('/rest/v1/rh_documents?id=eq.'+p[1],{method:'PATCH',body:JSON.stringify({published:b.published})});return json({ok:true});}
 if(route==='sync'&&method==='POST'){const b:any=await bodyJSON(r);return json(await syncBatch(typeof b.cursor==='string'?b.cursor:undefined));}
 if(route==='connections'&&method==='GET'){
 let database=false,connected=false;try{await supa('/rest/v1/rh_documents?select=id&limit=1');database=true;connected=!!(config().refresh||await setting('dropbox_refresh'));}catch{}
 return json({auth:true,database,dropboxApp:!!(config().dbxKey&&config().dbxSecret),dropbox:connected,root:config().root,secret:!!config().secret});}
 if(route==='dropbox/connect'&&method==='POST'){
 const c=config();if(!c.dbxKey||!c.dbxSecret||!c.secret)throw new PortalError(503,'Configura primero los secretos de Dropbox.');
 const nonce=crypto.randomUUID(),expires=Date.now()+600000;
 await transient('oauth:'+nonce,{uid:user.id,expires});const state=await seal('oauth',{nonce,uid:user.id,expires,frontend:FRONTENDS[r.headers.get('origin')||'']||FRONTEND});
 const url='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:c.dbxKey,response_type:'code',token_access_type:'offline',redirect_uri:endpoint(r)+'/dropbox/callback',state});
 return json({url});}
 if(route==='users'&&method==='GET'){
 let all:any[]=[];for(let page=1;page<=20;page++){const d=await supa('/auth/v1/admin/users?page='+page+'&per_page=100');all.push(...d.users);if(d.users.length<100)break;}
 return json({users:all.filter(u=>u.app_metadata?.rh_portal).map(safeUser)});}
 if(route==='users'&&method==='POST'){
 await requireUser(r,true);
 const b:any=await bodyJSON(r);const viewerRole=b.role==='viewer';const assignedStores=viewerRole?[]:await validateStoreIds(b.store_ids??[]);const quotePermissions=viewerRole?{quote_view_store_ids:[],quote_approve_store_ids:[]}:await validateQuotePermissions(b);if(typeof b.password!=='string'||b.password.length<12||b.password.length>256)throw new PortalError(400,'La contraseña debe tener entre 12 y 256 caracteres.');
 const modulePermissions=b.module_permissions===undefined?{}:validateModuleGrants(b.module_permissions);const moduleAccess=b.module_access===undefined?{}:validateModuleSwitches(b.module_access,menuModules);const moduleDownloads=b.module_downloads===undefined?{}:validateModuleSwitches(b.module_downloads,downloadModules);
 const accessoryPermissions={accessories_view_all:b.accessories_view_all===true||b.accessories_create===true||b.accessories_edit===true||b.accessories_delete===true,accessories_create:b.accessories_create===true,accessories_edit:b.accessories_edit===true,accessories_delete:b.accessories_delete===true};
 const u=await supa('/auth/v1/admin/users',{method:'POST',body:JSON.stringify({email:email(b.username),password:b.password,email_confirm:true,user_metadata:{name:String(b.name||b.username).slice(0,100)},app_metadata:{rh_portal:true,role:b.role==='admin'?'admin':viewerRole?'viewer':'reader',disabled:false,module_permissions:viewerRole?{}:modulePermissions,module_access:viewerRole?{}:moduleAccess,module_downloads:viewerRole?{}:moduleDownloads,graphics_access:viewerRole?false:b.graphics_access===true||b.graphics_manage===true,graphics_manage:viewerRole?false:b.graphics_manage===true,...(viewerRole?{accessories_view_all:true,accessories_create:false,accessories_edit:false,accessories_delete:false}:accessoryPermissions),...quotePermissions,mounting_worker_store_ids:viewerRole?[]:await validateStoreIds(b.mounting_worker_store_ids??[]),mounting_supervisor_store_ids:viewerRole?[]:await validateStoreIds(b.mounting_supervisor_store_ids??[]),exhibit_store_ids:viewerRole?[]:await validateStoreIds(b.exhibit_store_ids??[]),exhibit_edit_store_ids:[],exhibit_mount_view:!viewerRole&&b.exhibit_mount_view===true,exhibit_mount_edit:!viewerRole&&b.exhibit_mount_edit===true,exhibit_mount_export:!viewerRole&&b.exhibit_mount_export===true,store_ids:assignedStores}})});
 return json({user:safeUser(u)},201);}
 if(p[0]==='users'&&p.length===2&&(method==='PATCH'||method==='DELETE')){
 await requireUser(r,true);
 if(!/^[a-f0-9-]{36}$/.test(p[1]))throw new PortalError(404,'Usuario no encontrado.');
 const target=await supa('/auth/v1/admin/users/'+p[1]);if(!target.app_metadata?.rh_portal)throw new PortalError(404,'Usuario no encontrado.');
 const b:any=await bodyJSON(r);
 if(method==='DELETE'){
 if(user.id===p[1])throw new PortalError(400,'No puedes eliminar tu propio acceso.');
 if(b.confirm_username!==target.email?.split('@')[0])throw new PortalError(400,'Escribe el usuario exacto para confirmar la eliminación.');
 await supa('/auth/v1/admin/users/'+p[1],{method:'DELETE',body:JSON.stringify({should_soft_delete:false})});return json({ok:true});}
 if(user.id===p[1]&&(b.enabled===false||(b.role!==undefined&&b.role!=='admin')))throw new PortalError(400,'No puedes desactivar tu acceso ni quitarte el permiso de administrador.');
 const changes:any={};
 if(b.username!==undefined){const nextEmail=email(b.username);if(nextEmail!==target.email){changes.email=nextEmail;changes.email_confirm=true;}}
 if(b.name!==undefined){if(typeof b.name!=='string'||!b.name.trim()||b.name.trim().length>100)throw new PortalError(400,'Escribe un nombre de hasta 100 caracteres.');changes.user_metadata={...target.user_metadata,name:b.name.trim()};}
 if(b.role!==undefined&&b.role!=='admin'&&b.role!=='reader'&&b.role!=='viewer')throw new PortalError(400,'Permisos no válidos.');
 if(b.store_ids!==undefined)changes.app_metadata={...target.app_metadata,store_ids:await validateStoreIds(b.store_ids)};
 if(b.quote_view_store_ids!==undefined||b.quote_approve_store_ids!==undefined||b.quote_approval!==undefined){changes.app_metadata={...(changes.app_metadata||target.app_metadata),...await validateQuotePermissions(b,target.app_metadata)};}
 for(const key of ['mounting_worker_store_ids','mounting_supervisor_store_ids'])if(b[key]!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),[key]:await validateStoreIds(b[key])};
 if(b.exhibit_store_ids!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),exhibit_store_ids:await validateStoreIds(b.exhibit_store_ids)};
 for(const key of ['exhibit_mount_view','exhibit_mount_edit','exhibit_mount_export'])if(b[key]!==undefined){if(typeof b[key]!=='boolean')throw new PortalError(400,'Permiso de montaje no válido.');changes.app_metadata={...(changes.app_metadata||target.app_metadata),[key]:b[key]};}
 if(b.graphics_access!==undefined){if(typeof b.graphics_access!=='boolean')throw new PortalError(400,'Permiso de Gráficos no válido.');changes.app_metadata={...(changes.app_metadata||target.app_metadata),graphics_access:b.graphics_access,...(!b.graphics_access?{graphics_manage:false}:{})};}
 if(b.graphics_manage!==undefined){if(typeof b.graphics_manage!=='boolean')throw new PortalError(400,'Permiso de administración de gráficos no válido.');changes.app_metadata={...(changes.app_metadata||target.app_metadata),graphics_manage:b.graphics_manage,...(b.graphics_manage?{graphics_access:true}:{})};}
 if(['accessories_view_all','accessories_create','accessories_edit','accessories_delete'].some(k=>b[k]!==undefined)){
  for(const key of ['accessories_view_all','accessories_create','accessories_edit','accessories_delete'])if(b[key]!==undefined&&typeof b[key]!=='boolean')throw new PortalError(400,'Permiso de Accesorios no válido.');
  const next={...(changes.app_metadata||target.app_metadata),...Object.fromEntries(['accessories_view_all','accessories_create','accessories_edit','accessories_delete'].filter(k=>b[k]!==undefined).map(k=>[k,b[k]]))};
  if(next.accessories_create||next.accessories_edit||next.accessories_delete)next.accessories_view_all=true;
  changes.app_metadata=next;
 }
 if(b.module_access!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),module_access:validateModuleSwitches(b.module_access,menuModules,target.app_metadata?.module_access)};
 if(b.module_downloads!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),module_downloads:validateModuleSwitches(b.module_downloads,downloadModules,target.app_metadata?.module_downloads)};
 if(b.module_permissions!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),module_permissions:validateModuleGrants(b.module_permissions,target.app_metadata?.module_permissions)};
 if(typeof b.enabled==='boolean'||b.role!==undefined)changes.app_metadata={...(changes.app_metadata||target.app_metadata),...(typeof b.enabled==='boolean'?{disabled:!b.enabled}:{}),...(b.role!==undefined?{role:b.role}:{})};
 if(b.role==='viewer')changes.app_metadata={...(changes.app_metadata||target.app_metadata),role:'viewer',module_permissions:{},module_access:{},module_downloads:{},mounting_worker_store_ids:[],mounting_supervisor_store_ids:[],store_ids:[],quote_view_store_ids:[],quote_approve_store_ids:[],exhibit_store_ids:[],exhibit_edit_store_ids:[],exhibit_mount_view:false,exhibit_mount_edit:false,exhibit_mount_export:false,graphics_access:false,graphics_manage:false,accessories_view_all:true,accessories_create:false,accessories_edit:false,accessories_delete:false};
 if(b.password!==undefined){if(typeof b.password!=='string'||b.password.length<12||b.password.length>256)throw new PortalError(400,'Usa una contraseña de entre 12 y 256 caracteres.');changes.password=b.password;}
 if(!Object.keys(changes).length)throw new PortalError(400,'No hay cambios para guardar.');
 const u=await supa('/auth/v1/admin/users/'+p[1],{method:'PUT',body:JSON.stringify(changes)});return json({user:safeUser(u)});}
 if(p[0]==='upload'&&method==='POST'){
 if(route==='upload/start'){
 const b:any=await bodyJSON(r);const name=String(b.filename||'').normalize('NFC');const category=sectionName(b.category);const type=fileSection(name);
 const receiving=b.scope==='receiving';if(receiving){requireModule(user,'receiving',b.replace_document?'edit':'create');if(category!=='Listados'||!receivingBaseName(name)||!b.replace_document&&name!=='Base recepción.xlsx')throw new PortalError(403,'Solo puedes subir la base de ubicación de mercancía.');}else membership(user,true);
 if(!type||/[\/\\\u0000-\u001f]/.test(name)||name.length>180||name==='..'||!name)throw new PortalError(400,'Selecciona un PDF, XLSX o XLS con un nombre válido.');
 if(!category||category!==type)throw new PortalError(400,'Planogramas admite solo PDF; Listados admite solo Excel (XLSX o XLS).');
 const root=config().root;if(!root.startsWith('/')||root==='/')throw new PortalError(503,'Selecciona una carpeta dedicada para el portal.');
 const store=await requireStore(b.store_id,user);if(receiving&&!b.replace_document){await refreshStoreDocuments(store);const existing=await supa('/rest/v1/rh_documents?store_id=eq.'+store.id+'&category=eq.Listados&select=filename');if(existing.some((d:any)=>receivingBaseName(d.filename)))throw new PortalError(409,'Ya existe una base. Se requiere permiso de modificación para reemplazarla.');}
 const storeFolder=await liveFolder(store);const folder=storeFolder.path_display+'/'+category.toLowerCase();
 try{await dbx('files/create_folder_v2',{path:folder,autorename:false});}catch(e){if(e instanceof PortalError&&e.message.includes('ocupado'))throw e;await dbx('files/get_metadata',{path:folder});}
 let replaceRevision:string|undefined,replaceId:string|undefined;
 if(b.replace_document){
  if(category!=='Listados'||!/^listadocodigosxgondola|^listadocodigosporgondola|^baserecepcion/.test(name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''))||!/\.xlsx$/i.test(name))throw new PortalError(400,'Selecciona la base XLSX de ubicación de mercancía.');
  const doc=await documentRecord(String(b.replace_document),user);if(doc.store_id!==store.id||doc.filename!==name)throw new PortalError(409,'La base cambió de nombre o tienda. Actualiza antes de subir.');
  const meta=await dbx('files/get_metadata',{path:doc.dropbox_id});
  if(typeof b.replace_revision!=='string'||b.replace_revision!==meta.rev)throw new PortalError(409,'Otra persona modificó la base. Actualiza antes de reemplazarla.');
  replaceRevision=meta.rev;replaceId=meta.id;
 }
 const response=await content('files/upload_session/start',{close:false},new Uint8Array());const d=await response.json() as any;
 const ticket=await seal('upload',{sid:d.session_id,path:folder+'/'+name,section:category,uid:user.id,store_id:store.id,replaceRevision,replaceId,receiving,expires:Date.now()+3600000});return json({ticket});}
 if(route==='upload/chunk'||route==='upload/finish'){
 const ticket=r.headers.get('X-Upload-Ticket');if(!ticket)throw new PortalError(400,'Falta la sesión de subida.');
 const t=await unseal('upload',ticket);if(t.receiving)requireModule(user,'receiving',t.replaceId?'edit':'create');else membership(user,true);const uploadStore=await requireStore(t.store_id,user);const uploadFolder=await liveFolder(uploadStore);if(!sectionForPath(String(t.path),uploadFolder.path_lower,String(t.path).split('/').at(-1)||''))throw new PortalError(403,'La tienda cambió. Inicia otra vez la subida.');if(t.uid!==user.id||t.expires<Date.now())throw new PortalError(403,'La sesión de subida venció.');
 const offset=Number(r.headers.get('X-Upload-Offset'));if(!Number.isSafeInteger(offset)||offset<0)throw new PortalError(400,'Posición de subida no válida.');
 const length=Number(r.headers.get('content-length'));if(length>8*1024*1024)throw new PortalError(413,'El bloque es demasiado grande.');
 const bytes=await bounded(r,8*1024*1024);const data=bytes.buffer;if(data.byteLength>8*1024*1024)throw new PortalError(413,'El bloque es demasiado grande.');
 if(offset===0&&data.byteLength){
 const name=String(t.path).split('/').at(-1)||'';const head=new Uint8Array(data);const pdf=/\.pdf$/i.test(name)&&new TextDecoder().decode(data.slice(0,5))==='%PDF-';
 const xlsx=/\.xlsx$/i.test(name)&&[0x50,0x4b,0x03,0x04].every((v,i)=>head[i]===v);
 const xls=/\.xls$/i.test(name)&&[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((v,i)=>head[i]===v);
 if(!pdf&&!xlsx&&!xls)throw new PortalError(400,'El contenido del archivo no corresponde al formato PDF o Excel seleccionado.');}

 if(route==='upload/finish'&&offset===0&&data.byteLength===0)throw new PortalError(400,'El archivo está vacío.');
 if(route==='upload/chunk'){await content('files/upload_session/append_v2',{cursor:{session_id:t.sid,offset},close:false},data);return json({ok:true});}
 if(t.replaceId){const current=await dbx('files/get_metadata',{path:t.replaceId});if(current.rev!==t.replaceRevision||current.path_lower!==String(t.path).toLowerCase())throw new PortalError(409,'La base cambió durante la subida. Actualiza y vuelve a intentarlo.');}
 const upstream=await content('files/upload_session/finish',{cursor:{session_id:t.sid,offset},commit:{path:t.path,mode:t.replaceRevision?{'.tag':'update',update:t.replaceRevision}:'add',autorename:!t.replaceRevision&&!t.receiving,mute:false,strict_conflict:!!t.replaceRevision||!!t.receiving}},data);
 const rec=await record(await upstream.json());if(rec)await supa('/rest/v1/rh_documents?on_conflict=dropbox_id',{method:'POST',headers:{Prefer:'resolution=merge-duplicates'},body:JSON.stringify(t.receiving?{...rec,published:true}:rec)});
 await setting('library-sync:'+t.store_id,'0');return json({ok:true});}}
 throw new PortalError(404,'Ruta no encontrada.');
 }catch(e){if(e instanceof PortalError)return json({error:e.message},e.status);return json({error:'No se pudo completar la solicitud. Intenta nuevamente.'},500);}
}
export async function handle(r:Request){
 const response=await handleRequest(r);
 const headers=new Headers(response.headers);
 const origin=r.headers.get('origin');
 // Resolve CORS per request, including errors and streamed file responses.
 // Never store the caller's origin in shared mutable state.
 if(allowedOrigin(origin))headers.set('Access-Control-Allow-Origin',origin!);
 else if(origin)headers.delete('Access-Control-Allow-Origin');
 headers.set('Vary',Array.from(new Set((headers.get('Vary')||'').split(',').map(v=>v.trim()).filter(Boolean).concat('Origin'))).join(', '));
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
Deno.serve(handle);




