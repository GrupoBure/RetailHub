import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Download,Search} from 'lucide-react';
import type {TruperResult} from './truper-product';
import {truperCutout} from './truper-cutout';
import './truper-images.css';

type Props={
 api:(path:string,init?:RequestInit)=>Promise<TruperResult>;
 storeId?:string;
 available:boolean;
};
type Result={
 product:TruperResult['product'];
 original:string;
 cutout?:{url:string;width:number;height:number};
};

export default function TruperImages({api,storeId,available}:Props){
 const [code,setCode]=useState(''),[source,setSource]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [result,setResult]=useState<Result|null>(null);
 const request=useRef<AbortController|null>(null);
 const url=useRef('');
 useEffect(()=>()=>{request.current?.abort();if(url.current)URL.revokeObjectURL(url.current);},[]);

 async function search(event:FormEvent){
  event.preventDefault();
  if(!storeId||!available||request.current)return;
  const productCode=code.trim();
  if(!/^\d{4,8}$/.test(productCode)){setError('Escribe un código Truper de 4 a 8 dígitos.');return;}
  const controller=new AbortController();
  request.current=controller;
  setBusy(true);setError('');setResult(null);
  if(url.current){URL.revokeObjectURL(url.current);url.current='';}
  try{
   const response=await api('exhibitors/truper?store='+encodeURIComponent(storeId),{
    method:'POST',signal:controller.signal,body:JSON.stringify({code:productCode,source:source.trim()})
   });
   if(controller.signal.aborted)return;
   if(response.product.code!==productCode)throw Error('La ficha recibida corresponde a otro código.');
   if(!/^data:image\/(jpeg|png|webp);base64,/.test(response.imageDataUrl))throw Error('La ficha no trae una foto de producto disponible.');
   const original={product:response.product,original:response.imageDataUrl};
   setResult(original);
   const {png,width,height}=await truperCutout(original.original);
   if(controller.signal.aborted)return;
   url.current=URL.createObjectURL(png);
   setResult({...original,cutout:{url:url.current,width,height}});
  }catch(e){
   if(!controller.signal.aborted)setError((e as Error).message);
  }finally{
   request.current=null;
   if(!controller.signal.aborted)setBusy(false);
  }
 }

 return <section className="panel truper-images" aria-label="Imágenes Truper">
  <form onSubmit={search} className="truper-images-form">
   <label>Código Truper<input value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder="Ej. 45568" required disabled={busy}/></label>
   <label>Liga de ficha oficial (opcional)<input type="url" value={source} onChange={e=>setSource(e.target.value)} maxLength={1500} placeholder="https://www.truper.com/ficha_tecnica/…" disabled={busy}/></label>
   <button className="primary" disabled={busy||!available||!storeId}><Search size={17}/>Quitar fondo</button>
  </form>
  {!available&&<p>La consulta de Truper no está disponible.</p>}
  {available&&!storeId&&<p>Se necesita una tienda activa para consultar el catálogo.</p>}
  {busy&&<p role="status">{result?'Quitando el fondo…':'Buscando la foto oficial…'}</p>}
  {error&&<p className="error-banner" role="alert">{error}</p>}
  {result&&<>
   <h2>{result.product.description}</h2>
   <div className="truper-images-results">
    <figure><figcaption>Foto original</figcaption><div className="truper-image-preview"><img src={result.original} alt={result.product.description}/></div></figure>
    {result.cutout&&<figure><figcaption>PNG transparente · {result.cutout.width} × {result.cutout.height} px</figcaption><div className="truper-image-preview truper-image-transparent"><img src={result.cutout.url} alt={result.product.description+' sin fondo'}/></div></figure>}
   </div>
   {result.cutout&&<a className="primary" href={result.cutout.url} download={result.product.code+'-sin-fondo.png'}><Download size={17}/>Descargar PNG</a>}
  </>}
 </section>;
}
