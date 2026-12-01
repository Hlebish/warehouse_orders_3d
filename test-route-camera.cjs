'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Run the real application with a minimal browser surface and a controlled clock.
// Export closure state only in this test's in-memory copy of app.js.
function fixture(width=390,height=720,reducedMotion=false,search='',dpr=1){
 let now=0;
 const elements=new Map(),uniforms=new Map();
 class Element{
  constructor(){this.children=[];this.hidden=false;this.value='';this.dataset={};this.style={setProperty(){}};this.classList={add(){},remove(){},toggle(){}};this.clientWidth=width;this.clientHeight=height;this.width=width;this.height=height;this.offsetWidth=80;this.offsetHeight=24;this.scrollTop=0;}
  addEventListener(){}
  setAttribute(name,value){this[name]=value;}
  appendChild(child){this.children.push(child);return child;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children.flatMap(child=>child.fragment?child.children:[child]);}
  getBoundingClientRect(){return {left:0,top:0,right:width,bottom:height,width,height};}
  getClientRects(){return [this.getBoundingClientRect()];}
  querySelector(selector){return element(selector);}
  focus(){document.activeElement=this;}
  blur(){document.activeElement=null;}
  select(){}
 }
 const element=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const gl=new Proxy({
  getShaderParameter:()=>true,getProgramParameter:()=>true,
  getAttribLocation:()=>0,getUniformLocation:(_,name)=>name,
  createShader:()=>({}),createProgram:()=>({}),createBuffer:()=>({}),
  uniform1f:(name,value)=>uniforms.set(name,value),
  uniform3fv:(name,value)=>uniforms.set(name,Array.from(value))
 },{get:(object,key)=>key in object?object[key]:(()=>{})});
 element('gl').getContext=type=>type==='webgl'?gl:null;
 const document={hidden:false,activeElement:null,getElementById:element,createElement:()=>new Element(),createDocumentFragment:()=>Object.assign(new Element(),{fragment:true}),addEventListener(){}};
 const storage=new Map([['warehouse3d.origin','S4']]);
 const sandbox={console,document,URLSearchParams,performance:{now:()=>now},devicePixelRatio:dpr,location:{search},
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
  requestAnimationFrame(){},matchMedia:()=>({matches:reducedMotion}),
  innerWidth:width,innerHeight:height,addEventListener(){},visualViewport:{addEventListener(){}}
 };
 sandbox.window=sandbox;
 const context=vm.createContext(sandbox);
 for(const file of ['layout.js','shelf-models.js','touch-controls.js','material-textures.js','warehouse-lighting.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context,{filename:file});
 const source=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
 const hook=`globalThis.routeTest={cam,camera,frame,flyRoute,startWalkStep,stopFlight,overview,setWalkSpeed,select,choosePoint,touch,get state(){return {origin,selected,animation,flight,walking,walkView,gpsDone,gpsTotal,pausedAt,routeArrived};}};`;
 assert.match(source,/\}\)\(\);\s*$/);
 vm.runInContext(source.replace(/\}\)\(\);\s*$/,hook+'})();'),context,{filename:'app.js'});
 const api=context.routeTest;
 assert(api,'application must initialize successfully');
 const tick=value=>{now=value;api.frame(now);};
 tick(0);
 return {api,inventory:context.WarehouseInventory,shelves:context.WarehouseShelves,layout:context.WarehouseLayout,element,uniforms,tick,get now(){return now;},
  complete(){const step=api.state.animation;assert(step,'expected active animation');tick(step.start+step.duration+0.01);}
 };
}

const near=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-7,`${message}: ${actual} != ${expected}`);
const sameEye=(actual,expected,message)=>actual.forEach((value,i)=>near(value,expected[i],`${message} [${i}]`));
const eye=app=>Array.from(app.api.camera().eye);
function start(app,originId='S1',cellId='S5-A-1'){
 const origin=app.layout.points.find(point=>point.id===originId),cell=app.layout.cells.find(cell=>cell.id===cellId);
 app.api.choosePoint(origin);
 app.api.select(cell);
 app.api.flyRoute();
 assert(app.api.state.walking);
 return app.layout.route(origin,cell);
}

