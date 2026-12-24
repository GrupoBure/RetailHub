import type {MountPoint} from './exhibit-mount-excel';
export type MountAdvice={kind:'replacement'|'extras'|'stale';text:string;tooltip:string};
const listCodes=(rows:{code:string}[])=>new Intl.ListFormat('es-MX',{style:'long',type:'conjunction'}).format([...new Set(rows.map(r=>r.code).filter(Boolean))]);
export function mountAdvice(code:string,point?:MountPoint):MountAdvice|null{
 if(!point)return null;
 if(point.code!==code)return {kind:'stale',text:'El código exhibido cambió. Revisa los materiales antes de fabricar o comprar.',tooltip:'Montaje pendiente de revisión'};
 const real=listCodes(point.parts||[]),extras=listCodes(point.extras||[]);
 if(real)return {kind:'replacement',text:'Para montar el código exhibido '+code+' se necesitan los códigos '+real+'.',tooltip:'Montaje real: '+real};
 if(extras)return {kind:'extras',text:'Este artículo se monta con su código original y requiere complementos: '+extras+'.',tooltip:'Complementos: '+extras};
 return null;
}
