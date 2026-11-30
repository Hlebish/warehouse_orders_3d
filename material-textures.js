((root)=>{
'use strict';

const TEXTURE_SIZE=256;
const SURFACE=Object.freeze({PLAIN:0,CONCRETE:1,STEEL:2,WOOD:3,CARDBOARD:4});
const blend=(from,to,weight)=>from+(to-from)*weight;
const smooth=t=>t*t*(3-2*t);
const byte=value=>Math.round(Math.min(255,Math.max(0,value)));

// Each noise lattice wraps in both directions, including the filtered edge.
function periodicNoise(width,height,seed){
 const values=new Float32Array(width*height);
 let state=seed;
 for(let i=0;i<values.length;i++){
  state^=state<<13;
  state^=state>>>17;
  state^=state<<5;
  values[i]=(state>>>0)/0xffffffff*2-1;
 }
 return (u,v)=>{
  const x=(u-Math.floor(u))*width,y=(v-Math.floor(v))*height;
  const i=Math.floor(x),j=Math.floor(y);
  const nextI=(i+1)%width,nextJ=(j+1)%height;
  const tx=smooth(x-i),ty=smooth(y-j);
  return blend(blend(values[j*width+i],values[j*width+nextI],tx),
   blend(values[nextJ*width+i],values[nextJ*width+nextI],tx),ty);
 };
}

function makePixels(){
 const pixels=new Uint8Array(TEXTURE_SIZE*TEXTURE_SIZE*4);
 const patches=periodicNoise(5,5,9421),mottle=periodicNoise(13,13,3617);
 const aggregate=periodicNoise(42,42,5741),grit=periodicNoise(137,137,5917);
 const flecks=periodicNoise(256,256,2827);
 const steelTone=periodicNoise(4,11,7139),steelStreaks=periodicNoise(6,58,6361);
 const steelGrain=periodicNoise(20,149,8543);
 const grainShape=periodicNoise(4,6,1193),woodTone=periodicNoise(6,10,7457);
 const woodRings=periodicNoise(5,29,2399),woodPores=periodicNoise(9,112,4903);
 const paperTone=periodicNoise(12,11,5879),paperFibers=periodicNoise(29,135,9151);
 const paperGrain=periodicNoise(133,131,6701);
 for(let y=0;y<TEXTURE_SIZE;y++)for(let x=0;x<TEXTURE_SIZE;x++){
  const u=x/TEXTURE_SIZE,v=y/TEXTURE_SIZE,i=(y*TEXTURE_SIZE+x)*4;
  const speck=flecks(u,v);
  // Isolated pores are softer than the larger tone variations in the slab.
  const pore=Math.max(0,(speck-.83)*5);
  pixels[i]=byte(128+32*patches(u,v)+23*mottle(u,v)+18*aggregate(u,v)+12*grit(u,v)+5*speck-17*pore);
  pixels[i+1]=byte(128+14*steelTone(u,v)+22*steelStreaks(u,v)+14*steelGrain(u,v)+5*speck);
  // Warping across the grain keeps the long bands irregular along U.
  const grainV=v+.07*grainShape(u,v)+.023*Math.sin(2*Math.PI*u);
  const grain=woodRings(u,grainV),line=Math.max(0,-grain-.37);
  pixels[i+2]=byte(131+22*woodTone(u,grainV)+33*grain-37*line+14*woodPores(u,grainV));
  pixels[i+3]=byte(128+15*paperTone(u,v)+16*paperFibers(u,v)+10*paperGrain(u,v)+7*speck);
 }
 return pixels;
}

const materials={TEXTURE_SIZE,SURFACE,makePixels};
if(typeof module!=='undefined')module.exports=materials;
else root.WarehouseMaterials=materials;
})(globalThis);
