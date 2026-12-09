// Mexico City calendar day; no periodic network checks.
const zone='America/Mexico_City';
const format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
export const mexicanDay=(now=Date.now())=>format.format(new Date(now));
export const midnightExempt=(username:string)=>['victor','itzel'].includes(username.toLowerCase());
export const midnightExpired=(day:string,now=Date.now())=>day<mexicanDay(now);
export function watchMidnight(day:string,close:()=>void){
 let stopped=false,timer:number|undefined;
 const check=()=>{
  if(stopped)return;
  if(midnightExpired(day)){stopped=true;close();return;}
  window.clearTimeout(timer);
  const now=Date.now(),tomorrow=new Date(mexicanDay(now)+'T00:00:00-06:00').getTime()+86400000;
  timer=window.setTimeout(check,Math.max(1,tomorrow-now));
 };
 window.addEventListener('focus',check);window.addEventListener('online',check);document.addEventListener('visibilitychange',check);
 check();return()=>{stopped=true;window.clearTimeout(timer);window.removeEventListener('focus',check);window.removeEventListener('online',check);document.removeEventListener('visibilitychange',check);};
}
