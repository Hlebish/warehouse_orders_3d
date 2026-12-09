const assert=require('node:assert/strict');const {cells,search,normalizeAddress}=require('./layout.js');
assert.equal(cells.length,423);assert.equal(new Set(cells.map(c=>c.id)).size,423);
assert.equal(cells.filter(c=>c.street==='S1').length,43);
for(let n=2;n<=5;n++)assert.equal(cells.filter(c=>c.street==='S'+n).length,n>=4?90:100);
assert.equal(search('S3, K7')[0].id,'S3-K-7');assert.equal(search('S3-K-7')[0].id,'S3-K-7');assert.equal(search('S3 K7')[0].id,'S3-K-7');assert.equal(search('S1-K-7').length,0);assert.equal(search('S3-I-7').length,0);assert.equal(search('DEMO-003').length,0);assert.equal(normalizeAddress('s5,a10'),'S5-A-10');console.log('OK: 423 уникальных адресов, поиск и ограничения S1.');

const {points,route}=require('./layout.js');assert.equal(points.length,7);for(const point of points)for(const cell of cells){const p=route(point,cell);assert.deepEqual(p[0],{x:point.x,z:point.z});assert.equal(p.at(-1).z,cell.z);for(let i=1;i<p.length;i++){assert(p[i].x===p[i-1].x||p[i].z===p[i-1].z);if(p[i].x!==p[i-1].x)assert.equal(p[i].z,3);}}console.log('OK: 2961 маршрутов');


const {racks,streets,RACK_WIDTH,AISLE_WIDTH}=require('./layout.js');
const sorted=[...racks].sort((a,b)=>a.x-b.x);let paired=0;for(let i=0;i<sorted.length-1;i++){const a=sorted[i],b=sorted[i+1];if(a.street!==b.street){assert(Math.abs(b.x-a.x-RACK_WIDTH)<1e-8);paired++;}else{assert(Math.abs(b.x-a.x-RACK_WIDTH-AISLE_WIDTH)<1e-8);}}assert.equal(paired,4);assert(AISLE_WIDTH>2.36);console.log('OK: 4 пары вплотную, широкие проходы');

const {applyInventory}=require('./layout.js');const inventory={S1:{A:{2:'Тестовая деталь AP MZ 1402 C\nКапот'},K:{7:'Недопустимая ячейка'}},S3:{K:{7:'APMZ1402C Бампер'}},S5:{F:{9:'  '}}};assert.deepEqual(applyInventory(inventory),{occupied:2,lines:3,total:423});assert.equal(search('APMZ1402C').length,2);assert.equal(search('капот')[0].id,'S1-A-2');assert.deepEqual(search('S3,K7')[0].items,['APMZ1402C Бампер']);assert.deepEqual(applyInventory({S3:{K:{7:'Новый товар'}}}),{occupied:1,lines:1,total:423});assert.equal(search('APMZ1402C').length,0);assert.equal(search('Новый товар')[0].id,'S3-K-7');assert.equal(applyInventory(null).occupied,0);assert.equal(search('Новый товар').length,0);console.log('OK: inventory update and clearing');

const {walkingPlan}=require('./layout.js');for(const p of points.filter(p=>streets.some(s=>s.id===p.id)))for(const c of cells){const plan=walkingPlan(p,c,route,streets);assert.deepEqual(plan[0].pose.eye,[p.x,14,p.z]);assert.deepEqual(plan[1].pose.eye,[p.x,1.68,p.z]);const last=plan.at(-1);assert.equal(last.pose.eye[0],streets.find(s=>s.id===c.street).x);assert.equal(last.pose.eye[2],c.z);assert.equal(last.phase,'arrive');for(const step of plan.filter(s=>s.phase==='walk'||s.phase==='turn'))assert.equal(step.pose.eye[1],1.68);}assert.deepEqual(walkingPlan(null,cells[0],route,streets),[]);assert.deepEqual(walkingPlan(points[0],cells[0],route,streets),[]);console.log('OK: walking routes');


