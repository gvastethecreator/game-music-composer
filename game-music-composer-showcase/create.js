/* Create view: compose, vary, keep and export songs with the synthesis engine.
   Essential shows the short path (style, play, new song, variation, ideas, tracks,
   harmony). Studio adds the track inspector, song shape, master and macros.
   Every edit goes through GMCEngine.session, so undo and persistence stay there. */
(function(){
'use strict';
const ui=(en,es)=>document.documentElement.lang==='es'?es:en;
const E=window.GMCEngine,L=window.GMCLabels;
if(!E||!L)return;
const $=id=>document.getElementById(id);
const STORE='gmc-create-project-v1',PREFS='gmc-create-prefs-v1';
const D=E.data,S=E.session,P=E.player;
const NOTE_NAMES=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const view={gameEdit:null,mode:'essential',ready:false,busy:false,rollKey:'',roll:null,raf:0,renderQueued:false,live:false,saveTimer:0,edit:false,sel:null,drag:null,grid:1,geom:null};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmtTime=s=>{const n=Math.max(0,Math.floor(s));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
const trackName=id=>L.name('tracks',id);
const soundName=id=>L.name('sounds',id,D.sounds[id]?.name);
const presetName=id=>L.name('presets',id,D.presets.find(p=>p.id===id)?.name);
const seedText=()=>Math.random().toString(36).slice(2,8).toUpperCase();

function el(tag,attrs={},...children){
 const node=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs)){if(v===undefined||v===null||v===false)continue;if(k==='class')node.className=v;else if(k==='text')node.textContent=v;else if(k.startsWith('on'))node.addEventListener(k.slice(2),v);else if(k==='dataset')Object.assign(node.dataset,v);else node.setAttribute(k,v===true?'':v);}
 for(const c of children.flat())if(c!==null&&c!==undefined)node.append(c);
 return node;
}
function options(select,rows,value){select.replaceChildren(...rows.map(([v,label])=>el('option',{value:v,text:label})));select.value=String(value);}
function notice(message,tone='info'){const box=$('appNotice');if(!box)return;clearTimeout(notice.timer);box.textContent=message;box.dataset.tone=tone;box.hidden=false;notice.timer=setTimeout(()=>{box.hidden=true;},tone==='error'?7000:4200);}
function guard(fn){return async(...args)=>{try{return await fn(...args);}catch(err){console.error(err);notice(L.message(err.message||String(err)),'error');}};}
function download(blob,name){const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function fileBase(s=S.state){return ('gmc_'+(s.preset||'song')+'_'+s.seed).replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,48)+'_'+s.bpm+'bpm';}

// ── Host hooks ────────────────────────────────────────────────────────────────
E.host.notify=(text,error)=>notice(L.message(text),error?'error':'info');
E.host.history=()=>syncHistory();
E.host.persist=state=>{clearTimeout(view.saveTimer);view.saveTimer=setTimeout(()=>{try{localStorage.setItem(STORE,JSON.stringify(E.project(state)));}catch{}},300);};
E.host.render=(state,{live=false}={})=>{view.live=live;queueRender();};

function queueRender(){if(view.renderQueued)return;view.renderQueued=true;requestAnimationFrame(()=>{view.renderQueued=false;render();});}

// ── Boot ──────────────────────────────────────────────────────────────────────
function restore(){
 try{const prefs=JSON.parse(localStorage.getItem(PREFS)||'{}');if(prefs.mode==='studio')view.mode='studio';}catch{}
 try{const saved=localStorage.getItem(STORE);if(saved){S.replace(E.validateProject(JSON.parse(saved)));return;}}catch(err){console.warn('Saved Create project ignored:',err.message);}
 S.replace(E.compose(seedText(),'nocturne'));
}
function savePrefs(){try{localStorage.setItem(PREFS,JSON.stringify({mode:view.mode}));}catch{}}

function buildStatic(){
 options($('createPreset'),D.presets.map(p=>[p.id,L.name('genres',p.genre,D.genreNames[p.genre])+' · '+presetName(p.id)]),S.state.preset);
 options($('createFinish'),Object.keys(D.soundFinish).map(k=>[k,L.name('finishes',k)]),S.state.sound8?.finish||'balanced');
 options($('createRoot'),NOTE_NAMES.map((n,i)=>[i,n]),S.state.root);
 options($('createScale'),Object.keys(D.scaleDefs).map(k=>[k,L.name('scales',k,D.scaleDefs[k].name)]),S.state.scale);
 const prog=$('createProgression');prog.replaceChildren();
 const named=el('optgroup',{label:ui('Named progressions','Progresiones con nombre')}),refs=el('optgroup',{label:ui('Reference library','Biblioteca de referencia')});
 for(const [k,v] of Object.entries(D.progressions)){if(v.meta)refs.append(el('option',{value:k,text:`${v.meta.name} · ${v.meta.formula.replaceAll(' | ','–')}`}));else if(k!=='custom')named.append(el('option',{value:k,text:L.name('progressions',k,v.name)}));}
 prog.append(el('option',{value:'custom',text:ui('Custom (current cards)','Personalizada (acordes actuales)')}),named,refs);
 bind();
}

function bind(){
 $('createPlay').addEventListener('click',guard(togglePlay));
 $('createStop').addEventListener('click',()=>{P.stop();syncTransport();});
 $('createPreset').addEventListener('change',guard(e=>{S.applyPreset(e.target.value);notice(presetName(e.target.value)+ui(' loaded.',' cargada.'));}));
 $('createNewSong').addEventListener('click',guard(()=>applyCandidate(S.randomCandidate({genre:'auto',respectLocks:true},seedText(),'song'),ui('New song','Tema nuevo'))));
 $('createVariation').addEventListener('click',guard(()=>applyCandidate(S.randomCandidate({},seedText(),'variation'),ui('Variation','Variación'))));
 $('createChaos').addEventListener('click',guard(()=>applyCandidate(S.chaosCandidate({mode:$('createChaosMode').value},seedText()),ui('Chaos','Caos'))));
 $('createUndo').addEventListener('click',()=>{S.undo();});
 $('createRedo').addEventListener('click',()=>{S.redo();});
 $('createBpm').addEventListener('change',e=>{S.setBpm(e.target.value);});
 const vol=$('createVolume');vol.addEventListener('input',()=>S.live(s=>{s.master.volume=Number(vol.value);}));vol.addEventListener('change',()=>S.commitLive());
 $('createFinish').addEventListener('change',e=>S.ops.changeSound({finish:e.target.value}));
 $('createEssential').addEventListener('click',()=>setMode('essential'));
 $('createStudio').addEventListener('click',()=>setMode('studio'));
 $('createRoot').addEventListener('change',e=>S.setHarmony('root',e.target.value));
 $('createScale').addEventListener('change',e=>S.setHarmony('scale',e.target.value));
 $('createProgression').addEventListener('change',e=>S.setHarmony('progression',e.target.value));
 $('createRework').addEventListener('click',()=>S.ops.reworkHarmony());
 // Choosing an export closes the menu.
 document.querySelector('.create-export-menu').addEventListener('click',e=>{if(e.target.closest('button'))e.currentTarget.closest('details').open=false;});
 $('createExportWav').addEventListener('click',guard(exportWav));
 $('createExportMidi').addEventListener('click',guard(async()=>{download(E.midi(S.state,1),fileBase()+'.mid');notice(ui('MIDI exported. Assign instruments in your DAW; the engine timbres stay in WAV.','MIDI exportado. Asigná instrumentos en tu DAW. El WAV conserva los timbres del motor.'));}));
 $('createExportProject').addEventListener('click',()=>{download(new Blob([JSON.stringify(S.project(),null,2)],{type:'application/json'}),fileBase()+'.json');notice(ui('Project saved with notes, mix, clips and idea bank.','Proyecto guardado con notas, mezcla, clips y banco de ideas.'));});
 $('createExportStems').addEventListener('click',guard(exportStems));
 $('createOpenStudio').addEventListener('click',guard(openInStudio));
 $('createImport').addEventListener('change',guard(async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>20*1024*1024)throw new Error(ui('The JSON file is larger than 20 MB.','El archivo JSON supera los 20 MB.'));S.load(JSON.parse(await file.text()));notice(ui('Project opened. Undo returns to the previous song.','Proyecto abierto. Deshacer vuelve al tema anterior.'));}));
 $('createRoll').addEventListener('click',e=>{if(editing())return;const r=e.target.getBoundingClientRect(),bars=E.totalBars(S.state),bar=Math.floor((e.clientX-r.left-view.rollGutter)/(r.width-view.rollGutter)*bars);if(bar>=0&&bar<bars)guard(()=>P.seekBar(bar))();});
 bindNoteEditor();
 document.addEventListener('keydown',e=>{if(!isShown()||e.target.closest('input,select,textarea,[contenteditable]'))return;if(editing()&&view.sel&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();deleteNote(view.sel);return;}if(e.code==='Space'){e.preventDefault();guard(togglePlay)();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?S.redo():S.undo();}});
 P.onState=()=>{syncTransport();tick();};
 new ResizeObserver(()=>{view.rollKey='';if(isShown())queueRender();}).observe($('createRoll').parentElement);
}
const isShown=()=>!$('view-create')?.hidden;