for(const [width,height] of [[390,720],[1200,680]]){
 const app=fixture(width,height,false,'',3);
 const canvas=app.element('gl'),overviewPixels=canvas.width*canvas.height;
 const route=start(app),total=app.layout.routeDistance(route);
 assert.equal(app.api.state.animation.phase,'approach');
 app.complete();
 assert.equal(app.api.state.animation.phase,'descend');
 const descent=app.api.state.animation;
 app.tick(descent.start+descent.duration/2);
 assert(app.api.cam.fov>65&&app.api.cam.fov<110,'descent widens the lens smoothly');
 app.complete();
 const walkPixels=canvas.width*canvas.height;
 if(width===390)assert(walkPixels<=1200000&&walkPixels<overviewPixels/2,'limit high-density rendering on the mobile walk');
 else assert.equal(walkPixels,overviewPixels,'keep desktop rendering resolution');
 let testedTiming=false,walks=0,turns=0,steps=0,distanceDone=0;
 while(app.api.state.walking){
  assert(++steps<30,'route should finish');
  const step=app.api.state.animation;
  assert(step);
  const atStart=eye(app);
  if(step.phase==='walk'||step.phase==='turn'){
   if(step.phase==='walk')walks++;else turns++;
   const from=route[walks-1],to=route[walks];
   const length=step.phase==='walk'?Math.hypot(to.x-from.x,to.z-from.z):0;
   for(const fraction of [.25,.5,.75]){
    app.tick(step.start+step.duration*fraction);
    const current=eye(app);
    near(current[1],1.68,'walking camera stays at eye height');
    near(app.api.cam.fov,110,'first-person FOV');
    near(app.uniforms.get('zoom'),1/Math.tan(110*Math.PI/360),'renderer uses wide projection');
    if(step.phase==='turn')sameEye(current,atStart,'turn keeps the eye at the aisle corner');
    else{
     near(current[0],from.x+(to.x-from.x)*fraction,'camera follows route x');
     near(current[2],from.z+(to.z-from.z)*fraction,'camera follows route z');
     near(Number(app.element('route-progress').value),100*(distanceDone+length*fraction)/total,'progress follows distance walked');
    }
   }
   if(step.phase==='walk'&&!testedTiming){
    testedTiming=true;
    const before=eye(app),progress=Number(app.element('route-progress').value);
    app.element('pause-route').onclick();
    app.tick(app.now+1250);
    assert.equal(canvas.width*canvas.height,walkPixels,'pause keeps the same render resolution');
    sameEye(eye(app),before,'pause freezes camera');
    near(Number(app.element('route-progress').value),progress,'pause freezes progress');
    app.element('pause-route').onclick();
    app.tick(app.now);
    sameEye(eye(app),before,'resume keeps current position');
    app.api.setWalkSpeed(1.5);
    app.tick(app.now);
    sameEye(eye(app),before,'changing speed keeps current position');
    near(Number(app.element('route-progress').value),progress,'changing speed keeps progress');
   }
   if(step.phase==='walk')distanceDone+=length;
  }
  app.complete();
 }
 assert(walks>=2&&turns>=1,'cross-street route exercises walking and turning');
 assert.equal(walks,route.length-1,'camera traverses every segment');
 assert(testedTiming);
 assert(app.api.state.routeArrived);
 near(Number(app.element('route-progress').value),100,'arrival progress');
 app.complete();
 near(app.api.cam.fov,65,'arrival restores normal lens');
 assert.equal(canvas.width*canvas.height,overviewPixels,'arrival restores normal rendering resolution');

 start(app,'S5','S1-A-10');
 app.complete();app.complete();
 const step=app.api.state.animation;
 app.tick(step.start+step.duration/2);
 const stopped=eye(app);
 app.api.stopFlight();
 app.tick(app.now+500);
 sameEye(eye(app),stopped,'stop preserves current first-person position');
 near(app.api.cam.fov,110,'stopped first-person view retains wide lens');
 app.api.overview();app.complete();
 near(app.api.cam.fov,65,'overview restores normal lens');
 assert(eye(app).every(Number.isFinite));
}

