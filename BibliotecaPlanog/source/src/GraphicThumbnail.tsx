import {useEffect,useRef,useState} from 'react';
import {FileImage} from 'lucide-react';

let active=0;
const waiting:Array<()=>void>=[];
async function slot(){
 if(active>=3)await new Promise<void>(resolve=>waiting.push(resolve));
 else active++;
 return ()=>{const next=waiting.shift();if(next)next();else active--;};
}
export default function GraphicThumbnail({id,revision,name,api}:{id:string;revision?:string;name:string;api:(path:string,init?:RequestInit)=>Promise<any>}){
 const host=useRef<HTMLDivElement>(null),apiRef=useRef(api);apiRef.current=api;
 const [near,setNear]=useState(false),[preview,setPreview]=useState(''),[finished,setFinished]=useState(false);
 const supported=/\.(png|jpe?g)$/i.test(name);
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);observer.disconnect();}});
  if(host.current)observer.observe(host.current);
  return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  if(!near||!supported)return;
  const controller=new AbortController();
  setPreview('');setFinished(false);
  void (async()=>{
   const release=await slot();
   try{
    if(controller.signal.aborted)return;
    const {url}=await apiRef.current('graphics/preview',{method:'POST',body:JSON.stringify({id,revision}),signal:controller.signal});
    if(!controller.signal.aborted)setPreview(url||'');
   }catch{/* Keep the card usable when a thumbnail is unavailable. */}
   finally{if(!controller.signal.aborted)setFinished(true);release();}
  })();
  return()=>controller.abort();
 },[near,id,revision,supported]);
 return <div ref={host} className="graphic-thumbnail">{preview
  ?<img src={preview} alt={'Vista previa de '+name} decoding="async" referrerPolicy="no-referrer" onError={()=>setPreview('')}/>
  :<span><FileImage size={28}/>{supported&&near&&!finished?'Cargando miniatura…':'Abre el gráfico para ver sus detalles.'}</span>}</div>;
}
