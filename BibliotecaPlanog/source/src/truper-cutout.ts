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
 removeColorMatte(data,width,height,background);
 removeBrightSpecks(data,width,height,checked);
 removeSeparatedCaptions(data,width,height,queue,checked);
 refineSilhouette(data,width,height,checked);
}

function removeColorMatte(data:Uint8ClampedArray,width:number,height:number,background:Uint8Array){
 for(let y=5;y<height-5;y++)for(let x=5;x<width-5;x++){
  const index=y*width+x,offset=index*4;
  const r=255-data[offset],g=255-data[offset+1],b=255-data[offset+2];
  if(data[offset+3]!==255||Math.max(r,g,b)-Math.min(r,g,b)<10)continue;
  if(!background[index-1]&&!background[index+1]&&!background[index-width]&&!background[index+width]&&
     !background[index-2]&&!background[index+2]&&!background[index-2*width]&&!background[index+2*width])continue;
  let bestScore=Infinity,bestAlpha=1;
  for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
   const distance=dx*dx+dy*dy;
   if(distance<4||distance>13)continue;
   const j=index+dy*width+dx,k=j*4;
   if(data[k+3]!==255||background[j-1]||background[j+1]||
      background[j-width]||background[j+width]||background[j-2]||
      background[j+2]||background[j-2*width]||background[j+2*width])continue;
   const fr=255-data[k],fg=255-data[k+1],fb=255-data[k+2];
   if(Math.max(fr,fg,fb)-Math.min(fr,fg,fb)<35)continue;
   const alpha=(r*fr+g*fg+b*fb)/(fr*fr+fg*fg+fb*fb);
   if(alpha<.06||alpha>1.07)continue;
   const error=Math.hypot(r-alpha*fr,g-alpha*fg,b-alpha*fb);
   const score=error+distance*.22;
   if(error<10&&score<bestScore){bestScore=score;bestAlpha=alpha;}
  }
  if(bestAlpha>=.91)continue;
  data[offset]=255-r/bestAlpha;
  data[offset+1]=255-g/bestAlpha;
  data[offset+2]=255-b/bestAlpha;
  data[offset+3]=Math.round(255*bestAlpha);
 }
}

function refineSilhouette(data:Uint8ClampedArray,width:number,height:number,coverage:Uint8Array){
 for(let i=0;i<coverage.length;i++)coverage[i]=data[i*4+3];
 const weights=[1,4,6,4,1];
 // Smooth the contour at source resolution and keep the covered interior untouched.
 for(let y=2;y<height-2;y++)for(let x=2;x<width-2;x++){
  const index=y*width+x,offset=index*4,alpha=coverage[index];
  if(alpha===coverage[index-1]&&alpha===coverage[index+1]&&
     alpha===coverage[index-width]&&alpha===coverage[index+width]&&
     alpha===coverage[index-width-1]&&alpha===coverage[index-width+1]&&
     alpha===coverage[index+width-1]&&alpha===coverage[index+width+1])continue;
  let sum=0,red=0,green=0,blue=0,colorWeight=0;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const neighbor=index+dy*width+dx,k=neighbor*4;
   const weight=weights[dx+2]*weights[dy+2];
   sum+=weight*coverage[neighbor];
   if(coverage[neighbor]!==255||coverage[neighbor-1]!==255||
      coverage[neighbor+1]!==255||coverage[neighbor-width]!==255||
      coverage[neighbor+width]!==255)continue;
   colorWeight+=weight;
   red+=weight*data[k];green+=weight*data[k+1];blue+=weight*data[k+2];
  }
  // Center the transition on the detected edge so no uniform contraction is needed.
  const smooth=Math.max(0,Math.min(255,(sum/256-127.5)*1.3+127.5));
  if(smooth<8){data[offset+3]=0;continue;}
  if(!colorWeight&&!alpha)continue;
  if(colorWeight){
   const mix=alpha===255?1-smooth/255:1;
   data[offset]+=mix*(red/colorWeight-data[offset]);
   data[offset+1]+=mix*(green/colorWeight-data[offset+1]);
   data[offset+2]+=mix*(blue/colorWeight-data[offset+2]);
  }
  data[offset+3]=Math.round(smooth);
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