// Reduced-motion mode must still complete every camera stage and restore overview.
{
 const app=fixture(390,720,true);
 start(app,'S3','S3-K-7');
 let steps=0;
 while(app.api.state.walking){assert(++steps<30);app.complete();}
 assert(app.api.state.routeArrived);
 app.complete();
 near(app.api.cam.fov,65,'reduced-motion arrival restores lens');
}
console.log('Route camera passed: first person, wide FOV, fixed-eye turns, pause, speed, stop, arrival, overview and reduced motion.');

for(const search of ['', '?cell=S3-K-7', '?article=ABC']){
 const app=fixture(390,720,false,search);
 assert.equal(app.element('route-origin').value,'S1');
 if(search.includes('cell=')){
  assert.equal(app.api.state.selected.id,'S3-K-7');
  app.api.choosePoint(app.layout.points.find(p=>p.id==='S2'));
  app.api.select(app.layout.cells.find(c=>c.street==='S5'));
  assert.equal(app.api.state.origin.id,'S2');
 }
}

{
 const app=fixture();
 function tap(point,type){
  const pointer={x:100,y:100,button:0,type,pointId:point.id};
  app.api.touch.down(1,pointer);
  app.api.touch.up(1,pointer,app.now);
 }
 for(const point of app.layout.points){
  const type=point.id==='entry'?'mouse':'touch';
  tap(point,type);
  const wide=app.api.state.animation.to.distance;
  app.tick(app.now+140);
  tap(point,type);
  app.complete();
  assert(app.api.cam.distance<wide);
  assert.equal(app.api.cam.target[0],point.x);
  assert.equal(app.api.cam.target[2],point.z);
  tap(point,type);
  app.complete();
  near(app.api.cam.distance,wide,'single tap restores overview');
 }
}


{
 const app=fixture(390,720,false,'?article=APBM2802&cell=S1-A-1&cell=S2-A-2');
 const ids=['S1-A-1','S2-A-2'];
 const inventory={S1:{A:{1:'APBM2802 — Крыло'}},S2:{A:{2:'APBM2802 — Крыло'}}};
 const frames=[];
 const draw=app.shelves.drawBayFrame;
 app.shelves.drawBayFrame=(box,cell,...rest)=>{frames.push(cell.id);draw(box,cell,...rest);};
 function checkChooser(){
  assert.equal(app.api.state.selected,null);
  assert.equal(app.element('results').hidden,false);
  assert.deepEqual(app.element('results').children.map(button=>button.dataset.cellId),ids);
  assert.equal(app.element('route-cell').disabled,true);
 }
 checkChooser();
 app.inventory.refresh(inventory,true);
 checkChooser();
 assert.deepEqual(frames,ids);
 app.element('results').children[1].onclick();
 assert.equal(app.api.state.selected.id,ids[1]);
 assert.equal(app.element('route-cell').disabled,false);
 const refreshed={...inventory,S3:{A:{1:'OTHER123 — Фара'}}};
 app.inventory.refresh(refreshed,true);
 assert.equal(app.api.state.selected.id,ids[1]);
 app.element('search').value='APBM2802';
 app.element('search-form').onsubmit({preventDefault(){}});
 checkChooser();
 app.inventory.refresh({S1:inventory.S1},true);
 assert.equal(app.api.state.selected.id,ids[0]);
 app.inventory.refresh(inventory,true);
 checkChooser();
}
