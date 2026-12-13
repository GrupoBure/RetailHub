import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Download,Search} from 'lucide-react';
import type {TruperResult} from './truper-product';
import './truper-images.css';

type Props={
 api:(path:string,init?:RequestInit)=>Promise<TruperResult>;
 storeId?:string;
 available:boolean;
};
const imageTypes:Record<string,string>={jpeg:'jpg',png:'png',webp:'webp'};

export default function TruperImages({api,storeId,available}:Props){
 const [code,setCode]=useState(''),[source,setSource]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [result,setResult]=useState<TruperResult|null>(null);
 const request=useRef<AbortController|null>(null);
 const [resolution,setResolution]=useState('');
 useEffect(()=>()=>request.current?.abort(),[]);

 async function search(event:FormEvent){
  event.preventDefault();
  if(!storeId||!available||request.current)return;
  const productCode=code.trim();
  if(!/^\d{4,8}$/.test(productCode)){setError('Escribe un código Truper de 4 a 8 dígitos.');return;}
  const controller=new AbortController();
  request.current=controller;
  setBusy(true);setError('');setResult(null);
  setResolution('');
  try{
   const response=await api('exhibitors/truper?store='+encodeURIComponent(storeId),{
    method:'POST',signal:controller.signal,body:JSON.stringify({code:productCode,source:source.trim(),includeDetails:true})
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

 const product=result?.product;
 const format=result?.imageDataUrl.match(/^data:image\/(jpeg|png|webp);base64,/)?.[1];
 const details=result?.details;
 const hasSpecs=details?.sections.some(section=>section.title==='Especificaciones'&&section.rows.length);

 return <section className="panel truper-images" aria-label="Imágenes Truper">
  <form onSubmit={search} className="truper-images-form">
   <label>Código Truper<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="Ej. 45568" required disabled={busy}/></label>
   <label>Liga de ficha oficial (opcional)<input type="url" value={source} onChange={e=>setSource(e.target.value)} maxLength={1500} placeholder="https://www.truper.com/ficha_tecnica/…" disabled={busy}/></label>
   <button className="primary" disabled={busy||!available||!storeId}><Search size={17}/>Buscar producto</button>
  </form>
  {!available&&<p>La consulta de Truper no está disponible.</p>}
  {available&&!storeId&&<p>Se necesita una tienda activa para consultar el catálogo.</p>}
  {busy&&<p role="status">Consultando el catálogo de Truper…</p>}
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {result&&product&&<>
   <h2>{product.description}</h2>
   <div className="truper-images-results">
    <div>
     {format?<figure>
      <figcaption>Foto original{resolution&&` · ${resolution} px`}</figcaption>
      <div className="truper-image-preview">
       <img src={result.imageDataUrl} alt={product.description} onLoad={event=>{
        const {naturalWidth,naturalHeight}=event.currentTarget;
        setResolution(`${naturalWidth} × ${naturalHeight}`);
       }}/>
      </div>
      <a className="primary truper-image-download" href={result.imageDataUrl} download={`${product.code}.${imageTypes[format]}`}>
       <Download size={17}/>Descargar foto original
      </a>
     </figure>:<p role="status">La foto original no está disponible para esta consulta.</p>}
     {result.drawingDataUrl&&<figure className="truper-image-download">
      <figcaption>Dibujo de la ficha</figcaption>
      <div className="truper-image-preview"><img src={result.drawingDataUrl} alt={`Dibujo técnico de ${product.description}`}/></div>
     </figure>}
    </div>
    <div className="truper-product-details">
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
     <ul className="truper-product-links">
      <li><a href={product.source} target="_blank" rel="noreferrer">Abrir ficha oficial</a></li>
      {details?.links.map(link=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}</a></li>)}
     </ul>
    </div>
   </div>
  </>}
 </section>;
}
