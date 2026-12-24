import {tabularWorkbook} from './activity-model.ts';
import type {ExhibitData} from './exhibit-model.ts';

export function exhibitExcelRows(data:ExhibitData){
 const groups=new Map<string,{fields:string[];positions:string[]}>();
 data.products.forEach((p,i)=>{
  const fields=[p.code,p.key,p.description,p.brand,p.dimensions,p.installation,p.specs.map(s=>s.label+': '+s.value).join('; '),p.source];
  // No merge of incomplete codes or conflicting product information.
  const key=JSON.stringify([p.code?null:p.id,...fields]);
  const position=(i+1)+(p.placement?' · '+p.placement:'');
  const group=groups.get(key);
  if(group)group.positions.push(position);
  else groups.set(key,{fields,positions:[position]});
 });
 return [['Código exhibido','Clave','Descripción','Cantidad exhibida (referencia)','Marca','Medidas','Instalación / corte','Características','Posición / ubicación','Ficha Truper','Exhibidor'],
  ...Array.from(groups.values(),({fields,positions})=>[...fields.slice(0,3),String(positions.length),...fields.slice(3,7),positions.join('; '),fields[7],data.name])];
}

export function exhibitWorkbook(data:ExhibitData){
 return tabularWorkbook(exhibitExcelRows(data),'Códigos exhibidos',[20,20,65,32,20,36,40,55,42,65,35],[3]);
}

export function exhibitExcelFilename(name:string){
 const safe=name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').trim().replace(/[. ]+$/,'').slice(0,150);
 return 'Accesorios - '+(safe||'Exhibidor')+'.xlsx';
}
