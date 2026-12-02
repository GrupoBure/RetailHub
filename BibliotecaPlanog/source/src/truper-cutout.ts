export function removeWhiteBackground({data,width,height}:ImageData){
 const size=width*height;
 const queue=new Uint32Array(size);
 const background=new Uint8Array(size);
 let end=0;
 function visit(index:number){
  if(background[index])return;
  const offset=index*4;
  const r=data[offset],g=data[offset+1],b=data[offset+2];
  if(data[offset+3]===0||(Math.min(r,g,b)>=237&&Math.max(r,g,b)-Math.min(r,g,b)<=12)){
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
 if(end===0||end===size)throw Error('No se pudo separar el fondo claro de esta foto. Revisa la imagen original.');
 for(let index=0;index<size;index++){
  const offset=index*4;
  if(background[index]){data[offset+3]=0;continue;}
  const x=index%width;
  if(!((x>0&&background[index-1])||(x<width-1&&background[index+1])||
     (index>=width&&background[index-width])||(index<size-width&&background[index+width])))continue;
  const r=data[offset],g=data[offset+1],b=data[offset+2];
  const darkest=Math.min(r,g,b);
  if(data[offset+3]!==255||darkest<195||Math.max(r,g,b)-darkest>16)continue;
  // Reduce the white fringe on light, neutral edge pixels.
  const alpha=(238-darkest)/43;
  if(alpha<=0||alpha>=1)continue;
  for(let c=0;c<3;c++)data[offset+c]=255-(255-data[offset+c])/alpha;
  data[offset+3]=Math.round(255*alpha);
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
 if(!pixels.data.some((value,index)=>index%4===3&&value===0)){
  removeWhiteBackground(pixels);
  context.putImageData(pixels,0,0);
 }
 const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No se pudo guardar el PNG.')),'image/png'));
 return {png,width,height};
}