const {mapLinkQuery,exactArticleMatches}=require('./layout.js');assert.deepEqual(mapLinkQuery('?cell=S1-A-2&cell=S1-K-2&cell=S3-K-7&cell=S1-A-2').addresses.map(c=>c.id),['S1-A-2','S3-K-7']);assert.equal(mapLinkQuery('?article=FP+4819+311').article,'FP 4819 311');applyInventory({S1:{A:{2:'APBM2802 Крыло',3:'APBM2802A Крыло',4:'FP 4819 311 Крыло',5:'КН3755 280 Капот'}}});assert.deepEqual(exactArticleMatches('APBM2802').map(c=>c.id),['S1-A-2']);assert.deepEqual(exactArticleMatches('FP 4819 311').map(c=>c.id),['S1-A-4']);assert.deepEqual(exactArticleMatches('КН3755 280').map(c=>c.id),['S1-A-5']);applyInventory(null);


const {streetOverviewPose}=require('./layout.js');
function checkProjection(p,x,y,z,aspect,half,margin){
 const dy=y-p.target[1],dz=z-p.target[2];
 const depth=p.distance-dy*Math.sin(p.pitch)-dz*Math.cos(p.pitch);
 assert(depth>0);
 assert(Math.abs(x-p.target[0])/(depth*Math.tan(half)*aspect)<=margin+1e-8);
 assert(Math.abs(dy*Math.cos(p.pitch)-dz*Math.sin(p.pitch))/(depth*Math.tan(half))<=margin+1e-8);
}
for(const point of points.filter(p=>/^S[1-5]$/.test(p.id)))for(const aspect of [.32,.45,.6,1,1.5,2.2,3]){const half=65*Math.PI/360,p=streetOverviewPose(point,aspect,half);assert.deepEqual(p.target,[point.x*.15,0,-.6+(point.z+.6)*.15]);assert(p.pitch>Math.PI/4&&p.pitch<Math.PI/2);for(const x of [-16.5,16.5])for(const z of [-12.6,11.4])for(const y of [0,4.6]){checkProjection(p,x,y,z,aspect,half,.96);}}console.log('OK: whole warehouse visible from each street in seven screen ratios');

for(const point of points.filter(p=>/^S[1-5]$/.test(p.id)))for(const aspect of [.25,.32,.45,.6,1,1.5,2.2,3]){const p=streetOverviewPose(point,aspect,65*Math.PI/360);assert(p.distance<1000);assert(p.distance>4.6);}

for(const aspect of [.25,.32,.45,.6,1,1.5,2.2,3]){const all=points.filter(p=>/^S[1-5]$/.test(p.id));const height=streetOverviewPose(all[0],aspect,65*Math.PI/360).distance;for(const i of [0,1,2,3,4,3,2,1,0,4,4,2,0])assert.equal(streetOverviewPose(all[i],aspect,65*Math.PI/360).distance,height);}console.log('OK: constant street scale through repeated selections');

// All seven navigation points fit the complete warehouse at a fixed scale.
for(const aspect of [.25,.32,.45,.58,.6,.8,1,1.5,2.2,3]){const half=65*Math.PI/360,baseline=streetOverviewPose(points[0],aspect,half).distance;for(const point of points){const p=streetOverviewPose(point,aspect,half);assert.equal(p.distance,baseline);for(const x of [-16.5,16.5])for(const z of [-12.6,11.4])for(const y of [0,4.6]){checkProjection(p,x,y,z,aspect,half,.96);}if(aspect<=.8)assert(33/(2*(p.distance-4.6*Math.sin(p.pitch)-11.4*Math.cos(p.pitch))*Math.tan(half)*aspect)>.73);}}
console.log('OK: larger portrait framing and constant scale for all navigation points');

const {sections}=require('./layout.js');assert.equal(sections.length,18);assert.equal(sections.flatMap(s=>s.members).length,423);assert.equal(new Set(sections.flatMap(s=>s.members.map(c=>c.id))).size,423);assert(!('blockers' in require('./layout.js')));console.log('OK: all rack sections rendered, no occlusion mechanism');

