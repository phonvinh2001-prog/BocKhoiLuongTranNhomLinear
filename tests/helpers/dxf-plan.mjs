// Builds ASCII DXF text shaped like real architectural plans (blocks, nested inserts, door
// arcs, hatches, paper space, frozen layers). Synthetic: no customer drawing is stored here.
export function dxf({unit=4,layers=[],blocks={},entities=[]}={}){
  const out=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1027','9','$INSUNITS','70',String(unit),'0','ENDSEC','0','SECTION','2','TABLES','0','TABLE','2','LAYER'];
  for(const l of layers)out.push('0','LAYER','2',l.name,'70',String(l.frozen?1:0),'62',String(l.off?-7:7));
  out.push('0','ENDTAB','0','ENDSEC','0','SECTION','2','BLOCKS');
  for(const [name,b] of Object.entries(blocks)){out.push('0','BLOCK','8','0','2',name,'70',String(b.flags||0),'10',String(b.base?.[0]||0),'20',String(b.base?.[1]||0),'30','0','3',name);for(const e of b.entities)out.push(...e);out.push('0','ENDBLK','8','0');}
  out.push('0','ENDSEC','0','SECTION','2','ENTITIES');for(const e of entities)out.push(...e);out.push('0','ENDSEC','0','EOF');
  return out.join('\r\n');
}
const n=v=>String(Math.round(v*1e6)/1e6);
export const line=(layer,x1,y1,x2,y2,extra=[])=>['0','LINE','8',layer,...extra,'10',n(x1),'20',n(y1),'30','0','11',n(x2),'21',n(y2),'31','0'];
export const lw=(layer,pts,closed=true,extra=[])=>['0','LWPOLYLINE','8',layer,...extra,'90',String(pts.length),'70',closed?'1':'0',...pts.flatMap(p=>['10',n(p[0]),'20',n(p[1]),...(p[2]?['42',n(p[2])]:[])])];
export const arc=(layer,cx,cy,r,a0,a1)=>['0','ARC','8',layer,'10',n(cx),'20',n(cy),'30','0','40',n(r),'50',n(a0),'51',n(a1)];
export const circle=(layer,cx,cy,r)=>['0','CIRCLE','8',layer,'10',n(cx),'20',n(cy),'30','0','40',n(r)];
export const text=(layer,x,y,s)=>['0','TEXT','8',layer,'10',n(x),'20',n(y),'30','0','40','250','1',s];
export const solid=(layer,x0,y0,x1,y1)=>['0','SOLID','8',layer,'10',n(x0),'20',n(y0),'11',n(x1),'21',n(y0),'12',n(x0),'22',n(y1),'13',n(x1),'23',n(y1)];
export const insert=(layer,name,x,y,{sx=1,sy=sx,rot=0,mirror=false,cols,rows,dc,dr}={})=>['0','INSERT','8',layer,'2',name,'10',n(x),'20',n(y),'30','0','41',n(sx),'42',n(sy),'50',n(rot),...(cols?['70',String(cols),'71',String(rows||1),'44',n(dc||0),'45',n(dr||0)]:[]),...(mirror?['210','0','220','0','230','-1']:[])];
export const hatch=(layer,pts)=>['0','HATCH','8',layer,'10','0','20','0','30','0','2','SOLID','70','1','71','0','91','1','92','2','72','0','73','1','93',String(pts.length),...pts.flatMap(p=>['10',n(p[0]),'20',n(p[1])]),'97','0','75','0','76','1','98','0'];
const rect=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
// Two rooms side by side, 200 mm walls drawn as loose lines inside a nested block, a door
// block (leaf + swing arc) in room 1, a window across the top wall, axis lines, furniture, a
// hatch tracing room 2, a frozen layer, an off layer and a paper-space frame.
export function twoRooms({rot=0,at=[150000,80000],mirror=false}={}){
  const W='0',walls=[
    // room 1 interior 0..6000 x 0..4000, door gap 1000..1900 in the bottom wall
    line(W,-200,-200,1000,-200),line(W,1900,-200,6400,-200),line(W,0,0,1000,0),line(W,1900,0,6000,0),line(W,1000,-200,1000,0),line(W,1900,-200,1900,0),
    // top wall with window gap 2500..4000
    line(W,-200,4200,2500,4200),line(W,4000,4200,9200,4200),line(W,0,4000,2500,4000),line(W,4000,4000,6000,4000),line(W,2500,4000,2500,4200),line(W,4000,4000,4000,4200),
    line(W,-200,-200,-200,4200),line(W,0,0,0,4000),line(W,6000,0,6000,4000),line(W,6200,0,6200,4000),
    // room 2 interior 6200..9000 x 0..4000
    line(W,6200,0,9000,0),line(W,6400,-200,9200,-200),line(W,6200,4000,9000,4000),line(W,9000,0,9000,4000),line(W,9200,-200,9200,4200)];
  const plan=[
    insert('A-WALL','TUONG',0,0),insert('A-DOOR','CUA90',1000,0),
    line('A-WIND',2500,4050,4000,4050),line('A-WIND',2500,4150,4000,4150),line('A-WIND',2500,4000,4000,4000),line('A-WIND',2500,4200,4000,4200),
    line('A-GRID',-1500,2000,10500,2000),line('A-GRID',3000,-1500,3000,5500),line('A-GRID',7600,-1500,7600,5500),
    lw('A-FURN',rect(2500,1700,3700,2300)),circle('A-FURN',1500,3000,300),insert('A-FURN','GHE',4500,1000,{cols:3,rows:2,dc:500,dr:600}),
    solid('A-COLS',-200,-200,0,0),solid('A-COLS',6000,-200,6200,0),
    hatch('A-HATCH-SAN',rect(6200,0,9000,4000)),
    text('A-ANNO',2500,2500,'PHONG KHACH'),text('A-DIMS',3000,-800,'6000'),['0','DIMENSION','8','A-DIMS','2','*D1','10','0','20','-800','70','0'],
    line('OLD-XREF',100,100,5900,3900),line('A-HIDE',100,3900,5900,100)];
  return dxf({unit:4,layers:[{name:'OLD-XREF',frozen:true},{name:'A-HIDE',off:true},{name:'A-WALL'}],
    blocks:{TUONG:{entities:walls},CUA90:{entities:[line('0',0,0,0,900),arc('0',0,0,900,0,90)]},GHE:{base:[200,200],entities:[lw('0',rect(0,0,400,400))]},PLAN:{entities:plan}},
    entities:[insert('0','PLAN',at[0],at[1],{rot,mirror}),lw('KHUNG',rect(0,0,420000,297000),true,['67','1']),line('A-HIDE',0,0,1,1)]});
}
// Room with a semicircular end drawn as bulge polylines: 4000 x 3000 plus a radius-1500 arc.
export function roundRoom(){
  const inner=[[0,0],[4000,0,1],[4000,3000],[0,3000]],outer=[[-200,-200],[4000,-200,1],[4000,3200],[-200,3200]];
  return dxf({unit:4,entities:[lw('TUONG',inner),lw('TUONG',outer),line('TRUC',-1000,1500,6500,1500)]});
}
