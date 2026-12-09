import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const ts=createRequire(new URL('../source/package.json',import.meta.url))('typescript');
const env={SUPABASE_URL:'https://project.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',DROPBOX_APP_KEY:'key',DROPBOX_APP_SECRET:'secret',DROPBOX_REFRESH_TOKEN:'refresh'};
let handler;globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
const src=readFileSync(new URL('./retailhub-documents.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},reportDiagnostics:true});assert.equal(compiled.diagnostics.length,0);
await import('data:text/javascript;base64,'+Buffer.from(compiled.outputText).toString('base64'));
const id='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222';let permission,role='admin',row=null,files=[],calls=[];
globalThis.fetch=async(url,init)=>{
 const u=new URL(url),p=u.pathname,h=new Headers(init.headers),method=init.method||'GET';
 calls.push(p);const ok=x=>Response.json(x);const b=typeof init.body==='string'?JSON.parse(init.body):{};
 if(p==='/auth/v1/admin/users/'+fid){if(method==='PUT'){assert.equal(b.app_metadata.provider_document_permission,'view');assert.equal(b.app_metadata.role,'reader');return ok({id:fid});}return ok({id:fid,app_metadata:{rh_portal:true,role:'reader',graphics_access:true}});}
 if(p==='/auth/v1/user')return ok({id,app_metadata:{rh_portal:true,role,provider_document_permission:permission}});
 if(p==='/rest/v1/rh_provider_documents'){
  if(method==='POST'){row={...b,id,closed:false,updated_at:'2026-12-09T00:00:00Z'};return ok([row]);}
  if(method==='PATCH'){row={...row,...b};return ok([row]);}
  return ok(row?[row]:[]);
 }
 if(p==='/rest/v1/rh_provider_document_files'){
  if(method==='POST'){files.push({...b,id:fid});return ok(files);}
  if(method==='PATCH'){files[0]={...files[0],...b};return ok(files);}
  return ok(u.searchParams.has('archived_at')?files.filter(f=>!f.archived_at):files);
 }
 if(p==='/oauth2/token')return ok({access_token:'fake',expires_in:3600});
 if(p==='/2/files/create_folder_v2')return ok({});
 if(p==='/2/files/upload'){assert.match(JSON.parse(h.get('Dropbox-API-Arg')).path,/Control documental\/.*\/invoice\/.*_factura.xml$/);return ok({id:'id:file',rev:'r1'});}
 if(p==='/2/files/get_temporary_link')return ok({link:'https://unit-test.dl.dropboxusercontent.com/file',metadata:{rev:'r1'}});
 throw Error(p);
};
const req=(route='',method='GET',data)=>handler(new Request('https://project.supabase.co/functions/v1/retailhub-documents/provider-documents'+route,{method,headers:{Authorization:'Bearer valid'},...(data!==undefined?{body:typeof data==='string'?data:JSON.stringify(data)}:{})}));
role='reader';assert.equal((await req()).status,403);assert.equal((await req('/'+fid+'/delivery','POST',{})).status,403);
role='admin';assert.equal((await req('','POST',{project:'Martín Carrera',provider:'Proveedor',description:'Impresiones'})).status,201);
assert.equal((await req('/'+id+'/upload?slot=invoice&name=bad.exe','POST','abc')).status,400);
assert.equal((await req('/'+id+'/upload?slot=invoice&name=factura.xml','POST','<xml/>')).status,201);
assert.equal((await (await req('/'+fid+'/delivery','POST',{})).json()).url,'https://unit-test.dl.dropboxusercontent.com/file');
assert.equal((await req('/'+id,'PATCH',{closed:true,updated_at:'wrong'})).status,409);
assert.equal((await req('/'+id,'PATCH',{closed:true,updated_at:row.updated_at})).status,200);assert.equal(row.closed,true);
assert.equal((await req('/'+id+'/upload?slot=invoice&name=factura.xml','POST','<xml/>')).status,409);
assert.equal((await req('/'+id,'PATCH',{closed:false,updated_at:row.updated_at})).status,200);assert.equal(row.closed,false);
role='reader';permission='view';
assert.equal((await req()).status,200);assert.equal((await req('/'+fid+'/delivery','POST',{})).status,200);
assert.equal((await req('','POST',{project:'X',provider:'Y'})).status,403);
assert.equal((await req('/'+id,'PATCH',{closed:true,updated_at:row.updated_at})).status,403);
assert.equal((await req('/'+id+'/upload?slot=invoice&name=factura.xml','POST','<xml/>')).status,403);
assert.equal((await req('/'+fid+'/archive','PATCH',{})).status,403);
permission='edit';assert.equal((await req('/'+fid+'/archive','PATCH',{})).status,200);
assert.ok(files[0].archived_at);assert.equal((await req('/'+fid+'/delivery','POST',{})).status,404);
assert.equal((await (await req()).json()).files.length,0);
permission='none';assert.equal((await req()).status,403);
role='admin';assert.equal((await req()).status,200);
permission=undefined;assert.equal((await req()).status,200);assert.ok(!calls.includes('/2/files/download'));console.log('Control documental: permisos, carga, descarga Dropbox, cierre y reapertura OK');

const perms=()=>handler(new Request('https://project.supabase.co/functions/v1/retailhub-documents/permissions/'+fid,{method:'PATCH',headers:{Authorization:'Bearer valid'},body:JSON.stringify({permission:'view'})}));
role='reader';permission='edit';assert.equal((await perms()).status,403);
role='admin';assert.equal((await perms()).status,200);
