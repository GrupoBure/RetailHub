import assert from 'node:assert/strict';
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',DROPBOX_APP_KEY:'app',DROPBOX_APP_SECRET:'secret',DROPBOX_REFRESH_TOKEN:'refresh'};
globalThis.Deno={env:{get:k=>env[k]},serve:()=>{}};
const {handle}=await import('./retailhub-api.ts');
const sid=crypto.randomUUID(),pid=crypto.randomUUID(),zone=crypto.randomUUID(),uid=crypto.randomUUID();
let role='reader',worker=true,supervisor=false,revision='r1',fail=false,uploads=0,recordWrites=0,conflict=false;
const folder='/Retail Hub/Portal/Tienda prueba',root=folder+'/montaje',recordPath=root+'/registros/'+pid+'.json';
const data={name:'Prueba',image:crypto.randomUUID()+'.webp',original:'',workflow:'evidence-v1',zones:[{id:zone,number:'1',family:'Prueba',x:0,y:0,w:.2,h:.2,stage:0,note:'',steps:[[],[],[]]}]};
const files=new Map();
const zone2=crypto.randomUUID(),zone3=crypto.randomUUID();data.zones.push({...structuredClone(data.zones[0]),id:zone2,number:'2'},{...structuredClone(data.zones[0]),id:zone3,number:'3'});
let record={data};
const response=(v,status=200)=>new Response(JSON.stringify(v),{status});
globalThis.fetch=async(input,init={})=>{
 const u=new URL(input),h=new Headers(init.headers);
 if(u.pathname==='/auth/v1/user')return response({id:uid,email:'test@example.com',user_metadata:{name:'Test'},app_metadata:{rh_portal:true,role,store_ids:[sid],mounting_worker_store_ids:worker?[sid]:[],mounting_supervisor_store_ids:supervisor?[sid]:[]}});
 if(u.pathname==='/rest/v1/rh_stores')return response([{id:sid,name:'Tienda prueba',enabled:true,dropbox_id:'id:store',path_lower:folder.toLowerCase()}]);
 if(u.pathname==='/oauth2/token')return response({access_token:'token',expires_in:14400});
 if(u.pathname.endsWith('/get_metadata')){const {path}=JSON.parse(init.body);if(path==='id:store')return response({'.tag':'folder',path_display:folder,path_lower:folder.toLowerCase()});if(path===recordPath)return response({'.tag':'file',id:'id:record',size:1234,rev:revision,server_modified:'2026-12-26T00:00:00Z'});if(files.has(path))return response({'.tag':'file',id:'id:photo',size:files.get(path),rev:'photo1'});return response({error_summary:'path/not_found/'},409);}
 if(u.pathname.endsWith('/download'))return response(record);
 if(u.pathname.endsWith('/upload')){const {path}=JSON.parse(h.get('dropbox-api-arg'));if(path===recordPath){if(conflict)return response({},409);recordWrites++;record=JSON.parse(new TextDecoder().decode(init.body));revision='r2';return response({id:'id:record',rev:revision,server_modified:'2026-12-26T00:00:00Z'});}if(fail)return response({},500);uploads++;files.set(path,init.body.length);return response({id:'id:photo',rev:'photo1',size:init.body.length});}
 throw Error(u.pathname);
};
const jpg=Uint8Array.of(255,216,255,224,0,1,255,217);
const call=async(action,{type='application/json',body={},stageVersion=0}={})=>{const r=await handle(new Request('https://test.supabase.co/functions/v1/retailhub-api/mounting/'+pid+'/zone/'+zone+'/0/'+action+'?store='+sid+'&stageVersion='+stageVersion,{method:'POST',headers:{authorization:'Bearer test','content-type':type},body:type==='image/jpeg'?body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};};

const group=async(action,targets,extra={})=>{const r=await handle(new Request('https://test.supabase.co/functions/v1/retailhub-api/mounting/'+pid+'/group/0/'+action+'?store='+sid,{method:'POST',headers:{authorization:'Bearer test','content-type':'application/json'},body:JSON.stringify({targets,...extra})}));return {status:r.status,data:await r.json()};};
const targets=[{id:zone,stageVersion:0},{id:zone2,stageVersion:0},{id:zone3,stageVersion:0}];
let u=await call('upload',{type:'image/jpeg',body:jpg});assert.equal(u.status,201);
assert.equal(uploads,1);
assert.equal((await group('submit',[...targets,targets[0]],{tickets:[u.data.ticket]})).status,400);
assert.equal((await group('submit',[targets[0],{...targets[1],stageVersion:2}],{tickets:[u.data.ticket]})).status,409);
assert.equal(recordWrites,0);
worker=false;assert.equal((await group('submit',targets,{tickets:[u.data.ticket]})).status,403);worker=true;
conflict=true;assert.equal((await group('submit',targets,{tickets:[u.data.ticket]})).status,409);assert.equal(recordWrites,0);conflict=false;
const result=await group('submit',targets,{tickets:[u.data.ticket],note:'Las tres góndolas'});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.data.affected,3);assert.equal(recordWrites,1);assert.equal(uploads,1);
const photo=record.data.zones[0].steps[0][0].photos[0];assert.ok(record.data.zones.every(z=>z.steps[0][0].photos[0]===photo&&z.stage===0));
assert.equal((await group('approve',targets.map(t=>({...t,stageVersion:1})))).status,403);
worker=false;supervisor=true;
let approved=await group('approve',[targets[0],targets[1]].map(t=>({...t,stageVersion:1})));assert.equal(approved.status,200,JSON.stringify(approved));assert.deepEqual(record.data.zones.map(z=>z.stage),[1,1,0]);assert.equal(recordWrites,2);
const adjusted=await handle(new Request('https://test.supabase.co/functions/v1/retailhub-api/mounting/'+pid+'/zone/'+zone3+'/0/adjust?store='+sid,{method:'POST',headers:{authorization:'Bearer test','content-type':'application/json'},body:JSON.stringify({stageVersion:1,note:'Corregir'})}));assert.equal(adjusted.status,200);
assert.equal(record.data.zones[2].steps[0].at(-1).kind,'adjust');assert.equal(record.data.zones[0].steps[0].at(-1).kind,'approved');
console.log('OK: evidencia única vinculada a 3 góndolas, chequeo de permisos, conflicto sin cambios, validación parcial, corrección individual');
const reopenTargets=[zone,zone2].map(id=>({id,stageVersion:2,stepVersions:[2,0,0]}));
assert.equal((await group('reopen',reopenTargets,{note:''})).status,400);
assert.equal((await group('reopen',[reopenTargets[0],{...reopenTargets[1],stepVersions:[2,1,0]}],{note:'Revisar'})).status,409);
supervisor=false;worker=true;assert.equal((await group('reopen',reopenTargets,{note:'Revisar'})).status,403);
supervisor=true;worker=false;
// Simulate a subsequent stage already submitted for one gondola.
record.data.zones[0].steps[1].push({at:'2026-12-26T00:00:00Z',by:'Test',userId:uid,note:'Producto colocado',kind:'submitted',photos:[photo]});
const stale=await group('reopen',reopenTargets,{note:'Revisar'});assert.equal(stale.status,409);
const reopened=await group('reopen',[{...reopenTargets[0],stepVersions:[2,1,0]},reopenTargets[1]],{note:'Volver a armar'});assert.equal(reopened.status,200,JSON.stringify(reopened));assert.deepEqual(record.data.zones.map(z=>z.stage),[0,0,0]);assert.equal(record.data.zones[0].steps[1].at(-1).kind,'reopened');assert.equal(record.data.zones[0].steps[0][0].photos[0],photo);assert.equal(record.data.zones[2].steps[0].at(-1).kind,'adjust');
console.log('OK: reapertura grupal, motivo, permiso supervisor, versiones posteriores y conservación de evidencias');
