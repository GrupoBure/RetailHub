import {fetchDropboxFile,saveDropboxFile} from './dropboxDelivery';
import {enabledGraphicDownloads} from './graphic-download';
import {reverseTag,printNotes,reverseId,isPdf,samePdfFaces,quotePrintFace} from './graphic-print-faces';
import GraphicThumbnail from './GraphicThumbnail';
import GraphicDeliveries from './GraphicDeliveries';
import './graphics-upload.css';
import {parseGraphicRows,prepareGraphicImport,type ExcelRow} from './graphic-import';
import {lazy,Suspense} from 'react';
const GraphicPdfPreview=lazy(()=>import('./GraphicPdfPreview'));
import {useEffect,useRef,useState} from 'react';
import {Upload,Trash2,RefreshCw,Download,Image,Search,X,LayoutGrid,List,FileSpreadsheet} from 'lucide-react';
type GraphicPrice={amount:number;source:string};
const priceMXN=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
type Graphic={id:string;name:string;folder:string;group?:string;size:number;revision?:string;spec?:GraphicSpec;override?:GraphicSpec|null;uploadedAt?:string;editedAt?:string;modifiedAt?:string;downloads?:number;unitPrice?:GraphicPrice|null};
const graphicDate=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'});
const graphicDay=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Mexico_City'});
function latestDate(...values:(string|undefined)[]){
 return values.reduce<string|undefined>((latest,value)=>value&&(!latest||Date.parse(value)>Date.parse(latest))?value:latest,undefined);
}
type Api=(path:string,init?:RequestInit)=>Promise<any>;
const titles:Record<string,string>={'Desbozadoras':'Desbrozadoras','fichas diablos':'Diablos','fichas supermaq':'Super Maq 1','fichas supermaq 2':'Super Maq 2','fichas supermaq3':'Super Maq 3','PASILLOS':'Indicadores de pasillo','Lijadoras-cepillos y sierras':'Lijadoras, cepillos y sierras','Hidro y aire':'Compresores e hidrolavadoras'};
function family(path:string){const name=path.split('/').at(-1)?.replace(/[-\s]+Andrew.*$/i,'').replace(/\s*-\s*G$/i,'').replace(/[-\s]+$/,'')||'Gráficos';return titles[name]||name;}
function graphicName(x:Graphic){return x.name.replace(/\.[^.]+$/,'').replace(/[-_ ]+Andrew.*$/i,'').replace(/[-_]\d+(?:[.,]\d+)?x\d+(?:[.,]\d+)?$/i,'');}