async function togglePlay(){if(!P.playing)window.GMCStudioBridge?.pause();await P.toggle();syncTransport();tick();}
function applyCandidate(candidate,label){const before=new Set(Object.entries(S.state.studio?.bank||{}).filter(([,v])=>v).map(([k])=>k));S.applyCandidate(candidate);const kept=Object.entries(S.state.studio?.bank||{}).find(([k,v])=>v&&!before.has(k))?.[0];notice(document.documentElement.lang==="es"?`${label} · Pistas modificadas: ${candidate.delta.tracks.length}${kept?` · Tema anterior en la idea ${kept}`:""} · Ctrl/⌘ Z para deshacer.`:`${label} · ${candidate.delta.tracks.length} tracks changed${kept?` · the previous song is kept in idea ${kept}`:''} · Ctrl/⌘ Z to undo.`);}
function setMode(mode){view.mode=mode;savePrefs();render();}

// ── Rendering ─────────────────────────────────────────────────────────────────
function render(){
 if(!view.ready||!isShown())return;
 const s=S.state,rack=document.querySelector('.create-rack');rack.dataset.mode=view.mode;
 for(const [id,mode] of [['createEssential','essential'],['createStudio','studio']]){const b=$(id),on=view.mode===mode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));}
 renderHead(s);syncTransport();syncHistory();
 if(!view.live){renderBank(s);renderTracks(s);renderHarmony(s);renderNoteBar(s);if(view.mode==='studio'){renderInspector(s);renderShape(s);}}
 else syncTrackValues(s);
 drawRoll(s);view.live=false;
}
function renderHead(s){
 const preset=D.presets.find(p=>p.id===s.preset);
 $('createTitle').textContent=L.songName(s.session?.name)||presetName(s.preset)||ui('New song','Tema nuevo');
 $('createSubtitle').textContent=L.labels.presetNotes[s.preset]||(preset?L.name('genres',preset.genre,D.genreNames[preset.genre])+ui('. Synthesis, harmony and rhythm designed for this character.','. Síntesis, armonía y ritmo propios de este estilo.'):ui('Custom song.','Tema personalizado.'));
 const chips=[L.name('genres',s.genre,D.genreNames[s.genre]),NOTE_NAMES[s.root]+' '+L.name('scales',s.scale,D.scaleDefs[s.scale].name),s.bpm+' BPM',E.totalBars(s)+ui(' bars · ',' compases · ')+L.name('structures',s.structure,s.structure),ui('Seed ','Semilla ')+s.seed+(s.mutation?' · v'+s.mutation:'')];
 $('createMeta').replaceChildren(...chips.map(t=>el('span',{text:t})));
 $('createPreset').value=s.preset;$('createBpm').value=s.bpm;if(document.activeElement!==$('createVolume'))$('createVolume').value=s.master.volume;$('createFinish').value=s.sound8?.finish||'none';
 $('createRoot').value=s.root;$('createScale').value=s.scale;$('createProgression').value=D.progressions[s.progression]?s.progression:'custom';
}
function syncTransport(){
 const play=$('createPlay'),on=P.playing||P.starting;play.textContent=P.starting?ui('Opening…','Abriendo…'):P.playing?ui('Pause','Pausa'):ui('Play','Reproducir');play.setAttribute('aria-pressed',String(on));
 const s=S.state,step=Math.max(0,P.step),bar=Math.floor(step/16)+1,beat=Math.floor((step%16)/4)+1;
 $('createPosition').textContent=String(bar).padStart(2,'0')+' · '+beat;$('createTime').textContent=fmtTime(step*E.stepSeconds(s))+' / '+fmtTime(E.totalSeconds(s));
}
function syncHistory(){$('createUndo').disabled=!S.canUndo;$('createRedo').disabled=!S.canRedo;}

function renderBank(s){
 const bank=s.studio?.bank||{},root=$('createBank');root.replaceChildren(el('span',{class:'module-label',text:'Ideas'}));
 for(const slot of ['A','B','C','D']){const b=bank[slot];
  const card=el('div',{class:'create-slot'+(b?' filled':'')},
   el('button',{type:'button',class:'create-slot-main',title:b?ui('Load this idea (current song goes to history)','Cargar esta idea y guardar el tema actual en el historial'):ui('Keep the current song here','Guardar acá el tema actual'),onclick:guard(()=>{if(b){S.ops.loadBank(slot);notice('Idea '+slot+ui(' loaded.',' cargada.'));}else{S.ops.storeBank(slot,null,s.session?.name||presetName(s.preset));notice(ui('Kept in idea ','Guardado en la idea ')+slot+'.');}})},el('b',{text:slot}),el('span',{text:b?L.songName(b.name)||'Idea '+slot:ui('Empty · keep current','Vacío · guardar tema')})),
   b?el('button',{type:'button',class:'create-slot-save',title:ui('Replace idea ','Reemplazar la idea ')+slot+ui(' with the current song',' por el tema actual'),'aria-label':ui('Replace idea ','Reemplazar la idea ')+slot,onclick:guard(()=>{S.ops.storeBank(slot,null,s.session?.name||presetName(s.preset));notice('Idea '+slot+' replaced.');})},'↺'):null);
  root.append(card);}
}

function renderTracks(s){
 const root=$('createTracks');root.replaceChildren();
 const anySolo=s.tracks.some(t=>t.solo);$('createTrackCount').textContent=s.tracks.filter(t=>E.audible(t,s)).length+' / '+s.tracks.length+ui(' audible',' audibles');
 for(const tr of s.tracks){const def=D.trackMap[tr.id],color=D.trackColors[tr.id]||def.color;
  const vol=el('input',{type:'range',min:0,max:125,step:1,value:Math.round(tr.volume*100),'aria-label':trackName(tr.id)+' volume'});
  vol.addEventListener('input',()=>S.live(st=>{st.tracks.find(t=>t.id===tr.id).volume=Number(vol.value)/100;}));vol.addEventListener('change',()=>S.commitLive());
  const sound=el('select',{'aria-label':trackName(tr.id)+' sound'});options(sound,def.voices.filter((v,i,a)=>a.indexOf(v)===i).map(v=>[v,soundName(v)]),tr.sound);sound.addEventListener('change',()=>S.setTrack(tr.id,{sound:sound.value}));
  const flag=(key,label,title)=>el('button',{type:'button',class:'create-flag'+(tr[key]?' on':''),title,'aria-pressed':String(!!tr[key]),onclick:()=>key==='locked'?S.toggleLock(tr.id):S.toggleFlag(tr.id,key)},label);
  const row=el('div',{class:'create-track'+(S.selected===tr.id?' selected':'')+(E.audible(tr,s)?'':' silent'),style:`--track:${color}`,dataset:{track:tr.id}},
   el('button',{type:'button',class:'create-track-name',title:ui('Select and audition','Elegir y escuchar'),'aria-pressed':String(S.selected===tr.id),onclick:guard(async()=>{S.select(tr.id);render();window.GMCStudioBridge?.pause();await P.preview(tr.id);})},el('i'),el('span',{text:trackName(tr.id)})),
   el('div',{class:'create-track-flags'},flag('mute','M',ui('Mute','Silenciar')),flag('solo','S','Solo'),flag('locked','L',ui('Lock: keep this track through new songs and variations','Bloquear para conservar esta pista en temas y variaciones')),el('button',{type:'button',class:'create-flag',title:ui('New pattern for this track','Otro patrón para esta pista'),'aria-label':ui('Regenerate ','Regenerar ')+trackName(tr.id),onclick:()=>S.regenerateTrack(tr.id)},'↻')),
   sound,vol,el('output',{class:'create-track-vol',text:Math.round(tr.volume*100)+'%'}));
  if(anySolo&&!tr.solo)row.classList.add('silent');
  root.append(row);}
}
function syncTrackValues(s){for(const row of $('createTracks').children){const tr=s.tracks.find(t=>t.id===row.dataset.track);if(!tr)continue;const out=row.querySelector('output');if(out)out.textContent=Math.round(tr.volume*100)+'%';}if(document.activeElement!==$('createVolume'))$('createVolume').value=s.master.volume;}

