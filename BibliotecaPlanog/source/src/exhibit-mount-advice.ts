import type {MountPoint} from './exhibit-mount-excel';
export type MountAdvice={kind:'replacement'|'extras'|'stale';text:string;tooltip:string};
const listCodes=(rows:{code:string}[])=>new Intl.ListFormat('es-MX',{style:'long',type:'conjunction'}).format([...new Set(rows.map(r=>r.code).filter(Boolean))]);
export function mountAdvice(code:string,point?:MountPoint):MountAdvice|null{
 if(!point)return null;
 if(point.code!==code)return {kind:'stale',text:'El código exhibido cambió. Revisa los materiales antes de fabricar o comprar.',tooltip:'Montaje pendiente de revisión'};
 const real=listCodes(point.parts||[]),extras=listCodes(point.extras||[]);
 if(real){const includesExhibited=[...point.parts,...point.extras].some(p=>p.code===code);return {kind:'replacement',text:(includesExhibited?'Compra los productos para montaje indicados: '+real+'. No dupliques el código exhibido.':'No comprar el código exhibido '+code+'. Para el montaje, compra los códigos '+real+'.')+(extras?' Añade también los materiales adicionales indicados.':''),tooltip:'Productos para montaje: '+real};}
 if(extras)return {kind:'extras',text:'Montar con el código exhibido original y añadir los materiales adicionales: '+extras+'.',tooltip:'Materiales adicionales: '+extras};
 return null;
}
