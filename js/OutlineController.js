import {inkClasses,layersFromInk,layersFromSegments,detectOutline,barDirection,cleanup} from './OutlineDetect.js';
import {matchScale,applyDimensions,readNumbers,setSideLength,moveSide,flattenSide} from './OutlineScale.js';
import {readImageNumbers} from './OutlineReader.js';
import {CadSession,distance,polygonError,parseLength,project,segmentsOf} from './CadGeometry.js';
import {openingsError} from './PlanGeometry.js';
import {overlappingRegion} from './RegionEditing.js';

const shapeError=points=>polygonError(points.map(p=>({x:p.x/1000,y:p.y/1000})));
const TRIMS=[['WALL_V','V-góc'],['SHADOW','Shadow'],['NONE','Không viền']];
// Click inside a room -> outline preview -> adjust -> accept. Also edits an existing outline.
export default class OutlineController{
  constructor(plan){
    this.plan=plan;this.cad=plan.cad;this.app=plan.app;this.input=this.cad.input;this.mode=null;this.points=[];this.options=[];this.index=0;this.side=null;this.matched=new Set();
    this.trim='WALL_V';try{this.trim=localStorage.getItem('OUTLINE_TRIM')||'WALL_V';}catch{}
    this.cad.outline=this;this.build();this.hook();
  }
  build(){
    const panel=document.createElement('section');panel.id='outline_panel';panel.hidden=true;panel.setAttribute('aria-label','Nhận biên phòng');
    panel.innerHTML=`<header><strong id="outline_title">Nhận biên</strong><button type="button" data-o="close" aria-label="Đóng">✕</button></header><p id="outline_hint" role="status"></p>
      <div id="outline_edit"><div class="outline-row" id="outline_switch"><button type="button" data-o="prev" aria-label="Phương án trước">‹</button><span id="outline_option"></span><button type="button" data-o="next" aria-label="Phương án sau">›</button></div>
      <div class="outline-row"><label for="outline_length">Cạnh đang chọn (mm)</label><input id="outline_length" inputmode="decimal" autocomplete="off"><button type="button" data-o="length">Áp dụng</button></div>
      <div class="outline-row"><button type="button" data-o="flat" title="Delete">Bỏ khấc ở cạnh này</button><button type="button" data-o="undo">↶ Lùi</button></div>
      <p id="outline_scale"></p><div class="outline-row outline-new"><label for="outline_product">Sản phẩm</label><select id="outline_product"></select></div><div class="outline-row outline-new"><label for="outline_dir">Hướng tấm</label><select id="outline_dir"><option value="90">Dọc</option><option value="0">Ngang</option></select></div>
      <div class="outline-row outline-new"><label for="outline_trim">Viền quanh phòng</label><select id="outline_trim">${TRIMS.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></div>
      <button type="button" data-o="accept" class="outline-accept">✓ Dùng biên này · Enter</button></div>`;
    this.app.cvs.parentElement.append(panel);this.panel=panel;const $=id=>document.getElementById(id);this.$=$;$('outline_trim').value=this.trim;
    panel.addEventListener('mousedown',e=>e.stopPropagation());panel.addEventListener('wheel',e=>e.stopPropagation());
    panel.addEventListener('click',e=>{const a=e.target.dataset.o;if(a==='close')this.stop();else if(a==='prev')this.choose(this.index-1);else if(a==='next')this.choose(this.index+1);else if(a==='length')this.typeLength();else if(a==='flat')this.flatten();else if(a==='undo')this.undo();else if(a==='accept')this.accept();});
    $('outline_length').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();this.typeLength();}});
    $('outline_trim').addEventListener('change',e=>{this.trim=e.target.value;try{localStorage.setItem('OUTLINE_TRIM',this.trim);}catch{}});
    $('outline_product').addEventListener('change',e=>{this.product=e.target.value;});$('outline_dir').addEventListener('change',e=>{this.direction=e.target.value;});
    const bar=document.querySelector('.cad-toolbar');for(const [cmd,label,title] of [['SB','Sửa biên','Kéo cạnh hoặc gõ chiều dài cạnh của vùng đang chọn'],['NB','✦ Nhận biên','Bấm giữa phòng trên ảnh/PDF/DXF để lấy biên tự động']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.dataset.outline=cmd;b.addEventListener('click',()=>cmd==='NB'?this.begin():this.editRegion());bar.prepend(b);}
  }
  hook(){
    const a=this.app,c=this.cad,p=this.plan,down=a.cont.onmousedown,move=a.cont.onmousemove,up=a.cont.onmouseup;
    a.cont.onmousedown=e=>{if(!this.mode||e.button!==0||e.target!==a.cvs)return down(e);e.preventDefault();this.press(a.getMouse(e));};
    a.cont.onmousemove=e=>{if(!this.mode||a.state.isDrag)return move(e);if(e.target===a.cvs||this.drag)this.hover(a.getMouse(e));};
    a.cont.onmouseup=e=>{if(this.drag)this.drop();up?.(e);};
    // Fingers: tap works as a click, one finger pans or drags a side, two fingers zoom.
    let touch=null;const at=t=>({clientX:t.clientX,clientY:t.clientY});
    a.cvs.addEventListener('touchstart',e=>{const t=e.touches;if(t.length===1){const p=a.getMouse(at(t[0]));touch={x:t[0].clientX,y:t[0].clientY,panX:a.state.panX,panY:a.state.panY,moved:false,side:this.mode&&this.points.length&&this.nearest(p)!==null?p:null};}
      else if(t.length===2){e.preventDefault();if(this.drag){this.points=this.drag.points;this.drag=null;}touch={two:true,d:Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY),scale:a.state.scale,mid:a.getMouse({clientX:(t[0].clientX+t[1].clientX)/2,clientY:(t[0].clientY+t[1].clientY)/2})};}},{passive:false});
    a.cvs.addEventListener('touchmove',e=>{const t=e.touches;if(!touch)return;e.preventDefault();this.cad.ui.viewMode='MANUAL';
      if(touch.two&&t.length===2){const r=a.cvs.getBoundingClientRect(),d=Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);a.state.scale=Math.min(1e6,Math.max(.01,touch.scale*d/touch.d));a.state.panX=(t[0].clientX+t[1].clientX)/2-r.left-touch.mid.x*a.state.scale;a.state.panY=(t[0].clientY+t[1].clientY)/2-r.top-touch.mid.y*a.state.scale;a.draw();return;}
      if(touch.two||t.length!==1)return;const dx=t[0].clientX-touch.x,dy=t[0].clientY-touch.y;if(!touch.moved&&Math.hypot(dx,dy)<9)return;if(!touch.moved&&touch.side)this.press(touch.side);touch.moved=true;
      if(touch.side&&this.drag)this.hover(a.getMouse(at(t[0])));else if(!touch.side){a.state.panX=touch.panX+dx;a.state.panY=touch.panY+dy;a.draw();}},{passive:false});
    a.cvs.addEventListener('touchend',e=>{if(touch?.moved||touch?.two){e.preventDefault();if(this.drag)this.drop();}if(!e.touches.length)touch=null;},{passive:false});
    const key=c.onKey.bind(c);c.onKey=e=>{
      if(!this.mode)return key(e);const typing=e.target.matches('input,textarea,select');if(e.key==='Escape'){e.preventDefault();this.stop();return;}if(typing)return;
      if(e.key==='Enter'){e.preventDefault();this.accept();}else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();this.flatten();}else if(['ArrowRight','ArrowLeft'].includes(e.key)&&this.mode==='preview'){e.preventDefault();this.choose(this.index+(e.key==='ArrowRight'?1:-1));}
      else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();this.undo();}else if(/^\d$/.test(e.key)&&this.side!==null){e.preventDefault();const f=this.$('outline_length');f.focus();f.value=e.key;}};
    const command=c.command;c.command=text=>{const t=String(text).trim().toUpperCase();if(t==='NB')return this.begin();if(t==='SB')return this.editRegion();if(this.mode){if(t==='FINISH'||t==='')return this.accept();const was=this.mode;this.stop();if(['CANCEL','ESC'].includes(t)&&was)return;}return command(text);};
    const overlay=c.drawOverlay;c.drawOverlay=ctx=>{overlay(ctx);this.draw(ctx);};
    const exportFile=this.cad.ui.export;this.cad.ui.export=kind=>{if(this.mode==='preview'||this.mode==='edit')return c.message('Bấm "Dùng biên này" hoặc Esc trước khi xuất',true);this.stop();exportFile.call(this.cad.ui,kind);};
  }
  hasSource(){return !!this.input.background||this.input.entities.some(e=>e.points);}
  say(text,error=false){this.$('outline_hint').textContent=text;this.$('outline_hint').classList.toggle('input-error',error);this.cad.message(text,error);}
  begin(){
    if(this.plan.status().busy)this.plan.cancel();
    if(!this.hasSource()){this.cad.message('Nhập ảnh, PDF hoặc DXF trước: kéo thả vào khung vẽ, Ctrl+V ảnh, hoặc nút "Nhập bản vẽ"',true);return;}
    if(document.getElementById('cad_show_source').checked===false){document.getElementById('cad_show_source').checked=true;}
    this.reset('pick');this.say('Bấm vào GIỮA phòng cần làm trần. Biên, hướng tấm và tỷ lệ được nhận tự động.');this.prepare().catch(e=>this.say('Không đọc được bản vẽ: '+e.message,true));
  }
  reset(mode){this.mode=mode;this.points=[];this.options=[];this.side=null;this.drag=null;this.past=[];this.matched=new Set();this.error=null;this.render();this.app.draw();}
  stop(){if(!this.mode)return;this.mode=null;this.drag=null;this.points=[];this.app.cvs.style.cursor='';this.render();this.cad.update();this.app.draw();}
  // Everything slow is prepared once per drawing: line layers, snap lines, and written numbers.
  prepare(){
    const i=this.input;if(this.ready&&this.readyFor===i.revision)return this.ready;this.readyFor=i.revision;
    return this.ready=(async()=>{
      if(!i.background)return {kind:'dxf',numbers:Promise.resolve([])};
      while(!i.image)await new Promise(r=>setTimeout(r,30));await new Promise(r=>setTimeout(r,20));
      const image=i.image,w=image.naturalWidth,h=image.naturalHeight;
      if(i.vector){const f=Math.max(1,1700/Math.max(w,h)),segs=i.vector.segments.map(s=>({...s,a:{x:s.a.x*f,y:s.a.y*f},b:{x:s.b.x*f,y:s.b.y*f}})),W=Math.ceil(w*f),H=Math.ceil(h*f);
        i.lines=i.vector.segments.filter(s=>distance(s.a,s.b)>4).slice(0,8000);i.lines.width=w;
        return {kind:'pdf',w:W,h:H,f,layers:layersFromSegments(segs.filter(s=>!s.curve),W,H),exact:segs,numbers:Promise.resolve(readNumbers(i.vector.texts))};}
      const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);const data=g.getImageData(0,0,w,h).data,ink=inkClasses(data,w,h),layers=layersFromInk(ink,w,h);
      i.lines=layers.flatMap(l=>l.lines).sort((a,b)=>b.b-b.a-a.b+a.a).slice(0,1500).map(s=>s.vertical?{a:{x:s.pos,y:s.a},b:{x:s.pos,y:s.b}}:{a:{x:s.a,y:s.pos},b:{x:s.b,y:s.pos}});i.lines.width=w;
      const numbers=readImageNumbers(data,ink,w,h,(n,t)=>{this.reading=n<t?`Đang đọc số kích thước ${n}/${t}…`:'';if(this.mode==='preview'&&!this.mm)this.render();}).catch(e=>{this.reading='';this.readError=navigator.onLine===false?'Không có mạng nên chưa đọc được số kích thước.':'Chưa đọc được số kích thước ('+e.message+').';return [];});
      return {kind:'image',w,h,f:1,layers,numbers};
    })();
  }
  async detect(p){
    this.say('Đang nhận biên…');const ticket=this.ticket=(this.ticket||0)+1,s=await this.prepare();await new Promise(r=>setTimeout(r,15));if(ticket!==this.ticket||!this.mode)return;
    let options=[],toDrawing,unit;
    if(s.kind==='dxf'){const lines=this.input.entities.filter(e=>e.points&&this.input.layers[e.layer]!==false).flatMap(e=>segmentsOf(e.points,e.closed).map(t=>({...t,layer:e.layer})));
      for(const span of [24,60,150]){const N=1500,k=N/span,x0=p.x-span/2,y0=p.y-span/2,near=lines.filter(t=>Math.max(t.a.x,t.b.x)>x0&&Math.min(t.a.x,t.b.x)<x0+span&&Math.max(t.a.y,t.b.y)>y0&&Math.min(t.a.y,t.b.y)<y0+span),g=q=>({x:(q.x-x0)*k,y:(q.y-y0)*k}),exact=near.map(t=>({a:g(t.a),b:g(t.b),layer:t.layer})),layers=layersFromSegments(exact,N,N);
        options=detectOutline({layers,w:N,h:N,seed:{x:N/2,y:N/2},exact});toDrawing=q=>({x:(q.x/k+x0)*1000,y:(q.y/k+y0)*1000});unit=1;this.layers=layers;if(options.length)break;}
      this.mm=1;this.known=true;
    }else{const b=this.input.background,px=b.width/this.input.image.naturalWidth,seed={x:(p.x-b.x)/px*s.f,y:(p.y-b.y)/px*s.f};if(seed.x<0||seed.y<0||seed.x>=s.w||seed.y>=s.h)return this.say('Bấm vào bên trong bản vẽ',true);
      options=detectOutline({layers:s.layers,w:s.w,h:s.h,seed,exact:s.exact});toDrawing=q=>({x:q.x/s.f,y:q.y/s.f});this.layers=s.layers;this.known=b.calibrated;this.mm=b.calibrated?px*1000:null;}
    if(ticket!==this.ticket||!this.mode)return;
    if(!options.length){this.mode='pick';this.render();return this.say('Không chắc biên phòng ở đây. Thử bấm chỗ trống khác, dùng ảnh rõ hơn hoặc PDF gốc, hoặc gõ CAL rồi PL: điểm vẽ tự bắt vào nét của bản vẽ.',true);}
    this.options=options.map(o=>({raw:o.points.map(toDrawing),direction:barDirection(o.points,this.layers),exact:s.kind==='dxf'}));this.mode='preview';this.numbers=[];this.choose(0);this.cad.ui.fit();
    const numbers=await s.numbers;if(ticket!==this.ticket||this.mode!=='preview')return;this.numbers=numbers;if(!this.past.length)this.choose(this.index);else this.render();
  }
  // this.points are millimetres once the scale is known, drawing pixels before that.
  choose(i){
    if(!this.options.length)return;this.index=(i+this.options.length)%this.options.length;const o=this.options[this.index];this.past=[];this.side=null;this.matched=new Set();this.scaleNote='';
    if(o.exact){this.points=o.raw.map(p=>({...p}));}
    else{let mm=this.known?this.mm:null;if(!mm&&this.numbers.length){const m=matchScale(o.raw,this.numbers);if(m){mm=m.mm;this.sure=m.matched>=4;this.scaleNote=`Tỷ lệ suy từ ${m.matched} số trên bản vẽ: ${m.values.join(', ')}.`+(this.sure?'':' Ít số khớp, hãy so một cạnh với bản vẽ.');}}
      this.mm=mm;if(mm){const r=applyDimensions(o.raw,mm,this.numbers);this.points=cleanup(r.points,.5);if(this.points.length===r.points.length)this.matched=new Set(r.matched);}else this.points=o.raw.map(p=>({...p}));}
    if(o.direction)this.direction=o.direction;else this.direction=document.getElementById('cfg_dir').value;this.$('outline_dir').value=this.direction;this.directionFound=!!o.direction;
    this.say(this.mm?'Xem biên màu cam. Kéo cạnh để chỉnh, bấm cạnh rồi gõ số để sửa chiều dài.':'Bấm một cạnh đã biết kích thước rồi gõ chiều dài thật để lấy tỷ lệ.');this.render();this.app.draw();
  }
  toWorld(p){if(this.mode==='edit'||this.options[this.index]?.exact)return {x:p.x/1000,y:p.y/1000};const b=this.input.background,k=b.width/this.input.image.naturalWidth/(this.mm||1);return {x:b.x+p.x*k,y:b.y+p.y*k};}
  perWorld(){if(this.mode==='edit'||this.options[this.index]?.exact)return 1000;const b=this.input.background;return (this.mm||1)*this.input.image.naturalWidth/b.width;}
  nearest(p){const reach=matchMedia('(pointer:coarse)').matches?22:12;let best=null;const w=this.points.map(q=>this.toWorld(q));w.forEach((a,i)=>{const d=distance(p,project(p,a,w[(i+1)%w.length]));if(!best||d<best.d)best={i,d};});return best&&best.d<reach/this.app.state.scale?best.i:null;}
  press(p){
    if(this.mode==='pick'){this.detect(p);return;}
    const i=this.nearest(p);if(i===null){if(this.mode==='preview')this.detect(p);else{this.side=null;this.render();this.app.draw();}return;}
    this.side=i;this.drag={i,from:p,points:this.points.map(q=>({...q})),moved:false};this.render();this.app.draw();
  }
  hover(p){
    if(!this.drag){const i=this.points.length?this.nearest(p):null;this.app.cvs.style.cursor=this.mode==='pick'?'crosshair':i===null?'default':'move';return;}
    const d=this.drag,k=this.perWorld(),a=d.points[d.i],b=d.points[(d.i+1)%d.points.length],l=distance(a,b)||1,n={x:-(b.y-a.y)/l,y:(b.x-a.x)/l};let off=((p.x-d.from.x)*n.x+(p.y-d.from.y)*n.y)*k;if(Math.abs(off)<3/this.app.state.scale*k&&!d.moved)return;
    // Catch lines of the drawing and the level of neighbouring sides.
    const wa=this.toWorld(a),reach=8/this.app.state.scale,dir={x:(b.x-a.x)/l,y:(b.y-a.y)/l};let best=null;
    const line=(q,r)=>{const s=distance(q,r);if(s<1e-9||Math.abs((r.x-q.x)*dir.y-(r.y-q.y)*dir.x)/s>.01)return;const o=((q.x-wa.x)*n.x+(q.y-wa.y)*n.y),e=Math.abs(o-off/k);if(e<reach&&(!best||e<best.e))best={e,o};};
    const world=d.points.map(q=>this.toWorld(q));world.forEach((q,i)=>{if(i!==d.i)line(q,world[(i+1)%world.length]);});for(const s of this.input.getSegments())line(s.a,s.b);
    if(best)off=best.o*k;else if(this.mm||this.mode==='edit')off=Math.round(off/5)*5;
    d.moved=true;this.points=moveSide(d.points,d.i,off);this.matched.delete(d.i);this.render();this.app.draw();
  }
  drop(){const d=this.drag;this.drag=null;if(!d.moved)return;this.past.push(d.points);const clean=cleanup(this.points,this.mm||this.mode==='edit'?.5:.2);if(clean.length<3||shapeError(clean)){this.points=this.past.pop();this.say('Không kéo được đến đó: biên tự cắt nhau',true);}else{if(clean.length!==this.points.length){this.matched=new Set();this.side=null;}this.points=clean;}this.render();this.app.draw();}
  change(fn){try{const next=cleanup(fn(),.5),err=shapeError(next);if(err)throw Error(err);this.past.push(this.points);if(next.length!==this.points.length){this.matched=new Set();this.side=null;}this.points=next;this.render();this.app.draw();return true;}catch(e){this.say(e.message,true);return false;}}
  undo(){if(this.past?.length){this.points=this.past.pop();this.side=null;this.matched=new Set();this.render();this.app.draw();}}
  flatten(){if(this.side===null)return this.say('Bấm chọn cạnh của khấc cần bỏ trước',true);this.change(()=>flattenSide(this.points,this.side));}
  typeLength(){
    try{if(this.side===null)throw Error('Bấm chọn một cạnh trên biên trước');const mm=parseLength(this.$('outline_length').value,'mm')*1000;if(!(mm>0))throw Error('Chiều dài phải lớn hơn 0');const a=this.points[this.side],b=this.points[(this.side+1)%this.points.length];
      if(this.mode==='preview'&&!this.mm){this.mm=mm/distance(a,b);this.sure=true;this.scaleNote=`Tỷ lệ theo cạnh ${Math.round(mm)} mm bạn nhập.`;const r=applyDimensions(this.points,this.mm,[...this.numbers,Math.round(mm)]);this.points=r.points;this.matched=new Set(r.matched);this.past=[];this.say('Đã có tỷ lệ. Kiểm tra thêm một cạnh rồi Enter.');this.render();this.app.draw();return;}
      const side=this.side;if(this.change(()=>setSideLength(this.points,side,mm))&&this.side!==null)this.matched.add(side);this.render();
    }catch(e){this.say(e.message,true);}
  }
  editRegion(){
    if(this.mode)this.stop();if(this.plan.status().busy)this.plan.cancel();const s=this.app.state;if(s.points.length<3||s.mode==='DRAW')return this.cad.message('Chọn một vùng trần trước khi sửa biên',true);
    this.reset('edit');this.points=s.points.map(p=>({x:p.x*1000,y:p.y*1000}));this.say('Kéo cạnh, hoặc bấm cạnh rồi gõ chiều dài. Enter để cập nhật khối lượng.');this.render();this.app.draw();
  }
  accept(){
    if(this.mode==='pick')return;if(this.mode==='preview'&&!this.mm)return this.say('Chưa có tỷ lệ: bấm một cạnh đã biết kích thước rồi gõ chiều dài thật',true);
    const points=this.points.map(p=>{if(this.mode==='edit'||this.options[this.index].exact)return {x:Math.round(p.x*1000)/1e6,y:Math.round(p.y*1000)/1e6};const b=this.input.background;return {x:Math.round((b.x*1000+p.x)*1000)/1e6,y:Math.round((b.y*1000+p.y)*1000)/1e6};});
    const err=polygonError(points);if(err)return this.say(err,true);const a=this.app,zones=a.state.projectZones,old=this.mode==='edit'?a.state.activeZoneId:null;
    const hit=overlappingRegion({points,openings:old?a.state.openings:[]},zones,old);if(hit)return this.say('Biên chồng lên '+hit.name+'; chỉnh lại trước khi dùng',true);
    if(this.mode==='edit'){const bad=openingsError(points,a.state.openings||[]);if(bad)return this.say(bad,true);return this.replace(points);}
    const b=this.input.background;if(b&&!b.calibrated){b.width=this.input.image.naturalWidth*this.mm/1000;b.height=b.width*this.input.image.naturalHeight/this.input.image.naturalWidth;b.calibrated=true;this.input.info(`${b.name} · tỷ lệ ${this.mm.toFixed(3)} mm/điểm ảnh`);}
    const direction=this.direction,trim=this.trim,preset=document.getElementById('cfg_preset');this.mode=null;if(this.product!==undefined&&this.product!==preset.value){preset.value=this.product;a.applyPreset();}this.product=undefined;this.cad.useBoundary(points);
    if(a.state.mode!=='DRAW'&&a.state.points.length===points.length){document.getElementById('cfg_dir').value=direction;a.state.edges.filter(e=>!e.openingId).forEach(e=>{e.type=trim;});a.calculate();this.cad.ui.setResultsCollapsed(false);}
    this.reset('pick');this.cad.ui.fit();this.say(`Đã lấy ${document.getElementById('projectName').value}. Bấm phòng khác để nhận tiếp, Esc để dừng.`);
  }
  replace(points){
    const p=this.plan,a=this.app,s=this.cad.session,types=a.state.edges.filter(e=>!e.openingId).map(e=>e.type),same=types.length===points.length,uniform=new Set(types).size===1;
    p.base=p.snapshot();p.newRegion=false;const before=p.base;this.mode=null;this.cad.session=new CadSession(points,s.dimensions,s.circles,a.state.openings||[]);p.originalSync();
    a.state.edges.filter(e=>!e.openingId).forEach((e,i)=>{e.type=same?types[i]:uniform?types[0]:'NONE';});a.calculate();p.commit();p.remember(before);p.base=null;p.refresh();this.stop();this.render();a.draw();
    this.cad.message('Đã cập nhật biên và khối lượng.'+(same||uniform?'':' Số cạnh thay đổi: gán lại viền.'),!(same||uniform));
  }
  render(){
    const p=this.panel,m=this.mode,$=this.$;p.hidden=!m;document.querySelectorAll('[data-outline]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.outline==='SB'?m==='edit':m==='pick'||m==='preview')));if(!m)return;
    $('outline_title').textContent=m==='edit'?'Sửa biên':'Nhận biên phòng';$('outline_edit').hidden=m==='pick';if(m==='pick')return;
    $('outline_switch').hidden=m==='edit'||this.options.length<2;$('outline_option').textContent=`Phương án ${this.index+1}/${this.options.length}`;p.querySelectorAll('.outline-new').forEach(e=>e.hidden=m==='edit');
    const product=$('outline_product'),source=document.getElementById('cfg_preset');if(product.options.length!==source.options.length||[...product.options].some((o,i)=>o.textContent!==source.options[i].textContent))product.innerHTML=source.innerHTML;if(m==='preview'&&this.product===undefined)this.product=source.value;product.value=this.product??source.value;
    const mm=this.mm||m==='edit',a=this.points[this.side],b=this.points[(this.side+1)%this.points.length];if(document.activeElement!==$('outline_length')||this.drag)$('outline_length').value=this.side!==null&&mm?String(Math.round(distance(a,b)*10)/10):'';$('outline_length').placeholder=this.side===null?'bấm chọn cạnh':'ví dụ 5310';
    let area=0;this.points.forEach((q,i)=>{const r=this.points[(i+1)%this.points.length];area+=q.x*r.y-r.x*q.y;});
    $('outline_scale').textContent=mm?`${(Math.abs(area)/2e6).toFixed(2)} m². `+(m==='edit'?'':this.scaleNote||(this.options[this.index]?.exact?'Kích thước lấy đúng từ DXF.':'Dùng tỷ lệ đã có.')):this.reading||this.readError||'Chưa có tỷ lệ.';$('outline_scale').classList.toggle('outline-check',!!mm&&m==='preview'&&!this.known&&!this.sure);
  }
  draw(c){
    if(!this.mode||this.points.length<3)return;const s=this.app.state.scale,w=this.points.map(p=>this.toWorld(p)),mm=this.mm||this.mode==='edit';c.save();c.beginPath();w.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.fillStyle='#e8590c1f';c.fill();c.strokeStyle='#e8590c';c.lineWidth=2.5/s;c.stroke();
    if(this.side!==null){const a=w[this.side],b=w[(this.side+1)%w.length];c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.strokeStyle='#1d4ed8';c.lineWidth=5/s;c.stroke();}
    c.fillStyle='#fff';c.strokeStyle='#e8590c';c.lineWidth=1.5/s;for(const p of w){c.beginPath();c.arc(p.x,p.y,3.5/s,0,7);c.fill();c.stroke();}
    if(mm){c.font=`600 ${12/s}px sans-serif`;c.textAlign='center';c.textBaseline='middle';this.points.forEach((p,i)=>{const q=this.points[(i+1)%this.points.length],l=distance(p,q),a=w[i],b=w[(i+1)%w.length];if(distance(a,b)*s<26&&i!==this.side)return;const t=String(Math.round(l*10)/10)+(this.matched.has(i)?' ✓':''),x=(a.x+b.x)/2,y=(a.y+b.y)/2,W=(t.length*7.2+8)/s;c.fillStyle=this.matched.has(i)?'#166534':i===this.side?'#1d4ed8':'#9a3412';c.fillRect(x-W/2,y-9/s,W,18/s);c.fillStyle='#fff';c.fillText(t,x,y);});}
    c.restore();
  }
}