const {cellArticles}=require('./layout.js');assert.deepEqual(cellArticles(['APBM2802 — Крыло','APBM2802A — Крыло алюминиевое','FP 4819 311 — Крыло','S BD S875 — Колодки','КН3755 280 Капот','AP MZ 1402 C','000123 — Деталь','БЕЗ АРТИКУЛА — Капот','Капот','APAU1603-2']),['APBM2802','APBM2802A','FP 4819 311','S BD S875','КН3755 280','AP MZ 1402 C','000123','APAU1603-2']);assert.deepEqual(cellArticles([]),[]);assert.deepEqual(cellArticles(['ABC — Описание','AB-1 — <script>']),['ABC','AB-1']);

const {articlePopupPosition}=require('./layout.js');
const anchor={x:150,y:200,width:55,height:24},tagRect={left:122.5,right:177.5,top:188,bottom:212},pinRect={left:120,right:180,top:216,bottom:265};
const pos=articlePopupPosition(anchor,74,47,300,500,[tagRect,pinRect]);assert(pos);assert(pos.top+47<=183||pos.left+74<=115||pos.left>=185);assert.equal(articlePopupPosition(anchor,74,47,300,500,[{left:0,right:300,top:0,bottom:500}]),null);
for(const x of [16,55,150,250,284])for(const y of [15,60,200,420,485]){const p=articlePopupPosition({x,y,width:50,height:24},80,48,300,500,[]);assert(p);assert(p.left>=5&&p.left+80<=295&&p.top>=5&&p.top+48<=495);}

// Exact article outranks suffixes and descriptions; live refresh keeps unchanged cell arrays.
applyInventory({S1:{A:{1:'APBM2802A — Крыло',2:'APBM2802 — Крыло',3:'FP 4819 311 — Бампер',4:'FP 4819 311 A — Бампер',5:'КН3755 280 — Капот',6:'БЕЗ АРТИКУЛА — APBM2802'}},S2:{A:{1:'APBM2802 — Другой товар'}}});
assert.deepEqual(search('APBM2802').slice(0,2).map(c=>c.id),['S1-A-2','S2-A-1']);
assert.deepEqual(exactArticleMatches('APBM2802').map(c=>c.id),['S1-A-2','S2-A-1']);
assert.deepEqual(exactArticleMatches('FP 4819 311').map(c=>c.id),['S1-A-3']);
assert.deepEqual(exactArticleMatches('КН3755 280').map(c=>c.id),['S1-A-5']);
const sameCell=search('S1-A-2')[0],sameItems=sameCell.items;
applyInventory({S1:{A:{2:'APBM2802 — Крыло'}}});assert.equal(sameCell.items,sameItems);
applyInventory(null);assert.equal(sameCell.items.length,0);

const {cellFocusPose,linkedCellMatches}=require('./layout.js');
for(const c of cells){
 const p=cellFocusPose(c),s=streets.find(s=>s.id===c.street);
 const eye=[p.target[0]+p.distance*Math.sin(p.yaw)*Math.cos(p.pitch),p.target[1]+p.distance*Math.sin(p.pitch),p.target[2]+p.distance*Math.cos(p.yaw)*Math.cos(p.pitch)];
 const setback=(eye[0]-s.x)*Math.sign(s.x-c.x);
 assert(Math.abs(setback-.6)<1e-8,'focus steps back from the cell');
 assert(AISLE_WIDTH/2-setback>=1,'camera stays clear of the opposite rack');
 assert(p.distance>Math.hypot(s.x-c.x,.28)*1.24,'focus distance increases by about 25%');
 assert(Math.abs(eye[1]-c.y-.28)<1e-8);assert(Math.abs(eye[2]-c.z)<1e-8);assert.deepEqual(p.target,[c.x,c.y,c.z]);
}
const stale=mapLinkQuery('?article=APBM2802&cell=S3-K-7');
assert.deepEqual(linkedCellMatches(stale,false).map(c=>c.id),['S3-K-7']);
assert.deepEqual(linkedCellMatches(stale,true),[]);
applyInventory({S2:{A:{2:'APBM2802 — Крыло'}}});
assert.deepEqual(linkedCellMatches(stale,true).map(c=>c.id),['S2-A-2']);
assert.deepEqual(linkedCellMatches(mapLinkQuery('?cell=S3-K-7'),true).map(c=>c.id),['S3-K-7']);
applyInventory(null);