type GraphicSpec=[string,string,number|null,number|null,(number|null)?,string?,string?,string?];
function UnitPriceEditor({graphic,api,onSaved}:{graphic:Graphic;api:Api;onSaved:(price:GraphicPrice|null)=>void}){
 const [value,setValue]=useState(graphic.unitPrice?.amount.toString()??''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(){setBusy(true);setError('');try{const {unitPrice}=await api('graphics/price',{method:'PATCH',body:JSON.stringify({id:graphic.id,amount:value.trim()===''?null:Number(value)})});onSaved(unitPrice);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section style={{padding:12,border:'1px solid #dbe6e3',borderRadius:8,background:'#fff',margin:'12px 0'}}><label>Precio unitario (MXN, antes de IVA)<div style={{display:'flex',gap:8,alignItems:'center'}}><input type="number" min="0" max="1000000" step="0.01" value={value} disabled={busy} placeholder="Sin precio asignado" onChange={e=>setValue(e.target.value)}/><button type="button" className="secondary" disabled={busy||value===(graphic.unitPrice?.amount.toString()??'')} onClick={()=>void save()}>{busy?'Guardando…':'Guardar precio'}</button></div></label>{graphic.unitPrice&&<small>Fuente: {graphic.unitPrice.source}</small>}{error&&<p role="alert">{error}</p>}</section>;
}
function PrintQuantity({quantity:rawQuantity}:{quantity?:number|null}){
 const quantity=rawQuantity??0;
 return <span style={{display:'inline-flex',flexWrap:'wrap',gap:'4px 8px',alignItems:'baseline',padding:'5px 9px',borderRadius:6,background:quantity===0?'#eef1f3':'#dff3e9',color:quantity===0?'#53616b':'#145138'}}>
  <span>Cantidad a imprimir</span>
  <strong>{quantity===1?'1 pieza':quantity+' piezas'}</strong>
 </span>;
}

// Final spreadsheet controls material/dimensions; PPT fills only blank dimension cells.
const finalFolderSpecs:Record<string,GraphicSpec>={"GAV-Muebles para baño":["GAV-Muebles para baño","Estireno 1 mm",65,37],"GAV-Tubos arriba":["GAV-Tubos arriba","PVC 3 mm",244,60],"GAV-Tubos abajo":["GAV-Tubos abajo","PVC 3 mm",244,30],"GAV-Calentadores Solares":["GAV-Calentadores Solares","Estireno 1 mm",53,45],"GAV-Mallas 1":["GAV-Mallas 1","Estireno 1 mm",120,42],"GAV-Mallas 2":["GAV-Mallas 2","Estireno 1 mm",120,67],"GAV-Compresores":["GAV-Compresores","Estireno 1 mm",120,3.7],"GAV-Calentadores":["GAV-Calentadores","Estireno 1 mm",80,15.5],"GAV-Estacionarias":["GAV-Estacionarias","Estireno 1 mm",120,19],"GAV-Taladros de piso y banco":["GAV-Taladros de piso y banco","Estireno 1 mm",120,39],"GAV-Gatos":["GAV-Gatos","Estireno 1 mm",120,28],"GAV-Tanques de Gas":["GAV-Tanques de Gas","Estireno 1 mm",120,31],"NAV-Indicadores de pasillo":["NAV-Indicadores de pasillo","PVC 3 mm",30,36],"NAV-Bienvenidos":["NAV-Bienvenidos","PVC 3 mm",150,58],"CEN-Carpintería lijas":["CEN-Carpintería lijas","Estireno 1 mm",120,4],"CEN-Tubos arriba":["CEN-Tubos arriba","PVC 3 mm",244,60],"CEN-Tubos abajo":["CEN-Tubos abajo","PVC 3 mm",244,30],"CEN-Soldadoras electrodos":["CEN-Soldadoras electrodos","Estireno 1 mm",120,7],"CEN-Pintura aerosoles 1":["CEN-Pintura aerosoles 1","Estireno 1 mm",120,9],"CEN-Pintura aerosoles 2":["CEN-Pintura aerosoles 2","Estireno 1 mm",120,5],"CEN-Closet 1":["CEN-Closet 1","Estireno 1 mm",55,6],"CEN-Closet 2":["CEN-Closet 2","Estireno 1 mm",31,8.5],"INF-Horario":["INF-Horario","Recorte de Vinil para vidrio 2 colores",29,29],"INF-AccesoEntrada":["INF-AccesoEntrada","Vinil Mate",38.5,63],"INF-Abierto-Cerrado":["INF-Abierto/Cerrado","Estireno 1 mm impreso ambos lados",28,21],"INF-Camaras de vigilancia":["INF-Camaras de vigilancia","Estireno 1 mm",30,40],"INF-Robo":["INF-Robo","Estireno 1 mm",30,40],"INF-Personal Autorizado":["INF-Personal Autorizado","Estireno 1 mm",19,19],"INF-Producto solo exhibición":["INF-Producto solo exhibición","Estireno 1 mm",52,20],"INF-Precio fábrica":["INF-Precio fábrica","Estireno 1 mm",45,60],"INF-Metodos de pago":["INF-Metodos de pago","Estireno 1 mm",30,40],"INF-Super maq precaución":["INF-Super maq precaución","PVC 3 mm",40.5,5],"FT-Construcción poliuretano":["FT-Construcción poliuretano","PVC 3 mm",19,7],"FT-Sopladoras":["FT-Sopladoras","PVC 3 mm",29,17.5],"FT-Construcción acrílico":["FT-Construcción acrílico","PVC 3 mm",19,7],"FT-Compresores":["FT-Compresores","PVC 3 mm",25,15.5],"FT-Calentadores":["FT-Calentadores","Iman 1 mm",22,15],"FT-Aspiradoras":["FT-Aspiradoras","PVC 3 mm",22,15],"FT-Estacionarias":["FT-Estacionarias","PVC 3 mm",20,12],"FT-Construcción silicones":["FT-Construcción silicones","PVC 3 mm",19,7],"FT-Parrillas":["FT-Parrillas","PVC 3 mm",18,9],"FT-Desbrozadoras y desmalezadoras":["FT-Desbrozadoras y desmalezadoras","PVC 3 mm",17.5,30],"FT-Tanques de gas":["FT-Tanques de gas","Iman 1 mm",15,20],"FT- Bombas":["FT- Bombas","PVC 3 mm",15,9],"FT- Super maq":["FT- Super maq","PVC 3 mm",9.5,14.5],"FT-Gatos":["FT-Gatos","PVC 3 mm",14,9],"FT-Soldadoras inversoras":["FT-Soldadoras inversoras","PVC 3 mm",12,12],"FT-Mallas":["FT-Mallas","PVC 3 mm",11,16.5],"FT-Bombas sumergibles e hidroneumáticas":["FT-Bombas sumergibles e hidroneumáticas","PVC 3 mm",10,15],"FT- Lonas":["FT- Lonas","PVC 3 mm",7.5,30],"Lonas perimetrales muro A":["Lonas perimetrales muro A","Lona sin doblez y sin ojillo",180,190],"Lonas perimetrales muro B y C":["Lonas perimetrales muro B y C","Lona sin doblez y sin ojillo",225,160],"Lonas perimetrales muro D":["Lonas perimetrales muro D","Lona sin doblez y sin ojillo",102,142],"Lonas perimetrales muro D2":["Lonas perimetrales muro D2","Lona sin doblez y sin ojillo",200,142],"Viniles ventanales":["Viniles ventanales","Vinil mate para vidrio",310,254],"Estarcidor Hazlo Aquí":["Estarcidor Hazlo Aquí","Lona sin doblez y sin ojillo",509,150],"Estarcidor Tu Proyecto":["Estarcidor Tu Proyecto","Lona sin doblez y sin ojillo",378,202],"INF-Aire acondicionado":["INF-Aire acondicionado","Vinil autoadherible",null,null],"FT-Exhibidores Grif-Rega-Lum":["FT-Exhibidores Grif-Rega-Lum","Vinil autoadherible",null,null],"INF-Aviso de privacidad":["INF-Aviso de privacidad","Vinil mate sobre cartoncillo 2 mm",null,null],"INF-Catálogo":["INF-Catálogo","Vinil mate sobre cartoncillo 2 mm",null,null],"INF-Despedida":["INF-Despedida","Vinil mate sobre cartoncillo 2 mm",null,null],"INF-Paquetería":["INF-Paquetería","Vinil mate sobre cartoncillo 2 mm",null,null],"FT-Hidrolavadoras":["FT-Hidrolavadoras","PVC 3 mm",18,9],"FT-Mini maq":["FT-Mini maq","PVC 3 mm",9.5,14],"FT-Motobombas":["FT-Motobombas","PVC 3 mm",25,15],"FT-Generadores":["FT-Generadores","PVC 3 mm",25,15],"FT-Motosierras":["FT-Motosierras","PVC 3 mm",29,17.5],"FT-Diablos":["FT-Diablos","PVC 3 mm",25,15],"FT-Muebles para baño":["FT-Muebles para baño","PVC 3 mm",18,9]};
const legacySpecs:GraphicSpec[]=[["FichasTecnicasControlesBombasP","PVC 3ml",15,9],["FichasGatosHidraulicos","PVC 3ml",14,9],["FichasTecnicasMayas","PVC 3ml",11,16.5],["FichasTecnicasDesmalezadorasyD","PVC 3ml",17.5,30],["FichasTecnicasSupermaqDobles","PVC 3ml",14.5,14.5],["FichasTecnicasSupermaq","PVC 3ml",9.5,14.5],["FichasAspira","PVC 3ml",22,15],["FichasLijaCepilloSierraInglete","PVC 3ml",20,12],["Indicadores de pasillo","PVC 3ml",30,36],["FichaPoliuretano","PVC 3ml",39,7],["FichaSopladora","PVC 3ml",29,17.5],["FichasTecnicasBombasSumEhidro","PVC 3ml",10,15],["FichasTecnicasLonas","PVC 3ml",7.5,30],["FichasInversores","PVC 3ml",12,12],["FichastecnicasTanquesGas","Iman 1 ml",15,20],["Mallas1","Estireno 1 ml",120,42],["Mallas2","Estireno 1 ml",120,67],["CalentadorAltoValor","Estireno 1 ml",80,15.5],["Horario","Recorte de Vinil para vidrio 2 colores",29,29],["Abierto/Cerrado","Estireno 1 ml impreso ambos lados",28,21],["Abierto/Cerrado","Estireno 1 ml impreso ambos lados",28,21],["Metodosdepago","Estireno 1 ml",30,40],["precaucion smaq","PVC 3ml",40.5,5]];
const superMaqSquareFiles=new Set(["103252.jpg","103248.jpg","103250.jpg","103254.jpg"]);
const superMaqSquareIds=new Set(["id:qyKaxZ8xaScAAAAAAACD6A","id:qyKaxZ8xaScAAAAAAACD5g","id:qyKaxZ8xaScAAAAAAACD6Q","id:qyKaxZ8xaScAAAAAAACD5w"]);
const catalogKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
function catalogGraphic(x:Graphic):Graphic{
 const top=x.folder.split('/')[0];
 const entry=Object.entries(finalFolderSpecs).find(([folder])=>catalogKey(folder)===catalogKey(top));
 if(!entry)return x;
 const base:GraphicSpec=[...entry[1]];base[0]=graphicName(x);
 if(catalogKey(top)==='ft- super maq'&&(superMaqSquareIds.has(x.id)||superMaqSquareFiles.has(x.name.toLowerCase()))){base[2]=14.5;base[3]=14.5;}
 const legacy=!x.spec||legacySpecs.some(s=>JSON.stringify(s)===JSON.stringify(x.spec));
 return {...x,spec:legacy?base:x.spec,group:x.group&&/Andrew|fichas supermaq|Lijas (Agua|Esmeril|Madera)/i.test(x.group)?top:x.group};
}

const defaultReverseNames:Record<string,[RegExp,RegExp]>={
 'inf-abierto-cerrado':[/^abierto\./i,/^cerrado\./i],
 'inf-despedida':[/^bienvenidoentrada\./i,/^graciasentrada\./i],
};
function defaultReverse(g:Graphic,items:Graphic[]){
 const names=defaultReverseNames[catalogKey(g.folder)];
 return names?.[0].test(g.name)?items.find(x=>x.folder===g.folder&&names[1].test(x.name)):undefined;
}
const faceName=(g:Graphic)=>/^bienvenidoentrada\./i.test(g.name)?'Bienvenida':/^graciasentrada\./i.test(g.name)?'Despedida':graphicName(g);
const hasDimensions=(s?:GraphicSpec)=>!!s&&s[2]!=null&&s[3]!=null;

type GraphicsProps={api:Api;canDownload?:boolean;canManage:boolean;isAdmin?:boolean;requestUpload?:boolean;onUploadOpened?:()=>void};
const createFolderOption='/crear-carpeta';
export default function Graphics(props:GraphicsProps){
 const [deliveries,setDeliveries]=useState(false);
 useEffect(()=>{if(props.requestUpload)setDeliveries(false);},[props.requestUpload]);
 return <>
  <nav className="gd-tabs" aria-label="Secciones de Gráficos">
   <button className={deliveries?'secondary small':'primary small'} aria-pressed={!deliveries} onClick={()=>setDeliveries(false)}>Catálogo de gráficos</button>
   <button className={deliveries?'primary small':'secondary small'} aria-pressed={deliveries} onClick={()=>setDeliveries(true)}>Entregas por tienda</button>
  </nav>
  {deliveries?<GraphicDeliveries api={props.api} canManage={props.canManage}/>:<GraphicsCatalog {...props}/>}
 </>;
}

function GraphicsCatalog({api,canManage,canDownload=true,isAdmin=false,requestUpload=false,onUploadOpened}:GraphicsProps){
 const [folderDates,setFolderDates]=useState<Record<string,string>>({});
 const [newFolderName,setNewFolderName]=useState<string|null>(null);
 const [realFolders,setRealFolders]=useState<string[]>([]),[uploadOpen,setUploadOpen]=useState(false),[uploadFolder,setUploadFolder]=useState(''),[uploadFile,setUploadFile]=useState<File|null>(null),[assetBusy,setAssetBusy]=useState(false),[assetProgress,setAssetProgress]=useState(0),[assetMessage,setAssetMessage]=useState(''),[assetError,setAssetError]=useState(''),[pendingDelete,setPendingDelete]=useState(false);
 const [folderDelete,setFolderDelete]=useState<{folder:string;files:number;folders:number;ticket:string}|null>(null),[folderConfirm,setFolderConfirm]=useState('');
 const [folderBackup,setFolderBackup]=useState<boolean|null>(null);
 const folderDeletePanel=useRef<HTMLElement>(null);
 useEffect(()=>{if(folderDelete)folderDeletePanel.current?.scrollIntoView({behavior:'smooth',block:'center'});},[folderDelete]);
 const replaceInput=useRef<HTMLInputElement>(null);
 const [labels,setLabels]=useState<Record<string,string>>({}),[groupError,setGroupError]=useState(''),[groupBusy,setGroupBusy]=useState(false);
 const groupOf=(x:Graphic)=>x.group??x.folder;
 const groupName=(g:string)=>Object.hasOwn(labels,g)?labels[g]:family(g);
 async function changeGroup(group:string,id?:string){
  const label=id?undefined:window.prompt('Nombre de la familia',groupName(group))?.trim();
  if(!id&&!label)return;
  setGroupBusy(true);setGroupError('');
  try{
   const d=await api('graphics/group',{method:'PATCH',body:JSON.stringify({group,id,label})});
   if(id){if(d.group!==group)throw Error('No se confirmó la familia.');setItems(xs=>xs.map(x=>x.id===id?{...x,group}:x));setSelected(x=>x?.id===id?{...x,group}:x);}
   else{if(!d.label)throw Error('No se confirmó el nombre.');setLabels(xs=>({...xs,[group]:d.label}));}
   await refreshGraphics();
  }catch(e){setGroupError((e as Error).message);}finally{setGroupBusy(false);}
 }
 const ref=useRef(api);ref.current=api;
 const dialog=useRef<HTMLDialogElement>(null);
 const [items,setItems]=useState<Graphic[]>([]),[query,setQuery]=useState(''),[folder,setFolder]=useState(''),[selected,setSelected]=useState<Graphic|null>(null),[link,setLink]=useState<{url:string}|null>(null),[error,setError]=useState(''),[fileError,setFileError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{const c=new AbortController();ref.current('graphics',{signal:c.signal}).then(d=>{if(!c.signal.aborted){setItems(d.graphics.map(catalogGraphic).filter((g:Graphic)=>isAdmin||(g.spec?.[4]??0)>0));setLabels(d.labels||{});setRealFolders(d.folders||[]);setFolderDates(d.folderDates||{});}}).catch(e=>{if(!c.signal.aborted)setError(e.message);}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[]);
 const [importRows,setImportRows]=useState<ExcelRow[]|null>(null),[bulkBusy,setBulkBusy]=useState(false),[bulkError,setBulkError]=useState(''),[bulkMessage,setBulkMessage]=useState(''),[importFilter,setImportFilter]=useState<'pending'|'all'>('pending'),[matchRow,setMatchRow]=useState<number|null>(null),[matchSearch,setMatchSearch]=useState('');
 const importInput=useRef<HTMLInputElement>(null);
 const proposed=importRows?prepareGraphicImport(importRows,items):[];
 const problemByLine=new Map<number,string>();
 for(const r of importRows||[]){if(r.error)problemByLine.set(r.line,r.error+'; corrige el Excel y vuelve a cargarlo.');else if(!r.match||!items.some(g=>g.id===r.match))problemByLine.set(r.line,r.matchIssue||'Selecciona un gráfico disponible.');}
 for(const row of proposed)if(row.conflict)for(const line of row.lines)problemByLine.set(line,row.issues.join(' '));
 const unresolved=problemByLine.size;
 const visibleImportRows=(importRows||[]).map((r,i)=>({r,i})).filter(({r})=>importFilter==='all'||problemByLine.has(r.line));
 const importReady=!!importRows?.length&&unresolved===0&&proposed.length>0&&proposed.reduce((n,r)=>n+r.lines.length,0)===importRows.length;
 async function readImport(file?:File){
  if(!file)return;setBulkBusy(true);setBulkError('');setBulkMessage('');setImportRows(null);setImportFilter('pending');setMatchRow(null);setMatchSearch('');
  try{if(!/\.xlsx$/i.test(file.name)||file.size>20000000)throw Error('Elige un Excel XLSX de hasta 20 MB.');const {readXlsx}=await import('./quote-import');const rows=await readXlsx(await file.arrayBuffer(),1001,true);const current=await refreshGraphics();const parsed=parseGraphicRows(rows,current.graphics.map(catalogGraphic));if(!parsed.length)throw Error('No se encontraron filas para importar.');setImportRows(parsed);if(parsed.every(r=>r.match&&!r.error)&&!prepareGraphicImport(parsed,current.graphics.map(catalogGraphic)).some(r=>r.conflict))setImportFilter('all');}
  catch(e){setBulkError((e as Error).message);}finally{setBulkBusy(false);}
 }
 async function applyImport(){
  if(!importReady||!importRows)return;
  setBulkBusy(true);setBulkError('');
  try{const result=await api('graphics/import',{method:'PATCH',body:JSON.stringify({sourceLines:importRows.map(r=>r.line),rows:proposed.map(({id,revision,expected,spec,lines})=>({id,revision,expected,spec,lines}))})});setImportRows(null);setBulkMessage(result.changed+' gráficos actualizados. Los demás quedaron intactos.');await refreshGraphics();}
  catch(e){setBulkError((e as Error).message);}finally{setBulkBusy(false);}
 }
 async function resetQuantities(){
  if(!window.confirm('¿Poner TODAS las cantidades a imprimir en 0? Los usuarios no administradores dejarán de ver estos gráficos. No se eliminará ningún archivo.'))return;
  setBulkBusy(true);setBulkError('');setBulkMessage('');
  try{const result=await api('graphics/reset-quantities',{method:'PATCH',body:JSON.stringify({confirm:true})});setImportRows(null);setBulkMessage(result.changed+' registros reiniciados. Todas las cantidades están en 0.');await refreshGraphics();}
  catch(e){setBulkError((e as Error).message);}finally{setBulkBusy(false);}
 }
 const [pdfPreview,setPdfPreview]=useState(false);
 useEffect(()=>{
  if(!selected)return;
  setLink(null);setFileError('');
  const c=new AbortController();
  dialog.current?.showModal();
  const isImage=/\.(jpe?g|png)$/i.test(selected.name);
  if(isImage||pdfPreview&&/\.pdf$/i.test(selected.name)){
   ref.current(isImage?'graphics/preview':'graphics/delivery?preview=1',{
    method:'POST',body:JSON.stringify({id:selected.id,revision:selected.revision,detail:true}),signal:c.signal
   }).then(({url})=>{if(!c.signal.aborted)setLink({url:url||''});})
     .catch(e=>{if(!c.signal.aborted)setFileError(e.message);});
  }
  return()=>c.abort();
 },[selected?.id,selected?.revision,pdfPreview]);
 const [draftReverse,setDraftReverse]=useState(''),[draftDouble,setDraftDouble]=useState(false),[uploadDouble,setUploadDouble]=useState(false);
 function startEdit(g:Graphic,forceDouble=false){
  setEditError('');
  const pair=pairs.find(x=>x.front.id===g.id);
  setDraftReverse(samePdfFaces(g)?g.id:pair?.back.id||'');setDraftDouble(forceDouble||!!pair||samePdfFaces(g));
  setDraft([g.spec?.[0]||faceName(g),g.spec?.[1]||'',g.spec?.[2]?.toString()||'',g.spec?.[3]?.toString()||'',(g.spec?.[4]??0).toString(),(g.spec?.[5]||'').replace(reverseTag,'')]);
 }
 const [draft,setDraft]=useState<string[]|null>(null),[saving,setSaving]=useState(false),[editError,setEditError]=useState(''),[batch,setBatch]=useState(''),[batchBusy,setBatchBusy]=useState(false);
 const creatingFolder=newFolderName!==null;
 const uploadFolders=[...new Set([...realFolders,...items.map(x=>x.folder)])].sort((a,b)=>a.localeCompare(b,'es'));
 useEffect(()=>{if(requestUpload&&canManage){if(!uploadOpen){setUploadOpen(true);setUploadFolder(uploadFolders.includes(folder)?folder:uploadFolders[0]||'');setAssetError('');}onUploadOpened?.();}},[requestUpload,canManage]);
 async function save(e:React.FormEvent){e.preventDefault();if(!selected||!draft)return;setSaving(true);setEditError('');try{
  if(draftDouble&&!(isPdf(selected)&&draftReverse===selected.id)&&!reverseCandidates(selected).some(x=>x.id===draftReverse))throw Error('Selecciona el reverso o ambas caras en el mismo PDF.');
  const pairing=draftDouble?draftReverse:defaultReverse(selected,items)?'none':'';
  const notes=draft[5]+(pairing?'\n[retailhub:reverso='+pairing+']':'');
  if(notes.length>1000)throw Error('Acorta las indicaciones de impresión para guardar el reverso.');
  const {spec,editedAt}=await api('graphics/spec',{method:'PATCH',body:JSON.stringify({id:selected.id,name:draft[0],material:draft[1],width:Number(draft[2]),height:Number(draft[3]),quantity:draft[4]?Number(draft[4]):0,notes})});
  if(!isAdmin&&(spec?.[4]??0)<=0){setItems(list=>list.filter(x=>x.id!==selected.id));setSelected(null);dialog.current?.close();setDraft(null);await refreshGraphics();}else{setItems(list=>list.map(x=>x.id===selected.id?{...x,spec,editedAt,...(isAdmin?{override:spec}:{})}:x));setSelected(x=>x?.id===selected.id?{...x,spec,editedAt,...(isAdmin?{override:spec}:{})}:x);setDraft(null);}
 }catch(e){setEditError((e as Error).message);}finally{setSaving(false);}}
 async function refreshGraphics(){const d=await ref.current('graphics');setItems(d.graphics.map(catalogGraphic).filter((g:Graphic)=>isAdmin||(g.spec?.[4]??0)>0));setLabels(d.labels||{});setRealFolders(d.folders||[]);setFolderDates(d.folderDates||{});return d;}
 async function createUploadFolder(){
  const name=newFolderName?.trim();
  if(!name||!canManage||assetBusy)return;
  setAssetBusy(true);setAssetError('');setAssetMessage('');
  try{
   const {folder:created}=await ref.current('graphics/folders',{method:'POST',body:JSON.stringify({name})});
   if(typeof created!=='string'||!created)throw Error('Dropbox no confirmó la carpeta.');
   setRealFolders(folders=>folders.includes(created)?folders:[...folders,created]);
   setUploadFolder(created);
   setNewFolderName(null);
   setAssetMessage('Carpeta seleccionada: '+created);
  }catch(e){setAssetError((e as Error).message);}finally{setAssetBusy(false);}
 }
 async function uploadGraphic(file:File|null,target?:Graphic){
  if(!file||!canManage||assetBusy)return;setAssetBusy(true);setAssetProgress(0);setAssetError('');setAssetMessage('');
  try{
   if(!/\.(jpe?g|png|psd|pdf)$/i.test(file.name)||!file.size||file.size>500*1024*1024)throw Error('Selecciona un original JPG, PNG, PSD o PDF de hasta 500 MB.');
   const {ticket}=await ref.current('graphics/upload/start',{method:'POST',body:JSON.stringify({filename:file.name,size:file.size,folder:uploadFolder,...(target?{replace_id:target.id,revision:target.revision}:{})})});
   let offset=0;while(offset<file.size){const part=file.slice(offset,offset+4*1024*1024);await ref.current('graphics/upload/chunk',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Upload-Ticket':ticket,'X-Upload-Offset':String(offset)},body:part});offset+=part.size;setAssetProgress(Math.round(offset/file.size*100));}
   const result=await ref.current('graphics/upload/finish',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Upload-Ticket':ticket,'X-Upload-Offset':String(offset)},body:new Uint8Array()});
   if(target){const updated=catalogGraphic({...target,...result.graphic,spec:target.spec,group:target.group});setSelected(updated);setItems(xs=>xs.map(x=>x.id===target.id?updated:x));}
   else{
    const refreshed=await refreshGraphics();
    const created=refreshed.graphics.find((g:Graphic)=>g.id===result.graphic?.id);
    setUploadOpen(false);setUploadFile(null);setUploadDouble(false);
    if(uploadDouble&&created){const graphic=catalogGraphic(created);open(graphic);startEdit(graphic,true);}
   }
   setAssetMessage(target?'Original reemplazado sin comprimir.':'Gráfico subido sin comprimir. Puedes abrirlo para editar sus especificaciones.');
  }catch(e){setAssetError((e as Error).message);}finally{setAssetBusy(false);if(replaceInput.current)replaceInput.current.value='';}
 }
 async function removeGraphic(){
  if(!selected||!canManage||assetBusy)return;const target=selected;setAssetBusy(true);setAssetError('');
  try{await ref.current('graphics/'+encodeURIComponent(target.id),{method:'DELETE',body:JSON.stringify({confirm_filename:target.name,revision:target.revision})});setItems(xs=>xs.filter(x=>x.id!==target.id));setSelected(null);setPendingDelete(false);dialog.current?.close();setAssetMessage('Gráfico eliminado de Dropbox y del portal.');await refreshGraphics();}
  catch(e){setAssetError((e as Error).message);}finally{setAssetBusy(false);}
 }
 async function reviewFolderDelete(target:string){
  if(!isAdmin||assetBusy||batchBusy)return;setAssetBusy(true);setAssetError('');setFolderDelete(null);setFolderConfirm('');setFolderBackup(null);
  try{const preview=await api('graphics/folder',{method:'POST',body:JSON.stringify({folder:target})});setFolderDelete(preview);}
  catch(e){setAssetError((e as Error).message);}finally{setAssetBusy(false);}
 }
 async function deleteFolder(){
  if(!isAdmin||!folderDelete||folderConfirm!==folderDelete.folder||folderBackup===null||assetBusy)return;setAssetBusy(true);setAssetError('');
  try{const result=await api('graphics/folder',{method:'DELETE',body:JSON.stringify({ticket:folderDelete.ticket,confirm_folder:folderConfirm,backup:folderBackup})});
   if(!result.ok)throw Error('No se confirmó la eliminación.');
   const removed=folderDelete.folder;setFolderDelete(null);setFolderConfirm('');setFolderBackup(null);setItems(xs=>xs.filter(x=>x.folder!==removed&&!x.folder.startsWith(removed+'/')));setRealFolders(xs=>xs.filter(g=>g!==removed&&!g.startsWith(removed+'/')));if(folder===removed||folder.startsWith(removed+'/'))setFolder('');
   setAssetMessage(result.backup_path?'Carpeta retirada del catálogo y resguardada en Dropbox: '+result.backup_path:'Carpeta eliminada de Dropbox y del portal sin respaldo.');await refreshGraphics();
  }catch(e){setAssetError((e as Error).message);}finally{setAssetBusy(false);}
 }
 async function countDownload({id,revision}:Graphic){
  try{
   const {downloads}=await api('graphics/download',{method:'POST',body:JSON.stringify({id,revision})});
   const update=(g:Graphic)=>g.id===id&&g.revision===revision?{...g,downloads:Math.max(g.downloads??0,downloads)}:g;
   setItems(items=>items.map(update));setSelected(item=>item&&update(item));
  }catch{
   setDownloadNotice('El archivo se descargó, pero no se pudo registrar en el contador.');
  }
 }
 async function originalResponse(x:Graphic,enabledOnly=false){
  const {url}=await api('graphics/delivery',{method:'POST',body:JSON.stringify({id:x.id,revision:x.revision,enabledOnly})});
  return fetchDropboxFile(url);
 }
 const [downloading,setDownloading]=useState(false);
 async function downloadOriginal(x:Graphic){
  if(!canDownload||downloading)return;
  setDownloadNotice('');setDownloading(true);
  try{
   saveDropboxFile(await (await originalResponse(x)).blob(),x.name);
   await countDownload(x);
  }catch(e){setDownloadNotice((e as Error).message);}
  finally{setDownloading(false);}
 }
 const [downloadNotice,setDownloadNotice]=useState('');
 const [quoteExportBusy,setQuoteExportBusy]=useState(false),[quoteExportNotice,setQuoteExportNotice]=useState(''),[quoteExportError,setQuoteExportError]=useState('');
 async function exportPrintQuote(){
  if(!canDownload||quoteExportBusy||loading||bulkBusy||assetBusy||batchBusy)return;
  setQuoteExportBusy(true);setQuoteExportNotice('');setQuoteExportError('');
  try{
   const current=await refreshGraphics(),all:Graphic[]=current.graphics.map(catalogGraphic).filter((x:Graphic)=>isAdmin||(x.spec?.[4]??0)>0);
   const quantity=(x:Graphic)=>(Object.hasOwn(x,'override')?x.override:x.spec)?.[4]??0;
   const files=enabledGraphicDownloads(all).sort((a,b)=>groupOf(a).localeCompare(groupOf(b),'es',{numeric:true})||graphicName(a).localeCompare(graphicName(b),'es',{numeric:true}));
   if(!files.length){setQuoteExportNotice('No hay gráficos con cantidad a imprimir mayor a 0.');return;}
   const related=new Map<string,{face:string;name:string}>();
   const byId=new Map(all.map(x=>[x.id,x]));
   for(const front of [...all].sort((a,b)=>Number(!!reverseId(b))-Number(!!reverseId(a)))){
    const reverse=reverseId(front),back=reverse?byId.get(reverse):defaultReverse(front,all);
    if(!back||back.id===front.id||samePdfFaces(front)||samePdfFaces(back)||back.folder!==front.folder||related.has(front.id)||related.has(back.id))continue;
    related.set(front.id,{face:'Frente',name:back.name});related.set(back.id,{face:'Reverso',name:front.name});
   }
   const groupLabel=(x:Graphic)=>Object.hasOwn(current.labels||{},groupOf(x))?current.labels[groupOf(x)]:family(groupOf(x));
   const table=[['Código','Descripción','Familia','Carpeta','Material','Ancho (cm)','Alto (cm)','Cantidad a imprimir','Indicaciones de impresión','Cara de impresión','Archivo original','Archivo de la otra cara',...(isAdmin?['Precio unitario registrado (MXN, sin IVA)']:[]),'Precio unitario cotizado (MXN, sin IVA)'],
    ...files.map(x=>{
     const spec=x.spec,match=quotePrintFace(x,related.get(x.id)),codes=[...new Set(x.name.replace(/\.[^.]+$/,'').match(/(?<!\d)\d{5,6}(?!\d)/g)||[])];
     return [spec?.[7]||(codes.length===1?codes[0]:''),spec?.[0]||graphicName(x),groupLabel(x),x.folder,spec?.[1]||'',spec?.[2]==null?'':String(spec[2]),spec?.[3]==null?'':String(spec[3]),String(quantity(x)),printNotes(x),match.face,x.name,match.name,...(isAdmin?[x.unitPrice&&Number.isFinite(x.unitPrice.amount)?String(x.unitPrice.amount):'']:[]),''];
    })];
   const {tabularWorkbook}=await import('./activity-model');
   const book=tabularWorkbook(table,'Gráficos a cotizar',[18,48,32,48,34,15,15,22,58,14,52,52,...(isAdmin?[34]:[]),34],[5,6,7,12,...(isAdmin?[13]:[])]);
   saveDropboxFile(new Blob([book.buffer as ArrayBuffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'Gráficos a cotizar - '+graphicDay.format(new Date())+'.xlsx');
   setQuoteExportNotice('Excel exportado: '+files.length+' gráficos · '+files.reduce((n,x)=>n+quantity(x),0)+' unidades registradas.');
  }catch(e){setQuoteExportError('No se pudo exportar la cotización. '+(e as Error).message);}finally{setQuoteExportBusy(false);}
 }

 async function downloadGraphics(group?:string,label?:string){
  if(!canDownload||batchBusy||!enabledGraphicDownloads(items,group).length)return;
  let files:Graphic[]=[];
  const picker=(window as any).showDirectoryPicker;if(!picker){setBatch('Abre este portal en Chrome o Edge de escritorio para descargar los originales a una carpeta.');return;}
  setDownloadNotice('');setBatchBusy(true);let done=0;
  try{const root=await picker.call(window,{mode:'readwrite'});
   setBatch('Verificando cantidades a imprimir…');
   const current=await refreshGraphics();files=enabledGraphicDownloads(current.graphics.map(catalogGraphic),group);
   if(!files.length){setBatch('No hay gráficos habilitados para descargar (cantidad a imprimir mayor a 0).');return;}
   const destination=await root.getDirectoryHandle('Retail Hub - '+(label||'Gráficos').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'')+' '+new Date().toISOString().replace(/[:.]/g,'-'),{create:true});
   for(const x of files){
    setBatch('Descargando '+(done+1)+' de '+files.length+'…');
    const response=await originalResponse(x,true);
    if(!response.body)throw Error('Dropbox no devolvió el archivo.');
    let dir=destination;for(const segment of x.folder.split('/').filter(Boolean))dir=await dir.getDirectoryHandle(segment,{create:true});
    const file=await dir.getFileHandle(x.name,{create:true});const stream=await file.createWritable();await response.body.pipeTo(stream);done++;await countDownload(x);
   }
   setBatch(done+' originales descargados.');
  }catch(e){setBatch((e as Error).name==='AbortError'&&!done?'Descarga cancelada.':done+' de '+files.length+' descargados. '+(e as Error).message);}finally{setBatchBusy(false);}
 }
 const [gallery,setGallery]=useState(false);
 const [folderSort,setFolderSort]=useState('name');
 const [fromDate,setFromDate]=useState(''),[toDate,setToDate]=useState('');
 const updates=new Map(Object.entries(folderDates));
 for(const item of items){
  const timestamp=latestDate(item.uploadedAt,item.editedAt,item.modifiedAt);
  if(!timestamp)continue;
  const paths=item.folder.split('/');
  const affected=new Set([groupOf(item),...paths.map((_,i)=>paths.slice(0,i+1).join('/'))]);
  for(const name of affected)updates.set(name,latestDate(updates.get(name),timestamp)!);
 }
 const groups=[...new Set([...realFolders,...items.flatMap(x=>[x.folder,groupOf(x)])])].sort((a,b)=>a.localeCompare(b,'es'));
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const pairs:{front:Graphic;back:Graphic}[]=[];
 const paired=new Set<string>();
 const byId=new Map(items.map(x=>[x.id,x]));
 for(const front of [...items].sort((a,b)=>Number(!!reverseId(b))-Number(!!reverseId(a)))){
  const id=reverseId(front);
  const back=id?byId.get(id):defaultReverse(front,items);
  if(!back||back.id===front.id||samePdfFaces(front)||samePdfFaces(back)||back.folder!==front.folder||paired.has(front.id)||paired.has(back.id))continue;
  pairs.push({front,back});paired.add(front.id);paired.add(back.id);
 }
 const currentPair=pairs.find(x=>x.front.id===selected?.id||x.back.id===selected?.id);
 const reverseCandidates=(front:Graphic)=>items.filter(x=>x.folder===front.folder&&x.id!==front.id&&!samePdfFaces(x)&&(!paired.has(x.id)||pairs.some(p=>p.front.id===front.id&&p.back.id===x.id)));
 const catalogItems=items.filter(x=>gallery||!pairs.some(p=>p.back.id===x.id));
 const shown=catalogItems.filter(x=>(!folder||groupOf(x)===folder)&&norm([x.name,groupOf(x),groupName(groupOf(x)),x.spec?.[0],x.spec?.[6],x.spec?.[7],pairs.find(p=>p.front.id===x.id)?.back.name].join(' ')).includes(norm(query))).sort((a,b)=>(a.spec?.[2]??Infinity)-(b.spec?.[2]??Infinity)||(a.spec?.[3]??Infinity)-(b.spec?.[3]??Infinity)||graphicName(a).localeCompare(graphicName(b),'es',{numeric:true}));
 const invalidDates=!!fromDate&&!!toDate&&fromDate>toDate;
 const visibleGroups=groups.filter(g=>{
  if(invalidDates||(folder&&g!==folder))return false;
  if(norm(query)&&!norm(g+' '+groupName(g)).includes(norm(query))&&!shown.some(x=>groupOf(x)===g))return false;
  if(!fromDate&&!toDate)return true;
  const stamp=updates.get(g);
  if(!stamp)return false;
  const day=graphicDay.format(new Date(stamp));
  return (!fromDate||day>=fromDate)&&(!toDate||day<=toDate);
 });
 if(folderSort!=='name')visibleGroups.sort((a,b)=>{
  const first=updates.get(a),second=updates.get(b);
  if(!first||!second)return Number(!!second)-Number(!!first);
  return (folderSort==='newest'?-1:1)*(Date.parse(first)-Date.parse(second));
 });
 function measureLabel(x:Graphic){return hasDimensions(x.spec)?`${x.spec![2]} × ${x.spec![3]} cm`:'Sin medidas indicadas';}
 function open(x:Graphic){setPdfPreview(false);setLink(null);setFileError('');setDraft(null);setPendingDelete(false);setAssetError('');setEditError('');setSelected(x);}
 function specs(x:Graphic){return x.spec?<><strong>{hasDimensions(x.spec)?`${x.spec[2]} × ${x.spec[3]} cm`:'Medidas no indicadas en el Excel'}</strong><span> · {x.spec[1].replace(/(\d)\s*ml\b/gi,'$1 mm')}</span></>:<span>Especificaciones por confirmar</span>;}
 return <section className="ex-workspace"><div className="ex-top"><label><Search size={16}/> Buscar gráfico<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nombre, código o familia"/></label><label>Familia<select value={folder} onChange={e=>setFolder(e.target.value)}><option value="">Todas</option>{groups.map(g=><option key={g} value={g}>{groupName(g)}</option>)}</select></label></div>
 <div className="ex-top" role="group" aria-label="Fecha de actualización de las carpetas" style={{flexWrap:'wrap'}}>
  <label>Orden de carpetas<select value={folderSort} onChange={e=>setFolderSort(e.target.value)}>
   <option value="name">Nombre (A–Z)</option><option value="newest">Más recientes primero</option><option value="oldest">Más antiguas primero</option>
  </select></label>
  <label>Desde<input type="date" value={fromDate} max={toDate||undefined} onChange={e=>setFromDate(e.target.value)}/></label>
  <label>Hasta<input type="date" value={toDate} min={fromDate||undefined} onChange={e=>setToDate(e.target.value)}/></label>
  {(fromDate||toDate)&&<button type="button" className="secondary small" onClick={()=>{setFromDate('');setToDate('');}}>Limpiar fechas</button>}
 </div>
 {invalidDates&&<p role="alert">La fecha Desde debe ser anterior o igual a la fecha Hasta.</p>}
 {!(canManage&&uploadOpen)&&<div className="graphics-upload-toolbar">
  {canManage&&<button type="button" className="secondary small" disabled={assetBusy||loading} onClick={()=>{setAssetError('');refreshGraphics().catch(e=>setAssetError(e.message));}}><RefreshCw size={16}/> Actualizar gráficos</button>}
  {isAdmin&&<><input ref={importInput} hidden type="file" accept=".xlsx" onChange={e=>{void readImport(e.target.files?.[0]);e.target.value='';}}/><button type="button" className="secondary small" disabled={bulkBusy||loading||assetBusy} onClick={()=>importInput.current?.click()}><Upload size={16}/> Importar Excel</button><button type="button" className="secondary small" disabled={bulkBusy||loading||assetBusy} onClick={()=>void resetQuantities()}><RefreshCw size={16}/> Reiniciar cantidades a 0</button></>}
  {canDownload&&<button type="button" className="secondary small" disabled={quoteExportBusy||loading||bulkBusy||assetBusy||batchBusy} title="Exporta todos los gráficos con cantidad a imprimir mayor a 0, sin importar los filtros del catálogo" onClick={()=>void exportPrintQuote()}><FileSpreadsheet size={16}/> {quoteExportBusy?'Preparando Excel…':'Exportar para cotizar'}</button>}
  <button type="button" className="secondary small" disabled={!canDownload||batchBusy||assetBusy||!enabledGraphicDownloads(items).length} title="Descarga solo gráficos con cantidad a imprimir mayor a 0, aunque haya filtros activos" onClick={()=>void downloadGraphics()}><Download size={16}/> Descargar todos los habilitados</button>
 </div>}
 {quoteExportNotice&&<p role="status">{quoteExportNotice}</p>}{quoteExportError&&<p className="error-banner" role="alert">{quoteExportError}</p>}
 {bulkMessage&&<p role="status">{bulkMessage}</p>}{bulkError&&<p className="error-banner" role="alert">{bulkError}</p>}
 {isAdmin&&importRows&&<section className="ex-notes" style={{padding:16,margin:'12px 0',borderRadius:12}}>
 <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}><h2>Revisar importación</h2><button className="secondary small" disabled={bulkBusy} onClick={()=>setImportRows(null)}><X size={16}/> Cerrar</button></div>
 <div role="status" style={{padding:12,borderRadius:8,background:unresolved?'#fff1df':'#e2f5e9',color:unresolved?'#8a4600':'#145138',marginBottom:12}}>
 <strong>{unresolved?'Importación bloqueada: revisa '+unresolved+' filas':'Validación completa: todo listo para importar'}</strong>
 <p style={{margin:'5px 0 0'}}>{unresolved?'No se guardará ningún cambio hasta resolver todos los errores. Puedes elegir los archivos faltantes o corregir y volver a cargar el Excel.':'Puedes aplicar todos los cambios en una sola operación. Los gráficos que no estén en el Excel no se modificarán.'}</p>
 </div>
 <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center',marginBottom:12}}>
 <button className={importFilter==='pending'?'primary small':'secondary small'} aria-pressed={importFilter==='pending'} onClick={()=>setImportFilter('pending')}>Por revisar ({unresolved})</button>
 <button className={importFilter==='all'?'primary small':'secondary small'} aria-pressed={importFilter==='all'} onClick={()=>setImportFilter('all')}>Todas ({importRows.length})</button>
 <span style={{fontSize:13}}>{importRows.length-unresolved} filas correctas · {proposed.filter(r=>!r.conflict).length} gráficos válidos</span>
 </div>
 <div style={{maxHeight:440,overflow:'auto'}}><table style={{width:'100%',textAlign:'left',borderCollapse:'collapse'}}><thead style={{position:'sticky',top:0,background:'#f2f6f8',zIndex:1}}><tr><th>Fila / Código</th><th>Descripción / Planograma</th><th>Cantidad</th><th>Gráfico de destino y revisión</th></tr></thead><tbody>{visibleImportRows.map(({r,i})=>{const issue=problemByLine.get(r.line);return <tr key={r.line} style={{background:issue?'#fff8ed':undefined}}><td style={{padding:'10px 6px'}}>{r.line} / {r.code||'—'}</td><td>{r.description}<small style={{display:'block'}}>{r.planogram}</small></td><td>{r.quantity}</td><td style={{padding:'10px 6px',minWidth:230}}>
 <strong style={{display:'block',color:issue?'#9a4e00':'#16734b',fontSize:12}}>{issue?'Requiere revisión':'✓ Correcto'}</strong>
 {issue&&<small style={{display:'block',color:'#8a4600',margin:'4px 0 8px'}}>{issue}</small>}
 {!r.error&&(matchRow===i?<div><input aria-label={'Buscar destino para fila '+r.line} autoFocus placeholder="Buscar por nombre, código o carpeta" value={matchSearch} onChange={e=>setMatchSearch(e.target.value)}/><select aria-label={'Gráfico de fila '+r.line} disabled={bulkBusy} value={r.match} onChange={e=>{setImportRows(rs=>rs?.map((x,j)=>i===j?{...x,match:e.target.value}:x)||null);setMatchRow(null);}}><option value="">Selecciona un gráfico</option>{items.filter(g=>g.id===r.match||[g.name,g.folder,g.spec?.[0],g.spec?.[7]].join(' ').toLowerCase().includes(matchSearch.toLowerCase())).map(g=><option key={g.id} value={g.id}>{g.folder} / {g.name}</option>)}</select><button className="secondary small" onClick={()=>setMatchRow(null)}>Cancelar</button></div>:<button className="secondary small" disabled={bulkBusy} onClick={()=>{setMatchRow(i);setMatchSearch('');}}>{r.match?(items.find(g=>g.id===r.match)?.name||'Cambiar destino'):'Elegir gráfico'}</button>)}
 </td></tr>;})}</tbody></table>{!visibleImportRows.length&&<p>No hay filas pendientes de revisión.</p>}</div>
 {importReady&&<details><summary>Ver cambios propuestos ({proposed.length})</summary><div style={{maxHeight:240,overflow:'auto'}}><table style={{width:'100%',textAlign:'left'}}><thead><tr><th>Destino</th><th>Descripción final</th><th>Anterior → nueva</th><th>Planograma</th></tr></thead><tbody>{proposed.map(r=><tr key={r.id}><td>{r.folder}/{r.name}</td><td>{r.spec[0]}</td><td>{r.previous} → {r.spec[4]}</td><td>{r.spec[6]}</td></tr>)}</tbody></table></div></details>}
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:14}}><button className="secondary" disabled={bulkBusy} onClick={()=>importInput.current?.click()}>Cargar Excel corregido</button><button className="primary" disabled={bulkBusy||!importReady} onClick={()=>void applyImport()}>{unresolved?'Resuelve las '+unresolved+' filas pendientes':'Aplicar cambios a '+proposed.length+' gráficos'}</button></div>
 </section>}
 {assetMessage&&<p role="status">{assetMessage}</p>}
 {assetError&&!selected&&<p className="error-banner" role="alert">{assetError}</p>}
 {canManage&&uploadOpen&&<form aria-label="Subir nuevo gráfico" className="ex-notes graphics-upload-form" onSubmit={e=>{
  e.preventDefault();
  if(creatingFolder)void createUploadFolder();
  else void uploadGraphic(uploadFile);
 }}>
  <h2>Subir original</h2>
  <label>Carpeta<select required disabled={assetBusy} value={creatingFolder?createFolderOption:uploadFolder} onChange={e=>{
   setAssetError('');
   if(e.target.value===createFolderOption)setNewFolderName('');
   else{setNewFolderName(null);setUploadFolder(e.target.value);}
  }}>
   <option value="">Selecciona una carpeta</option>
   {uploadFolders.map(g=><option key={g} value={g}>{groupName(g)}</option>)}
   <option value={createFolderOption} disabled={loading}>+ Crear carpeta nueva…</option>
  </select></label>
  {creatingFolder&&<label>Nombre de la carpeta<input autoFocus maxLength={100} value={newFolderName??''} disabled={assetBusy} onChange={e=>setNewFolderName(e.target.value)}/></label>}
  <div className="graphics-upload-fields" hidden={creatingFolder}>
   <label>Archivo original<input type="file" required={!creatingFolder} disabled={assetBusy||creatingFolder} aria-describedby="graphics-upload-limits" accept=".jpg,.jpeg,.png,.psd,.pdf" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></label>
   <p id="graphics-upload-limits">JPG, PNG, PSD o PDF · hasta 500 MB</p>
   <label className="graphics-upload-check">
    <input type="checkbox" checked={uploadDouble} disabled={assetBusy||creatingFolder} aria-describedby={uploadDouble?'graphics-upload-reverse-help':undefined} onChange={e=>setUploadDouble(e.target.checked)}/>
    Gráfico de doble cara
   </label>
   {uploadDouble&&<p id="graphics-upload-reverse-help">Después de subir el original, indica si ambas caras están en el mismo PDF o si el reverso es otro archivo de la carpeta.</p>}
  </div>
  <div className="graphics-upload-actions">
   <button className="primary" disabled={assetBusy||(creatingFolder?!newFolderName?.trim():!uploadFile||!uploadFolder)}>
    {creatingFolder?(assetBusy?'Creando…':'Crear carpeta'):(assetBusy?'Subiendo '+assetProgress+'%':'Subir original')}
   </button>
   <button type="button" className="text-link" disabled={assetBusy} onClick={()=>{
    setAssetError('');
    if(creatingFolder){setNewFolderName(null);return;}
    setUploadOpen(false);setUploadFile(null);setUploadDouble(false);
   }}>Cancelar</button>
  </div>
 </form>}
 {batch&&<p role="status">{batch}</p>}{downloadNotice&&<p role="status">{downloadNotice}</p>}
 {isAdmin&&folderDelete&&<section ref={folderDeletePanel} className="ex-notes" aria-label="Confirmar eliminación de carpeta"><h2>Eliminar carpeta</h2><p>Carpeta en Dropbox: <strong>{folderDelete.folder}</strong></p><p>Se retirarán la carpeta y todo su contenido del catálogo: <strong>{folderDelete.files} archivos y {folderDelete.folders} subcarpetas</strong>, incluidos archivos que no se previsualizan en el portal.</p><fieldset disabled={assetBusy}><legend>¿Quieres resguardar la carpeta antes de eliminarla del catálogo?</legend><label><input type="radio" name="folder-backup" checked={folderBackup===true} onChange={()=>setFolderBackup(true)}/> Sí, resguardar en RespaldoGraficos</label><label><input type="radio" name="folder-backup" checked={folderBackup===false} onChange={()=>setFolderBackup(false)}/> No, eliminar sin respaldo</label></fieldset><p>{folderBackup===true?'La carpeta completa se moverá a RespaldoGraficos, fuera de Gráficos, con fecha y nombre únicos. Si el resguardo falla, no se eliminará.':folderBackup===false?'La carpeta y su contenido se eliminarán de Dropbox sin crear respaldo.':'Elige una opción para continuar.'}</p><label>Escribe el nombre completo de la carpeta para confirmar<input value={folderConfirm} disabled={assetBusy} onChange={e=>setFolderConfirm(e.target.value)}/></label><button className="primary" disabled={assetBusy||folderBackup===null||folderConfirm!==folderDelete.folder} onClick={()=>void deleteFolder()}><Trash2 size={16}/> {folderBackup===true?'Resguardar y retirar del catálogo':'Confirmar eliminación'}</button><button className="secondary" disabled={assetBusy} onClick={()=>{setFolderDelete(null);setFolderConfirm('');setFolderBackup(null);}}>Cancelar</button></section>}
 {groupError&&<p role="alert">{groupError}</p>}
 {loading?<p role="status">Cargando gráficos…</p>:error?<p className="error-banner" role="alert">{error}</p>:<p>{shown.length} gráficos</p>}
 <div className="graphics-view-controls" aria-label="Vista de gráficos"><button className={gallery?'secondary':'primary'} aria-pressed={!gallery} onClick={()=>setGallery(false)}><List size={17}/> Lista por medidas</button><button className={gallery?'primary':'secondary'} aria-pressed={gallery} onClick={()=>setGallery(true)}><LayoutGrid size={17}/> Vista conjunta</button><span>Orden: ancho y después alto, de menor a mayor.</span></div>
 {gallery&&<p>Vista de revisión: imágenes y primera página de cada PDF. Haz clic para ampliar y consultar la ficha completa. Respeta la familia y la búsqueda seleccionadas.</p>}
 {!loading&&!error&&!invalidDates&&!visibleGroups.length&&<p>{!isAdmin&&!items.length?'No hay gráficos con cantidad a imprimir asignada.':'No hay familias ni gráficos que coincidan con la búsqueda.'}</p>}
 {visibleGroups.map(g=>{const entries=shown.filter(x=>groupOf(x)===g),measures=[...new Set(entries.map(measureLabel))];
  const updated=updates.get(g);
  return <section key={g} className="ex-notes"><h2>{groupName(g)} <small>({entries.length})</small>{updated&&<> <small>· Última actualización {graphicDate.format(new Date(updated))}</small></>}</h2><button className="secondary" disabled={!canDownload||batchBusy||assetBusy||!enabledGraphicDownloads(items,g).length} title="Descarga solo los gráficos habilitados de esta familia" aria-label={"Descargar familia "+groupName(g)} onClick={()=>void downloadGraphics(g,groupName(g))}><Download size={17}/> Descargar familia</button>{canManage&&<button className="secondary" disabled={groupBusy||assetBusy} onClick={()=>changeGroup(g)}>Renombrar familia</button>}{isAdmin&&realFolders.includes(g)&&<button className="secondary" disabled={assetBusy||batchBusy} onClick={()=>void reviewFolderDelete(g)}><Trash2 size={16}/> Eliminar carpeta</button>}{!entries.length&&<p>{!catalogItems.some(x=>groupOf(x)===g)?'Sin gráficos por ahora.':'No hay gráficos que coincidan en esta familia.'}</p>}{measures.map(measure=><div key={measure} className="graphics-measure-group"><h3>{measure}</h3><div className={gallery?'graphics-gallery-grid':'graphics-list-grid'}>{entries.filter(x=>measureLabel(x)===measure).map(x=><div key={x.id} style={{display:'flex',flexDirection:'column',gap:6}}><button style={{width:'100%',flex:1}} className="secondary graphic-catalog-card" onClick={()=>open(x)}>{gallery?<GraphicThumbnail id={x.id} revision={x.revision} name={x.name} api={api}/>:<Image size={22}/>}<strong>{catalogKey(x.folder)==='inf-abierto-cerrado'?'Abierto / Cerrado · dos caras':x.spec?.[0]||graphicName(x)}</strong>{x.spec?.[7]&&<small>Código: {x.spec[7]}</small>}{x.spec?.[6]&&<small>{x.spec[6]}</small>}<span>{specs(x)}</span>{samePdfFaces(x)&&<small>Doble cara · mismo PDF</small>}<PrintQuantity quantity={x.spec?.[4]}/>{isAdmin&&<small>{x.unitPrice?'Precio unitario: '+priceMXN.format(x.unitPrice.amount):'Sin precio asignado'}</small>}</button>{canManage&&<button className="secondary" disabled={assetBusy||batchBusy||!x.revision} aria-label={"Eliminar gráfico "+graphicName(x)} onClick={()=>{open(x);setPendingDelete(true);}}><Trash2 size={15}/> Eliminar gráfico</button>}</div>)}</div></div>)}</section>;})}
 <dialog ref={dialog} onCancel={e=>{if(assetBusy)e.preventDefault();}} onClose={()=>{setSelected(null);setLink(null);}} style={{width:'min(1080px,94vw)',maxHeight:'92vh',border:'1px solid #cbdbe3',borderRadius:14,padding:0}}>{selected&&<article>
 <header style={{background:'#173952',color:'white',padding:'18px 24px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:12}}><div><small style={{letterSpacing:2}}>GUÍA DE IMPRESIÓN</small><h2 style={{margin:'4px 0 0',color:'inherit',textTransform:'uppercase'}}>{groupName(groupOf(selected))}</h2></div><button className="secondary" aria-label="Cerrar" disabled={assetBusy} onClick={()=>dialog.current?.close()}><X size={18}/></button></header>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,300px),1fr))',gap:24,padding:24}}>
 <figure style={{margin:0,textAlign:'center',minWidth:0}}>{currentPair&&<div aria-label="Caras del gráfico">{[currentPair.front,currentPair.back].map((x,i)=><button key={x.id} className="secondary" aria-pressed={selected.id===x.id} onClick={()=>open(x)}>{i===0?'Frente':'Reverso'} · {faceName(x)}</button>)}</div>}{hasDimensions(selected.spec)&&<p><strong>↔ {selected.spec[2]} cm de ancho</strong></p>}
 {fileError?<p role="alert">{fileError}</p>:/\.(jpe?g|png)$/i.test(selected.name)?(link?.url
  ?<img alt={graphicName(selected)} src={link.url} referrerPolicy="no-referrer" onError={()=>setFileError('Vista previa no disponible.')} style={{display:'block',maxWidth:'100%',maxHeight:'56vh',margin:'auto',objectFit:'contain'}}/>
  :<p role="status">{link?'Vista previa no disponible. Puedes descargar el original.':'Cargando miniatura…'}</p>)
  :/\.pdf$/i.test(selected.name)?(link?.url?<Suspense fallback={<p role="status">Preparando vista previa…</p>}><GraphicPdfPreview key={selected.id+':'+(selected.revision||'')} url={link.url} name={graphicName(selected)}/></Suspense>
  :pdfPreview?<p role="status">Preparando vista previa…</p>:<button className="secondary" onClick={()=>setPdfPreview(true)}>Ver PDF</button>)
  :<p>Este formato se consulta descargando el original.</p>}
 {hasDimensions(selected.spec)&&<p><strong>↕ {selected.spec[3]} cm de alto</strong></p>}</figure>
 <section style={{background:'#f2f6f8',borderRadius:10,padding:20}}><small>FICHA DEL GRÁFICO</small>{canManage&&<div style={{display:'flex',gap:10,flexWrap:'wrap',margin:'14px 0'}}><input ref={replaceInput} hidden type="file" accept=".jpg,.jpeg,.png,.psd,.pdf" onChange={e=>void uploadGraphic(e.target.files?.[0]||null,selected)}/><button className="secondary" disabled={assetBusy||!selected.revision} onClick={()=>{setPendingDelete(false);replaceInput.current?.click();}}><Upload size={16}/> Reemplazar original</button><button className="secondary" disabled={assetBusy||!selected.revision} onClick={()=>{setAssetError('');setPendingDelete(true);}}><Trash2 size={16}/> Eliminar gráfico</button></div>}{assetBusy&&<p role="status">Procesando archivo… {assetProgress}%</p>}{assetError&&<p role="alert">{assetError}</p>}{canManage&&pendingDelete&&<div className="soft-note" style={{display:'block'}}><p>Se eliminará <strong>{selected.name}</strong> del portal y de Dropbox.</p><button className="primary" disabled={assetBusy} onClick={()=>void removeGraphic()}>Confirmar eliminación</button><button className="secondary" disabled={assetBusy} onClick={()=>setPendingDelete(false)}>Cancelar</button></div>}<h3>{selected.spec?.[0]||(currentPair&&catalogKey(selected.folder)==='inf-despedida'?'Bienvenida / Despedida':graphicName(selected))}</h3>{canManage&&<label>Familia<select disabled={groupBusy||assetBusy} value={groupOf(selected)} onChange={e=>changeGroup(e.target.value,selected.id)}>{groups.map(g=><option key={g} value={g}>{groupName(g)}</option>)}</select></label>}{groupError&&<p role="alert">{groupError}</p>}{canManage&&(draft?<form onSubmit={save}>{['Nombre','Material','Ancho (cm)','Alto (cm)','Cantidad a imprimir','Indicaciones de impresión'].map((label,i)=><label key={label}>{label}<input required={i<4} maxLength={i===5?1000:160} type={i>=2&&i<=4?'number':'text'} step={i===4?'1':i>=2&&i<=3?'any':undefined} min={i===4?0:undefined} value={draft[i]??''} onChange={e=>{const value=e.target.value;setDraft(d=>{if(!d)return d;const next=[...d];next[i]=value;return next;});}}/></label>)}{currentPair?.back.id!==selected.id&&<><label><input type="checkbox" checked={draftDouble} onChange={e=>setDraftDouble(e.target.checked)}/> Doble cara</label>{draftDouble&&<label>Ubicación del reverso<select required value={draftReverse} onChange={e=>setDraftReverse(e.target.value)}><option value="">Selecciona el reverso</option>{isPdf(selected)&&<option value={selected.id}>Ambas caras en este mismo PDF</option>}{reverseCandidates(selected).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>{draftReverse===selected.id&&isPdf(selected)&&<small>Usa esta opción si el PDF original ya contiene el frente y el reverso.</small>}</label>}</>}{editError&&<p role="alert">{editError}</p>}<button className="primary" disabled={saving||assetBusy}>Guardar especificaciones</button><button type="button" className="secondary" disabled={saving||assetBusy} onClick={()=>setDraft(null)}>Cancelar</button></form>:<button className="secondary" onClick={()=>startEdit(selected)}>Editar especificaciones</button>)}{selected.spec?<dl><dt>Medida final (ancho × alto)</dt><dd><strong>{hasDimensions(selected.spec)?`${selected.spec[2]} × ${selected.spec[3]} cm`:'No indicada en el Excel'}</strong></dd>{selected.spec[7]&&<><dt>Código</dt><dd>{selected.spec[7]}</dd></>}{selected.spec[6]&&<><dt>Planograma</dt><dd>{selected.spec[6]}</dd></>}{samePdfFaces(selected)&&<><dt>Cara de impresión</dt><dd>Ambas caras en el mismo PDF</dd></>}<dt>Material de fabricación</dt><dd>{selected.spec[1].replace(/(\d)\s*ml\b/gi,'$1 mm')}</dd>{printNotes(selected)&&<><dt>Indicaciones de impresión</dt><dd>{printNotes(selected)}</dd></>}</dl>:<p>Especificaciones por confirmar</p>}<dl><dt>Descargas registradas</dt><dd>{selected.downloads??'—'}</dd>
 <dt>Subido</dt><dd>{selected.uploadedAt?graphicDate.format(new Date(selected.uploadedAt)):'Sin fecha registrada'}</dd>
 <dt>Última actualización</dt><dd>{latestDate(selected.editedAt,selected.modifiedAt,selected.uploadedAt)?graphicDate.format(new Date(latestDate(selected.editedAt,selected.modifiedAt,selected.uploadedAt)!)):'Sin fecha registrada'}</dd></dl>
 {downloadNotice&&<p role="status">{downloadNotice}</p>}
 {isAdmin&&<UnitPriceEditor key={selected.id} graphic={selected} api={api} onSaved={unitPrice=>{setItems(list=>list.map(x=>x.id===selected.id?{...x,unitPrice}:x));setSelected(x=>x?.id===selected.id?{...x,unitPrice}:x);}}/>}<div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:10}}><PrintQuantity quantity={selected.spec?.[4]}/>
 <button className="primary" disabled={!canDownload||downloading} onClick={()=>void downloadOriginal(selected)}><Download size={17}/> {downloading?'Descargando…':'Descargar original'}</button></div></section>
 </div></article>}</dialog>
 </section>;
}


