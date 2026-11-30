const assert=require('node:assert/strict');
const {cells}=require('./layout.js');
const {createShelfEditor,drawShelf,drawEuroPallet,drawShelfPallets,PALLET_HEIGHT}=require('./shelf-models.js');
const {SURFACE}=require('./material-textures.js');
const e=createShelfEditor(cells);
assert.equal(e.neighbor('S3-H-7',1),'S3-J-7');
assert.equal(e.neighbor('S1-E-1',1),null);
assert.equal(e.neighbor('S3-F-7',-1),null);
let s=e.apply([],['S3-A-1'],'wing');assert.equal(s.length,1);
assert.equal(e.apply(s,['S3-A-1'],'hood'),null);
assert.equal(e.apply(s,['S3-A-1','S3-C-1'],'shelf'),null);
assert.equal(e.apply(s,['S3-A-1','S3-B-2'],'hood'),null);
assert.equal(e.apply(s,['S3-E-1','S3-F-1'],'hood'),null);
assert.equal(e.apply(s,['S3-A-1','S4-B-1'],'hood'),null);
assert.deepEqual(e.extend(s,['S3-A-1'],1),['S3-A-1','S3-B-1']);
s=e.apply(s,['S3-B-1','S3-A-1'],'hood');assert.deepEqual(s,[{ids:['S3-A-1','S3-B-1'],model:'hood'}]);
assert.equal(e.index(s).size,29);assert.deepEqual(e.pick(s,[],'S3-B-1'),['S3-A-1','S3-B-1']);
assert.equal(e.apply(s,['S3-B-1'],'wing'),null);
assert.deepEqual(e.apply(s,['S3-B-1','S3-A-1'],'default'),[]);
assert.deepEqual(e.validate([{ids:['bogus'],model:'wing'},{ids:['S1-A-1','S1-B-1'],model:'wing'},{ids:['S1-A-1'],model:'__proto__'}]),[]);
assert.equal(e.validate([...s,...s]).length,1);
for(const c of cells){
 const wing=e.apply([], [c.id],'wing');if(c.levelSpan===2){assert.equal(wing,null);assert(e.apply([], [c.id],'hood'));continue;}assert(wing);const b=e.bounds(wing[0]);assert.equal(b.cells.length,1);
 const above=e.neighbor(c.id,1);if(above){const pair=e.apply([], [c.id,above],'hood');assert(pair);const bb=e.bounds(pair[0]);assert(Math.abs(bb.h-1.64)<1e-8);}
}

assert.equal(e.apply([],['S3-A-1'],'piston')[0].model,'piston');
assert.equal(e.apply([],['S3-A-1','S3-B-1'],'piston'),null);
for(const model of ['wing','hood','piston','shelf'])for(const side of [-1,1]){
 const ids=model==='hood'?['S3-A-1','S3-B-1']:['S3-A-1'];
 const b=e.bounds(e.apply([],ids,model)[0]);const boxes=[],points=[];
 drawShelf((...v)=>boxes.push(v),(p)=>{assert.equal(p.length,4);points.push(...p);},b,model,side,'f5ca63');
 for(const [x,y,z,w,h,d] of boxes){
  assert([x,y,z,w,h,d].every(Number.isFinite));assert(w>0&&h>0&&d>0);
  assert(Math.abs(x-b.x)+w/2<=b.w/2+.001);
  assert(y-h/2>=b.base-.001&&y+h/2<=b.top+.001);
  assert(Math.abs(z-b.z)+d/2<=b.d/2+.001);
 }
 assert(points.every(p=>p.every(Number.isFinite)&&p[1]>=b.base-.001&&p[1]<=b.top+.001&&Math.abs(p[0]-b.x)<=b.w/2+.001&&Math.abs(p[2]-b.z)<=b.d/2+.001));
 if(model==='wing'||model==='hood'){
  assert(points.length>120);
  const span=Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]));
  assert(span>(model==='wing'?.50:1.40));
 }else assert.equal(points.length,0);
 if(model==='piston'){const stock=boxes.filter(v=>['126d83','197f92','1d7183','268b9a'].includes(v[6]));assert(stock.length>50);assert(new Set(stock.map(v=>v[2])).size===5);assert(new Set(stock.map(v=>v[1])).size===6);}
}
assert.equal(cells.length,423);
console.log('Reference shelf models and editor passed');

