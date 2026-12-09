import {RealtimeClient} from '@supabase/realtime-js';

type Request=(path:string,init?:RequestInit)=>Promise<any>;
const publicKey="sb_publishable_m38cFRtH8M_lyTWKxC3OBA_YUyBgeEm";
const topic='rh:provider-documents:signal';
function session(){try{return JSON.parse(sessionStorage.getItem('rh_session')||'null');}catch{return null;}}
function claims(token:string){try{return JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));}catch{return {};}}
export function watchProviderDocuments(api:Request,onChange:()=>void,onStatus:(connected:boolean)=>void){
 let stopped=false,checkedGrant=false;
 const endpoint=new URL((window as any).RH_CONFIG.apiBase);
 const client=new RealtimeClient('wss://'+endpoint.host+'/realtime/v1',{params:{apikey:publicKey},accessToken:async()=>{
  let token=session()?.access_token;if(!token||stopped)return null;
  const c=claims(token),m=c.app_metadata||{};
  const needsGrantRefresh=!checkedGrant&&!(m.role==='admin'||['view','edit'].includes(m.provider_document_permission));
  checkedGrant=true;
  if(!c.exp||c.exp*1000-Date.now()<90000||needsGrantRefresh){
   token=(await api('refresh')).session?.access_token||session()?.access_token;
  }
  return stopped?null:token||null;
 }});
 const channel=client.channel(topic);
 channel.on('postgres_changes',{event:'UPDATE',schema:'public',table:'rh_provider_document_signal'},()=>{if(!stopped)onChange();}).subscribe(status=>{
  if(stopped)return;
  onStatus(status==='SUBSCRIBED');
  if(status==='SUBSCRIBED')onChange();
 });
 return ()=>{stopped=true;void client.removeChannel(channel).finally(()=>client.disconnect());};
}

