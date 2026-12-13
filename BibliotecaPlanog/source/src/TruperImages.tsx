import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Copy,Download,Search} from 'lucide-react';
import type {TruperResult} from './truper-product';
import './truper-images.css';

type Props={
 api:(path:string,init?:RequestInit)=>Promise<TruperResult>;
 storeId?:string;
 available:boolean;
};
const imageTypes:Record<string,string>={jpeg:'jpg',png:'png',webp:'webp'};
type SavePicker=(options:{suggestedName:string})=>Promise<{
 createWritable:()=>Promise<{write:(blob:Blob)=>Promise<void>;close:()=>Promise<void>;abort:()=>Promise<void>}>;
}>;

export default function TruperImages({api,storeId,available}:Props){
 const [code,setCode]=useState(''),[source,setSource]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [result,setResult]=useState<TruperResult|null>(null);
 const request=useRef<AbortController|null>(null);
 const [previewFailed,setPreviewFailed]=useState(false);
 const [downloading,setDownloading]=useState(false);
 const [copyStatus,setCopyStatus]=useState('');
 const productText=useRef<HTMLDivElement>(null);
 useEffect(()=>()=>request.current?.abort(),[]);

 async function search(event:FormEvent){
  event.preventDefault();
  if(!storeId||!available||request.current)return;
  const productCode=code.trim();
  if(!/^\d{4,8}$/.test(productCode)){setError('Escribe un código Truper de 4 a 8 dígitos.');return;}
  const controller=new AbortController();
  request.current=controller;
  setBusy(true);setError('');setResult(null);
  setPreviewFailed(false);
  setCopyStatus('');
  try{
   const response=await api('exhibitors/truper-catalog?store='+encodeURIComponent(storeId),{
    method:'POST',signal:controller.signal,body:JSON.stringify({code:productCode,source:source.trim(),mode:'preview'})
   });
   if(controller.signal.aborted)return;
   if(response.product.code!==productCode)throw Error('La ficha recibida corresponde a otro código.');
   setResult(response);
  }catch(e){
   if(!controller.signal.aborted)setError((e as Error).message);
  }finally{
   request.current=null;
   if(!controller.signal.aborted)setBusy(false);
  }
 }

 async function download(){
  if(!result?.photoURL||!storeId||request.current)return;
  const {product,photoURL}=result;
  const controller=new AbortController();
  request.current=controller;
  setError('');setDownloading(true);
  try{
   const picker=(window as Window&{showSaveFilePicker?:SavePicker}).showSaveFilePicker;
   const extension=new URL(photoURL).pathname.split('.').pop()?.toLowerCase()||'jpg';
   const handle=picker?await picker.call(window,{suggestedName:`${product.code}.${extension}`}):null;
   if(controller.signal.aborted)return;
   const response=await api('exhibitors/truper-catalog?store='+encodeURIComponent(storeId),{
    method:'POST',signal:controller.signal,body:JSON.stringify({code:product.code,source:product.source,mode:'download'})
   });
   if(controller.signal.aborted)return;
   if(response.product.code!==product.code)throw Error('La foto recibida corresponde a otro código.');
   const format=response.imageDataUrl.match(/^data:image\/(jpeg|png|webp);base64,/)?.[1];
   if(!format)throw Error('No se pudo obtener la foto original de Truper.');
   if(handle){
    const blob=await fetch(response.imageDataUrl,{signal:controller.signal}).then(file=>file.blob());
    const writer=await handle.createWritable();
    try{
     await writer.write(blob);
     await writer.close();
    }catch(error){
     await writer.abort().catch(()=>{});
     throw error;
    }
   }else{
    const link=document.createElement('a');
    link.href=response.imageDataUrl;
    link.download=`${product.code}.${imageTypes[format]}`;
    document.body.append(link);
    link.click();
    link.remove();
   }
  }catch(error){
   if(!controller.signal.aborted&&(error as Error).name!=='AbortError')setError((error as Error).message);
  }finally{
   request.current=null;
   if(!controller.signal.aborted)setDownloading(false);
  }
 }

 async function copyProduct(){
  const content=productText.current;
  if(!content)return;
  try{
   await navigator.clipboard.writeText(content.innerText.trim());
   if(productText.current===content)setCopyStatus('Información copiada.');
  }catch{
   if(productText.current===content)setCopyStatus('Selecciona el texto y presiona Ctrl+C.');
  }
 }

 const product=result?.product;
 const details=result?.details;
 const hasSpecs=details?.sections.some(section=>section.title==='Especificaciones'&&section.rows.length);

 return <section className="panel truper-images" aria-label="Imágenes Truper">
  <form onSubmit={search} className="truper-images-form">
   <label>Código Truper<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="Ej. 45568" required disabled={busy||downloading}/></label>
   <label>Liga de ficha oficial (opcional)<input type="url" value={source} onChange={e=>setSource(e.target.value)} maxLength={1500} placeholder="https://www.truper.com/ficha_tecnica/…" disabled={busy||downloading}/></label>
   <button className="primary" disabled={busy||downloading||!available||!storeId}><Search size={17}/>Buscar producto</button>
  </form>
  {!available&&<p>La consulta de Truper no está disponible.</p>}
  {available&&!storeId&&<p>Se necesita una tienda activa para consultar el catálogo.</p>}
  {busy&&<p role="status">Consultando el catálogo de Truper…</p>}
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {result&&product&&<>
   <div className="truper-images-results">
    <div>
     {result.previewURL&&!previewFailed?<figure>
      <figcaption>Vista previa</figcaption>
      <div className="truper-image-preview">
       <img src={result.previewURL} alt={product.description} onError={()=>setPreviewFailed(true)}/>
      </div>
     </figure>:<p role="status">Vista previa no disponible.</p>}
     {result.photoURL&&<button type="button" className="primary truper-image-download" onClick={download} disabled={downloading}>
      <Download size={17}/>{downloading?'Preparando descarga…':'Descargar foto original'}
     </button>}
     {result.drawingURL&&<p><a href={result.drawingURL} target="_blank" rel="noreferrer">Abrir imagen técnica de la ficha</a></p>}
    </div>
    <section className="truper-product-details" aria-labelledby="truper-product-title">
     <div className="truper-product-actions">
      <button type="button" className="secondary" onClick={copyProduct}><Copy size={16}/>Copiar información</button>
      {copyStatus&&<span role="status">{copyStatus}</span>}
     </div>
     <div ref={productText} className="truper-product-text">
      <h2 id="truper-product-title">{product.description}</h2>
      <dl><dt>Código</dt><dd>{product.code}</dd><dt>Clave</dt><dd>{product.key}</dd>
       {product.brand&&<><dt>Marca</dt><dd>{product.brand}</dd></>}
      </dl>
      {!!details?.features.length&&<><h3>Características</h3><ul>{details.features.map(feature=><li key={feature}>{feature}</li>)}</ul></>}
      {!hasSpecs&&!!product.specs.length&&<><h3>Especificaciones</h3><dl>{product.specs.map(({label,value})=>
       <div key={JSON.stringify([label,value])}><dt>{label}</dt><dd>{value}</dd></div>
      )}</dl></>}
      {details?.sections.map(({title,rows,icons},index)=><section key={`${title}-${index}`}>
       <h3>{title}</h3>
       {!!rows.length&&<table><tbody>{rows.map(row=><tr key={JSON.stringify(row)}>
        <th scope="row">{row[0]}</th>{row.slice(1).map((cell,column)=><td key={column}>{cell}</td>)}
       </tr>)}</tbody></table>}
       {!!icons.length&&<div className="truper-product-icons">{icons.map(icon=><img key={icon} src={icon} alt={new URL(icon).pathname.split('/').pop()?.replace(/\.svg$/i,'')} loading="lazy"/>)}</div>}
      </section>)}
      {details?.origin&&<p>{details.origin}</p>}
     </div>
     <ul className="truper-product-links">
      <li><a href={product.source} target="_blank" rel="noreferrer">Abrir ficha oficial</a></li>
      {details?.links.map(link=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}</a></li>)}
     </ul>
    </section>
   </div>
  </>}
 </section>;
}
