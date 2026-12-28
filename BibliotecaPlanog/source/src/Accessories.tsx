import {fetchDropboxFile} from './dropboxDelivery';
import {useEffect,useRef,useState} from 'react';
import {Box,Search,Plus,Upload,Save,ChevronLeft,ChevronRight,Trash2,FileText,ArrowRight,X,CheckCircle2,AlertCircle,ImagePlus,ImageOff} from 'lucide-react';
import {accessoryPdfName,accessoryCodeFromPdf,accessoryBulkIssue} from './accessory-bulk';
import './accessories.css';
type Card={code:string;name:string;details:string;pdf:string;pdf_name?:string;pdf_path?:string;has_pdf?:boolean;images:string[];reference_image?:string;readers?:string[];revision?:string};
type Person={id:string;name:string;username:string;enabled:boolean;role:string};
type BulkRow={id:string;file:File;code:string;name:string;status:'ready'|'uploading'|'done'|'error';message:string};
function Preview({api,code,asset,label,downloadName,canDownload=true}:{api:(path:string,init?:RequestInit)=>Promise<any>;code:string;asset:string;label:string;downloadName?:string;canDownload?:boolean}){
 const [url,setUrl]=useState(''),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const apiRef=useRef(api);apiRef.current=api;
 useEffect(()=>{let active=true,objectUrl='';const controller=new AbortController();
 setUrl('');setError('');
 (async()=>{try{
 const r=await apiRef.current('accessories/'+encodeURIComponent(code)+'/archivo/'+encodeURIComponent(asset)+'?delivery=1',{signal:controller.signal});
 if(!asset.endsWith('.pdf')){if(active)setUrl(r.url);return;}
 const blob=await (await fetchDropboxFile(r.url,controller.signal)).blob();
 if(active){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}
 }catch(e){if(active)setError((e as Error).message||'Archivo no disponible.');}})();
 return()=>{active=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[code,asset,attempt]);
 if(error)return <div role="alert"><p>{error}</p><button className="secondary" onClick={()=>retry(a=>a+1)}>Reintentar</button></div>;
 if(!url)return <p role="status">Cargando {label.toLowerCase()}…</p>;
 return asset.endsWith('.pdf')?<><iframe src={url} title={label} style={{width:'100%',height:'min(72vh,850px)',minHeight:360,border:'1px solid #d8e4e7',borderRadius:8}}/>{canDownload&&<div className="ex-actions"><a className="secondary" href={url} target="_blank" rel="noreferrer">Abrir PDF en otra pestaña</a><a className="secondary" href={url} download={downloadName||code+'.pdf'}>Descargar plano</a></div>}</>:<img src={url} referrerPolicy="no-referrer" alt={label} style={{display:'block',maxWidth:'100%',maxHeight:'60vh',objectFit:'contain',margin:'auto'}}/>;
}
type Api=(path:string,init?:RequestInit)=>Promise<any>;
async function optimizeAccessoryReference(file:File):Promise<Blob>{
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||!file.size||file.size>20_000_000)throw Error('Selecciona una imagen JPG, PNG o WebP de hasta 20 MB.');
 const source=URL.createObjectURL(file);
 try{
  const img=new window.Image();await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('No se pudo leer la imagen.'));img.src=source;});
  if(!img.naturalWidth||!img.naturalHeight)throw Error('La imagen no es válida.');
  const scale=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('No se pudo preparar la imagen.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const quality of [.86,.75,.62,.48,.34,.22]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
   if(blob&&blob.size<=160_000)return blob;
  }
  throw Error('No se pudo reducir la imagen a 160 KB. Selecciona una imagen más sencilla.');
 }finally{URL.revokeObjectURL(source);}
}
function AccessoryThumbnail({api,code,asset,name}:{api:Api;code:string;asset?:string;name:string}){
 const ref=useRef<HTMLSpanElement>(null),apiRef=useRef(api);apiRef.current=api;
 const [seen,setSeen]=useState(false),[url,setUrl]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{if(!asset||seen||!ref.current)return;if(!('IntersectionObserver' in window)){setSeen(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setSeen(true);observer.disconnect();}},{rootMargin:'200px'});observer.observe(ref.current);return()=>observer.disconnect();},[asset,seen]);
 useEffect(()=>{if(!asset||!seen)return;let active=true;const controller=new AbortController();
  apiRef.current('accessories/'+encodeURIComponent(code)+'/archivo/'+encodeURIComponent(asset)+'?delivery=1',{signal:controller.signal}).then(r=>{if(active){if(!r.url)throw Error('Imagen no disponible');setUrl(r.url);}}).catch(()=>{if(active&&!controller.signal.aborted)setError(true);});
  return()=>{active=false;controller.abort();};
 },[asset,seen,code]);
 return <span ref={ref} className="accessory-thumbnail">{url&&!error?<img src={url} loading="lazy" referrerPolicy="no-referrer" alt={'Referencia de '+name} onError={()=>setError(true)}/>:<span><ImageOff size={17}/><small>{error?'No disponible':asset?'Cargando…':'Sin imagen'}</small></span>}</span>;
}
type Permissions={view_all:boolean;create:boolean;edit:boolean;delete:boolean};
export default function Accessories({api,admin,permissions,available,visible,canDownload=true}:{api:(path:string,init?:RequestInit)=>Promise<any>;admin:boolean;permissions:Permissions;available:boolean;visible:boolean;canDownload?:boolean}){
 const [query,setQuery]=useState(''),[card,setCard]=useState<Card|null>(null),[draft,setDraft]=useState<Card|null>(null),[users,setUsers]=useState<Person[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[photo,setPhoto]=useState(0);
 const [order,setOrder]=useState<'code'|'name'>('code');
 const [bulk,setBulk]=useState(false),[bulkRows,setBulkRows]=useState<BulkRow[]>([]),[bulkSummary,setBulkSummary]=useState('');
 const [editingCode,setEditingCode]=useState('');
 const bulkInput=useRef<HTMLInputElement>(null),referenceInput=useRef<HTMLInputElement>(null),referenceTarget=useRef('');
 const apiRef=useRef(api);apiRef.current=api;
 const [catalog,setCatalog]=useState<Pick<Card,'code'|'name'|'pdf_name'|'pdf_path'|'has_pdf'|'reference_image'>[]|null>(null),[catalogError,setCatalogError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  if(!visible||!available)return;
  let active=true;const controller=new AbortController();
  setCatalogError('');setCatalog(null);
  apiRef.current('accessories',{signal:controller.signal}).then(r=>{
   if(!Array.isArray(r.accessories))throw Error('No se pudo obtener el catálogo.');
   if(active)setCatalog(r.accessories);
  }).catch(e=>{if(active)setCatalogError(e.message||'No se pudo obtener el catálogo.');});
  return()=>{active=false;controller.abort();};
 },[visible,available,refresh]);
 const filter=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const results=catalog?.filter(a=>filter(a.code+' '+a.name).includes(filter(query))).sort((a,b)=>order==='name'?a.name.localeCompare(b.name,'es',{numeric:true,sensitivity:'base'})||a.code.localeCompare(b.code,'es',{numeric:true}):a.code.localeCompare(b.code,'es',{numeric:true})||a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
 const fullPdfPath=(path?:string)=>path?'/Aplicaciones/Retail Hub Biblioteca'+path:'';
 useEffect(()=>{if(!draft&&!bulkRows.some(row=>row.status==='uploading'))return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[!!draft,bulkRows]);
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const patch=(p:Partial<Card>)=>setDraft(d=>d?{...d,...p}:d);
 function edit(existing?:Card){void run(async()=>{if(admin){const r=await api('users');setUsers(r.users);}else setUsers([]);setEditingCode(existing?.code||'');setDraft(existing?structuredClone(existing):{code:query.trim().toUpperCase(),name:'',details:'',pdf:'',images:[],readers:[]});});}
 function search(code=query){setCard(null);setPhoto(0);void run(async()=>{const r=await api('accessories/'+encodeURIComponent(code.trim().toUpperCase()));setCard(r.accessory);});}
 function upload(f:File,pdf:boolean){void run(async()=>{if(f.size>10000000)throw Error('El archivo supera 10 MB.');if(pdf?f.type!=='application/pdf':!/^image\/(jpeg|png|webp)$/.test(f.type))throw Error(pdf?'Selecciona un plano PDF.':'Selecciona JPG, PNG o WebP.');const r=await api('accessories/archivo',{method:'POST',headers:{'Content-Type':f.type},body:f});setDraft(d=>d?{...d,...(pdf?{pdf:r.asset,pdf_name:f.name,name:d.name||accessoryPdfName(f.name),code:d.code||accessoryCodeFromPdf(f.name)}:{images:[...d.images,r.asset]})}:d);});}
 function chooseReference(code:string){if(!permissions.edit||busy)return;referenceTarget.current=code;referenceInput.current?.click();}
 function updateReference(code:string,file?:File){
  if(!permissions.edit||busy)return;
  if(!file&&!window.confirm('¿Quitar la imagen de referencia de '+code+'? El PDF y las otras fotos se conservan.'))return;
  void run(async()=>{
   const current=(await api('accessories/'+encodeURIComponent(code))).accessory as Card;
   if(!current?.revision)throw Error('No se pudo confirmar la revisión del accesorio.');
   let reference_image='';
   if(file){const blob=await optimizeAccessoryReference(file);const uploaded=await api('accessories/archivo',{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob});reference_image=uploaded.asset;}
   const saved=(await api('accessories/'+encodeURIComponent(code),{method:'PATCH',body:JSON.stringify({...current,reference_image})})).accessory as Card;
   if(saved?.reference_image!==reference_image)throw Error('El servidor no confirmó la imagen de referencia.');
   setCatalog(items=>items?.map(item=>item.code===code?{...item,reference_image}:item)||null);
   setCard(item=>item?.code===code?{...item,...saved,pdf_path:item.pdf_path}:item);
   setNotice(file?'Imagen de referencia guardada en Dropbox.':'Imagen de referencia retirada.');
  });
 }
 function save(){if(!draft)return;void run(async()=>{const code=draft.code.trim().toUpperCase(),source=editingCode||code;if(!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code)||!draft.name.trim())throw Error('Indica un código válido y un nombre.');const r=await api('accessories/'+encodeURIComponent(source),{method:draft.revision?'PATCH':'POST',body:JSON.stringify({...draft,code})});setCard(r.accessory);setQuery(code);setDraft(null);setEditingCode('');setPhoto(0);setRefresh(i=>i+1);setNotice(source!==code?'Código actualizado y ficha guardada.':'Ficha guardada. Solo los usuarios autorizados pueden consultarla.');});}
 function remove(){if(!card||!permissions.delete)return;const confirmation=window.prompt('Para eliminar la ficha, escribe el código '+card.code);if(confirmation?.trim().toUpperCase()!==card.code)return;void run(async()=>{await api('accessories/'+encodeURIComponent(card.code),{method:'DELETE',body:JSON.stringify({confirm_code:confirmation,revision:card.revision})});setCard(null);setQuery('');setPhoto(0);setRefresh(i=>i+1);setNotice('Accesorio eliminado del catálogo. Dropbox conserva la recuperación temporal del archivo.');});}
 function chooseBulk(files:FileList|null){
  const selected=Array.from(files||[]),valid=selected.filter(file=>/\.pdf$/i.test(file.name)&&file.type==='application/pdf'&&file.size>0&&file.size<=10000000);
  if(valid.length!==selected.length)setError('Se omitieron archivos que no eran PDF válidos de hasta 10 MB.');else setError('');
  const known=new Set(bulkRows.map(row=>row.file.name.toLocaleLowerCase('es'))),fresh=valid.filter(file=>{const key=file.name.toLocaleLowerCase('es');if(known.has(key))return false;known.add(key);return true;});
  setBulkRows(rows=>[...rows,...fresh.map(file=>({id:crypto.randomUUID(),file,code:accessoryCodeFromPdf(file.name),name:accessoryPdfName(file.name),status:'ready' as const,message:''}))]);setBulk(true);setBulkSummary('');
 }
 const updateBulk=(id:string,patch:Partial<BulkRow>)=>setBulkRows(rows=>rows.map(row=>row.id===id?{...row,...patch}:row));
 function startBulk(){
  const candidates=bulkRows.filter(row=>row.status!=='done'),codes=bulkRows.map(row=>row.code),existing=(catalog||[]).map(item=>item.code),issues=candidates.map(row=>accessoryBulkIssue(row.code,row.name,codes,existing));
  if(issues.some(Boolean)){setBulkRows(rows=>rows.map(row=>{const issue=accessoryBulkIssue(row.code,row.name,codes,existing);return row.status==='done'?row:{...row,status:issue?'error':'ready',message:issue};}));setError('Corrige los renglones marcados antes de iniciar la carga.');return;}
  void run(async()=>{let completed=0,failed=0;for(const row of candidates){updateBulk(row.id,{status:'uploading',message:'Subiendo PDF…'});try{const uploaded=await api('accessories/archivo',{method:'POST',headers:{'Content-Type':'application/pdf'},body:row.file});await api('accessories/'+encodeURIComponent(row.code.trim().toUpperCase()),{method:'POST',body:JSON.stringify({code:row.code.trim().toUpperCase(),name:row.name.trim(),details:'',pdf:uploaded.asset,pdf_name:row.file.name,images:[],readers:[]})});updateBulk(row.id,{status:'done',message:'Accesorio creado'});completed++;}catch(e){updateBulk(row.id,{status:'error',message:(e as Error).message||'No se pudo crear.'});failed++;}}
   setBulkSummary(completed+' creados'+(failed?' · '+failed+' con error':''));setRefresh(value=>value+1);if(!failed)setNotice('Carga masiva terminada: '+completed+' accesorios creados.');
  });
 }
 if(!visible)return null;
 if(!available)return <div className="ex-activation"><Box size={36}/><h2>Accesorios propios</h2><p>Actualiza retailhub-api para activar el catálogo.</p></div>;
 return <section className="ex-workspace">
 <input ref={referenceInput} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Seleccionar imagen de referencia" onChange={e=>{const file=e.target.files?.[0],code=referenceTarget.current;e.target.value='';if(file&&code)updateReference(code,file);}}/>
 {error&&<p className="error-banner" role="alert">{error}</p>}{notice&&<p className="ex-notice" role="status">{notice}</p>}{busy&&<p role="status">Procesando…</p>}
 {!draft&&!bulk&&<form className="ex-top" onSubmit={e=>{e.preventDefault();if(!catalog)search();else if(results?.length===1)search(results[0].code);}}><label>Buscar por código o nombre<input value={query} maxLength={40} onChange={e=>setQuery(e.target.value)} placeholder="Ej. 1092 o rack"/></label><div className="ex-actions">{!catalog&&<button className="primary" disabled={busy||!query.trim()}><Search size={16}/>Buscar por código</button>}{permissions.create&&<><button type="button" className="secondary" disabled={busy} onClick={()=>edit()}><Plus size={16}/>Nuevo accesorio</button><button type="button" className="primary" disabled={busy} onClick={()=>{setBulk(true);setBulkSummary('');}}><Upload size={16}/>Carga masiva de PDF</button></>}</div></form>}
 {bulk?<section className="ex-config accessory-bulk"><div className="accessory-bulk-heading"><div><h2>Carga masiva de accesorios</h2><p>Selecciona todos los PDF. El nombre del accesorio se toma del nombre de cada archivo, sin «.pdf».</p></div><button type="button" className="secondary" disabled={busy} onClick={()=>{setBulk(false);setBulkRows([]);setBulkSummary('');setError('');}}>Volver al catálogo</button></div><input ref={bulkInput} hidden type="file" multiple accept="application/pdf,.pdf" onChange={e=>{chooseBulk(e.target.files);e.target.value='';}}/>{!bulkRows.length?<button type="button" className="accessory-bulk-drop" onClick={()=>bulkInput.current?.click()}><Upload size={30}/><b>Seleccionar varios PDF</b><span>Puedes elegir todos los archivos en una sola selección · máximo 10 MB por PDF</span></button>:<><div className="accessory-bulk-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>bulkInput.current?.click()}><Plus size={16}/>Agregar más PDF</button><span>{bulkRows.length} archivos · {bulkRows.filter(row=>row.status==='done').length} terminados</span></div><div className="accessory-bulk-table"><div className="accessory-bulk-header"><span>Código correcto</span><span>Nombre del accesorio</span><span>Archivo PDF</span><span>Estado</span><span/></div>{bulkRows.map(row=>{const issue=row.status==='done'?'':accessoryBulkIssue(row.code,row.name,bulkRows.map(item=>item.code),(catalog||[]).map(item=>item.code));return <div className={'accessory-bulk-row '+(issue||row.status==='error'?'has-error':'')} key={row.id}><input aria-label={'Código correcto de '+row.file.name} maxLength={40} disabled={busy||row.status==='done'} value={row.code} onChange={e=>updateBulk(row.id,{code:e.target.value.toUpperCase(),status:'ready',message:''})}/><input aria-label={'Nombre de '+row.file.name} maxLength={160} disabled={busy||row.status==='done'} value={row.name} onChange={e=>updateBulk(row.id,{name:e.target.value,status:'ready',message:''})}/><span className="accessory-bulk-file"><FileText size={16}/><span title={row.file.name}>{row.file.name}<small>{(row.file.size/1000000).toFixed(1)} MB</small></span></span><span className={'accessory-bulk-status '+row.status}>{row.status==='done'?<CheckCircle2 size={16}/>:row.status==='error'||issue?<AlertCircle size={16}/>:row.status==='uploading'?<Upload size={16}/>:null}<span>{row.message||issue||'Listo para subir'}</span></span><button type="button" className="icon-btn danger-icon" aria-label={'Quitar '+row.file.name} disabled={busy||row.status==='done'} onClick={()=>setBulkRows(rows=>rows.filter(item=>item.id!==row.id))}><X size={16}/></button></div>;})}</div><div className="accessory-bulk-footer"><span>{bulkSummary||'Revisa los códigos y nombres antes de comenzar.'}</span><button type="button" className="primary" disabled={busy||!bulkRows.some(row=>row.status!=='done')} onClick={startBulk}><Upload size={16}/>{busy?'Procesando…':'Crear accesorios'}</button></div></>}</section>:draft?<section className="ex-config"><fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}><h2>{draft.revision?'Editar ficha':'Nuevo accesorio'}</h2><div className="ex-form-grid"><label>Código<input maxLength={40} value={draft.code} onChange={e=>patch({code:e.target.value.toUpperCase()})}/>{draft.revision&&<small className="ex-help">Si cambias el código, se renombrará la ficha sin perder su PDF, fotos ni permisos.</small>}</label><label>Nombre<input maxLength={160} value={draft.name} onChange={e=>patch({name:e.target.value})}/></label><label className="ex-wide">Descripción, medidas y notas<textarea rows={5} maxLength={6000} value={draft.details} onChange={e=>patch({details:e.target.value})}/></label></div>
 <div className="ex-form-grid"><label><Upload size={16}/> {draft.pdf?'Reemplazar plano PDF':'Subir plano PDF'}<input type="file" accept="application/pdf" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f,true);}}/></label><label>Agregar foto ({draft.images.length}/12)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={draft.images.length>=12} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f,false);}}/></label></div>
 <div className="ex-actions">{draft.pdf&&<button className="secondary" onClick={()=>patch({pdf:'',pdf_name:''})}>Quitar plano</button>}{draft.images.map((id,i)=><button key={id} className="secondary" onClick={()=>patch({images:draft.images.filter(a=>a!==id)})}>Quitar foto {i+1}</button>)}</div>
 {admin&&<fieldset className="store-choices"><legend>Accesos individuales heredados</legend><p>Úsalo solo para excepciones. El acceso general se configura desde Usuarios → Accesorios.</p>{users.filter(u=>u.role!=='admin'&&u.enabled).map(u=><label className="store-choice" key={u.id}><input type="checkbox" checked={draft.readers?.includes(u.id)||false} onChange={e=>patch({readers:e.target.checked?[...(draft.readers||[]),u.id]:(draft.readers||[]).filter(id=>id!==u.id)})}/>{u.name} ({u.username})</label>)}</fieldset>}
 <div className="ex-actions"><button className="secondary" onClick={()=>{if(window.confirm('¿Salir sin guardar los cambios de esta ficha?')){setDraft(null);setEditingCode('');}}}>Cancelar</button><button className="primary" onClick={save}><Save size={16}/>Guardar ficha</button></div></fieldset></section>:card?<section className="ex-notes"><button className="secondary" onClick={()=>{setCard(null);setError('');}}>Volver al catálogo</button><h2>{card.code} · {card.name}</h2><p>{card.details}</p><div className="ex-actions">{permissions.edit&&<button className="secondary" disabled={busy} onClick={()=>edit(card)}>Editar ficha</button>}{permissions.delete&&<button className="secondary danger-button" disabled={busy} onClick={remove}><Trash2 size={16}/>Eliminar accesorio</button>}</div>
 <section aria-label="Plano de fabricación"><h3>Plano de fabricación</h3>{card.pdf?<>{admin?<div className="accessory-pdf-location"><FileText size={18}/><span><small>{card.pdf_name||'Ubicación del PDF en Dropbox'}</small><code>{fullPdfPath(card.pdf_path)}</code></span></div>:card.pdf_name&&<div className="accessory-pdf-name"><FileText size={17}/><span>{card.pdf_name}</span></div>}<Preview canDownload={canDownload} key={card.code+card.pdf} api={api} code={card.code} asset={card.pdf} label="Plano de fabricación" downloadName={card.pdf_name}/></>:<p>Esta ficha todavía no tiene plano.</p>}</section>
 <section aria-label="Imagen de referencia"><h3>Imagen de referencia</h3>{card.reference_image?<Preview key={card.code+card.reference_image} api={api} code={card.code} asset={card.reference_image} label={'Referencia de '+card.name}/>:<p>Sin imagen de referencia.</p>}{permissions.edit&&<div className="ex-actions"><button className="secondary" disabled={busy} onClick={()=>chooseReference(card.code)}><ImagePlus size={16}/>{card.reference_image?'Cambiar imagen':'Subir imagen'}</button>{card.reference_image&&<button className="secondary" disabled={busy} onClick={()=>updateReference(card.code)}>Quitar imagen</button>}</div>}</section>
 <section aria-label="Fotos del accesorio"><h3>Fotos del accesorio</h3>{card.images.length?<><Preview key={card.code+card.images[photo]} api={api} code={card.code} asset={card.images[photo]} label={card.name+' · Foto '+(photo+1)}/>{card.images.length>1&&<div className="ex-actions" style={{justifyContent:'center',alignItems:'center'}}><button className="secondary" aria-label="Foto anterior" onClick={()=>setPhoto(i=>(i+card.images.length-1)%card.images.length)}><ChevronLeft size={18}/></button><span aria-live="polite">{photo+1} de {card.images.length}</span><button className="secondary" aria-label="Foto siguiente" onClick={()=>setPhoto(i=>(i+1)%card.images.length)}><ChevronRight size={18}/></button></div>}</>:<p>Esta ficha todavía no tiene fotos.</p>}</section></section>:<section className="ex-notes" aria-label="Catálogo de accesorios"><h2>Catálogo de accesorios</h2>
 {catalogError?<p role="status">No se pudo cargar el catálogo. Puedes buscar por código o <button type="button" className="secondary" onClick={()=>setRefresh(i=>i+1)}>reintentar</button>.</p>:!results?<p role="status">Cargando catálogo…</p>:results.length===0?<p>{catalog?.length?'No hay coincidencias.':'No tienes fichas disponibles.'}</p>:<><div className="accessory-list-toolbar"><p>{results.length} {results.length===1?'accesorio':'accesorios'}</p><label>Ordenar por<select value={order} onChange={e=>setOrder(e.target.value as 'code'|'name')}><option value="code">Código · orden numérico</option><option value="name">Nombre · A–Z</option></select></label></div><div className="accessory-list" role="list">{results.map(a=><div role="listitem" className="accessory-list-item" key={a.code}><button type="button" className="accessory-list-row" disabled={busy} onClick={()=>search(a.code)}><span className="accessory-list-code"><Box size={17}/><strong>{a.code}</strong></span><span className="accessory-list-name">{a.name}</span><span className={'accessory-list-path '+(!a.has_pdf?'is-empty':'')}><FileText size={15}/><span><small>{a.pdf_name||'PDF'}</small>{admin&&a.pdf_path?<code title={fullPdfPath(a.pdf_path)}>{fullPdfPath(a.pdf_path)}</code>:<em>{a.has_pdf?(a.pdf_name||'Plano disponible'):'Sin PDF cargado'}</em>}</span></span><ArrowRight className="accessory-list-arrow" size={17}/></button><div className="accessory-reference-cell"><button type="button" className="accessory-thumb-button" disabled={busy} onClick={()=>search(a.code)} aria-label={'Ver ficha de '+a.code+' · '+a.name}><AccessoryThumbnail key={a.code+':'+(a.reference_image||'')} api={api} code={a.code} asset={a.reference_image} name={a.name}/></button>{permissions.edit&&<button type="button" className="accessory-reference-edit" disabled={busy} onClick={()=>chooseReference(a.code)} title={a.reference_image?'Cambiar imagen de referencia':'Subir imagen de referencia'} aria-label={(a.reference_image?'Cambiar':'Subir')+' imagen de referencia de '+a.code}><ImagePlus size={18}/></button>}</div></div>)}</div></>}
 </section>}
 </section>;
}
