export type MountEvent={kind:'submitted'|'approved'|'adjust'|'reopened'|'evidence_added';at:string;by:string;userId:string;note:string;photos?:string[];adminOverride?:true};
export type MountStep=MountEvent[];
export const MOUNT_WORKFLOW='evidence-v1';
export const EVIDENCE_STAGES=['Armado','Planogramado','Etiquetado'];
export const EVIDENCE_LABELS=['Sin avance','Armado validado','Planogramado validado','Etiquetado validado'];
export function stepStatus(events:MountStep=[]):Exclude<MountEvent['kind'],'evidence_added'>|'pending'{for(let i=events.length-1;i>=0;i--){const kind=events[i].kind;if(kind!=='evidence_added')return kind;}return 'pending';}
export function approvedStage(steps:MountStep[]=[]):0|1|2|3{let n=0;while(n<3&&stepStatus(steps[n])==='approved')n++;return n as 0|1|2|3;}
export function stagePhotos(events:MountStep=[]){let photos:string[]=[];for(const e of events){if(e.kind==='submitted')photos=[...(e.photos||[])];else if(e.kind==='evidence_added')photos.push(...(e.photos||[]));}return photos;}
export type MountZone={id:string;number:string;family:string;x:number;y:number;w:number;h:number;stage:0|1|2|3;note:string;steps?:MountStep[]};
export type MountData={name:string;image:string;original:string;zones:MountZone[];workflow?:typeof MOUNT_WORKFLOW};
export type MountRecord={id:string;revision:string;updatedAt:string;data:MountData};
export const MOUNT_STAGES=['Sin avance','Accesorios colocados','Producto colocado','Precios colocados'];
export const MOUNT_COLORS=['#64748b','#eab308','#16a34a','#2563eb'];
export function validateMount(value:unknown):MountData{
 const v=value as MountData,fail=()=>{throw Error('Revisa el nombre, el plano y las zonas de las góndolas.');};
 const text=(s:unknown,max:number)=>typeof s==='string'&&s.length<=max;
 const asset=(s:unknown)=>typeof s==='string'&&(/^[a-f0-9-]{36}\.(?:jpg|png|webp|pdf)$/.test(s)||s==='');
 if(!v||!text(v.name,120)||!v.name.trim()||!asset(v.image)||!v.image||!/\.(jpg|png|webp)$/.test(v.image)||!asset(v.original)||!Array.isArray(v.zones)||v.zones.length>1000)fail();
 const ids=new Set(),numbers=new Set();
 const zones=v.zones.map(z=>{if(!z||!text(z.id,60)||!/^[a-zA-Z0-9-]+$/.test(z.id)||ids.has(z.id)||!text(z.number,30)||!z.number.trim()||numbers.has(z.number.trim().toLowerCase())||!text(z.family,120)||!text(z.note,1500)||![0,1,2,3].includes(z.stage)||![z.x,z.y,z.w,z.h].every(n=>typeof n==='number'&&Number.isFinite(n))||z.x<0||z.y<0||z.w<.002||z.h<.002||z.x+z.w>1.000001||z.y+z.h>1.000001)fail();ids.add(z.id);numbers.add(z.number.trim().toLowerCase());return {id:z.id,number:z.number.trim(),family:z.family.trim(),note:z.note,stage:z.stage,x:z.x,y:z.y,w:z.w,h:z.h};});
 if(v.workflow!==undefined&&v.workflow!==MOUNT_WORKFLOW)fail();
 if(v.workflow===MOUNT_WORKFLOW){
  for(let i=0;i<zones.length;i++){
   const raw=v.zones[i].steps??[[],[],[]];if(!Array.isArray(raw)||raw.length!==3)fail();
   const steps=raw.map(events=>{if(!Array.isArray(events)||events.length>500)fail();return events.map(e=>{if(!e||!['submitted','approved','adjust','reopened','evidence_added'].includes(e.kind)||!text(e.at,40)||!text(e.by,100)||!text(e.userId,60)||!text(e.note,1500))fail();if((e.kind==='submitted'||e.kind==='evidence_added')&&(!Array.isArray(e.photos)||e.photos.length<1||e.photos.length>3||new Set(e.photos).size!==e.photos.length||!e.photos.every(x=>/^[a-f0-9-]{36}\.jpg$/.test(x))))fail();return {kind:e.kind,at:e.at,by:e.by,userId:e.userId,note:e.note,...((e.kind==='submitted'||e.kind==='evidence_added')?{photos:e.photos}: {}),...(e.kind==='approved'&&e.adminOverride===true?{adminOverride:true as const}:{})};});});
   Object.assign(zones[i],{steps,stage:approvedStage(steps)});
  }
 }
 return {name:v.name.trim(),image:v.image,original:v.original,zones,...(v.workflow===MOUNT_WORKFLOW?{workflow:MOUNT_WORKFLOW}: {})};
}
export function mountStage(checked:boolean,index:1|2|3,current:0|1|2|3):0|1|2|3{return (checked?index:Math.min(current,index-1)) as 0|1|2|3;}
