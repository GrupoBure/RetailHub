import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,ZoomIn,ZoomOut,RotateCcw,LoaderCircle} from 'lucide-react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
import './mobile-planogram.css';

export function useMobilePdfViewer(){
  const media='(max-width: 900px), (pointer: coarse)';
  const [mobile,setMobile]=useState(()=>window.matchMedia(media).matches);
  useEffect(()=>{const query=window.matchMedia(media),update=()=>setMobile(query.matches);query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
  return mobile;
}
function PdfPage({doc,num,width,defaultRatio,active}:{doc:PDFDocumentProxy;num:number;width:number;defaultRatio:number;active:boolean}){
 const host=useRef<HTMLDivElement>(null),[ratio,setRatio]=useState<number|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!active||width<=0)return;
  let cancelled=false,task:RenderTask|undefined,canvas:HTMLCanvasElement|undefined;setError('');
  (async()=>{
   const page=await doc.getPage(num);if(cancelled)return;
   const base=page.getViewport({scale:1}),cssScale=width/base.width,cssHeight=base.height*cssScale;setRatio(base.height/base.width);
   const quality=Math.min(window.devicePixelRatio||1,2,4096/Math.max(width,cssHeight),Math.sqrt(6000000/Math.max(1,width*cssHeight)));
   const view=page.getViewport({scale:cssScale*quality});
   canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(view.width));canvas.height=Math.max(1,Math.ceil(view.height));canvas.setAttribute('aria-label','Página '+num);
   task=page.render({canvas,viewport:view,background:'#fff'});await task.promise;
   if(cancelled||!host.current){canvas.width=0;canvas.height=0;return;}
   const old=host.current.querySelector('canvas');if(old){old.width=0;old.height=0;}
   host.current.replaceChildren(canvas);
  })().catch(e=>{if(!cancelled){setError('No se pudo mostrar esta página.');if(canvas){canvas.width=0;canvas.height=0;}}});
  return()=>{cancelled=true;task?.cancel();if(canvas&&canvas.parentNode!==host.current){canvas.width=0;canvas.height=0;}};
 },[doc,num,width,active,retry]);
 useEffect(()=>{if(!active&&host.current){const old=host.current.querySelector('canvas');if(old){old.width=0;old.height=0;}host.current.replaceChildren();}},[active]);
 useEffect(()=>()=>{const old=host.current?.querySelector('canvas');if(old){old.width=0;old.height=0;}},[]);
 return <div className="mpdf-page" data-page={num} style={{width,height:Math.max(1,width*(ratio??defaultRatio))}}><div ref={host} className="mpdf-sheet"/>{active&&error?<div className="mpdf-page-error"><p>{error}</p><button className="secondary" onClick={()=>setRetry(n=>n+1)}>Reintentar</button></div>:null}<span className="mpdf-page-number">{num}</span></div>;
}

