'use strict';
const people={theekshana:'Theekshana',ashinsha:'Ashinsha'};
const emptyState=()=>({version:1,counts:[...PLAN.counts],durations:[...PLAN.durations],ticks:{},clips:{},scores:{},notes:{},times:{},applied:false,extra:{}});
const records=['ticks','clips','scores','notes','times','extra'];
const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
const clone=x=>JSON.parse(JSON.stringify(x));
const activeSessions=new Map();
let session=null,cloudApi=null;
function cleanState(value){
 if(!importSafe(value))throw Error('format');
 let clean=emptyState();
 for(const name of Object.keys(clean))if(Object.hasOwn(value,name))clean[name]=value[name];
 for(const map of records){
  if(!clean[map]||typeof clean[map]!=='object'||Array.isArray(clean[map]))throw Error('format');
  for(const [k,v] of Object.entries(clean[map])){
   if(!/^[a-z0-9_-]{1,110}$/i.test(k)||['__proto__','constructor','prototype'].includes(k))throw Error('format');
   if(map==='extra'&&typeof v!=='string')throw Error('format');
  }
 }
 return clean;
}
// Merge distinct fields, keyed by day, recording, exercise or exam. Never copy an
// entire stale cache back over unrelated edits made by another device.
function mergeStudy(base,mine,theirs){
 const out=clone(theirs);
 for(const k of ['counts','durations','applied'])if(!same(base[k],mine[k]))out[k]=mine[k];
 for(const map of records){
  const keys=new Set([...Object.keys(base[map]),...Object.keys(mine[map])]);
  for(const key of keys){
   if(same(base[map][key],mine[map][key]))continue;
   if(Object.hasOwn(mine[map],key))out[map][key]=mine[map][key];else delete out[map][key]
  }
 }
 return out;
}
function cacheFor(id){
 let p=activeSessions.get(id);if(p)return p;
 p={id,key:'studybloom-v2-'+id,base:emptyState(),state:emptyState(),busy:false,dirty:false,writable:true,status:'Connecting',failed:false};
 try{let x=JSON.parse(localStorage.getItem(p.key));if(x){p.state=cleanState(x.state);p.base=cleanState(x.base);p.dirty=!same(p.state,p.base);p.replace=!!x.replace}}
 catch{p.writable=false}
 activeSessions.set(id,p);return p;
}
function cache(p){
 try{localStorage.setItem(p.key,JSON.stringify({state:p.state,base:p.base,replace:!!p.replace}));p.writable=true}catch{p.writable=false}
}
function status(p,label,fail=false){
 p.status=label;p.failed=fail;
 if(p!==session)return;
 const text=(!p.writable?'Cache off · ':'')+label;
 $('#save').textContent=text;
 $('#connection').innerHTML=ic(fail?'backup':(p.busy||p.dirty?'time':'ok'),16)+'<span>'+esc(text)+'</span>';
 $('#connection').classList.toggle('problem',fail);
 $('#connection').title=text;
}
function loadCloud(){return cloudApi||(cloudApi=import('./firebase/sync.js').catch(e=>{cloudApi=null;throw e}))}
function queueWrite(p,delay=450){
 clearTimeout(p.pending);p.pending=setTimeout(()=>syncProfile(p),delay);
}
function persist(){
 if(!session)return;
 const p=session;p.state=db;p.dirty=!!p.replace||!same(p.base,db);cache(p);canSave=p.writable;
 if(p.dirty||p.busy){status(p,'Saving…');queueWrite(p)}
 else if(p.connected)status(p,'Firestore synced');
}
function receive(p,value){
 const changed=!same(p.state,value);p.state=value;
 if(p!==session)return;
 db=value;
 if(changed){
  if(dialog.open||document.activeElement?.matches('textarea, input, select'))p.needsRender=true;
  else render();
 }
}
async function syncProfile(p=session){
 if(!p||p.busy)return;
 clearTimeout(p.pending);
 if(navigator.onLine===false){status(p,'Offline · local only',true);return}
 const mine=clone(p.state),base=clone(p.base),replace=p.replace,write=p.dirty||replace;
 p.busy=true;if(write||p.failed||!p.connected)status(p,write?'Saving…':'Connecting…');
 const wait=setTimeout(()=>status(p,'Waiting for Firestore',true),11000);
 let success=false;
 try{
  const api=await loadCloud();let remote;
  if(write){
   remote=await api.commit(p.id,s=>{
    if(s===null||replace)return mine;
    return mergeStudy(base,mine,cleanState(s));
   });
  }else{
   remote=await api.read(p.id);
   if(remote===null)remote=await api.commit(p.id,s=>s===null?mine:cleanState(s));
   else remote=cleanState(remote);
  }
  const latest=mergeStudy(mine,p.state,remote);
  p.base=clone(remote);
  if(replace&&p.replace===replace)p.replace=false;
  p.connected=true;p.dirty=!!p.replace||!same(latest,p.base);
  receive(p,latest);cache(p);success=true;
 }catch(e){
  p.connected=false;
  const label=e.code==='permission-denied'?'Rules blocked':e.message==='size'?'Backup required':e.message==='format'?'Check cloud data':'Local only';
  status(p,label,true);
 }finally{
  clearTimeout(wait);p.busy=false;
  if(success){status(p,p.dirty?'Saving…':'Firestore synced');if(p.dirty)queueWrite(p,100)}
  else if(p.dirty&&p===session)queueWrite(p,30000);
 }
}
function switchTo(id){
 if(!Object.hasOwn(people,id))return;
 const slNow=typeof getSLClock==='function'?getSLClock():null;
 session=cacheFor(id);db=session.state;w=slNow?slNow.realW:Math.floor(today/7);day=slNow?slNow.realD:today%7;filter='all';scope='all';
 resetTools();document.body.classList.remove('locked');
 $('#who').innerHTML='<span class="avatar '+id+'">'+people[id][0]+'</span><span>'+people[id]+'</span>'+ic('next',14);
 $('#who').setAttribute('aria-label',people[id]+' · Switch profile');
 session.needsRender=false;render();status(session,session.status,session.failed);syncProfile(session);scrollTo(0,0)
}
function signOut(){
 if(!session)return;
 if(session.dirty&&!session.busy)syncProfile(session);
 session=null;db=emptyState();dialog.close();dialog.innerHTML='';page.innerHTML='';$('#header').innerHTML='';$('#save').textContent='';$('#connection').innerHTML='';
 $('#notice').className='';$('#who').textContent='';resetTools();
 document.body.classList.add('locked');history.replaceState(null,'',location.pathname+location.search);scrollTo(0,0);$('#entry button').focus({preventScroll:true});
}
function accountPanel(){
 modal(people[session.id],'<div class="stack"><p class="tip">'+esc(session.status)+' · '+(session.writable?'මෙම උපාංගයෙත් සුරැකේ.':'මෙම උපාංගයේ save කරන්න බැහැ.')+'</p><p>නම තෝරලා ඇතුළුවෙන නිසා link එක තියෙන අයටත් මේ සටහන් බලන්න හා වෙනස් කරන්න පුළුවන්. පෞද්ගලික තොරතුරු දාන්න එපා.</p>'+btn('refresh',ic('backup')+'Sync now','border')+btn('profiles','Switch profile','primary')+'</div>')
}
document.addEventListener('focusout',()=>{
 const p=session;if(!p?.needsRender)return;
 setTimeout(()=>{if(session===p&&p.needsRender&&!dialog.open&&!document.activeElement?.matches('input,select,textarea'))render()},150)
});
window.addEventListener('online',()=>{for(const p of activeSessions.values())if(p===session||p.dirty)syncProfile(p)});
window.addEventListener('offline',()=>{if(session)status(session,'Offline · local only',true)});
window.addEventListener('pagehide',()=>{if(session?.dirty)syncProfile()});
document.addEventListener('visibilitychange',()=>{if(session&&(session.dirty||!document.hidden))syncProfile()});
setInterval(()=>{if(session&&!document.hidden&&!dialog.open)syncProfile()},60000);
