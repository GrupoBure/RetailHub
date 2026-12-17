import {fetchDropboxFile} from './dropboxDelivery';
import {useEffect,useRef,useState} from 'react';
import {Box,Search,Plus,Upload,Save,ChevronLeft,ChevronRight,Trash2,FileText,ArrowRight} from 'lucide-react';
import './accessories.css';
type Card={code:string;name:string;details:string;pdf:string;pdf_path?:string;images:string[];readers?:string[];revision?:string};
type Person={id:string;name:string;username:string;enabled:boolean;role:string};
function Preview({api,code,asset,label}:{api:(path:string,init?:RequestInit)=>Promise<any>;code:string;asset:string;label:string}){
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
 return asset.endsWith('.pdf')?<><iframe src={url} title={label} style={{width:'100%',height:'min(72vh,850px)',minHeight:360,border:'1px solid #d8e4e7',borderRadius:8}}/><div className="ex-actions"><a className="secondary" href={url} target="_blank" rel="noreferrer">Abrir PDF en otra pestaña</a><a className="secondary" href={url} download={code+'.pdf'}>Descargar plano</a></div></>:<img src={url} referrerPolicy="no-referrer" alt={label} style={{display:'block',maxWidth:'100%',maxHeight:'60vh',objectFit:'contain',margin:'auto'}}/>;
}
type Permissions={view_all:boolean;create:boolean;edit:boolean;delete:boolean};
export default function Accessories({api,admin,permissions,available,visible}:{api:(path:string,init?:RequestInit)=>Promise<any>;admin:boolean;permissions:Permissions;available:boolean;visible:boolean}){
 const [query,setQuery]=useState(''),[card,setCard]=useState<Card|null>(null),[draft,setDraft]=useState<Card|null>(null),[users,setUsers]=useState<Person[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[photo,setPhoto]=useState(0);
 const [order,setOrder]=useState<'code'|'name'>('code');
 const apiRef=useRef(api);apiRef.current=api;
 const [catalog,setCatalog]=useState<Pick<Card,'code'|'name'>[]|null>(null),[catalogError,setCatalogError]=useState(''),[refresh,setRefresh]=useState(0);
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
 useEffect(()=>{if(!draft)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[!!draft]);
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const patch=(p:Partial<Card>)=>setDraft(d=>d?{...d,...p}:d);
 function edit(existing?:Card){void run(async()=>{if(admin){const r=await api('users');setUsers(r.users);}else setUsers([]);setDraft(existing?structuredClone(existing):{code:query.trim().toUpperCase(),name:'',details:'',pdf:'',images:[],readers:[]});});}
 function search(code=query){setCard(null);setPhoto(0);void run(async()=>{const r=await api('accessories/'+encodeURIComponent(code.trim().toUpperCase()));setCard(r.accessory);});}
 function upload(f:File,pdf:boolean){void run(async()=>{if(f.size>10000000)throw Error('El archivo supera 10 MB.');if(pdf?f.type!=='application/pdf':!/^image\/(jpeg|png|webp)$/.test(f.type))throw Error(pdf?'Selecciona un plano PDF.':'Selecciona JPG, PNG o WebP.');const r=await api('accessories/archivo',{method:'POST',headers:{'Content-Type':f.type},body:f});setDraft(d=>d?{...d,...(pdf?{pdf:r.asset}:{images:[...d.images,r.asset]})}:d);});}
 function save(){if(!draft)return;void run(async()=>{const code=draft.code.trim().toUpperCase();if(!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(code)||!draft.name.trim())throw Error('Indica un código válido y un nombre.');const r=await api('accessories/'+encodeURIComponent(code),{method:draft.revision?'PATCH':'POST',body:JSON.stringify(draft)});setCard(r.accessory);setQuery(code);setDraft(null);setPhoto(0);setRefresh(i=>i+1);setNotice('Ficha guardada. Solo los usuarios autorizados pueden consultarla.');});}
 function remove(){if(!card||!permissions.delete)return;const confirmation=window.prompt('Para eliminar la ficha, escribe el código '+card.code);if(confirmation?.trim().toUpperCase()!==card.code)return;void run(async()=>{await api('accessories/'+encodeURIComponent(card.code),{method:'DELETE',body:JSON.stringify({confirm_code:confirmation,revision:card.revision})});setCard(null);setQuery('');setPhoto(0);setRefresh(i=>i+1);setNotice('Accesorio eliminado del catálogo. Dropbox conserva la recuperación temporal del archivo.');});}
 if(!visible)return null;
 if(!available)return <div className="ex-activation"><Box size={36}/><h2>Accesorios propios</h2><p>Actualiza retailhub-api para activar el catálogo.</p></div>;
 return <section className="ex-workspace">
 {error&&<p className="error-banner" role="alert">{error}</p>}{notice&&<p className="ex-notice" role="status">{notice}</p>}{busy&&<p role="status">Procesando…</p>}
 {!draft&&<form className="ex-top" onSubmit={e=>{e.preventDefault();if(!catalog)search();else if(results?.length===1)search(results[0].code);}}><label>Buscar por código o nombre<input value={query} maxLength={40} onChange={e=>setQuery(e.target.value)} placeholder="Ej. 1092 o rack"/></label><div className="ex-actions">{!catalog&&<button className="primary" disabled={busy||!query.trim()}><Search size={16}/>Buscar por código</button>}{permissions.create&&<button type="button" className="secondary" disabled={busy} onClick={()=>edit()}><Plus size={16}/>Nuevo accesorio</button>}</div></form>}
 {draft?<section className="ex-config"><fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}><h2>{draft.revision?'Editar ficha':'Nuevo accesorio'}</h2><div className="ex-form-grid"><label>Código<input maxLength={40} value={draft.code} disabled={!!draft.revision} onChange={e=>patch({code:e.target.value})}/></label><label>Nombre<input maxLength={160} value={draft.name} onChange={e=>patch({name:e.target.value})}/></label><label className="ex-wide">Descripción, medidas y notas<textarea rows={5} maxLength={6000} value={draft.details} onChange={e=>patch({details:e.target.value})}/></label></div>
 <div className="ex-form-grid"><label><Upload size={16}/> {draft.pdf?'Reemplazar plano PDF':'Subir plano PDF'}<input type="file" accept="application/pdf" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f,true);}}/></label><label>Agregar foto ({draft.images.length}/12)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={draft.images.length>=12} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)upload(f,false);}}/></label></div>
 <div className="ex-actions">{draft.pdf&&<button className="secondary" onClick={()=>patch({pdf:''})}>Quitar plano</button>}{draft.images.map((id,i)=><button key={id} className="secondary" onClick={()=>patch({images:draft.images.filter(a=>a!==id)})}>Quitar foto {i+1}</button>)}</div>
 {admin&&<fieldset className="store-choices"><legend>Accesos individuales heredados</legend><p>Úsalo solo para excepciones. El acceso general se configura desde Usuarios → Accesorios.</p>{users.filter(u=>u.role!=='admin'&&u.enabled).map(u=><label className="store-choice" key={u.id}><input type="checkbox" checked={draft.readers?.includes(u.id)||false} onChange={e=>patch({readers:e.target.checked?[...(draft.readers||[]),u.id]:(draft.readers||[]).filter(id=>id!==u.id)})}/>{u.name} ({u.username})</label>)}</fieldset>}
 <div className="ex-actions"><button className="secondary" onClick={()=>{if(window.confirm('¿Salir sin guardar los cambios de esta ficha?'))setDraft(null);}}>Cancelar</button><button className="primary" onClick={save}><Save size={16}/>Guardar ficha</button></div></fieldset></section>:card?<section className="ex-notes"><button className="secondary" onClick={()=>{setCard(null);setError('');}}>Volver al catálogo</button><h2>{card.code} · {card.name}</h2><p>{card.details}</p><div className="ex-actions">{permissions.edit&&<button className="secondary" disabled={busy} onClick={()=>edit(card)}>Editar ficha</button>}{permissions.delete&&<button className="secondary danger-button" disabled={busy} onClick={remove}><Trash2 size={16}/>Eliminar accesorio</button>}</div>
 <section aria-label="Plano de fabricación"><h3>Plano de fabricación</h3>{card.pdf?<><div className="accessory-pdf-location"><FileText size={18}/><span><small>Ubicación del PDF en Dropbox</small><code>{fullPdfPath(card.pdf_path)}</code></span></div><Preview key={card.code+card.pdf} api={api} code={card.code} asset={card.pdf} label="Plano de fabricación"/></>:<p>Esta ficha todavía no tiene plano.</p>}</section>
 <section aria-label="Fotos del accesorio"><h3>Fotos del accesorio</h3>{card.images.length?<><Preview key={card.code+card.images[photo]} api={api} code={card.code} asset={card.images[photo]} label={card.name+' · Foto '+(photo+1)}/>{card.images.length>1&&<div className="ex-actions" style={{justifyContent:'center',alignItems:'center'}}><button className="secondary" aria-label="Foto anterior" onClick={()=>setPhoto(i=>(i+card.images.length-1)%card.images.length)}><ChevronLeft size={18}/></button><span aria-live="polite">{photo+1} de {card.images.length}</span><button className="secondary" aria-label="Foto siguiente" onClick={()=>setPhoto(i=>(i+1)%card.images.length)}><ChevronRight size={18}/></button></div>}</>:<p>Esta ficha todavía no tiene fotos.</p>}</section></section>:<section className="ex-notes" aria-label="Catálogo de accesorios"><h2>Catálogo de accesorios</h2>
 {catalogError?<p role="status">No se pudo cargar el catálogo. Puedes buscar por código o <button type="button" className="secondary" onClick={()=>setRefresh(i=>i+1)}>reintentar</button>.</p>:!results?<p role="status">Cargando catálogo…</p>:results.length===0?<p>{catalog?.length?'No hay coincidencias.':'No tienes fichas disponibles.'}</p>:<><div className="accessory-list-toolbar"><p>{results.length} {results.length===1?'accesorio':'accesorios'}</p><label>Ordenar por<select value={order} onChange={e=>setOrder(e.target.value as 'code'|'name')}><option value="code">Código · orden numérico</option><option value="name">Nombre · A–Z</option></select></label></div><div className="accessory-list" role="list">{results.map(a=><button type="button" role="listitem" className="accessory-list-row" key={a.code} disabled={busy} onClick={()=>search(a.code)}><span className="accessory-list-code"><Box size={17}/><strong>{a.code}</strong></span><span className="accessory-list-name">{a.name}</span><span className={'accessory-list-path '+(!a.pdf_path?'is-empty':'')}><FileText size={15}/><span><small>PDF</small>{a.pdf_path?<code title={fullPdfPath(a.pdf_path)}>{fullPdfPath(a.pdf_path)}</code>:<em>Sin PDF cargado</em>}</span></span><ArrowRight className="accessory-list-arrow" size={17}/></button>)}</div></>}
 </section>}
 </section>;
}
