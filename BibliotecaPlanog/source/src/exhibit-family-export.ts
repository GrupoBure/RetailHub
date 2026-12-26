// Bulk export only: keep each workbook independent and use the authorized store catalog.
export type FamilyExportEntry={id:string;name:string;count:number;family?:string};
export type FamilyExportPage<T extends FamilyExportEntry>={exhibitors:T[];next:string|null};
export async function collectFamilyExhibits<T extends FamilyExportEntry>(family:string, familyOf:(entry:T)=>string,fetchPage:(cursor:string|null)=>Promise<FamilyExportPage<T>>,signal?:AbortSignal){
 const found=new Map<string,T>(),seenCursors=new Set<string>();let cursor:string|null=null;
 do{
  signal?.throwIfAborted();
  const page=await fetchPage(cursor);signal?.throwIfAborted();
  if(!Array.isArray(page.exhibitors)||page.next!==null&&typeof page.next!=='string')throw Error('No se pudo consultar la lista completa de exhibidores.');
  for(const entry of page.exhibitors)if(familyOf(entry)===family)found.set(entry.id,entry);
  cursor=page.next;
  if(cursor){if(seenCursors.has(cursor))throw Error('La lista de exhibidores no avanzó. Actualiza e inténtalo nuevamente.');seenCursors.add(cursor);}
 }while(cursor);
 return [...found.values()].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true,sensitivity:'base'}));
}
export function uniqueExhibitFilename(filename:string,used:Set<string>){
 const stem=filename.replace(/\.xlsx$/i,'');let candidate=filename,n=2;
 while(used.has(candidate.toLocaleLowerCase('es')))candidate=stem+' ('+(n++)+').xlsx';
 used.add(candidate.toLocaleLowerCase('es'));return candidate;
}
export async function runFamilyExports<T extends FamilyExportEntry>(entries:T[],build:(entry:T)=>Promise<{name:string;blob:Blob}|null>,write:(name:string,blob:Blob)=>Promise<void>,progress:(done:number,total:number,name:string)=>void,signal?:AbortSignal){
 const used=new Set<string>(),skipped:string[]=[],failed:{name:string;reason:string}[]=[];let done=0,processed=0;
 for(const entry of entries){
  if(signal?.aborted)break;
  progress(processed,entries.length,entry.name);
  try{
   const file=await build(entry);signal?.throwIfAborted();
   if(!file)skipped.push(entry.name);
   else {await write(uniqueExhibitFilename(file.name,used),file.blob);done++;}
  }catch(e){if(signal?.aborted)break;failed.push({name:entry.name,reason:e instanceof Error?e.message:String(e)});}
  processed++;
 }
 return {done,skipped,failed,cancelled:signal?.aborted===true};
}

// Local directory handles can become unavailable (e.g. a cloud-synced directory).
// Reuse the already-generated workbook; never repeat the request or silently omit it.
export async function saveFamilyExportFile(name:string,blob:Blob,writeFolder:((name:string,blob:Blob)=>Promise<void>)|null,download:(name:string,blob:Blob)=>void,signal?:AbortSignal):Promise<'folder'|'browser'|'browser-fallback'>{
 signal?.throwIfAborted();
 if(writeFolder){
  try{await writeFolder(name,blob);return 'folder';}
  catch(e){signal?.throwIfAborted();if(e instanceof Error&&e.name==='AbortError')throw e;download(name,blob);return 'browser-fallback';}
 }
 download(name,blob);return 'browser';
}