function renderHarmony(s){
 const root=$('createChords'),voicings=E.chordVoicings(s),step=Math.max(0,P.step),current=P.playing?E.harmonyIndex(Math.floor(step/16)%s.bars,s):-1;root.replaceChildren();
 if(Object.values(s.studio?.clips||{}).some(c=>c.origin?.label==='GMC catalog'&&s.studio.bindings[c.track]===c.id))root.append(el('p',{class:'create-note create-chord-note',text:ui('These notes come from a Studio catalog cue; the cards show the engine progression, used only by tracks you regenerate.','Estas notas vienen del catálogo de Estudio. La progresión solo se usa en las pistas que regeneres.')}));
 s.degrees.forEach((_,i)=>{const start=Math.ceil(i*s.bars/s.degrees.length),end=Math.ceil((i+1)*s.bars/s.degrees.length);
  root.append(el('div',{class:'create-chord'+(i===current?' current':''),dataset:{index:i}},el('strong',{text:E.labels.chordLabel(i,s)}),el('span',{text:voicings[i].map(n=>NOTE_NAMES[n%12]).join(' ')}),el('small',{text:ui('Bars ','Compases ')+(start+1)+(end-start>1?'–'+end:'')})));});
}

// ── Score view (all tracks) ───────────────────────────────────────────────────
function rollData(s){
 const key=JSON.stringify([s.patterns,s.tracks,s.bars,s.structure,s.degrees,s.chordEdits,s.root,s.scale,s.seed,s.mutation,s.bpm,s.human,s.swing,s.studio&&{...s.studio,bank:null}]);
 if(view.roll&&view.rollKey===key)return view.roll;
 // Draw every track, including muted ones (dimmed): score a copy with all tracks audible.
 const shown=JSON.parse(JSON.stringify(s));const muted=new Set(s.tracks.filter(t=>!E.audible(t,s)||t.volume<=0).map(t=>t.id));for(const t of shown.tracks){t.mute=false;t.solo=false;if(t.volume<=0)t.volume=.01;}
 const total=E.totalBars(shown)*16,dt=E.stepSeconds(shown),notes=[];let lo=127,hi=0;
 for(let i=0;i<total;i++)for(const e of E.scoreEvents(i,shown)){const drum=D.trackMap[e.id].drum;for(const n of e.n){const at=i+e.offset/dt;notes.push({id:e.id,drum,n,at,len:e.d/dt,v:e.v,muted:muted.has(e.id)});if(!drum){lo=Math.min(lo,n);hi=Math.max(hi,n);}}}
 if(lo>hi){lo=48;hi=72;}
 view.roll={notes,total,lo:lo-2,hi:hi+2};view.rollKey=key;return view.roll;
}
function sizeCanvas(c){const r=c.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));if(c.width!==w||c.height!==h){c.width=w;c.height=h;}const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return{ctx,w:r.width,h:r.height};}
function drawRoll(s){
 const canvas=$('createRoll');if(!canvas.getContext)return;const {ctx,w,h}=sizeCanvas(canvas),full=rollData(s),data=editing()?{...full,...editRange()}:full,gutter=view.rollGutter=34,drumRows=5,drumH=Math.min(60,h*.22),top=6,pitchH=h-drumH-top-8,rows=data.hi-data.lo+1,rh=pitchH/rows,cw=(w-gutter)/data.total;
 ctx.clearRect(0,0,w,h);ctx.fillStyle='#070808';ctx.fillRect(0,0,w,h);
 // Scale rows, bar grid and section boundaries.
 const scale=D.scaleDefs[s.scale].notes;
 for(let n=data.lo;n<=data.hi;n++){const y=top+(data.hi-n)*rh,pc=((n-s.root)%12+12)%12;if(scale.includes(pc)){ctx.fillStyle=pc===0?'#16140e':'#0e0f0f';ctx.fillRect(gutter,y,w-gutter,rh);}if(n%12===0){ctx.fillStyle='#777';ctx.font='9px JetBrains Mono,monospace';ctx.fillText('C'+(n/12-1),4,y+rh-1);}}
 for(let st=0;st<=data.total;st+=4){const x=gutter+st*cw;ctx.fillStyle=st%16===0?(st%(s.bars*16)===0?'#5a4a2a':'#333'):'#1a1a1a';ctx.fillRect(Math.round(x),top,1,h-top);}
 ctx.fillStyle='#111';ctx.fillRect(gutter,h-drumH-4,w-gutter,drumH+4);
 const drumIds=['kick','snare','hat','open','perc'];ctx.font='8px JetBrains Mono,monospace';drumIds.forEach((id,i)=>{ctx.fillStyle='#666';ctx.fillText(trackName(id).slice(0,5),2,h-drumH-2+(i+.8)*drumH/drumRows);});
 const edit=editing()?S.selected:null;view.geom={gutter,cw,top,rh,lo:data.lo,hi:data.hi,drumTop:h-drumH-2,drumRow:drumH/drumRows,drumIds,w,h};
 for(const note of data.notes){const color=D.trackColors[note.id]||'#aaa',x=gutter+note.at*cw;ctx.globalAlpha=edit?(note.id===edit?0:.13):note.muted?.18:.45+note.v*.55;if(!ctx.globalAlpha)continue;ctx.fillStyle=color;
  if(note.drum){const row=drumIds.indexOf(note.id),y=h-drumH-2+row*drumH/drumRows;ctx.fillRect(x,y+1,Math.max(2,cw*.7),drumH/drumRows-2);}
  else{const y=top+(data.hi-note.n)*rh;ctx.fillRect(x,y+.5,Math.max(2,note.len*cw-1),Math.max(2,rh-1));}}
 ctx.globalAlpha=1;if(edit)drawEditNotes(ctx,edit);drawHead();
}
function noteRect(n,id){const g=view.geom,drum=D.trackMap[id].drum,x=g.gutter+n.t*g.cw,w=Math.max(4,n.d*g.cw-1);if(drum){const row=g.drumIds.indexOf(id);return{x,y:g.drumTop+row*g.drumRow+1,w:Math.max(4,g.cw*.8),h:g.drumRow-2};}return{x,y:g.top+(g.hi-n.p)*g.rh,w,h:Math.max(3,g.rh-1)};}
function editNotes(id){const d=view.drag;const notes=S.ops.notesForTrack(id);if(d?.moved)for(const n of notes)if(n.id===d.id)Object.assign(n,d.next);return notes;}
function drawEditNotes(ctx,id){const color=D.trackColors[id]||'#fff';for(const n of editNotes(id)){const r=noteRect(n,id);ctx.globalAlpha=.35+n.v*.65;ctx.fillStyle=color;ctx.fillRect(r.x,r.y,r.w,r.h);if(n.id===view.sel){ctx.globalAlpha=1;ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.strokeRect(r.x-.5,r.y-.5,r.w+1,r.h+1);}if(n.anchor){ctx.globalAlpha=1;ctx.fillStyle='#fff';ctx.fillRect(r.x,r.y,2,r.h);}}ctx.globalAlpha=1;}
function drawHead(){
 const canvas=$('createRollHead');if(!canvas.getContext||!view.roll)return;const {ctx,w,h}=sizeCanvas(canvas);ctx.clearRect(0,0,w,h);if(!P.playing||P.step<0)return;
 const total=view.roll.total,x=view.rollGutter+((P.step%total)+.5)*(w-view.rollGutter)/total;ctx.fillStyle='#78ece9';ctx.shadowColor='#5fffff';ctx.shadowBlur=8;ctx.fillRect(x,0,2,h);
}
let lastStep=-1;
function tick(){cancelAnimationFrame(view.raf);if(!P.playing&&!P.starting){drawHead();return;}view.raf=requestAnimationFrame(()=>{if(P.step!==lastStep){lastStep=P.step;syncTransport();drawHead();if(P.step%16===0)renderHarmony(S.state);}tick();});}

