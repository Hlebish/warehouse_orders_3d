(()=>{'use strict';
const {cells,racks,streets,searchDetails,cellArticles,cellTone,cellFocusPose,linkedCellMatches,routeDistance,points,route,sections,RACK_WIDTH,applyInventory,walkingPlan,streetOverviewPose,exactArticleMatches,mapLinkQuery}=WarehouseLayout;
const $=id=>document.getElementById(id), canvas=$('gl'), labels=$('labels'), stage=$('stage');
const gl=canvas.getContext('webgl',{antialias:true,alpha:false});
const touchDisplay=matchMedia('(pointer: coarse) and (hover: none)');
const ctx=gl?null:canvas.getContext('2d');if(!gl&&!ctx){$('error').hidden=false;$('error').textContent='3D-рендерер недоступен в этом браузере.';return;}
const {TEXTURE_SIZE,SURFACE,makePixels}=WarehouseMaterials;
const {LIGHTMAP_SIZE,FLOOR_MIN_X,FLOOR_MIN_Z,FLOOR_WIDTH,FLOOR_DEPTH,LIGHT_DIRECTION,makeFloorLightmap}=WarehouseLighting;
const {PLAIN,CONCRETE,STEEL,WOOD,CARDBOARD}=SURFACE;
const {PALLET_HEIGHT,drawShelfPallets}=WarehouseShelves;
const VERTEX_SIZE=9;
const PALLET_PLATFORM_DEPTH=1.64;
const vsrc=`
 attribute vec3 p,c,surface,instanceOffset;
 uniform vec3 eye,right,up,forward;
 uniform float aspect,zoom;
 uniform vec4 floorBounds;
 varying mediump vec3 color,material;
 varying mediump vec2 floorUV;
 void main(){
  vec3 world=p+instanceOffset;
  vec3 v=world-eye;
  float d=dot(v,forward);
  gl_Position=vec4(dot(v,right)*zoom/aspect,dot(v,up)*zoom,1.00040008*d-.40008002,d);
  color=c*(1.0+0.15*clamp(instanceOffset.y/4.6,0.0,1.0));
  material=vec3(surface.xy+instanceOffset.xz*vec2(0.31,0.43),surface.z);
  floorUV=(world.xz-floorBounds.xy)/floorBounds.zw;
 }`;
const fsrc=`
 precision mediump float;
 uniform sampler2D surfaces,floorLight;
 varying vec3 color,material;
 varying vec2 floorUV;
 void main(){
  float kind=abs(material.z);
  float shade=1.0;
  if(kind>0.5){
   vec4 detail=texture2D(surfaces,material.xy);
   if(kind<1.5) shade+=(detail.r-0.502)*0.95;
   else if(kind<2.5) shade+=(detail.g-0.502)*0.65;
   else if(kind<3.5) shade+=(detail.b-0.502)*0.88;
   else shade+=(detail.a-0.502)*0.72;
  }
  if(material.z < -0.5) shade*=texture2D(floorLight,floorUV).r*2.0;
  gl_FragColor=vec4(color*shade,1.0);
 }`;
function shader(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
let uniforms,buffer,floorPixels,contextLost=false;
let geometryAttributes,instanceAttribute,palletsGL;
let palletPositions=[],palletInstances=[];
function bindGeometry(source){
 gl.bindBuffer(gl.ARRAY_BUFFER,source);
 for(const [index,attribute] of geometryAttributes.entries()){
  gl.enableVertexAttribArray(attribute);
  gl.vertexAttribPointer(attribute,3,gl.FLOAT,false,VERTEX_SIZE*4,index*12);
 }
}
function initGL(){
 if(!gl)return;
 const program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,vsrc));
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fsrc));
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 uniforms=Object.fromEntries(['eye','right','up','forward','aspect','zoom'].map(name=>[name,gl.getUniformLocation(program,name)]));
 buffer=gl.createBuffer();
 geometryAttributes=['p','c','surface'].map(name=>gl.getAttribLocation(program,name));
 instanceAttribute=gl.getAttribLocation(program,'instanceOffset');
 gl.disableVertexAttribArray(instanceAttribute);
 gl.vertexAttrib3f(instanceAttribute,0,0,0);
 const extension=gl.getExtension('ANGLE_instanced_arrays');
 palletsGL=extension?{extension,stream:gl.createBuffer(),meshes:[]}:null;
 bindGeometry(buffer);
 // Each repeating material occupies one channel of the same texture.
 gl.activeTexture(gl.TEXTURE0);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,TEXTURE_SIZE,TEXTURE_SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,makePixels());
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.generateMipmap(gl.TEXTURE_2D);
 const anisotropic=gl.getExtension('EXT_texture_filter_anisotropic');
 if(anisotropic){
  const max=gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
  gl.texParameterf(gl.TEXTURE_2D,anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,max));
 }
 gl.uniform1i(gl.getUniformLocation(program,'surfaces'),0);
 // Baked rack shadows share the normal scene draw. Reupload only if the context is restored.
 floorPixels??=makeFloorLightmap(sections,RACK_WIDTH);
 gl.activeTexture(gl.TEXTURE1);
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,LIGHTMAP_SIZE,LIGHTMAP_SIZE,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,floorPixels);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.generateMipmap(gl.TEXTURE_2D);
 gl.uniform1i(gl.getUniformLocation(program,'floorLight'),1);
 gl.uniform4f(gl.getUniformLocation(program,'floorBounds'),FLOOR_MIN_X,FLOOR_MIN_Z,FLOOR_WIDTH,FLOOR_DEPTH);
 gl.activeTexture(gl.TEXTURE0);
 gl.enable(gl.DEPTH_TEST);
 gl.clearColor(.105,.15,.20,1);
}
try{initGL();}catch(e){$('error').hidden=false;$('error').textContent='Не удалось запустить 3D-графику. Обновите страницу или откройте карту в Chrome.';console.error(e);return;}
let selected=null, hits=[], vertices=[], count=0, dirty=true, animation=null, flight=[], routePath=[], origin=null,walking=false,walkView=false, groundCount=0;
const shelfEditor=WarehouseShelves.createShelfEditor(cells);
let shelfDesign=[],shelfIndex=new Map(),editing=false,editIds=[];
try{shelfDesign=shelfEditor.validate(JSON.parse(localStorage.getItem('warehouse3d.shelves.v1')||'[]'));}catch{}
shelfIndex=shelfEditor.index(shelfDesign);
const undoStack=[],redoStack=[];
function rememberDesign(){
 undoStack.push(shelfDesign);
 if(undoStack.length>30)undoStack.shift();
 redoStack.length=0;
}
function stepHistory(from,to){
 if(!editing||!from.length)return;
 to.push(shelfDesign);shelfDesign=from.pop();shelfIndex=shelfEditor.index(shelfDesign);
 const saved=saveDesign(true);
 setEditSelection(selected?shelfEditor.group(shelfDesign,selected.id):[]);
 $('edit-status').textContent=saved?'Схема обновлена.':'Изменение действует только до закрытия карты.';
}
$('undo').onclick=()=>stepHistory(undoStack,redoStack);
$('redo').onclick=()=>stepHistory(redoStack,undoStack);
let designDirty=shelfDesign.length>0;
try{const flag=localStorage.getItem('warehouse3d.designDirty');if(flag!==null)designDirty=flag==='1';}catch{}
function saveDesign(dirty){
 designDirty=dirty;
 try{localStorage.setItem('warehouse3d.shelves.v1',JSON.stringify(shelfDesign));localStorage.setItem('warehouse3d.designDirty',dirty?'1':'0');return true;}catch{return false;}
}
function replaceDesign(raw,dirty){
 if(!Array.isArray(raw)||raw.length>450)return false;
 const next=shelfEditor.validate(raw);if(raw.length!==next.length)return false;
 if(dirty)rememberDesign();else{undoStack.length=0;redoStack.length=0;}
 shelfDesign=next;shelfIndex=shelfEditor.index(next);saveDesign(dirty);build();updateActions();return true;
}
window.WarehouseDesign={get:()=>shelfDesign.slice(),dirty:()=>designDirty,apply:replaceDesign,saved:()=>saveDesign(false),status:s=>{$('design-sync-status').textContent=s;}};
let pausedAt=null;
let frameQueued=false,routeArrived=false,routeStep=0,routeSteps=0,hiddenAt=null;
let gpsPoint=null,gpsTotal=0,gpsDone=0;
const gpsMarker=document.createElement('div');gpsMarker.className='gps-marker';gpsMarker.hidden=true;gpsMarker.setAttribute('aria-label','Условное положение на маршруте');labels.appendChild(gpsMarker);
function scheduleFrame(){if(!frameQueued&&!contextLost){frameQueued=true;requestAnimationFrame(frame);}}
function invalidate(){dirty=true;scheduleFrame();}
const mul=(a,k)=>a.map(x=>x*k),add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>mul(a,1/Math.hypot(...a)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const OVERVIEW_FOV=65,WALK_FOV=110,HALF_FOV=OVERVIEW_FOV*Math.PI/360;
const cam={target:[0,0,0],yaw:.24,pitch:.78,distance:47,fov:OVERVIEW_FOV};
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
let basis;
function cameraAxes(yaw,pitch){
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch);
 // Exact vertical view: no floating point height drift or singular cross product.
 const cp=Math.abs(Math.abs(pitch)-Math.PI/2)<1e-9?0:Math.cos(pitch);
 return {right:[cy,0,-sy],up:[-sy*sp,cp,-cy*sp],forward:[-sy*cp,-sp,-cy*cp]};
}
function camera(){const {target,yaw,pitch,distance,fov}=cam;const axes=cameraAxes(yaw,pitch);const eye=sub(target,mul(axes.forward,distance));return {eye,...axes,aspect:canvas.width/canvas.height,zoom:1/Math.tan(fov*Math.PI/360)};}
const rgb=h=>[parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255];
const SURFACE_SCALE={
 [PLAIN]:[0,0],
 [CONCRETE]:[.24,.24],
 [STEEL]:[.8,.8],
 [WOOD]:[.48,1.55],
 [CARDBOARD]:[.9,.9]
};
const QUAD_INDICES=[0,1,2,0,2,3];
const overheadLight=norm(LIGHT_DIRECTION);
const BOX_FACES=[
 [[0,1,2,3],.7,0,1,[0,0,-1]],[[4,5,6,7],.93,0,1,[0,0,1]],
 [[0,4,7,3],.76,2,1,[-1,0,0]],[[1,5,6,2],.84,2,1,[1,0,0]],
 [[3,2,6,7],1.15,0,2,[0,1,0]],[[0,1,5,4],.55,0,2,[0,-1,0]]
];
function emitQuad(points,color,surface,uAxis,vAxis){
 const [uScale,vScale]=SURFACE_SCALE[Math.abs(surface)];
 for(const i of QUAD_INDICES){
  const point=points[i];
  // Diffuse light falls off toward the bottoms of the racks, where shelves mask it.
  const light=surface>PLAIN?.90+.14*clamp(point[1]/4.6,0,1):1;
  vertices.push(...point,color[0]*light,color[1]*light,color[2]*light,point[uAxis]*uScale,point[vAxis]*vScale,surface);
 }
}
function box(x,y,z,w,h,d,hex,surface=PLAIN,receivesFloorLight=false){
 const a=w/2,b=h/2,e=d/2;
 const v=[[-a,-b,-e],[a,-b,-e],[a,b,-e],[-a,b,-e],[-a,-b,e],[a,-b,e],[a,b,e],[-a,b,e]].map(p=>add(p,[x,y,z]));
 const color=rgb(hex),lengths=[w,h,d];
 for(const [ids,shade,u,vAxis,normal] of BOX_FACES){
  // Align wood grain and steel streaks with the length of the face.
  const flip=(surface===WOOD||surface===STEEL)&&lengths[vAxis]>lengths[u];
  // A negative material marks the top of a floor slab as a lightmap receiver.
  const floorTop=receivesFloorLight&&normal[1]===1;
  const diffuse=.73+.10*normal[1]+.37*Math.max(0,dot(normal,overheadLight));
  const brightness=surface===PLAIN||floorTop?shade:.42*shade+.58*diffuse;
  emitQuad(ids.map(i=>v[i]),color.map(n=>Math.min(n*brightness,1)),floorTop?-surface:surface,flip?vAxis:u,flip?u:vAxis);
 }
}
function floorBox(x,y,z,w,h,d,hex){box(x,y,z,w,h,d,hex,CONCRETE,true);}
function meshQuad(points,hex,shade=1,surface=PLAIN){
 const color=rgb(hex);
 if(surface===PLAIN){emitQuad(points,color.map(n=>Math.min(n*shade,1)),surface,0,1);return;}
 const normal=cross(sub(points[1],points[0]),sub(points[2],points[0]));
 const length=Math.hypot(...normal);
 const diffuse=length?.90+.22*Math.abs(dot(normal,overheadLight))/length:1;
 const [nx,ny,nz]=normal.map(Math.abs);
 const [u,v]=ny>=nx&&ny>=nz?[0,2]:nx>=nz?[2,1]:[0,1];
 emitQuad(points,color.map(n=>Math.min(n*shade*diffuse,1)),surface,u,v);
}
function rackBrace(x1,y1,x2,y2,z){const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy),nx=-dy/len*.018,ny=dx/len*.018,t=.022;const p=[[x1+nx,y1+ny,z-t],[x2+nx,y2+ny,z-t],[x2-nx,y2-ny,z-t],[x1-nx,y1-ny,z-t]],q=p.map(v=>[v[0],v[1],v[2]+2*t]);meshQuad(p,'83949f',.85,STEEL);meshQuad(q,'a9b6bf',1,STEEL);for(let i=0;i<4;i++)meshQuad([p[i],p[(i+1)%4],q[(i+1)%4],q[i]],'82919b',.9,STEEL);}
// Orientation landmarks only: approximate geometry, no extra stock cells.
function buildLandmarks(){
 // Open north end: show adjoining warehouse floor continuing beyond our racks.
 floorBox(0,-.18,-16.6,33,.32,8,'505960');
 // Side walls continue in the same direction, without a closing end wall.
 for(const x of [-16.4,16.4])box(x,.22,-16.6,.23,.5,8,'8995a0',CONCRETE);
 // Subtle boundary stripe and longitudinal guide lines on the adjoining floor.
 box(0,.003,-12.6,32.7,.018,.13,'9eacb6');
 for(const {x} of streets)box(x,.006,-16.6,.07,.02,8,'788994');
 // Staircase at the south end of S5. It sits outside the addressable floor.
 const x=12.4,z=11.4,steps=7,rise=.20,run=.32,width=1.65;
 floorBox(x,-.18,z+1.12,2.25,.32,2.5,'59626a');
 for(let i=0;i<steps;i++){
  const height=(i+1)*rise;
  box(x,height/2,z+(i+.5)*run,width,height,run,'a1adb8',CONCRETE);
  box(x,height+.006,z+(i+1)*run-.04,width,.012,.055,'d3dce2');
 }
 for(const side of [-1,1]){
  const xx=x+side*(width/2+.065);
  for(let i=0;i<steps;i+=2){
   const height=(i+1)*rise;
   box(xx,height+.43,z+(i+.5)*run,.065,.86,.065,'8995a0',STEEL);
  }
 }
}
function buildEntrance(){
 // Local coordinates face the west wall from inside. Positive left runs toward the photo zone.
 const entry=points.find(point=>point.id==='entry');
 const wallX=-16.4;
 function part(left,y,inward,width,height,depth,color,surface=PLAIN){
  box(wallX+inward,y,entry.z+left,depth,height,width,color,surface);
 }
 // Sectional overhead door, with recessed seams, hinge plates and roller tracks.
 const doorWidth=2.5,sectionHeight=.52;
 for(let row=0;row<6;row++){
  const bottom=row*sectionHeight;
  part(0,bottom+sectionHeight/2,0,doorWidth,sectionHeight-.012,.085,'dedbd0',STEEL);
  for(const offset of [.16,.35])part(0,bottom+offset,.047,doorWidth-.04,.013,.014,'c8c6bc',STEEL);
  if(row)for(const left of [-1.14,0,1.14]){
   part(left,bottom,.056,.064,.102,.022,'949b9d',STEEL);
   part(left,bottom,.076,.09,.026,.026,'697478',STEEL);
  }
 }
 part(0,.036,.055,doorWidth,.072,.05,'41484a');
 part(.86,.56,.078,.19,.046,.076,'41484a');
 for(const side of [-1,1]){
  part(side*1.30,1.60,.05,.10,3.2,.16,'78858b',STEEL);
  part(side*1.30,3.16,.48,.08,.09,.92,'939fa3',STEEL);
 }
 part(0,3.18,0,2.70,.12,.15,'6f797d',STEEL);

 // Walnut desktop, PC tower on the left and light printer on the right.
 const deskLeft=2.52;
 function desk(left,y,inward,width,height,depth,color,surface){
  part(deskLeft+left,y,inward,width,height,depth,color,surface);
 }
 desk(0,.79,.57,1.94,.065,.84,'925c39',WOOD);
 for(const left of [-.90,.90])desk(left,.382,.57,.052,.764,.75,'755035',WOOD);
 desk(0,.55,.23,1.8,.28,.045,'735038',WOOD);
 desk(.72,1.055,.49,.27,.46,.43,'272b31');
 for(let i=0;i<5;i++)desk(.72,.90+i*.021,.708,.19,.008,.009,'58636a');
 desk(.72,1.20,.709,.20,.035,.012,'11191e');
 desk(.64,1.24,.711,.018,.015,.013,'85c762');
 desk(.05,.84,.46,.29,.032,.18,'343c41');
 desk(.05,.96,.43,.07,.24,.05,'32383c');
 desk(.05,1.18,.43,.66,.39,.048,'21272a');
 desk(.05,1.18,.457,.606,.337,.009,'354963');
 desk(.05,1.32,.464,.60,.026,.008,'577c96');
 desk(.06,.84,.77,.56,.032,.17,'20282e');
 for(let row=0;row<4;row++)desk(.06,.86,.715+row*.035,.51,.009,.016,'58616a');
 desk(-.33,.85,.77,.07,.044,.105,'333d42');
 desk(-.64,.98,.50,.45,.31,.39,'d4d3c7');
 desk(-.64,1.138,.49,.34,.014,.22,'677174');
 desk(-.64,.94,.699,.35,.095,.014,'485056');
 desk(-.64,.89,.77,.34,.018,.17,'cccec7');
}
function buildPackingTable(){
 const rack=sections.find(section=>section.id==='S1:left:1-3');
 const width=2*RACK_WIDTH-.12,depth=.82;
 const x=rack.x+RACK_WIDTH/2,z=rack.z-rack.d/2-depth/2;
 box(x,.91,z,width,.08,depth,'c79660',WOOD);
 for(const dx of [-1,1])for(const dz of [-1,1]){
  box(x+dx*(width/2-.08),.44,z+dz*(depth/2-.08),.07,.88,.07,'74818c',STEEL);
 }
 box(x,.24,z,width-.12,.05,depth-.12,'73818b',STEEL);
 box(x-.65,1.09,z,.46,.28,.32,'b88957',CARDBOARD);
 box(x-.65,1.232,z,.055,.004,.32,'e6c893');
 for(let i=0;i<4;i++)box(x+.68,.957+i*.014,z,.56,.014,.36,i%2?'ad865a':'c49b69',CARDBOARD);
}
const BEAM_HEIGHT=.085,LEVEL_PITCH=.88,RAIL_OFFSET=RACK_WIDTH/2-.10;
function shelfBase(level,onFloor){
 return onFloor?-.02:.12+level*LEVEL_PITCH+BEAM_HEIGHT/2;
}
function placePallets(x,z,base){
 if(palletsGL)palletPositions.push(x,base,z);
 else drawShelfPallets(box,{x,z,w:RACK_WIDTH,d:PALLET_PLATFORM_DEPTH,base},WOOD,false);
}
function preparePallets(){
 if(!palletsGL)return;
 if(palletInstances[0]?.length!==palletPositions.length){
  palletInstances=[new Float32Array(palletPositions.length),new Float32Array(palletPositions.length)];
 }
 if(palletsGL.meshes.length)return;
 // Store one pair of pallets per detail level. Camera motion only streams positions.
 const previous=vertices;
 for(const detailed of [true,false]){
  vertices=[];
  drawShelfPallets(box,{x:0,z:0,w:RACK_WIDTH,d:PALLET_PLATFORM_DEPTH,base:0},WOOD,detailed);
  const mesh=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  palletsGL.meshes.push({mesh,count:vertices.length/VERTEX_SIZE});
 }
 vertices=previous;
}
function drawPallets(){
 if(!palletsGL||!palletPositions.length)return;
 const {eye,right,up,forward,zoom,aspect}=basis;
 const spreadX=aspect/zoom,spreadY=1/zoom;
 // Bound a two-pallet platform by a sphere and reject off-screen platforms.
 const paddingX=1.06*Math.hypot(1,spreadX),paddingY=1.06*Math.hypot(1,spreadY);
 const positions=palletPositions;
 const sizes=[0,0];
 for(let i=0;i<positions.length;i+=3){
  const x=positions[i]-eye[0],y=positions[i+1]+PALLET_HEIGHT/2-eye[1],z=positions[i+2]-eye[2];
  const depth=x*forward[0]+y*forward[1]+z*forward[2];
  if(depth<-.9||
    Math.abs(x*right[0]+y*right[1]+z*right[2])>depth*spreadX+paddingX||
    Math.abs(x*up[0]+y*up[1]+z*up[2])>depth*spreadY+paddingY)continue;
  const lod=depth<13?0:1;
  const buffer=palletInstances[lod],offset=sizes[lod];
  buffer[offset]=positions[i];buffer[offset+1]=positions[i+1];buffer[offset+2]=positions[i+2];
  sizes[lod]+=3;
 }
 const {extension,stream,meshes}=palletsGL;
 gl.enableVertexAttribArray(instanceAttribute);
 extension.vertexAttribDivisorANGLE(instanceAttribute,1);
 for(let i=0;i<meshes.length;i++){
  if(!sizes[i])continue;
  bindGeometry(meshes[i].mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER,stream);
  gl.bufferData(gl.ARRAY_BUFFER,palletInstances[i].subarray(0,sizes[i]),gl.STREAM_DRAW);
  gl.vertexAttribPointer(instanceAttribute,3,gl.FLOAT,false,0,0);
  extension.drawArraysInstancedANGLE(gl.TRIANGLES,0,meshes[i].count,sizes[i]/3);
 }
 extension.vertexAttribDivisorANGLE(instanceAttribute,0);
 gl.disableVertexAttribArray(instanceAttribute);
 gl.vertexAttrib3f(instanceAttribute,0,0,0);
 bindGeometry(buffer);
}
function build(){
 vertices=[];palletPositions=[];
 floorBox(0,-.18,-.6,33,.32,24,'59626a');
 buildLandmarks();
 // low perimeter walls, leaving an opening at the ramp and adjoining warehouse
 box(16.4,.22,-.6,.23,.5,24,'8995a0',CONCRETE);box(-16.4,.22,-7.3,.23,.5,10,'8995a0',CONCRETE);box(-16.4,.22,7.8,.23,.5,7.2,'8995a0',CONCRETE);
 // central cross aisle, access ramp and photo zone
 floorBox(0,.003,2.95,32,.018,3.66,'6b7479');floorBox(-15.3,.04,3.0,2,.07,2.5,'72916c');floorBox(-14.2,.025,8.7,2.6,.04,3.7,'6c8198');
 for(const {x} of streets){box(x,.006,-.7,.07,.02,22,'a0a9a8');}
 for(let i=1;i<routePath.length;i++){const p=routePath[i-1],q=routePath[i];box((p.x+q.x)/2,.051,(p.z+q.z)/2,Math.abs(p.x-q.x)+.32,.025,Math.abs(p.z-q.z)+.32,'25485d');box((p.x+q.x)/2,.075,(p.z+q.z)/2,Math.abs(p.x-q.x)+.18,.035,Math.abs(p.z-q.z)+.18,'62ccff');}
 if(routePath.length){const first=routePath[0],last=routePath.at(-1);box(first.x,.10,first.z,.52,.06,.52,'a9e878');box(last.x,.10,last.z,.58,.06,.58,'f5ca63');}
 const targetAisle=selected&&!editing?streets.find(street=>street.id===selected.street):null;
 if(targetAisle)WarehouseShelves.drawBayApproach(meshQuad,selected,targetAisle.x);
 groundCount=vertices.length;
 buildEntrance();
 buildPackingTable();
 const matches=new Set(hits),editSet=new Set(editIds);
 const highlight=c=>editing?editSet.has(c.id):c===selected;
 const tone=c=>cellTone(c,inventoryReady,highlight(c),matches.has(c));
 for(const s of sections){
  const d=s.d-.02;
  const bays=s.members.filter(c=>c.letter===s.members[0].letter);
  const lowerByBay=new Map(bays.map(c=>[c.n,s.members.filter(v=>v.n===c.n).sort((a,b)=>a.y-b.y)]));
  const postPositions=[s.z-d/2,s.z+d/2];
  for(let i=1;i<bays.length;i++){
   postPositions.push((bays[i-1].z+bays[i].z)/2);
  }
  for(const xx of [s.x-RACK_WIDTH/2+.0425,s.x+RACK_WIDTH/2-.0425]){
   for(const zz of postPositions)box(xx,2.3,zz,.085,4.6,.085,'9eabb4',STEEL);
  }
  const topShelfLevel=Math.max(...s.members.map(cell=>cell.levelStart));
  for(const zz of [s.z-d/2,s.z+d/2])for(let i=0;i<topShelfLevel;i++){const a=s.x-RACK_WIDTH/2+.05,b=s.x+RACK_WIDTH/2-.05; rackBrace(i%2?a:b,.19+i*.88,i%2?b:a,.91+i*.88,zz);}
  for(const q of bays){
   const stack=lowerByBay.get(q.n);
   for(let i=0;i<=topShelfLevel;i++){
    if(stack.some(c=>i>c.levelStart&&i<c.levelStart+c.levelSpan))continue;
    const lower=stack.find(c=>c.levelStart+c.levelSpan===i),upper=stack.find(c=>c.levelStart===i);
    const onFloor=i===0&&upper&&shelfIndex.get(upper.id)?.model==='wingRepair';
    const group=lower&&shelfIndex.get(lower.id);
    if(group&&upper&&group.ids.includes(upper.id))continue;
    if(!onFloor){
     for(const xx of [s.x-RAIL_OFFSET,s.x+RAIL_OFFSET])box(xx,.12+i*LEVEL_PITCH,q.z,.08,BEAM_HEIGHT,1.64,'b5262d',STEEL);
    }
    if(upper)placePallets(s.x,q.z,shelfBase(i,onFloor));
   }
  }
  for(const c of s.members){
   const entry=shelfIndex.get(c.id);
   const aisle=streets.find(v=>v.id===c.street),side=Math.sign(aisle.x-c.x);
   if(!entry&&inventoryReady&&c.items.length){
    const height=.43,base=shelfBase(c.levelStart,false)+PALLET_HEIGHT;
    box(c.x,base+height/2,c.z,c.w*.82,height,c.d*.78,'637381',STEEL);
   }else if(entry?.ids[0]===c.id){
    const b=shelfEditor.bounds(entry);
    const top=shelfBase(c.levelStart,entry.model==='wingRepair')+PALLET_HEIGHT;
    // The rack already owns the two pallets. Models start at the same platform height.
    const occupied=inventoryReady&&b.cells.some(v=>v.items.length>0);
    WarehouseShelves.drawShelf(box,meshQuad,b,entry.model,side,null,editing||occupied,SURFACE,()=>top);
   }
   const color=tone(c);
   // Address colors sit on the supporting rail, leaving the fork openings clear.
   const shared=entry?.ids.length===2;
   const index=shared?entry.ids.indexOf(c.id):0;
   const markerZ=shared?c.z+(index-.5)*(c.d/2):c.z;
   const markerY=entry?.model==='wingRepair'?shelfBase(0,true)+PALLET_HEIGHT-.013:.12+(c.levelStart-index)*LEVEL_PITCH;
   box(c.x+side*(RAIL_OFFSET+.044),markerY,markerZ,.012,.029,shared?c.d/2-.12:c.d-.12,color);
   if(editing&&highlight(c)){
    box(c.x+side*.64,c.y,c.z-c.d/2+.03,.035,c.h-.12,.045,'f5ca63');
    box(c.x+side*.64,c.y,c.z+c.d/2-.03,.035,c.h-.12,.045,'f5ca63');
   }
  }
 }
 if(targetAisle)WarehouseShelves.drawBayFrame(box,selected,targetAisle.x,RACK_WIDTH);
 count=vertices.length/VERTEX_SIZE;
 if(gl){
  if(!contextLost){
   preparePallets();
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  }
  vertices=[];
 }
 invalidate();
}
const markers=points.map(p=>({point:p,pos:[p.x,p.id==='photo'?.5:1.0,p.z],el:tag(p.name,p)}));const selectionTag=tag('');selectionTag.classList.add('active');selectionTag.hidden=true;
const landmarkLabels=[
 {pos:[0,.1,-16.6],el:tag('↑ Продолжение склада')},
 {pos:[12.4,1.5,12.65],el:tag('Лестница')}
];
for(const m of landmarkLabels){m.el.classList.add('landmark-tag');m.el.hidden=true;}
function renderCellDetail(){
 const panel=$('cell-articles'),list=$('article-fallback');
 if(detailCellId!==selected?.id){detailCellId=selected?.id||null;articlesExpanded=false;cardCollapsed=false;}
 panel.hidden=editing||!selected;
 if(panel.hidden){list.textContent='';articleCount=0;return;}
 const articles=inventoryReady?cellArticles(selected.items):[],rows=articles.slice();articleCount=articles.length;
 if(!rows.length)rows.push(!inventoryReady?'Войдите через Google, чтобы увидеть товары.':selected.items.length?'Нет распознанных артикулов':'Ячейка пустая');
 $('article-cell-address').textContent='Ячейка '+selected.id;
 const aisle=streets.find(s=>s.id===selected.street),start=selected.levelStart+1,end=start+selected.levelSpan-1;
 $('cell-location').textContent='Улица '+selected.street+' · Секция '+selected.n+' · Уровень '+(start===end?start:start+'–'+end)+' снизу · '+(selected.x<aisle.x?'слева':'справа');
 list.textContent=rows.join('\n');
 list.hidden=!articlesExpanded;
}
function tag(text,point){const el=document.createElement(point?'button':'span');el.className=point?'tag scene-pin':'tag';el.textContent=text;if(point){el.type='button';el.setAttribute('aria-label','Перейти к точке '+point.name);el.setAttribute('aria-pressed',String(point.id===origin?.id));el.dataset.pointId=point.id;el.onclick=e=>{if(e.detail===0)choosePoint(point);};}labels.appendChild(el);return el;}
function project(pos,width,height){
 const v=sub(pos,basis.eye),d=dot(v,basis.forward);
 if(d<.3)return null;
 const x=dot(v,basis.right)*basis.zoom/(basis.aspect*d),y=dot(v,basis.up)*basis.zoom/d;
 return [(x+1)*width/2,(1-y)*height/2];
}
function place(el,p,width,height){
 const xy=project(p,width,height);
 const hidden=!xy||xy[0]<0||xy[1]<0||xy[0]>width||xy[1]>height;
 if(el.hidden!==hidden)el.hidden=hidden;
 if(!hidden){el.style.left=xy[0]+'px';el.style.top=xy[1]+'px';}
}
function drawCanvas(w,h){
 ctx.fillStyle='#1b2633';ctx.fillRect(0,0,w,h);
 const faces=[],geometry=vertices,near=.22;
 for(let i=0;i<geometry.length;i+=QUAD_INDICES.length*VERTEX_SIZE){
  const poly=[0,1,2,5].map(vertex=>{const j=i+vertex*VERTEX_SIZE;const v=sub(geometry.slice(j,j+3),basis.eye);return [dot(v,basis.right),dot(v,basis.up),dot(v,basis.forward)];});
  const clipped=[];
  for(let k=0;k<poly.length;k++){const p=poly[k],q=poly[(k+1)%poly.length],inside=p[2]>=near,next=q[2]>=near;if(inside)clipped.push(p);if(inside!==next){const t=(near-p[2])/(q[2]-p[2]);clipped.push(p.map((v,j)=>v+(q[j]-v)*t));}}
  if(clipped.length<3)continue;
  const pts=clipped.map(([x,y,d])=>[(1+x*basis.zoom/(basis.aspect*d))*w/2,(1-y*basis.zoom/d)*h/2]);
  if(pts.every(p=>p[0]<0)||pts.every(p=>p[0]>w)||pts.every(p=>p[1]<0)||pts.every(p=>p[1]>h))continue;
  faces.push({pts,depth:clipped.reduce((s,p)=>s+p[2],0)/clipped.length,ground:i<groundCount,order:i,color:geometry.slice(i+3,i+6)});
 }
 faces.sort((a,b)=>a.ground!==b.ground?(a.ground?-1:1):a.ground?a.order-b.order:b.depth-a.depth);
 for(const f of faces){ctx.beginPath();f.pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle='rgb('+f.color.map(n=>Math.round(n*255)).join(',')+')';ctx.fill();}
}
// Use the physical display resolution, bounded by a GPU-friendly pixel budget.
function renderPixelRatio(width,height,dpr,webgl,mobileWalk){
 const area=Math.max(1,width*height);
 const pixelBudget=mobileWalk?1200000:webgl?3200000:1600000;
 return Math.min(Math.max(1,dpr),webgl&&!mobileWalk?3:2,Math.sqrt(pixelBudget/area));
}
function frame(t){
 frameQueued=false;
 if(contextLost||document.hidden)return;
 flushGesture();
 const width=canvas.clientWidth,height=canvas.clientHeight;
 const animating=animation&&pausedAt===null;
 if(animating||touch.active())scheduleFrame();
 if(animating){
  const u=clamp((t-animation.start)/animation.duration,0,1);
  const k=animation.linear?u:u*u*(3-2*u);
  for(const key of ['yaw','pitch','distance','fov'])cam[key]=animation.from[key]+(animation.to[key]-animation.from[key])*k;
  if(animation.eyeFrom){
   const eye=animation.eyeFrom.map((x,i)=>x+(animation.eyeTo[i]-x)*k);
   cam.target=targetFromEye(eye,cam.yaw,cam.pitch,cam.distance);
  }else cam.target=animation.from.target.map((x,i)=>x+(animation.to.target[i]-x)*k);
  if(walking&&animation.gpsSegment){
   gpsPoint=WarehouseLayout.gpsSample(animation.gpsSegment,u);
   const done=gpsDone+animation.gpsSegment.length*u;
   $('route-progress').value=gpsTotal?100*done/gpsTotal:100;
   const distance=$('route-distance');
   const text='Осталось ≈ '+Math.ceil(Math.max(0,gpsTotal-done))+' м';
   if(distance.textContent!==text)distance.textContent=text;
  }
  if(u>=1){
   if(animation.gpsSegment)gpsDone+=animation.gpsSegment.length;
   animation=null;
   if(flight.length)startWalkStep(flight.shift());
   else if(walking)finishRoute();
  }
  dirty=true;
 }
 // Fewer pixels during the walk cut the cost of both material and lightmap sampling.
 // Keep the same resolution during a pause and restore full detail after the walk.
 const firstPerson=walking&&walkView;
 const mobileWalk=firstPerson&&(width<=760||height<=450||touchDisplay.matches);
 const ratio=renderPixelRatio(width,height,devicePixelRatio||1,!!gl,mobileWalk);
 const w=Math.max(1,Math.round(width*ratio)),h=Math.max(1,Math.round(height*ratio));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;dirty=true;}
 if(!dirty)return;
 dirty=false;
 basis=camera();
 if(gl){
  gl.viewport(0,0,w,h);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  for(const key of ['eye','right','up','forward'])gl.uniform3fv(uniforms[key],basis[key]);
  gl.uniform1f(uniforms.aspect,basis.aspect);
  gl.uniform1f(uniforms.zoom,basis.zoom);
  gl.drawArrays(gl.TRIANGLES,0,count);
  drawPallets();
 }else drawCanvas(w,h);

 const gpsXY=gpsPoint&&routePath.length?project([gpsPoint.x,.18,gpsPoint.z],width,height):null;
 if(gpsMarker.hidden!==!gpsXY)gpsMarker.hidden=!gpsXY;
 if(gpsXY){
  gpsMarker.style.left=gpsXY[0]+'px';
  gpsMarker.style.top=gpsXY[1]+'px';
  gpsMarker.style.setProperty('--heading',gpsPoint.angle+'deg');
 }
 for(const m of markers)place(m.el,m.pos,width,height);
 for(const m of landmarkLabels)place(m.el,m.pos,width,height);
 if(selected&&!firstPerson){
  const aisle=streets.find(s=>s.id===selected.street);
  const side=Math.sign((aisle?.x??selected.x)-selected.x);
  const xy=project([selected.x+side*.64,selected.y+.20,selected.z],width,height);
  const off=!xy||xy[0]<45||xy[0]>width-45||xy[1]<24||xy[1]>height-35;
  const x=xy?clamp(xy[0],65,Math.max(65,width-65)):width/2;
  const y=xy?clamp(xy[1],48,Math.max(48,height-45)):55;
  selectionTag.hidden=false;
  selectionTag.classList.toggle('offscreen',off);
  selectionTag.textContent=(off?'Цель: ':'')+(editing&&editIds.length?editIds.join(' + '):selected.id);
  selectionTag.style.left=x+'px';
  selectionTag.style.top=y+'px';
 }else if(!selectionTag.hidden)selectionTag.hidden=true;
}
function targetFromEye(eye,yaw,pitch,distance){return sub(eye,[distance*Math.sin(yaw)*Math.cos(pitch),distance*Math.sin(pitch),distance*Math.cos(yaw)*Math.cos(pitch)]);}
function move(to,duration=550){
 const from={...cam,target:[...cam.target]},destination={...cam,fov:OVERVIEW_FOV,...to,yaw:cam.yaw+wrapAngle((to.yaw??cam.yaw)-cam.yaw)};
 animation={start:performance.now(),duration:matchMedia('(prefers-reduced-motion: reduce)').matches?1:duration,from,to:destination};
 if(to.eye){
  animation.eyeFrom=camera().eye;animation.eyeTo=[...to.eye];
  destination.target=targetFromEye(to.eye,destination.yaw,destination.pitch,destination.distance);
 }
 scheduleFrame();
}
function stopFlight(){const was=walking;flight=[];animation=null;walking=false;hiddenAt=null;pausedAt=null;if(was){invalidate();updateActions();$('route-caption').textContent='Маршрут остановлен';}}
const WALK_SPEEDS=[.5,.75,1,1.25,1.5,2,3];
function validWalkSpeed(value){const n=Number(value);return WALK_SPEEDS.includes(n)?n:3;}
let walkSpeed=3;
try{walkSpeed=validWalkSpeed(localStorage.getItem('warehouse3d.walkSpeed'));}catch{}
function retimeWalk(step,now,speed){
 if(!step||step.phase!=='walk'||step.reducedMotion)return;
 const progress=clamp((now-step.start)/step.duration,0,1);
 step.duration=step.baseDuration/speed;
 step.start=now-progress*step.duration;
}
function setWalkSpeed(value){
 walkSpeed=validWalkSpeed(value);
 $('walk-speed').value=String(walkSpeed);
 retimeWalk(animation,pausedAt??performance.now(),walkSpeed);
 try{localStorage.setItem('warehouse3d.walkSpeed',String(walkSpeed));}catch{}
}
function startWalkStep(step){
 routeStep++;
 if(step.pickGps){
  walkView=false;
  move(step.pose,step.duration/(step.segment?walkSpeed:1));
  if(step.segment){animation.phase='walk';animation.baseDuration=step.duration;animation.reducedMotion=animation.duration===1;animation.linear=true;animation.gpsSegment=step.segment;gpsPoint=WarehouseLayout.gpsSample(step.segment,0);}
  $('route-caption').textContent='Путь к '+selected.id;
  return;
 }
 walkView=step.phase!=='approach';
 move({...step.pose,fov:walkView?WALK_FOV:OVERVIEW_FOV},step.duration/(step.phase==='walk'?walkSpeed:1));
 animation.phase=step.phase;
 if(step.phase==='walk'){
  const [x,,z]=animation.eyeFrom,[tx,,tz]=animation.eyeTo;
  const segment={from:{x,z},to:{x:tx,z:tz},length:Math.hypot(tx-x,tz-z)};
  animation.baseDuration=step.duration;animation.reducedMotion=animation.duration===1;animation.linear=true;animation.gpsSegment=segment;
  gpsPoint=WarehouseLayout.gpsSample(segment,0);
 }
 $('route-caption').textContent=step.phase==='approach'?'К началу маршрута':step.phase==='descend'?'Переход от первого лица':'К '+selected.id+' · от первого лица';
}
function overview(top=false){stopFlight();walkView=false;const fit=wideStreetPose({x:0,z:-.6});move(top?fit:{target:[0,0,-.5],yaw:.24,pitch:.78,distance:Math.max(47,fit.distance)});}
function clearRoute(rebuild=true){stopFlight();routePath=[];gpsPoint=null;gpsDone=0;gpsTotal=0;routeArrived=false;routeStep=0;routeSteps=0;if(rebuild)build();updateNavigationMarkers();updateActions();}
let inventoryReady=false,lastQuery='',linkedOrder=null,resultsExpanded=true,lastClearedCell=null;
let pickTour=null;
let routeView='gps',gestureMode='orbit',recentQueries=[],originExpanded=true,cardCollapsed=false,articlesExpanded=false,detailCellId=null,articleCount=0;
try{
 routeView=localStorage.getItem('warehouse3d.routeView')==='walk'?'walk':'gps';
 gestureMode=localStorage.getItem('warehouse3d.gestureMode.v87')==='pan'?'pan':'orbit';
 const saved=JSON.parse(localStorage.getItem('warehouse3d.recent')||'[]');
 if(Array.isArray(saved))recentQueries=saved.filter(q=>typeof q==='string'&&q.length>0&&q.length<=120).slice(0,6);
}catch{}
function persist(key,value){try{localStorage.setItem('warehouse3d.'+key,value);}catch{}}
function showGuide(open){if(open){showSettings(false);toggleRecent(false);} $('welcome-guide').hidden=!open;$('help-toggle').setAttribute('aria-expanded',String(open));}
$('help-toggle').onclick=()=>showGuide($('welcome-guide').hidden);
$('close-guide').onclick=()=>showGuide(false);
function showSettings(open){if(open){showGuide(false);toggleRecent(false);} $('map-settings').hidden=!open;$('settings-toggle').setAttribute('aria-expanded',String(open));}
$('settings-toggle').onclick=()=>showSettings($('map-settings').hidden);$('close-settings').onclick=()=>showSettings(false);
$('route-view').value=routeView;
$('route-view').onchange=e=>{routeView=e.target.value==='walk'?'walk':'gps';persist('routeView',routeView);};
$('gesture-mode').value=gestureMode;
$('gesture-mode').onchange=e=>{gestureMode=e.target.value==='orbit'?'orbit':'pan';persist('gestureMode.v87',gestureMode);};
function toggleRecent(open){if(open){showGuide(false);showSettings(false);} $('recent-panel').hidden=!open;$('recent-list').hidden=!open;$('recent-toggle').setAttribute('aria-expanded',String(open));}
function renderRecent(){
 $('recent-toggle').hidden=editing||!!pickTour;
 if($('recent-toggle').hidden)toggleRecent(false);
 const list=$('recent-list');list.replaceChildren();
 for(const query of recentQueries){const b=document.createElement('button');b.type='button';b.textContent=query;b.onclick=()=>{$('search').value=query;updateSearchReset();toggleRecent(false);runSearch(query);};list.append(b);}
 if(!recentQueries.length){const empty=document.createElement('div');empty.textContent='История пока пуста.';list.append(empty);}
 if(recentQueries.length){const clear=document.createElement('button');clear.type='button';clear.textContent='Очистить историю';clear.onclick=()=>{recentQueries=[];persist('recent','[]');toggleRecent(false);renderRecent();};list.append(clear);}
}
function rememberQuery(query){
 if(!query)return;
 recentQueries=[query,...recentQueries.filter(q=>q.toLocaleUpperCase()!==query.toLocaleUpperCase())].slice(0,6);
 persist('recent',JSON.stringify(recentQueries));toggleRecent(false);renderRecent();
}
$('recent-toggle').onclick=()=>toggleRecent($('recent-panel').hidden);$('close-recent').onclick=()=>toggleRecent(false);

