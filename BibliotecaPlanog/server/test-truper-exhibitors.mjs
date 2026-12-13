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
assert.equal(r.details,undefined);
calls=[];
r=await m.fetchTruperProduct('54321','','preview');
assert.equal(r.details.sections[0].title,'Especificaciones');
assert.deepEqual(r.details.sections[0].rows[0],['Diámetro exterior','12 cm']);
assert.equal(r.imageDataUrl,'');
assert.equal(r.drawingDataUrl,'');
assert.equal(r.previewURL,'https://www.truper.com/admin/images/ch/54321.jpg');
assert.ok(r.photoURL.endsWith('/TEST-1.jpg'));
assert.ok(!calls.some(call=>call.url.includes('/media/')));
calls=[];
const photo=await m.fetchTruperProduct('54321',r.product.source,'download');
assert.deepEqual(Buffer.from(photo.imageDataUrl.split(',')[1],'base64'),Buffer.from(jpeg));
assert.deepEqual(calls.filter(call=>call.url.includes('/media/')).map(call=>call.url),[r.photoURL]);
const details=m.parseTruperDetails(`
 <div class="especs_margen"><p>Cuerpo met&aacute;lico</p></div>
 <p class="text_fabricado">Hecho en México</p>
 <a href="__DIR__/../../../admin/descargables/manual/manual.pdf">Manual</a>
 <a href="https://example.org/admin/descargables/manual/no.pdf">Enlace externo</a>
 <div id="fill-tabpanel-2"><table><tr><th><img src="/admin/images/vinietas/GAR-1.svg"></th><td>Garantía</td></tr></table></div>
 <div id="fill-tabpanel-3"><table><tr><th>Máster</th><td>24</td></tr></table></div>
 <div id="mobile"><table><tr><td>Contenido duplicado</td></tr></table></div>
`,url);
assert.deepEqual(details.features,['Cuerpo metálico']);
assert.equal(details.origin,'Hecho en México');
assert.deepEqual(details.links,[{label:'Manual',url:'https://www.truper.com/admin/descargables/manual/manual.pdf'}]);
assert.deepEqual(details.sections[0].icons,['https://www.truper.com/admin/images/vinietas/GAR-1.svg']);
assert.deepEqual(details.sections[1].rows,[['Máster','24']]);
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