// ── Note editor (Studio, loop form) ──────────────────────────────────────────
// Written notes live in the engine clip of the selected track; each gesture is one undo step.
// While editing, rows start at the selected track's notes plus an octave each side and
// grow only when a note leaves the view, so rows stay put under the pointer.
function editRange(){const id=S.selected,notes=S.ops.notesForTrack(id).map(n=>n.p);if(D.trackMap[id].drum||!notes.length){view.editRange=view.editRange||{lo:48,hi:84,id};return view.editRange;}
 const min=Math.min(...notes),max=Math.max(...notes),r=view.editRange;
 view.editRange=r&&r.id===id?{lo:Math.min(r.lo,min-1),hi:Math.max(r.hi,max+1),id}:{lo:Math.max(24,min-12),hi:Math.min(108,max+12),id};return view.editRange;}
function editBlocked(s=S.state){return s.structure!=='loop'||s.studio?.playMode==='song';}
function editing(){return view.mode==='studio'&&view.edit&&!editBlocked();}
function noteId(){return 'n_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
function editAt(e){const r=$('createRoll').getBoundingClientRect(),g=view.geom,x=e.clientX-r.left,y=e.clientY-r.top,id=S.selected,drum=D.trackMap[id].drum;
 const t=(x-g.gutter)/g.cw,p=drum?D.trackMap[id].midi:g.hi-Math.floor((y-g.top)/g.rh);return{x,y,t,p:Math.max(12,Math.min(119,p)),id,drum};}
function hitNote(pt){const notes=S.ops.notesForTrack(pt.id).reverse();notes.sort((a,b)=>(b.id===view.sel)-(a.id===view.sel));for(const n of notes){const r=noteRect(n,pt.id);if(pt.x>=r.x-2&&pt.x<=r.x+r.w+2&&pt.y>=r.y-1&&pt.y<=r.y+r.h+1)return{n,edge:pt.x>r.x+r.w-Math.min(6,r.w*.3)};}return null;}
const snap=t=>Math.round(t/view.grid)*view.grid;
function commitNotes(id,fn,message){S.commit(()=>{const c=S.ops.ensureClip(id);fn(c);c.notes.sort((a,b)=>a.t-b.t||a.p-b.p);S.ops.syncProjection(id);},{message});}
function bindNoteEditor(){
 const canvas=$('createRoll'),length=()=>S.state.bars*16;
 canvas.addEventListener('pointerdown',e=>{if(!editing()||e.button!==0)return;const pt=editAt(e);if(pt.t<0||pt.t>=length())return;const hit=hitNote(pt);
  if(hit){view.sel=hit.n.id;view.drag={id:hit.n.id,mode:hit.edge?'resize':'move',start:pt,orig:{t:hit.n.t,p:hit.n.p,d:hit.n.d},next:{},moved:false};canvas.setPointerCapture(e.pointerId);}
  else{const t=Math.max(0,Math.min(length()-view.grid,Math.floor(pt.t/view.grid)*view.grid)),id=noteId();view.sel=id;commitNotes(pt.id,c=>c.notes.push(S.ops.makeNote({id,t,p:pt.p,d:pt.drum?1:Math.max(view.grid,2),v:.75})));}
  drawRoll(S.state);renderNoteBar(S.state);});
 canvas.addEventListener('pointermove',e=>{const d=view.drag;if(!d)return;const pt=editAt(e),dt=snap(pt.t-d.start.t);
  if(d.mode==='move')d.next={t:Math.max(0,Math.min(length()-.0625,d.orig.t+dt)),p:D.trackMap[pt.id].drum?d.orig.p:Math.max(12,Math.min(119,d.orig.p+pt.p-d.start.p))};
  else d.next={d:Math.max(view.grid/2,Math.min(length()-d.orig.t,d.orig.d+dt))};
  d.moved=Object.entries(d.next).some(([k,v])=>v!==d.orig[k]);drawRoll(S.state);});
 const end=()=>{const d=view.drag;view.drag=null;if(d?.moved)commitNotes(S.selected,c=>{const n=c.notes.find(x=>x.id===d.id);if(n)Object.assign(n,d.next);});};
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',()=>{view.drag=null;drawRoll(S.state);});
 canvas.addEventListener('dblclick',e=>{if(!editing())return;const hit=hitNote(editAt(e));if(hit)deleteNote(hit.n.id);});
}
function deleteNote(id){const track=S.selected;commitNotes(track,c=>{c.notes=c.notes.filter(n=>n.id!==id);});if(view.sel===id)view.sel=null;}
function selectedNote(){return view.sel?S.ops.notesForTrack(S.selected).find(n=>n.id===view.sel)||null:null;}
function renderNoteBar(s){
 let bar=$('createNoteBar');if(!bar){bar=el('div',{id:'createNoteBar',class:'create-notebar inset-panel create-studio-only'});document.querySelector('.create-roll').before(bar);}
 bar.replaceChildren();const blocked=editBlocked(s),note=editing()?selectedNote():null;if(note===null&&view.sel&&editing())view.sel=null;
 const toggle=el('button',{type:'button',class:'compact-button'+(view.edit?' active':''),'aria-pressed':String(view.edit),disabled:blocked,onclick:()=>{view.edit=!view.edit;view.sel=null;view.editRange=null;render();}},view.edit?ui('Editing notes','Editando notas'):ui('Edit notes','Editar notas'));
 bar.append(el('span',{class:'module-label',text:ui('Notes · ','Notas · ')+trackName(S.selected)}),toggle);
 if(blocked){bar.append(el('span',{class:'create-note',text:ui('Note editing works on a looping phrase. Set Form to Loop and play the phrase to edit.','Para editar notas, elegí la forma Bucle y reproducí la frase.')}));return;}
 if(!view.edit){bar.append(el('span',{class:'create-note',text:ui('Select a track, then edit its written notes: click to add, drag to move, drag the right edge to lengthen, double-click or Delete to remove.','Elegí una pista. Hacé clic para agregar una nota, arrastrala para moverla o estirá el borde derecho. Hacé doble clic o usá Supr para borrarla.')}));return;}
 const grid=el('select',{'aria-label':ui('Grid','Grilla')});options(grid,[[.25,'1/64'],[.5,'1/32'],[1,'1/16'],[2,'1/8'],[4,'1/4']],view.grid);grid.addEventListener('change',()=>{view.grid=Number(grid.value);});
 bar.append(el('label',{class:'create-field'},el('span',{text:ui('Grid','Grilla')}),grid));
 if(note){const v=el('input',{type:'range',min:1,max:100,value:Math.round(note.v*100),'aria-label':ui('Note velocity','Intensidad de la nota')});v.addEventListener('change',()=>commitNotes(S.selected,c=>{const n=c.notes.find(x=>x.id===note.id);if(n)n.v=Number(v.value)/100;}));
  bar.append(el('label',{class:'create-slider create-notebar-vel'},el('span',{},ui('Velocity','Intensidad'),el('output',{text:Math.round(note.v*100)})),v),
   el('button',{type:'button',class:'compact-button','aria-pressed':String(note.anchor),title:ui('Anchored notes survive transformations','Las transformaciones conservan las notas fijas'),onclick:()=>commitNotes(S.selected,c=>{const n=c.notes.find(x=>x.id===note.id);if(n)n.anchor=!n.anchor;})},note.anchor?ui('Anchored','Fija'):ui('Anchor','Fijar')),
   el('button',{type:'button',class:'compact-button',onclick:()=>deleteNote(note.id)},ui('Delete','Borrar')));}
 const kinds=[['pitches',ui('Vary pitches','Variar alturas')],['rhythm',ui('Vary rhythm','Variar ritmo')],['articulation',ui('Vary articulation','Variar articulación')],['invert',ui('Invert','Invertir')],['reverse',ui('Reverse','Retrogradar')],['answer',ui('Answer','Respuesta')],['transition',ui('Transition','Transición')],['quantize',ui('Quantize','Cuantizar')],['humanize',ui('Humanize','Humanizar')]];
 const tx=el('select',{'aria-label':ui('Transform','Transformar')});options(tx,[['',ui('Transform…','Transformar…')],...kinds],'');tx.addEventListener('change',()=>{if(!tx.value)return;S.select(S.selected);S.ops.transform(tx.value,{selection:false});view.sel=null;});
 bar.append(tx);
}

// ── Studio panels ─────────────────────────────────────────────────────────────
function slider({label,value,min,max,step=1,format=v=>String(Math.round(v)),input,commit}){
 const out=el('output',{text:format(value)}),range=el('input',{type:'range',min,max,step,value,'aria-label':label});
 range.addEventListener('input',()=>{out.textContent=format(Number(range.value));input(Number(range.value));});
 range.addEventListener('change',()=>commit?commit(Number(range.value)):S.commitLive());
 return el('label',{class:'create-slider'},el('span',{},label,out),range);
}
function select({label,rows,value,change}){const s=el('select',{'aria-label':label});options(s,rows,value);s.addEventListener('change',()=>change(s.value));return el('label',{class:'create-field'},el('span',{text:label}),s);}
function group(title,...controls){return el('section',{class:'create-group'},el('h3',{text:title}),el('div',{class:'create-group-body'},...controls));}
const liveTrack=(id,key,scale=1)=>v=>S.live(st=>{st.tracks.find(t=>t.id===id)[key]=v*scale;});
const liveMaster=key=>v=>S.live(st=>{st.master[key]=v;});

function renderInspector(s){
 const root=$('createInspector'),tr=s.tracks.find(t=>t.id===S.selected)||s.tracks[0],def=D.trackMap[tr.id],drum=def.drum;
 root.replaceChildren(el('div',{class:'create-panel-head'},el('span',{class:'module-label',text:'Inspector'}),el('strong',{text:trackName(tr.id)})));
 const patterns=D.patternDefs[drum?'drum':tr.id];
 root.append(group(ui('Sound','Sonido'),
  select({label:'Timbre',rows:def.voices.filter((v,i,a)=>a.indexOf(v)===i).map(v=>[v,soundName(v)]),value:tr.sound,change:v=>S.setTrack(tr.id,{sound:v})}),
  select({label:ui('Pattern','Patrón'),rows:Object.keys(patterns).map(k=>[k,L.labels.patterns[drum?'drum':tr.id]?.[k]??patterns[k]]),value:tr.pattern,change:v=>S.setTrack(tr.id,{pattern:v},{regenerate:true})}),
  drum?null:select({label:ui('Octave','Octava'),rows:[[-2,'−2'],[-1,'−1'],[0,'0'],[1,'+1'],[2,'+2']],value:tr.octave,change:v=>S.setTrack(tr.id,{octave:Number(v)})}),
  slider({label:ui('Density','Densidad'),value:tr.density,min:0,max:100,input:liveTrack(tr.id,'density'),commit:v=>{S.commitLive();S.setTrack(tr.id,{density:v},{regenerate:true});}}),
  slider({label:ui('Tone','Tono'),value:tr.tone,min:0,max:100,input:liveTrack(tr.id,'tone')}),slider({label:ui('Decay','Caída'),value:tr.decay,min:0,max:100,input:liveTrack(tr.id,'decay')}),
  slider({label:ui('Texture','Textura'),value:tr.texture,min:0,max:100,input:liveTrack(tr.id,'texture')}),slider({label:ui('Attack','Ataque'),value:tr.attack,min:0,max:100,input:liveTrack(tr.id,'attack')}),
  slider({label:ui('Tune','Afinación'),value:tr.tune,min:-12,max:12,step:.1,format:v=>v.toFixed(1)+' st',input:liveTrack(tr.id,'tune')}),
  drum&&tr.pattern==='euclid'?slider({label:ui('Pulses','Pulsos'),value:tr.pulses,min:0,max:16,input:()=>{},commit:v=>S.setTrack(tr.id,{pulses:v},{regenerate:true})}):null,
  el('div',{class:'create-row'},el('button',{type:'button',class:'compact-button',onclick:guard(()=>P.preview(tr.id))},ui('Audition','Escuchar')),el('button',{type:'button',class:'compact-button',onclick:()=>S.regenerateTrack(tr.id)},ui('New pattern','Otro patrón')),el('button',{type:'button',class:'compact-button',onclick:()=>S.clearTrack(tr.id)},ui('Clear','Limpiar')))));
 root.append(group(ui('Mix','Mezcla'),
  slider({label:ui('Volume','Volumen'),value:Math.round(tr.volume*100),min:0,max:125,format:v=>v+'%',input:liveTrack(tr.id,'volume',.01)}),
  slider({label:ui('Pan','Paneo'),value:Math.round(tr.pan*100),min:-100,max:100,format:v=>v?(v<0?'L':'R')+Math.abs(v):'C',input:liveTrack(tr.id,'pan',.01)}),
  slider({label:ui('Reverb send','Envío a reverb'),value:Math.round(tr.send*100),min:0,max:100,format:v=>v+'%',input:liveTrack(tr.id,'send',.01)}),
  slider({label:ui('Delay send','Envío a delay'),value:Math.round(tr.delay*100),min:0,max:100,format:v=>v+'%',input:liveTrack(tr.id,'delay',.01)})));
 root.append(group('Color',
  slider({label:'Drive',value:tr.drive,min:0,max:70,input:liveTrack(tr.id,'drive')}),slider({label:ui('High-pass','Pasaaltos'),value:tr.highpass,min:20,max:2000,step:5,format:v=>v+' Hz',input:liveTrack(tr.id,'highpass')}),
  slider({label:ui('Low EQ','EQ graves'),value:tr.lowEQ,min:-12,max:12,step:.5,format:v=>v+' dB',input:liveTrack(tr.id,'lowEQ')}),slider({label:ui('High EQ','EQ agudos'),value:tr.highEQ,min:-12,max:12,step:.5,format:v=>v+' dB',input:liveTrack(tr.id,'highEQ')}),
  slider({label:ui('Resonance','Resonancia'),value:tr.resonance,min:0,max:65,input:liveTrack(tr.id,'resonance')}),slider({label:'Chorus',value:tr.chorus,min:0,max:80,input:liveTrack(tr.id,'chorus')}),
  slider({label:'Phaser',value:tr.phaser,min:0,max:75,input:liveTrack(tr.id,'phaser')}),slider({label:ui('Tremolo','Trémolo'),value:tr.tremolo,min:0,max:85,input:liveTrack(tr.id,'tremolo')}),
  slider({label:ui('Auto-pan','Paneo auto.'),value:tr.autoPan,min:0,max:80,input:liveTrack(tr.id,'autoPan')}),slider({label:ui('Stereo spread','Apertura estéreo'),value:tr.spread,min:0,max:85,input:liveTrack(tr.id,'spread')})));
 if(!drum)root.append(performanceGroup(tr));
}
function performanceGroup(tr){
 const p=tr.performance,mode=p.mode==='legacy'?(tr.arp.enabled?'arp':'original'):p.mode,a=tr.arp;
 const tplRows=(lib)=>Object.values(lib).map(t=>[t.id,(L.labels.templateGroups[t.group]||t.group)+' · '+t.name]);
 const body=[select({label:ui('Mode','Modo'),rows:Object.entries(L.labels.performanceModes),value:mode,change:v=>{S.select(tr.id);S.ops.setPerformanceMode(v);}})];
 if(mode==='arp'||mode==='hybrid')body.push(select({label:ui('Arpeggio','Arpegio'),rows:[['classic',ui('Classic arpeggiator','Arpegiador clásico')],...tplRows(D.arpLibrary)],value:p.arpPreset,change:v=>{S.select(tr.id);if(v==='classic')S.setTrack(tr.id,{performance:{...p,arpPreset:'classic'}});else S.ops.applyPerformanceTemplate('arp',v);}}),
  select({label:ui('Direction','Dirección'),rows:Object.keys(D.arpModes).map(k=>[k,L.name('arpModes',k)]),value:a.mode,change:v=>S.setTrack(tr.id,{arp:{...a,mode:v}})}),
  select({label:ui('Rate','Velocidad'),rows:Object.keys(D.arpRates).map(k=>[k,L.name('arpRates',k)]),value:a.rate,change:v=>S.setTrack(tr.id,{arp:{...a,rate:v}})}),
  slider({label:ui('Octaves','Octavas'),value:a.octaves,min:1,max:4,input:()=>{},commit:v=>S.setTrack(tr.id,{arp:{...a,octaves:v}})}),
  slider({label:'Gate',value:a.gate,min:10,max:140,format:v=>v+'%',input:v=>S.live(st=>{st.tracks.find(t=>t.id===tr.id).arp.gate=v;})}),
  slider({label:ui('Probability','Probabilidad'),value:a.probability,min:10,max:100,format:v=>v+'%',input:v=>S.live(st=>{st.tracks.find(t=>t.id===tr.id).arp.probability=v;})}),
  slider({label:ui('Ratchet','Repetición'),value:a.ratchet,min:1,max:3,input:()=>{},commit:v=>S.setTrack(tr.id,{arp:{...a,ratchet:v}})}));
 if(mode==='chop'||mode==='hybrid')body.push(select({label:ui('Chop','Cortes'),rows:tplRows(D.chopLibrary),value:p.chopPreset,change:v=>{S.select(tr.id);S.ops.applyPerformanceTemplate('chop',v);}}),
  select({label:ui('Source','Fuente'),rows:[['chord',ui('Current chord','Acorde actual')],['notes',ui('Written notes','Notas escritas')]],value:p.source,change:v=>S.setTrack(tr.id,{performance:{...p,source:v},arp:{...a,source:v==='notes'?'pattern':'chord'}})}));
 if(mode!=='original')body.push(el('div',{class:'create-row'},el('button',{type:'button',class:'compact-button',title:ui('Turn the interpretation into editable notes; the source clip is kept','Convertí la interpretación en notas editables y conservá el clip original'),onclick:()=>{S.select(tr.id);S.ops.bake(tr.id);}},ui('Bake to notes','Pasar a notas'))));
 return group(ui('Performance','Interpretación'),...body);
}
function renderShape(s){
 const root=$('createShape');root.replaceChildren();const st=s.studio||{};
 root.append(group(ui('Composition','Composición'),
  slider({label:ui('Density','Densidad'),value:s.density,min:0,max:100,input:()=>{},commit:v=>S.setGeneration('density',v)}),slider({label:ui('Complexity','Complejidad'),value:s.complexity,min:0,max:100,input:()=>{},commit:v=>S.setGeneration('complexity',v)}),
  slider({label:ui('Phrase variation','Variación de frase'),value:s.variation,min:0,max:100,input:()=>{},commit:v=>S.setGeneration('variation',v)}),slider({label:ui('Humanize','Humanizar'),value:s.human,min:0,max:100,input:v=>S.live(x=>{x.human=v;})}),
  slider({label:'Swing',value:s.swing,min:0,max:65,input:v=>S.live(x=>{x.swing=v;})}),
  select({label:ui('Voicing','Disposición'),rows:Object.entries(L.labels.voicings),value:s.voicing,change:v=>S.setHarmony('voicing',v)}),
  select({label:ui('Bars','Compases'),rows:[1,2,3,4,6,8,12,16,24,32,48,64].filter(b=>b>=s.degrees.length).map(b=>[b,b+ui(' bars',' compases')]),value:s.bars,change:v=>S.setHarmony('bars',v)}),
  select({label:ui('Form','Forma'),rows:Object.entries(L.labels.structures),value:s.structure,change:v=>S.setHarmony('structure',v)}),
  el('div',{class:'create-row'},el('input',{class:'create-seed',value:s.seed,maxlength:64,'aria-label':ui('Seed','Semilla'),onchange:e=>S.setSeed(e.target.value)}),el('button',{type:'button',class:'compact-button',onclick:()=>S.newSeed()},ui('New seed','Otra semilla')),el('button',{type:'button',class:'compact-button',title:ui('Recompose unlocked tracks with the next variation','Recomponer las pistas libres con la siguiente variación'),onclick:()=>S.mutate()},ui('Mutate','Mutar')))));
 const m=s.master;
 root.append(group(ui('Master','Máster'),
  slider({label:'Reverb',value:m.reverb,min:0,max:80,input:liveMaster('reverb')}),select({label:ui('Space','Espacio'),rows:Object.entries(L.labels.reverbKinds),value:m.reverbKind,change:v=>S.setMaster({reverbKind:v})}),
  slider({label:'Delay',value:m.delay,min:0,max:70,input:liveMaster('delay')}),slider({label:ui('Feedback','Realimentación'),value:m.feedback,min:0,max:65,input:liveMaster('feedback')}),
  slider({label:ui('Kick ducking','Atenuación por bombo'),value:m.duck,min:0,max:80,input:liveMaster('duck')}),slider({label:ui('Low-pass','Pasabajos'),value:m.cutoff,min:500,max:20000,step:100,format:v=>(v/1000).toFixed(1)+' kHz',input:liveMaster('cutoff')}),
  slider({label:ui('Glue','Cohesión'),value:m.glue,min:0,max:80,input:liveMaster('glue')}),slider({label:ui('Drum drive','Saturación de batería'),value:m.drumDrive,min:0,max:70,input:liveMaster('drumDrive')}),slider({label:ui('Drum crush','Distorsión de batería'),value:m.drumCrush,min:0,max:80,input:liveMaster('drumCrush')}),
  select({label:ui('Engine','Motor'),rows:[['studio',ui('Studio synthesis','Síntesis de Estudio')],['legacy',ui('Legacy synthesis','Síntesis clásica')]],value:s.sound8?.engine||'legacy',change:v=>S.ops.changeSound({engine:v})}),
  slider({label:ui('Finish amount','Nivel de acabado'),value:s.sound8?.amount??65,min:0,max:100,input:()=>{},commit:v=>S.ops.changeSound({amount:v})})));
 const macros=st.macros||{};
 root.append(group('Macros',...Object.keys(L.labels.macros).map(k=>slider({label:L.name('macros',k),value:macros[k]??0,min:0,max:100,input:v=>S.live(x=>{x.studio.macros[k]=v;})}))));
 root.append(gameGroup(s));
 root.append(songGroup(s));
 root.append(automationGroup(s));
}
// ── Song sections ────────────────────────────────────────────────────────────
function songGroup(s){
 const st=s.studio||{},sections=st.sections||[],song=st.playMode==='song';
 if(!sections.length)return el('section',{class:'create-group create-group-wide'},el('h3',{text:ui('Song','Tema')}),el('div',{class:'create-group-body'},
  el('p',{class:'create-note',text:ui('Build an intro, themes, a break and an ending from this phrase. Each section gets independent material you can edit.','Armá una intro, temas, una pausa y un cierre a partir de esta frase. Podés editar cada parte por separado.')}),
  el('div',{class:'create-row'},el('button',{type:'button',class:'compact-button',onclick:()=>S.ops.structureSong()},ui('Build song','Armar tema')),el('button',{type:'button',class:'compact-button',onclick:()=>S.ops.addSection('copy')},ui('Add a section','Agregar una sección')))));
 const rows=sections.map(sec=>{const selected=sec.id===st.selectedSection;
  const name=el('input',{class:'create-seed',value:L.songName(sec.name),maxlength:70,'aria-label':ui('Section name','Nombre de sección'),onchange:e=>S.ops.updateSection(sec.id,{name:e.target.value})});
  const bars=el('select',{'aria-label':ui('Section bars','Compases por sección')});options(bars,[1,2,3,4,6,8,12,16,24,32,48,64].filter(b=>b>=sec.frame.degrees.length).map(b=>[b,b+ui(' bars',' compases')]),sec.bars);bars.addEventListener('change',()=>S.ops.updateSection(sec.id,{bars:Number(bars.value)}));
  const repeat=el('select',{'aria-label':ui('Section repeats','Repeticiones')});options(repeat,[1,2,3,4,5,6,7,8].map(n=>[n,'×'+n]),sec.repeat||1);repeat.addEventListener('change',()=>S.ops.updateSection(sec.id,{repeat:Number(repeat.value)}));
  return el('div',{class:'create-section'+(selected?' selected':''),dataset:{section:sec.id}},
   el('button',{type:'button',class:'compact-button'+(selected?' active':''),'aria-pressed':String(selected),title:ui('Edit this section','Editar esta sección'),onclick:()=>{S.ops.selectSection(sec.id);view.rollKey='';}},selected?'Editing':ui('Edit','Editar')),
   name,bars,repeat,el('button',{type:'button',class:'create-flag',title:ui('Remove section','Quitar sección'),'aria-label':ui('Remove ','Quitar ')+L.songName(sec.name),disabled:sections.length<2,onclick:()=>S.ops.removeSection(sec.id)},'×'));});
 const add=el('select',{'aria-label':ui('Add section','Agregar sección')});options(add,[['',ui('Add after the edited section…','Agregar después de esta sección…')],['copy',ui('Copy','Copiar')],['develop',ui('Development','Desarrollo')],['contrast',ui('Contrast (theme B)','Contraste (tema B)')],['reduce',ui('Break','Pausa')],['intro','Intro'],['close',ui('Ending','Cierre')]],'');add.addEventListener('change',()=>{if(add.value)S.ops.addSection(add.value);});
 const total=sections.reduce((n,x)=>n+x.bars*(x.repeat||1),0);
 return el('section',{class:'create-group create-group-wide'},el('h3',{text:ui('Song','Tema')}),el('div',{class:'create-group-body'},
  el('p',{class:'create-note',text:document.documentElement.lang==="es"?`${sections.length} secciones · ${total} compases · ${song?"tema completo":"sección en bucle"}.`:`${sections.length} sections · ${total} bars · ${song?'playing the whole song':'playing the edited section as a loop'}.`}),
  ...rows,el('div',{class:'create-row'},add,el('button',{type:'button',class:'compact-button','aria-pressed':String(song),onclick:()=>S.ops.setSongMode(song?'phrase':'song')},song?ui('Play section only','Reproducir esta sección'):ui('Play whole song','Reproducir todo el tema')))));
}
// ── Automation lanes ─────────────────────────────────────────────────────────
// Points are normalized 0..1 over the song in sixteenths; Read lanes drive the audio clock.
function automationLabel(target){const [id,key]=target.split('.');if(id==='macro')return 'Macro · '+L.name('macros',key);if(id==='master')return ui('Master · ','Máster · ')+L.name('automationParams',key,key);return trackName(id)+' · '+L.name('automationParams',key,key);}
function automationGroup(s){
 const st=s.studio||{},lanes=st.automation||[],targets=S.ops.automationTargets();
 if(!lanes.some(l=>l.target===view.lane))view.lane=lanes[0]?.target||null;
 const lane=lanes.find(l=>l.target===view.lane);
 const pick=el('select',{'aria-label':ui('Automation target','Destino de automatización')});options(pick,[['','Automate a parameter…'],...Object.keys(targets).map(k=>[k,(lanes.some(l=>l.target===k)?'● ':'')+automationLabel(k)])],view.lane||'');
 pick.addEventListener('change',()=>{if(!pick.value)return;view.lane=pick.value;if(!lanes.some(l=>l.target===pick.value))S.commit(()=>{S.ops.ensureLane(pick.value);});else render();});
 const body=[el('div',{class:'create-row'},pick)];
 if(lane){const index=lanes.indexOf(lane);
  body.push(el('div',{class:'create-row'},
   el('button',{type:'button',class:'compact-button'+(lane.enabled?' active':''),'aria-pressed':String(lane.enabled),onclick:()=>S.edit(x=>{x.studio.automation[index].enabled=!lane.enabled;})},lane.enabled?ui('Read: on','Lectura activa'):ui('Read: off','Lectura inactiva')),
   select({label:ui('Shape','Forma'),rows:[['linear',ui('Ramps','Rampas')],['step',ui('Steps','Pasos')]],value:lane.shape,change:v=>S.edit(x=>{x.studio.automation[index].shape=v;})}),
   el('button',{type:'button',class:'compact-button',onclick:()=>S.edit(x=>{x.studio.automation.splice(index,1);})},ui('Delete lane','Borrar línea'))),
   el('canvas',{class:'create-lane',id:'createLane','aria-label':ui('Automation curve for ','Curva de automatización de ')+automationLabel(lane.target)}),
   el('p',{class:'create-note',text:ui('Click to add a point, drag to move it, double-click to remove it.','Hacé clic para agregar un punto, arrastralo para moverlo o hacé doble clic para borrarlo.')}));
  requestAnimationFrame(()=>bindLane(index));}
 return el('section',{class:'create-group create-group-wide'},el('h3',{text:ui('Automation','Automatización')}),el('div',{class:'create-group-body'},...body));
}
function drawLane(canvas,lane,len){const {ctx,w,h}=sizeCanvas(canvas);ctx.clearRect(0,0,w,h);ctx.fillStyle='#080808';ctx.fillRect(0,0,w,h);
 for(let t=0;t<=len;t+=16){ctx.fillStyle=t%64===0?'#333':'#1b1b1b';ctx.fillRect(Math.round(t/len*w),0,1,h);}
 const pts=lane.points;ctx.strokeStyle=lane.enabled?'#78ece9':'#555';ctx.lineWidth=2;ctx.beginPath();
 if(!pts.length){ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);}else{ctx.moveTo(0,(1-pts[0].v)*h);pts.forEach((p,i)=>{const x=p.t/len*w,y=(1-p.v)*h;if(lane.shape==='step'&&i)ctx.lineTo(x,(1-pts[i-1].v)*h);ctx.lineTo(x,y);});ctx.lineTo(w,(1-pts.at(-1).v)*h);}
 ctx.stroke();ctx.fillStyle='#fff';for(const p of pts){ctx.beginPath();ctx.arc(p.t/len*w,(1-p.v)*h,4,0,Math.PI*2);ctx.fill();}}
