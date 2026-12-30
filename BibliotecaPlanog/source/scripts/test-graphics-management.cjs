const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../../server/retailhub-api.ts'),'utf8');
const code=ts.transpileModule(source+`\nexport const routesForTest=graphicsRoutes;export function configureGraphicsTest(m:any){dbx=m.dbx;content=m.content;setting=m.setting;seal=m.seal;unseal=m.unseal;supa=m.supa;} `,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const env={exports:{},require:(name)=>{assert.equal(name,'node:buffer');return require(name);},Deno:{env:{get:k=>k==='RH_DROPBOX_ROOT'?'/Retail Hub/Portal':undefined},serve:()=>{}},Request,Response,Headers,URL,URLSearchParams,TextEncoder,TextDecoder,AbortSignal,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout};vm.createContext(env);vm.runInContext(code,env);const a=env.exports;
const reader={id:'read',app_metadata:{rh_portal:true,role:'reader',graphics_access:true}},manager={id:'manager',app_metadata:{rh_portal:true,role:'reader',graphics_manage:true}},admin={id:'admin',app_metadata:{rh_portal:true,role:'admin'}};
const root='/Retail Hub/Gráficos',folder='FT-Pruebas';let calls=[],ticket={},liveUser=reader,meta={'.tag':'file',id:'id:graphic',name:'prueba.jpg',path_display:root+'/'+folder+'/prueba.jpg',path_lower:(root+'/'+folder+'/prueba.jpg').toLowerCase(),rev:'r1',size:3};
const mocks={setting:async(k)=>k==='graphics:specs'?JSON.stringify({'id:graphic':['Anterior','PVC',20,10,3]}):null,supa:async(p)=>p==='/rest/v1/rpc/rh_record_graphic_metadata'?[]:liveUser,seal:async(type,v)=>{ticket={...v,type};return'ticket'},unseal:async(type)=>{assert.equal(ticket.type,type);return ticket},dbx:async(p,args)=>{calls.push({p,args});if(p==='files/get_metadata')return args.path===root+'/'+folder||args.path===(root+'/'+folder).toLowerCase()?{'.tag':'folder',path_display:root+'/'+folder,path_lower:(root+'/'+folder).toLowerCase()}:meta;if(p==='files/list_folder')return{entries:[],has_more:false};return{}},content:async(p,args,body)=>{calls.push({p,args,body});return new Response(JSON.stringify(p.endsWith('/start')?{session_id:'sid'}:meta))}};a.configureGraphicsTest(mocks);
function request(p,method='POST',body={},headers={}){return new Request('https://example.test/functions/v1/retailhub-api/'+p,{method,headers:{authorization:'Bearer test','content-type':'application/json',...headers},...(method==='GET'?{}:{body:body instanceof Uint8Array?body:JSON.stringify(body)})})}
const route=(p,m,b,u=manager,h={})=>a.routesForTest(request(p,m,b,h),p.split('/'),u);
(async()=>{
 for(const [p,m,b]of[['graphics/group','PATCH',{group:folder,label:'x'}],['graphics/spec','PATCH',{}],['graphics/id:graphic','DELETE',{}],['graphics/upload/start','POST',{}],['graphics/upload/chunk','POST',{}],['graphics/upload/finish','POST',{}]]){calls=[];await assert.rejects(()=>route(p,m,b,reader),e=>e.status===403);assert.equal(calls.length,0,'No provider changes for readers');}
 let response=await route('graphics/access','GET',{},manager);assert.deepEqual(await response.json(),{allowed:true,manage:true});
 calls=[];
 await assert.rejects(()=>route('graphics/folders','POST',{name:folder},reader),e=>e.status===403);
 for(const name of ['','../Portal','Otro/Interior','Guías de impresión','Nombre.']){
  await assert.rejects(()=>route('graphics/folders','POST',{name}),e=>e.status===400);
 }
 assert.deepEqual(calls,[]);
 const originalDbx=mocks.dbx;
 const folderPath=root+'/'+folder;
 let folderExists=false;
 mocks.dbx=async(p,args)=>{
  if(p==='files/create_folder_v2'){
   calls.push({p,args});
   assert.equal(args.path,folderPath);
   assert.equal(args.autorename,false);
   if(folderExists)throw new a.PortalError(409,'Ya existe.');
   folderExists=true;
   return {metadata:{path_display:folderPath}};
  }
  return originalDbx(p,args);
 };
 a.configureGraphicsTest(mocks);
 for(const name of ['  '+folder+'  ',folder]){
  response=await route('graphics/folders','POST',{name},manager);
  assert.deepEqual(await response.json(),{folder});
 }
 await route('graphics/upload/start','POST',{filename:'nuevo.jpg',folder,size:3},manager);
 assert.equal(ticket.path,folderPath+'/nuevo.jpg');
 mocks.dbx=originalDbx;
 a.configureGraphicsTest(mocks);
 response=await route('graphics/access','GET',{},reader);assert.deepEqual(await response.json(),{allowed:true,manage:false});
 assert.equal(a.safeUser(manager).graphics_manage,true);assert.equal(a.safeUser(reader).graphics_manage,false);
 // A graphic manager cannot grant permissions or become a portal administrator.
 liveUser=manager;response=await a.handle(request('users/11111111-1111-4111-8111-111111111111','PATCH',{role:'admin',graphics_manage:true}));assert.equal(response.status,403);
 calls=[];await assert.rejects(()=>route('graphics/id:graphic','DELETE',{confirm_filename:'prueba.jpg',revision:'old'}),e=>e.status===409);assert(!calls.some(x=>x.p==='files/delete_v2'));
 await route('graphics/id:graphic','DELETE',{confirm_filename:'prueba.jpg',revision:'r1'});assert.equal(calls.find(x=>x.p==='files/delete_v2').args.parent_rev,'r1');
 const saved=meta;meta={...meta,path_lower:'/retail hub/portal/private/prueba.jpg'};await assert.rejects(()=>route('graphics/id:graphic','DELETE',{confirm_filename:'prueba.jpg',revision:'r1'}),e=>e.status===404);meta=saved;
 await assert.rejects(()=>route('graphics/upload/start','POST',{filename:'prueba.jpg',size:3,folder:'../Portal'}),e=>e.status===400);
 await assert.rejects(()=>route('graphics/upload/start','POST',{filename:'prueba.jpg',size:3,replace_id:meta.id,revision:'old'}),e=>e.status===409);
 calls=[];await route('graphics/upload/start','POST',{filename:'new.jpg',size:3,replace_id:meta.id,revision:'r1'});assert.equal(ticket.replaceRevision,'r1');assert.equal(ticket.uid,manager.id);
 const headers={'X-Upload-Ticket':'ticket','X-Upload-Offset':'0','content-type':'application/octet-stream'};
 await assert.rejects(()=>route('graphics/upload/chunk','POST',new Uint8Array([0,0,0]),manager,headers),e=>e.status===400);
 await route('graphics/upload/chunk','POST',new Uint8Array([255,216,255]),manager,headers);const appended=calls.find(x=>x.p==='files/upload_session/append_v2');assert.deepEqual([...appended.body],[255,216,255],'Upload bytes are unchanged');
 await assert.rejects(()=>route('graphics/upload/finish','POST',new Uint8Array(),manager,{...headers,'X-Upload-Offset':'2'}),e=>e.status===400);
 meta={...meta,rev:'r2'};await assert.rejects(()=>route('graphics/upload/finish','POST',new Uint8Array(),manager,{...headers,'X-Upload-Offset':'3'}),e=>e.status===409);meta=saved;
 await route('graphics/upload/finish','POST',new Uint8Array(),manager,{...headers,'X-Upload-Offset':'3'});const finished=calls.find(x=>x.p==='files/upload_session/finish');assert.equal(finished.args.commit.mode.update,'r1');assert.equal(finished.args.commit.autorename,false);
 const session=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/portal-session.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;const c={exports:{}};vm.createContext(c);vm.runInContext(session,c);const u={id:'1',name:'Test',username:'test',role:'reader',enabled:true,graphics_access:true,graphics_manage:false};assert.notEqual(c.exports.portalAccessKey(u),c.exports.portalAccessKey({...u,graphics_manage:true}));assert.notEqual(c.exports.retainPortalIdentity(u,{...u,graphics_manage:true}),u);
 let specsSaved;
 mocks.setting=async(k,v)=>{if(v!==undefined){specsSaved=JSON.parse(v);return v;}return JSON.stringify({'id:graphic':['Anterior','PVC 3 mm',20,10,3,'Tres ubicaciones']});};mocks.supa=async(p,init)=>{if(p.endsWith('/rh_commit_graphic_specs')){specsSaved=JSON.parse(JSON.parse(init.body).p_value);return true;}return [];};a.configureGraphicsTest(mocks);
 response=await route('graphics/spec','PATCH',{id:'id:graphic',name:'Catálogo',material:'Cartoncillo',width:118,height:49});assert.equal(response.status,200);assert.equal(specsSaved['id:graphic'][4],3);assert.equal(specsSaved['id:graphic'][5],'Tres ubicaciones');
 response=await route('graphics/spec','PATCH',{id:'id:graphic',name:'Catálogo',material:'Cartoncillo',width:118,height:49,quantity:0});assert.equal(response.status,200);assert.equal(specsSaved['id:graphic'][4],0);
 await assert.rejects(()=>route('graphics/spec','PATCH',{id:'id:graphic',name:'Catálogo',material:'Cartoncillo',width:118,height:49,quantity:-1}),e=>e.status===400);
 response=await route('graphics/spec','PATCH',{id:'id:graphic',name:'Catálogo',material:'Cartoncillo',width:118,height:49,quantity:3,notes:'Imprimir tres piezas'});assert.equal(response.status,200);assert.equal(specsSaved['id:graphic'][5],'Imprimir tres piezas');
 // Visibility for both reader and delegated manager, and each individual access path.
 const zero={...meta,id:'id:zero',name:'zero.jpg'},undefinedQuantity={...meta,id:'id:unspecified',name:'unspecified.jpg'};
 const catalogSpecs={'id:graphic':['Visible','PVC',20,10,3],'id:zero':['Hidden','PVC',20,10,0]};
 mocks.setting=async(k)=>k==='graphics:specs'?JSON.stringify(catalogSpecs):null;
 mocks.supa=async()=>[];
 mocks.dbx=async(p,args)=>{if(p==='files/list_folder')return{entries:[meta,zero,undefinedQuantity],has_more:false};if(p==='files/get_metadata')return [meta,zero,undefinedQuantity].find(x=>x.id===args.path);if(p==='files/get_temporary_link')return {link:'https://example.dropboxusercontent.com/test',metadata:{rev:'r1'}};throw Error('Unexpected '+p)};
 a.configureGraphicsTest(mocks);
 for(const user of [reader,manager]){
  response=await route('graphics','GET',{},user);assert.deepEqual((await response.json()).graphics.map(x=>x.id),['id:graphic']);
  for(const p of ['preview','delivery','download','original','link'])for(const id of [zero.id,undefinedQuantity.id])await assert.rejects(()=>route('graphics/'+p,'POST',{id,revision:'r1'},user),e=>e.status===404);
  response=await route('graphics/delivery','POST',{id:meta.id,revision:'r1'},user);assert.equal(response.status,200);
 }
 await assert.rejects(()=>route('graphics/spec','PATCH',{id:zero.id,name:'X',material:'PVC',width:20,height:10,quantity:1},manager),e=>e.status===404);
 response=await route('graphics','GET',{},admin);assert.equal((await response.json()).graphics.length,3);
 response=await route('graphics/delivery','POST',{id:zero.id,revision:'r1'},admin);assert.equal(response.status,200);
 // All bulk deliveries enforce current print quantities, including administrators.
 for(const user of [admin,reader,manager]){
  for(const id of [zero.id,undefinedQuantity.id])await assert.rejects(()=>route('graphics/delivery','POST',{id,revision:'r1',enabledOnly:true},user),e=>[404,409].includes(e.status));
  response=await route('graphics/delivery','POST',{id:meta.id,revision:'r1',enabledOnly:true},user);assert.equal(response.status,200);
 }
 const helperEnv={exports:{}};vm.createContext(helperEnv);vm.runInContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/graphic-download.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,helperEnv);
 const {enabledGraphicDownloads}=helperEnv.exports;
 const selection=[{id:'active',folder:'A',spec:['','',0,0,3]},{id:'zero',folder:'A',spec:['','',0,0,0]},{id:'unset',folder:'A'},{id:'fallback',folder:'A',spec:['','',0,0,5],override:null},{id:'other',folder:'A',group:'B',spec:['','',0,0,2]}];
 assert.deepEqual(Array.from(enabledGraphicDownloads(selection),g=>g.id),['active','other']);assert.deepEqual(Array.from(enabledGraphicDownloads(selection,'A'),g=>g.id),['active']);assert.equal(enabledGraphicDownloads(selection,'C').length,0);
 // The quoted unit price is returned only to administrators, never readers or delegated managers.
 const oldSupa=mocks.supa,oldSetting=mocks.setting;let savedPrice;
 mocks.supa=async p=>p.includes('key=like.graphics')?[{key:'graphics:price:'+meta.id,value:JSON.stringify({amount:18,source:'Cotización'})}]:[];
 mocks.setting=async(k,v)=>{if(v!==undefined&&k==='graphics:price:'+meta.id){savedPrice=JSON.parse(v);return v;}return oldSetting(k,v);};a.configureGraphicsTest(mocks);
 for(const user of [reader,manager]){response=await route('graphics','GET',{},user);assert.equal((await response.json()).graphics[0].unitPrice,undefined);await assert.rejects(()=>route('graphics/price','PATCH',{id:meta.id,amount:18},user),e=>e.status===403);}
 response=await route('graphics','GET',{},admin);assert.equal((await response.json()).graphics.find(x=>x.id===meta.id).unitPrice.amount,18);
 await assert.rejects(()=>route('graphics/price','PATCH',{id:meta.id,amount:-1},admin),e=>e.status===400);
 response=await route('graphics/price','PATCH',{id:meta.id,amount:18.5},admin);assert.equal((await response.json()).unitPrice.amount,18.5);assert.equal(savedPrice.amount,18.5);
 mocks.supa=oldSupa;mocks.setting=oldSetting;a.configureGraphicsTest(mocks);
 const importEnv={exports:{}};vm.createContext(importEnv);vm.runInContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/graphic-import.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,importEnv);
 const {parseGraphicRows,prepareGraphicImport}=importEnv.exports;
 const facesEnv={exports:{}};vm.createContext(facesEnv);vm.runInContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/graphic-print-faces.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,facesEnv);
 const {samePdfFaces,quotePrintFace,printNotes}=facesEnv.exports;
 const flyerSpec=['Flyer','Papel',10,15,20,'Corte normal\n[retailhub:reverso=id:flyer]'],flyer={id:'id:flyer',name:'Flyer 12345.PDF',folder:'Flyers',revision:'r1',spec:flyerSpec,override:flyerSpec};
 assert.equal(samePdfFaces(flyer),true);assert.equal(quotePrintFace(flyer).face,'Ambas caras');assert.equal(quotePrintFace(flyer).name,flyer.name);assert.equal(printNotes(flyer),'Corte normal');
 assert.equal(samePdfFaces({...flyer,name:'Flyer.jpg'}),false);assert.equal(samePdfFaces({...flyer,id:'id:other'}),false);assert.equal(quotePrintFace({...flyer,spec:['Flyer','PVC',10,15,1,'con cinta doble cara']}).face,'Una cara');assert.equal(quotePrintFace({...flyer,id:'id:other'},{face:'Frente',name:'reverso.pdf'}).face,'Frente');
 const flyerRows=parseGraphicRows([['Planograma','Código','Descripción','Cantidad','Indicaciones de impresión'],['P1','12345','Flyer','15','Nueva nota']],[flyer]);const flyerImport=prepareGraphicImport(flyerRows,[flyer])[0];assert.equal(flyerImport.spec[4],15);assert.ok(flyerImport.spec[5].endsWith('[retailhub:reverso=id:flyer]'));assert.equal(samePdfFaces({...flyer,spec:flyerImport.spec}),true);
 console.log('PASS: PDF de doble cara en un solo archivo, exportación e importación conservan la referencia.');

 const sample=[{id:'id:a',name:'Ficha 12345.jpg',folder:'FT',revision:'r1',spec:['Old','PVC',20,10,7,'Old note'],override:['Old','PVC',20,10,7,'Old note']},{id:'id:b',name:'123456.jpg',folder:'FT',revision:'r1'}];
 const preview=parseGraphicRows([['Planograma','Código','Descripción','Cantidad'],['P1','12345','Nueva','1'],['P2','12345','Nueva','2'],['P3','99999','No existe','4']],sample);
 assert.equal(preview[0].match,'id:a');assert.equal(preview[2].match,'');const changes=prepareGraphicImport(preview,sample);assert.equal(changes.length,1);assert.equal(changes[0].spec[4],3);assert.equal(changes[0].spec[5],'Old note');assert.equal(changes[0].spec[6],'P1 · P2');assert.equal(changes[0].spec[1],'PVC');
 const multiple=[{id:'id:multi',name:'Sellador - 12906 - 12905 - 102867.jpg',folder:'FT',revision:'r1',spec:['Sellador','PVC',20,10,0,'Nota previa']}];
 const multiRows=parseGraphicRows([['Planograma','Código','Descripción','Cantidad'],['P1','12906','A','1'],['P1','12905','B','1'],['P1','102867','C','1']],multiple);const multi=prepareGraphicImport(multiRows,multiple)[0];assert.equal(multi.conflict,false);assert.equal(multi.spec[4],3);assert.equal(multi.spec[7],'12906 · 12905 · 102867');assert.equal(multi.spec[5],'Nota previa');
 const incompatible=prepareGraphicImport([{...multiRows[0],material:'PVC'},{...multiRows[1],material:'Estireno'}],multiple)[0];assert.equal(incompatible.conflict,true);assert(incompatible.issues.some(x=>x.includes('materiales')));
 let bulkSaved;
 mocks.supa=async(p,init)=>{if(p.endsWith('/rh_commit_graphic_specs')){bulkSaved=JSON.parse(JSON.parse(init.body).p_value);return true;}return [];};a.configureGraphicsTest(mocks);
 for(const user of [reader,manager])for(const path of ['import','reset-quantities'])await assert.rejects(()=>route('graphics/'+path,'PATCH',{},user),e=>e.status===403);
 const incoming={id:meta.id,revision:'r1',expected:catalogSpecs[meta.id],spec:['Updated','PVC',20,10,2,'','Plan A','10001'],lines:[2]};
 await assert.rejects(()=>route('graphics/import','PATCH',{sourceLines:[2,3],rows:[incoming]},admin),e=>e.status===400);assert.equal(bulkSaved,undefined);
 await route('graphics/import','PATCH',{sourceLines:[2],rows:[incoming]},admin);assert.equal(bulkSaved[meta.id][4],2);assert.equal(bulkSaved[meta.id][6],'Plan A');assert.deepEqual(bulkSaved[zero.id],catalogSpecs[zero.id]);assert(!bulkSaved[undefinedQuantity.id]);
 await assert.rejects(()=>route('graphics/import','PATCH',{sourceLines:[2],rows:[{...incoming,expected:null}]},admin),e=>e.status===409);
 await route('graphics/reset-quantities','PATCH',{confirm:true},admin);assert.equal(bulkSaved[meta.id][4],0);assert.equal(bulkSaved[meta.id][0],'Visible');
 console.log('PASS: read-only denial, delegated permissions, no admin escalation, scoped deletion, version conflicts, file signatures, unchanged bytes and live permission refresh.');
})().catch(e=>{console.error(e);process.exitCode=1});
