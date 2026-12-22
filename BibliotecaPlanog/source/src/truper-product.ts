// Public Truper HTML only. This module is copied into the standalone Edge Function.
export type TruperWarrantySeal={url:string;label:string};
export type TruperProduct={code:string;description:string;key:string;brand:string;dimensions:string;installation:string;source:string;warranty:string;warrantySeals:TruperWarrantySeal[];specs:{label:string;value:string}[]};
export type TruperCatalogResult={product:TruperProduct;imageURL:string;drawingURL:string;drawingURLs?:string[];pdfURL?:string;warnings:string[]};
export type TruperResult={product:TruperProduct;imageDataUrl:string;drawingDataUrl:string;warnings:string[]};
export function truperText(s:string){const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ',uuml:'ü',Aacute:'Á',Eacute:'É',Iacute:'Í',Oacute:'Ó',Uacute:'Ú',Ntilde:'Ñ',Uuml:'Ü',deg:'°',times:'×',Oslash:'Ø',oslash:'ø'};return s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,n)=>{if(n[0]==='#'){const code=n[1].toLowerCase()==='x'?parseInt(n.slice(2),16):Number(n.slice(1));return code>0&&code<=0x10ffff?String.fromCodePoint(code):all;}return entities[n]??all;}).replace(/\s+/g,' ').trim();}
export function truperURL(value:string,kind:'page'|'image'='page'){let u:URL;try{u=new URL(value);}catch{throw Error('Usa una ficha HTML oficial de Truper.');}if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||!(kind==='image'?/^\/media\/import\/imagenes\/[A-Za-z0-9_%+().-]+\.(?:jpg|png|webp)$/i.test(u.pathname):u.pathname.startsWith('/ficha_tecnica/')))throw Error('Solo se permiten fichas e imágenes oficiales de Truper.');if(kind==='image'&&(/%2f|%5c|%2e/i.test(u.pathname)||u.search))throw Error('Imagen oficial no válida.');u.hash='';return u.href;}
// These codes are identifiers, not years: GAR-4 is the verified five-year seal.
const verifiedWarranty:Record<string,string>={'GAR-1':'1 año','GAR-2':'2 años','GAR-3':'3 años','GAR-4':'5 años'};
export function truperWarrantySeals(html:string,source:string):TruperWarrantySeal[]{
 const seals:TruperWarrantySeal[]=[];
 for(const m of html.matchAll(/<img\b[^>]*?\s(?:src|data-src)=["']([^"']+)["']/gi)){
  try{
   const raw=truperText(m[1]).replace(/^__DIR__\/(?:\.\.\/)+/,'https://www.truper.com/');
   const u=new URL(raw,source),id=u.pathname.match(/^\/admin\/images\/vinietas\/(GAR[-_][A-Z0-9_-]+)\.(?:svg|png|jpg|webp)$/i)?.[1]?.toUpperCase();
   if(!id||u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash||seals.some(x=>x.url===u.href))continue;
   seals.push({url:u.href,label:verifiedWarranty[id]||''});if(seals.length>=8)break;
  }catch{}
 }
 return seals;
}
export function parseTruperProduct(html:string,code:string,source:string){
 if(!/^\d{4,8}$/.test(code))throw Error('Escribe un código numérico de Truper.');
 const safe=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--[\s\S]*?-->/gi,'');
 const actual=truperText(safe.match(/C(?:o|ó|&oacute;|&#243;)digo\s*:\s*(?:<[^>]+>\s*){0,3}(\d{4,8})\b/i)?.[1]||'');
 if(actual!==code)throw Error('La ficha encontrada no corresponde al código solicitado. No se reemplazaron sus datos.');
 const key=truperText(safe.match(/Clave\s*:\s*(?:<[^>]+>\s*){1,3}([^<]+)</i)?.[1]||'').slice(0,100);
 const description=truperText(safe.match(/class=["'][^"']*tamanio_text_titulo[^"']*["'][^>]*>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]||safe.match(/class=["'][^"']*ft-product-name[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||safe.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').slice(0,2000);
 if(!key||!description||/^ficha\s+t[eé]cnica$/i.test(description))throw Error('Truper no devolvió una ficha completa. Puedes pegar su enlace HTML oficial e intentar de nuevo.');
 const section=safe.match(/\bid=["'](?:fill-tabpanel-1|espec)["'][^>]*>([\s\S]*?)(?=\bid=["']fill-tabpanel-[023456789]["']|$)/i)?.[1]||'';
 const specSection=/\bid=["']espec["']/i.test(safe)?section.slice(0,section.indexOf('</table>')+8):section;
 const specs:{label:string;value:string}[]=[];for(const row of specSection.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){const cells=[...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>truperText(c[1]));if(cells.length===2&&cells.every(Boolean)&&!specs.some(s=>s.label===cells[0]&&s.value===cells[1])&&specs.length<38)specs.push({label:cells[0].slice(0,150),value:cells[1].slice(0,1000)});}
 const dimensions=specs.filter(s=>/dimensi[oó]n|di[aá]metro|altura|\balto\b|ancho|largo|fondo|medida|longitud|profundidad|espesor/i.test(s.label)&&!/empaque|caja|m[aá]ster|inner|pallet|corte|empotramiento/i.test(s.label)).map(s=>s.label+': '+s.value).join('\n').slice(0,2000);
 const installation=specs.filter(s=>/corte|empotramiento|instalaci[oó]n|montaje/i.test(s.label)).map(s=>s.label+': '+s.value).join('\n').slice(0,2000);
 const warrantySeals=truperWarrantySeals(safe,source);
 const warranty=specs.find(s=>/^garant[ií]a(?:\s|$)/i.test(s.label))?.value||[...new Set(warrantySeals.map(s=>s.label).filter(Boolean))].join(' / ');
 const brandName=safe.match(/BibliotecaMarcas\/svg\/([a-z0-9_-]+)\.svg/i)?.[1];const brand=brandName?brandName.replace(/[-_]+/g,' ').toUpperCase().slice(0,100):'';
 const names=[...safe.matchAll(/<(?:img|a)\b[^>]*\b(?:src|href|data-src|data-zoom-image)=["'][^"']*media\/import\/imagenes\/([^"'/?]+)\.(jpg|png|webp)["']/gi)].map(m=>({name:m[1],ext:m[2]}));
 const main=names.find(n=>n.name.toUpperCase()===key.toUpperCase()),drawing=['D','FC'].map(kind=>names.find(n=>n.name.toUpperCase().startsWith(key.toUpperCase()+'+'+kind)&&new RegExp('\\+'+kind+'\\d+$','i').test(n.name))).find(Boolean);
 const image=(n:typeof main)=>n?truperURL('https://www.truper.com/media/import/imagenes/'+n.name+'.'+n.ext,'image'):'';
 const drawingURLs=[...new Set(names.filter(n=>n.name.toUpperCase().startsWith(key.toUpperCase()+'+')&&/\+(?:D|FC)\d+$/i.test(n.name)).map(image))].slice(0,6);
 let pdfURL='';
 for(const link of safe.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)){
  try{const u=new URL(truperText(link[1]),source);if(u.protocol==='https:'&&['www.truper.com','truper.com'].includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname==='/ficha_tecnica_pdf/views/ficha-print.php'&&/^\d{1,12}$/.test(u.searchParams.get('id')||'')&&[...u.searchParams.keys()].length===1){pdfURL=u.href;break;}}catch{}
 }
 return {product:{code,description,key,brand,dimensions,installation,source:truperURL(source),specs,warranty,warrantySeals},imageURL:image(main),drawingURL:image(drawing),drawingURLs,pdfURL};
}
export function truperProductPage(value:string){try{const u=new URL(truperURL(value));return /^\/ficha_tecnica\/[A-Za-z0-9_%()-]+(?:\.html)?$/i.test(u.pathname)&&!/^\/ficha_tecnica\/search(?:\.html)?$/i.test(u.pathname);}catch{return false;}}
export function truperSearchLinks(html:string,code:string,base:string){
 const links:{url:string;score:number}[]=[];
 function add(raw:string,label:string,index:number,priority=0){try{const href=truperText(raw).replace(/^__DIR__\/(?:\.\.\/)+/,'https://www.truper.com/'),u=new URL(href,base);if(!truperProductPage(u.href))return;const explicit=u.searchParams.get('code')||u.searchParams.get('codigo');if(explicit&&explicit!==code)return;const nearby=html.slice(Math.max(0,index-250),index+label.length+750),score=explicit===code?100+priority:new RegExp('\\b'+code+'\\b').test(truperText(label))?80+priority:new RegExp('\\b'+code+'\\b').test(nearby)?60+priority:0;if(!links.some(l=>l.url===u.href))links.push({url:u.href,score});}catch{}}
 // The official search uses clickable table rows, not anchors, and extensionless ?codigo= URLs.
 for(const m of html.matchAll(/<tr\b[^>]*\bdata-href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/tr>/gi))add(m[1],m[2],m.index||0,20);
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))add(m[1],m[2],m.index||0);
 return links.sort((a,b)=>b.score-a.score).slice(0,3).map(l=>l.url);
}
class TruperTemporaryError extends Error { constructor(message:string,readonly retryAfter=0){super(message);} }
export function fetchTruperProduct(code:string,source?:string,linksOnly?:false):Promise<TruperResult>;
export function fetchTruperProduct(code:string,source:string,linksOnly:true):Promise<TruperCatalogResult>;
export async function fetchTruperProduct(code:string,source='',linksOnly=false):Promise<TruperResult|TruperCatalogResult>{
 if(!/^\d{4,8}$/.test(code))throw Error('Escribe un código numérico de Truper.');
 if(source){const u=new URL(source);if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port)throw Error('Solo se permiten fichas oficiales de Truper.');if(!truperProductPage(source))source='';}
 const deadline=Date.now()+25000;
 const signal=AbortSignal.timeout(25000);
 for(let attempt=0;;attempt++){
  try{return await lookup();}catch(e){
   if(!(e instanceof TruperTemporaryError))throw e;
   const delay=Math.max(500*(attempt+1),e.retryAfter);
   if(attempt>=2||signal.aborted||Date.now()+delay+1000>=deadline)throw e;
   await new Promise(resolve=>setTimeout(resolve,delay));
   signal.throwIfAborted();
  }
 }
 async function lookup():Promise<TruperResult|TruperCatalogResult>{
 const cookies=new Map<string,string>();
 async function request(url:string,init:RequestInit={},kind:'page'|'image'='page'){
  let target=truperURL(url,kind);
  for(let i=0;i<4;i++){
   let r:Response;
   try{r=await fetch(target,{...init,redirect:'manual',signal,headers:{Accept:kind==='image'?'image/jpeg,image/png,image/webp':'text/html',...(cookies.size?{Cookie:[...cookies.values()].join('; ')}:{}),...init.headers}});}
   catch(e){if(signal.aborted)throw signal.reason;if(e instanceof TypeError&&kind==='page'){console.warn('Truper lookup: network failure');throw new TruperTemporaryError('No se pudo conectar temporalmente con Truper. Intenta más tarde.');}throw e;}
   for(const cookie of r.headers.getSetCookie?.()||[]){
    const pair=cookie.split(';')[0],eq=pair.indexOf('=');
    if(eq>0){const name=pair.slice(0,eq).trim();if(/;\s*max-age=0(?:;|$)/i.test(cookie))cookies.delete(name);else cookies.set(name,pair);}
   }
   if(r.status>=300&&r.status<400){const location=r.headers.get('location');await r.body?.cancel();if(!location)throw Error('Truper devolvió una redirección incompleta.');target=truperURL(new URL(location,target).href,kind);if(r.status===301||r.status===302||r.status===303)init={};continue;}
   if(!r.ok){
    const retryHeader=r.headers.get('retry-after');
    const retryAfter=retryHeader===null?0:/^\d+$/.test(retryHeader.trim())?Number(retryHeader)*1000:Math.max(0,Date.parse(retryHeader)-Date.now());
    await r.body?.cancel().catch(()=>{});
    if(kind==='page')console.warn('Truper lookup: HTTP '+r.status+' '+(init.method==='POST'?'search':'page'));
    if(r.status===429)throw Error('Truper limitó temporalmente las consultas (HTTP 429). Espera antes de volver a buscar.');
    if(kind==='page'&&[408,419,500,502,503,504].includes(r.status))throw new TruperTemporaryError('Truper no está disponible temporalmente (HTTP '+r.status+'). Intenta más tarde.',Number.isFinite(retryAfter)?retryAfter:Infinity);
    throw Error('Truper no permitió consultar la ficha (HTTP '+r.status+'). Intenta más tarde o captura los datos manualmente.');
   }
   return {r,url:target};
  }
  throw Error('No se pudo abrir la ficha oficial.');
 }
 async function bytes(r:Response,max:number){if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();throw Error('La respuesta de Truper es demasiado grande.');}const reader=r.body?.getReader();if(!reader)throw Error('Truper devolvió una respuesta vacía.');const parts:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('La respuesta de Truper es demasiado grande.');}parts.push(value);}const out=new Uint8Array(size);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;}
 async function page(url:string,init?:RequestInit){const {r,url:final}=await request(url,init);if(!/text\/html/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('Pega el enlace de la ficha HTML de Truper; el PDF no se importa automáticamente.');}return {html:new TextDecoder().decode(await bytes(r,2000000)),url:final};}
 const entry=source?truperURL(source):'https://www.truper.com/ficha_tecnica/Taladro-3-8-12-V-brushless-bateria-2Ah-TRUPER-PRO?origen=pub';
 let doc=await page(entry),parsed:ReturnType<typeof parseTruperProduct>|null=null;
 const direct=!!source;
 if(direct){const linked=new URL(entry).searchParams.get('code')||new URL(entry).searchParams.get('codigo');if(linked&&linked!==code)throw Error('La liga indica el código '+linked+', pero el artículo tiene '+code+'. Corrige uno de los dos.');parsed=parseTruperProduct(doc.html,code,doc.url);}
 else try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
 if(!parsed){const token=doc.html.match(/<input\b(?=[^>]*\bname=["']_token["'])(?=[^>]*\bvalue=["']([^"']+)["'])[^>]*>/i)?.[1];if(!token)throw Error('No se pudo iniciar la búsqueda oficial. Pega el enlace HTML del código e intenta de nuevo.');const form=new URLSearchParams({buscador:code,_token:token});doc=await page('https://www.truper.com/ficha_tecnica/search',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Referer:doc.url},body:form.toString()});try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
  if(!parsed){const candidates=truperSearchLinks(doc.html,code,doc.url);for(const link of candidates){const candidate=await page(link);try{parsed=parseTruperProduct(candidate.html,code,candidate.url);break;}catch{}}if(!parsed)throw Error('La búsqueda no logró resolver una ficha para ese código. Esto no significa que no exista: pega su liga oficial para consultarla directamente.');}

 }
 const warnings:string[]=[];
 // The catalog image module uses the same exact-code resolver, but sends only
 // metadata + official image URLs, never image bytes through Supabase.
 if(linksOnly){if(!parsed.imageURL)warnings.push('La ficha no contiene una fotografía principal identificable.');return {...parsed,warnings};}
 async function image(url:string){if(!url)return '';try{const {r}=await request(url,{},'image'),b=await bytes(r,4000000);const mime=b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)?'image/png':new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP'?'image/webp':'';if(!mime)throw Error('No es una imagen compatible.');let binary='';for(let i=0;i<b.length;i+=32768)binary+=String.fromCharCode(...b.subarray(i,i+32768));return 'data:'+mime+';base64,'+btoa(binary);}catch{warnings.push('No se pudo descargar una imagen oficial. Puedes incorporarla manualmente.');return '';}}
 const imageDataUrl=await image(parsed.imageURL),drawingDataUrl=await image(parsed.drawingURL);
 if(!parsed.product.dimensions)warnings.push(drawingDataUrl?'Las medidas están en la imagen oficial adjunta; la tabla no las incluye en texto. Captura sus valores si los necesitas como datos editables.':'No se pudieron extraer medidas de la tabla. Revisa las imágenes y la ficha oficial antes de marcarlas como pendientes.');if(!parsed.product.installation)warnings.push('La ficha no publica una medida de corte identificable. No usar la medida exterior como perforación.');if(!imageDataUrl)warnings.push('Fotografía de producto pendiente.');if(!drawingDataUrl)warnings.push('Sin imagen de dimensiones disponible; se mostrará la ficha visual con los datos publicados.');
 return {product:parsed.product,imageDataUrl,drawingDataUrl,warnings};
}
}
