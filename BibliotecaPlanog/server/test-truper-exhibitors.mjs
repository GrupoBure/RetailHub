import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const ts=createRequire(new URL('../source/package.json',import.meta.url))('typescript'),source=readFileSync(new URL('../source/src/truper-product.ts',import.meta.url),'utf8');
const module=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const m=await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));
const url='https://www.truper.com/ficha_tecnica/Producto.html?code=12345';
const html=(code='12345')=>`<img src="/BibliotecaMarcas/svg/volteck-lait.svg"><span>Código: <strong>${code}</strong></span><span>Clave: <strong>TEST-1</strong></span><div class="tamanio_text_titulo"><p>Luminario &aacute;mbar &amp; blanco</p></div><img src="__DIR__/../../../media/import/imagenes/TEST-1.jpg"><img src="/media/import/imagenes/TEST-1+D2.jpg"><div id="fill-tabpanel-1"><table><tr><td>Diámetro exterior</td><td>12 cm</td></tr><tr><td>Corte de instalación</td><td>10 cm</td></tr><tr><td>Empaque</td><td>Caja</td></tr></table></div><div id="fill-tabpanel-2"><table><tr><td>Alto de caja</td><td>99 cm</td></tr></table></div><input name="_token" value="public-csrf">`;
const parsed=m.parseTruperProduct(html(),'12345',url);assert.equal(parsed.product.code,'12345');assert.equal(parsed.product.description,'Luminario ámbar & blanco');assert.equal(parsed.product.brand,'VOLTECK LAIT');assert.equal(parsed.product.dimensions,'Diámetro exterior: 12 cm');assert.equal(parsed.product.installation,'Corte de instalación: 10 cm');assert.equal(parsed.product.specs.length,3);assert.equal(parsed.imageURL,'https://www.truper.com/media/import/imagenes/TEST-1.jpg');assert.equal(parsed.drawingURL,'https://www.truper.com/media/import/imagenes/TEST-1+D2.jpg');
assert.throws(()=>m.parseTruperProduct(html('99999'),'12345',url),/no corresponde/);assert.throws(()=>m.parseTruperProduct(html(),'abc',url));
const old=m.parseTruperProduct(html().replace('id="fill-tabpanel-1"','id="espec"').replace('id="fill-tabpanel-2"','id="otros"'),'12345',url);assert.equal(old.product.specs.length,3);
const current=m.parseTruperProduct(html().replace('Código: <strong>12345</strong>','CÓDIGO:</span><span class="fw-bold">12345').replace('Clave: <strong>TEST-1</strong>','CLAVE:</span><span class="fw-bold">TEST-1').replace('<div class="tamanio_text_titulo"><p>Luminario &aacute;mbar &amp; blanco</p></div>','<div class="ft-product-name">Luminario &aacute;mbar &amp; blanco</div>'),'12345',url);assert.equal(current.product.key,'TEST-1');assert.equal(current.product.description,'Luminario ámbar & blanco');
for(const bad of ['http://www.truper.com/ficha_tecnica/x','https://truper.com.evil.test/ficha_tecnica/x','https://user@truper.com/ficha_tecnica/x','https://truper.com:444/ficha_tecnica/x','https://127.0.0.1/ficha_tecnica/x','https://www.truper.com/admin/x'])assert.throws(()=>m.truperURL(bad));
for(const bad of ['https://www.truper.com/media/import/imagenes/a.svg','https://www.truper.com/media/import/imagenes/%2e%2e.jpg','https://www.truper.com/media/import/imagenes/a.jpg?url=http://127.0.0.1'])assert.throws(()=>m.truperURL(bad,'image'));
const officialTarget='https://www.truper.com/ficha_tecnica/Luminario-empotrable-esferico-spot-dirigible-50-W-satin?codigo=46625';
const officialRows=`<table id="example_table"><tbody><tr data-href="${officialTarget}"><td><p>1</p><img src="https://www.truper.com/admin/images/ch/46625.jpg"></td><td><p>46625</p></td><td><p>EMP-108S</p></td><td><p>Luminario redondo satín spot esférico, lámpara no incluida</p></td></tr></tbody></table>`;
assert.deepEqual(m.truperSearchLinks(officialRows,'46625','https://www.truper.com/ficha_tecnica/search'),[officialTarget]);assert.deepEqual(m.truperSearchLinks(officialRows,'45568','https://www.truper.com/ficha_tecnica/search'),[]);assert.equal(m.truperProductPage(officialTarget),true);
// Visually verified 40017: +FC2 contains cotas; +E1/+EI1/+EM1 are packaging.
const classic=html('40017').replaceAll('TEST-1','PA-APSE-CLP').replace('PA-APSE-CLP+D2','PA-APSE-CLP+EI1').replace('<div id="fill-tabpanel-1">','<img src="/media/import/imagenes/PA-APSE-CLP+E1.jpg"><img src="/media/import/imagenes/PA-APSE-CLP+BDER1.jpg"><img src="/media/import/imagenes/PA-APSE-CLP+FC2.jpg"><div id="fill-tabpanel-1">').replace('<td>Diámetro exterior</td><td>12 cm</td>','<td>Tensión / Frecuencia</td><td>120 V / 60 Hz</td>');
const classicParsed=m.parseTruperProduct(classic,'40017','https://www.truper.com/ficha_tecnica/Classic.html?code=40017');assert.equal(classicParsed.product.dimensions,'');assert.equal(classicParsed.drawingURL,'https://www.truper.com/media/import/imagenes/PA-APSE-CLP+FC2.jpg');assert.equal(m.parseTruperProduct(classic.replace('PA-APSE-CLP+FC2.jpg','PA-APSE-CLP+EM1.jpg'),'40017','https://www.truper.com/ficha_tecnica/Classic.html?code=40017').drawingURL,'');
let calls=[],mode='direct';const jpeg=new Uint8Array([255,216,255,224]);
globalThis.fetch=async(input,init={})=>{const u=new URL(input);calls.push({url:u.href,method:init.method||'GET',body:init.body,headers:init.headers});assert.equal(init.redirect,'manual');assert.ok(['www.truper.com','truper.com'].includes(u.hostname));if(mode==='redirect')return new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}});if(mode==='blocked')return new Response('Forbidden',{status:403});if(u.pathname.startsWith('/media/'))return mode==='bad-image'?new Response('<svg/>',{headers:{'Content-Type':'image/jpeg'}}):new Response(jpeg,{headers:{'Content-Type':'image/jpeg'}});if(u.pathname.endsWith('/search')&&mode==='official-row'){assert.equal(new URLSearchParams(init.body).get('buscador'),'46625');return new Response(officialRows,{headers:{'Content-Type':'text/html'}});}if(mode==='official-row'&&u.href===officialTarget)return new Response(html('46625'),{headers:{'Content-Type':'text/html'}});if(u.pathname.endsWith('/search')){assert.equal(init.method,'POST');assert.equal(new URLSearchParams(init.body).get('buscador'),'54321');return new Response('<a href="/ficha_tecnica/Nuevo.html">Luminario</a><span>54321</span>',{headers:{'Content-Type':'text/html'}});}if(mode==='classic')return new Response(classic,{headers:{'Content-Type':'text/html'}});const body=mode==='search'&&u.pathname.endsWith('Nuevo.html')?html('54321'):html();return new Response(body,{headers:{'Content-Type':'text/html','set-cookie':'public_session=demo; Path=/; Secure'}});};
let r=await m.fetchTruperProduct('12345',url);assert.equal(r.product.code,'12345');assert.match(r.imageDataUrl,/^data:image\/jpeg;base64,/);assert.equal(r.warnings.length,0);assert.equal(calls.length,3);
calls=[];mode='search';r=await m.fetchTruperProduct('54321');assert.equal(r.product.code,'54321');assert.equal(r.product.source,'https://www.truper.com/ficha_tecnica/Nuevo.html');assert.ok(calls.some(c=>c.method==='POST'));assert.ok(calls.some(c=>c.headers.Cookie==='public_session=demo'));
const hits=m.truperSearchLinks('<a href="/ficha_tecnica/Incorrecto.html?code=11111">54321</a><a href="__DIR__/../../../ficha_tecnica/Nuevo.html">Luminario esférico</a><span>Código 54321</span>','54321','https://www.truper.com/ficha_tecnica/search');assert.deepEqual(hits,['https://www.truper.com/ficha_tecnica/Nuevo.html']);
await assert.rejects(m.fetchTruperProduct('54321',url),/La liga indica/);
calls=[];mode='official-row';r=await m.fetchTruperProduct('46625');assert.equal(r.product.code,'46625');assert.equal(r.product.source,officialTarget);assert.ok(calls.some(c=>c.method==='POST'&&new URLSearchParams(c.body).get('buscador')==='46625'));assert.ok(calls.some(c=>c.url===officialTarget));
mode='classic';r=await m.fetchTruperProduct('40017','https://www.truper.com/ficha_tecnica/Classic.html?code=40017');assert.ok(r.drawingDataUrl);assert.ok(r.warnings.some(w=>w.includes('imagen oficial adjunta')));assert.ok(!r.warnings.some(w=>w.includes('no publica dimensiones')));
mode='bad-image';r=await m.fetchTruperProduct('12345',url);assert.equal(r.imageDataUrl,'');assert.equal(r.drawingDataUrl,'');assert.ok(r.warnings.length>=2);
mode='blocked';await assert.rejects(m.fetchTruperProduct('12345',url),/no permitió/);mode='redirect';calls=[];await assert.rejects(m.fetchTruperProduct('12345',url),/Solo se permiten/);assert.equal(calls.length,1);
const server=readFileSync(new URL('./retailhub-api.ts',import.meta.url),'utf8');assert.ok(server.includes(source.trim()));assert.ok(server.includes('exhibitTruper:true'));
console.log('Truper exact-code identity, named dimensions/cuts, HTML formats, official image matching, search form, blocked responses and redirect/SSRF checks passed (mocked network).');

