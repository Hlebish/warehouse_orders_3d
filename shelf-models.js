/* Visual shelf customizations only. Never changes inventory addresses. */
(function(root){
const MODELS=Object.freeze({shelf:[1,2],wing:[1],hood:[2],piston:[1],bumper:[1],headlight:[1],headlightDouble:[1],wingRepair:[1,2]});
function createShelfEditor(cells){
 const byId=new Map(cells.map(c=>[c.id,c]));
 const sameBay=(a,b)=>a&&b&&a.street===b.street&&a.side===b.side&&a.n===b.n;
 const span=c=>c?.levelSpan||1;
 const adjacent=(a,b)=>sameBay(a,b)&&span(a)===1&&span(b)===1&&Math.abs(Math.abs(a.y-b.y)-.88)<1e-6;
 function neighbor(id,dir){const c=byId.get(id);return cells.find(b=>adjacent(c,b)&&Math.sign(b.y-c.y)===dir)?.id||null;}
 function pair(ids){if(!Array.isArray(ids)||ids.length<1||ids.length>2||new Set(ids).size!==ids.length)return null;const cs=ids.map(id=>byId.get(id));if(cs.some(c=>!c)||cs.length===2&&!adjacent(cs[0],cs[1]))return null;return cs.sort((a,b)=>a.y-b.y).map(c=>c.id);}
 function canUse(ids,model){const p=pair(ids);if(model==='wingRepair')return !!p&&p.length===1&&byId.get(p[0]).levelStart===0;return !!p&&Object.hasOwn(MODELS,model)&&MODELS[model].includes(p.reduce((sum,id)=>sum+span(byId.get(id)),0));}
 function validate(raw){
  const out=[],used=new Set();
  if(!Array.isArray(raw))return out;
  for(const e of raw.slice(0,cells.length)){
   let rawIds=e?.ids;const model=e?.model;
   // Migrate former A+B or F+G merges only in double-height sections.
   if(Array.isArray(rawIds)&&rawIds.length===2&&['hood','shelf'].includes(model)){
    const cs=rawIds.map(id=>byId.get(id)),a=cs.find(c=>c&&span(c)===2),b=cs.find(c=>a&&c?.letter===(a.letter==='A'?'B':'G'));
    if(a&&b&&sameBay(a,b))rawIds=[a.id];
   }
   const ids=pair(rawIds);
   if(!ids||!canUse(ids,model)||ids.some(id=>used.has(id)))continue;
   ids.forEach(id=>used.add(id));out.push({ids,model});
  }
  return out;
 }
 function index(entries){const map=new Map(entries.flatMap(e=>e.ids.map(id=>[id,e])));for(const c of cells)if(span(c)===2&&!map.has(c.id))map.set(c.id,{ids:[c.id],model:'hood'});return map;}
 function group(entries,id){return entries.find(e=>e.ids.includes(id))?.ids.slice()||[id];}
 function pick(entries,current,id,replace=false){
  if(!byId.has(id))return current.slice();
  const g=group(entries,id);
  if(!replace&&current.length===1&&g.length===1&&!current.includes(id)){
   const p=pair([...current,id]);if(p)return p;
  }
  return g;
 }
 function extend(entries,current,dir){
  if(current.length!==1)return null;
  const id=neighbor(current[0],dir);if(!id||group(entries,id).length>1)return null;
  return pair([current[0],id]);
 }
 function apply(entries,ids,model){
  ids=pair(ids);if(!ids)return null;
  if(model!=='default'&&!canUse(ids,model))return null;
  // A two-level shelf is indivisible until explicitly reset. Do not silently erase half.
  if(entries.some(e=>e.ids.some(id=>ids.includes(id))&&e.ids.some(id=>!ids.includes(id))))return null;
  const next=entries.filter(e=>!e.ids.some(id=>ids.includes(id)));
  if(model!=='default')next.push({ids,model});
  return validate(next);
 }
 function bounds(entry){const cs=entry.ids.map(id=>byId.get(id));const c=cs[0],last=cs.at(-1),base=c.y-c.h/2,top=last.y+last.h/2;return {x:c.x,z:c.z,y:(base+top)/2,w:c.w,h:top-base,d:c.d,base,top,cells:cs};}
 return {validate,index,group,pick,extend,apply,bounds,neighbor,canUse};
}
const PALLET_HEIGHT=.144;
const PALLET_BOARD=.022;
const PALLET_BLOCK_HEIGHT=.078;
// Board widths and positions are expressed in metres for a nominal 1.20 × .80 pallet.
// The five top boards run along X, with three transverse boards underneath them.
const TOP_BOARDS=[
 [-.3275,.145,'b18d59'],[-.16375,.100,'c19b68'],[0,.145,'b68f5c'],
 [.16375,.100,'bc9866'],[.3275,.145,'b18d59']
];
const OUTER_BLOCK_COLUMNS=[-.5275,.5275];
const BLOCK_COLUMNS=[-.5275,0,.5275];
const RUNNERS=[[-.35,.10],[0,.145],[.35,.10]];
function drawEuroPallet(box,x,base,z,width,depth,wood,detailed=true){
 const sx=width/1.2,sz=depth/.8;
 const plankHeight=detailed?PALLET_BOARD:PALLET_BOARD*2;
 for(const [offset,plankWidth,color] of TOP_BOARDS){
  box(x,base+PALLET_HEIGHT-plankHeight/2,z+offset*sz,width,plankHeight,plankWidth*sz,color,wood);
 }
 if(detailed){
  for(const offset of BLOCK_COLUMNS){
   box(x+offset*sx,base+PALLET_HEIGHT-1.5*PALLET_BOARD,z,.145*sx,PALLET_BOARD,depth,'a58252',wood);
  }
 }
 for(const [offset,runnerWidth] of RUNNERS){
  const rowZ=z+offset*sz;
  box(x,base+PALLET_BOARD/2,rowZ,width,PALLET_BOARD,runnerWidth*sz,'957247',wood);
  for(const column of detailed?BLOCK_COLUMNS:OUTER_BLOCK_COLUMNS){
   box(x+column*sx,base+PALLET_BOARD+PALLET_BLOCK_HEIGHT/2,rowZ,.145*sx,PALLET_BLOCK_HEIGHT,runnerWidth*sz,'927148',wood);
  }
 }
 return base+PALLET_HEIGHT;
}
function drawShelfPallets(box,b,wood,detailed=true){
 const gap=.02;
 const width=Math.min(1.2,b.w-.03);
 const depth=Math.min(.8,(b.d-.02-gap)/2);
 const offset=(depth+gap)/2;
 drawEuroPallet(box,b.x,b.base,b.z-offset,width,depth,wood,detailed);
 return drawEuroPallet(box,b.x,b.base,b.z+offset,width,depth,wood,detailed);
}
// Reference: tightly packed shaped cardboard envelopes, wooden pallets and teal piston cartons.
// Extrude a piecewise-profiled envelope along the stacking axis; the top
// leans slightly sideways. The shaped silhouette is preserved on both faces.
function envelope(quad,rows,z,base,lean,thickness,color,accent,cardboard){
 const front=p=>[p[0],p[1],z+lean*(p[1]-base)+thickness/2];
 const back=p=>[p[0],p[1],z+lean*(p[1]-base)-thickness/2];
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1][0],b=rows[i-1][1],c=rows[i][1],d=rows[i][0];
  const tint=i===1||i===rows.length-1?accent:color;
  quad([front(a),front(b),front(c),front(d)],tint,1.03,cardboard);
  quad([back(a),back(d),back(c),back(b)],tint,.89,cardboard);
  quad([front(b),back(b),back(c),front(c)],'a54639',1.12,cardboard);
  quad([front(a),front(d),back(d),back(a)],color,.76,cardboard);
  if(i===1)quad([front(a),back(a),back(b),front(b)],accent,.96,cardboard);
  if(i===rows.length-1)quad([front(d),front(c),back(c),back(d)],accent,.92,cardboard);
 }
}
// Three distinct silhouettes per category, inspired by the warehouse photos.
// Profile columns: normalized horizontal position, lower edge, upper edge.
// The lower hem rises over the wheel opening. A short bumper nose and
// a tall, narrow mounting end give each wrapped fender its side profile.
const WING_PROFILES=[
 [[-.5,.12,.35],[-.39,0,.51],[-.31,.29,.58],[-.19,.48,.65],[-.03,.54,.70],[.13,.48,.76],[.26,.27,.82],[.34,0,.89],[.42,.06,1],[.50,.53,.94]],
 [[-.5,.16,.33],[-.37,.02,.47],[-.30,.25,.52],[-.18,.40,.59],[-.02,.46,.64],[.12,.42,.70],[.23,.24,.78],[.32,0,.88],[.44,.04,1],[.50,.58,.93]],
 [[-.5,.08,.38],[-.41,0,.48],[-.32,.27,.56],[-.21,.45,.63],[-.06,.52,.67],[.09,.49,.72],[.23,.33,.79],[.34,.02,.86],[.43,0,1],[.50,.52,.91]]
];
const HOOD_PROFILES=[
 [[-.50,.11,.84],[-.40,.02,.98],[-.28,0,1],[-.16,0,.88],[.02,0,.81],[.16,.003,.85],[.31,.008,.99],[.42,.035,.94],[.50,.15,.82]],
 [[-.50,.19,.71],[-.39,.035,.91],[-.25,0,1],[-.15,0,.86],[0,0,.78],[.14,0,.85],[.24,0,1],[.40,.035,.91],[.50,.19,.71]],
 [[-.50,.045,.92],[-.43,.012,.98],[-.32,0,1],[-.20,0,.89],[0,0,.82],[.20,0,.89],[.32,0,1],[.43,.012,.98],[.50,.045,.92]]
];
const WING_STYLE=[
 {width:.96,height:.62,depth:.042,color:'c5a16a',accent:'ad4c43'},
 {width:.88,height:.555,depth:.039,color:'b99460',accent:'c7a36f'},
 {width:1,height:.59,depth:.048,color:'d0af7b',accent:'a38b64'}
];
const HOOD_STYLE=[
 {width:.97,height:1.49,depth:.081,color:'c4a36e',accent:'af8c59'},
 {width:.91,height:1.46,depth:.09,color:'d0b382',accent:'a9895d'},
 {width:1,height:1.44,depth:.074,color:'bd9b65',accent:'c6a477'}
];
// Stable pseudo-random arrangement keyed to the physical address, not frame
// time or inventory. A shuffled cycle guarantees all three variants per shelf.
function shelfSeed(b,model){
 const key=(b.cells?.map(c=>c.id).join('+')||[b.x,b.y,b.z].join(','))+'|'+model;
 let hash=2166136261;for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);
 return hash>>>0;
}
function packingPlan(b,model){
 if(model!=='wing'&&model!=='hood')return [];
 let seed=shelfSeed(b,model);
 const random=()=>{seed=(seed+0x6D2B79F5)>>>0;let n=seed;n=Math.imul(n^(n>>>15),n|1);n^=n+Math.imul(n^(n>>>7),n|61);return ((n^(n>>>14))>>>0)/4294967296;};
 const wing=model==='wing',styles=wing?WING_STYLE:HOOD_STYLE;
 const count=10;
 const lean=(wing?.065:.045)+random()*(wing?.045:.030);
 const pitch=(b.d-.26)/count,origin=b.z-lean*(wing?.62:1.49)/2;
 let order=[],out=[];
 for(let i=0;i<count;i++){
  if(!order.length){order=[0,1,2];for(let j=2;j>0;j--){const k=Math.floor(random()*(j+1));[order[j],order[k]]=[order[k],order[j]];}}
  const variant=order.pop(),style=styles[variant];
  out.push({variant,z:origin+(i-(count-1)/2)*pitch,lean,width:style.width*(wing?b.w-.20:b.w-.13),height:style.height,depth:style.depth,color:style.color,accent:style.accent,sticker:random()<.5?'9edc59':'d5bd56'});
 }
 return out;
}
function wingPack(quad,b,base,side,p,cardboard){
 const {width:w,height:h,z,lean,depth,variant,color,accent}=p;
 const rows=WING_PROFILES[variant].map(([u,low,high])=>[[b.x+side*u*w,base+(1-high)*h],[b.x+side*u*w,base+(1-low)*h]]);
 envelope(quad,rows,z,base,lean,depth,color,accent,cardboard);
 // The narrow return facing the aisle carries a contrasting paper label.
 const [endLow,endHigh]=rows.at(-1);
 const edge=(v,t)=>{
  const y=endHigh[1]-(endHigh[1]-endLow[1])*v;
  return [endLow[0]+side*.001,y,z+lean*(y-base)+t*depth];
 };
 const band=(lo,hi,l,r,tint)=>quad([edge(lo,l),edge(lo,r),edge(hi,r),edge(hi,l)],tint,1);
 band(.04,.27,-.48,.48,'a54639');
 band(.38,.65,-.39,.39,'eee9d7');
 band(.71,.84,-.37,.37,p.sticker);
}
function hoodPack(quad,b,base,side,p,cardboard){
 const {width:w,height:h,z,lean,depth,variant,color,accent}=p;
 // Broad stamped face with chamfered shoulders. The two outer folds taper
 // into a narrower spine, with folded cardboard edges.
 const profile=HOOD_PROFILES[variant];
 function vertex(u,v,layer){
  const taper=1-.34*Math.max(0,(Math.abs(u)-.28)/.22);
  // Stored on its side: the windshield edge (v=1) faces the back of the shelf.
  const height=h*(.5-u);
  return [b.x-side*(v-.5)*w,base+height,z+lean*height+layer*depth*taper/2];
 }
 for(let i=1;i<profile.length;i++){
  const [u,bottom,top]=profile[i-1],[v,low,high]=profile[i];
  for(const sign of [-1,1]){
   quad([vertex(u,bottom,sign),vertex(v,low,sign),vertex(v,high,sign),vertex(u,top,sign)],
        i===1||i===profile.length-1?accent:color,sign===1?1.04:.94,cardboard);
  }
  for(const [y1,y2,shade] of [[top,high,1.12],[bottom,low,.8]]){
   quad([vertex(u,y1,-1),vertex(v,y2,-1),vertex(v,y2,1),vertex(u,y1,1)],accent,shade,cardboard);
  }
 }
 for(const [u,low,high] of [profile[0],profile.at(-1)]){
  quad([vertex(u,low,-1),vertex(u,high,-1),vertex(u,high,1),vertex(u,low,1)],color,.98,cardboard);
 }
 // Printed panel and folded kraft corner guards on both broad faces.
 for(const sign of [-1,1]){
  const face=(u,v,layer=1.025)=>vertex(u,v,sign*layer);
  const print=(l,r,lo,hi,tint,layer)=>quad([face(l,lo,layer),face(r,lo,layer),face(r,hi,layer),face(l,hi,layer)],tint,1);
  print(-.235,-.218,.08,.88,'af905f');
  print(-.18,.215,.60,.71,'333337');
  print(-.16,-.10,.623,.687,'d3ad53',1.05);
  print(-.08,.19,.66,.672,'efe0bb',1.05);
  print(-.08,.08,.63,.64,'efe0bb',1.05);
  print(-.18,.215,.577,.585,'514239');
  for(const edge of [-1,1]){
   quad([face(edge*.49,.29),face(edge*.39,.16),face(edge*.38,.35),face(edge*.49,.42)],accent,1.1,cardboard);
  }
 }
 // Lapped flap, fold lines, stock sticker and barcode on the windshield edge.
 function spine(y,t){
  const u=.5-y;
  const i=profile.findIndex(column=>column[0]>=u);
  const [right,,rightTop]=profile[i], [left,,leftTop]=profile[i-1];
  const high=leftTop+(rightTop-leftTop)*(u-left)/(right-left);
  const v=vertex(u,high,t);
  v[0]-=side*.002;
  return v;
 }
 function mark(low,high,l,r,tint){
  const cuts=[low,...profile.map(([u])=>.5-u).reverse().filter(y=>low<y&&y<high),high];
  for(let i=1;i<cuts.length;i++){
   quad([spine(cuts[i-1],l),spine(cuts[i-1],r),spine(cuts[i],r),spine(cuts[i],l)],tint,1);
  }
 }
 mark(.24,.69,-.95,-.76,'816746');
 for(const y of [.34,.68])mark(y,y+.006,-.72,.98,'977a53');
 mark(.43,.49,-.70,.77,p.sticker);
 mark(.53,.61,-.74,.80,'f1eadb');
 for(let j=0;j<7;j++){
  const y=.538+j*.008;
  const corners=[spine(y,-.55),spine(y,.49),spine(y+.0025,.49),spine(y+.0025,-.55)];
  for(const c of corners)c[0]-=side*.001;
  quad(corners,'383838',1);
 }
}
function pistonStock(box,b,base,side,cardboard){
 const cols=5,rows=3,w=(b.w-.13)/rows,d=(b.d-.13)/cols,h=.095;
 const heights=[[3,5,4,2,5],[4,6,3,5,4],[5,3,6,4,2]];
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  const x=b.x+side*(r-(rows-1)/2)*w,z=b.z+(c-(cols-1)/2)*d;
  for(let level=0;level<heights[r][c];level++){
   const y=base+(level+.5)*h;
   const color=['126d83','197f92','1d7183','268b9a'][(r+c+level)%4];
   box(x,y,z,w-.018,h-.008,d-.014,color,cardboard);
   // Pale product stickers on the aisle side; white diagonal branding
   // is suggested by two small printed strips on the exposed top carton.
   if(r===rows-1)box(x+side*(w/2-.007),y+.004,z,.009,h*.63,d*.72,'c6d8d6');
   if(level===heights[r][c]-1){
    box(x,y+h/2-.002,z-d*.18,w*.62,.006,.018,'91bfc1');
    box(x+w*.12,y+h/2-.002,z+d*.12,w*.35,.006,.014,'91bfc1');
   }
  }
 }
}
// White wrapped bumper covers lie flat, parallel, with curved end returns.
// Use a closed, bevelled envelope rather than intersecting rectangular boxes.
function bumperStock(quad,b,base,side){
 const count=4,pitch=(b.d-.22)/count;
 const colors=['e8e9e7','f1f2ee','dedfdd','f5f5f0'];
 const offset=shelfSeed(b,'bumper')%4;
 for(let i=0;i<count;i++){
  const variant=(i+offset)%4,z=b.z+(i-(count-1)/2)*pitch;
  const width=(b.w-.15)*[1,.95,.91,.98][variant],height=[.20,.18,.22,.19][variant];
  const depth=.16,curve=[.095,.08,.11,.09][variant];
  const rings=[];
  for(const t of [-1,-.86,-.63,-.32,0,.32,.63,.86,1]){
   const end=Math.pow(Math.abs(t),3),x=b.x+side*t*width/2;
   const center=z+curve*(end-.5),half=depth/2*(1-.35*end),y=base+.012+.015*end;
   const top=y+height*(1-.25*end);
   rings.push([[x,y,center-half*.72],[x,y+.025,center-half],[x,top-.025,center-half],[x,top,center-half*.7],[x,top,center+half*.7],[x,top-.025,center+half],[x,y+.025,center+half],[x,y,center+half*.72]]);
  }
  const tint=colors[variant];
  for(let j=1;j<rings.length;j++)for(let k=0;k<8;k++){
   const a=rings[j-1],c=rings[j],next=(k+1)%8;
   quad([a[k],a[next],c[next],c[k]],tint,k===3?1:k===7?.76:k===0||k===6?.84:.94);
  }
  for(const r of [rings[0],rings.at(-1)]){
   quad([r[0],r[1],r[2],r[3]],tint,.87);
   quad([r[0],r[3],r[4],r[7]],tint,.87);
   quad([r[7],r[4],r[5],r[6]],tint,.87);
  }
  // Narrow translucent packing bands and a printed product label on the top.
  const topPoint=(t,v)=>{const end=Math.pow(Math.abs(t),3);return [b.x+side*t*width/2,base+.012+.015*end+height*(1-.25*end)+.001,z+curve*(end-.5)+v*depth/2*(1-.35*end)];};
  // Match the piecewise linear surface between the existing mesh rings.
  const surface=(t,v)=>{
   const ts=[-1,-.86,-.63,-.32,0,.32,.63,.86,1];let j=ts.findIndex(n=>n>=t);j=Math.max(1,j);const a=ts[j-1],c=ts[j],k=(t-a)/(c-a),p=topPoint(a,v),q=topPoint(c,v);return p.map((n,index)=>n+(q[index]-n)*k);
  };
  for(const t of [-.60,.60])quad([surface(t-.022,-.68),surface(t+.022,-.68),surface(t+.022,.68),surface(t-.022,.68)],'d3d7d6',1);
  quad([surface(.03,-.52),surface(.25,-.52),surface(.25,.52),surface(.03,.52)],'f9f8ed',1);
  quad([surface(.07,-.34),surface(.21,-.34),surface(.21,-.12),surface(.07,-.12)],'696f73',1);
 }
}
function headlightCartons(box,b,base,side,rows,cardboard){
 const length=(b.d-.18)/2,width=b.w*.26,height=.29;
 for(let row=0;row<rows;row++){
  const x=b.x+side*(.5*(rows-1)-row)*(width+.07);
  for(let i=0;i<2;i++){
   const z=b.z+(i-.5)*(length+.035);
   box(x,base+height/2,z,width,height,length,i===row?'b58558':'aa794e',cardboard);
   // Packing tape follows the long lid seam. The stock label faces the aisle.
   box(x,base+height+.002,z,.035,.004,length,'d4b17b');
   box(x+side*(width/2+.002),base+height*.6,z+length*.22,.004,.064,.11,'e9dfc9');
  }
 }
}
// Nested stamped wheel arches, resting flat with staggered edges.
function wingRepairStack(quad,b,base,side){
 const offsets=[[-.035,.012,-.06],[.028,-.02,.05],[-.018,.03,-.03],[.04,.005,.075],[-.024,-.025,-.05]];
 for(const [layer,[dx,dz,angle]] of offsets.entries()){
  const point=(t,r,h)=>{
   const x=(Math.sin(t)*r-.51)*.87,z=Math.cos(t)*r*.61;
   return [b.x+side*(dx+x*Math.cos(angle)-z*Math.sin(angle)),
    base+layer*.018+h,b.z+dz+x*Math.sin(angle)+z*Math.cos(angle)];
  };
  const profile=t=>[
   point(t,1.02+.055*Math.cos(t),.006),
   point(t,.77,.034),
   point(t,.67,.027),
   point(t,.66,.008)
  ];
  let prev=profile(0);
  for(let i=1;i<=12;i++){
   const next=profile(Math.PI*i/12);
   for(let band=0;band<3;band++){
    quad([prev[band],next[band],next[band+1],prev[band+1]],
     ['9ba8ad','c2cdd0','758289'][band],.87+.12*Math.sin(i*Math.PI/12));
   }
   prev=next;
  }
 }
}
function drawShelf(box,quad,b,model,side,accent,showStock=true,{WOOD,CARDBOARD}={},placePallets){
 if(accent)box(b.x+side*.57,b.base+.012,b.z,.065,.018,b.d-.06,accent);
 const platform={x:b.x,z:b.z,w:b.w,d:b.d,base:model==='wingRepair'?0:b.base};
 const base=placePallets?placePallets(platform,WOOD):drawShelfPallets(box,platform,WOOD);
 if(model==='shelf')return;
 // Pistons are stored outside the address inventory: always show their assigned model.
 if(model==='piston'){pistonStock(box,b,base,side,CARDBOARD);return;}
 if(!showStock)return;
 if(model==='wingRepair'){wingRepairStack(quad,b,base,side);return;}
 if(model==='headlight'||model==='headlightDouble'){headlightCartons(box,b,base,side,model==='headlight'?1:2,CARDBOARD);return;}
 if(model==='bumper'){bumperStock(quad,b,base,side);return;}
 for(const pack of packingPlan(b,model)){
  const fitted={...pack,height:Math.min(pack.height,b.top-base-.001)};
  if(model==='wing')wingPack(quad,b,base,side,fitted,CARDBOARD);else hoodPack(quad,b,base,side,fitted,CARDBOARD);
 }
}
// Two painted chevrons lead from the aisle centre toward the selected bay.
function drawBayApproach(quad,cell,aisleX){
 const towardRack=Math.sign(cell.x-aisleX);
 for(const distance of [.48,.98]){
  const tip=aisleX+towardRack*distance;
  const point=(back,across)=>[tip-towardRack*back,.092,cell.z+across];
  for(const edge of [-1,1]){
   quad([point(0,0),point(.25,edge*.34),point(.37,edge*.34),point(.12,0)],'ffcf61');
  }
 }
}
function drawBayFrame(box,cell,aisleX,rackWidth){
 const towardAisle=Math.sign(aisleX-cell.x);
 const x=cell.x+towardAisle*(rackWidth/2+.05);
 const thickness=.065;
 for(const edge of [-1,1]){
  box(x,cell.y+edge*cell.h/2,cell.z,.075,thickness,cell.d+thickness,'ffe197');
  box(x,cell.y,cell.z+edge*cell.d/2,.075,cell.h-thickness,thickness,'ffbd43');
 }
}
const api={createShelfEditor,drawShelf,drawEuroPallet,drawShelfPallets,PALLET_HEIGHT,packingPlan,drawBayApproach,drawBayFrame};
if(typeof module!=='undefined')module.exports=api;else root.WarehouseShelves=api;
})(globalThis);
