import {CadSession,snapPoint,segmentsOf,parseCadInput,resolveCadPoint,polygonError,distance,dimensionGeometry,EPS} from './CadGeometry.js';
import {FIELD_RULES,fieldValue} from './ParameterFields.js';
import {openingsError} from './PlanGeometry.js';
import DrawingInput from './DrawingInput.js';
import {CommandHistory,suggestCommands,commandHelp,polarPoint,trackPoint,cadAngle,pointAt} from './CadInput.js';

const OSNAP=['END','MID','INT','PERP','NEAR','CEN','QUAD'];
export const SNAP_NAMES={END:'Đầu mút',MID:'Trung điểm',INT:'Giao điểm',PERP:'Vuông góc',NEAR:'Gần nhất',CEN:'Tâm',QUAD:'Góc phần tư',GRID:'Lưới',POLAR:'Polar',TRACK:'Dóng điểm',LOCK:'Khóa chiều dài',ORTHO:'Ortho'};
const TOGGLES=[['cad_ortho','ortho'],['cad_snap','snap'],['cad_grid','grid'],['cad_polar','polar'],['cad_otrack','otrack'],['cad_dyn','dyn']];

export default class CadController{
  constructor(app,ui){this.app=app;this.ui=ui;this.options={unit:'mm',ortho:false,snap:true,grid:false,gridStep:.1,polar:false,polarAngle:45,otrack:false,dyn:true,types:['END','MID','INT','PERP','NEAR','CEN','QUAD'],...app.state.cadData?.options};this.history=new CommandHistory();this.log=[];this.acquired=[];this.snapCycle=0;this.lockLength=null;this.suggestions=[];this.suggestIndex=-1;this.cursor={x:0,y:0};this.snap=null;this.session=new CadSession(app.state.points,app.state.cadData?.dimensions||[],app.state.cadData?.circles||[],app.state.openings||[]);this.session.draft.closed=app.state.mode!=='DRAW';this.baseline=null;this.errors=[];this.build();this.input=new DrawingInput(this);this.hook();this.input.restore(app.state.cadData?.source);this.showMode(app.state.inputMode);this.update();}
  build(){
    const bar=document.getElementById('cmd-bar-container');bar.className='cad-command';bar.removeAttribute('style');bar.innerHTML=`<div class="cad-toolbar"><button type="button" data-cmd="PL">PL · Biên</button><button type="button" data-cmd="REC">REC</button><button type="button" data-cmd="CLOSE">Khép</button><button type="button" data-cmd="CIRCLE">C · Tròn</button><button type="button" data-cmd="DIM">DIM</button><button type="button" data-cmd="DIST">DIST</button><button type="button" data-cmd="U" title="Ctrl+Z">↶</button><button type="button" data-cmd="REDO" title="Ctrl+Y">↷</button><button id="cad_ortho" type="button" aria-pressed="false">F8 · Ortho</button><button id="cad_snap" type="button" aria-pressed="true">F3 · Bắt điểm</button><button id="cad_grid" type="button" aria-pressed="false">F9 · Lưới</button><button id="cad_polar" type="button" aria-pressed="false" title="Dóng theo góc gia số (POLAR)">F10 · Polar</button><select id="cad_polar_angle" aria-label="Góc gia số Polar"><option value="15">15°</option><option value="30">30°</option><option value="45">45°</option><option value="90">90°</option></select><button id="cad_otrack" type="button" aria-pressed="false" title="Dừng chuột trên điểm bắt để lấy mốc dóng (OTRACK)">F11 · Dóng</button><button id="cad_dyn" type="button" aria-pressed="true" title="Ô nhập số cạnh con trỏ (DYN)">F12 · Nhập động</button><button id="cad_history_toggle" type="button" title="Lịch sử lệnh (F2)">F2</button><select id="cad_unit" aria-label="Đơn vị lệnh CAD"><option value="mm">mm</option><option value="m">m</option></select><details class="cad-snap-options"><summary>OSNAP</summary><div>${[['END','Đầu mút'],['MID','Trung điểm'],['INT','Giao điểm'],['PERP','Vuông góc'],['NEAR','Gần nhất'],['CEN','Tâm tròn'],['QUAD','Góc phần tư']].map(([k,n])=>`<label><input type="checkbox" data-snap="${k}" checked>${n}</label>`).join('')}</div></details></div><div id="cad_history" class="cad-history" hidden role="log" aria-label="Lịch sử lệnh"></div><div class="cad-command-line"><span>Command</span><input id="cmd-input" autocomplete="off" spellcheck="false" aria-label="Lệnh CAD" aria-controls="cad_suggest" placeholder="PL ↵ 0,0 ↵ @4000,0 ↵ … C ↵ · Space = Enter · ↑ lệnh cũ"><ul id="cad_suggest" class="cad-suggest" role="listbox" hidden></ul><button id="cad_send" type="button">↵</button></div><div id="cad_prompt" role="status"></div><div id="cad_coordinates"></div>`;
    const dyn=document.createElement('div');dyn.id='cad_dyn_box';dyn.className='cad-dyn';dyn.hidden=true;dyn.setAttribute('aria-hidden','true');document.body.append(dyn);
    const actions=document.createElement('div');actions.className='cad-actions';actions.innerHTML='<strong id="cad_tool" role="status">SELECT</strong><button type="button" data-cmd="FINISH">✓ Hoàn tất · Enter</button><button type="button" data-cmd="CANCEL">Hủy · Esc</button>';bar.prepend(actions);
    this.app.cvs.tabIndex=0;this.app.cvs.setAttribute('aria-label','Bản vẽ: chọn vùng, vẽ và di chuyển');
    bar.querySelectorAll('[data-cmd]').forEach(b=>b.addEventListener('click',()=>{this.command(b.dataset.cmd);document.getElementById('cmd-input').focus();}));
    const cmd=document.getElementById('cmd-input');
    document.getElementById('cad_send').addEventListener('click',()=>this.submit());
    // AutoCAD habits: Enter and Space submit, ↑ ↓ walk the history or the suggestion list, Tab locks a typed length or cycles snaps.
    cmd.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();this.submit();}else if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();if(this.moveSuggestion(e.key==='ArrowUp'?-1:1))return;cmd.value=e.key==='ArrowUp'?this.history.up():this.history.down();this.hideSuggest();this.updateCoordinates();}else if(e.key==='Tab'&&this.isBusy()){e.preventDefault();this.tab();}});
    cmd.addEventListener('input',()=>{this.renderSuggest();this.updateCoordinates();});cmd.addEventListener('blur',()=>setTimeout(()=>this.hideSuggest(),150));
    document.getElementById('cad_suggest').addEventListener('mousedown',e=>{const li=e.target.closest('[data-name]');if(!li)return;e.preventDefault();cmd.value=li.dataset.name;this.submit();cmd.focus();});
    document.getElementById('cad_history_toggle').addEventListener('click',()=>this.toggleHistory());
    document.getElementById('cad_polar_angle').addEventListener('change',e=>{this.options.polarAngle=Number(e.target.value);if(!this.options.polar)this.toggle('polar');else{this.update();this.app.autoSave();}});
    for(const [id,key]of TOGGLES)document.getElementById(id).addEventListener('click',()=>this.toggle(key));
    document.getElementById('cad_unit').addEventListener('change',e=>{this.options.unit=e.target.value;this.update();this.app.autoSave();});bar.querySelectorAll('[data-snap]').forEach(el=>el.addEventListener('change',()=>{this.options.types=[...bar.querySelectorAll('[data-snap]:checked')].map(e=>e.dataset.snap);this.app.autoSave();}));
    for(const id of Object.keys(FIELD_RULES)){const el=document.getElementById(id);if(!el)continue;el.type='text';el.inputMode='decimal';el.placeholder=FIELD_RULES[id][0]==='mm'?'mm, ví dụ 100 hoặc 10cm':FIELD_RULES[id][0]==='m'?'m, ví dụ 1 hoặc 1000mm':'%';const msg=document.createElement('small');msg.id=id+'_error';msg.className='field-error';msg.setAttribute('role','alert');el.setAttribute('aria-describedby',msg.id);el.closest('.row')?.append(msg);}
    const help=document.createElement('p');help.className='parameter-help';help.textContent='Nhập theo đơn vị nhãn hoặc kèm mm / cm / m, được nhập phép tính như 3000+150 hay 6000/2. Số thập phân có thể dùng dấu phẩy. ↑ ↓ tăng giảm, Enter để áp dụng.';document.querySelector('.workspace-inspector .scroll-area').prepend(help);
    document.querySelector('.workspace-inspector').addEventListener('keydown',e=>{if(e.key==='Enter'&&FIELD_RULES[e.target.id]){e.preventDefault();if(e.target.id.startsWith('dim_')){if(!this.normalizeField(e.target))this.app.preset();}else this.app.calculate();}});
    this.keyHandler=e=>this.onKey(e);window.addEventListener('keydown',this.keyHandler,true);
  }
  hook(){
    const a=this.app,oldDown=a.cont.onmousedown,oldMove=a.cont.onmousemove,oldUp=a.cont.onmouseup;
    a.cont.onmousedown=e=>{if(e.target!==a.cvs)return;if(e.button===0)a.cvs.focus?.({preventScroll:true});if(e.button===1){this.ui.viewMode='MANUAL';oldDown(e);return;}if(e.button===0&&this.session.tool){e.preventDefault();try{if(this.session.tool==='CAL'&&this.session.picks.length===2)throw Error('Nhập chiều dài hiệu chuẩn vào ô lệnh');const p=this.pick(e);this.session.point(p);this.sync();}catch(err){this.message(err.message,true);}return;}if(a.state.mode==='DRAW')return;oldDown(e);};
    a.cont.onmousemove=e=>{if(e.target!==a.cvs&&!a.state.isDrag)return;if(a.state.isDrag||a.state.dragJoint){oldMove(e);return;}this.pointerInside=true;this.cursor=this.pick(e);a.state.CMD.cursorPos=this.cursor;this.acquire(this.cursor);this.updateCoordinates();if(this.session.tool)a.draw();};
    a.cvs.addEventListener?.('mouseleave',()=>{this.pointerInside=false;this.updateDynamic();});
    a.cont.onmouseup=e=>{oldUp?.(e);};window.addEventListener('mouseup',()=>{a.state.isDrag=false;});
    a.cont.oncontextmenu=e=>{if(e.target!==a.cvs)return;e.preventDefault();this.command('FINISH');};
    a.cont.onwheel=e=>{if(e.target!==a.cvs)return;e.preventDefault();this.ui.viewMode='MANUAL';const p=a.getMouse(e),dy=e.deltaY*(e.deltaMode===1?33:e.deltaMode===2?400:1),k=Math.min(1.6,Math.max(.6,Math.exp(-dy*.0015)));a.state.scale=Math.min(1e6,Math.max(.01,a.state.scale*k));const r=a.cvs.getBoundingClientRect();a.state.panX=e.clientX-r.left-p.x*a.state.scale;a.state.panY=e.clientY-r.top-p.y*a.state.scale;a.draw();};
    const originalInput=a.getInputValue.bind(a);a.getInputValue=(id,min=0,max=Infinity,fallback=0)=>{const el=document.getElementById(id);if(FIELD_RULES[id]&&el){try{return fieldValue(id,el.value);}catch{return fallback;}}return originalInput(id,min,max,fallback);};
    const calculate=a.calculate.bind(a);a.calculate=()=>{this.errors=this.validateFields();const shape=a.state.mode==='DRAW'?'Biên PL chưa khép kín':a.state.points.length?polygonError(a.state.points):null;if(shape)this.errors.push(shape);if(!shape){const e=openingsError(a.state.points,a.state.openings||[]);if(e)this.errors.push(e);}if(this.errors.length){a.state.strips=[];a.state.carriers=[];a.state.hangers=[];a.state.carrierJoints=[];this.ui.refresh();a.draw();this.message(this.errors[0],true);document.getElementById('ui_status').textContent=this.errors[0];return;}calculate();if(!this.session.tool)this.session.draft={points:structuredClone(a.state.points),closed:true};};
    a.resetDraw=()=>this.start('PL');a.finishDraw=()=>this.command('C');a.handleCommand=text=>this.command(text);
    a.switchMode=mode=>{a.state.inputMode=mode;this.showMode(mode);if(mode==='PRESET'){this.session.tool=null;this.baseline=null;a.state.mode='IDLE';a.preset();this.session=new CadSession(a.state.points,[],[],a.state.openings||[]);this.update();}else this.start('PL');};
    const capture=a.captureState.bind(a);a.captureState=()=>{const data=capture();data.drawingClosed=a.state.mode!=='DRAW';data.cad={version:1,dimensions:structuredClone(this.session.dimensions),circles:structuredClone(this.session.circles),options:structuredClone(this.options),source:this.input.snapshot()};return data;};
    const restore=a.restoreState.bind(a);a.restoreState=data=>{a.state.cadData=data?.cad||null;this.session=new CadSession(data?.points||[],data?.cad?.dimensions||[],data?.cad?.circles||[],data?.openings||[]);this.session.draft.closed=data?.drawingClosed!==false;this.options={...this.options,...data?.cad?.options};this.input.restore(data?.cad?.source);restore(data);if(data?.drawingClosed===false){a.state.mode='DRAW';a.calculate();}this.showMode(a.state.inputMode);this.update();a.draw();};
    // Typed parameters are normalized before Number() reads in legacy preset/rod paths.
    document.querySelector('.workspace-inspector').addEventListener('change',e=>{if(FIELD_RULES[e.target.id])this.normalizeField(e.target);},true);
    for(const id of ['cfg_supply','cfg_rodStatus','cfg_rodMode'])document.getElementById(id)?.addEventListener('change',()=>{if(a.state.points.length>=3&&a.state.mode!=='DRAW')a.calculate();this.ui.rodMode?.();});
    const originalExport=this.ui.export.bind(this.ui);this.ui.export=kind=>{this.app.calculate();if(this.errors.length)return this.message('Chưa thể xuất: '+this.errors[0],true);originalExport(kind);};
  }
  showMode(mode){for(const [id,show]of [['ui_preset',mode==='PRESET'],['ui_free',mode==='FREE']]){const el=document.getElementById(id);el.classList.toggle('hidden',!show);el.style.display=show?'block':'none';}document.getElementById('cmd-bar-container').style.display='flex';for(const [id,value]of [['btn_tab_preset','PRESET'],['btn_tab_free','FREE']])document.getElementById(id).classList.toggle('active',mode===value);}
  normalizeField(el){try{const n=fieldValue(el.id,el.value);el.value=String(n);el.setAttribute('aria-invalid','false');document.getElementById(el.id+'_error').textContent='';return null;}catch(err){el.setAttribute('aria-invalid','true');document.getElementById(el.id+'_error').textContent=err.message;return (document.querySelector(`label[for="${el.id}"]`)?.textContent||el.id)+': '+err.message;}}
  validateFields(){const a=this.app,errors=[];for(const id of Object.keys(FIELD_RULES)){const el=document.getElementById(id);if(!el)continue;if(id.startsWith('dim_')){if(a.state.inputMode!=='PRESET')continue;const shape=document.getElementById('shp_type').value;if(!['dim_L','dim_W'].includes(id)&&!(shape==='L'&&['dim_Lc','dim_Wc'].includes(id))&&!(shape==='U'&&id.startsWith('dim_u_')))continue;}if(id==='cfg_joint_shift'&&document.getElementById('cfg_joint_pattern').value!=='BRICK')continue;if(id==='cfg_hangerL'&&document.getElementById('cfg_rodMode').value!=='DIRECT')continue;if(['cfg_anchorZ','cfg_ceilingZ','cfg_rodAdjust'].includes(id)&&document.getElementById('cfg_rodMode').value==='DIRECT')continue;if(['cfg_anchorZ','cfg_ceilingZ'].includes(id)&&!el.value.trim())continue;const err=this.normalizeField(el);if(err)errors.push(err);}
    if(!errors.length&&Number(document.getElementById('cfg_minCut').value)>Math.min(Number(document.getElementById('cfg_maxL').value),Number(document.getElementById('cfg_maxTrans').value))*1000)errors.push('Đoạn cắt tối thiểu lớn hơn giới hạn chiều dài thanh');return errors;
  }
  start(tool){const a=this.app;if(['PL','REC'].includes(tool)){this.baseline=a.captureState();this.session=new CadSession(a.state.points,this.session.dimensions,this.session.circles,a.state.openings||[]);a.state.inputMode='FREE';a.state.isJointEditing=false;this.showMode('FREE');}else this.session.draft={points:structuredClone(a.state.points),closed:a.state.mode!=='DRAW'};this.session.start(tool);document.querySelector('.workspace').classList.add('results-collapsed');document.getElementById('ui_collapse').textContent='Mở rộng ⌃';document.getElementById('ui_collapse').setAttribute('aria-expanded','false');if(['PL','REC'].includes(tool))this.sync();else this.update();document.getElementById('cmd-input').focus();}
  useBoundary(points){const err=polygonError(points);if(err)return this.message(err,true);this.session=new CadSession(points);this.app.state.inputMode='FREE';this.showMode('FREE');this.sync();this.ui.fit();this.message('Đã chọn biên DXF làm vùng trần');}
  // The point the next length or angle is measured from: last PL vertex, last pick, MOVE base or a hot grip.
  basePoint(){if(this.gripBase)return this.gripBase;const m=this.scene?.moving;if(m)return m.base||null;return this.session.tool==='PL'?this.session.draft.points.at(-1):this.session.picks.at(-1);}
  isBusy(){return !!this.gripBase||(this.scene?this.scene.status().busy:!!this.session.tool);}
  pick(e){const a=this.app,raw=a.getMouse(e),scale=a.state.scale,base=this.session.tool==='PL'?this.session.draft.points.at(-1):this.session.picks.at(-1),ortho=(this.options.ortho||e.shiftKey)&&this.session.tool==='PL';
    if(e.target===a.cvs){if(this.snapCycle&&this.lastMouse&&Math.hypot(e.clientX-this.lastMouse.clientX,e.clientY-this.lastMouse.clientY)>3)this.snapCycle=0;this.lastMouse=e;}
    // Only segments near the cursor are tested; with Ortho the tested point moves onto the axis, so the reach grows by that shift.
    const reach=9/scale+(ortho&&base?Math.min(Math.abs(raw.x-base.x),Math.abs(raw.y-base.y)):0);
    const refs=[...(this.scene?.segments()||[]),...(this.input.nearSegments?this.input.nearSegments(raw,reach):this.input.getSegments()),...segmentsOf(this.session.draft.points,this.session.draft.closed)];
    const s=snapPoint(raw,refs,{scale,base,circles:[...(this.scene?.circles()||[]),...this.session.circles,...this.input.getCircles()],ortho,enabled:this.options.snap,grid:this.options.grid&&this.session.tool!=='CAL'?this.options.gridStep:0,types:this.options.types,cycle:this.snapCycle});
    this.snap=this.track(raw,s,base,{ortho,active:!!this.session.tool});return this.snap;}
  // Priority as in AutoCAD: object snap, then snap tracking, then polar. A length locked with Tab is applied last.
  track(raw,s,base,{ortho=false,active=true}={}){
    const scale=this.app.state.scale;let r=s;
    if(active&&!OSNAP.includes(s.type)&&!ortho){
      if(this.options.otrack&&this.acquired?.length){const t=trackPoint(raw,this.acquired,{scale,base});if(t)r=t;}
      if(r===s&&this.options.polar&&base&&this.session.tool!=='CAL'){const q=polarPoint(raw,base,{increment:this.options.polarAngle,scale});if(q)r=q;}
    }
    if(this.lockLength&&base){if(!this.lockBase||distance(this.lockBase,base)>EPS)this.lockLength=null;else if(distance(r,base)>EPS)r={...pointAt(base,this.lockLength,cadAngle(base,r)),type:'LOCK'};}
    return r;
  }
  // OTRACK: resting on an object snap point for a moment acquires it (again to release it).
  acquire(s){
    if(!this.options.otrack||!this.isBusy()||!['END','MID','INT','CEN','QUAD'].includes(s?.type)){this.acquireKey=null;clearTimeout(this.acquireTimer);return;}
    const key=s.x.toFixed(6)+','+s.y.toFixed(6);if(this.acquireKey===key)return;this.acquireKey=key;clearTimeout(this.acquireTimer);
    this.acquireTimer=setTimeout(()=>{this.acquired||=[];const i=this.acquired.findIndex(p=>distance(p,s)<EPS);if(i>=0)this.acquired.splice(i,1);else{this.acquired.push({x:s.x,y:s.y});if(this.acquired.length>7)this.acquired.shift();}this.app.draw();},400);
  }
  tab(){
    const el=document.getElementById('cmd-input'),base=this.basePoint();
    if(this.options.dyn&&base&&el.value.trim()&&!this.lockLength){try{const input=parseCadInput(el.value,this.options.unit);if(input.type==='DIST'&&input.length>0){this.lockLength=input.length;this.lockBase={...base};el.value='';this.hideSuggest();this.message(`Đã khóa L = ${(input.length*(this.options.unit==='mm'?1000:1)).toFixed(1)} ${this.options.unit}. Nhập góc rồi Enter, hoặc rê chuột chọn hướng rồi click`);this.refreshPointer();return;}}catch{}}
    this.snapCycle++;this.refreshPointer();
  }
  refreshPointer(){const e=this.lastMouse;if(e&&this.app.cont.onmousemove)this.app.cont.onmousemove(e);else this.updateCoordinates();this.app.draw();}
  // Coordinates copied from a list, CAD or a chat are run line by line.
  paste(lines){if(/^@?-?[\d.]/.test(lines[0])&&!this.session.tool)this.command('PL');for(const t of lines){this.command(t);if(document.getElementById('cad_prompt').classList.contains('input-error'))return this.message(`Dừng ở dòng "${t}": `+document.getElementById('cad_prompt').textContent,true);}}
  submit(){
    const el=document.getElementById('cmd-input');let text=el.value;
    if(this.suggestIndex>=0&&this.suggestions[this.suggestIndex])text=this.suggestions[this.suggestIndex].name;
    el.value='';this.hideSuggest();if(text.trim()){this.history?.push(text);this.log?.push({text:'Command: '+text,command:true});}this.lastCommand=text||this.lastCommand;
    // With a locked length, the typed number (or Enter alone, for the cursor direction) is the angle.
    const base=this.basePoint?.();if(this.lockLength&&base){const t=text.trim();if(!t||/^[+-]?\d+(?:[.,]\d+)?$/.test(t)){const angle=t?Number(t.replace(',','.')):cadAngle(base,this.cursor);text=`@${this.lockLength}m<${Math.round(angle*1e6)/1e6}`;this.lockLength=null;}}
    this.command(text);
  }
  renderSuggest(){
    const el=document.getElementById('cmd-input'),list=document.getElementById('cad_suggest');this.suggestions=suggestCommands(el.value);this.suggestIndex=-1;
    if(!this.suggestions.length||this.suggestions.length===1&&this.suggestions[0].exact&&this.suggestions[0].match===this.suggestions[0].name){list.hidden=true;list.replaceChildren();return;}
    list.replaceChildren(...this.suggestions.map((s,i)=>{const li=document.createElement('li');li.dataset.name=s.name;li.setAttribute('role','option');li.id='cad_suggest_'+i;const b=document.createElement('b');b.textContent=s.name;const span=document.createElement('span');span.textContent=(s.match!==s.name?s.match+' · ':'')+s.label;li.append(b,span);return li;}));list.hidden=false;
  }
  moveSuggestion(step){const list=document.getElementById('cad_suggest');if(list.hidden||!this.suggestions.length)return false;const n=this.suggestions.length;let i=this.suggestIndex+step;if(i<-1)i=n-1;if(i>n-1)i=-1;this.suggestIndex=i;list.querySelectorAll('li').forEach((li,i)=>li.setAttribute('aria-selected',String(i===this.suggestIndex)));document.getElementById('cmd-input').setAttribute('aria-activedescendant',this.suggestIndex>=0?'cad_suggest_'+this.suggestIndex:'');return true;}
  hideSuggest(){const list=document.getElementById('cad_suggest');if(list){list.hidden=true;list.replaceChildren();}this.suggestions=[];this.suggestIndex=-1;}
  toggleHistory(){const box=document.getElementById('cad_history');box.hidden=!box.hidden;this.renderHistory();}
  renderHistory(){const box=document.getElementById('cad_history');if(!box||box.hidden)return;box.replaceChildren(...this.log.slice(-60).map(l=>{const p=document.createElement('p');p.textContent=l.text;if(l.error)p.className='input-error';if(l.command)p.className='cad-history-command';return p;}));box.scrollTop=box.scrollHeight;}
  command(text){try{const input=parseCadInput(text,this.options.unit),s=this.session;if(input.type==='COMMAND'){const cmd=input.value;if(['PL','PLINE','L','LINE'].includes(cmd)){if(s.draft&&!s.draft.closed&&s.draft.points.length){s.tool='PL';s.message='PL: tiếp tục điểm kế tiếp / C khép kín';this.update();}else this.start('PL');return;}if(['REC','RECTANG'].includes(cmd))return this.start('REC');if(['DIM','DAL','DIMALIGNED'].includes(cmd))return this.start('DIM');if(['DLI','DIMLINEAR'].includes(cmd))return this.start('DLI');if(['DI','DIST'].includes(cmd))return this.start('DIST');if(cmd==='CAL'){if(!this.input.background)throw Error('Nhập ảnh/PDF trước khi hiệu chuẩn');return this.start('CAL');}if(cmd==='CIRCLE'||cmd==='C'&&(s.draft.closed||!s.draft.points.length))return this.start('CIRCLE');if(['C','CLOSE'].includes(cmd)){s.close();this.sync();return;}if(['U','UNDO'].includes(cmd)){s.undo();this.sync();return;}if(cmd==='REDO'){s.redo();this.sync();return;}if(['Z','ZE','ZOOM'].includes(cmd)){this.ui.fit();return;}if(['F8','ORTHO'].includes(cmd))return this.toggle('ortho');if(['F3','OSNAP'].includes(cmd))return this.toggle('snap');if(cmd==='F9')return this.toggle('grid');if(['F10','POLAR'].includes(cmd))return this.toggle('polar');if(['F11','OTRACK'].includes(cmd))return this.toggle('otrack');if(['F12','DYN'].includes(cmd))return this.toggle('dyn');throw Error('Không có lệnh "'+cmd+'". '+commandHelp());}
      if(input.type==='ENTER'){s.end();this.update();return;}
      if(s.tool==='CAL'&&s.picks.length===2){if(input.type!=='DIST')throw Error('Nhập chiều dài thực, ví dụ 4000 hoặc 4m');this.input.calibrate(s.picks[0],s.picks[1],input.length);s.tool=null;s.picks=[];this.message('Đã hiệu chuẩn nền. Vẽ lại vùng nếu trước đó dùng tỷ lệ cũ.');this.ui.fit();return;}
      if(s.tool==='CIRCLE'&&s.picks.length===1&&input.type==='DIST'){s.circle(input.length);this.sync();return;}
      const last=s.tool==='PL'?s.draft.points.at(-1):s.picks.at(-1);const point=resolveCadPoint(input,last,this.cursor,this.options.ortho);this.cursor=point;s.point(point);this.sync();
    }catch(err){this.message(err.message,true);}}
  sync(){const a=this.app,d=this.session.draft,holesChanged=JSON.stringify(a.state.openings||[])!==JSON.stringify(this.session.openings),changed=holesChanged||JSON.stringify(a.state.points)!==JSON.stringify(d.points)||(a.state.mode==='DRAW')===d.closed;a.state.points=structuredClone(d.points);a.state.openings=structuredClone(this.session.openings);a.state.mode=d.closed?'IDLE':'DRAW';if(changed)a.state.manualJointsMap={};if(d.closed){if(changed){a.syncEdges();a.calculate();}else this.ui.refresh();}else{a.state.edges=[];a.state.strips=[];a.state.carriers=[];a.state.hangers=[];a.state.carrierJoints=[];this.ui.refresh();}this.update();if(this.errors.length&&d.closed)this.message(this.errors[0],true);a.draw();a.autoSave();}
  cancel(){if(['PL','REC'].includes(this.session.tool)||!this.session.tool&&!this.session.draft.closed){const base=this.baseline;this.baseline=null;if(base)this.app.restoreState(base);else{this.session=new CadSession();this.sync();}}this.session.tool=null;this.session.picks=[];this.snap=null;this.message('Đã hủy lệnh; không tự khép biên');this.app.draw();}
  // Ortho and Polar exclude each other, as in AutoCAD.
  toggle(key){this.options[key]=!this.options[key];if(key==='ortho'&&this.options.ortho)this.options.polar=false;if(key==='polar'&&this.options.polar)this.options.ortho=false;if(key==='otrack'&&!this.options.otrack)this.acquired=[];this.app.state.CMD.isOrtho=this.options.ortho;this.update();this.message(`${({ortho:'Ortho',snap:'Bắt điểm',grid:'Lưới',polar:'Polar '+this.options.polarAngle+'°',otrack:'Dóng điểm',dyn:'Nhập động'})[key]}: ${this.options[key]?'BẬT':'TẮT'}`);this.app.draw();this.app.autoSave();}
  onKey(e){const editing=e.target.matches('input,textarea,select,[contenteditable="true"]');
    if(['F2','F3','F8','F9','F10','F11','F12'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.repeat)return;if(e.key==='F2')return this.toggleHistory();this.toggle(({F8:'ortho',F3:'snap',F9:'grid',F10:'polar',F11:'otrack',F12:'dyn'})[e.key]);return;}
    if(e.key==='Escape'){e.preventDefault();this.lockLength=null;this.snapCycle=0;this.hideSuggest();this.cancel();return;}
    if(editing&&e.target.id!=='cmd-input')return;
    if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())&&!(e.target.id==='cmd-input'&&e.target.value)){e.preventDefault();this.command(e.key.toLowerCase()==='y'||e.shiftKey?'REDO':'U');return;}
    if(!editing&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&/^[a-z0-9@.,<+\-*/()]$/i.test(e.key)){e.preventDefault();const el=document.getElementById('cmd-input');el.focus();el.value+=e.key;this.renderSuggest?.();this.updateCoordinates();}
    if(!editing&&e.key==='Tab'&&this.isBusy?.()){e.preventDefault();this.tab();return;}
    if(!editing&&(e.key==='Enter'||e.key===' ')){e.preventDefault();this.command('');document.getElementById('cmd-input').focus();}}
  syncControls(){
    if(!this.scene)return;const s=this.scene.status(),hasRegion=this.app.state.points.length>=3&&this.app.state.mode!=='DRAW';
    const tools={HOLE:'HPL',HREC:'HREC',HC:'HC',MOVE:'MOVE',SELECT:'SELECT',PL:'PL',REC:'REC',CIRCLE:'CIRCLE',DIM:'DIM',DIST:'DIST',TRIM:'TRIM'};
    document.querySelectorAll('[data-cmd],[data-plan],[data-interaction]').forEach(b=>{const cmd=b.dataset.cmd||b.dataset.plan||b.dataset.interaction;
      if(tools[cmd])b.setAttribute('aria-pressed',String(s.kind===tools[cmd]));
      b.disabled=cmd==='CLOSE'?!s.canClose:cmd==='FINISH'?!s.ready:cmd==='CANCEL'?!s.busy&&s.kind==='SELECT':cmd==='U'?!s.canUndo:cmd==='REDO'?!s.canRedo:cmd==='MOVE'?!this.scene.selectedIds.size:['HOLE','HREC','HC'].includes(cmd)?!hasRegion:false;
    });
    document.querySelectorAll('[id^="cfg_"],[id^="dim_"],#cad_source_file,#shp_type,#btn_tab_preset,#btn_tab_free,#plan_hole_scope,#btn_toggle_joint_edit').forEach(el=>el.disabled=s.busy);
    for(const id of ['ui_calc','btn_addProject']){const el=document.getElementById(id);if(el)el.disabled=s.busy||!hasRegion;}
    if(!s.busy&&!this.gripBase){this.acquired=[];this.lockLength=null;}const label=document.getElementById('cad_tool');if(label)label.textContent=s.kind;const stage=document.getElementById('plan_selection_status');if(stage&&s.busy)stage.textContent=s.kind+' · '+s.step;this.updateCoordinates();
  }
  update(){this.message(this.scene?.instruction()||this.session.message);for(const [id,key]of TOGGLES)document.getElementById(id)?.setAttribute('aria-pressed',String(!!this.options[key]));const angle=document.getElementById('cad_polar_angle');if(angle)angle.value=String(this.options.polarAngle);document.getElementById('cad_unit').value=this.options.unit;document.querySelectorAll('[data-snap]').forEach(el=>el.checked=this.options.types.includes(el.dataset.snap));this.app.state.CMD.isOrtho=this.options.ortho;this.syncControls();this.updateCoordinates();}
  message(text,error=false){const el=document.getElementById('cad_prompt');el.textContent=text;el.title=text;el.classList.toggle('input-error',error);if(text&&this.log&&this.log.at(-1)?.text!==text){this.log.push({text,error});if(this.log.length>200)this.log.shift();this.renderHistory?.();}}
  updateCoordinates(){const p=this.cursor,f=this.options.unit==='mm'?1000:1,base=this.basePoint?.()||null,len=base?distance(base,p)*f:0;document.getElementById('cad_coordinates').textContent=`X ${(p.x*f).toFixed(1)}  Y ${(-p.y*f).toFixed(1)} ${this.options.unit}${base?' · L '+len.toFixed(1)+' < '+cadAngle(base,p).toFixed(1)+'°':''}${p.type?' · '+(SNAP_NAMES[p.type]||p.type):''}`;this.updateDynamic?.();}
  // F12: length and angle (or X,Y) beside the cursor; typed text shows in the field it will fill.
  updateDynamic(){
    const box=document.getElementById('cad_dyn_box');if(!box)return;const e=this.lastMouse;
    if(!this.options.dyn||!this.pointerInside||!e||!this.isBusy()){box.hidden=true;return;}
    const f=this.options.unit==='mm'?1000:1,base=this.basePoint(),typed=document.getElementById('cmd-input')?.value||'',p=this.cursor,field=(text,cls='')=>{const s=document.createElement('span');s.className='dyn-field '+cls;s.textContent=text;return s;},sep=t=>{const s=document.createElement('span');s.className='dyn-sep';s.textContent=t;return s;};
    const parts=[];
    if(/^[a-z]/i.test(typed.trim()))parts.push(field(typed,'typing'));
    else if(this.lockLength&&base)parts.push(field((this.lockLength*f).toFixed(0)+' 🔒','locked'),sep('<'),field((typed||cadAngle(base,p).toFixed(0))+'°',typed?'typing':''));
    else if(base)parts.push(field(typed||(distance(base,p)*f).toFixed(0),typed?'typing':''),sep('<'),field(cadAngle(base,p).toFixed(0)+'°'));
    else parts.push(field(typed||`${(p.x*f).toFixed(0)}, ${(-p.y*f).toFixed(0)}`,typed?'typing':''));
    if(p.type&&SNAP_NAMES[p.type])parts.push(sep(SNAP_NAMES[p.type]+(p.count?` · Tab ${this.snapCycle%p.count+1}/${p.count}`:'')));
    box.replaceChildren(...parts);box.hidden=false;box.style.left=Math.min(innerWidth-box.offsetWidth-8,e.clientX+18)+'px';box.style.top=Math.min(innerHeight-40,e.clientY+20)+'px';
  }
  drawBackground(c){this.input.draw(c);}
  fitPoints(){return [...this.input.fitPoints(),...this.session.circles.flatMap(c=>[{x:c.center.x-c.radius,y:c.center.y-c.radius},{x:c.center.x+c.radius,y:c.center.y+c.radius}]),...this.session.dimensions.flatMap(d=>{const g=dimensionGeometry(d);return g?[d.a,d.b,g.q1,g.q2]:[];})];}
  drawOverlay(c){const a=this.app,scale=a.state.scale,s=this.session;
    const line=(p,q,color='#3c7fbd')=>{c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.strokeStyle=color;c.lineWidth=1/scale;c.stroke();};
    const dim=(d,preview=false)=>{const {a,b}=d,g=dimensionGeometry(d);if(!g)return;const {q1,q2,value}=g;const color=preview?'#8396a5':'#386ca2';line(a,q1,color);line(b,q2,color);line(q1,q2,color);const r=4/scale;for(const q of[q1,q2])line({x:q.x-r,y:q.y+r},{x:q.x+r,y:q.y-r},color);const x=(q1.x+q2.x)/2,y=(q1.y+q2.y)/2;c.font=(12/scale)+'px sans-serif';c.textAlign='center';c.fillStyle='#fff';c.fillRect(x-36/scale,y-11/scale,72/scale,20/scale);c.fillStyle=color;c.fillText((value*1000).toFixed(0)+' mm',x,y+3/scale);};
    const circle=(center,radius,color='#657d90')=>{c.beginPath();c.arc(center.x,center.y,radius,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=1/scale;c.stroke();};for(const q of s.circles)circle(q.center,q.radius);if(s.tool==='CIRCLE'&&s.picks.length)circle(s.picks[0],this.scene?.circleRadiusPreview??distance(s.picks[0],this.cursor),'#a4b3c0');
    if(this.ui.layers.dimensions)for(const d of s.dimensions)dim(d);
    if(s.tool==='PL'&&s.draft.points.length){const last=s.draft.points.at(-1);c.setLineDash([6/scale,4/scale]);line(last,this.cursor);c.setLineDash([]);}
    if(s.tool==='REC'&&s.picks.length){const p=s.picks[0],q=this.cursor;c.strokeStyle='#3c7fbd';c.lineWidth=1/scale;c.strokeRect(p.x,p.y,q.x-p.x,q.y-p.y);}
    if(['DIM','DLI'].includes(s.tool)&&s.picks.length===2)dim({a:s.picks[0],b:s.picks[1],position:this.cursor,kind:s.tool==='DLI'?'linear':'aligned'},true);
    if(['DIST','CAL','DIM','DLI'].includes(s.tool)&&s.picks.length===1)line(s.picks[0],this.cursor);
    if(this.isBusy?.())this.drawSnap(c);
  }
  // AutoCAD-style markers: square end, triangle mid, X intersection, circle centre, ⊥ perpendicular, hourglass nearest.
  drawSnap(c){
    const scale=this.app.state.scale,p=this.snap,base=this.basePoint(),r=6/scale,seg=(x1,y1,x2,y2)=>{c.moveTo(x1,y1);c.lineTo(x2,y2);};
    c.save();c.lineWidth=1.4/scale;
    if(this.options.otrack){c.strokeStyle='#18866e';for(const q of this.acquired){c.beginPath();seg(q.x-r*.7,q.y,q.x+r*.7,q.y);seg(q.x,q.y-r*.7,q.x,q.y+r*.7);c.stroke();}}
    if(!p?.type){c.restore();return;}
    c.setLineDash([4/scale,4/scale]);c.strokeStyle='#18866e';
    if(p.type==='POLAR'&&base){const far=pointAt(base,Math.max(distance(base,p)*3,3000/scale),p.angle);c.beginPath();seg(base.x,base.y,far.x,far.y);c.stroke();}
    if(p.type==='TRACK')for(const l of p.lines){const d=distance(l.from,l.to)||1,ext=40/scale;c.beginPath();seg(l.from.x,l.from.y,l.to.x+(l.to.x-l.from.x)/d*ext,l.to.y+(l.to.y-l.from.y)/d*ext);c.stroke();}
    c.setLineDash([]);c.strokeStyle='#e88d20';c.beginPath();
    switch(p.type){
      case 'END':c.rect(p.x-r,p.y-r,r*2,r*2);break;
      case 'MID':c.moveTo(p.x,p.y-r);c.lineTo(p.x+r,p.y+r*.8);c.lineTo(p.x-r,p.y+r*.8);c.closePath();break;
      case 'INT':seg(p.x-r,p.y-r,p.x+r,p.y+r);seg(p.x-r,p.y+r,p.x+r,p.y-r);break;
      case 'CEN':c.arc(p.x,p.y,r,0,Math.PI*2);break;
      case 'QUAD':c.moveTo(p.x,p.y-r);c.lineTo(p.x+r,p.y);c.lineTo(p.x,p.y+r);c.lineTo(p.x-r,p.y);c.closePath();break;
      case 'PERP':seg(p.x-r,p.y+r,p.x+r,p.y+r);seg(p.x-r,p.y+r,p.x-r,p.y-r);c.rect(p.x-r,p.y,r,r);break;
      case 'NEAR':c.moveTo(p.x-r,p.y-r);c.lineTo(p.x+r,p.y-r);c.lineTo(p.x-r,p.y+r);c.lineTo(p.x+r,p.y+r);c.closePath();break;
      case 'GRID':seg(p.x-r*.6,p.y,p.x+r*.6,p.y);seg(p.x,p.y-r*.6,p.x,p.y+r*.6);break;
      default:c.strokeStyle='#18866e';seg(p.x-r*.6,p.y-r*.6,p.x+r*.6,p.y+r*.6);seg(p.x-r*.6,p.y+r*.6,p.x+r*.6,p.y-r*.6);
    }
    c.stroke();
    // The label sits below right of the cursor unless F12 already shows it.
    if(!this.options.dyn||!this.pointerInside){let text=SNAP_NAMES[p.type]||p.type;if(p.type==='POLAR'&&base)text=`Polar ${(distance(base,p)*(this.options.unit==='mm'?1000:1)).toFixed(0)} < ${p.angle}°`;const x=p.x+10/scale,y=p.y+20/scale;c.font=(11/scale)+'px sans-serif';const w=c.measureText(text).width;c.fillStyle='#fffbe8';c.fillRect(x-3/scale,y-11/scale,w+6/scale,15/scale);c.strokeStyle='#c8a85a';c.lineWidth=.8/scale;c.strokeRect(x-3/scale,y-11/scale,w+6/scale,15/scale);c.fillStyle='#5b4a1d';c.textAlign='left';c.fillText(text,x,y);}
    c.restore();
  }
}
