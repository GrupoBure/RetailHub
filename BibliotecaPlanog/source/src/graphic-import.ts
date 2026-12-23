export type ImportSpec=[string,string,number|null,number|null,(number|null)?,string?,string?,string?];
export type ImportGraphic={id:string;name:string;folder:string;revision?:string;spec?:ImportSpec;override?:ImportSpec|null};
export type ExcelRow={line:number;code:string;description:string;planogram:string;quantity:number;material:string;width:number|null;height:number|null;notes:string;match:string;error:string;matchIssue:string};
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const stem=(s:string)=>s.replace(/\.[^.]+$/,'');
const codes=(g:ImportGraphic)=>[...(stem(g.name).match(/\d+/g)||[]),...(g.spec?.[7]||'').split(/\s*[·,;]\s*/).filter(Boolean)];
export function parseGraphicRows(rows:string[][],items:ImportGraphic[]):ExcelRow[]{
 const header=rows.findIndex(r=>r.some(v=>['cantidad','cantidadaimprimir','piezas'].includes(norm(v)))&&r.some(v=>['codigo','descripcion','nombre','grafico'].includes(norm(v))));
 if(header<0)throw Error('No se encontraron encabezados Código/Descripción y Cantidad.');
 const h=rows[header].map(norm),col=(...v:string[])=>h.findIndex(x=>v.includes(x));
 const columns={code:col('codigo','codigodelarticulo'),description:col('descripcion','nombre','grafico'),planogram:col('planograma'),quantity:col('cantidad','cantidadaimprimir','piezas'),material:col('material'),width:col('ancho','anchocm'),height:col('alto','altocm'),notes:col('especificaciones','indicacionesdeimpresion','notas')};
 return rows.slice(header+1).map((r,i)=>{
  const value=(k:keyof typeof columns)=>(r[columns[k]]||'').trim();
  const code=value('code'),description=value('description'),planogram=value('planogram'),material=value('material'),notes=value('notes');
  const number=(v:string)=>v?Number(v.replace(',','.')):null;
  const quantity=number(value('quantity')),width=number(value('width')),height=number(value('height'));
  if(!code&&!description&&!planogram&&!value('quantity')&&!material&&!notes&&!value('width')&&!value('height'))return null;
  const error=!code&&!description?'Falta código o descripción':quantity===null||!Number.isSafeInteger(quantity)||quantity<0||quantity>10000?'Cantidad inválida':(width!==null&&(!Number.isFinite(width)||width<=0)||height!==null&&(!Number.isFinite(height)||height<=0))?'Medidas inválidas':description.length>160||material.length>160||planogram.length>2000||code.length>80||notes.length>900?'Texto demasiado largo':'';
  let candidates=code?items.filter(g=>codes(g).includes(code)):[];
  const exact=items.filter(g=>description&&[stem(g.name),g.spec?.[0]||'',g.folder.split('/').at(-1)||''].some(n=>norm(n)===norm(description)));
  if(candidates.length>1){const narrowed=candidates.filter(g=>exact.includes(g));if(narrowed.length===1)candidates=narrowed;}
  if(!candidates.length&&exact.length===1){const target=exact[0];if(!code||!codes(target).some(c=>c.length>=4))candidates=exact;}
  return {line:header+i+2,code,description,planogram,quantity:quantity??0,material,width,height,notes,match:candidates.length===1?candidates[0].id:'',error,matchIssue:candidates.length>1?'Hay '+candidates.length+' archivos posibles. Elige el gráfico correcto.':'No se encontró un gráfico con ese código o descripción. Elige el destino correcto.'};
 }).filter((r):r is ExcelRow=>r!==null);
}
export function prepareGraphicImport(rows:ExcelRow[],items:ImportGraphic[]){
 const grouped=new Map<string,ExcelRow[]>();for(const r of rows){if(!r.match||r.error||!items.some(g=>g.id===r.match))continue;grouped.set(r.match,[...(grouped.get(r.match)||[]),r]);}
 return [...grouped].map(([id,rs])=>{
  const g=items.find(x=>x.id===id)!;const current=g.spec??[stem(g.name),'',null,null,0,'','',''];
  const unique=(v:string[])=>[...new Set(v.filter(Boolean))];const notes=unique(rs.map(r=>r.notes)),materials=unique(rs.map(r=>r.material)),names=unique(rs.map(r=>r.description)),codes=unique(rs.map(r=>r.code)),widths=unique(rs.map(r=>r.width===null?'':String(r.width))),heights=unique(rs.map(r=>r.height===null?'':String(r.height)));
  const plans=unique(rs.map(r=>r.planogram)),quantity=rs.reduce((n,r)=>n+r.quantity,0);
  const reverse=(g.override?.[5]||'').match(/(?:^|\n)\[retailhub:reverso=(?:id:[A-Za-z0-9_-]+|none)\]$/)?.[0]||'';
  const spec:ImportSpec=[names[0]||current[0],materials[0]||current[1],widths.length?Number(widths[0]):current[2],heights.length?Number(heights[0]):current[3],quantity,notes.length?notes[0].replace(/\[retailhub:reverso=[^\]]*\]/g,'')+reverse:current[5]||'',plans.join(' · ')||current[6]||'',codes[0]||current[7]||''];
  const issues:string[]=[];
  const multiCode=codes.length>1&&codes.every(c=>[...(stem(g.name).match(/\d+/g)||[]),...(g.spec?.[7]||'').split(/\s*[·,;]\s*/)].includes(c));
  if(codes.length>1&&!multiCode)issues.push('Los códigos no están identificados en el mismo archivo. Revisa los destinos.');
  if(names.length>1){
   const perCode=new Map<string,Set<string>>();
   for(const r of rs){if(r.description){const group=perCode.get(r.code)||new Set<string>();group.add(norm(r.description));perCode.set(r.code,group);}}
   if(!multiCode||[...perCode.values()].some(v=>v.size>1))issues.push('Hay descripciones diferentes para el mismo código o gráfico.');
   else spec[0]=names.join(' · ').length<=160?names.join(' · '):current[0];
  }
  if(multiCode)spec[7]=codes.join(' · ');
  if(materials.length>1)issues.push('Hay materiales diferentes para este gráfico.');
  if(widths.length>1)issues.push('Hay anchos diferentes para este gráfico.');
  if(heights.length>1)issues.push('Hay altos diferentes para este gráfico.');
  if(notes.length>1)issues.push('Hay indicaciones de impresión diferentes para este gráfico.');
  if(quantity>10000)issues.push('La suma de cantidades supera 10,000 piezas.');
  if(spec[6]!.length>2000)issues.push('El listado de planogramas es demasiado largo.');
  if(spec[5]!.length>1000)issues.push('Las indicaciones exceden 1,000 caracteres.');
  if(spec[7]!.length>80)issues.push('El listado de códigos excede 80 caracteres.');
  if(!g.revision)issues.push('El archivo no tiene una versión válida. Actualiza el catálogo.');
  const conflict=issues.length>0;
  return {id,revision:g.revision,expected:g.override??null,spec,conflict,issues,lines:rs.map(r=>r.line),name:g.name,folder:g.folder,previous:current[4]??0};
 });
}
