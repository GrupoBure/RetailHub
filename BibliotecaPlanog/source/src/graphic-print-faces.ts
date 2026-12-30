// Persist a same-document reverse as the document's own Dropbox ID.
// The existing specification and import API already preserve this reference.
type GraphicFaceSource={id:string;name:string;spec?:readonly unknown[]};
export const reverseTag=/(?:^|\n)\[retailhub:reverso=(id:[A-Za-z0-9_-]+|none)\]$/;
const notes=(g:GraphicFaceSource)=>typeof g.spec?.[5]==='string'?g.spec[5]:'';
export const printNotes=(g:GraphicFaceSource)=>notes(g).replace(reverseTag,'');
export const reverseId=(g:GraphicFaceSource)=>notes(g).match(reverseTag)?.[1];
export const isPdf=(g:GraphicFaceSource)=>/\.pdf$/i.test(g.name);
export const samePdfFaces=(g:GraphicFaceSource)=>isPdf(g)&&reverseId(g)===g.id;
export function quotePrintFace(g:GraphicFaceSource,pair?:{face:string;name:string}){
 if(samePdfFaces(g))return {face:'Ambas caras',name:g.name};
 if(pair)return pair;
 const material=typeof g.spec?.[1]==='string'?g.spec[1]:'';
 return {face:/\b(?:impres[oa]s?|impresi[oó]n)\s+(?:(?:a|en|por)\s+)?(?:ambos lados|ambas caras|dos caras|doble cara)\b/i.test(material)?'Ambas caras':'Una cara',name:''};
}