function bindLane(index){const canvas=$('createLane');if(!canvas)return;const len=()=>E.totalBars(S.state)*16,lane=()=>S.state.studio.automation[index];drawLane(canvas,lane(),len());
 const at=e=>{const r=canvas.getBoundingClientRect();return{t:Math.max(0,Math.min(len()-.001,(e.clientX-r.left)/r.width*len())),v:Math.max(0,Math.min(1,1-(e.clientY-r.top)/r.height)),x:e.clientX-r.left,y:e.clientY-r.top,w:r.width,h:r.height};};
 const hit=pt=>lane().points.findIndex(p=>Math.abs(p.t/len()*pt.w-pt.x)<7&&Math.abs((1-p.v)*pt.h-pt.y)<7);
 let drag=null;
 canvas.addEventListener('pointerdown',e=>{const pt=at(e),i=hit(pt);if(i>=0){drag=i;canvas.setPointerCapture(e.pointerId);S.live(()=>{});return;}S.commit(x=>{const l=x.studio.automation[index];l.points.push({t:Math.round(pt.t*4)/4,v:Math.round(pt.v*1000)/1000});l.points.sort((a,b)=>a.t-b.t);});});
 canvas.addEventListener('pointermove',e=>{if(drag===null)return;const pt=at(e);S.live(x=>{const l=x.studio.automation[index],p=l.points[drag];p.t=Math.round(pt.t*4)/4;p.v=Math.round(pt.v*1000)/1000;});drawLane(canvas,lane(),len());});
 canvas.addEventListener('pointerup',()=>{if(drag===null)return;drag=null;S.state.studio.automation[index].points.sort((a,b)=>a.t-b.t);S.commitLive();});
 canvas.addEventListener('dblclick',e=>{const i=hit(at(e));if(i>=0)S.commit(x=>{x.studio.automation[index].points.splice(i,1);});});}