for(const model of ['wing','hood','piston']){
 const b=e.bounds(e.apply([],model==='hood'?['S3-A-1','S3-B-1']:['S3-A-1'],model)[0]);
 let boxes=[],quads=0;
 drawShelf((...v)=>boxes.push(v),()=>quads++,b,model,1,'53677a',false,SURFACE);
 assert.equal(quads,0);
 const stock=boxes.filter(v=>['126d83','197f92','1d7183','268b9a'].includes(v[6]));
 if(model==='piston'){
  assert(stock.length>50);
  const full=[];drawShelf((...v)=>full.push(v),()=>{},b,model,1,'53677a',true,SURFACE);
  assert.deepEqual(boxes,full);
 }else{assert.equal(boxes.filter(v=>v[7]!==SURFACE.WOOD).length,1);assert.equal(stock.length,0);}
 assert(boxes.some(v=>v[7]===SURFACE.WOOD),'empty or occupied shelf retains its wooden pallet');
 assert(!boxes.some(v=>v[6]==='6bb58b'));
}

const {packingPlan}=require('./shelf-models.js');
const layouts={wing:new Set(),hood:new Set()};
for(const c of cells)for(const model of ['wing','hood']){
 const above=e.neighbor(c.id,1);
 if(model==='hood'&&!above&&c.levelSpan!==2||model==='wing'&&c.levelSpan===2)continue;
 const b=e.bounds(e.apply([],model==='hood'&&c.levelSpan!==2?[c.id,above]:[c.id],model)[0]);
 const plan=packingPlan(b,model);
 assert.deepEqual(plan,packingPlan(b,model));
 assert.equal(new Set(plan.map(p=>p.variant)).size,3);
 assert(plan.length>=(model==='wing'?4:10)&&plan.length<=(model==='wing'?6:10));
 layouts[model].add(JSON.stringify(plan.map(p=>p.variant)));
 for(let i=1;i<plan.length;i++){
  const a=plan[i-1],v=plan[i];
  assert(v.z-a.z>(v.depth+a.depth)/2);
 }
 // Validate all six silhouettes and all seeded arrangements, including
 // top/bottom levels and mirrored aisle sides.
 for(const side of [-1,1]){
  let valid=true;
  drawShelf(()=>{},pts=>{for(const p of pts)if(!p.every(Number.isFinite)||p[1]<b.base-.001||p[1]>b.top+.001||Math.abs(p[0]-b.x)>b.w/2+.001||Math.abs(p[2]-b.z)>b.d/2+.001)valid=false;},b,model,side,'53677a');
  assert(valid);
 }
}
assert(layouts.wing.size>12);assert(layouts.hood.size>6);
assert.deepEqual(packingPlan(e.bounds(e.apply([],['S3-A-1'],'piston')[0]),'piston'),[]);

// Empty piston landmarks must not imply an occupied address; other models remain conditional.
const {applyInventory,cellTone}=require('./layout.js');
applyInventory(null);
const pc=cells.find(c=>c.id==='S3-A-1');assert.equal(pc.items.length,0);assert.equal(cellTone(pc,true,false,false),'53677a');
for(const model of ['wing','hood','piston']){
 const b=e.bounds(e.apply([],model==='hood'?['S3-A-1','S3-B-1']:['S3-A-1'],model)[0]);
 const mesh=flag=>{let boxes=0,quads=0;drawShelf(()=>boxes++,()=>quads++,b,model,1,'53677a',flag);return {boxes,quads};};
 if(model==='piston')assert.deepEqual(mesh(false),mesh(true));else{assert.equal(mesh(false).quads,0);assert(mesh(true).quads>0);}
}

