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
  const minSpan=Math.max(4,Math.round(Math.min(width,height)*.009));
  if(count>=Math.max(30,size*.00028)&&maxX-minX>=minSpan&&maxY-minY>=minSpan){
   for(let i=0;i<count;i++)background[queue[i]]=1;
  }
 }
 // Leave bright product highlights and their original opacity intact.
 for(let index=0;index<size;index++)if(background[index])data[index*4+3]=0;
 removeSeparatedCaptions(data,width,height,queue,checked);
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
