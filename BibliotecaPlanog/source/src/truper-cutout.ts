export function removeWhiteBackground({data,width,height}:ImageData){
 const size=width*height;
 const queue=new Uint32Array(size);
 const background=new Uint8Array(size);
 let end=0;
 function visit(index:number){
  if(background[index])return;
  const offset=index*4;
  const r=data[offset],g=data[offset+1],b=data[offset+2];
  if(data[offset+3]===0||(Math.min(r,g,b)>=251&&Math.max(r,g,b)-Math.min(r,g,b)<=5)){
   background[index]=1;
   queue[end++]=index;
  }
 }
 for(let x=0;x<width;x++){visit(x);visit((height-1)*width+x);}
 for(let y=1;y<height-1;y++){visit(y*width);visit(y*width+width-1);}
 for(let start=0;start<end;start++){
  const index=queue[start],x=index%width;
  if(x>0)visit(index-1);
  if(x<width-1)visit(index+1);
  if(index>=width)visit(index-width);
  if(index<size-width)visit(index+width);
 }
 if(end===size)throw Error('No se encontró un producto en la foto.');
 if(end===0&&!data.some((value,index)=>index%4===3&&value===0))throw Error('No se pudo separar el fondo claro de esta foto. Revisa la imagen original.');

 // Enclosed openings have the same nearly flat white as the outer background.
 // Keep small light regions such as lettering, labels and reflections.
 const checked=new Uint8Array(size);
 for(let seed=0;seed<size;seed++){
  let count=0,minX=width,maxX=0,minY=height,maxY=0;
  function visitOpening(index:number){
   if(checked[index]||background[index])return;
   checked[index]=1;
   const offset=index*4;
   const low=Math.min(data[offset],data[offset+1],data[offset+2]);
   const high=Math.max(data[offset],data[offset+1],data[offset+2]);
   if(!data[offset+3]||low<251||high-low>5)return;
   queue[count++]=index;
   const x=index%width,y=Math.floor(index/width);
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);
   minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  visitOpening(seed);
  for(let start=0;start<count;start++){
   const index=queue[start],x=index%width;
   if(x>0)visitOpening(index-1);
   if(x<width-1)visitOpening(index+1);
   if(index>=width)visitOpening(index-width);
   if(index<size-width)visitOpening(index+width);
  }
  const minSpan=Math.max(4,Math.round(Math.min(width,height)*.0025));
  if(count>=Math.max(24,size*.000022)&&maxX-minX>=minSpan&&maxY-minY>=minSpan){
   for(let i=0;i<count;i++)background[queue[i]]=1;
  }
 }
 softenWhiteFringe(data,width,height,background);
 removeBrightSpecks(data,width,height,checked);
 removeSeparatedCaptions(data,width,height,queue,checked);
 antialiasCutout(data,width,height,checked);
}

function antialiasCutout(data:Uint8ClampedArray,width:number,height:number,coverage:Uint8Array){
 for(let i=0;i<coverage.length;i++)coverage[i]=data[i*4+3];
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const index=y*width+x,offset=index*4,alpha=coverage[index];
  if(alpha===coverage[index-1]&&alpha===coverage[index+1]&&
     alpha===coverage[index-width]&&alpha===coverage[index+width]&&
     alpha===coverage[index-width-1]&&alpha===coverage[index-width+1]&&
     alpha===coverage[index+width-1]&&alpha===coverage[index+width+1])continue;
  let sum=0,red=0,green=0,blue=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const neighbor=index+dy*width+dx,weight=(2-Math.abs(dx))*(2-Math.abs(dy))*coverage[neighbor];
   sum+=weight;
   red+=weight*data[neighbor*4];green+=weight*data[neighbor*4+1];blue+=weight*data[neighbor*4+2];
  }
  if(!alpha&&sum>=256){
   // Transparent input pixels retain the white matte in their RGB channels.
   // Extend nearby product colors into the new, partially covered pixel.
   data[offset]=red/sum;data[offset+1]=green/sum;data[offset+2]=blue/sum;
  }
  data[offset+3]=sum>=256?Math.round(sum/16):0;
 }
}

