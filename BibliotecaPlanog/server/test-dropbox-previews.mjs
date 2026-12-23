import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const ts=createRequire(new URL('../source/package.json',import.meta.url))('typescript');
const environment={SUPABASE_URL:'https://project.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',DROPBOX_APP_KEY:'key',DROPBOX_APP_SECRET:'secret',DROPBOX_REFRESH_TOKEN:'refresh'};
let handler;
globalThis.Deno={env:{get:key=>environment[key]},serve:fn=>{handler=fn;}};
const source=readFileSync(new URL('./retailhub-api.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}});
await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));

const files=new Set();
const calls=[];
let role='admin',rev='revision1',name='vinil.png',size=2_000_000,location='/retail hub/gráficos/pasillo/';
const doc='11111111-1111-4111-8111-111111111111';
const store='22222222-2222-4222-8222-222222222222';
let published=true,storeAccess=true;
const direct='https://unit-test.dl.dropboxusercontent.com/file';
globalThis.fetch=async (url,init)=>{
 const {pathname}=new URL(url);
 calls.push(pathname);
 const args=JSON.parse(new Headers(init?.headers).get('Dropbox-API-Arg')||
  (new Headers(init?.headers).get('Content-Type')==='application/json'?(init.body||'{}'):'{}'));
 const ok=(body,status=200)=>Response.json(body,{status});
 if(pathname==='/auth/v1/user')return ok({id:'viewer',app_metadata:{rh_portal:true,role,graphics_access:role==='reader',store_ids:storeAccess?[store]:[]}});
 if(pathname==='/oauth2/token')return ok({access_token:'fake',expires_in:3600});
 if(pathname==='/rest/v1/rh_settings')return ok([{value:JSON.stringify({'id:graphic':['Vinil','PVC',20,10,1]})}]);
 if(pathname==='/rest/v1/rh_documents')return ok([{dropbox_id:'id:planogram',filename:'Plano.pdf',published,store_id:store,category:'Planogramas'}]);
 if(pathname==='/rest/v1/rh_stores')return ok([{id:store,enabled:true,dropbox_id:'id:store'}]);
 if(pathname==='/2/files/get_metadata'&&args.path==='id:store')return ok({'.tag':'folder',path_lower:'/retail hub/portal/tienda'});
 if(pathname==='/2/files/get_metadata'&&args.path==='id:planogram')return ok({'.tag':'file',rev,name:'Plano.pdf',path_lower:'/retail hub/portal/tienda/planogramas/plano.pdf'});
 if(pathname==='/2/files/get_metadata')return ok({'.tag':'file',id:args.path,name,rev,size,path_lower:location+name});
 if(pathname==='/2/files/get_temporary_link'){
  return ['id:graphic','id:planogram'].includes(args.path)||files.has(args.path)?ok({link:direct,metadata:{rev}}):ok({error_summary:'path/not_found/'},409);
 }
 if(pathname==='/2/files/get_thumbnail_v2'){
  assert.equal(args.resource.path,location+name);
  assert.equal(new Headers(init.headers).has('Content-Type'),false);
  assert.equal(args.size['.tag'],'w256h256');
  return new Response('mock jpg',{headers:{'Dropbox-API-Result':JSON.stringify({file_metadata:{id:'id:graphic',rev}})}});
 }
 if(pathname==='/2/files/upload'){
  assert.match(args.path,/^\/Retail Hub\/_vistas_previas\/[a-f0-9]{64}\.jpg$/i);
  assert.equal(new TextDecoder().decode(init.body),'mock jpg');
  files.add(args.path);
  return ok({path_display:args.path});
 }
 throw Error('Unexpected request: '+pathname);
};
const request=(route,revision=rev)=>handler(new Request('https://project.supabase.co/functions/v1/retailhub-api/graphics/'+route,{
 method:'POST',headers:{Authorization:'Bearer valid','Content-Type':'application/json'},body:JSON.stringify({id:'id:graphic',revision})
}));
const first=await request('preview');
assert.equal(first.status,200,JSON.stringify({calls,body:await first.clone().text()}));
assert.deepEqual(await first.json(),{url:direct});
assert.equal((await request('preview')).status,200);
assert.equal(calls.filter(p=>p==='/2/files/get_thumbnail_v2').length,1);
rev='revision2';
assert.equal((await request('preview','revision1')).status,409);
assert.equal((await request('preview')).status,200);
assert.equal(files.size,2);
name='plan.pdf';
assert.deepEqual(await (await request('preview')).json(),{url:null});
name='vinil.png';size=25_000_000;
assert.deepEqual(await (await request('preview')).json(),{url:null});
assert.deepEqual(await (await request('delivery')).json(),{url:direct});
assert.ok(!calls.includes('/2/files/download'));
location='/otra carpeta/';
assert.equal((await request('delivery')).status,404);
assert.equal((await request('preview')).status,404);
role='reader';location='/retail hub/gráficos/pasillo/';
assert.equal((await request('delivery')).status,200);
const documentDelivery=()=>handler(new Request('https://project.supabase.co/functions/v1/retailhub-api/documents/'+doc+'/delivery',{method:'POST',headers:{Authorization:'Bearer valid'}}));
assert.deepEqual(await (await documentDelivery()).json(),{url:direct});
published=false;
assert.equal((await documentDelivery()).status,404);
published=true;storeAccess=false;
assert.equal((await documentDelivery()).status,404);
console.log('PASS Dropbox thumbnails, revision isolation, original links and folder restrictions');
