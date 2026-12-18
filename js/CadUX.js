// AutoCAD-style handling on top of CadController and PlanController: smooth
// redraw, repeat of the last command, window/crossing selection, hover,
// grips, ERASE/COPY/PAN/ZOOM WINDOW, the edge-type picker and the Ctrl+1
// properties panel. Quantities are only ever recalculated through the
// existing calculate/commit paths, never computed here.
import {polygonError,snapPoint,segmentsOf,parseCadInput,distance,EPS} from './CadGeometry.js';
import {openingsError,pointInRegion,openingArea} from './PlanGeometry.js';
import {regionHits,overlappingRegion} from './RegionEditing.js';
import {canonicalCommand,REPEATABLE,regionsInRect,nearestEdge,gripsOf,hitGrip,applyGrip,gripByDistance,normRect} from './CadInput.js';
import {FIELD_RULES,fieldValue} from './ParameterFields.js';
import {escapeHTML} from './QuantityRules.js';

const EDGE_TYPES=[['WALL_V','V góc'],['SHADOW','Shadow'],['FASCIA','Fascia'],['NONE','Không viền']];
const DRAG_PX=4;

export default class CadUX{
  constructor(app){
    this.app=app;this.cad=app.cad;this.plan=app.plan;this.ui=app.cad.ui;
    this.lastTool=null;this.pending=null;this.press=null;this.rect=null;this.hoverId=null;this.hoverEdge=-1;this.grip=null;this.panMode=false;this.pan=null;this.zoomWindow=null;this.lastPicked='zone';
    this.smoothDraw();this.wrapCommand();this.hookMouse();this.hookKeys();this.hookOverlay();this.buildProperties();this.enhanceFields();
  }
  // --- 1. One redraw per animation frame, however many mouse events arrive. ---
  smoothDraw(){
    const a=this.app,drawNow=a.draw.bind(a);let queued=false;a.drawNow=drawNow;
    a.draw=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;drawNow();this.renderProperties();});};
  }
  status(){return this.plan.status();}
  idleSelect(){const a=this.app,c=this.cad;return !c.session.tool&&!this.plan.draft&&!this.plan.moving&&a.state.mode!=='DRAW'&&!a.state.isJointEditing&&!this.app.outline?.mode&&!this.panMode&&!this.zoomWindow&&!this.grip;}
  // --- 2. Commands: repeat with Enter/Space/right click, noun-verb, new commands. ---
  wrapCommand(){
    const c=this.cad,original=c.command.bind(c);
    c.command=text=>{
      const t=String(text??'').trim(),up=t.toUpperCase(),name=canonicalCommand(up),busy=this.status().busy;
      if(this.grip&&(t===''||up==='FINISH'||!name))return this.gripInput(t);
      if(this.panMode&&(t===''||up==='FINISH'||up==='CANCEL'))return this.stopPan();
      if(this.zoomWindow&&(t===''||up==='FINISH'||up==='CANCEL')){this.zoomWindow=null;c.message('Đã thoát ZW');this.app.draw();return;}
      if(!busy&&(t===''||up==='FINISH')){
        if(this.pending)return this.runPending();
        if(this.lastTool){c.message('Lặp lệnh '+this.lastTool);return c.command(this.lastTool);}
      }
      if(!busy&&name){
        if(name==='E')return this.verb('E');
        if(name==='CO')return this.verb('CO');
        if(name==='M'){this.lastTool='M';return this.verb('M');}
      }
      if(name==='P')return this.startPan();
      if(name==='ZW')return this.startZoomWindow();
      if(name==='PR')return this.toggleProperties();
      if(name&&this.pending&&!['U','REDO','Z','ZA','F3','F8','F9','F10','F11','F12'].includes(name)){this.pending=null;}
      if(name&&(REPEATABLE.has(up)||REPEATABLE.has(name))&&name!=='C')this.lastTool=REPEATABLE.has(up)?up:name;
      return original(text);
    };
  }
  verb(name){
    if(name==='E'&&this.lastPicked==='hole'&&this.plan.selectedHole)return this.erase();
    if(this.plan.selectedIds.size)return this.execute(name);
    this.pending=name;const label={M:'MOVE',CO:'COPY',E:'ERASE'}[name];
    this.cad.message(`${label}: chọn vùng (click hoặc kéo khung), Enter để thực hiện, Esc hủy`);this.app.draw();
  }
  runPending(){const name=this.pending;if(!this.plan.selectedIds.size)return this.cad.message('Chưa chọn vùng nào. Click hoặc kéo khung để chọn, Esc hủy',true);this.pending=null;this.execute(name);}
  execute(name){
    try{if(name==='E')return this.erase();if(name==='CO'){this.lastTool='CO';return this.plan.startMove(true);}return this.plan.startMove(false);}
    catch(e){this.cad.message(e.message,true);}
  }
  erase(){
    const p=this.plan,a=this.app;
    if(this.lastPicked==='hole'&&p.selectedHole&&(a.state.openings||[]).some(h=>h.id===p.selectedHole)){const id=p.selectedHole;p.selectedHole=null;this.lastPicked='zone';p.changeOpening(id,null,true);this.cad.message('Đã xóa lỗ kỹ thuật. U để hoàn tác');return;}
    const ids=[...p.selectedIds];if(!ids.length)return this.cad.message('Chưa chọn vùng để xóa',true);
    const start=p.history.length;
    for(const id of ids){const index=a.state.projectZones.findIndex(z=>z.id===id);if(index>=0)p.removeRegion(index);}
    // One undo step brings back everything erased together.
    if(p.history.length>start+1)p.history.splice(start+1);
    p.selectedIds.clear();p.refresh();a.draw();this.cad.message(`Đã xóa ${ids.length} vùng. U để hoàn tác`);
  }
  startPan(){this.panMode=true;this.app.cvs.classList.add('cad-panning');this.cad.message('PAN: kéo chuột trái để dời màn hình · Enter, Esc hoặc chuột phải để thoát');}
  stopPan(){this.panMode=false;this.pan=null;this.app.cvs.classList.remove('cad-panning');this.cad.message('Đã thoát PAN');}
  startZoomWindow(){this.zoomWindow={a:null,b:null};this.cad.message('ZW: chọn góc thứ nhất của khung zoom');}
  // --- 3. Mouse ---
  hookMouse(){
    const a=this.app,c=this.cad,down=a.cont.onmousedown,move=a.cont.onmousemove,menu=a.cont.oncontextmenu;let lastMiddle=0;
    a.cont.onmousedown=e=>{
      if(e.target!==a.cvs)return down(e);
      if(e.button===1){const now=Date.now();if(now-lastMiddle<350){e.preventDefault();lastMiddle=0;this.ui.fit();return;}lastMiddle=now;return down(e);}
      if(e.button!==0)return down(e);
      const p=a.getMouse(e),scale=a.state.scale;a.cvs.focus?.({preventScroll:true});
      if(this.panMode){e.preventDefault();this.pan={x:e.clientX,y:e.clientY};return;}
      if(this.zoomWindow){e.preventDefault();if(!this.zoomWindow.a){this.zoomWindow.a=p;c.message('ZW: chọn góc đối diện');}else{const q=this.zoomWindow.a;this.zoomWindow=null;if(Math.abs(q.x-p.x)*scale<4||Math.abs(q.y-p.y)*scale<4)return c.message('Khung zoom quá nhỏ',true);this.ui.fit([q,p]);c.message('Đã zoom theo khung');}return;}
      if(this.grip){e.preventDefault();this.commitGrip(this.grip.preview||this.grip.start);return;}
      if(this.plan.interaction==='TRIM'&&!c.session.tool&&!this.plan.draft&&!this.plan.moving&&!a.state.isJointEditing&&a.state.mode!=='DRAW'&&!this.app.outline?.mode){e.preventDefault();this.trimClick(p);return;}
      if(!this.idleSelect()||this.plan.interaction!=='SELECT')return down(e);
      e.preventDefault();
      const grips=this.gripsAvailable()?gripsOf(a.state.points):[],g=hitGrip(p,grips,{scale});
      if(g){this.startGrip(g,e);return;}
      this.press={x:e.clientX,y:e.clientY,world:p,shift:e.shiftKey};this.rect=null;
    };
    a.cont.onmousemove=e=>{
      if(this.pan){a.state.panX+=e.clientX-this.pan.x;a.state.panY+=e.clientY-this.pan.y;this.pan={x:e.clientX,y:e.clientY};this.ui.viewMode='MANUAL';a.draw();return;}
      if(this.grip&&e.target===a.cvs){this.moveGrip(e);return;}
      if(this.press){if(Math.hypot(e.clientX-this.press.x,e.clientY-this.press.y)>DRAG_PX){this.rect={a:this.press.world,b:a.getMouse(e)};a.draw();}return;}
      move(e);
      if(e.target!==a.cvs)return;const p=a.getMouse(e);
      if(this.zoomWindow?.a){this.zoomWindow.b=p;a.draw();}
      if(this.idleSelect()&&this.plan.interaction==='SELECT'){const hits=regionHits(p,a.state.projectZones,9/a.state.scale),id=hits.length?a.state.projectZones[hits[0]].id:null;const g=this.gripsAvailable()?hitGrip(p,gripsOf(a.state.points),{scale:a.state.scale}):null,gk=g?g.kind+g.index:null;if(id!==this.hoverId||gk!==this.hoverGrip){this.hoverId=id;this.hoverGrip=gk;a.draw();}}
      else if(this.plan.interaction==='TRIM'){const i=nearestEdge(p,a.state.edges||[],{scale:a.state.scale});if(i!==this.hoverEdge){this.hoverEdge=i;a.draw();}}
      else if(this.hoverId!==null){this.hoverId=null;a.draw();}
    };
    window.addEventListener('mouseup',e=>{
      if(this.pan){this.pan=null;return;}
      if(this.grip?.dragging){this.commitGrip(this.grip.preview||this.grip.start);return;}
      if(this.grip)return;
      const press=this.press;if(!press)return;this.press=null;
      if(this.rect){const r=this.rect;this.rect=null;this.windowSelect(r.a,r.b,press.shift||!!this.pending);return;}
      this.clickSelect(press.world,press.shift||!!this.pending);
    });
    a.cont.oncontextmenu=e=>{
      if(e.target!==a.cvs)return menu?.(e);e.preventDefault();
      if(this.panMode)return this.stopPan();
      if(this.grip){this.cancelGrip();return;}
      if(this.plan.interaction==='TRIM'){const i=nearestEdge(a.getMouse(e),a.state.edges||[],{scale:a.state.scale});if(i>=0)return this.edgeMenu(i,e.clientX,e.clientY);}
      return menu?.(e);
    };
  }
  clickSelect(p,additive){
    const a=this.app,p0=this.plan;
    // A click inside a hole of the region being edited picks the hole, so ERASE/Delete removes it.
    const hole=(a.state.openings||[]).find(h=>h.type==='circle'?distance(p,h.center)<=h.radius:pointInRegion(p,h.points,[]));
    if(hole&&!additive&&!this.pending&&a.state.activeZoneId&&pointInRegion(p,a.state.points,[])){p0.selectedHole=hole.id;this.lastPicked='hole';p0.refresh();a.draw();this.cad.message(`Đã chọn ${hole.name||'lỗ'} · E/Delete xóa · U hoàn tác`);return;}
    this.lastPicked='zone';p0.pickRegion(p,additive);
    if(this.pending)this.cad.message(`${({M:'MOVE',CO:'COPY',E:'ERASE'})[this.pending]}: đã chọn ${p0.selectedIds.size} vùng · chọn thêm hoặc Enter để thực hiện`);
  }
  windowSelect(start,end,additive){
    const a=this.app,p=this.plan,ids=regionsInRect(start,end,a.state.projectZones),crossing=end.x<start.x;
    const set=additive?new Set([...p.selectedIds,...ids]):new Set(ids);this.lastPicked='zone';
    if(set.size&&!set.has(a.state.activeZoneId)){const index=a.state.projectZones.findIndex(z=>set.has(z.id));p.select(index,{preserveSelection:true});}
    p.selectedIds=set;p.refresh();a.draw();
    this.cad.message(`${crossing?'Khung cắt':'Khung chọn'}: ${ids.length} vùng · đang chọn ${set.size}${this.pending?' · Enter để thực hiện':' · M di chuyển · CO chép · E xóa'}`);
  }
  trimClick(p){
    const a=this.app,i=nearestEdge(p,a.state.edges||[],{scale:a.state.scale});
    if(i<0)return this.cad.message('Viền: chưa trúng cạnh nào. Đưa chuột sát cạnh (cạnh sáng lên) rồi click; chuột phải để chọn loại viền');
    const types=EDGE_TYPES.map(t=>t[0]),e=a.state.edges[i];this.setEdge(i,types[(types.indexOf(e.type)+1)%types.length]);
  }
  setEdge(i,type){const a=this.app,e=a.state.edges[i];if(!e)return;e.type=type;a.calculate();this.cad.message(`Cạnh ${i+1}: ${EDGE_TYPES.find(t=>t[0]===type)[1]} · khối lượng đã tính lại`);a.draw();}
  edgeMenu(i,x,y){
    document.getElementById('cad_edge_menu')?.remove();const m=document.createElement('div');m.id='cad_edge_menu';m.className='cad-edge-menu';m.setAttribute('role','menu');
    const e=this.app.state.edges[i],len=Math.hypot(e.p2.x-e.p1.x,e.p2.y-e.p1.y)*1000;const title=document.createElement('p');title.textContent=`Cạnh ${i+1} · ${len.toFixed(0)} mm`;m.append(title);
    for(const [type,label] of EDGE_TYPES){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(e.type===type));b.textContent=label;b.addEventListener('click',()=>{m.remove();this.setEdge(i,type);});m.append(b);}
    m.style.left=Math.min(innerWidth-170,x)+'px';m.style.top=Math.min(innerHeight-190,y)+'px';document.body.append(m);m.querySelector('button')?.focus();
    const close=ev=>{if(!m.contains(ev.target)){m.remove();document.removeEventListener('mousedown',close,true);}};setTimeout(()=>document.addEventListener('mousedown',close,true));
    m.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.stopPropagation();m.remove();}});
  }
  // --- 4. Grips on the region being edited ---
  gripsAvailable(){const a=this.app,p=this.plan;return this.idleSelect()&&p.interaction==='SELECT'&&a.state.activeZoneId&&p.selectedIds.size===1&&p.selectedIds.has(a.state.activeZoneId)&&a.state.points.length>=3;}
  startGrip(g,e){
    this.grip={g,start:structuredClone(this.app.state.points),preview:null,press:{x:e.clientX,y:e.clientY},dragging:false};this.cad.gripBase={x:g.x,y:g.y};this.cad.lastMouse=e;this.cad.pointerInside=true;
    this.cad.message(g.kind==='vertex'?'Grip đỉnh: kéo hoặc click vị trí mới · gõ khoảng dời rồi Enter · Esc hủy':'Grip cạnh: dời cạnh song song · gõ khoảng dời rồi Enter · Esc hủy');this.app.draw();
  }
  gripPick(e){
    const a=this.app,c=this.cad,g=this.grip.g,raw=a.getMouse(e),scale=a.state.scale,base=c.gripBase,ortho=c.options.ortho||e.shiftKey,pts=this.grip.start,n=pts.length;
    // The edges that move with the grip are not snap targets.
    const moving=g.kind==='vertex'?[(g.index-1+n)%n,g.index]:[(g.index-1+n)%n,g.index,(g.index+1)%n],own=segmentsOf(pts).filter((s,i)=>!moving.includes(i));
    const others=a.state.projectZones.filter(z=>z.id!==a.state.activeZoneId).flatMap(z=>segmentsOf(z.savedState.points));
    const reach=9/scale+(ortho?Math.min(Math.abs(raw.x-base.x),Math.abs(raw.y-base.y)):0);
    const s=snapPoint(raw,[...own,...others,...c.input.nearSegments(raw,reach)],{scale,base,ortho,enabled:c.options.snap,grid:c.options.grid?c.options.gridStep:0,types:c.options.types,circles:c.input.getCircles(),cycle:c.snapCycle});
    return c.track(raw,s,base,{ortho});
  }
  moveGrip(e){
    const c=this.cad;if(!this.grip.dragging&&Math.hypot(e.clientX-this.grip.press.x,e.clientY-this.grip.press.y)>DRAG_PX&&e.buttons&1)this.grip.dragging=true;
    c.lastMouse=e;c.pointerInside=true;const q=this.gripPick(e);c.snap=q;c.cursor=q;c.acquire(q);this.grip.preview=applyGrip(this.grip.start,this.grip.g,q);c.updateCoordinates();this.app.draw();
  }
  gripInput(text){
    const c=this.cad;try{
      if(!text||text.toUpperCase()==='FINISH')return this.commitGrip(this.grip.preview||this.grip.start);
      const input=parseCadInput(text,c.options.unit);
      if(input.type==='DIST')return this.commitGrip(gripByDistance(this.grip.start,this.grip.g,c.cursor,input.length));
      if(input.type==='REL'||input.type==='POLAR'||input.type==='ABS'){const b=c.gripBase,to=input.type==='ABS'?{x:input.x,y:input.y}:input.type==='REL'?{x:b.x+input.x,y:b.y+input.y}:{x:b.x+input.length*Math.cos(input.angle*Math.PI/180),y:b.y-input.length*Math.sin(input.angle*Math.PI/180)};return this.commitGrip(applyGrip(this.grip.start,this.grip.g,to));}
      throw Error('Grip: gõ khoảng dời (ví dụ 150) hoặc @dx,dy');
    }catch(e){c.message(e.message,true);}
  }
  cancelGrip(message='Đã hủy grip, biên giữ nguyên'){this.grip=null;this.cad.gripBase=null;this.cad.snap=null;this.cad.lockLength=null;this.cad.message(message);this.app.draw();}
  commitGrip(points){
    const a=this.app,c=this.cad,p=this.plan,start=this.grip?.start;
    if(!start||JSON.stringify(points)===JSON.stringify(start))return this.cancelGrip('Grip: biên không đổi');
    const err=polygonError(points)||openingsError(points,a.state.openings||[]);if(err)return this.cancelGrip('Không sửa được biên: '+err);
    const hit=overlappingRegion({points,openings:a.state.openings||[]},a.state.projectZones,a.state.activeZoneId);if(hit)return this.cancelGrip('Không sửa được biên: chồng lên '+hit.name);
    this.grip=null;c.gripBase=null;c.snap=null;
    // Same vertex count, so each side keeps its trim type (V góc, shadow…) by position instead of resetting to none.
    const outer=(a.state.edges||[]).filter(e=>!e.openingId);if(outer.length===points.length)outer.forEach((e,i)=>{e.p1=points[i];e.p2=points[(i+1)%points.length];});
    try{p.base=p.snapshot();p.newRegion=false;c.session.record();c.session.draft={points:structuredClone(points),closed:true};c.session.tool=null;c.sync();c.message('Đã sửa biên, khối lượng đã tính lại · U để hoàn tác');}
    catch(e){c.message(e.message,true);}
    a.draw();
  }
  // --- 5. Keys: Delete, Ctrl+A, Ctrl+1, Esc clears the selection ---
  hookKeys(){
    // Registered ahead of CadController's handler so the first Esc can tell a running command from a bare selection.
    window.removeEventListener('keydown',this.cad.keyHandler,true);
    window.addEventListener('keydown',e=>{
      const editing=e.target.matches('input,textarea,select,[contenteditable="true"]')&&e.target.id!=='cmd-input',typed=document.getElementById('cmd-input')?.value;
      if(e.key==='Escape'){const wasBusy=this.status().busy||!!this.grip||!!this.pending||this.panMode||!!this.zoomWindow;if(this.grip)this.cancelGrip();this.pending=null;if(this.panMode)this.stopPan();this.zoomWindow=null;this.press=null;this.rect=null;document.getElementById('cad_edge_menu')?.remove();if(!wasBusy&&!editing&&this.plan.selectedIds.size){this.plan.selectedIds.clear();this.plan.refresh();}this.app.draw();return;}
      if(editing)return;
      if((e.ctrlKey||e.metaKey)&&e.key==='1'){e.preventDefault();this.toggleProperties();return;}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!typed){if(!this.idleSelect())return;e.preventDefault();const zones=this.app.state.projectZones;if(!zones.length)return;if(!zones.some(z=>z.id===this.app.state.activeZoneId))this.plan.select(0,{preserveSelection:true});this.plan.selectedIds=new Set(zones.map(z=>z.id));this.plan.refresh();this.app.draw();this.cad.message(`Đã chọn tất cả ${zones.length} vùng`);return;}
      if(e.key==='Delete'&&!typed&&this.idleSelect()){e.preventDefault();this.verb('E');}
    },true);
    window.addEventListener('keydown',this.cad.keyHandler,true);
  }
  // --- 6. Drawing: hover, selection window, grips, zoom window ---
  hookOverlay(){
    const c=this.cad,overlay=c.drawOverlay.bind(c);
    c.drawOverlay=ctx=>{overlay(ctx);this.drawExtras(ctx);};
  }
  drawExtras(ctx){
    const a=this.app,scale=a.state.scale,s=a.state;ctx.save();
    const ring=(pts,color,width=2,dash=null)=>{ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.strokeStyle=color;ctx.lineWidth=width/scale;ctx.setLineDash(dash?dash.map(d=>d/scale):[]);ctx.stroke();ctx.setLineDash([]);};
    if(this.hoverId!==null&&this.idleSelect()&&this.plan.interaction==='SELECT'&&!this.press){const z=s.projectZones.find(z=>z.id===this.hoverId);if(z&&!this.plan.selectedIds.has(z.id))ring(z.savedState.points,'#3d8fd1',3,[2,3]);}
    if(this.plan.interaction==='TRIM'&&this.hoverEdge>=0&&s.edges?.[this.hoverEdge]){const e=s.edges[this.hoverEdge];ctx.beginPath();ctx.moveTo(e.p1.x,e.p1.y);ctx.lineTo(e.p2.x,e.p2.y);ctx.strokeStyle='#f5a623';ctx.lineWidth=7/scale;ctx.globalAlpha=.6;ctx.stroke();ctx.globalAlpha=1;}
    if(this.rect){const r=normRect(this.rect.a,this.rect.b),crossing=this.rect.b.x<this.rect.a.x;ctx.fillStyle=crossing?'#2f9e5a22':'#2d6fb522';ctx.fillRect(r.minX,r.minY,r.maxX-r.minX,r.maxY-r.minY);ctx.strokeStyle=crossing?'#2f9e5a':'#2d6fb5';ctx.lineWidth=1/scale;ctx.setLineDash(crossing?[5/scale,4/scale]:[]);ctx.strokeRect(r.minX,r.minY,r.maxX-r.minX,r.maxY-r.minY);ctx.setLineDash([]);}
    if(this.zoomWindow?.a&&this.zoomWindow.b){const r=normRect(this.zoomWindow.a,this.zoomWindow.b);ctx.strokeStyle='#6b7f92';ctx.lineWidth=1/scale;ctx.setLineDash([4/scale,3/scale]);ctx.strokeRect(r.minX,r.minY,r.maxX-r.minX,r.maxY-r.minY);ctx.setLineDash([]);}
    if(this.grip?.preview){ring(this.grip.preview,'#c2410c',1.5,[6,4]);}
    if(this.grip||this.gripsAvailable()){const size=4/scale;for(const g of gripsOf(this.grip?this.grip.start:s.points)){const hot=this.grip&&this.grip.g.kind===g.kind&&this.grip.g.index===g.index,hover=!this.grip&&this.hoverGrip===g.kind+g.index;ctx.fillStyle=hot?'#e0362c':hover?'#f06aa5':g.kind==='vertex'?'#2b6cb0':'#ffffff';ctx.strokeStyle=hot?'#e0362c':'#2b6cb0';ctx.lineWidth=1.2/scale;ctx.fillRect(g.x-size,g.y-size,size*2,size*2);ctx.strokeRect(g.x-size,g.y-size,size*2,size*2);}}
    ctx.restore();
  }
  // --- 7. Ctrl+1 properties ---
  buildProperties(){
    const panel=document.createElement('aside');panel.id='cad_props';panel.className='cad-props';panel.hidden=true;panel.setAttribute('aria-label','Thuộc tính đối tượng đang chọn');document.body.append(panel);this.props=panel;
    panel.addEventListener('change',e=>{const t=e.target;
      if(t.dataset.edge!==undefined)return this.setEdge(Number(t.dataset.edge),t.value);
      if(t.id==='cad_props_name'){const name=t.value.trim();if(!name)return;document.getElementById('projectName').value=name;try{this.plan.commit({force:true});}catch(err){this.cad.message(err.message,true);}this.plan.refresh();this.ui.refresh();this.propsKey=null;this.renderProperties();}
    });
    panel.addEventListener('click',e=>{if(e.target.closest('[data-close]')){panel.hidden=true;}});
    document.addEventListener('click',e=>{if(e.target.closest('.opening-select'))this.lastPicked='hole';});
  }
  toggleProperties(){this.props.hidden=!this.props.hidden;const r=this.app.cvs.getBoundingClientRect?.();if(r&&r.width){this.props.style.left=Math.round(r.left+12)+'px';this.props.style.top=Math.round(r.top+12)+'px';}this.propsKey=null;this.renderProperties();if(!this.props.hidden)this.props.querySelector('input,select,button')?.focus();}
  renderProperties(){
    const panel=this.props;if(!panel||panel.hidden)return;const a=this.app,s=a.state,p=this.plan,ids=[...p.selectedIds];
    const key=JSON.stringify([ids,s.activeZoneId,s.points,(s.edges||[]).map(e=>e.type),(s.openings||[]).length,document.getElementById('projectName').value,s.projectZones.length]);if(key===this.propsKey)return;this.propsKey=key;
    const head='<header><strong>Thuộc tính</strong><button type="button" data-close aria-label="Đóng">✕</button></header>';
    if(!ids.length&&!(s.points.length>=3&&s.mode!=='DRAW')){panel.innerHTML=head+'<p class="cad-props-empty">Chưa chọn vùng. Click hoặc kéo khung để chọn.</p>';return;}
    if(ids.length>1){const zones=s.projectZones.filter(z=>ids.includes(z.id)),total=zones.reduce((n,z)=>n+(Number(z.stats?.accessories?.totalArea)||0),0);panel.innerHTML=head+`<dl><dt>Đang chọn</dt><dd>${zones.length} vùng</dd><dt>Tổng diện tích net</dt><dd>${total.toFixed(3)} m²</dd></dl><ul class="cad-props-list">${zones.map(z=>`<li>${escapeHTML(z.name)} · ${escapeHTML(z.stats?.accessories?.totalArea??'—')} m²</li>`).join('')}</ul>`;return;}
    const holes=s.openings||[],edges=(s.edges||[]).map((e,i)=>({e,i})).filter(x=>!x.e.openingId),name=document.getElementById('projectName').value;
    panel.innerHTML=head+`<label for="cad_props_name">Tên vùng</label><input id="cad_props_name" value="${escapeHTML(name)}"><dl><dt>Diện tích net</dt><dd>${a.getPolygonArea().toFixed(3)} m²</dd><dt>Chu vi</dt><dd>${(a.getPolygonPerimeter()*1000).toFixed(0)} mm</dd><dt>Số đỉnh</dt><dd>${s.points.length}</dd><dt>Lỗ kỹ thuật</dt><dd>${holes.length}${holes.length?' · '+holes.reduce((n,h)=>n+openingArea(h),0).toFixed(3)+' m²':''}</dd></dl>`+
      `<table class="cad-props-edges"><thead><tr><th>Cạnh</th><th>Dài (mm)</th><th>Viền</th></tr></thead><tbody>${edges.map(({e,i})=>`<tr><td>${i+1}</td><td>${(Math.hypot(e.p2.x-e.p1.x,e.p2.y-e.p1.y)*1000).toFixed(0)}</td><td><select data-edge="${i}" aria-label="Viền cạnh ${i+1}">${EDGE_TYPES.map(([t,l])=>`<option value="${t}"${e.type===t?' selected':''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`;
  }
  // --- 8. Parameter fields: ↑ ↓ step, unit shown inside the field ---
  enhanceFields(){
    for(const id of Object.keys(FIELD_RULES)){const el=document.getElementById(id);if(!el||el.parentElement.classList.contains('field-wrap'))continue;const wrap=document.createElement('span');wrap.className='field-wrap';wrap.dataset.unit=FIELD_RULES[id][0];el.before(wrap);wrap.append(el);}
    document.querySelector('.workspace-inspector')?.addEventListener('keydown',e=>{
      const id=e.target.id,rule=FIELD_RULES[id];if(!rule||!['ArrowUp','ArrowDown'].includes(e.key)||e.target.disabled)return;
      let value;try{value=fieldValue(id,e.target.value);}catch{return;}e.preventDefault();
      const [unit,min,max]=rule,step=(unit==='mm'?10:unit==='m'?.1:1)*(e.shiftKey?10:e.altKey?.1:1),next=Math.min(max,Math.max(min,Math.round((value+(e.key==='ArrowUp'?step:-step))*1e6)/1e6));
      e.target.value=String(next);e.target.dispatchEvent(new Event('input',{bubbles:true}));
    });
  }
}
