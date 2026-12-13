// Public Truper HTML only. This module is copied into the standalone Edge Function.
export type TruperProduct={code:string;description:string;key:string;brand:string;dimensions:string;installation:string;source:string;specs:{label:string;value:string}[]};
type TruperSection={title:string;rows:string[][];icons:string[]};
type TruperDetails={features:string[];origin:string;sections:TruperSection[];links:{label:string;url:string}[]};
export type TruperResult={product:TruperProduct;imageDataUrl:string;drawingDataUrl:string;warnings:string[];details?:TruperDetails;photoURL?:string;previewURL?:string;drawingURL?:string};
export function truperText(s:string){const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ',uuml:'ü',Aacute:'Á',Eacute:'É',Iacute:'Í',Oacute:'Ó',Uacute:'Ú',Ntilde:'Ñ',Uuml:'Ü',deg:'°',times:'×',Oslash:'Ø',oslash:'ø'};return s.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,n)=>{if(n[0]==='#'){const code=n[1].toLowerCase()==='x'?parseInt(n.slice(2),16):Number(n.slice(1));return code>0&&code<=0x10ffff?String.fromCodePoint(code):all;}return entities[n]??all;}).replace(/\s+/g,' ').trim();}
export function truperURL(value:string,kind:'page'|'image'='page'){let u:URL;try{u=new URL(value);}catch{throw Error('Usa una ficha HTML oficial de Truper.');}if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port||!(kind==='image'?/^\/media\/import\/imagenes\/[A-Za-z0-9_%+().-]+\.(?:jpg|png|webp)$/i.test(u.pathname):u.pathname.startsWith('/ficha_tecnica/')))throw Error('Solo se permiten fichas e imágenes oficiales de Truper.');if(kind==='image'&&(/%2f|%5c|%2e/i.test(u.pathname)||u.search))throw Error('Imagen oficial no válida.');u.hash='';return u.href;}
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
 const brandName=safe.match(/BibliotecaMarcas\/svg\/([a-z0-9-]+)\.svg/i)?.[1];const brand=brandName?brandName.replace(/-/g,' ').toUpperCase().slice(0,100):'';
 const names=[...safe.matchAll(/<img\b[^>]*\bsrc=["'][^"']*media\/import\/imagenes\/([^"'/?]+)\.(jpg|png|webp)["']/gi)].map(m=>({name:m[1],ext:m[2]}));
 const main=names.find(n=>n.name.toUpperCase()===key.toUpperCase()),drawing=['D','FC'].map(kind=>names.find(n=>n.name.toUpperCase().startsWith(key.toUpperCase()+'+'+kind)&&new RegExp('\\+'+kind+'\\d+$','i').test(n.name))).find(Boolean);
 const image=(n:typeof main)=>n?truperURL('https://www.truper.com/media/import/imagenes/'+n.name+'.'+n.ext,'image'):'';
 return {product:{code,description,key,brand,dimensions,installation,source:truperURL(source),specs},imageURL:image(main),drawingURL:image(drawing)};
}
export function parseTruperDetails(html:string,source:string):TruperDetails{
 const safe=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<!--[\s\S]*?-->/gi,'');
 const features=[...new Set([...safe.matchAll(/<div\b[^>]*class=["'][^"']*\bespecs_margen\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)].map(m=>truperText(m[1])).filter(Boolean))];
 const origin=truperText(safe.match(/<p\b[^>]*class=["'][^"']*\btext_fabricado\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1]||'');
 function official(raw:string){
  try{
   const url=new URL(raw.replace(/&amp;/gi,'&').replace(/^__DIR__\/(?:\.\.\/)+/,'/'),source);
   return url.protocol==='https:'&&['www.truper.com','truper.com'].includes(url.host)&&!url.username&&!url.password?url.href:'';
  }catch{return '';}
 }
 const sections:TruperSection[]=[];
 const tables=safe.split(/<div\b[^>]*\bid=["']mobile["']/i,1)[0];
 for(const match of tables.matchAll(/<div\b[^>]*\bid=["'](fill-tabpanel-[0-9]|espec|empaq|normas)["'][^>]*>([\s\S]*?)(?=<div\b[^>]*\bid=["'](?:fill-tabpanel-[0-9]|espec|empaq|normas)["']|$)/gi)){
  const [,id,body]=match;
  const title=id==='fill-tabpanel-0'
   ?truperText(body.match(/<span\b[^>]*class=["'][^"']*margenes_refacciones[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]||'')
   :({'fill-tabpanel-1':'Especificaciones',espec:'Especificaciones','fill-tabpanel-2':'Certificaciones y garantía',normas:'Certificaciones y garantía','fill-tabpanel-3':'Información de empaque',empaq:'Información de empaque'} as Record<string,string>)[id];
  if(!title)continue;
  const rows=[...body.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].flatMap(table=>
   [...table[0].replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi,'').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row=>
    [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>truperText(cell[1])).filter(Boolean)
   )).filter(row=>row.length);
  const uniqueRows=[...new Map(rows.map(row=>[JSON.stringify(row),row])).values()];
  const icons=id==='fill-tabpanel-2'||id==='normas'?[...new Set([...body.matchAll(/<img\b[^>]*\bsrc=["']([^"']*\/admin\/images\/vinietas\/[^"']+\.svg)["']/gi)].map(m=>official(m[1])).filter(Boolean))]:[];
  if(uniqueRows.length||icons.length)sections.push({title,rows:uniqueRows,icons});
 }
 const links:TruperDetails['links']=[];
 for(const match of safe.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)){
  const url=official(match[1]);
  if(!url||links.some(link=>link.url===url))continue;
  const path=new URL(url).pathname;
  const label=/^\/ficha_tecnica_pdf\//i.test(path)?'Ficha técnica en PDF'
   :/^\/admin\/descargables\/manual\//i.test(path)?'Manual'
   :/^\/admin\/descargables\/nom\//i.test(path)?'Norma o certificado'
   :/^\/CatVigente\//i.test(path)?'Página del catálogo'
   :/^\/banco-contenido-digital\/mx\/product$/i.test(path)?'Banco de imágenes'
   :/^\/admin\/descargables\//i.test(path)?'Archivo oficial':'';
  if(label&&(label!=='Página del catálogo'||!links.some(link=>link.label===label)))links.push({label,url});
 }
 return {features,origin,sections,links};
}
export function truperProductPage(value:string){try{const u=new URL(truperURL(value));return /^\/ficha_tecnica\/[A-Za-z0-9_%()-]+(?:\.html)?$/i.test(u.pathname)&&u.pathname!=='/ficha_tecnica/search'&&(/\.html$/i.test(u.pathname)||!!(u.searchParams.get('code')||u.searchParams.get('codigo')));}catch{return false;}}
export function truperSearchLinks(html:string,code:string,base:string){
 const links:{url:string;score:number}[]=[];
 function add(raw:string,label:string,index:number,priority=0){try{const href=truperText(raw).replace(/^__DIR__\/(?:\.\.\/)+/,'https://www.truper.com/'),u=new URL(href,base);if(!truperProductPage(u.href))return;const explicit=u.searchParams.get('code')||u.searchParams.get('codigo');if(explicit&&explicit!==code)return;const nearby=html.slice(Math.max(0,index-250),index+label.length+750),score=explicit===code?100+priority:new RegExp('\\b'+code+'\\b').test(truperText(label))?80+priority:new RegExp('\\b'+code+'\\b').test(nearby)?60+priority:0;if(!links.some(l=>l.url===u.href))links.push({url:u.href,score});}catch{}}
 // The official search uses clickable table rows, not anchors, and extensionless ?codigo= URLs.
 for(const m of html.matchAll(/<tr\b[^>]*\bdata-href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/tr>/gi))add(m[1],m[2],m.index||0,20);
 for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))add(m[1],m[2],m.index||0);
 return links.sort((a,b)=>b.score-a.score).slice(0,3).map(l=>l.url);
}
export async function fetchTruperProduct(code:string,source='',mode:'exhibitor'|'preview'|'download'='exhibitor'):Promise<TruperResult>{
 if(!/^\d{4,8}$/.test(code))throw Error('Escribe un código numérico de Truper.');
 if(source){const u=new URL(source);if(u.protocol!=='https:'||!['www.truper.com','truper.com'].includes(u.hostname)||u.username||u.password||u.port)throw Error('Solo se permiten fichas oficiales de Truper.');}
 const signal=AbortSignal.timeout(25000);let cookies='';
 async function request(url:string,init:RequestInit={},kind:'page'|'image'='page'){let target=truperURL(url,kind);for(let i=0;i<4;i++){const r=await fetch(target,{...init,redirect:'manual',signal,headers:{Accept:kind==='image'?'image/jpeg,image/png,image/webp':'text/html',...(cookies?{Cookie:cookies}:{}),...init.headers}});const set=r.headers.getSetCookie?.()||[];if(set.length)cookies=set.map(c=>c.split(';')[0]).join('; ');if(r.status>=300&&r.status<400){const location=r.headers.get('location');await r.body?.cancel();if(!location)throw Error('Truper devolvió una redirección incompleta.');target=truperURL(new URL(location,target).href,kind);if(r.status===301||r.status===302||r.status===303)init={};continue;}if(!r.ok){await r.body?.cancel();throw Error('Truper no permitió consultar la ficha en este momento. Intenta después o captura los datos manualmente.');}return {r,url:target};}throw Error('No se pudo abrir la ficha oficial.');}
 async function bytes(r:Response,max:number){if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();throw Error('La respuesta de Truper es demasiado grande.');}const reader=r.body?.getReader();if(!reader)throw Error('Truper devolvió una respuesta vacía.');const parts:Uint8Array[]=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('La respuesta de Truper es demasiado grande.');}parts.push(value);}const out=new Uint8Array(size);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;}
 async function page(url:string,init?:RequestInit){const {r,url:final}=await request(url,init);if(!/text\/html/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('Pega el enlace de la ficha HTML de Truper; el PDF no se importa automáticamente.');}return {html:new TextDecoder().decode(await bytes(r,2000000)),url:final};}
 const entry=source&&truperProductPage(source)?truperURL(source):'https://www.truper.com/ficha_tecnica/Luminario-cuadrado-satin-spot-fijo-lampara-no-incluida.html?code=45568';
 let doc=await page(entry),parsed:ReturnType<typeof parseTruperProduct>|null=null;
 const direct=!!source&&truperProductPage(source);
 if(direct){const linked=new URL(entry).searchParams.get('code')||new URL(entry).searchParams.get('codigo');if(linked&&linked!==code)throw Error('La liga indica el código '+linked+', pero el artículo tiene '+code+'. Corrige uno de los dos.');parsed=parseTruperProduct(doc.html,code,doc.url);}
 else try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
 if(!parsed){const token=doc.html.match(/<input\b(?=[^>]*\bname=["']_token["'])(?=[^>]*\bvalue=["']([^"']+)["'])[^>]*>/i)?.[1];if(!token)throw Error('No se pudo iniciar la búsqueda oficial. Pega el enlace HTML del código e intenta de nuevo.');const form=new URLSearchParams({buscador:code,_token:token});doc=await page('https://www.truper.com/ficha_tecnica/search',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Referer:doc.url},body:form.toString()});try{parsed=parseTruperProduct(doc.html,code,doc.url);}catch{}
  if(!parsed){const candidates=truperSearchLinks(doc.html,code,doc.url);for(const link of candidates){const candidate=await page(link);try{parsed=parseTruperProduct(candidate.html,code,candidate.url);doc=candidate;break;}catch{}}if(!parsed)throw Error('La búsqueda no logró resolver una ficha para ese código. Esto no significa que no exista: pega su liga oficial para consultarla directamente.');}

 }
 if(mode==='preview'){
  return {
   product:parsed.product,imageDataUrl:'',drawingDataUrl:'',warnings:[],
   details:parseTruperDetails(doc.html,doc.url),photoURL:parsed.imageURL,drawingURL:parsed.drawingURL,
   previewURL:'https://www.truper.com/admin/images/ch/'+code+'.jpg'
  };
 }
 const warnings:string[]=[];
 async function image(url:string){if(!url)return '';try{const {r}=await request(url,{},'image'),b=await bytes(r,mode==='download'?10000000:4000000);const mime=b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)?'image/png':new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP'?'image/webp':'';if(!mime)throw Error('No es una imagen compatible.');let binary='';for(let i=0;i<b.length;i+=32768)binary+=String.fromCharCode(...b.subarray(i,i+32768));return 'data:'+mime+';base64,'+btoa(binary);}catch{warnings.push('No se pudo descargar una imagen oficial. Puedes incorporarla manualmente.');return '';}}
 const imageDataUrl=await image(parsed.imageURL);
 if(mode==='download')return {product:parsed.product,imageDataUrl,drawingDataUrl:'',warnings};
 const drawingDataUrl=await image(parsed.drawingURL);
 if(!parsed.product.dimensions)warnings.push(drawingDataUrl?'Las medidas están en la imagen oficial adjunta; la tabla no las incluye en texto. Captura sus valores si los necesitas como datos editables.':'No se pudieron extraer medidas de la tabla. Revisa las imágenes y la ficha oficial antes de marcarlas como pendientes.');if(!parsed.product.installation)warnings.push('La ficha no publica una medida de corte identificable. No usar la medida exterior como perforación.');if(!imageDataUrl)warnings.push('Fotografía de producto pendiente.');if(!drawingDataUrl)warnings.push('Sin imagen de dimensiones disponible; se mostrará la ficha visual con los datos publicados.');
 return {product:parsed.product,imageDataUrl,drawingDataUrl,warnings};
}
