import type {TruperCatalogResult} from './truper-product';
import {readDimensionText,mergeReadings,type DimensionReading} from './truper-dimensions';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
type Loader=(url:string,signal:AbortSignal)=>Promise<Blob>;
async function directMedia(url:string,signal:AbortSignal){
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!response.ok)throw Error('No disponible');
 const max=2_000_000;if(Number(response.headers.get('content-length'))>max)throw Error('Archivo demasiado grande');
 const data=await response.blob();if(data.size>max)throw Error('Archivo demasiado grande');return data;
}
export async function recognizeTruperDimensions(result:TruperCatalogResult,signal:AbortSignal,load:Loader=directMedia,manual?:Blob){
 let worker:Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>|undefined;
 let failed=false;let readings:DimensionReading[]=[];
 const stop=()=>{void worker?.terminate().catch(()=>{});};
 signal.addEventListener('abort',stop,{once:true});
 async function recognize(blob:Blob|HTMLCanvasElement,source:string){
  signal.throwIfAborted();
  if(!worker){
   const {createWorker,PSM}=await import('tesseract.js');
   signal.throwIfAborted();
   worker=await createWorker('eng+spa',1,{langPath:new URL('./',document.baseURI).href,workerPath:new URL(workerUrl,location.href).href,corePath:new URL(coreUrl,location.href).href,workerBlobURL:false,cacheMethod:'none'});
   signal.throwIfAborted();await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  }
  const {PSM}=await import('tesseract.js');
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  const {data}=await worker.recognize(blob);
  const first=data.confidence>=55?readDimensionText(data.text,source):[];
  if(!first.length)return [];
  await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK});
  const second=await worker.recognize(blob);
  const checks=second.data.confidence>=55?readDimensionText(second.data.text,source):[];
  const clean=first.filter(a=>!checks.some(b=>b.label===a.label&&b.value!==a.value));
  if(clean.length!==first.length)failed=true;
  return clean;
 }
 async function scanPDF(blob:Blob,source:string){
  const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc=pdfWorkerUrl;
  const task=pdfjs.getDocument({data:await blob.arrayBuffer(),isEvalSupported:false});
  try{
   const doc=await task.promise;
   // A PDF is accepted automatically only if the ID can be verified in its text layer.
   const first=await doc.getPage(1),text=await first.getTextContent(),plain=text.items.map(i=>'str' in i?i.str:'').join(' ');
   if(!new RegExp('C[ÓO]DIGO\\s*:\\s*'+result.product.code+'\\b','i').test(plain))throw Error('No se pudo verificar el código del PDF');
   for(let p=1;p<=Math.min(doc.numPages,2);p++){
    signal.throwIfAborted();
    const page=await doc.getPage(p),content=await page.getTextContent();
    const text=content.items.map(i=>'str' in i?i.str:'').join(' ');
    readings.push(...readDimensionText(text,source));
    const viewport=page.getViewport({scale:Math.min(2.5,1800/page.getViewport({scale:1}).width)});
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvas,viewport,background:'#fff'}).promise;
    readings.push(...await recognize(canvas,source));canvas.width=canvas.height=0;
   }
  }finally{await task.destroy();}
 }
 try{
  if(manual){if(manual.size>5_000_000)throw Error('El archivo supera 5 MB.');if(manual.type==='application/pdf')await scanPDF(manual,'PDF cargado manualmente');else if(/^image\/(jpeg|png|webp)$/.test(manual.type))readings.push(...await recognize(manual,'Imagen cargada manualmente'));else throw Error('Selecciona una imagen JPG, PNG, WEBP o PDF.');}
  else{
   const urls=result.drawingURLs?.length?result.drawingURLs:result.drawingURL?[result.drawingURL]:[];
   for(const url of urls.slice(0,6)){
    try{const blob=await load(url,signal);if(!/^image\/(jpeg|png|webp)$/.test(blob.type))throw Error('Imagen no válida');readings.push(...await recognize(blob,url));}catch(e){signal.throwIfAborted();failed=true;}
   }
   if(!readings.length&&result.pdfURL){try{await scanPDF(await load(result.pdfURL,signal),result.pdfURL);}catch(e){signal.throwIfAborted();failed=true;}}
  }
  return {readings:mergeReadings(readings),failed};
 }finally{signal.removeEventListener('abort',stop);stop();}
}
