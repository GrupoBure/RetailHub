import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {readFileSync} from 'node:fs';
export default defineConfig({root:import.meta.dirname,base:'./',plugins:[react(),{name:'truper-ocr-languages',generateBundle(){for(const lang of ['spa','eng'])this.emitFile({type:'asset',fileName:lang+'.traineddata.gz',source:readFileSync(new URL('./node_modules/@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz',import.meta.url))});}}],server:{allowedHosts:['terminal.local']},build:{outDir:'dist',emptyOutDir:true,assetsDir:'assets'}});
