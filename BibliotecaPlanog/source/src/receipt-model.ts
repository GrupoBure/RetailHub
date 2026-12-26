export type ReceiptEvent={id:string;delta:number;at:string;by:string;note:string};
export type ReceiptLine={id:string;concept:string;expected:number;reference:string;received:number;events:ReceiptEvent[]};
export type ReceiptOrder={id:string;name:string;revision:number;updated_at:string;data:{source:string;items:ReceiptLine[]}};
export type ReceiptSummary={id:string;name:string;partidas:number;expected:number;received:number;revision:number;updated_at:string};
export const receiptKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export const receiptTotals=(items:ReceiptLine[])=>items.reduce((x,l)=>({expected:x.expected+l.expected,received:x.received+l.received,pending:x.pending+Math.max(0,l.expected-l.received),excess:x.excess+Math.max(0,l.received-l.expected),covered:x.covered+Math.min(l.expected,l.received),complete:x.complete+(l.received>=l.expected?1:0)}),{expected:0,received:0,pending:0,excess:0,covered:0,complete:0});
export const receiptState=(l:ReceiptLine)=>l.received>l.expected?'excess':l.received===l.expected?'complete':l.received>0?'partial':'pending';
export function parseReceiptRows(rows:string[][],id=()=>crypto.randomUUID()){
 const h=rows.findIndex(r=>r.some(c=>['cantidad','piezas','cantidadsolicitada','cantidadesperada'].includes(receiptKey(String(c))))&&r.some(c=>['concepto','descripcion','articulo','producto'].includes(receiptKey(String(c)))));
 if(h<0)throw Error('No encontré los encabezados Cantidad y Concepto.');
 const width=Math.max(...rows.slice(h).map(r=>r.length));
 const header=Array.from({length:width},(_,i)=>receiptKey(String(rows[h][i]||''))),qty=header.findIndex(c=>['cantidad','piezas','cantidadsolicitada','cantidadesperada'].includes(c)),desc=header.findIndex(c=>['concepto','descripcion','articulo','producto'].includes(c));
 const refs=header.map((c,i)=>({c,i})).filter(x=>['referencia','factura','observaciones','notas','folio'].includes(x.c)||(!x.c&&x.i>desc&&x.i>qty)).map(x=>x.i);
 const items:ReceiptLine[]=[],errors:string[]=[];let declaredTotal:number|null=null;
 const integer=(s:string)=>{const v=String(s||'').trim().replace(/,/g,'');return /^\d+$/.test(v)?Number(v):NaN;};
 for(let i=h+1;i<rows.length;i++){
  const r=rows[i],concept=String(r[desc]||'').trim(),n=integer(r[qty]);
  if(['total','totales','subtotal','totalgeneral'].includes(receiptKey(concept))){if(Number.isSafeInteger(n)&&receiptKey(concept)!=='subtotal')declaredTotal=n;continue;}
  if(!concept&&!String(r[qty]||'').trim())continue;
  if(!concept||!Number.isSafeInteger(n)||n<1||n>1000000){errors.push('Fila '+(i+1)+': falta concepto o cantidad entera válida.');continue;}
  const reference=refs.map(j=>String(r[j]||'').trim()).filter(Boolean).join(' · ');
  if(concept.length>500||reference.length>1000){errors.push('Fila '+(i+1)+': texto demasiado largo.');continue;}
  items.push({id:id(),concept,expected:n,reference,received:0,events:[]});
 }
 if(errors.length)throw Error(errors.slice(0,12).join('\n')+(errors.length>12?'\nY '+(errors.length-12)+' filas adicionales.':''));
 if(!items.length||items.length>1500)throw Error('La orden debe tener entre 1 y 1,500 partidas.');
 const total=receiptTotals(items).expected;if(declaredTotal!==null&&declaredTotal!==total)throw Error('El total declarado ('+declaredTotal+') no coincide con las partidas ('+total+'). Revisa el Excel.');
 return items;
}
