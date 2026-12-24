// Only saved, positive print quantities enable an original for bulk download.
type DownloadGraphic={folder:string;group?:string;spec?:readonly unknown[]|null;override?:readonly unknown[]|null};
export function graphicDownloadEnabled(g:DownloadGraphic){
 const q=(Object.hasOwn(g,'override')?g.override:g.spec)?.[4];
 return typeof q==='number'&&Number.isSafeInteger(q)&&q>0;
}
export function enabledGraphicDownloads<T extends DownloadGraphic>(items:readonly T[],group?:string):T[]{
 return items.filter(g=>graphicDownloadEnabled(g)&&(group===undefined||(g.group??g.folder)===group));
}