// ── Game music ──────────────────────────────────────────────────────────────
// States keep every note and change track levels and macros. While playing, a switch
// waits for the next beat, bar or phrase line, exactly like the exported runtime.
function gameChips(){for(const b of document.querySelectorAll('[data-game-state]')){const id=b.dataset.gameState||null,dir=E.director;b.classList.toggle('active',dir.active===id&&!dir.pending);b.classList.toggle('pending',dir.pending?.id===id);b.setAttribute('aria-pressed',String(dir.active===id));}}
E.director.onChange=()=>gameChips();
function gameGroup(s){
 const game=s.gmc?.game;
 if(!game)return el('section',{class:'create-group create-group-wide'},el('h3',{text:ui('Game music','Música para juegos')}),el('div',{class:'create-group-body'},
  el('p',{class:'create-note',text:ui('Turn this song into adaptive game music. States such as Explore, Tension, Combat and Calm keep every note and change track levels and the energy, tension, space and movement macros. While playing, a switch waits for the next bar.','Convertí el tema en música adaptativa. Los estados del juego conservan las notas y cambian los niveles y las macros de energía, tensión, espacio y movimiento. Durante la reproducción, el cambio espera al próximo compás.')}),
  el('div',{class:'create-row'},el('button',{type:'button',class:'compact-button',onclick:()=>{S.edit(st=>{st.gmc={game:E.game.defaults()};});view.gameEdit='explore';}},ui('Add game states','Agregar estados del juego')))));
 if(!game.states.some(x=>x.id===view.gameEdit))view.gameEdit=game.states[0].id;
 const index=game.states.findIndex(x=>x.id===view.gameEdit),st=game.states[index];
 const chips=el('div',{class:'create-game-chips',role:'group','aria-label':ui('Audition a game state','Escuchar un estado del juego')},
  el('button',{type:'button',class:'create-chip',dataset:{gameState:''},onclick:()=>E.director.set(null)},ui('Song','Tema')),
  ...game.states.map(x=>el('button',{type:'button',class:'create-chip',dataset:{gameState:x.id},onclick:()=>{E.director.set(x.id);view.gameEdit=x.id;renderShape(S.state);}},x.name)));
 const liveState=(fn)=>v=>S.live(t=>fn(t.gmc.game.states[index],v));
 const levels=D.trackDefs.map(t=>slider({label:trackName(t.id),value:Math.round((st.levels[t.id]??1)*100),min:0,max:150,format:v=>v+'%',input:liveState((x,v)=>{x.levels[t.id]=v/100;})}));
 const macros=Object.keys(L.labels.macros).map(k=>slider({label:L.name('macros',k),value:st.macros[k],min:0,max:100,input:liveState((x,v)=>{x.macros[k]=v;})}));
 const name=el('input',{class:'create-seed',value:st.name,maxlength:40,'aria-label':ui('State name','Nombre del estado'),onchange:e=>{const v=e.target.value.trim();if(v)S.edit(t=>{t.gmc.game.states[index].name=v;});}});
 const quantize=select({label:ui('Switch on','Cambiar en'),rows:[['beat',ui('Next beat','Próximo pulso')],['bar',ui('Next bar','Próximo compás')],['phrase',ui('Next phrase','Próxima frase')]],value:game.transition.quantize,change:v=>S.edit(t=>{t.gmc.game.transition.quantize=v;})});
 const add=el('button',{type:'button',class:'compact-button',disabled:game.states.length>=8,onclick:()=>{let n=game.states.length+1,id;do id='state_'+n++;while(game.states.some(x=>x.id===id));S.edit(t=>{t.gmc.game.states.push({id,name:'State '+(n-1),levels:{...st.levels},macros:{...st.macros}});});view.gameEdit=id;}},ui('Add state','Agregar estado'));
 const remove=el('button',{type:'button',class:'compact-button',disabled:game.states.length<=1,onclick:()=>{if(E.director.active===st.id)E.director.set(null);S.edit(t=>{t.gmc.game.states.splice(index,1);});}},ui('Remove state','Quitar estado'));
 const exportBtn=el('button',{type:'button',class:'compact-button',onclick:guard(exportGame)},ui('Export game package','Exportar paquete de juego'));
 const body=el('div',{class:'create-group-body'},chips,
  el('div',{class:'create-game-edit'},
   el('div',{class:'create-game-col'},el('h4',{text:ui('Track levels · ','Niveles de pista · ')+st.name}),...levels),
   el('div',{class:'create-game-col'},el('h4',{text:'Macros'}),...macros,el('label',{class:'create-field'},el('span',{text:ui('Name','Nombre')}),name),quantize,el('div',{class:'create-row'},add,remove),el('div',{class:'create-row'},exportBtn))));
 const section=el('section',{class:'create-group create-group-wide'},el('h3',{text:ui('Game music','Música para juegos')}),body);
 requestAnimationFrame(gameChips);return section;
}
async function exportGame(){
 if(view.busy)return;view.busy=true;
 try{P.pause();const s=JSON.parse(JSON.stringify(S.state)),{files,manifest}=await E.game.renderPackage(s,{onProgress:t=>notice(t)});
  files.push({name:'gmc-music-director.js',blob:new Blob([window.GMCMusicDirector.source],{type:'text/javascript'})});
  files.push({name:'README.txt',blob:new Blob([`GMC game music · ${manifest.title}\n\n${manifest.states.length} states, ${manifest.bpm} BPM, ${manifest.bars} bars, ${manifest.loopSeconds.toFixed(3)} s per loop.\nEvery loop in states/ has the same length and phase. Start them together and crossfade gains on the ${manifest.transition.quantize} line.\n\nWeb:\n  <script src="gmc-music-director.js"></script>\n  const director = new GMCMusicDirector({ baseUrl: './' });\n  await director.load();\n  director.start('${manifest.initialState}');   // after a user gesture\n  director.setState('${manifest.states.at(-1).id}');\n\nOther engines (Godot, Unity, FMOD): play all loops in sync on separate buses at the same start time and change bus volumes on the next ${manifest.transition.quantize} (bar = ${(240/manifest.bpm).toFixed(3)} s).\nproject.json reopens the song in Composer Studio Create.\n`],{type:'text/plain'})});
  download(await E.zip(files),fileBase()+'_game.zip');notice(ui('Game package exported: ','Paquete exportado con ')+manifest.states.length+ui(' state loops, manifest and runtime.',' bucles de estado, manifiesto y entorno de ejecución.'));}
 finally{view.busy=false;}
}