const {routeDistance}=require('./layout.js');assert.equal(normalizeAddress('S3 G07'),'S3-G-7');assert.equal(normalizeAddress('S1 A01'),'S1-A-1');assert.equal(normalizeAddress('S1 A00'),null);assert.equal(routeDistance([]),0);assert.equal(routeDistance([{x:0,z:0},{x:3,z:0},{x:3,z:4}]),7);
for(const c of cells){const p=points.find(p=>p.id===c.street);assert(Math.abs(routeDistance(route(p,c))-Math.abs(c.z-p.z))<1e-8);}
applyInventory({S1:{A:{1:'Другой товар ABC',2:'ABC — Товар',3:'APBM2802A — Деталь',4:'APBM2802 — Деталь'}}});
assert.equal(search('ABC')[0].id,'S1-A-2');assert.equal(search('APBM2802')[0].id,'S1-A-4');assert.equal(search('APBM2802')[0].id,'S1-A-4');
applyInventory({S1:{A:{1:'ABC — Товар'}}});assert.equal(search('ABC')[0].id,'S1-A-1');assert.equal(search('APBM2802').length,0);applyInventory(null);

const {inventoryLines,cellTone}=require('./layout.js');
assert.deepEqual(inventoryLines(' \n\u200b\u2060\n\uFEFF\n\t'),[]);
assert.deepEqual(inventoryLines(' APBM2802 — Крыло \n\u200b\n APBM2802A '),['APBM2802 — Крыло','APBM2802A']);
assert.equal(inventoryLines(null).length,0);
applyInventory({S3:{A:{1:'\u200b',2:'APBM2802 — Крыло'}}});
const empty=search('S3-A-1')[0],filled=search('S3-A-2')[0];
assert.equal(empty.items.length,0);assert.equal(cellTone(empty,true,false,false),'53677a');assert.equal(cellTone(empty,true,false,true),'53677a');assert.equal(cellTone(filled,true,false,false),'6bb58b');assert.equal(cellTone(filled,false,false,false),'53677a');assert.equal(cellTone(empty,true,true,false),'f5ca63');
applyInventory(null);assert.equal(cellTone(filled,true,false,false),'53677a');
const blockedNear={x:150,y:200,width:40,height:20};
const onlyTop=[{left:0,right:300,top:105,bottom:500}];
const free=articlePopupPosition(blockedNear,75,40,300,500,onlyTop);
assert(free);assert(free.top+40<=100);

const {unmappedS1E}=require('./layout.js');
for(let n=1;n<=10;n++){
 const a=search('S1-A-'+n)[0],b=search('S1-B-'+n)[0],c=search('S1-C-'+n)[0],d=search('S1-D-'+n)[0];
 assert.equal(a.levelStart,0);assert.equal(a.levelSpan,n>=4?2:1);assert(Math.abs(a.h-(n>=4?1.64:.76))<1e-8);
 assert.equal(b.levelStart,n>=4?2:1);assert.equal(c.levelStart,n>=4?3:2);assert.equal(d.levelStart,n>=4?4:3);
 assert.equal(search('S1-E-'+n).length,n>=4?0:1);
 assert(Math.abs(a.y+a.h/2+.12-(b.y-b.h/2))<1e-8);
 assert.equal(search('S2-E-'+n)[0].levelStart,4);
}
assert.equal(unmappedS1E({S1:{E:{1:'SHORT-E',4:'APBM2802',5:' ',6:'\u200b'}}}),1);
applyInventory({S1:{A:{4:'CAP-A'},B:{4:'WING-B'},E:{4:'OLD-E',1:'SHORT-E'}}});assert.equal(search('CAP-A')[0].id,'S1-A-4');assert.equal(search('WING-B')[0].id,'S1-B-4');assert.equal(search('OLD-E').length,0);assert.equal(search('SHORT-E')[0].id,'S1-E-1');applyInventory(null);

