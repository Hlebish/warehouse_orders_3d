((root)=>{
'use strict';

const LIGHTMAP_SIZE=256;
const FLOOR_MIN_X=-17,FLOOR_MIN_Z=-21,FLOOR_WIDTH=34,FLOOR_DEPTH=35;
const LIGHT_DIRECTION=Object.freeze([.22,1,-.25]);
const STEP_X=FLOOR_WIDTH/LIGHTMAP_SIZE,STEP_Z=FLOOR_DEPTH/LIGHTMAP_SIZE;
const clamp01=value=>Math.min(1,Math.max(0,value));

// A rack casts the shape swept from its feet to the projection of its top.
// Two bounds and a diagonal plane describe that shape without a geometry pass.
function stamp(field,x,z,halfWidth,halfDepth,dx,dz,softness,strength){
 const centerX=x+dx/2,centerZ=z+dz/2;
 const extentX=halfWidth+Math.abs(dx)/2,extentZ=halfDepth+Math.abs(dz)/2;
 const length=Math.hypot(dx,dz);
 const nx=length?dz/length:0,nz=length?-dx/length:0;
 const diagonal=length?halfWidth*Math.abs(nx)+halfDepth*Math.abs(nz):Infinity;
 const left=Math.max(0,Math.floor((centerX-extentX-softness-FLOOR_MIN_X)/STEP_X));
 const right=Math.min(LIGHTMAP_SIZE,Math.ceil((centerX+extentX+softness-FLOOR_MIN_X)/STEP_X));
 const front=Math.max(0,Math.floor((centerZ-extentZ-softness-FLOOR_MIN_Z)/STEP_Z));
 const back=Math.min(LIGHTMAP_SIZE,Math.ceil((centerZ+extentZ+softness-FLOOR_MIN_Z)/STEP_Z));
 for(let row=front;row<back;row++){
  const wz=FLOOR_MIN_Z+(row+.5)*STEP_Z;
  const edgeZ=Math.abs(wz-centerZ)-extentZ;
  const diagonalZ=(wz-z)*nz;
  for(let col=left;col<right;col++){
   const wx=FLOOR_MIN_X+(col+.5)*STEP_X;
   const distance=Math.max(Math.abs(wx-centerX)-extentX,edgeZ,Math.abs((wx-x)*nx+diagonalZ)-diagonal);
   const weight=clamp01((softness-distance)/(2*softness));
   const alpha=weight*weight*(3-2*weight);
   const index=row*LIGHTMAP_SIZE+col;
   field[index]=Math.max(field[index],strength*alpha);
  }
 }
}

function makeFloorLightmap(sections,rackWidth){
 const pixels=new Uint8Array(LIGHTMAP_SIZE*LIGHTMAP_SIZE);
 const cast=new Float32Array(pixels.length),contact=new Float32Array(pixels.length);
 const [lightX,lightY,lightZ]=LIGHT_DIRECTION;
 for(const section of sections){
  const {x,z,d,h}=section;
  const hw=(section.w??rackWidth)/2,hd=d/2;
  const dx=-lightX*h/lightY,dz=-lightZ*h/lightY;
  // Light comes from upper +X / -Z. The diffuse component hugs the footprint.
  stamp(cast,x,z,hw,hd,dx,dz,.43,39);
  stamp(contact,x,z,hw,hd,0,0,.55,26);
  for(const px of [x-hw+.045,x+hw-.045])for(const pz of [z-hd+.01,z+hd-.01]){
   stamp(cast,px,pz,.08,.08,dx,dz,.19,44);
   stamp(contact,px,pz,.10,.10,0,0,.27,39);
  }
 }
 // Long strips of diffuse overhead light with broad, low-contrast pools.
 for(let row=0;row<LIGHTMAP_SIZE;row++){
  const z=FLOOR_MIN_Z+(row+.5)*STEP_Z;
  const along=.5+.5*Math.cos((z-3)*Math.PI/4);
  for(let col=0;col<LIGHTMAP_SIZE;col++){
   const x=FLOOR_MIN_X+(col+.5)*STEP_X;
   const across=.5+.5*Math.cos(x*Math.PI/3.1);
   const ambient=132+10*along+7*across;
   const index=row*LIGHTMAP_SIZE+col;
   pixels[index]=Math.round(ambient-cast[index]-contact[index]);
  }
 }
 return pixels;
}

const lighting={LIGHTMAP_SIZE,FLOOR_MIN_X,FLOOR_MIN_Z,FLOOR_WIDTH,FLOOR_DEPTH,LIGHT_DIRECTION,makeFloorLightmap};
if(typeof module!=='undefined')module.exports=lighting;
else root.WarehouseLighting=lighting;
})(globalThis);