function linkedHits(){return linkedCellMatches(linkedOrder,inventoryReady);}
function updateShelfEditor(){
 $('edit-mode').setAttribute('aria-pressed',String(editing));$('edit-mode').textContent=editing?'Завершить редактирование':'Редактировать полки';
 $('edit-panel').hidden=!editing;$('navigation-dock').hidden=editing;
 if(!editing)return;
 $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
 const entry=editIds.length?shelfIndex.get(editIds[0]):null;
 $('edit-address').textContent=editIds.length?editIds.join(' + '):'Выберите ячейку';
 $('edit-current').textContent=entry&&entry.ids.length===editIds.length&&entry.ids.every(id=>editIds.includes(id))?({shelf:'Полка',wing:'Крылья',hood:'Капоты',piston:'Поршни',bumper:'Бамперы',headlight:'Фары · 1 ряд',headlightDouble:'Фары · 2 ряда',wingRepair:'Ремкомплекты крыла'}[entry.model]):'Обычная ячейка';
 $('edit-current').hidden=!editIds.length;
 $('edit-upper').disabled=!shelfEditor.extend(shelfDesign,editIds,1);
 $('edit-lower').disabled=!shelfEditor.extend(shelfDesign,editIds,-1);
 $('edit-shelf').disabled=!editIds.length;
 $('edit-wing').disabled=!shelfEditor.canUse(editIds,'wing');
 $('edit-piston').disabled=!shelfEditor.canUse(editIds,'piston');
 $('edit-bumper').disabled=!shelfEditor.canUse(editIds,'bumper');
 $('edit-headlight').disabled=!shelfEditor.canUse(editIds,'headlight');
 $('edit-headlight-double').disabled=!shelfEditor.canUse(editIds,'headlightDouble');
 $('edit-wing-repair').disabled=!shelfEditor.canUse(editIds,'wingRepair');
 $('edit-hood').disabled=!shelfEditor.canUse(editIds,'hood');
 $('edit-reset').disabled=!editIds.some(id=>shelfDesign.some(e=>e.ids.includes(id)));
 $('edit-focus').disabled=!editIds.length;
 $('edit-help').textContent=!editIds.length?'Коснитесь ячейки или найдите адрес.':editIds.length===1&&shelfEditor.canUse(editIds,'hood')?'Капоты или напольный поддон с ремкомплектами.':editIds.length===1?'Крылья, поршни, бамперы и фары: 1 уровень. Капоты: 2.':'Два уровня: полка или капоты. Адреса сохраняются.';
}
function setEditSelection(ids){
 editIds=ids.slice();selected=cells.find(c=>c.id===editIds[0])||null;
 $('edit-status').textContent='';renderCellDetail();build();updateActions();
}
function pickEdit(cell,replace=false){setEditSelection(shelfEditor.pick(shelfDesign,editIds,cell.id,replace));}
function changeShelf(model){
 if(!editing)return;
 const next=shelfEditor.apply(shelfDesign,editIds,model);
 if(!next){$('edit-status').textContent='Нельзя объединить эти уровни. Сначала разделите соседнюю полку.';return;}
 if(JSON.stringify(next)===JSON.stringify(shelfDesign))return;
 rememberDesign();shelfDesign=next;shelfIndex=shelfEditor.index(next);
 const saved=saveDesign(true);
 if(model==='default'&&editIds.length>1)editIds=editIds.slice(0,1);
 build();updateActions();$('edit-status').textContent=saved?'Сохранено на устройстве.':'Изменено, но браузер не сохранил настройки.';
}
function toggleEditor(){
 showSettings(false);const initial=selected;
 if(!editing){
  clearSelection();editing=true;editIds=initial?shelfEditor.group(shelfDesign,initial.id):[];selected=initial||null;
 }else{
  editing=false;editIds=[];renderCellDetail();
 }
 $('edit-status').textContent='';renderCellDetail();build();updateActions();
}
$('edit-mode').onclick=toggleEditor;
$('design-transfer').onclick=()=>{const box=$('design-code');box.hidden=!box.hidden;if(!box.hidden){box.value=JSON.stringify(shelfDesign);box.focus();box.select();}};
$('design-import').onclick=()=>{const box=$('design-code');if(box.hidden){box.hidden=false;box.focus();return;}try{const raw=JSON.parse(box.value);if(!Array.isArray(raw)||shelfEditor.validate(raw).length!==raw.length)throw Error('bad');if(!confirm('Заменить локальную схему вставленным кодом?'))return;if(!replaceDesign(raw,true))throw Error('bad');$('design-sync-status').textContent='Схема импортирована на устройство.';}catch{$('design-sync-status').textContent='Некорректный код схемы.';}};
$('design-publish').onclick=()=>window.WarehouseDesignCloud?.publish();
$('design-load').onclick=()=>window.WarehouseDesignCloud?.load();