const {unmappedLongE}=require('./layout.js');
for(let n=1;n<=10;n++){
 const a=search('S5-A-'+n)[0],b=search('S5-B-'+n)[0],c=search('S5-C-'+n)[0],d=search('S5-D-'+n)[0];
 assert.equal(a.levelStart,0);assert.equal(a.levelSpan,2);assert(Math.abs(a.h-(1.64))<1e-8);
 assert.equal(b.levelStart,2);assert.equal(c.levelStart,3);assert.equal(d.levelStart,4);
 assert.equal(search('S5-E-'+n).length,0);
 for(const [i,l] of ['F','G','H','J','K'].entries()){const cell=search('S5-'+l+'-'+n)[0];assert.equal(cell.levelStart,i);assert.equal(cell.levelSpan,1);}
 assert(Math.abs(a.y+a.h/2+.12-(b.y-b.h/2))<1e-8);
}
assert.deepEqual(unmappedLongE({S1:{E:{4:'OLD1',2:'KEEP'}},S5:{E:{10:'OLD5',3:'KEEP',5:' '}}}),['S1-E-4','S5-E-3','S5-E-10']);
applyInventory({S5:{A:{4:'CAP5'},B:{4:'WING5'},E:{4:'OLD5',1:'SHORT5'},K:{10:'OTHER5'}}});
assert.equal(search('CAP5')[0].id,'S5-A-4');assert.equal(search('WING5')[0].id,'S5-B-4');assert.equal(search('OLD5').length,0);assert.equal(search('SHORT5').length,0);assert.equal(search('OTHER5')[0].id,'S5-K-10');applyInventory(null);

const {unmappedAddresses}=require('./layout.js');
for(let n=1;n<=10;n++){
 for(const [i,l] of ['F','G','H','J'].entries()){
  const c=search('S4-'+l+'-'+n)[0];
  assert.equal(c.levelStart,i>0?i+1:i);
  assert.equal(c.levelSpan,i===0?2:1);
  assert(Math.abs(c.h-(i===0?1.64:.76))<1e-8);
 }
 assert.equal(search('S4-K-'+n).length,0);
 for(const [i,l] of ['A','B','C','D','E'].entries()){
  const c=search('S4-'+l+'-'+n)[0];assert.equal(c.levelStart,i);assert.equal(c.levelSpan,1);
 }
 const f=search('S4-F-'+n)[0],g=search('S4-G-'+n)[0];assert(Math.abs(f.y+f.h/2+.12-(g.y-g.h/2))<1e-8);
}
assert.deepEqual(unmappedAddresses({S1:{E:{4:'OLD1'}},S5:{E:{1:'OLD5'}},S4:{K:{1:'OLD4',2:' ',3:'OLD43',4:'KEEP4'}}}),['S1-E-4','S5-E-1','S4-K-1','S4-K-3','S4-K-4']);
applyInventory({S4:{F:{1:'CAP41'},G:{1:'WING41'},K:{1:'OLD41',4:'KEEP44'}}});
assert.equal(search('CAP41')[0].id,'S4-F-1');assert.equal(search('WING41')[0].id,'S4-G-1');assert.equal(search('OLD41').length,0);assert.equal(search('KEEP44').length,0);applyInventory(null);

const {gpsPlan,gpsSample}=require('./layout.js');
for(const c of cells)for(const o of points.filter(p=>/^S[1-5]$/.test(p.id))){
 const path=route(o,c),plan=gpsPlan(path,c,.55,65*Math.PI/360);
 assert(plan.pose.pitch>Math.PI/4&&plan.pose.pitch<Math.PI/2);
 for(const pt of [...path,c])checkProjection(plan.pose,pt.x,pt.y||0,pt.z,.55,65*Math.PI/360,.8);assert(plan.pose.distance>=10);
 assert(Math.abs(plan.segments.reduce((a,s)=>a+s.length,0)-routeDistance(path))<1e-8);
 for(const s of plan.segments){assert.deepEqual([gpsSample(s,0).x,gpsSample(s,0).z],[s.from.x,s.from.z]);assert.deepEqual([gpsSample(s,1).x,gpsSample(s,1).z],[s.to.x,s.to.z]);}
}