for(let n=4;n<=10;n++){
 const a='S1-A-'+n,b='S1-B-'+n,d='S1-D-'+n;
 assert.equal(e.index([]).get(a).model,'hood');
 assert.equal(e.canUse([a],'hood'),true);assert.equal(e.canUse([a],'wing'),false);assert.equal(e.canUse([a],'piston'),false);
 assert.equal(e.extend([],[a],1),null);assert.equal(e.extend([],[b],-1),null);assert.equal(e.neighbor(d,1),null);
 assert.deepEqual(e.validate([{ids:[a,b],model:'hood'}]),[{ids:[a],model:'hood'}]);
 assert.deepEqual(e.validate([{ids:['S1-E-'+n],model:'wing'}]),[]);
 const bounds=e.bounds(e.index([]).get(a));assert(Math.abs(bounds.h-1.64)<1e-8);
 let visible=0;drawShelf(()=>{},pts=>{assert(pts.every(p=>p[1]>=bounds.base-.001&&p[1]<=bounds.top+.001));visible++;},bounds,'hood',-1,'53677a',true);assert(visible>0);
}
for(let n=1;n<=3;n++){
 const a='S1-A-'+n,b='S1-B-'+n;
 assert(!e.index([]).has(a));assert.equal(e.canUse([a],'wing'),true);assert.equal(e.canUse([a],'hood'),false);
 assert.deepEqual(e.validate([{ids:[a,b],model:'hood'}]),[{ids:[a,b],model:'hood'}]);
 assert.equal(e.neighbor('S1-D-'+n,1),'S1-E-'+n);
}

for(let n=1;n<=10;n++){
 const a='S5-A-'+n,b='S5-B-'+n,d='S5-D-'+n;
 assert.equal(e.index([]).get(a).model,'hood');assert.equal(e.canUse([a],'hood'),true);assert.equal(e.canUse([a],'wing'),false);assert.equal(e.canUse([a],'piston'),false);
 assert.equal(e.extend([],[a],1),null);assert.equal(e.extend([],[b],-1),null);assert.equal(e.neighbor(d,1),null);
 assert.deepEqual(e.validate([{ids:[a,b],model:'hood'}]),[{ids:[a],model:'hood'}]);
 assert.deepEqual(e.validate([{ids:['S5-E-'+n],model:'wing'}]),[]);
 const bounds=e.bounds(e.index([]).get(a));assert(Math.abs(bounds.h-1.64)<1e-8);
 assert.equal(e.neighbor('S5-J-'+n,1),'S5-K-'+n);
 assert(e.canUse(['S5-F-'+n],'wing'));
}

 // Bumper assignment, persistence and geometry on all single-height addresses.
 for(const c of cells){
  const entry=e.apply([],[c.id],'bumper');
  if(c.levelSpan===2){assert.equal(entry,null);continue;}
  assert.deepEqual(e.validate(JSON.parse(JSON.stringify(entry))),entry);
  const b=e.bounds(entry[0]);
  for(const side of [-1,1]){
   const snapshot=flag=>{const boxes=[],quads=[];drawShelf((...v)=>boxes.push(v),(...v)=>quads.push(v),b,'bumper',side,'53677a',flag,SURFACE);return {boxes,quads};};
   const empty=snapshot(false),full=snapshot(true);
   assert.equal(empty.boxes.filter(v=>v[7]!==SURFACE.WOOD).length,1);
   assert(empty.boxes.some(v=>v[7]===SURFACE.WOOD));assert.equal(empty.quads.length,0);
   assert.equal(full.quads.length,4*(8*8+6+4));assert.deepEqual(full,snapshot(true));
   const groups=Array.from({length:4},(_,i)=>full.quads.slice(i*74,(i+1)*74).flatMap(q=>q[0]));
   for(let i=0;i<groups.length;i++){
    const points=groups[i];
    assert(points.every(p=>p.every(Number.isFinite)&&p[1]>=b.base-.001&&p[1]<=b.top+.001&&Math.abs(p[0]-b.x)<=b.w/2+.001&&Math.abs(p[2]-b.z)<=b.d/2+.001));
    if(i)assert(Math.max(...groups[i-1].map(p=>p[2]))<Math.min(...points.map(p=>p[2])));
   }
  }
 }
 assert.equal(e.apply([],['S3-A-1','S3-B-1'],'bumper'),null);