$('edit-upper').onclick=()=>{const ids=shelfEditor.extend(shelfDesign,editIds,1);if(ids)setEditSelection(ids);};
$('edit-lower').onclick=()=>{const ids=shelfEditor.extend(shelfDesign,editIds,-1);if(ids)setEditSelection(ids);};
for(const [id,model] of [['edit-shelf','shelf'],['edit-wing','wing'],['edit-hood','hood'],['edit-piston','piston'],['edit-bumper','bumper'],['edit-headlight','headlight'],['edit-headlight-double','headlightDouble'],['edit-wing-repair','wingRepair'],['edit-reset','default']])$(id).onclick=()=>changeShelf(model);
$('edit-focus').onclick=()=>{if(!selected)return;const pose=cellFocusPose(selected);if(!pose)return;const group=editIds.map(id=>cells.find(c=>c.id===id));if(group.length===2){pose.target=[...pose.target];pose.target[1]=(group[0].y+group[1].y)/2;pose.distance=Math.max(pose.distance,3.6);}stopFlight();move(pose,450);};

function select(c){clearRoute(false);selected=c;cardCollapsed=false;renderCellDetail();build();updateNavigationMarkers();updateActions();}
function refreshSearchMatches(query){
 const matches=searchDetails(query);
 hits=matches.map(match=>match.cell);
 renderMatches(new Map(matches.map(match=>[match.cell,match.line])));
}
function renderMatches(lines){
 const result=$('results'),fragment=document.createDocumentFragment();
 result.classList.toggle('with-details',!!lines&&hits.length>1);
 for(const c of hits){
  const b=document.createElement('button');b.type='button';b.textContent=c.id;b.dataset.cellId=c.id;
  const line=lines?.get(c);
  if(line){
   const detail=document.createElement('span');detail.className='match-line';detail.textContent=line;b.append(detail);
  }
  b.onclick=()=>{resultsExpanded=false;if(c!==selected)select(c);else updateSearchChooser();focusSelected();$('focus-cell').focus();};
  fragment.append(b);
 }
 result.replaceChildren(fragment);
}
function updateSearchChooser(){
 const multiple=hits.length>1;
 $('result-panel').hidden=!lastQuery||(!multiple&&!!selected);
 $('results').hidden=!multiple||!resultsExpanded;
 $('toggle-results').hidden=!multiple;
 $('toggle-results').textContent=multiple?(selected?'Другие адреса · ':'Выберите ячейку · ')+hits.length+(resultsExpanded?' ▴':' ▾'):'';
 $('toggle-results').setAttribute('aria-expanded',String(multiple&&resultsExpanded));
 $('result-count').hidden=multiple;
 $('result-count').textContent='Результат поиска';
 $('message').hidden=multiple;
 for(const b of $('results').children){const active=b.dataset.cellId===selected?.id;b.setAttribute('aria-pressed',String(active));if(active&&resultsExpanded){const list=$('results');if(b.offsetTop<list.scrollTop)list.scrollTop=b.offsetTop;else if(b.offsetTop+b.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=b.offsetTop+b.offsetHeight-list.clientHeight;}}
}
function focusSelected(){
 if(!selected)return;
 cardCollapsed=false;updateActions();
 const pose=cellFocusPose(selected);if(!pose)return;
 stopFlight();walkView=false;move(pose,450);
}
$('toggle-results').onclick=()=>{resultsExpanded=!resultsExpanded;updateSearchChooser();invalidate();};
$('focus-cell').onclick=focusSelected;
function refreshInventory(data,ready){
 const wasReady=inventoryReady,previous=selected,oldHits=hits,oldItems=cells.map(c=>c.items);
 inventoryReady=ready;const stats=applyInventory(ready?data:null);
 const omitted=ready?WarehouseLayout.unmappedAddresses(data):[];
 $('stock-badge').title=omitted.length?'В основной базе есть записи вне 3D-схемы: '+omitted.join(', ')+'.':'Заполненность физических адресов 3D-карты';
 $('stock-badge').textContent=(ready?stats.occupied+' / '+stats.total+' занято':cells.length+' ячеек')+(omitted.length?' · '+omitted.length+' вне карты':'');
 const inventoryChanged=wasReady!==ready||cells.some((c,i)=>c.items!==oldItems[i]);
 if(!inventoryChanged)return;
 if(lastQuery){
  if(linkedOrder){hits=linkedHits();renderMatches();}else refreshSearchMatches(lastQuery);
  if(selected&&!hits.includes(selected)){clearRoute(false);selected=null;resultsExpanded=true;}
  if(!selected&&hits.length===1){clearRoute(false);selected=hits[0];}else if(!selected&&hits.length>1)resultsExpanded=true;
  
  $('message').textContent=ready?(hits.length?'Найдено: '+hits.length:linkedOrder?'Артикул не найден в текущих остатках. Проверьте адрес в заказе.':'Совпадений нет.'):'Для поиска товара необходимо подключение.';
 }
 renderCellDetail();
 const geometryChanged=wasReady!==ready||previous!==selected||oldHits.length!==hits.length||oldHits.some((c,i)=>c!==hits[i])||cells.some((c,i)=>!!c.items.length!==!!oldItems[i].length);
 if(geometryChanged)build();else invalidate();
 updateNavigationMarkers();updateActions();
}
window.WarehouseInventory={refresh:refreshInventory};
function runSearch(q){
 if(pickTour&&!editing)exitPickTour();
 if(!$('welcome-guide').hidden)showGuide(false);
 if(editing){const c=cells.find(c=>c.id===WarehouseLayout.normalizeAddress(q));if(c){pickEdit(c,true);$('edit-focus').onclick();}else $('edit-status').textContent='Введите существующий адрес ячейки, например S3-K-7.';return;}
 linkedOrder=null;resultsExpanded=true;clearRoute(false);selected=null;lastQuery=q.trim().slice(0,120);rememberQuery(lastQuery);refreshSearchMatches(lastQuery);
 if(hits.length===1){select(hits[0]);focusSelected();return;}
 $('message').textContent=hits.length?'Выберите нужную ячейку.':/^[SС]\s*[1-5][\s,;–—-]*[A-ZАВСЕНК]/iu.test(lastQuery)?'Такой ячейки нет. Проверьте адрес (например, S3-K-7).':inventoryReady?'Ничего не найдено. Проверьте артикул или название.':'Для поиска товара войдите через Google. Адрес ячейки можно искать без входа.';
 renderCellDetail();build();updateNavigationMarkers();updateActions();
}
function hasStreetOrigin(){return !!origin&&streets.some(s=>s.id===origin.id);}
function updatePickPanel(){
 const panel=$('pick-tour');panel.hidden=!pickTour||editing;
 if(!pickTour)return;
 const stop=pickTour.stops[0],done=pickTour.total-pickTour.remaining.length;
 $('pick-tour-title').textContent=stop?'Сборка · '+done+'/'+pickTour.total+' поз. · '+stop.cell.id:pickTour.remaining.length?'Сборка заказа · '+done+'/'+pickTour.total+' поз.':pickTour.total?'Маршрут пройден · '+done+'/'+pickTour.total:'Нет товаров с адресами';
 const list=$('pick-tour-items');list.replaceChildren();
 for(const item of stop?.items||[]){
  const line=document.createElement('div');line.textContent=item.article+' × '+item.quantity+' шт.';list.append(line);
 }
 $('pick-tour-note').textContent=stop?'Осталось ячеек: '+pickTour.stops.length+' · Проверьте наличие.':pickTour.remaining.length?'Укажите свою улицу, чтобы построить маршрут сборки.':'Вернитесь в заказ и отметьте фактически собранные позиции.';
 if(pickTour.missing.length)$('pick-tour-note').textContent+=' Без адреса: '+pickTour.missing.map(item=>item.article).join(', ');
 const next=$('pick-tour-next');next.hidden=!stop;next.disabled=walking;
}
function replanPickTour(){
 if(!pickTour)return;
 pickTour.stops=WarehouseLayout.planPickTour(pickTour.remaining,hasStreetOrigin()?origin:null,route);
 // A whole order can have several target racks; show them while the current
 // cell is selected and clearly keep the checklist separate from inventory.
 hits=pickTour.stops.map(stop=>stop.cell);
 selected=pickTour.stops[0]?.cell||null;lastQuery='';linkedOrder=null;
 clearRoute(false);renderCellDetail();build();updateActions();
}
function finishPickStop(){
 if(!pickTour||walking||!pickTour.stops.length)return;
 const stop=pickTour.stops[0],last=stop.path.at(-1);
 pickTour.remaining=pickTour.remaining.filter(item=>!stop.items.includes(item));
 origin={id:stop.cell.street,name:stop.cell.id,x:last.x,z:last.z};
 replanPickTour();
 if(selected)flyRoute();
}
function exitPickTour(){
 if(!pickTour)return;
 pickTour=null;hits=[];selected=null;clearRoute(false);renderCellDetail();build();updateActions();
}
$('pick-tour-next').onclick=finishPickStop;
$('pick-tour-exit').onclick=exitPickTour;
function updateActions(){
 updateShelfEditor();updatePickPanel();
 $('recent-toggle').hidden=editing||!!pickTour;if($('recent-toggle').hidden)toggleRecent(false);
 $('route-origin').value=hasStreetOrigin()?origin.id:'';$('route-origin').disabled=walking;
 for(const street of streets){const b=$('street-'+street.id);b.setAttribute('aria-pressed',String(hasStreetOrigin()&&origin.id===street.id));b.disabled=walking;}
 $('location-step').hidden=!(selected||pickTour?.remaining.length)||walking;
 $('origin-label').textContent=hasStreetOrigin()?'Откуда: '+origin.id+' · изменить ▾':'Откуда идём? Выберите улицу';
 $('origin-label').setAttribute('aria-expanded',String(originExpanded||!hasStreetOrigin()));
 $('street-buttons').hidden=hasStreetOrigin()&&!originExpanded;
 $('article-toggle').hidden=!selected||walking;
 $('article-toggle').textContent=inventoryReady?'Товары ('+articleCount+')'+(articlesExpanded?' ▴':' ▾'):'Товары '+(articlesExpanded?'▴':'▾');
 $('article-toggle').setAttribute('aria-expanded',String(articlesExpanded));
 $('article-fallback').hidden=!articlesExpanded||walking;
 $('cell-articles').hidden=!selected||editing||walking;
 $('collapse-card').hidden=!selected&&!pickTour;
 $('collapse-card').textContent=cardCollapsed?'⌃':'⌄';
 $('collapse-card').setAttribute('aria-expanded',String(!cardCollapsed));
 $('collapse-card').setAttribute('aria-label',cardCollapsed?'Развернуть карточку':'Свернуть карточку');
 $('route-content').hidden=cardCollapsed||(!selected&&!pickTour&&!lastClearedCell);
 $('navigation-dock').dataset.state=selected?'selected':pickTour?'tour':'idle';
 $('navigation-dock').dataset.collapsed=String(cardCollapsed);

 $('route-view').disabled=walking;
 $('reset-cell').hidden=!selected||!!pickTour||walking;
 $('route-cell').hidden=!selected;

 // Direct taps and single matches need only the anchored cell popup.
 // Multiple search addresses or a failed search use an out-of-flow overlay.
 updateSearchChooser();
 $('restore-cell').hidden=!!selected||!lastClearedCell||!!lastQuery||!!pickTour;
 $('restore-cell').textContent=lastClearedCell?'↶ '+lastClearedCell:'';
 $('restore-cell').setAttribute('aria-label','Вернуть выделение '+(lastClearedCell||''));
 $('focus-cell').hidden=!selected||walking;
 $('focus-cell').disabled=walking;
 $('route-cell').disabled=!walking&&(!selected||!hasStreetOrigin());
 $('route-cell').textContent=walking?'■ Остановить маршрут':routeArrived?'Показать путь ещё раз':'Проложить маршрут';
 $('pause-route').hidden=!walking;
 $('pause-route').textContent=pausedAt===null?'Пауза':'Продолжить';
 $('clear-route').hidden=!routePath.length||walking;
 const distance=selected&&hasStreetOrigin()?routeDistance(route(origin,selected)):0;
 $('route-distance').hidden=!(selected&&hasStreetOrigin());if(!walking||gpsDone===0&&!animation?.gpsSegment)$('route-distance').textContent=routeArrived?'Маршрут показан':'≈ '+Math.round(distance)+' м по схеме';
 $('route-progress').hidden=!walking;if(!walking)$('route-progress').value=routeArrived?100:0;
 if(!walking)$('route-caption').textContent=routeArrived&&selected?'Место забора · '+selected.id:!selected?(pickTour?.remaining.length?'Выберите улицу':hits.length>1?'Выберите ячейку из списка':pickTour?'Сборка завершена':'Найдите товар или коснитесь ячейки'): 'Ячейка '+selected.id;
}
// Entrance-facing initial view: match the reference portrait framing.
function entryStartupPose(){
 const rect=canvas.getBoundingClientRect();
 const aspect=(rect.width||canvas.clientWidth||380)/Math.max(1,rect.height||canvas.clientHeight||640);
 return {target:[-4.78,0,2.23],yaw:-1.551,pitch:.761,distance:28.72*Math.max(1,.59/Math.max(.25,aspect))};
}
function wideStreetPose(p){const rect=canvas.getBoundingClientRect();const w=rect.width||canvas.clientWidth||window.innerWidth||380,h=rect.height||canvas.clientHeight||window.innerHeight||640;return streetOverviewPose(p,Math.max(.25,w/Math.max(1,h)),HALF_FOV);}
function navigationDistance(width,height){const aspect=Math.max(.25,canvas.clientWidth/Math.max(1,canvas.clientHeight));return Math.max(height,width/aspect)/(2*Math.tan(HALF_FOV));}
function finishRoute(){
 walking=false;
 walkView=false;
 routeArrived=true;
 gpsPoint=null;
 updateActions();
 if(!selected)return;
 $('message').textContent='На месте: '+selected.id;
 const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
 const pose=WarehouseLayout.arrivalPose(selected,aspect);
 move(pose,850);
}
function flyRoute(){
 if(editing)return;
 if(walking){stopFlight();return;}
 if(!selected)return;
 cardCollapsed=false;
 if(!hasStreetOrigin()){$('route-caption').textContent='Сначала выберите свою улицу S1–S5';$('street-S1').focus();return;}
 stopFlight();routePath=route(origin,selected);
 let plan;
 if(routeView==='gps'||routePath.length<2){
  const gps=WarehouseLayout.gpsPlan(routePath,selected,canvas.clientWidth/Math.max(1,canvas.clientHeight),HALF_FOV);
  if(!gps)return;
  plan=[{pose:gps.pose,duration:600,pickGps:true},...gps.segments.map(segment=>({pose:gps.pose,duration:Math.max(400,segment.length*440),segment,pickGps:true}))];
 }else plan=walkingPlan(origin,selected,route,streets);
 if(!plan.length)return;
 walking=true;routeArrived=false;routeStep=0;walkView=false;gpsDone=0;gpsTotal=routeDistance(routePath);
 gpsPoint={...routePath[0],angle:0};
 flight=plan;
 routeSteps=flight.length;build();updateNavigationMarkers();updateActions();startWalkStep(flight.shift());
 $('message').textContent='Маршрут: '+origin.name+' → '+selected.id;
}
function updateNavigationMarkers(){for(const m of markers)m.el.setAttribute('aria-pressed',String(m.point.id===origin?.id));}
function choosePoint(p,moveCamera=true){const cameraMove=!moveCamera&&!walking&&!pickTour?animation:null;clearRoute(false);walkView=false;origin=p;originExpanded=!hasStreetOrigin();if(pickTour)replanPickTour();build();updateNavigationMarkers();updateActions();if(moveCamera)move(wideStreetPose(p),650);else if(cameraMove){animation=cameraMove;invalidate();}$('message').textContent='Точка отправления: '+p.name+'. '+(!hasStreetOrigin()?'Для маршрута выберите S1–S5.':selected?'Можно проложить путь.':'Найдите ячейку.');}
function clearSelection(){if(pickTour&&!editing){exitPickTour();return;}if(editing){setEditSelection([]);$('search').value='';updateSearchReset();return;}if(selected)lastClearedCell=selected.id;resultsExpanded=true;clearRoute(false);selected=null;renderCellDetail();selectionTag.hidden=true;hits=[];lastQuery='';linkedOrder=null;$('results').hidden=true;$('search').value='';updateSearchReset();$('message').textContent='Выделение снято.';build();updateNavigationMarkers();updateActions();}
function restoreLastCell(){
 if(selected||!lastClearedCell||lastQuery)return;
 const cell=cells.find(c=>c.id===lastClearedCell);if(!cell)return;
 // Restore the physical address only, never a stale article match or old route.
 linkedOrder=null;hits=[];lastQuery='';resultsExpanded=true;
 $('search').value='';updateSearchReset();renderMatches();select(cell);
}
$('pause-route').onclick=()=>{
 if(!walking||!animation)return;
 const now=performance.now();
 if(pausedAt===null){pausedAt=now;$('route-caption').textContent='На паузе · '+selected.id;}
 else{animation.start+=now-pausedAt;pausedAt=null;$('route-caption').textContent='К '+selected.id+' · путь по схеме';scheduleFrame();}
 $('pause-route').textContent=pausedAt===null?'Пауза':'Продолжить';
};
$('restore-cell').onclick=restoreLastCell;
$('clear-selection').onclick=clearSelection;$('reset-cell').onclick=clearSelection;$('route-cell').onclick=flyRoute;$('clear-route').onclick=()=>{clearRoute();$('message').textContent='Маршрут убран.';};
function updateSearchReset(){$('reset-search').hidden=!$('search').value;}
$('search').addEventListener('input',updateSearchReset);
$('reset-search').onclick=()=>{clearSelection();releaseSearchFocus();};
document.addEventListener('keydown',e=>{if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.key==='/'&&!e.target.closest?.('input,select,textarea,[contenteditable]')){e.preventDefault();$('search').focus();$('search').select();return;}
 if(e.key!=='Escape'||e.target.closest?.('textarea,select'))return;
 if(resultsExpanded&&hits.length>1&&document.activeElement!==$('search')){e.preventDefault();resultsExpanded=false;updateSearchChooser();$('toggle-results').focus();invalidate();return;}if(document.activeElement===$('search'))releaseSearchFocus();else if(selected||lastQuery||routePath.length){e.preventDefault();clearSelection();}});
