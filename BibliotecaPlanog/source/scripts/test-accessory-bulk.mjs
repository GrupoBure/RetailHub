import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const ts=createRequire(new URL('../package.json',import.meta.url))('typescript'),source=readFileSync(new URL('../src/accessory-bulk.ts',import.meta.url),'utf8'),js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText,m=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
assert.equal(m.accessoryPdfName('04 Rack para lavabo.pdf'),'04 Rack para lavabo');
assert.equal(m.accessoryCodeFromPdf('04 Rack para lavabo.pdf'),'04');
assert.equal(m.accessoryCodeFromPdf('Rack para lavabo.pdf'),'RACK-PARA-LAVABO');
assert.equal(m.accessoryBulkIssue('04','Rack',['04'],[]),'');
assert.match(m.accessoryBulkIssue('04','Rack',['04','04'],[]),/ambos renglones/);
assert.match(m.accessoryBulkIssue('04','Rack',['04'],['04']),/existe/);
console.log('Accessory bulk naming and validation passed.');
