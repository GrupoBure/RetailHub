import {useEffect,useRef,useState} from 'react';
import {FileText,FileCode,Image,Upload,Download,Plus,Pencil,RefreshCw,X} from 'lucide-react';
import {fetchDropboxFile,saveDropboxFile} from './dropboxDelivery';
import './provider-documents.css';
import {watchProviderDocuments} from './provider-documents-realtime';
type Request=(path:string,init?:RequestInit)=>Promise<any>;
type Row={id:string;project:string;provider:string;description:string;closed:boolean;updated_at:string;closed_at:string|null};
type Attachment={id:string;row_id:string;slot:string;filename:string};
const slots=[['quote','Cotización'],['invoice','Factura'],['complement','Complemento'],['payment','Comprobante de pago'],['settlement','Finiquito'],['final_payment','Comprobante de finiquito']] as const;
const empty={project:'',provider:'',description:''};
export default function ProviderDocuments({api,stores,canEdit}:{api:Request;stores:{name:string}[];canEdit:boolean}){
 const current=useRef(api);current.current=api;
 const [rows,setRows]=useState<Row[]>([]),[files,setFiles]=useState<Attachment[]>([]),[project,setProject]=useState(''),[status,setStatus]=useState('all'),[search,setSearch]=useState(''),[draft,setDraft]=useState<(typeof empty&Partial<Row>)|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[live,setLive]=useState(false);
 const projects=[...new Set([...stores.map(s=>s.name),...rows.map(r=>r.project)])].sort((a,b)=>a.localeCompare(b,'es'));
 const filtered=rows.filter(r=>(!project||r.project===project)&&(status==='all'||r.closed===(status==='closed'))&&[r.provider,r.description].join(' ').toLowerCase().includes(search.toLowerCase()));
 const refreshState=useRef({active:false,request:0,pending:false,working:false,lastStart:0,dirty:false,wake:()=>{}});
 async function refresh(){
  const state=refreshState.current;
  const request=++state.request;state.pending=true;state.dirty=false;state.lastStart=Date.now();
  try{
   const d=await current.current('provider-documents',{cache:'no-store'});
   if(state.active&&request===state.request){setRows(d.rows);setFiles(d.files);setLoading(false);setLoadError('');}
  }finally{if(request===state.request){state.pending=false;if(state.dirty)state.wake();}}
 }
 useEffect(()=>{
  const state=refreshState.current;state.active=true;
  let timer:number|undefined;
  const flush=()=>{
   if(!state.active||!state.dirty||state.working||state.pending||document.visibilityState!=='visible')return;
   void refresh().catch(e=>{if(state.active)setLoadError(e.message);});
  };
  const schedule=()=>{state.dirty=true;window.clearTimeout(timer);timer=window.setTimeout(flush,250);};
  state.wake=schedule;
  const resume=()=>{if(document.visibilityState==='visible'&&Date.now()-state.lastStart>=5000)schedule();else if(state.dirty)flush();};
  void refresh().catch(e=>{if(state.active){setLoadError(e.message);setLoading(false);}});
  let stop=()=>{};
  try{stop=watchProviderDocuments((path,init)=>current.current(path,init),schedule,setLive);}catch{setLive(false);}
  window.addEventListener('focus',resume);
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  return ()=>{state.active=false;state.request++;state.pending=false;state.dirty=false;window.clearTimeout(timer);stop();window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
 },[]);
 async function run(fn:()=>Promise<void>){
  const state=refreshState.current;if(state.working)return;
  state.working=true;state.request++;state.pending=false;setBusy(true);setError('');
  try{await fn();}catch(e){if(state.active)setError((e as Error).message);}finally{state.working=false;if(state.active){setBusy(false);setLoading(false);if(state.dirty)state.wake();}}
 }
 const send=(path:string,method:string,body:unknown)=>current.current(path,{method,body:JSON.stringify(body)});
 function upload(row:Row,slot:string,list:FileList|null){if(!list?.length)return;const selected=Array.from(list);void run(async()=>{for(const file of selected){await current.current('provider-documents/'+row.id+'/upload?slot='+slot+'&name='+encodeURIComponent(file.name),{method:'POST',body:file,headers:{'Content-Type':'application/octet-stream'}});await refresh();}});}
 async function download(file:Attachment){await run(async()=>{const result=await send('provider-documents/'+file.id+'/delivery','POST',{});const response=await fetchDropboxFile(result.url);saveDropboxFile(await response.blob(),file.filename);});}
 const archive=(file:Attachment)=>{if(!canEdit||!window.confirm('¿Retirar '+file.filename+' de este registro? Se conservará el original en Dropbox.'))return;void run(async()=>{await send('provider-documents/'+file.id+'/archive','PATCH',{});await refresh();});};
 const toggle=(row:Row)=>{if(!canEdit)return;if(!row.closed&&!window.confirm('¿Confirmas que esta operación está finiquitada?'))return;void run(async()=>{await send('provider-documents/'+row.id,'PATCH',{closed:!row.closed,updated_at:row.updated_at});await refresh();});};
 return <section className="panel pd-panel">
 <div className="pd-toolbar"><label>Proyecto<select value={project} disabled={busy} onChange={e=>setProject(e.target.value)}><option value="">Todos los proyectos</option>{projects.map(p=><option key={p}>{p}</option>)}</select></label><label>Estado<select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Todos</option><option value="open">Abiertos</option><option value="closed">Cerrados</option></select></label><label>Buscar<input placeholder="Proveedor o descripción" value={search} onChange={e=>setSearch(e.target.value)}/></label><button className="secondary small" disabled={busy} onClick={()=>void run(refresh)}><RefreshCw size={16}/>Actualizar</button>{canEdit&&<button className="primary" disabled={busy||!!draft} onClick={()=>setDraft({...empty,project})}><Plus size={16}/>Agregar registro</button>}</div>
 <p className="pd-caption">{filtered.length} registros · {filtered.filter(r=>!r.closed).length} abiertos · {filtered.filter(r=>r.closed).length} cerrados</p>
 {(error||loadError)&&<div role="alert" className="error-banner">{error||loadError}</div>}
 {canEdit&&draft&&<form className="pd-form" onSubmit={e=>{e.preventDefault();void run(async()=>{await send('provider-documents'+(draft.id?'/'+draft.id:''),draft.id?'PATCH':'POST',{project:draft.project,provider:draft.provider,description:draft.description,updated_at:draft.updated_at});await refresh();setProject(draft.project.trim());setDraft(null);});}}><label>Proyecto<input required maxLength={160} list="pd-projects" value={draft.project} onChange={e=>setDraft({...draft,project:e.target.value})}/><datalist id="pd-projects">{projects.map(p=><option key={p} value={p}/>)}</datalist></label><label>Proveedor<input required maxLength={160} value={draft.provider} onChange={e=>setDraft({...draft,provider:e.target.value})}/></label><label>Descripción<textarea maxLength={2000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label><div className="pd-form-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setDraft(null)}>Cancelar</button><button className="primary" disabled={busy}>Guardar</button></div></form>}
 <div className="table-scroll pd-scroll"><table className="pd-table"><thead><tr><th>Proveedor</th><th>Descripción</th>{slots.map(([id,label])=><th key={id}>{label}</th>)}<th>Estado</th></tr></thead><tbody>
 {filtered.map(row=><tr key={row.id}><td><b>{row.provider}</b><small>{row.project}</small>{canEdit&&<button className="text-link" disabled={busy||!!draft} onClick={()=>setDraft({...row})}><Pencil size={13}/>Editar</button>}</td><td className="pd-description">{row.description||'—'}</td>{slots.map(([id,label])=><td key={id}><div className="pd-files">{files.filter(f=>f.row_id===row.id&&f.slot===id).map(f=>{const ext=f.filename.split('.').at(-1)?.toUpperCase();const Icon=ext==='XML'?FileCode:['PNG','JPG','JPEG','WEBP'].includes(ext||'')?Image:FileText;return <div key={f.id} className="pd-file-wrap"><button className={'pd-file pd-'+ext?.toLowerCase()} title={f.filename} disabled={busy} onClick={()=>void download(f)}><Icon size={19}/><span>{ext}</span><Download size={12}/><small>{f.filename}</small></button>{canEdit&&!row.closed&&<button type="button" className="icon-btn danger-icon pd-remove" title="Retirar archivo" aria-label={'Retirar '+f.filename} disabled={busy} onClick={()=>archive(f)}><X size={15}/></button>}</div>;})}{canEdit&&!row.closed&&<label className={'pd-upload '+(busy?'pd-disabled':'')}><Upload size={14}/>Adjuntar<input disabled={busy} type="file" multiple accept=".pdf,.xml,.xlsx,.xls,.png,.jpg,.jpeg,.webp" aria-label={'Adjuntar '+label+' de '+row.provider} onChange={e=>{upload(row,id,e.target.files);e.target.value='';}}/></label>}</div></td>)}<td><label className={'pd-status '+(row.closed?'closed':'')}><input type="checkbox" checked={row.closed} disabled={busy||!canEdit} onChange={()=>toggle(row)}/>{row.closed?'Cerrado':'Abierto'}</label><small>{row.closed?'Finiquitado':'En proceso'}</small></td></tr>)}
 {!filtered.length&&<tr><td colSpan={9} className="pd-empty">{loading?'Cargando documentos…':'No hay registros para estos filtros.'}</td></tr>}
 </tbody></table></div><p className="pd-caption">PDF, XML, Excel e imágenes · Hasta 10 MB por archivo · Descargas originales desde Dropbox · {live?'Actualización en tiempo real':'Conectando actualización en tiempo real · También puedes actualizar al volver a esta ventana'}.</p></section>;
}