$('search-form').onsubmit=e=>{e.preventDefault();releaseSearchFocus();if(!$('search').value.trim()){clearSelection();return;}runSearch($('search').value);};$('overview').onclick=()=>overview();$('top').onclick=()=>overview(true);function zoom(f){stopFlight();cam.distance=clamp(cam.distance*f,2.8,Math.max(100,wideStreetPose({x:12.4,z:3}).distance*1.25));invalidate();}$('plus').onclick=()=>zoom(.8);$('minus').onclick=()=>zoom(1.25);
function rayPick(x,y){const rect=canvas.getBoundingClientRect();let nx=2*(x-rect.left)/rect.width-1,ny=1-2*(y-rect.top)/rect.height;const dir=norm(add(add(basis.forward,mul(basis.right,nx*basis.aspect/basis.zoom)),mul(basis.up,ny/basis.zoom)));let best=Infinity,hit=null;for(const c of cells){let lo=0,hi=Infinity;for(let i=0;i<3;i++){let center=[c.x,c.y,c.z][i],size=[c.w,c.h,c.d][i]/2,origin=basis.eye[i];if(Math.abs(dir[i])<1e-8){if(origin<center-size||origin>center+size){hi=-1;break;}continue;}let a=(center-size-origin)/dir[i],b=(center+size-origin)/dir[i];lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}if(lo<=hi&&lo<best){best=lo;hit=c;}}if(editing){if(hit)pickEdit(hit);else setEditSelection([]);return;}if(pickTour){if(hit===selected)focusSelected();return;}if(hit){hits=[];lastQuery='';linkedOrder=null;$('search').value='';updateSearchReset();$('results').hidden=true;$('message').textContent='Выбрано на модели.';select(hit);}}
// Pan in the camera's viewing plane, including world height when tilted.
function pan(dx,dy){
 const scale=2*cam.distance*Math.tan(cam.fov*Math.PI/360)/Math.max(1,canvas.clientHeight);
 const {right,up}=cameraAxes(cam.yaw,cam.pitch);
 cam.target=add(cam.target,add(mul(right,-dx*scale),mul(up,dy*scale)));
 invalidate();
}
function constrainTouchTarget(){
 const bounds=[[-20,20],[-3,9],[-23,15]];
 cam.target=cam.target.map((v,i)=>clamp(v,bounds[i][0],bounds[i][1]));
}
function planeOffset(state,point,width,height){
 const axes=cameraAxes(state.yaw,state.pitch);
 const scale=2*state.distance*Math.tan((state.fov??OVERVIEW_FOV)*Math.PI/360)/Math.max(1,height);
 return add(mul(axes.right,(point.x-width/2)*scale),mul(axes.up,(height/2-point.y)*scale));
}
function pinchAt(state,point,width,height,ratio){
 const anchor=add(state.target,planeOffset(state,point,width,height));
 state.distance=clamp(state.distance*ratio,2.8,Math.max(100,wideStreetPose({x:12.4,z:3}).distance*1.25));
 state.target=sub(anchor,planeOffset(state,point,width,height));
}
// Orbit sensitivity follows viewport height (like standard orbit controls),
// bounded so a small landscape viewport cannot make rotation excessively fast.
function orbitDrag(dx,dy){
 const speed=clamp(Math.PI/Math.max(1,canvas.clientHeight),.003,.006);
 cam.yaw=wrapAngle(cam.yaw-dx*speed);
 cam.pitch=clamp(cam.pitch+dy*speed*.85,0,Math.PI/2);invalidate();
}
const POINT_DOUBLE_TAP_MS=350;
function tapPoint(point){
 const now=performance.now();
 if(animation?.tapPoint===point && now<=animation.start){
  const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
  move({target:[point.x,.65,point.z],distance:Math.max(6,3/Math.max(.25,aspect)),
        yaw:point.id==='entry'?Math.PI/2:0,pitch:.77},480);
  return;
 }
 choosePoint(point);
 // Keep the marker under the finger until the second tap can be recognized.
 animation.tapPoint=point;
 animation.start=performance.now()+POINT_DOUBLE_TAP_MS;
}
const touch=WarehouseTouch.createInput(action=>{
 if(action.kind==='tap'){const point=points.find(p=>p.id===action.pointId);if(point)tapPoint(point);else if(basis)rayPick(action.x,action.y);return;}
 stopFlight();
 if(action.kind==='orbit'){if(action.pointerType==='touch'&&gestureMode==='pan'){pan(action.dx,action.dy);constrainTouchTarget();}else orbitDrag(action.dx,action.dy);}
 else if(action.kind==='mousePan'){pan(action.dx,action.dy);constrainTouchTarget();}
 else if(action.kind==='pan'){const gain=WarehouseTouch.panGain(cam.distance);pan(action.dx*gain,action.dy*gain);constrainTouchTarget();}
 else if(action.kind==='pinch'){
  const rect=canvas.getBoundingClientRect();
  pinchAt(cam,{x:action.center.x-rect.left,y:action.center.y-rect.top},canvas.clientWidth,canvas.clientHeight,Math.pow(action.ratio,.72));constrainTouchTarget();
 }else if(action.kind==='twist')cam.yaw=wrapAngle(cam.yaw+action.angle*.8);
 invalidate();
});
function flushGesture(){touch.flush(performance.now());}
const pointer=e=>({x:e.clientX,y:e.clientY,button:e.button,type:e.pointerType,shift:e.shiftKey});
// Canvas and navigation labels share a pointer surface. The original
// label is only activated on a confirmed single tap, never during a pinch.
// PreventDefault in the camera gesture handler suppresses native focus changes.
function releaseSearchFocus(){
 const input=$('search');
 if(document.activeElement===input)input.blur();
}
// Dismiss the keyboard even when touching navigation controls on the map,
// without consuming the first pointer or clearing the query/selected cell.
stage.addEventListener('pointerdown',releaseSearchFocus,{capture:true});
stage.addEventListener('pointerdown',e=>{
 const pin=e.target.closest?.('.scene-pin');
 if(e.target!==canvas&&!pin)return;
 showGuide(false);toggleRecent(false);showSettings(false);
 if(e.pointerType==='mouse'&&e.button!==0&&e.button!==2)return;
 e.preventDefault();
 if(e.pointerType==='mouse')canvas.focus({preventScroll:true});
 if(resultsExpanded&&hits.length>1){resultsExpanded=false;updateSearchChooser();invalidate();}
 if(touch.active()&&animation?.tapPoint)delete animation.tapPoint;
 flushGesture();
 touch.down(e.pointerId,{...pointer(e),pointId:pin?.dataset.pointId||null});
 try{stage.setPointerCapture(e.pointerId);}catch{}
 scheduleFrame();
});
stage.addEventListener('pointermove',e=>{if(touch.has(e.pointerId)){touch.move(e.pointerId,{x:e.clientX,y:e.clientY});scheduleFrame();}});
function finishPointer(e,cancel=false){touch.up(e.pointerId,{x:e.clientX,y:e.clientY},performance.now(),cancel);}
stage.addEventListener('pointerup',e=>finishPointer(e));
stage.addEventListener('pointercancel',e=>finishPointer(e,true));
stage.addEventListener('lostpointercapture',e=>finishPointer(e,true));
window.addEventListener('blur',()=>touch.reset());
document.addEventListener('visibilitychange',()=>{if(document.hidden){touch.reset();if(animation&&pausedAt===null)hiddenAt=performance.now();}else{if(animation&&hiddenAt!==null)animation.start+=performance.now()-hiddenAt;hiddenAt=null;invalidate();}});
canvas.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 const arrow={ArrowLeft:[35,0],ArrowRight:[-35,0],ArrowUp:[0,35],ArrowDown:[0,-35]}[e.key];
 if(arrow){e.preventDefault();stopFlight();if(e.shiftKey)orbitDrag(...arrow);else{pan(...arrow);constrainTouchTarget();}}
 else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();if(e.key==='Home')overview();else zoom(e.key==='-'?1.25:.8);}
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('wheel',e=>{if(e.target!==canvas&&!e.target.closest?.('.scene-pin'))return;e.preventDefault();stopFlight();
 const rect=canvas.getBoundingClientRect(),unit=e.deltaMode===1?16:e.deltaMode===2?rect.height:1;
 pinchAt(cam,{x:e.clientX-rect.left,y:e.clientY-rect.top},rect.width,rect.height,Math.exp(clamp(e.deltaY*unit,-600,600)*.001));constrainTouchTarget();invalidate();},{passive:false});
