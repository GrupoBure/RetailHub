// Recognize only labelled lengths with explicit length units. Never infer orientation
// from the numeric order or turn an installation cut into an exterior dimension.
export type DimensionReading={label:string;value:string;source:string};
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function readDimensionText(text:string,source:string):DimensionReading[]{
 // OCR sometimes treats a leader line crossing a word as a line break:
 // e.g. "L\n\nargo" in the official 47942 drawing. Rejoin only fragments
 // that form a complete known dimension word; never guess missing letters.
 const words=['altura','alto','ancho','anchura','largo','longitud','profundidad','fondo','espesor','grosor','diámetro','diametro','dimensiones','dimensión','dimension','medidas','medida','módulo','modulo'];
 let repaired=text;
 for(const word of words){
  for(let split=1;split<word.length;split++){
   const joined=new RegExp('(?<![\\p{L}\\d])('+word.slice(0,split)+')[ \\t]*\\r?\\n[\\s]*('+word.slice(split)+')(?![\\p{L}\\d])','giu');
   repaired=repaired.replace(joined,'$1$2');
  }
 }
 const flat=repaired.replace(/\r/g,'').replace(/\n+/g,' ').replace(/\s+/g,' ').trim();
 const labels='(?:di[aá]metro(?: exterior| interior)?|altura|alto|ancho|anchura|largo|longitud|profundidad|fondo|espesor|grosor|dimensiones?|medidas?|corte de instalaci[oó]n|corte de empotramiento)';
 const qualifier='(?:\\s+(?:de(?:l| la)?\\s+(?:m[oó]dulo|placa|producto|cuerpo|mango|base|cabeza|tubo|cable)|total|exterior|interior|[uú]til))?';
 const number='\\d{1,5}(?:[.,]\\d{1,3})?(?:\\s*\\/\\s*\\d{1,3})?';
 const re=new RegExp('(?:^|[^\\p{L}])('+labels+qualifier+')\\s*[:=]?\\s*('+number+'(?:\\s*[x×]\\s*'+number+'){0,2})\\s*(mm|cm|m|pulgadas?|in|["″])(?=$|[^\\p{L}\\d])','giu');
 const results:DimensionReading[]=[];
 for(const match of flat.matchAll(re)){
  const i=match.index||0,before=normalize(flat.slice(Math.max(0,i-30),i));
  if(/(?:empaque|caja|pallet|master|inner|embalaje)\s*(?:de|del|:|-)?\s*$/.test(before))continue;
  const label=match[1].replace(/^./,s=>s.toUpperCase()).replace(/modulo/gi,'módulo'),value=match[2].replace(/\s*[x×]\s*/gi,' × ').replace(/\s+/g,' ')+' '+(match[3]==='"'||match[3]==='″'?'pulg':match[3].toLowerCase());
  if(!results.some(r=>normalize(r.label)===normalize(label)&&r.value===value))results.push({label,value,source});
 }
 return results.slice(0,25);
}
export function mergeReadings(values:DimensionReading[]){
 const found:DimensionReading[]=[];
 for(const v of values){if(!found.some(x=>normalize(x.label)===normalize(v.label)&&x.value===v.value))found.push(v);}
 return found;
}
