export const accessoryPdfName=(filename:string)=>filename.replace(/\.pdf$/i,'').trim();

export function accessoryCodeFromPdf(filename:string){
 const name=accessoryPdfName(filename),plain=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const numbered=plain.match(/^\s*([A-Za-z]*\d+[A-Za-z0-9_-]*)/i)?.[1];
 return (numbered||plain).toUpperCase().replace(/[^A-Z0-9_-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'').slice(0,40);
}

export function accessoryBulkIssue(code:string,name:string,otherCodes:string[],existingCodes:string[]){
 const normalized=code.trim().toUpperCase();
 if(!/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(normalized))return 'Corrige el código.';
 if(!name.trim()||name.trim().length>160)return 'Corrige el nombre.';
 if(otherCodes.filter(value=>value.trim().toUpperCase()===normalized).length>1)return 'Código repetido: escribe el código correcto en ambos renglones.';
 if(existingCodes.some(value=>value.trim().toUpperCase()===normalized))return 'Este código ya existe en el catálogo.';
 return '';
}