export default function MobilePlanogramViewer({url}:{url:string}){
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[ratio,setRatio]=useState(1.3),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[width,setWidth]=useState(0),[zoom,setZoom]=useState(1),[current,setCurrent]=useState(1),[pageInput,setPageInput]=useState('1'),[visible,setVisible]=useState<Set<number>>(new Set([1]));
 const scroller=useRef<HTMLDivElement>(null),raf=useRef(0),currentRef=useRef(1),widthRef=useRef(0),resizeAnchor=useRef<{page:number;relative:number}|null>(null);
 useEffect(()=>{
  let cancelled=false,loading:ReturnType<typeof import('pdfjs-dist').getDocument>|undefined;
  setPdf(null);setError('');setCurrent(1);currentRef.current=1;setPageInput('1');setZoom(1);setVisible(new Set([1]));
  (async()=>{const lib=await import('pdfjs-dist'),worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');if(cancelled)return;lib.GlobalWorkerOptions.workerSrc=worker.default;
   loading=lib.getDocument({url,isEvalSupported:false});const doc=await loading.promise;if(cancelled)return;const first=await doc.getPage(1);if(cancelled)return;const v=first.getViewport({scale:1});setRatio(v.height/v.width);setPdf(doc);
  })().catch(()=>{if(!cancelled)setError('No se pudo abrir el PDF. Comprueba tu conexión o vuelve a intentarlo.');});
  return()=>{cancelled=true;if(loading)void loading.destroy().catch(()=>{});};
 },[url,attempt]);
 useEffect(()=>{const el=scroller.current;if(!el||!pdf)return;const measure=()=>{const next=Math.max(1,el.clientWidth-20);if(next===widthRef.current)return;const page=currentRef.current,node=el.querySelector<HTMLElement>('[data-page="'+page+'"]');if(widthRef.current&&node)resizeAnchor.current={page,relative:Math.max(0,(el.scrollTop-node.offsetTop)/Math.max(1,node.offsetHeight))};widthRef.current=next;setWidth(next);};measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect();},[pdf]);
 useLayoutEffect(()=>{const anchor=resizeAnchor.current,el=scroller.current;if(!anchor||!el)return;resizeAnchor.current=null;const node=el.querySelector<HTMLElement>('[data-page="'+anchor.page+'"]');if(node)el.scrollTop=Math.max(0,node.offsetTop+anchor.relative*node.offsetHeight-8);},[width]);
 useEffect(()=>{const root=scroller.current;if(!root||!pdf||!width)return;
  const observer=new IntersectionObserver(entries=>{setVisible(previous=>{const next=new Set(previous);for(const entry of entries){const n=Number((entry.target as HTMLElement).dataset.page);if(entry.isIntersecting)next.add(n);else next.delete(n);}return next;});},{root,rootMargin:'480px 0px',threshold:0});
  root.querySelectorAll('[data-page]').forEach(el=>observer.observe(el));return()=>observer.disconnect();
 },[pdf,!!width]);
 useEffect(()=>()=>cancelAnimationFrame(raf.current),[]);
 const setPage=(n:number)=>{if(currentRef.current!==n){currentRef.current=n;setCurrent(n);setPageInput(String(n));}};
 function onScroll(){cancelAnimationFrame(raf.current);raf.current=requestAnimationFrame(()=>{const el=scroller.current;if(!el||!pdf)return;const pages=el.querySelectorAll<HTMLElement>('[data-page]');if(!pages.length)return;const pos=el.scrollTop+Math.min(100,el.clientHeight*.2);let l=0,h=pages.length-1;while(l<h){const m=Math.floor((l+h)/2);if(pages[m].offsetTop+pages[m].offsetHeight<pos)l=m+1;else h=m;}setPage(l+1);});}
 function go(value:number){if(!pdf||!Number.isFinite(value))return;const n=Math.max(1,Math.min(pdf.numPages,Math.trunc(value))),el=scroller.current,node=el?.querySelector<HTMLElement>('[data-page="'+n+'"]');if(el&&node){el.scrollTop=Math.max(0,node.offsetTop-8);setPage(n);setPageInput(String(n));}}
 function changeZoom(next:number){const el=scroller.current,node=el?.querySelector<HTMLElement>('[data-page="'+currentRef.current+'"]');const relative=node&&el?Math.max(0,(el.scrollTop-node.offsetTop)/Math.max(1,node.offsetHeight)):0;const n=currentRef.current;setZoom(next);requestAnimationFrame(()=>{const target=el?.querySelector<HTMLElement>('[data-page="'+n+'"]');if(el&&target){el.scrollTop=Math.max(0,target.offsetTop+relative*target.offsetHeight-8);if(next===1)el.scrollLeft=0;}});}
 if(error)return <div className="viewer-example"><p role="alert">{error}</p><button className="secondary" onClick={()=>setAttempt(n=>n+1)}>Reintentar</button></div>;
 if(!pdf)return <div className="viewer-example"><LoaderCircle className="spin"/><p>Preparando páginas del documento…</p></div>;
 const pageWidth=Math.max(1,width*zoom);
 return <div className="mpdf-viewer">
 <div className="mpdf-controls"><div className="mpdf-pagination"><button className="secondary" aria-label="Página anterior" disabled={current<=1} onClick={()=>go(current-1)}><ChevronLeft size={20}/></button><form onSubmit={e=>{e.preventDefault();go(Number(pageInput));}}><label>Página <input type="number" inputMode="numeric" min={1} max={pdf.numPages} value={pageInput} aria-label="Ir a página" onChange={e=>setPageInput(e.target.value)} onBlur={()=>{if(pageInput!==String(current))go(Number(pageInput));}}/></label><span>de {pdf.numPages}</span></form><button className="secondary" aria-label="Página siguiente" disabled={current>=pdf.numPages} onClick={()=>go(current+1)}><ChevronRight size={20}/></button></div>
 <div className="mpdf-zoom"><button className="secondary" aria-label="Alejar" disabled={zoom<=1} onClick={()=>changeZoom(Math.max(1,zoom-.5))}><ZoomOut size={18}/></button><button className="secondary" aria-label="Ajustar al ancho" onClick={()=>changeZoom(1)}><RotateCcw size={16}/>{Math.round(zoom*100)}%</button><button className="secondary" aria-label="Acercar" disabled={zoom>=3} onClick={()=>changeZoom(Math.min(3,zoom+.5))}><ZoomIn size={18}/></button></div></div>
 <div className="mpdf-scroll" ref={scroller} onScroll={onScroll} aria-label="Páginas del planograma" tabIndex={0}>{Array.from({length:pdf.numPages},(_,i)=><PdfPage key={i+1} doc={pdf} num={i+1} width={pageWidth} defaultRatio={ratio} active={!!width&&visible.has(i+1)}/>)}</div>
 </div>;
}