// ── Export and bridge ─────────────────────────────────────────────────────────
async function exportWav(){
 if(view.busy)return;view.busy=true;notice(ui('Rendering WAV with the current mix…','Generando WAV con la mezcla actual…'));
 try{P.pause();const wav=await E.renderWav(JSON.parse(JSON.stringify(S.state)),{loops:1,tail:'tail',sampleRate:44100});download(wav.blob,fileBase()+'.wav');notice(ui('WAV exported · ','WAV exportado · ')+fmtTime(wav.seconds)+' · peak '+(wav.peak>0?(20*Math.log10(wav.peak)).toFixed(1):'−∞')+' dBFS.');}
 finally{view.busy=false;}
}
async function exportStems(){
 if(view.busy)return;view.busy=true;
 try{P.pause();const zip=await E.createSession(JSON.parse(JSON.stringify(S.state)),{mode:'wet',sampleRate:44100,onProgress:t=>notice(t)});download(zip.blob,fileBase()+'_stems.zip');notice(ui('Stems exported with a master reference and manifest.','Pistas exportadas con máster de referencia y manifiesto.'));}
 finally{view.busy=false;}
}
async function openInStudio(){
 const bridge=window.GMCStudioBridge;if(!bridge||!window.GMCNativeBridge)throw new Error(ui('The Studio view is still loading.','El estudio todavía está cargando.'));
 P.pause();const s=S.state,cats=bridge.categories(),category=cats.find(c=>c.id===L.labels.genreCategory[s.genre])||cats[0];
 const native=window.GMCNativeBridge.toNative(E,s,{instruments:window.STUDIO_INSTRUMENTS,category,id:('create_'+s.seed+'_'+Date.now().toString(36)).toLowerCase().replace(/[^a-z0-9_]/g,'_'),title:(L.songName(s.session?.name)||presetName(s.preset))+' · '+s.seed,labels:tr=>trackName(tr.id)+' · '+soundName(tr.sound)});
 await bridge.addScore(native);bridge.notice(ui('Opened in Studio: the same notes now play through the sampled banks. Create keeps the original.','Abriste el tema en Estudio. Las mismas notas suenan con los bancos de muestras. El original queda en Crear.'));
}

// ── Public hooks for app.js ──────────────────────────────────────────────────
window.GMCCreate={
 show(){if(!view.ready){restore();buildStatic();view.ready=true;}view.rollKey='';render();},
 pause(){if(P.playing||P.starting){P.pause();syncTransport();}},
 // A Studio score keeps its notes and played timing; the engine replaces the sample banks.
 openNative(native){if(!view.ready){restore();buildStatic();view.ready=true;}P.stop();const project=window.GMCNativeBridge.fromNative(E,native,{seed:(native.id||'CATALOG').slice(0,64)});S.load(E.project(project));view.rollKey='';notice('“'+native.title+ui('” opened in Create: the same notes through the synthesis engine. Change timbres per track or undo to return.','” en Crear. Escuchá las mismas notas con el motor de síntesis. Cambiá los timbres por pista o usá Deshacer para volver.'));}
};
})();