function removeBrightSpecks(data:Uint8ClampedArray,width:number,height:number,solid:Uint8Array){
 solid.fill(0);
 // Find covered 3 × 3 neighborhoods before changing any edge pixels.
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const center=y*width+x;
  let covered=true;
  for(let dy=-1;dy<=1&&covered;dy++)for(let dx=-1;dx<=1;dx++){
   if(data[(center+dy*width+dx)*4+3]<158){covered=false;break;}
  }
  if(covered)solid[center]=1;
 }
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const index=y*width+x,offset=index*4;
  const low=Math.min(data[offset],data[offset+1],data[offset+2]);
  if(!data[offset+3]||low<208||Math.max(data[offset],data[offset+1],data[offset+2])-low>15)continue;
  let attached=false;
  for(let dy=-1;dy<=1&&!attached;dy++)for(let dx=-1;dx<=1;dx++){
   if(solid[index+dy*width+dx]){attached=true;break;}
  }
  if(!attached)data[offset+3]=0;
 }
}

function softenWhiteFringe(data:Uint8ClampedArray,width:number,height:number,background:Uint8Array){
 for(let index=0;index<background.length;index++){
  const offset=index*4;
  if(background[index]){data[offset+3]=0;continue;}
  if(data[offset+3]!==255)continue;
  const light=Math.min(data[offset],data[offset+1],data[offset+2]);
  if(light<232||Math.max(data[offset],data[offset+1],data[offset+2])-light>10)continue;
  const x=index%width,y=Math.floor(index/width);
  let adjacent=false,foreground=255;
  for(let dy=-2;dy<=2;dy++){
   const row=y+dy;
   if(row<0||row>=height)continue;
   for(let dx=-2;dx<=2;dx++){
    const col=x+dx;
    if(col<0||col>=width)continue;
    const nearby=row*width+col;
    if(background[nearby])adjacent=true;
    else if(data[nearby*4+3]===255) foreground=Math.min(foreground,data[nearby*4],data[nearby*4+1],data[nearby*4+2]);
   }
  }
  if(!adjacent||foreground>=light-12)continue;
  // Recover partial coverage from a pixel blended with the original white matte.
  const alpha=Math.max(0,(252-light)/(252-foreground));
  if(alpha<.08){data[offset+3]=0;continue;}
  for(let channel=0;channel<3;channel++){
   data[offset+channel]=255-(255-data[offset+channel])/alpha;
  }
  data[offset+3]=Math.round(255*alpha);
 }
}

function removeSeparatedCaptions(data:Uint8ClampedArray,width:number,height:number,queue:Uint32Array,checked:Uint8Array){
 checked.fill(0);
 const size=width*height;
 let largest=0,productTop=0,productBottom=0;
 for(let seed=0;seed<size;seed++){
  let count=0,top=height,bottom=0;
  function visit(index:number){
   if(checked[index]||data[index*4+3]<128)return;
   checked[index]=1;queue[count++]=index;
   const y=Math.floor(index/width);
   top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  visit(seed);
  for(let start=0;start<count;start++){
   const index=queue[start],x=index%width;
   if(x>0)visit(index-1);
   if(x<width-1)visit(index+1);
   if(index>=width)visit(index-width);
   if(index<size-width)visit(index+width);
  }
  if(count>largest){largest=count;productTop=top;productBottom=bottom;}
 }
 if(largest<size*.04)return;
 // Only trim isolated bands in the top/bottom margins, across a clear gap.
 const gap=Math.ceil(height*.012);
 const occupied=(y:number)=>{
  for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>=32)return true;
  return false;
 };
 let top=productTop,bottom=productBottom;
 while(top>0&&occupied(top-1))top--;
 while(bottom<height-1&&occupied(bottom+1))bottom++;
 if(top>=gap&&top<=height*.28&&Array.from({length:gap},(_,i)=>top-1-i).every(y=>!occupied(y))){
  data.fill(0,0,(top-gap)*width*4);
 }
 if(bottom+gap<height&&bottom>=height*.72&&Array.from({length:gap},(_,i)=>bottom+1+i).every(y=>!occupied(y))){
  data.fill(0,(bottom+gap+1)*width*4);
 }
}

export async function truperCutout(source:string){
 const image=new Image();
 image.src=source;
 await image.decode();
 const width=image.naturalWidth,height=image.naturalHeight;
 if(!width||!height||width*height>16000000)throw Error('La foto supera el tamaño de imagen que puede procesar este módulo.');
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d');
 if(!context)throw Error('El navegador no pudo preparar la imagen.');
 context.drawImage(image,0,0);
 const pixels=context.getImageData(0,0,width,height);
 removeWhiteBackground(pixels);
 context.putImageData(pixels,0,0);
 const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No se pudo guardar el PNG.')),'image/png'));
 return {png,width,height};
}