$('walk-speed').value=String(walkSpeed);$('walk-speed').onchange=e=>setWalkSpeed(e.target.value);
for(const street of streets)$('street-'+street.id).onclick=()=>{choosePoint(points.find(p=>p.id===street.id),false);};
$('origin-label').onclick=()=>{if(!hasStreetOrigin())return;originExpanded=!originExpanded;updateActions();};
$('article-toggle').onclick=()=>{articlesExpanded=!articlesExpanded;updateActions();};
$('collapse-card').onclick=()=>{cardCollapsed=!cardCollapsed;updateActions();};
$('route-origin').onchange=e=>{const point=points.find(p=>p.id===e.target.value&&streets.some(s=>s.id===p.id));if(point)choosePoint(point,false);else{clearRoute(false);origin=null;originExpanded=true;build();updateNavigationMarkers();updateActions();}};
const incoming=mapLinkQuery(location.search),picking=WarehouseLayout.parsePickTargets(location.search);
if(picking.targets.length||picking.missing.length){
 pickTour={remaining:picking.targets,total:picking.targets.length,missing:picking.missing,stops:[]};
 replanPickTour();
}else if(incoming.addresses.length||incoming.article){
 linkedOrder=incoming;resultsExpanded=true;lastQuery=incoming.article||incoming.addresses[0].id;$('search').value=lastQuery;
 hits=linkedHits();renderMatches();
 if(hits.length){if(hits.length===1)selected=hits[0];renderCellDetail();$('message').textContent='Из заказа · '+hits.length+' адрес(а)';}
 else{$('message').textContent='После подключения к Warehouse Map проверим точный артикул.';}
}
updateSearchReset();toggleRecent(false);renderRecent();showSettings(false);
 showGuide(false);
 build();updateNavigationMarkers();updateActions();
 // Start facing the entrance, without selecting a route origin.
 Object.assign(cam,entryStartupPose());
 if(selected&&!pickTour)focusSelected();
// Idle map does not run a permanent animation loop. Resize and restore wake it.
if(typeof ResizeObserver==='function')new ResizeObserver(invalidate).observe(stage);
window.addEventListener('resize',invalidate);
window.visualViewport?.addEventListener('resize',invalidate);
canvas.addEventListener('webglcontextlost',e=>{
 e.preventDefault();contextLost=true;stopFlight();touch.reset();
 $('error').hidden=false;$('error').textContent='Графический контекст потерян. Восстанавливаем карту…';
});
canvas.addEventListener('webglcontextrestored',()=>{
 try{contextLost=false;initGL();build();$('error').hidden=true;invalidate();}
 catch(e){contextLost=true;$('error').hidden=false;$('error').textContent='Не удалось восстановить 3D. Обновите страницу.';}
});
scheduleFrame();
})();
