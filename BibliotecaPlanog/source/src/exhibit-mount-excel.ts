import type {ExhibitData} from './exhibit-model';
import {multiTabularWorkbook} from './activity-model';
export type MountPart={code:string;description:string;quantity:number;source:string;imageURL:string;proof?:string};
export type MountPoint={code:string;parts:MountPart[];extras:MountPart[];notes:string};
export type MountOrder={data:ExhibitData;points:Record<string,MountPoint>};
export const blankMount=(code:string):MountPoint=>({code,parts:[],extras:[],notes:''});
export function mountTables(orders:MountOrder[]){
 const exhibited=[['Exhibidor','Punto','Código exhibido','Descripción','Cantidad exhibida (referencia)']];
 const actual=[['Exhibidor','Punto','Código exhibido','Código de producto para montaje','Descripción','Cantidad de empaques','Tipo','Notas']];
 const extras=[['Exhibidor','Punto','Código exhibido','Código de material adicional','Descripción','Cantidad de empaques','Notas']];
 const totals=new Map<string,{desc:string;qty:number;real:number;extra:number}>();
 const add=(p:MountPart,extra:boolean)=>{if(!/^\d{4,8}$/.test(p.code)||!Number.isSafeInteger(p.quantity)||p.quantity<1)throw Error('Código o cantidad de compra no válido: '+p.code);const x=totals.get(p.code)||{desc:p.description,qty:0,real:0,extra:0};x.qty+=p.quantity;if(extra)x.extra+=p.quantity;else x.real+=p.quantity;totals.set(p.code,x);};
 for(const {data,points} of orders){data.products.forEach((p,i)=>{
  const prefix=[data.name,String(i+1),p.code],config=points[p.id];
  if(config&&config.code!==p.code)throw Error('Revisa el montaje de '+data.name+', punto '+(i+1)+': cambió el código exhibido.');
  exhibited.push([...prefix,p.description,'1']);
  const parts=config?.parts.length?config.parts:[{code:p.code,description:p.description,quantity:1,source:p.source,imageURL:''}];
  parts.forEach(row=>{add(row,false);actual.push([...prefix,row.code,row.description,String(row.quantity),config?.parts.length?'Producto para montaje':'Código exhibido original',config?.notes||'']);});
  (config?.extras||[]).forEach(row=>{add(row,true);extras.push([...prefix,row.code,row.description,String(row.quantity),config?.notes||'']);});
 });}
 const consolidated=[['Código Truper','Descripción','Productos para montaje','Materiales adicionales','Total empaques'],...[...totals].sort(([a],[b])=>a.localeCompare(b,'es',{numeric:true})).map(([code,x])=>[code,x.desc,String(x.real),String(x.extra),String(x.qty)])];
 return {exhibited,actual,extras,consolidated};
}
export function mountWorkbook(orders:MountOrder[]){const t=mountTables(orders);return multiTabularWorkbook([
 {name:'Códigos exhibidos',table:t.exhibited,widths:[32,10,20,65,32],numericColumns:[1,4]},
 {name:'Productos para montaje',table:t.actual,widths:[32,10,20,32,65,24,27,55],numericColumns:[1,5]},
 {name:'Materiales adicionales',table:t.extras,widths:[32,10,20,30,65,24,55],numericColumns:[1,5]},
 {name:'Pedido consolidado',table:t.consolidated,widths:[18,65,27,27,20],numericColumns:[2,3,4]}]);}
