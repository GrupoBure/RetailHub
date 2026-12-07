export async function fetchDropboxFile(url:string,signal?:AbortSignal){
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!response.ok)throw Error('Dropbox no pudo entregar el archivo. Intenta de nuevo.');
 return response;
}

export function saveDropboxFile(blob:Blob,name:string){
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;
 a.download=name;
 document.body.appendChild(a);
 a.click();
 a.remove();
 window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
