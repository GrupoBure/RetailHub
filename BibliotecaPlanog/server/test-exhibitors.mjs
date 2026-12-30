import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const ts=createRequire(new URL('../source/package.json',import.meta.url))('typescript');
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),uri=s=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64');
const model=read('../source/src/exhibit-model.ts'),m=await import(uri(model));const sid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',uid='11111111-1111-4111-8111-111111111111';
const wire=read('../source/src/exhibit-image-transfer.ts'),w=await import(uri(wire));
const {measurementSvg}=await import(uri(read('../source/src/exhibit-measurements.ts')));
const safeSvg=measurementSvg({code:'<script>',key:'"test"',description:'<img onerror="x">',dimensions:'2 & 3 cm',installation:'Confirmar <corte>'},'javascript:alert(1)');
assert.ok(safeSvg.includes('&lt;script&gt;'));assert.ok(safeSvg.includes('2 &amp; 3 cm'));assert.ok(!safeSvg.includes('<script>'));assert.ok(!safeSvg.includes('javascript:'));assert.ok(!safeSvg.includes('<image '));
const asset='22222222-2222-4222-8222-222222222222.png';
const data={name:'Exhibidor de prueba',project:'Proyecto',notes:'Plano nuevo',referenceNote:m.EXHIBIT_REFERENCE,photo:asset,plan:'',planNote:'Referencia',published:false,products:[{id:uid,code:'12345',description:'Artículo actual',key:'TEST',brand:'Marca',dimensions:'Alto: 3 cm',installation:'Corte por confirmar',source:'https://www.truper.com/ficha_tecnica/?code=12345',image:asset,drawing:'',specs:[{label:'Uso',value:'Interior'}],zone:{x:.1,y:.2,w:.3,h:.4},placement:'Aquí irá el producto nuevo'}]};
assert.equal(m.validateExhibit(data).products[0].code,'12345');assert.deepEqual(m.exhibitAssets(data),[asset]);
for(const zone of [{x:-.1,y:0,w:.2,h:.2},{x:.9,y:0,w:.2,h:.2},{x:0,y:0,w:NaN,h:.2},{x:0,y:0,w:0,h:.2}])assert.throws(()=>m.validateExhibit({...data,products:[{...data.products[0],zone}]}));
for(const source of ['javascript:alert(1)','https://truper.com.evil.test/x','http://www.truper.com/x','https://user@www.truper.com/x'])assert.throws(()=>m.validateExhibit({...data,products:[{...data.products[0],source}]}));
assert.throws(()=>m.validateExhibit({...data,products:[...data.products,...data.products]}));assert.throws(()=>m.validateExhibit({...data,photo:'../../photo.svg'}));assert.throws(()=>m.validateExhibit({...data,published:true,photo:''}));
assert.deepEqual(m.zoneFromDrag({x:.5,y:.6},{x:.1,y:.2}),{x:.1,y:.2,w:.4,h:.39999999999999997});assert.equal(m.zoneFromDrag({x:0,y:0},{x:.001,y:.001}),null);
let role='admin',grants=[],accessoryMeta={},enabled=true,active=true,handler,version=0;const sid2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',settings=new Map();const files=new Map(),folders=new Set(['/Retail Hub/Portal/Demo','/Retail Hub/Portal/Demo2']),root='/Retail Hub/Portal/Demo/exhibidores';
const meta=(path,bytes)=>({'.tag':'file',name:path.split('/').at(-1),path_lower:path.toLowerCase(),path_display:path,id:path,rev:'rev'+(++version),size:bytes.length,server_modified:'2026-11-01T00:00:00Z'});
const reply=(d,status=200)=>new Response(JSON.stringify(d),{status});
globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://demo.supabase.co',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',DROPBOX_APP_KEY:'key',DROPBOX_APP_SECRET:'secret',DROPBOX_REFRESH_TOKEN:'refresh'})[k]},serve:fn=>handler=fn};
const server=read('./retailhub-api.ts');assert.ok(server.includes(model.trim()));assert.ok(server.includes(wire.trim()));await import(uri(server));
globalThis.fetch=async(url,init={})=>{
 const u=new URL(url),b=typeof init.body==='string'?JSON.parse(init.body):null;
 if(u.pathname==='/auth/v1/user')return reply({id:uid,app_metadata:{rh_portal:true,role,disabled:!enabled,store_ids:[sid],exhibit_store_ids:grants,...accessoryMeta}});
 if(u.pathname==='/rest/v1/rh_settings'){const key=u.searchParams.get('key')||'';if(init.method==='POST'){settings.set(b.key,b.value);return reply(null,201);}if(key.startsWith('eq.'))return reply(settings.has(key.slice(3))?[{value:settings.get(key.slice(3))}]:[]);return reply([...settings].filter(([key])=>key.startsWith('exhibit:assignment:')).map(([key,value])=>({key,value})));} 
 if(u.pathname==='/rest/v1/rh_stores'){const id=u.searchParams.get('id')||'';return reply(active?[{id:sid,name:'Demo',enabled:true,dropbox_id:'/Retail Hub/Portal/Demo'},{id:sid2,name:'Demo2',enabled:true,dropbox_id:'/Retail Hub/Portal/Demo2'}].filter(s=>id.includes(s.id)||!id):[]);}
 if(u.hostname==='www.truper.com')return new Response('<span>Código: <strong>12345</strong></span><span>Clave: <strong>TEST</strong></span><h1>Artículo exacto</h1><table id="espec"><tr><td>Alto</td><td>3 cm</td></tr></table>',{headers:{'Content-Type':'text/html'}});
 if(u.pathname==='/oauth2/token')return reply({access_token:'dropbox',expires_in:3600});
 if(u.hostname==='api.dropboxapi.com'){
  if(u.pathname.endsWith('/files/get_temporary_link')){const f=files.get(b.path);assert.ok(f);return reply({link:'https://test.dl.dropboxusercontent.com/image',metadata:f.meta});}
  if(u.pathname.endsWith('/files/get_metadata')){if(folders.has(b.path))return reply({'.tag':'folder',path_display:b.path,path_lower:b.path.toLowerCase(),name:b.path.split('/').at(-1)});if(files.has(b.path))return reply(files.get(b.path).meta);return reply({error_summary:'path/not_found/'},409);}
  if(u.pathname.endsWith('/files/create_folder_v2')){if(folders.has(b.path))return reply({error_summary:'path/conflict/'},409);folders.add(b.path);return reply({metadata:{'.tag':'folder',path_display:b.path}});}
  if(u.pathname.endsWith('/files/list_folder')){if(!folders.has(b.path))return reply({error_summary:'path/not_found/'},409);return reply({entries:[...files].filter(([p])=>p.startsWith(b.path+'/')&&!p.slice(b.path.length+1).includes('/')).map(([,v])=>v.meta),has_more:false});}
  if(u.pathname.endsWith('/files/delete_v2')){const f=files.get(b.path);if(!f||f.meta.rev!==b.parent_rev)return reply({error_summary:'path/conflict/'},409);files.delete(b.path);return reply({metadata:f.meta});}
 }
 if(u.hostname==='content.dropboxapi.com'){
  const args=JSON.parse(init.headers['Dropbox-API-Arg']);
  if(u.pathname.endsWith('/files/download')){const f=files.get(args.path);assert.ok(f,'Missing mock file '+args.path);return new Response(f.bytes);}
  if(u.pathname.endsWith('/files/upload')){const old=files.get(args.path);if(typeof args.mode==='object'?(old?.meta.rev!==args.mode.update):!!old)return reply({error_summary:'path/conflict/'},409);const bytes=new Uint8Array(init.body),info=meta(args.path,bytes);files.set(args.path,{bytes,meta:info});return reply(info);}
 }
 throw Error('Unexpected route '+u.pathname);
};
const request=(path,method='GET',body,selectedStore=sid)=>handler(new Request('https://demo.supabase.co/functions/v1/retailhub-api/exhibitors'+path+(path.includes('?')?'&':'?')+'store='+selectedStore,{method,headers:{authorization:'Bearer test',origin:'https://retailhub.mx','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}));
const image=new Uint8Array([137,80,78,71,13,10,26,10]);files.set(root+'/imagenes/'+asset,{bytes:image,meta:meta(root+'/imagenes/'+asset,image)});
let checks=0;async function check(name,fn){await fn();checks++;console.log('PASS '+name);}
await check('incomplete drafts save, reopen and update without codes; publishing still requires completion',async()=>{const incomplete={...data,published:false,products:[{...data.products[0],code:'',description:'',specs:[{label:'',value:''}]}]};const created=await request('','POST',{data:incomplete});assert.equal(created.status,201);let rec=(await created.json()).record;const reopened=await (await request('/'+rec.id)).json();assert.equal(reopened.record.data.products[0].code,'');assert.equal(reopened.record.data.products.length,1);role='reader';grants=[sid];assert.equal((await request('/'+rec.id)).status,404);role='admin';const update=await request('/'+rec.id,'PATCH',{revision:rec.revision,data:{...incomplete,notes:'Terminar mañana'}});assert.equal(update.status,200);rec=(await update.json()).record;assert.equal(rec.data.notes,'Terminar mañana');assert.throws(()=>m.validateExhibit({...incomplete,published:true}),/código/);assert.equal((await request('/'+rec.id,'DELETE',{revision:rec.revision,confirm_name:data.name})).status,200);grants=[];});
await check('unassigned readers cannot see exhibitors despite library permission',async()=>{role='reader';assert.equal((await request('')).status,404);role='admin';});
await check('listing does not create folders; creating a draft persists only in Dropbox',async()=>{const before=folders.size;assert.equal((await request('')).status,200);assert.equal(folders.size,before);const r=await request('','POST',{data});assert.equal(r.status,201);const saved=(await r.json()).record;globalThis.saved=saved;assert.equal(files.get(root+'/registros/'+saved.id+'.json').bytes.length>0,true);});
await check('warm catalog reuses revision-matched JSON but direct reads still check metadata',async()=>{await request('');const originalFetch=globalThis.fetch;let downloads=0,metadata=0;globalThis.fetch=async(url,init)=>{if(String(url).includes('/files/download'))downloads++;if(String(url).includes('/files/get_metadata'))metadata++;return originalFetch(url,init);};try{const catalog=await (await request('')).json();assert.equal(catalog.exhibitors[0].photo,asset);assert.equal(downloads,0);assert.equal(metadata,1);metadata=0;assert.equal((await request('/'+saved.id)).status,200);assert.equal(downloads,0);assert.equal(metadata,2);}finally{globalThis.fetch=originalFetch;}});
await check('published state and independent grants protect detail and images',async()=>{role='reader';grants=[sid];assert.equal((await request('/'+saved.id)).status,404);assert.equal((await request('/'+saved.id+'/assets/'+asset)).status,404);assert.equal((await request('','POST',{data})).status,403);role='admin';const r=await request('/'+saved.id,'PATCH',{revision:saved.revision,data:{...data,published:true}});assert.equal(r.status,200);globalThis.saved=(await r.json()).record;role='reader';assert.equal((await request('/'+saved.id)).status,200);const image=await request('/'+saved.id+'/assets/'+asset);assert.equal(image.status,200);assert.match((await image.json()).dataUrl,/^data:image\/png;base64,/);role='admin';});
await check('direct image delivery checks grants and returns only a Dropbox link',async()=>{
 const path='/'+saved.id+'/assets/'+asset+'?delivery=1';
 role='reader';grants=[sid];
 assert.deepEqual(await (await request(path)).json(),{url:'https://test.dl.dropboxusercontent.com/image'});
 grants=[];assert.equal((await request(path)).status,404);
 grants=[sid];role='admin';
});
await check('stale updates cannot overwrite newer data; unreferenced media is denied',async()=>{assert.equal((await request('/'+saved.id,'PATCH',{revision:'stale',data})).status,409);assert.equal((await request('/'+saved.id+'/assets/33333333-3333-4333-8333-333333333333.png')).status,404);});
await check('reader writes, disabled sessions and revoked grants are denied immediately',async()=>{role='reader';for(const [p,method]of [['/'+saved.id,'PATCH'],['/'+saved.id,'DELETE'],['/assets','POST'],['/truper','POST']])assert.equal((await request(p,method,{revision:saved.revision,data})).status,403);grants=[];assert.equal((await request('/'+saved.id)).status,404);grants=[sid];enabled=false;assert.equal((await request('/'+saved.id)).status,403);enabled=true;active=false;assert.equal((await request('/'+saved.id)).status,404);active=true;role='admin';});
await check('Truper lookup is administrator-only and does not write Dropbox files or records',async()=>{const count=files.size;const r=await request('/truper','POST',{code:'12345',source:'https://www.truper.com/ficha_tecnica/Test.html?code=12345'});assert.equal(r.status,200);assert.equal((await r.json()).product.code,'12345');assert.equal(files.size,count);assert.equal((await request('/truper','POST',{code:'12345',source:'https://evil.test/ficha_tecnica/Test.html'})).status,422);});
await check('standalone Truper catalog uses no store and preserves existing module roles',async()=>{
 const catalog=()=>handler(new Request('https://demo.supabase.co/functions/v1/retailhub-api/truper-images/lookup',{method:'POST',headers:{authorization:'Bearer test',origin:'https://retailhub.mx','content-type':'application/json'},body:JSON.stringify({code:'12345',source:'https://www.truper.com/ficha_tecnica/Test?origen=pub'})}));
 const count=files.size;active=false;role='admin';let r=await catalog();assert.equal(r.status,200);const value=await r.json();assert.equal(value.product.code,'12345');assert.ok(!('imageDataUrl' in value));assert.equal(files.size,count);
 role='viewer';r=await catalog();assert.equal(r.status,200);role='reader';assert.equal((await catalog()).status,403);role='admin';enabled=false;assert.equal((await catalog()).status,403);enabled=true;active=true;
});
await check('dimension media relay is authorized, restricted and bounded',async()=>{
 const relay=(url,maxBytes=800000)=>handler(new Request('https://demo.supabase.co/functions/v1/retailhub-api/truper-images/dimension-media',{method:'POST',headers:{authorization:'Bearer test',origin:'https://retailhub.mx','content-type':'application/json'},body:JSON.stringify({url,maxBytes})}));
 const imageURL='https://www.truper.com/media/import/imagenes/TEST+FC2.jpg';
 role='reader';assert.equal((await relay(imageURL)).status,403);role='admin';
 for(const url of ['https://evil.test/media/import/imagenes/TEST+FC2.jpg','https://www.truper.com/media/import/imagenes/TEST.jpg','https://www.truper.com/media/import/imagenes/TEST+E1.jpg','https://www.truper.com/ficha_tecnica_pdf/views/ficha-print.php?id=123&other=1'])assert.equal((await relay(url)).status,400);
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async(url,init)=>String(url)===imageURL?(calls++,new Response(new Uint8Array([255,216,255,224]),{headers:{'content-type':'image/jpeg'}})):original(url,init);
  const res=await relay(imageURL);assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal((await res.arrayBuffer()).byteLength,4);
  assert.equal((await relay(imageURL,1)).status,413);assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});
await check('only actual raster images upload; SVG and oversized/invalid formats are rejected',async()=>{assert.equal((await request('/assets','POST',{dataUrl:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);assert.equal((await request('/assets','POST',{dataUrl:'data:image/png;base64,SGVsbG8='})).status,400);assert.equal((await request('/assets','POST',{dataUrl:'data:image/png;base64,'+Buffer.from(image).toString('base64')})).status,201);});
await check('10 MB images upload and read back; one byte above the limit is rejected',async()=>{const payload=Buffer.alloc(10000000);payload.set(image);const dataUrl='data:image/png;base64,'+payload.toString('base64');const upload=await request('/assets','POST',{dataUrl});assert.equal(upload.status,201);const {asset:large} = await upload.json();assert.equal(files.get(root+'/imagenes/'+large).bytes.length,10000000);const changed=await request('/'+saved.id,'PATCH',{revision:saved.revision,data:{...saved.data,photo:large}});assert.equal(changed.status,200);globalThis.saved=(await changed.json()).record;const download=await request('/'+saved.id+'/assets/'+large);assert.equal(download.status,200);assert.equal((await download.json()).dataUrl,dataUrl);const over=Buffer.alloc(10000001);over.set(image);assert.equal((await request('/assets','POST',{dataUrl:'data:image/png;base64,'+over.toString('base64')})).status,413);});
await check('binary uploads preserve original bytes, enforce 10 MB and stay admin-only',async()=>{const raw=new Uint8Array(10000000);raw.set(image);const init=w.exhibitImageRequest('',true,new Blob([raw],{type:'image/png'}));assert.ok(init.body instanceof Blob);assert.equal(init.headers['Content-Type'],'image/png');const req=()=>new Request('https://demo.supabase.co/functions/v1/retailhub-api/exhibitors/assets?store='+sid,{...init,headers:{...init.headers,authorization:'Bearer test',origin:'https://retailhub.mx'}});role='reader';assert.equal((await handler(req())).status,403);role='admin';const r=await handler(req());assert.equal(r.status,201);const uploaded=(await r.json()).asset;assert.deepEqual(files.get(root+'/imagenes/'+uploaded).bytes,raw);const tooLarge=new Request('https://demo.supabase.co/functions/v1/retailhub-api/exhibitors/assets?store='+sid,{method:'POST',headers:{'Content-Type':'image/png',authorization:'Bearer test',origin:'https://retailhub.mx'},body:new Uint8Array(10000001)});assert.equal((await handler(tooLarge)).status,413);const base64='data:image/png;base64,'+Buffer.from(image).toString('base64'),binaryInit=w.exhibitImageRequest(base64,true);assert.deepEqual(new Uint8Array(await binaryInit.body.arrayBuffer()),image);assert.equal(typeof w.exhibitImageRequest(base64,false).body,'string');});

await check('mount permissions, verified codes, revisions and confidentiality',async()=>{
 role='reader';grants=[sid];accessoryMeta={};const path='/'+saved.id+'/mount',order='/'+saved.id+'/mount-order';
 assert.equal((await request(path)).status,403);assert.equal((await request(order)).status,403);
 accessoryMeta={exhibit_mount_view:true};assert.equal((await request(path)).status,200);assert.equal((await request(path,'PATCH',{})).status,403);assert.equal((await request(order)).status,403);
 accessoryMeta={exhibit_mount_edit:true};const q=await request('/mount-lookup','POST',{code:'12345'});assert.equal(q.status,200,await q.clone().text());const part=await q.json();
 const p={code:saved.data.products[0].code,parts:[{...part,quantity:2}],extras:[{...part,quantity:1}],notes:'Prueba'};
 const body={revision:null,exhibitRevision:saved.revision,pointId:saved.data.products[0].id,point:p};
 assert.equal((await request(path,'PATCH',{...body,point:{...p,parts:[{code:'99999',quantity:1}],extras:[]}})).status,400);
 const res=await request(path,'PATCH',body);assert.equal(res.status,200,await res.clone().text());const stored=await res.json();assert.equal(stored.points[body.pointId].parts[0].quantity,2);assert.equal(stored.points[body.pointId].parts[0].proof,undefined);assert.equal((await request(path,'PATCH',body)).status,409);
 accessoryMeta={exhibit_mount_export:true};assert.equal((await request(path)).status,403);assert.equal((await request(order)).status,200);
 const regular=await (await request('/'+saved.id)).json();assert.equal(regular.points,undefined);assert.equal(regular.record.data.products[0].code,'12345');
 role='admin';accessoryMeta={};
});
await check('one exhibit can appear in two stores without duplication or disclosure to unassigned readers',async()=>{
 const path='/'+saved.id, count=files.size;const res=await request(path+'/assignments','PATCH',{stores:[sid,sid2],expected:[sid]});assert.equal(res.status,200,await res.clone().text());
 const target=await (await request('','GET',undefined,sid2)).json();assert.deepEqual(target.exhibitors.map(x=>x.id),[saved.id]);assert.equal(files.size,count);assert.equal((await request(path,'GET',undefined,sid2)).status,200);
 role='reader';grants=[sid];assert.equal((await request(path,'GET',undefined,sid2)).status,404);grants=[sid2];assert.equal((await request(path,'GET',undefined,sid2)).status,200);
 accessoryMeta={exhibit_mount_edit:true};assert.equal((await request(path+'/mount','PATCH',{},sid2)).status,403);
 role='admin';grants=[];accessoryMeta={};assert.equal((await request(path+'/assignments','PATCH',{stores:[sid],expected:[sid,sid2]})).status,200);assert.equal((await request(path,'GET',undefined,sid2)).status,404);
});
await check('shared catalog resolves one origin for 36 records, respects publication and permissions',async()=>{
 const ids=Array.from({length:36},()=>crypto.randomUUID()),keys=ids.map(id=>'exhibit:assignment:'+id);
 for(let i=0;i<ids.length;i++){const path=root+'/registros/'+ids[i]+'.json',bytes=new TextEncoder().encode(JSON.stringify({data:{...data,published:i!==0}}));files.set(path,{bytes,meta:meta(path,bytes)});settings.set(keys[i],JSON.stringify({home:sid,stores:[sid,sid2]}));}
 const original=globalThis.fetch;let originReads=0;
 try{
  globalThis.fetch=async(url,init)=>{const u=new URL(url);if(u.pathname==='/rest/v1/rh_stores'&&u.searchParams.get('id')==='eq.'+sid)originReads++;return original(url,init);};
  role='admin';const adminResult=await request('','GET',undefined,sid2);assert.equal(adminResult.status,200,await adminResult.clone().text());assert.deepEqual(new Set((await adminResult.json()).exhibitors.map(x=>x.id)),new Set(ids));assert.equal(originReads,1);
  originReads=0;role='reader';grants=[sid2];const readerResult=await request('','GET',undefined,sid2);assert.equal(readerResult.status,200);assert.deepEqual(new Set((await readerResult.json()).exhibitors.map(x=>x.id)),new Set(ids.slice(1)));assert.equal(originReads,1);
  grants=[sid];assert.equal((await request('','GET',undefined,sid2)).status,404);
 }finally{globalThis.fetch=original;role='admin';grants=[];for(let i=0;i<ids.length;i++){files.delete(root+'/registros/'+ids[i]+'.json');settings.delete(keys[i]);}}
});
await check('purchase workbook excludes replaced code, adds extras and consolidates repeats',async()=>{
 const act=uri(read('../source/src/activity-model.ts'));const {mountTables,mountWorkbook}=await import(uri(read('../source/src/exhibit-mount-excel.ts').replace("'./activity-model'",JSON.stringify(act))));
 const part={code:'45782',description:'Cabeza',quantity:2,source:'',imageURL:''},extra={...part,quantity:1};
 const point={code:'12345',parts:[part],extras:[extra],notes:'Montar'};
 const config={data,points:{[uid]:point}};
 const t=mountTables([config,{data,points:{}}]);assert.deepEqual(t.consolidated.slice(1).map(r=>[r[0],r[4]]),[['12345','1'],['45782','3']]);assert.equal(t.exhibited.length,3);assert.equal(t.actual.length,3);assert.equal(t.extras.length,2);
 assert.throws(()=>mountTables([{data,points:{[uid]:{...point,code:'99999'}}}]),/cambió/);
 const {mountAdvice}=await import(uri(read('../source/src/exhibit-mount-advice.ts')));assert.match(mountAdvice('12345',point).text,/No comprar el código exhibido 12345/);assert.doesNotMatch(mountAdvice('12345',{...point,parts:[{...part,code:'12345'}]}).text,/No comprar/);assert.match(mountAdvice('12345',{...point,parts:[]}).text,/original.*materiales adicionales/);
 const book=mountWorkbook([config]);assert.equal(new DataView(book.buffer).getUint32(0,true),0x04034b50);const zip=new TextDecoder().decode(book);for(const name of ['Códigos exhibidos','Productos para montaje','Materiales adicionales','Pedido consolidado','sheet4.xml'])assert.ok(zip.includes(name));
});

await check('delete requires exact name and revision, retaining images',async()=>{assert.equal((await request('/'+saved.id,'DELETE',{revision:saved.revision,confirm_name:'Other'})).status,400);assert.equal((await request('/'+saved.id,'DELETE',{revision:saved.revision,confirm_name:data.name})).status,200);assert.ok(files.has(root+'/imagenes/'+asset));assert.equal((await request('/'+saved.id)).status,404);});
console.log('Exhibitor model and '+checks+' API scenarios passed with mocked Dropbox/Auth.');
const accessory=(path,method='GET',body,type='application/json')=>handler(new Request('https://demo.supabase.co/functions/v1/retailhub-api/accessories/'+path,{method,headers:{authorization:'Bearer test',origin:'https://retailhub.mx','content-type':type},body:body===undefined?undefined:type==='application/json'?JSON.stringify(body):body}));
await check('accessory authorization covers metadata and attached PDF, including revocation',async()=>{
 const upload=await accessory('archivo','POST',new TextEncoder().encode('%PDF-1.7\n'), 'application/pdf');assert.equal(upload.status,201);
 const {asset:pdf}=await upload.json(),data={name:'Accesorio de prueba',details:'Plano propio',pdf,pdf_name:'04 Rack para lavabo.pdf',images:[],readers:[]};
 const created=await accessory('DEMO-1','POST',data);assert.equal(created.status,201);
 const first=(await created.json()).accessory;
 role='reader';assert.equal((await accessory('DEMO-1')).status,404);assert.equal((await accessory('DEMO-1/archivo/'+pdf)).status,404);
 assert.equal((await accessory('DEMO-1','PATCH',{...data,readers:[uid],revision:first.revision})).status,403);
 role='admin';const grant=await accessory('DEMO-1','PATCH',{...data,readers:[uid],revision:first.revision});assert.equal(grant.status,200);
 const second=(await grant.json()).accessory;
 role='reader';const visible=await accessory('DEMO-1');assert.equal(visible.status,200);const visibleAccessory=(await visible.json()).accessory;assert.equal(visibleAccessory.readers,undefined);assert.equal(visibleAccessory.pdf_name,'04 Rack para lavabo.pdf');assert.equal(visibleAccessory.pdf_path,undefined);
 assert.equal((await accessory('DEMO-1/archivo/'+pdf)).status,200);
 assert.equal((await accessory('DEMO-1/archivo/'+asset)).status,404);
 role='admin';assert.equal((await accessory('DEMO-1','PATCH',{...data,revision:second.revision})).status,200);
 role='reader';assert.equal((await accessory('DEMO-1/archivo/'+pdf)).status,404);role='admin';
});
await check('accessory module permissions independently protect view, create, edit and delete',async()=>{
 const data={name:'Permisos por módulo',details:'Prueba',pdf:'',images:[],readers:[]};
 role='reader';accessoryMeta={accessories_view_all:true};
 const list=await accessory('');assert.equal(list.status,200);const listed=(await list.json()).accessories.find(a=>a.code==='DEMO-1');assert.ok(listed);assert.equal(listed.pdf_name,'04 Rack para lavabo.pdf');assert.equal(listed.has_pdf,true);assert.equal(listed.pdf_path,undefined);
 role='admin';const adminList=(await (await accessory('')).json()).accessories.find(a=>a.code==='DEMO-1');assert.match(adminList.pdf_path,/^\/Retail Hub\/Portal\/_accesorios\/imagenes\/.+\.pdf$/);const adminCard=(await (await accessory('DEMO-1')).json()).accessory;assert.equal(adminCard.pdf_path,adminList.pdf_path);role='reader';
 assert.equal((await accessory('DEMO-2','POST',data)).status,403);
 accessoryMeta={accessories_view_all:true,accessories_create:true};
 const created=await accessory('DEMO-2','POST',data);assert.equal(created.status,201);let card=(await created.json()).accessory;
 assert.equal((await accessory('DEMO-2','PATCH',{...data,name:'Sin permiso',revision:card.revision})).status,403);
 accessoryMeta={accessories_view_all:true,accessories_edit:true};
 const changed=await accessory('DEMO-2','PATCH',{...data,name:'Editado',revision:card.revision});assert.equal(changed.status,200);card=(await changed.json()).accessory;
 assert.equal((await accessory('DEMO-2','DELETE',{confirm_code:'DEMO-2',revision:card.revision})).status,403);
 accessoryMeta={accessories_view_all:true,accessories_delete:true};
 assert.equal((await accessory('DEMO-2','DELETE',{confirm_code:'OTRO',revision:card.revision})).status,400);
 assert.equal((await accessory('DEMO-2','DELETE',{confirm_code:'DEMO-2',revision:card.revision})).status,200);
 assert.equal((await accessory('DEMO-2')).status,404);
 role='viewer';accessoryMeta={accessories_create:true,accessories_edit:true,accessories_delete:true};
 assert.equal((await accessory('')).status,200);
 assert.equal((await accessory('DEMO-3','POST',data)).status,403);
 role='admin';accessoryMeta={};
});
await check('accessory code can be corrected without losing its PDF or permissions',async()=>{
 role='admin';accessoryMeta={};const data={name:'Código corregible',details:'Prueba',pdf:'',pdf_name:'',images:[],readers:[uid]};
 const created=await accessory('CODIGO-ANTERIOR','POST',data);assert.equal(created.status,201);const card=(await created.json()).accessory;
 const renamed=await accessory('CODIGO-ANTERIOR','PATCH',{...data,code:'CODIGO-CORRECTO',revision:card.revision});assert.equal(renamed.status,200);const updated=(await renamed.json()).accessory;assert.equal(updated.code,'CODIGO-CORRECTO');assert.deepEqual(updated.readers,[uid]);
 assert.equal((await accessory('CODIGO-ANTERIOR')).status,404);assert.equal((await accessory('CODIGO-CORRECTO')).status,200);
 assert.equal((await accessory('CODIGO-CORRECTO','DELETE',{confirm_code:'CODIGO-CORRECTO',revision:updated.revision})).status,200);
});

await check('accessory reference image is independent, optimized and protected by access permissions',async()=>{
 role='admin';accessoryMeta={};
 const upload=await accessory('archivo','POST',image,'image/png');assert.equal(upload.status,201);
 const {asset:reference_image}=await upload.json();
 const data={name:'Miniatura de prueba',details:'',pdf:'',images:[],readers:[]};
 const created=await accessory('REF-TEST','POST',{...data,reference_image});assert.equal(created.status,201);
 const card=(await created.json()).accessory;assert.equal(card.reference_image,reference_image);assert.deepEqual(card.images,[]);
 const list=await accessory('');assert.equal((await list.json()).accessories.find(a=>a.code==='REF-TEST').reference_image,reference_image);
 role='reader';accessoryMeta={};assert.equal((await accessory('REF-TEST/archivo/'+reference_image)).status,404);
 accessoryMeta={accessories_view_all:true};assert.equal((await accessory('REF-TEST/archivo/'+reference_image+'?delivery=1')).status,200);
 assert.equal((await accessory('REF-TEST','PATCH',{...data,reference_image:'',revision:card.revision})).status,403);
 role='admin';accessoryMeta={};const edited=await accessory('REF-TEST','PATCH',{...data,name:'Modificado',revision:card.revision});assert.equal(edited.status,200);
 const after=(await edited.json()).accessory;assert.equal(after.reference_image,reference_image);
 const removed=await accessory('REF-TEST','PATCH',{...data,reference_image:'',revision:after.revision});assert.equal(removed.status,200);
 assert.equal((await accessory('REF-TEST/archivo/'+reference_image)).status,404);
 const finished=(await removed.json()).accessory;assert.equal((await accessory('REF-TEST','DELETE',{confirm_code:'REF-TEST',revision:finished.revision})).status,200);
});

await check('PDF plans upload to Dropbox, remain private and never replace exhibit photos',async()=>{
 const bytes=new TextEncoder().encode('%PDF-1.7\n% fixture\n');
 const upload=(target,body=bytes)=>handler(new Request('https://demo.supabase.co/functions/v1/retailhub-api/exhibitors/assets?store='+sid+'&target='+target,{method:'POST',headers:{authorization:'Bearer test',origin:'https://retailhub.mx','content-type':'application/pdf'},body}));
 role='reader';grants=[sid];
 assert.equal((await upload('plan')).status,403);
 role='admin';
 assert.equal((await upload('photo')).status,415);
 assert.equal((await upload('plan',image)).status,400);
 const uploaded=await upload('plan');assert.equal(uploaded.status,201);
 const {asset:pdf}=await uploaded.json();assert.match(pdf,/\.pdf$/);
 assert.deepEqual(files.get(root+'/imagenes/'+pdf).bytes,bytes);
 assert.throws(()=>m.validateExhibit({...data,photo:pdf}),/Imagen/);
 assert.throws(()=>m.validateExhibit({...data,products:[{...data.products[0],drawing:pdf}]}),/Imagen/);
 assert.equal(m.validateExhibit({...data,plan:pdf}).plan,pdf);
 const denied=await request('','POST',{data:{...data,photo:pdf}});
 assert.equal(denied.status,400);
 const response=await request('','POST',{data:{...data,plan:pdf}});
 assert.equal(response.status,201);
 const rec=(await response.json()).record;
 const path='/'+rec.id+'/assets/'+pdf;
 role='reader';
 assert.equal((await request(path+'?delivery=1')).status,404);
 role='admin';
 assert.equal((await request('/'+rec.id,'PATCH',{revision:rec.revision,data:{...rec.data,published:true}})).status,200);
 role='reader';
 assert.equal((await request(path+'?delivery=1')).status,200);
 assert.equal((await (await request(path)).json()).dataUrl,'data:application/pdf;base64,'+Buffer.from(bytes).toString('base64'));
 grants=[];assert.equal((await request(path+'?delivery=1')).status,404);role='admin';
});