for(let n=1;n<=10;n++){
 const f='S4-F-'+n,g='S4-G-'+n,j='S4-J-'+n;
 assert.equal(e.index([]).get(f).model,'hood');
 assert(e.canUse([f],'hood'));assert(!e.canUse([f],'wing'));assert(!e.canUse([f],'piston'));assert(!e.canUse([f],'bumper'));
 assert.equal(e.extend([],[f],1),null);assert.equal(e.extend([],[g],-1),null);assert.equal(e.neighbor(j,1),null);
 for(const model of ['hood','shelf'])assert.deepEqual(e.validate([{ids:[f,g],model}]),[{ids:[f],model}]);
 assert.deepEqual(e.validate([{ids:['S4-K-'+n],model:'wing'}]),[]);
 const b=e.bounds(e.index([]).get(f));assert(Math.abs(b.h-1.64)<1e-8);
 for(const side of [-1,1]){
  let quads=0;drawShelf(()=>{},pts=>{assert(pts.every(p=>p[1]>=b.base-.001&&p[1]<=b.top+.001));quads++;},b,'hood',side,'53677a',true);assert(quads>0);
 }
}
const {drawBayFrame,drawBayApproach}=require('./shelf-models.js');
const {streets,RACK_WIDTH}=require('./layout.js');
for(const cell of cells){
 const aisleX=streets.find(street=>street.id===cell.street).x;
 const boxes=[],quads=[];
 drawBayFrame((...args)=>boxes.push(args),cell,aisleX,RACK_WIDTH);
 drawBayApproach(points=>quads.push(points),cell,aisleX);
 assert.equal(boxes.length,4);
 assert.equal(quads.length,4);
 for(const [x] of boxes)assert(Math.abs(x-aisleX)<Math.abs(cell.x-aisleX)-RACK_WIDTH/2);
 assert.equal(boxes[0][1],cell.y-cell.h/2);
 assert.equal(boxes[2][1],cell.y+cell.h/2);
 for(const points of quads)for(const [x,,z] of points){
  assert((x-aisleX)/(cell.x-aisleX)>0);
  assert(Math.abs(x-aisleX)<Math.abs(cell.x-aisleX)-RACK_WIDTH/2);
  assert(Math.abs(z-cell.z)<cell.d/2);
 }
}

for(const [model,rows] of [['headlight',1],['headlightDouble',2]]){
 const design=e.apply([],['S3-D-9'],model);
 assert.deepEqual(e.validate(JSON.parse(JSON.stringify(design))),[{model,ids:['S3-D-9']}]);
 const b=e.bounds(design[0]);
 for(const side of [-1,1])for(const occupied of [false,true]){
  const boxes=[];
  drawShelf((...box)=>boxes.push(box),()=>{},b,model,side,'53677a',occupied);
  const cartons=boxes.filter(box=>['b58558','aa794e'].includes(box[6]));
  assert.equal(cartons.length,occupied?rows*2:0);
  assert.equal(new Set(cartons.map(box=>box[0])).size,occupied?rows:0);
  for(const [x,y,z,w,h,d] of cartons){
   assert(d>2*w && Math.abs(x-b.x)+w/2<=b.w/2 && Math.abs(z-b.z)+d/2<=b.d/2);
   assert(y-h/2>=b.base && y+h/2<b.top);
  }
 }
}

for(const c of cells)assert.equal(e.canUse([c.id],'wingRepair'),c.levelStart===0);
assert(!e.canUse(['S3-A-1','S3-B-1'],'wingRepair'));
for(const id of ['S3-A-1','S4-F-1']){
 const entry=e.apply([],[id],'wingRepair')[0],b=e.bounds(entry);
 assert.deepEqual(e.validate(JSON.parse(JSON.stringify([entry]))),[entry]);
 for(const side of [-1,1])for(const occupied of [false,true]){
  const faces=[];
  drawShelf(()=>{},points=>faces.push(points),b,entry.model,side,'53677a',occupied);
  assert.equal(faces.length,occupied?5*12*3:0);
  for(const face of faces)for(const [x,y,z] of face){
   assert(Math.abs(x-b.x)<b.w/2 && Math.abs(z-b.z)<b.d/2 && y>=PALLET_HEIGHT && y<PALLET_HEIGHT+.13);
  }
 }
}