const inputSource=readFileSync(new URL('../source/src/exhibit-code-input.ts',import.meta.url),'utf8');const inputModule=ts.transpileModule(inputSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;const {exhibitCodeInput}=await import('data:text/javascript;base64,'+Buffer.from(inputModule).toString('base64'));
const actualLink='https://www.truper.com/ficha_tecnica/Luminario-empotrable-esferico-spot-dirigible-50-W-satin.html?code=46625&catalogo=pub';assert.deepEqual(exhibitCodeInput(actualLink),{code:'46625',source:actualLink});assert.deepEqual(exhibitCodeInput('46625'),{code:'46625',source:null});for(const bad of ['https://evil.test/ficha_tecnica/a.html?code=46625','https://user@www.truper.com/ficha_tecnica/a.html?code=46625','https://www.truper.com/ficha_tecnica/a.html?code=abc'])assert.throws(()=>exhibitCodeInput(bad));
console.log('Automatic code-only 46625 lookup resolves the observed official data-href table row and extensionless codigo URL.');
console.log('Pasted official 46625 URL extracts its code and retains its exact direct source.');

// Observed on the live Truper 104413 search: data-href does not include .html or a code parameter.
const drillURL='https://www.truper.com/ficha_tecnica/Taladro-3-8-12-V-brushless-bateria-2Ah-TRUPER-PRO';
const drillSource=drillURL+'?origen=pub';
const drillRow='<tr data-href="'+drillURL+'"><td>1</td><td><p>104413</p></td><td>A12-TAL-1</td><td>Taladro brushless</td></tr>';
const drillHTML='<img src="/BibliotecaMarcas/svg/truper_pro.svg"><div><span>CÓDIGO:</span><span class="fw-bold">104413</span></div><div><span>CLAVE:</span><span class="fw-bold">A12-TAL-1</span></div><div class="ft-product-name">Taladro/destornillador 3/8", 12V, 1 batería 2Ah, TRUPER PRO</div><a href="https://www.truper.com/media/import/imagenes/A12-TAL-1.jpg" class="ft-main-image-link"></a><div id="espec"><table><tr><td>Torque máximo</td><td>50 Nm</td></tr><tr><td>Tensión</td><td>12 V</td></tr></table></div>';
assert.equal(m.truperProductPage(drillURL),true);assert.equal(m.truperProductPage(drillSource),true);assert.equal(m.truperProductPage('https://www.truper.com/ficha_tecnica/search'),false);
assert.deepEqual(m.truperSearchLinks(drillRow,'104413','https://www.truper.com/ficha_tecnica/search'),[drillURL]);
assert.equal(m.parseTruperProduct(drillHTML,'104413',drillSource).product.brand,'TRUPER PRO');
let drillCalls=[];globalThis.fetch=async(input,init={})=>{const u=new URL(input);drillCalls.push({url:u.href,method:init.method||'GET'});assert.ok(!u.pathname.startsWith('/media/'),'Catalog mode must not download images');if(u.pathname.endsWith('/search'))return new Response(drillRow,{headers:{'Content-Type':'text/html'}});if(u.href===drillURL)return new Response(drillHTML,{headers:{'Content-Type':'text/html'}});return new Response(html(),{headers:{'Content-Type':'text/html'}});};
let linkResult=await m.fetchTruperProduct('104413','',true);assert.equal(linkResult.product.code,'104413');assert.equal(linkResult.product.specs.length,2);assert.equal(linkResult.imageURL,'https://www.truper.com/media/import/imagenes/A12-TAL-1.jpg');assert.ok(!('imageDataUrl' in linkResult));assert.ok(drillCalls.some(c=>c.method==='POST'));assert.ok(drillCalls.some(c=>c.url===drillURL));
drillCalls=[];globalThis.fetch=async(input,init={})=>{drillCalls.push(String(input));return new Response(drillHTML,{headers:{'Content-Type':'text/html'}});};
linkResult=await m.fetchTruperProduct('104413',drillSource,true);assert.equal(linkResult.product.source,drillSource);assert.equal(drillCalls.length,1);
await assert.rejects(m.fetchTruperProduct('104414',drillSource,true),/no corresponde/);
console.log('Current extensionless 104413 result, direct ?origen=pub link, original photo href, exact code and metadata-only response verified.');

// Official viñetas observed on product pages; GAR-4 actually reads 5 years.
const seal=(code)=>'<img class="ft-img-certificado" src="https://www.truper.com/admin/images/vinietas/'+code+'.svg" alt="'+code+'">';
for(const [id,expected] of [['GAR-1','1 año'],['GAR-2','2 años'],['GAR-3','3 años'],['GAR-4','5 años']]){
 const p=m.parseTruperProduct(drillHTML+seal(id)+seal(id),'104413',drillSource).product;
 assert.equal(p.warranty,expected);assert.deepEqual(p.warrantySeals,[{url:'https://www.truper.com/admin/images/vinietas/'+id+'.svg',label:expected}]);
}
const unknown=m.parseTruperProduct(drillHTML+seal('GAR-X'),'104413',drillSource).product;assert.equal(unknown.warranty,'');assert.equal(unknown.warrantySeals[0].label,'');assert.ok(unknown.warrantySeals[0].url.endsWith('GAR-X.svg'));
assert.equal(m.parseTruperProduct(drillHTML,'104413',drillSource).product.warranty,'');
assert.equal(m.truperWarrantySeals('<img src="https://evil.test/admin/images/vinietas/GAR-3.svg"><img src="/admin/images/vinietas/NOR-28.svg">',drillSource).length,0);
assert.equal(m.truperWarrantySeals('<img src="__DIR__/../../../admin/images/vinietas/GAR-4.svg">',drillSource)[0].label,'5 años');
console.log('Warranty: verified official 1, 2, 3, and 5-year seals; duplicates, unknown codes, absent information, and untrusted sources handled.');

// Transient failure recovery: retry the entire lookup with fresh session cookies.
let attempts=0;
globalThis.fetch=async()=>{attempts++;return attempts<=2?new Response('Temporarily unavailable',{status:503}):new Response(drillHTML,{headers:{'Content-Type':'text/html'}});};
assert.equal((await m.fetchTruperProduct('104413',drillSource,true)).product.code,'104413');assert.equal(attempts,3);
attempts=0;
globalThis.fetch=async(input,init)=>{const u=new URL(input);if(u.pathname.endsWith('/search')){assert.equal(init.headers.Cookie,'public_session=session'+attempts);if(attempts===1)return new Response('Page expired',{status:419});return new Response(drillRow,{headers:{'Content-Type':'text/html'}});}if(u.href===drillURL)return new Response(drillHTML,{headers:{'Content-Type':'text/html'}});attempts++;assert.equal(init.headers.Cookie,undefined);return new Response(html(),{headers:{'Content-Type':'text/html','set-cookie':'public_session=session'+attempts+'; Path=/; Secure'}});};
assert.equal((await m.fetchTruperProduct('104413','',true)).product.code,'104413');assert.equal(attempts,2);
attempts=0;
globalThis.fetch=async()=>{attempts++;if(attempts===1)throw new TypeError('Network error');return new Response(drillHTML,{headers:{'Content-Type':'text/html'}});};
assert.equal((await m.fetchTruperProduct('104413',drillSource,true)).product.code,'104413');assert.equal(attempts,2);
for(const [status,headers] of [[403,{}],[429,{'Retry-After':'120'}],[503,{'Retry-After':'120'}],[404,{}]]){
 attempts=0;globalThis.fetch=async()=>{attempts++;return new Response('Unavailable',{status,headers});};
 await assert.rejects(m.fetchTruperProduct('104413',drillSource,true),new RegExp('HTTP '+status));assert.equal(attempts,1);
}
attempts=0;globalThis.fetch=async()=>{attempts++;return new Response(drillHTML,{headers:{'Content-Type':'text/html'}});};
await assert.rejects(m.fetchTruperProduct('104414',drillSource,true),/no corresponde/);assert.equal(attempts,1);
attempts=0;globalThis.fetch=async()=>{attempts++;return new Response('Unavailable',{status:502});};
await assert.rejects(m.fetchTruperProduct('104413',drillSource,true),/HTTP 502/);assert.equal(attempts,3);
console.log('Temporary HTTP/network recovery, fresh session on 419, three-attempt cap, Retry-After, explicit denials and exact-code validation passed (mocked network).');

// Official Lisboa example: FC1 is material info, FC2 has exterior/module cotas,
// FC3 is a wiring diagram; packaging must not be considered a drawing.
const lisboaSource='https://www.truper.com/ficha_tecnica/Placa-armada-blanca-con-2-interruptores-1-modulo-Lisboa-257306?origen=pub';
const lisboaHTML=html('47954').replaceAll('TEST-1','PA-APDO1-LB').replace('PA-APDO1-LB+D2.jpg','PA-APDO1-LB+FC1.jpg')+'<img src="/media/import/imagenes/PA-APDO1-LB+FC2.jpg"><img src="/media/import/imagenes/PA-APDO1-LB+FC3.jpg"><img src="/media/import/imagenes/PA-APDO1-LB+E1.jpg"><a href="https://www.truper.com/ficha_tecnica_pdf/views/ficha-print.php?id=257306">PDF</a>';
const lisboa=m.parseTruperProduct(lisboaHTML,'47954',lisboaSource);
assert.equal(lisboa.drawingURLs.length,3);assert.ok(lisboa.drawingURLs[1].endsWith('+FC2.jpg'));assert.equal(lisboa.pdfURL,'https://www.truper.com/ficha_tecnica_pdf/views/ficha-print.php?id=257306');
const dimSource=readFileSync(new URL('../source/src/truper-dimensions.ts',import.meta.url),'utf8');
const dim=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(dimSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText).toString('base64'));
const actualOCR='Largo de módulo\n\n50 mm\n\nmmm\n\nAlto\n\nde módulo\n\n23 mm\n\n1\n\nAlto\n\n120 mm\n\nT——]]][\n\nA.\n\nLargo\n\n75 mm';
assert.deepEqual(dim.readDimensionText(actualOCR,lisboa.drawingURLs[1]).map(x=>[x.label,x.value]),[['Largo de módulo','50 mm'],['Alto de módulo','23 mm'],['Alto','120 mm'],['Largo','75 mm']]);
assert.deepEqual(dim.readDimensionText('Tensión 127 V Corriente 10 A Empaque: Alto 30 cm','test'),[]);
assert.equal(dim.readDimensionText('Diámetro exterior: 12,5 mm','test')[0].value,'12,5 mm');
console.log('Lisboa: all three official FC links, PDF link, four explicitly labelled OCR dimensions, and package exclusion passed.');

// Actual OCR output from the official 47942 FC2: leader lines split Largo.
const switchOCR='Alto\n\nde módulo\n\n68 mm\n\nTo\n\nL\n\nargo\n\nde módulo\n\n50 mm\n';
assert.deepEqual(dim.readDimensionText(switchOCR,'47942-FC2').map(x=>[x.label,x.value]),[['Alto de módulo','68 mm'],['Largo de módulo','50 mm']]);
assert.deepEqual(dim.readDimensionText('An\ncho: 12 cm\nProfun\ndidad: 5 cm','test').map(x=>[x.label,x.value]),[['Ancho','12 cm'],['Profundidad','5 cm']]);
assert.deepEqual(dim.readDimensionText('argo de módulo 50 mm','test'),[]);
assert.deepEqual(dim.readDimensionText('Empaque: L\nargo 50 mm','test'),[]);
console.log('47942 OCR split word, generalized line-break recovery and no invented missing letters passed.');
