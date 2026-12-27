import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,ZoomIn,ZoomOut,LoaderCircle,Minimize,EyeOff,SlidersHorizontal,Printer,Download} from 'lucide-react';
import type {PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
import './mobile-planogram.css';

export function useMobilePdfViewer(){
  const media='(max-width: 900px), (pointer: coarse)';
  const [mobile,setMobile]=useState(()=>window.matchMedia(media).matches);
  useEffect(()=>{const query=window.matchMedia(media),update=()=>setMobile(query.matches);query.addEventListener('change',update);return()=>query.removeEventListener('change',update);},[]);
  return mobile;
}
type FitMode='width'|'page';
type Viewport={width:number;height:number};
const widthFor=(view:Viewport,ratio:number,fit:FitMode,zoom:number)=>Math.max(1,(fit==='page'?Math.min(view.width,view.height/Math.max(.01,ratio)):view.width)*zoom);
const initialFit=():FitMode=>window.matchMedia('(pointer: coarse) and (orientation: landscape)').matches?'page':'width';
function PdfPage({doc,num,viewport,fit,zoom,defaultRatio,active}:{doc:PDFDocumentProxy;num:number;viewport:Viewport;fit:FitMode;zoom:number;defaultRatio:number;active:boolean}){
 const host=useRef<HTMLDivElement>(null),[ratio,setRatio]=useState<number|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);const width=widthFor(viewport,ratio??defaultRatio,fit,zoom);
 useEffect(()=>{
  if(!active||viewport.width<=0||viewport.height<=0)return;
  let cancelled=false,task:RenderTask|undefined,canvas:HTMLCanvasElement|undefined;setError('');
  (async()=>{
   const page=await doc.getPage(num);if(cancelled)return;
   const base=page.getViewport({scale:1}),actualRatio=base.height/base.width,actualWidth=widthFor(viewport,actualRatio,fit,zoom),cssScale=actualWidth/base.width,cssHeight=base.height*cssScale;setRatio(actualRatio);
   const quality=Math.min(window.devicePixelRatio||1,2,4096/Math.max(actualWidth,cssHeight),Math.sqrt(6000000/Math.max(1,actualWidth*cssHeight)));
   const view=page.getViewport({scale:cssScale*quality});
   canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(view.width));canvas.height=Math.max(1,Math.ceil(view.height));canvas.setAttribute('aria-label','Página '+num);
   task=page.render({canvas,viewport:view,background:'#fff'});await task.promise;
   if(cancelled||!host.current){canvas.width=0;canvas.height=0;return;}
   const old=host.current.querySelector('canvas');if(old){old.width=0;old.height=0;}
   host.current.replaceChildren(canvas);
  })().catch(e=>{if(!cancelled){setError('No se pudo mostrar esta página.');if(canvas){canvas.width=0;canvas.height=0;}}});
  return()=>{cancelled=true;task?.cancel();if(canvas&&canvas.parentNode!==host.current){canvas.width=0;canvas.height=0;}};
 },[doc,num,viewport.width,viewport.height,fit,zoom,active,retry]);
 useEffect(()=>{if(!active&&host.current){const old=host.current.querySelector('canvas');if(old){old.width=0;old.height=0;}host.current.replaceChildren();}},[active]);
 useEffect(()=>()=>{const old=host.current?.querySelector('canvas');if(old){old.width=0;old.height=0;}},[]);
 return <div className="mpdf-page" data-page={num} style={{width,height:Math.max(1,width*(ratio??defaultRatio))}}><div ref={host} className="mpdf-sheet"/>{active&&error?<div className="mpdf-page-error"><p>{error}</p><button className="secondary" onClick={()=>setRetry(n=>n+1)}>Reintentar</button></div>:null}<span className="mpdf-page-number">{num}</span></div>;
}