assert.equal(search('с3–к–07')[0].id,'S3-K-7');
assert.equal(search('С1-К-7').length,0);
applyInventory({S2:{A:{1:'AP1234 — Бампер передний\nAP123 — Бампер задний',2:'AP1235 — Бампер левый'}}});
const detailHits=require('./layout.js').searchDetails('AP123');
assert.deepEqual(detailHits.map(hit=>[hit.cell.id,hit.line]),[
 ['S2-A-1','AP123 — Бампер задний'],['S2-A-2','AP1235 — Бампер левый']
]);
assert.equal(require('./layout.js').searchDetails('задний')[0].line,'AP123 — Бампер задний');
applyInventory(null);

// Both the pickup face and the endpoint on the floor fit the arrival view.
for(const cell of cells)for(const aspect of [.38,.545,1,2]){
 const aisle=streets.find(street=>street.id===cell.street);
 const p=require('./layout.js').arrivalPose(cell,aspect);
 const sy=Math.sin(p.yaw),cy=Math.cos(p.yaw),sp=Math.sin(p.pitch),cp=Math.cos(p.pitch);
 for(const [x,y,z] of [[aisle.x,.1,cell.z],[cell.x+Math.sign(aisle.x-cell.x)*.72,cell.y,cell.z]]){
  const dx=x-p.target[0],dy=y-p.target[1],dz=z-p.target[2],along=dx*sy+dz*cy;
  const depth=p.distance-along*cp-dy*sp;
  assert(depth>0);
  assert(Math.abs(dx*cy-dz*sy)<depth*Math.tan(65*Math.PI/360)*aspect);
  assert(Math.abs(dy*cp-along*sp)<depth*Math.tan(65*Math.PI/360));
 }
}

// Addresses copied from labels, chats and spreadsheets.
{
 const layout=require('./layout.js');
 for(const cell of layout.cells){
  const suffix=cell.letter+cell.n+'.'+cell.street;
  assert.equal(layout.normalizeAddress(suffix),cell.id);
  assert.equal(layout.normalizeAddress(cell.id.replaceAll('-','\u2011\u200b')),cell.id);
 }
 const street=layout.search('с 4');
 assert.equal(street.length,layout.cells.filter(c=>c.street==='S4').length);
 assert(street.every((c,i)=>c.street==='S4'&&(!i||street[i-1].n<=c.n)));
 layout.applyInventory({S4:{F:{10:'AB-100 - Фара\rAB-100A - Фара левая\u2028ZX - Коробка'}}});
 assert.deepEqual(layout.cellArticles(layout.search('F10.S4')[0].items),['AB-100','AB-100A','ZX']);
 assert.deepEqual(layout.exactArticleMatches('AB100').map(c=>c.id),['S4-F-10']);
 assert.deepEqual(layout.exactArticleMatches('AB10'),[]);
 layout.applyInventory(null);
}

{
 const {parsePickTargets,planPickTour,route,points,routeDistance}=require('./layout.js');
 const params=new URLSearchParams();
 for(const target of [['A',2,['S1-A-2','S5-A-1']],['B',1,['S1-A-2']],['C',1,['S1-A-1']],['D',3,['S9-X-1']]])params.append('pick',JSON.stringify(target));
 const {targets,missing}=parsePickTargets(params.toString());
 assert.equal(targets.length,3);assert.equal(missing.length,1);
 const start=points.find(p=>p.id==='S1'),plan=planPickTour(targets,start,route);
 assert.deepEqual(plan.map(stop=>stop.cell.id),['S1-A-2','S1-A-1']);
 assert.deepEqual(plan[0].items.map(item=>item.article),['A','B']);
 assert.equal(plan[1].path.length,2);
 assert.equal(plan[1].distance,Math.abs(plan[1].cell.z-plan[0].cell.z));
 assert.equal(plan.reduce((sum,stop)=>sum+stop.items.length,0),targets.length);
 assert.equal(plan[0].distance,routeDistance(plan[0].path));
 console.log('OK: picking tour nearest alternate, grouped cell, direct same-aisle leg, invalid address');
}