const near=(actual,expected)=>assert(Math.abs(actual-expected)<1e-8,`${actual} != ${expected}`);
const minY=part=>part[1]-part[4]/2;
const maxY=part=>part[1]+part[4]/2;
const euro=(detailed=true)=>{
 const boxes=[];
 near(drawEuroPallet((...part)=>boxes.push(part),0,0,0,1.2,.8,SURFACE.WOOD,detailed),.144);
 return boxes;
};
const detailed=euro(),distant=euro(false);
assert.equal(detailed.length,20);
assert(distant.length<detailed.length,'distant pallets require less geometry');
const at=(value,target)=>Math.abs(value-target)<1e-8;
const topBoards=detailed.filter(part=>at(maxY(part),.144));
const lowerBoards=detailed.filter(part=>at(minY(part),0));
const blocks=detailed.filter(part=>at(minY(part),.022)&&at(maxY(part),.10));
const crosspieces=detailed.filter(part=>at(minY(part),.10)&&at(maxY(part),.122));
assert.equal(topBoards.length,5);
assert.equal(lowerBoards.length,3);
assert.equal(blocks.length,9);
assert.equal(crosspieces.length,3);
assert.equal(new Set(blocks.map(part=>part[0])).size,3);
assert.equal(new Set(blocks.map(part=>part[2])).size,3);
assert(topBoards.every(part=>at(part[3],1.2)&&at(part[4],.022)));
assert(crosspieces.every(part=>at(part[5],.8)));
for(const parts of [detailed,distant]){
 assert(parts.every(part=>part[7]===SURFACE.WOOD));
 near(Math.min(...parts.map(part=>part[0]-part[3]/2)),-.60);
 near(Math.max(...parts.map(part=>part[0]+part[3]/2)),.60);
 near(Math.min(...parts.map(part=>part[2]-part[5]/2)),-.40);
 near(Math.max(...parts.map(part=>part[2]+part[5]/2)),.40);
 const hasWood=(x,y,z)=>parts.some(([px,py,pz,w,h,d])=>Math.abs(x-px)<w/2&&Math.abs(y-py)<h/2&&Math.abs(z-pz)<d/2);
 for(const x of [-.58,.58])for(const z of [-.18,.18])assert(!hasWood(x,.06,z),'end fork openings are unobstructed');
 for(const z of [-.38,.38])for(const x of [-.26,.26])assert(!hasWood(x,.06,z),'side fork openings are unobstructed');
}

const platform={x:10,z:2,w:1.44,d:1.64,base:.8};
const pair=[];
near(drawShelfPallets((...part)=>pair.push(part),platform,SURFACE.WOOD),platform.base+PALLET_HEIGHT);
const left=pair.filter(part=>part[2]<platform.z),right=pair.filter(part=>part[2]>platform.z);
assert.equal(left.length,detailed.length);
assert.equal(right.length,detailed.length);
near(Math.min(...left.map(part=>part[2]-part[5]/2)),platform.z-.81);
near(Math.max(...left.map(part=>part[2]+part[5]/2)),platform.z-.01);
near(Math.min(...right.map(part=>part[2]-part[5]/2)),platform.z+.01);
near(Math.max(...right.map(part=>part[2]+part[5]/2)),platform.z+.81);

// The app batches pallet geometry separately. Every model requests one support
// platform in that batch, including empty, merged and floor-mounted shelves.
for(const [model,ids] of [
 ['shelf',['S3-D-9']],['shelf',['S3-A-1','S3-B-1']],['wing',['S3-D-9']],
 ['hood',['S3-A-1','S3-B-1']],['hood',['S4-F-1']],['piston',['S3-D-9']],
 ['bumper',['S3-D-9']],['headlight',['S3-D-9']],['headlightDouble',['S3-D-9']],
 ['wingRepair',['S3-A-1']],['wingRepair',['S4-F-1']]
]){
 const b=e.bounds(e.apply([],ids,model)[0]);
 const supportY=model==='wingRepair'?0:b.base;
 for(const occupied of [false,true])for(const side of [-1,1]){
  const platforms=[],boxes=[],faces=[];
  drawShelf((...part)=>boxes.push(part),face=>faces.push(face),b,model,side,'53677a',occupied,SURFACE,(support,material)=>{
   platforms.push(support);
   assert.equal(material,SURFACE.WOOD);
   return support.base+PALLET_HEIGHT;
  });
  assert.equal(platforms.length,1,'a shelf uses one platform level even when physically double height');
  near(platforms[0].base,supportY);
  assert(boxes.every(part=>part[7]!==SURFACE.WOOD),'the batched platform is not duplicated in the stock mesh');
  const productBottom=supportY+PALLET_HEIGHT;
  for(const part of boxes.slice(1))assert(minY(part)>=productBottom-.001&&maxY(part)<=b.top+.001);
  for(const face of faces)for(const [,y] of face)assert(y>=productBottom-.001&&y<=b.top+.001);
  if(model==='shelf'||!occupied&&model!=='piston')assert.equal(boxes.length+faces.length,1,'the address marker is the only non-pallet geometry of an empty shelf');
 }
}
console.log('Euro pallet structure, empty shelves, and stock support passed');