type Props={url:string;fullscreen:boolean;onFullscreen:()=>void;documentTitle:string;documentPosition:string;onPrevious?:()=>void;onNext?:()=>void;controlsHidden:boolean;onToggleControls:()=>void;onPrint?:()=>void;onDownload?:()=>void};
export default function MobilePlanogramViewer({url,fullscreen,onFullscreen,documentTitle,documentPosition,onPrevious,onNext,controlsHidden,onToggleControls,onPrint,onDownload}:Props){
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[ratio,setRatio]=useState(1.3),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[viewport,setViewport]=useState<Viewport>({width:0,height:0}),[fit,setFit]=useState<FitMode>(initialFit),[zoom,setZoom]=useState(1),[current,setCurrent]=useState(1),[pageInput,setPageInput]=useState('1'),[visible,setVisible]=useState<Set<number>>(new Set([1]));
 const scroller=useRef<HTMLDivElement>(null),raf=useRef(0),currentRef=useRef(1),sizeRef=useRef<Viewport>({width:0,height:0}),resizeAnchor=useRef<{page:number;relative:number}|null>(null);
 useEffect(()=>{
  let cancelled=false,loading:ReturnType<typeof import('pdfjs-dist').getDocument>|undefined;
  setPdf(null);setError('');setCurrent(1);currentRef.current=1;setPageInput('1');setFit(initialFit());setZoom(1);setVisible(new Set([1]));
  (async()=>{const lib=await import('pdfjs-dist'),worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');if(cancelled)return;lib.GlobalWorkerOptions.workerSrc=worker.default;
   loading=lib.getDocument({url,isEvalSupported:false});const doc=await loading.promise;if(cancelled)return;const first=await doc.getPage(1);if(cancelled)return;const v=first.getViewport({scale:1});setRatio(v.height/v.width);setPdf(doc);
  })().catch(()=>{if(!cancelled)setError('No se pudo abrir el PDF. Comprueba tu conexión o vuelve a intentarlo.');});
  return()=>{cancelled=true;if(loading)void loading.destroy().catch(()=>{});};
 },[url,attempt]);
 function rememberPosition(){const el=scroller.current,page=currentRef.current,node=el?.querySelector<HTMLElement>('[data-page="'+page+'"]');if(el&&node)resizeAnchor.current={page,relative:Math.max(0,(el.scrollTop-node.offsetTop)/Math.max(1,node.offsetHeight))};}
 useEffect(()=>{const el=scroller.current;if(!el||!pdf)return;const measure=()=>{const style=getComputedStyle(el),next={width:Math.max(1,el.clientWidth-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0')),height:Math.max(1,el.clientHeight-parseFloat(style.paddingTop||'0')-parseFloat(style.paddingBottom||'0'))};if(next.width===sizeRef.current.width&&next.height===sizeRef.current.height)return;if(sizeRef.current.width)rememberPosition();sizeRef.current=next;setViewport(next);};measure();const observer=new ResizeObserver(measure);observer.observe(el);return()=>observer.disconnect();},[pdf,fullscreen]);
 useLayoutEffect(()=>{const anchor=resizeAnchor.current,el=scroller.current;if(!anchor||!el)return;resizeAnchor.current=null;const node=el.querySelector<HTMLElement>('[data-page="'+anchor.page+'"]');if(node)el.scrollTop=Math.max(0,node.offsetTop+anchor.relative*node.offsetHeight-1);},[viewport.width,viewport.height,zoom,fit]);
 useEffect(()=>{if(fullscreen){rememberPosition();setFit(initialFit());setZoom(1);if(scroller.current)scroller.current.scrollLeft=0;}},[fullscreen]);
 useEffect(()=>{const root=scroller.current;if(!root||!pdf||!viewport.width)return;
  const observer=new IntersectionObserver(entries=>{setVisible(previous=>{const next=new Set(previous);for(const entry of entries){const n=Number((entry.target as HTMLElement).dataset.page);if(entry.isIntersecting)next.add(n);else next.delete(n);}return next;});},{root,rootMargin:'480px 0px',threshold:0});
  root.querySelectorAll('[data-page]').forEach(el=>observer.observe(el));return()=>observer.disconnect();
 },[pdf,!!viewport.width]);
 useEffect(()=>()=>cancelAnimationFrame(raf.current),[]);
 const setPage=(n:number)=>{if(currentRef.current!==n){currentRef.current=n;setCurrent(n);setPageInput(String(n));}};
 function onScroll(){cancelAnimationFrame(raf.current);raf.current=requestAnimationFrame(()=>{const el=scroller.current;if(!el||!pdf)return;const pages=el.querySelectorAll<HTMLElement>('[data-page]');if(!pages.length)return;const pos=el.scrollTop+Math.min(100,el.clientHeight*.2);let l=0,h=pages.length-1;while(l<h){const m=Math.floor((l+h)/2);if(pages[m].offsetTop+pages[m].offsetHeight<pos)l=m+1;else h=m;}setPage(l+1);});}
 function go(value:number){if(!pdf||!Number.isFinite(value))return;const n=Math.max(1,Math.min(pdf.numPages,Math.trunc(value))),el=scroller.current,node=el?.querySelector<HTMLElement>('[data-page="'+n+'"]');if(el&&node){el.scrollTop=Math.max(0,node.offsetTop-8);setPage(n);setPageInput(String(n));}}
 function changeZoom(next:number){rememberPosition();setZoom(next);if(next<=1&&scroller.current)scroller.current.scrollLeft=0;}
 function chooseFit(mode:FitMode){rememberPosition();setFit(mode);setZoom(1);if(scroller.current)scroller.current.scrollLeft=0;}
 const pageControls=pdf?<><div className="mpdf-pagination"><button className="secondary" aria-label="Página anterior" title="Página anterior" disabled={current<=1} onClick={()=>go(current-1)}><ChevronLeft size={19}/></button><form onSubmit={e=>{e.preventDefault();go(Number(pageInput));}}><label><span className="mpdf-page-label">Página</span><input type="number" inputMode="numeric" min={1} max={pdf.numPages} value={pageInput} aria-label="Ir a página" onChange={e=>setPageInput(e.target.value)} onBlur={()=>{if(pageInput!==String(current))go(Number(pageInput));}}/></label><span>/{pdf.numPages}</span></form><button className="secondary" aria-label="Página siguiente" title="Página siguiente" disabled={current>=pdf.numPages} onClick={()=>go(current+1)}><ChevronRight size={19}/></button></div>
 <div className="mpdf-zoom"><button className="secondary" aria-label="Alejar" title="Alejar" disabled={zoom<=.5} onClick={()=>changeZoom(Math.max(.5,zoom-.25))}><ZoomOut size={17}/></button><button className="secondary" aria-label="Restablecer zoom" title="Restablecer zoom" onClick={()=>changeZoom(1)}>{Math.round(zoom*100)}%</button><button className="secondary" aria-label="Acercar" title="Acercar" disabled={zoom>=4} onClick={()=>changeZoom(Math.min(4,zoom+.25))}><ZoomIn size={17}/></button><button className={'secondary mpdf-fit '+(fit==='width'?'mpdf-fit-active':'')} onClick={()=>chooseFit('width')} aria-pressed={fit==='width'} title="Ajustar al ancho">Ancho</button><button className={'secondary mpdf-fit '+(fit==='page'?'mpdf-fit-active':'')} onClick={()=>chooseFit('page')} aria-pressed={fit==='page'} title="Mostrar la hoja completa">Hoja</button></div></>:null;
 const controls=fullscreen?<div className="mpdf-floating-tools" aria-label="Controles de pantalla completa"><div className="mpdf-file-controls"><button className="secondary" aria-label="Planograma anterior" disabled={!onPrevious} onClick={onPrevious} title="Planograma anterior"><ChevronLeft size={18}/><span>Archivo</span></button><div className="mpdf-file-title" title={documentTitle}><b>{documentTitle}</b><small>{documentPosition}</small></div><button className="secondary" aria-label="Planograma siguiente" disabled={!onNext} onClick={onNext} title="Planograma siguiente"><span>Archivo</span><ChevronRight size={18}/></button></div>{pageControls}<div className="mpdf-extra">{onPrint&&<button className="secondary" aria-label="Abrir PDF para imprimir" title="Abrir PDF para imprimir" onClick={onPrint}><Printer size={17}/></button>}{onDownload&&<button className="secondary" aria-label="Descargar PDF" title="Descargar PDF" onClick={onDownload}><Download size={17}/></button>}<button className="secondary" onClick={onToggleControls} aria-label="Ocultar controles" title="Ocultar controles"><EyeOff size={18}/></button><button className="secondary" onClick={onFullscreen} aria-label="Salir de pantalla completa" title="Salir de pantalla completa"><Minimize size={18}/></button></div></div>:<div className="mpdf-controls">{pageControls}</div>;
 return <div className={'mpdf-viewer'+(fullscreen?' mpdf-immersive':'')}>
 {fullscreen&&controlsHidden?<div className="mpdf-reveal-tools"><button className="secondary" onClick={onToggleControls} aria-label="Mostrar controles"><SlidersHorizontal size={18}/><span>Controles</span></button><button className="secondary" onClick={onFullscreen} aria-label="Salir de pantalla completa" title="Salir de pantalla completa"><Minimize size={18}/></button></div>:controls}
 {error?<div className="viewer-example"><p role="alert">{error}</p><button className="secondary" onClick={()=>setAttempt(n=>n+1)}>Reintentar</button></div>:!pdf?<div className="viewer-example"><LoaderCircle className="spin"/><p>Preparando páginas del documento…</p></div>:<div className="mpdf-scroll" ref={scroller} onScroll={onScroll} aria-label="Páginas del planograma" tabIndex={0}>{Array.from({length:pdf.numPages},(_,i)=><PdfPage key={i+1} doc={pdf} num={i+1} viewport={viewport} fit={fit} zoom={zoom} defaultRatio={ratio} active={!!viewport.width&&visible.has(i+1)}/>)}</div>}
 </div>;
}
