import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Download,Search,ExternalLink,Copy,ImageOff} from 'lucide-react';
import type {TruperCatalogResult} from './truper-product';
import type {DimensionReading} from './truper-dimensions';
import './truper-images.css';

type Props={api:(path:string,init?:RequestInit)=>Promise<any>;available:boolean};

export default function TruperImages({api,available}:Props){
 const [code,setCode]=useState(''),[source,setSource]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[downloadBusy,setDownloadBusy]=useState(false),[photoError,setPhotoError]=useState(false),[copyStatus,setCopyStatus]=useState('');
 const [result,setResult]=useState<TruperCatalogResult|null>(null);
 const [dimensions,setDimensions]=useState<DimensionReading[]>([]),[dimensionBusy,setDimensionBusy]=useState(false),[dimensionMessage,setDimensionMessage]=useState(''),[allowRelay,setAllowRelay]=useState(false);
 const dimensionRequest=useRef<AbortController|null>(null);
 const request=useRef<AbortController|null>(null),downloadRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>{request.current?.abort();downloadRequest.current?.abort();dimensionRequest.current?.abort();},[]);

 async function scanDimensions(value:TruperCatalogResult,relay=false,manual?:Blob){
  dimensionRequest.current?.abort();const controller=new AbortController();dimensionRequest.current=controller;
  setDimensionBusy(true);setDimensionMessage('');setDimensions([]);
  try{
   const {recognizeTruperDimensions}=await import('./truper-ocr');
   let remaining=2_000_000;
   const load=async(url:string,signal:AbortSignal)=>{
    try{const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok||Number(response.headers.get('content-length'))>2_000_000)throw Error('Archivo no disponible');const blob=await response.blob();if(blob.size>2_000_000)throw Error('Archivo demasiado grande');return blob;}catch(e){
     signal.throwIfAborted();if(!(e instanceof TypeError)||!relay||remaining<=0)throw e;
     const blob:Blob=await api('truper-images/dimension-media',{method:'POST',signal,body:JSON.stringify({url,maxBytes:remaining})});
     remaining-=blob.size;return blob;
    }
   };
   const found=await recognizeTruperDimensions(value,controller.signal,load,manual);
   if(controller.signal.aborted)return;
   setDimensions(found.readings);
   setDimensionMessage(found.readings.length?(found.failed?'Se encontraron medidas, pero no se pudieron revisar todos los archivos. Verifica las cotas en el original.':'Verifica las cotas reconocidas contra el original.'):(found.failed?'No se pudo leer todo el material oficial. Puedes abrir la imagen o PDF y cargarlo aquí para leerlo localmente.':'No se identificaron medidas explícitas en las fuentes revisadas.'));
  }catch(e){if(!controller.signal.aborted)setDimensionMessage('No se pudieron analizar las medidas. Consulta la ficha o carga el archivo original.');}
  finally{if(dimensionRequest.current===controller){dimensionRequest.current=null;setDimensionBusy(false);}}
 }
 async function search(event:FormEvent){
  event.preventDefault();if(!available||request.current)return;
  const productCode=code.trim();
  if(!/^\d{4,8}$/.test(productCode)){setError('Escribe un código Truper de 4 a 8 dígitos.');return;}
  const controller=new AbortController();request.current=controller;
  downloadRequest.current?.abort();downloadRequest.current=null;setDownloadBusy(false);
  dimensionRequest.current?.abort();dimensionRequest.current=null;setDimensionBusy(false);setDimensions([]);setDimensionMessage('');
  setBusy(true);setError('');setCopyStatus('');setPhotoError(false);setResult(null);
  try{
   const response=await api('truper-images/lookup',{method:'POST',signal:controller.signal,body:JSON.stringify({code:productCode,source:source.trim()})});
   if(controller.signal.aborted)return;
   if(response.product.code!==productCode)throw Error('La ficha recibida corresponde a otro código.');
   setResult(response);
   if(!response.product.dimensions&&(response.drawingURLs?.length||response.drawingURL||response.pdfURL))void scanDimensions(response,allowRelay);
  }catch(e){if(!controller.signal.aborted)setError((e as Error).message);}
  finally{if(request.current===controller)request.current=null;if(!controller.signal.aborted)setBusy(false);}
 }
 async function download(){
  if(!result?.imageURL||downloadRequest.current)return;
  const controller=new AbortController();downloadRequest.current=controller;setDownloadBusy(true);setCopyStatus('');
  try{
   const response=await fetch(result.imageURL,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
   if(!response.ok)throw Error('No se pudo descargar.');
   const blob=await response.blob();if(!/^image\/(jpeg|png|webp)$/i.test(blob.type))throw Error('El archivo no es una imagen.');
   if(controller.signal.aborted)return;
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=result.product.code+'-'+result.product.key.replace(/[^a-zA-Z0-9_-]/g,'_')+'.'+(blob.type==='image/jpeg'?'jpg':blob.type.split('/')[1]);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
  }catch{if(!controller.signal.aborted)setCopyStatus('El servidor de Truper no permite la descarga directa desde esta página. Usa «Abrir original» y guarda la imagen desde tu navegador.');}
  finally{if(downloadRequest.current===controller){downloadRequest.current=null;setDownloadBusy(false);}}
 }
 async function copyInfo(){
  if(!result)return;
  const p=result.product,text=[p.description,'Código: '+p.code,'Clave: '+p.key,...(p.brand?['Marca: '+p.brand]:[]),...((p.warranty||p.warrantySeals?.length)?['Garantía: '+(p.warranty||'Consultar sello oficial'),...(p.warrantySeals||[]).filter(s=>!s.label).map(s=>'Sello de garantía: '+s.url)]:['Garantía: no especificada en la ficha']),...p.specs.map(s=>s.label+': '+s.value),...dimensions.map(d=>d.label+': '+d.value+' (lectura de cotas; verificar)'), 'Ficha: '+p.source].join('\n');
  try{await navigator.clipboard.writeText(text);setCopyStatus('Información copiada.');}catch{setCopyStatus('Selecciona el texto de la ficha y cópialo manualmente.');}
 }
 return <section className="panel truper-images" aria-label="Imágenes Truper">
  <form onSubmit={search} className="truper-images-form">
   <label>Código Truper<input value={code} onChange={e=>{setCode(e.target.value);setSource('');}} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="Ej. 104413" required disabled={busy}/></label>
   <label>Liga de ficha oficial (opcional)<input type="url" value={source} onChange={e=>setSource(e.target.value)} maxLength={1500} placeholder="https://www.truper.com/ficha_tecnica/…" disabled={busy}/></label>
   <button className="primary" disabled={busy||!available}><Search size={17}/>{busy?'Buscando…':'Buscar producto'}</button>
  </form>
  <label className="truper-dim-option"><input type="checkbox" checked={allowRelay} onChange={e=>setAllowRelay(e.target.checked)}/>Si Truper bloquea la lectura directa, permitir respaldo temporal de medidas (máx. 2 MB por búsqueda)</label>
  {!available&&<p>La consulta de Truper aún no está disponible. Actualiza la página.</p>}
  {busy&&<p role="status">Consultando la ficha oficial de Truper…</p>}
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {result&&<>
   <div className="truper-product-heading"><div><h2>{result.product.description}</h2><p>{result.product.code} · {result.product.key}{result.product.brand?' · '+result.product.brand:''}</p></div><a className="secondary" href={result.product.source} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>Ficha oficial</a></div>
   <div className="truper-images-results">
    <figure><figcaption>Fotografía original</figcaption><div className="truper-image-preview">{result.imageURL&&!photoError?<img src={result.imageURL} alt={result.product.description} referrerPolicy="no-referrer" onError={()=>setPhotoError(true)}/>:<div className="truper-no-image"><ImageOff size={28}/><p>{photoError?'No se pudo mostrar la fotografía.':'La ficha no contiene una foto identificable.'}</p></div>}</div>
     {result.imageURL&&<div className="truper-product-actions"><button type="button" className="primary" onClick={()=>void download()} disabled={downloadBusy}><Download size={17}/>{downloadBusy?'Descargando…':'Descargar original'}</button><a className="secondary" href={result.imageURL} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>Abrir original</a></div>}
    </figure>
    <div className="truper-product-info"><div className="truper-spec-heading"><h3>Especificaciones técnicas</h3><button type="button" className="secondary" onClick={()=>void copyInfo()}><Copy size={16}/>Copiar información</button></div>
     <dl className="truper-specs"><dt>Código</dt><dd>{result.product.code}</dd><dt>Clave</dt><dd>{result.product.key}</dd>{result.product.brand&&<><dt>Marca</dt><dd>{result.product.brand}</dd></>}</dl>
     <section className="truper-warranty" aria-label="Garantía"><div><h3>Garantía</h3><strong>{result.product.warranty||(result.product.warrantySeals?.length?'Consulta el sello oficial':'No especificada en la ficha')}</strong></div>{result.product.warrantySeals?.length>0&&<div className="truper-warranty-seals">{result.product.warrantySeals.map(s=><a href={s.url} key={s.url} target="_blank" rel="noopener noreferrer" title={s.label?'Garantía: '+s.label:'Ver sello oficial de garantía'}><img src={s.url} alt={s.label?'Garantía de '+s.label:'Sello oficial de garantía'} referrerPolicy="no-referrer" loading="lazy"/></a>)}</div>}</section>
     <section className="truper-dimensions" aria-label="Medidas del producto">
      <h3>Medidas del producto</h3>
      {result.product.dimensions&&<div className="truper-dim-text">{result.product.dimensions.split('\n').map((line,i)=><p key={i}>{line}</p>)}</div>}
      {result.product.installation&&<p className="truper-dim-install"><b>Instalación:</b> {result.product.installation}</p>}
      {dimensionBusy&&<p role="status">Leyendo cotas en la ficha oficial…</p>}
      {!!dimensions.length&&<><p className="truper-dim-notice">Medidas reconocidas automáticamente · verifica contra el original.</p><dl className="truper-specs">{dimensions.map((d,i)=><div className="truper-spec-row" key={i}><dt>{d.label}</dt><dd>{d.value} {d.source.startsWith('https://')&&<a href={d.source} target="_blank" rel="noopener noreferrer" title="Ver fuente de la medida"><ExternalLink size={13}/></a>}</dd></div>)}</dl></>}
      {dimensionMessage&&<p className="truper-dim-notice" role="status">{dimensionMessage}</p>}
      {!dimensionBusy&&!result.product.dimensions&&!dimensions.length&&!dimensionMessage&&<p>No hay medidas en el texto de la ficha.</p>}
      <div className="truper-dim-links">
       {(result.drawingURLs?.length?result.drawingURLs:result.drawingURL?[result.drawingURL]:[]).map((url,i)=><a key={url} className="truper-dim-thumbnail" href={url} target="_blank" rel="noopener noreferrer"><img src={url} loading="lazy" alt={'Imagen técnica '+(i+1)} referrerPolicy="no-referrer"/><span>Imagen {i+1}</span></a>)}
      </div>
      <div className="truper-product-actions">
       {result.pdfURL&&<a className="secondary small" href={result.pdfURL} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/>Ficha PDF</a>}
       {!dimensionBusy&&(result.drawingURLs?.length||result.drawingURL||result.pdfURL)&&<button type="button" className="secondary small" onClick={()=>void scanDimensions(result,allowRelay)}>Leer cotas {allowRelay?'con respaldo':'de imágenes / PDF'}</button>}
       <label className="secondary small truper-dim-upload">Leer archivo local <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={dimensionBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void scanDimensions(result,false,file);e.target.value='';}}/></label>
      </div>
     </section>
     {result.product.specs.length>0?<dl className="truper-specs">{result.product.specs.map((s,i)=><div className="truper-spec-row" key={i}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>:<p>No se encontraron especificaciones en texto. Consulta la ficha oficial.</p>}
    </div>
   </div>
   {copyStatus&&<p role="status" className="soft-note">{copyStatus}</p>}
  </>}
 </section>;
}
