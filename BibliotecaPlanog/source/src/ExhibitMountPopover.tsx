import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle,X} from 'lucide-react';

export type MountPopupAnchor={x:number;y:number;keyboard:boolean;trigger:HTMLElement};
// Prefer the lower-right of the pointer; flip when there is no room.
export function mountPopupPosition(x:number,y:number,width:number,height:number,viewportWidth:number,viewportHeight:number){
 const edge=10,gap=14;
 const preferX=x+gap+width<=viewportWidth-edge?x+gap:x-gap-width;
 const preferY=y+gap+height<=viewportHeight-edge?y+gap:y-gap-height;
 return {left:Math.max(edge,Math.min(preferX,viewportWidth-width-edge)),top:Math.max(edge,Math.min(preferY,viewportHeight-height-edge))};
}
export default function ExhibitMountPopover({anchor,title,message,loading,onClose,onMount}:{anchor:MountPopupAnchor;title:string;message:string;loading:boolean;onClose:()=>void;onMount:()=>void}){
 const panel=useRef<HTMLDivElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const [position,setPosition]=useState<{left:number;top:number}|null>(null);
 const callbacks=useRef({onClose,onMount});callbacks.current={onClose,onMount};
 useLayoutEffect(()=>{
  const place=()=>{const box=panel.current?.getBoundingClientRect();if(box)setPosition(mountPopupPosition(anchor.x,anchor.y,box.width,box.height,window.innerWidth,window.innerHeight));};
  place();window.addEventListener('resize',place);return()=>window.removeEventListener('resize',place);
 },[anchor.x,anchor.y,title,message,loading]);
 useEffect(()=>{
  if(anchor.keyboard)closeButton.current?.focus({preventScroll:true});
  const dismiss=()=>{callbacks.current.onClose();if(anchor.keyboard&&anchor.trigger.isConnected)anchor.trigger.focus({preventScroll:true});};
  const outside=(ev:PointerEvent)=>{if(!panel.current?.contains(ev.target as Node))dismiss();};
  const escape=(ev:KeyboardEvent)=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();dismiss();}};
  const scroll=(ev:Event)=>{if(!panel.current?.contains(ev.target as Node))callbacks.current.onClose();};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);window.addEventListener('scroll',scroll,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);window.removeEventListener('scroll',scroll,true);};
 },[anchor]);
 return createPortal(<div ref={panel} className="ex-mount-popover" role="dialog" aria-label="Aviso de montaje" style={{left:position?.left||10,top:position?.top||10,visibility:position?'visible':'hidden'}}><div className="ex-mount-popover-heading"><AlertTriangle size={20}/><strong>{title}</strong><button type="button" className="ex-mount-popover-close" aria-label="Cerrar aviso de montaje" ref={closeButton} onClick={()=>{onClose();if(anchor.keyboard&&anchor.trigger.isConnected)anchor.trigger.focus({preventScroll:true});}}><X size={18}/></button></div><p aria-live="polite">{message}</p>{!loading&&<button type="button" className="ex-mount-popover-action" onClick={onMount}>Ver pestaña Montaje · cantidades y detalles →</button>}</div>,document.body);
}
