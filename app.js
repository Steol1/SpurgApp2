const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const DB_NAME='pozzettiDB'; const DB_VERSION=1; const STORE='interventions';
let db, currentJob=null, currentRows=[], draft=null, timerHandle=null, currentUser=null;
const USERS_KEY='spurgappUsersV12_2'; const SESSION_KEY='spurgappSessionV12_2';

const LOCAL_DEV = ['localhost','127.0.0.1'].includes(location.hostname);
async function cleanupDevPwaCache(){
  if(!LOCAL_DEV) return;
  if('serviceWorker' in navigator){
    const regs=await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r=>r.unregister()));
  }
  if('caches' in window){
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('pozzetti-')).map(k=>caches.delete(k)));
  }
}

const JOB_CATALOG_2026 = [
['ANNONE DI BRIANZA',606,null],['BARZAGO',175,null],["BARZANO'",null,null],['BOSISIO PARINI',300,null],['BULCIAGO',200,null],['CALCO',550,null],['CASATENOVO',null,1800],['CASSAGO BRIANZA',400,null],['CASTELLO DI BRIANZA',150,null],['CERNUSCO LOMBARDONE',800,null],['CESANA BRIANZA',490,null],['COLLE BRIANZA',300,null],['COSTA MASNAGA',1351,null],['CREMELLA',null,null],['DOLZAGO',200,null],['ELLO',150,null],['GALBIATE',1000,null],['GARBAGNATE MONASTERO',null,null],['GARLATE',500,null],['IMBERSAGO',null,null],['LASNIGO',null,null],['LA VALLETTA BRIANZA',900,null],['LOMAGNA',null,null],['MERATE',2500,null],['MISSAGLIA',700,null],['MOLTENO',null,null],['MONTEVECCHIA',null,null],['MONTICELLO BRIANZA',100,null],['NIBIONNO',null,null],['OGGIONO',1350,null],['OLGIATE MOLGORA',null,null],['OLGINATE',null,null],['OSNAGO',null,null],["PADERNO D'ADDA",null,null],['PESCATE',400,null],['PUSIANO',328,null],['ROBBIATE',565,null],['ROGENO',250,null],["SANTA MARIA HOE'",450,null],['SIRONE',400,null],['SIRTORI',300,null],['SUELLO',120,null],["TORRE DE' BUSI",null,null],['VALGREGHENTINO',null,null],['VERDERIO',400,null],["VIGANO'",570,null],['AIRUNO',150,null],['BRIVIO',300,null],['CALOLZIOCORTE',800,null],['CARENNO',100,null],['ERVE',null,null],['MONTE MARENZO',75,null],['VERCURAGO',null,null],['LECCO',null,null],['ABBADIA LARIANA',250,null],['BALLABIO',228,null],['BELLANO',250,null],['CIVATE',250,null],['COLICO',null,1000],['CREMENO',450,null],['MALGRATE',450,null],['MANDELLO',800,null],['MOGGIO',295,null],['PASTURO',150,null],['VALMADRERA',500,null],['VARENNA',50,null]
].map(([municipality,inSheet,outSheet])=>({municipality,inSheet,outSheet,target:inSheet??outSheet??null,jobClass:inSheet!=null?'POZZETTI 2026 - IN SCHEDA':outSheet!=null?'POZZETTI NON IN SCHEDA':'QUANTITÀ DA DEFINIRE'}));

const ACTIVE_JOB_CATALOG_2026 = JOB_CATALOG_2026.filter(j=>Number(j.target)>0);

// Modalità collaudo: tutti i profili vedono tutti i Comuni con quantità > 0.
// In produzione impostare a false per applicare le assegnazioni definite dall'ADMIN.
const TEST_ALL_MUNICIPALITIES = true;


function defaultUsers(){return [{id:'USR-ADMIN',fullName:'Stefano',username:'admin',password:'admin',role:'ADMIN',company:'Committente',team:'Direzione',municipalities:JOB_CATALOG_2026.map(j=>j.municipality),enabled:true,createdAt:nowIso()},{id:'USR-SUP-01',fullName:'Coordinatore Squadre',username:'supervisor',password:'supervisor',role:'SUPERVISOR',company:'Impresa Spurghi',team:'Coordinamento',municipalities:ACTIVE_JOB_CATALOG_2026.map(j=>j.municipality),enabled:true,createdAt:nowIso()},{id:'USR-OP-01',fullName:'Operatore Demo',username:'operatore',password:'operatore',role:'OPERATOR',company:'Impresa Spurghi',team:'Squadra 1',municipalities:ACTIVE_JOB_CATALOG_2026.map(j=>j.municipality),enabled:true,createdAt:nowIso()}]}
function getUsers(){try{const v=JSON.parse(localStorage.getItem(USERS_KEY)||'null');return Array.isArray(v)&&v.length?v:defaultUsers()}catch(_e){return defaultUsers()}}
function setUsers(users){localStorage.setItem(USERS_KEY,JSON.stringify(users))}
function ensureUsers(){if(!localStorage.getItem(USERS_KEY))setUsers(defaultUsers())}
function sessionUser(){const id=localStorage.getItem(SESSION_KEY);return getUsers().find(u=>u.id===id&&u.enabled)||null}
function canAdmin(){return currentUser?.role==='ADMIN'}
function userJobStorageKey(){return 'pozzettiCurrentJob:'+(currentUser?.id||'anonymous')}
function assignedMunicipalities(){if(!currentUser)return[];if(TEST_ALL_MUNICIPALITIES)return ACTIVE_JOB_CATALOG_2026.map(j=>j.municipality);if(currentUser.role==='ADMIN'||currentUser.role==='SUPERVISOR')return ACTIVE_JOB_CATALOG_2026.map(j=>j.municipality);return currentUser.municipalities||[]}
function updateUserChrome(){
  const userBtn=$('#userTopBtn'), adminBtn=$('#adminTopBtn');
  if(!currentUser){userBtn?.classList.add('hidden');adminBtn?.classList.add('hidden');return}
  userBtn.textContent=(currentUser.fullName||currentUser.username).split(' ')[0].toUpperCase()+' · ESCI';userBtn.classList.remove('hidden');
  adminBtn?.classList.toggle('hidden',!canAdmin());
  $('#outputBtn')?.classList.toggle('hidden',!canAdmin());
}
function logout(){localStorage.removeItem(SESSION_KEY);currentUser=null;currentJob=null;currentRows=[];updateUserChrome();show('loginView')}
function login(){const username=$('#loginUsername').value.trim().toLowerCase(),password=$('#loginPassword').value;const u=getUsers().find(x=>x.username.toLowerCase()===username&&x.password===password);if(!u){toast('Credenziali non valide.');return}if(!u.enabled){toast('Utenza disattivata.');return}currentUser=u;localStorage.setItem(SESSION_KEY,u.id);updateUserChrome();loadUserWorkspace()}
async function loadUserWorkspace(){
  setupJobCatalog();
  const saved=localStorage.getItem(userJobStorageKey());
  if(saved){try{const j=JSON.parse(saved);if(assignedMunicipalities().includes(j.municipality)||canAdmin()){currentJob=j;$('#jobName').value=j.jobName;$('#municipality').value=j.municipality;applyCatalogSelection(j.municipality,true);$('#targetCount').value=j.target;await refresh();show('dashboardView');return}}catch(_e){}}
  currentJob=null;applyCatalogSelection('');show('setupView')
}
function fillMunicipalitySelectForUser(){
  const sel=$('#municipality'), allowed=new Set(assignedMunicipalities());
  const rows=ACTIVE_JOB_CATALOG_2026.filter(j=>allowed.has(j.municipality));
  sel.innerHTML='<option value="">Seleziona Comune...</option>'+rows.map(j=>`<option value="${escapeHtml(j.municipality)}">${escapeHtml(j.municipality)}</option>`).join('');
  $('#jobCatalogMeta').textContent=TEST_ALL_MUNICIPALITIES?`${rows.length} Comuni disponibili · modalità TEST.`:(currentUser?.role==='OPERATOR'?`${rows.length} Comuni assegnati all'operatore.`:`${rows.length} Comuni disponibili.`);
}
function syncPendingCount(){return currentRows.filter(r=>(r.syncState||'PENDING')!=='SYNCED').length}
function renderSyncState(){if(!currentJob)return;const n=syncPendingCount();$('#syncCount').textContent=n;$('#syncHeadline').textContent=n?`${n} intervent${n===1?'o':'i'} da sincronizzare`:'Archivio locale allineato';$('#syncSub').textContent='Microsoft 365 non ancora collegato · dati conservati sul dispositivo';$('#operatorContext').innerHTML=`<strong>${escapeHtml(currentUser?.fullName||'')}</strong> · ${escapeHtml(({ADMIN:'ADMIN',SUPERVISOR:'SUPERVISORE',OPERATOR:'OPERATORE'}[currentUser?.role]||currentUser?.role||''))} ${currentUser?.team?'· '+escapeHtml(currentUser.team):''}`}
function adminResetForm(){$('#editUserId').value='';$('#adminFullName').value='';$('#adminUsername').value='';$('#adminPassword').value='';$('#adminRole').value='OPERATOR';$('#adminCompany').value='';$('#adminTeam').value='';$('#adminEnabled').checked=true;[...$('#adminMunicipalities').options].forEach(o=>o.selected=false)}
function populateAdminMunicipalities(){const sel=$('#adminMunicipalities');sel.innerHTML=ACTIVE_JOB_CATALOG_2026.map(j=>`<option value="${escapeHtml(j.municipality)}">${escapeHtml(j.municipality)} · ${Number(j.target).toLocaleString('it-IT')}</option>`).join('')}
function renderAdmin(){if(!canAdmin()){show('dashboardView');return}const users=getUsers();$('#adminUsersCount').textContent=users.length;$('#adminActiveCount').textContent=users.filter(u=>u.enabled).length;$('#adminPendingSync').textContent=syncPendingCount();$('#adminUserList').innerHTML=users.map(u=>`<div class="user-card"><div><h4>${escapeHtml(u.fullName||u.username)}</h4><p><span class="role-pill ${u.enabled?'':'off'}">${escapeHtml(({ADMIN:'ADMIN',SUPERVISOR:'SUPERVISORE',OPERATOR:'OPERATORE'}[u.role]||u.role))}</span>${u.enabled?'ATTIVO':'DISATTIVATO'}<br>@${escapeHtml(u.username)} · ${escapeHtml(u.company||'—')} ${u.team?'· '+escapeHtml(u.team):''}<br>${(u.municipalities||[]).length} Comuni assegnati</p></div><div class="user-actions"><button class="mini-action" data-edit-user="${u.id}">MODIFICA</button>${u.id!=='USR-ADMIN'?`<button class="mini-action danger" data-toggle-user="${u.id}">${u.enabled?'DISATTIVA':'ATTIVA'}</button>`:''}</div></div>`).join('');$$('[data-edit-user]').forEach(b=>b.onclick=()=>editUser(b.dataset.editUser));$$('[data-toggle-user]').forEach(b=>b.onclick=()=>toggleUser(b.dataset.toggleUser))}
function editUser(id){const u=getUsers().find(x=>x.id===id);if(!u)return;$('#editUserId').value=u.id;$('#adminFullName').value=u.fullName||'';$('#adminUsername').value=u.username;$('#adminPassword').value=u.password||'';$('#adminRole').value=u.role;$('#adminCompany').value=u.company||'';$('#adminTeam').value=u.team||'';$('#adminEnabled').checked=!!u.enabled;const set=new Set(u.municipalities||[]);[...$('#adminMunicipalities').options].forEach(o=>o.selected=set.has(o.value));window.scrollTo({top:0,behavior:'smooth'})}
function toggleUser(id){const users=getUsers(),u=users.find(x=>x.id===id);if(!u)return;u.enabled=!u.enabled;setUsers(users);renderAdmin()}
function saveAdminUser(){const users=getUsers(),id=$('#editUserId').value||('USR-'+Date.now()),username=$('#adminUsername').value.trim(),fullName=$('#adminFullName').value.trim(),password=$('#adminPassword').value,role=$('#adminRole').value;if(!username||!fullName||!password){toast('Nome, username e password sono obbligatori.');return}if(users.some(u=>u.username.toLowerCase()===username.toLowerCase()&&u.id!==id)){toast('Username già utilizzato.');return}const municipalities=[...$('#adminMunicipalities').selectedOptions].map(o=>o.value);const obj={id,fullName,username,password,role,company:$('#adminCompany').value.trim(),team:$('#adminTeam').value.trim(),municipalities:role==='ADMIN'?ACTIVE_JOB_CATALOG_2026.map(j=>j.municipality):municipalities,enabled:$('#adminEnabled').checked,updatedAt:nowIso(),createdAt:users.find(u=>u.id===id)?.createdAt||nowIso()};const i=users.findIndex(u=>u.id===id);if(i>=0)users[i]=obj;else users.push(obj);setUsers(users);adminResetForm();renderAdmin();toast('Utenza salvata.')}

function setupJobCatalog(){
  const sel=$('#municipality');
  // Ricostruzione dal catalogo JS: l'HTML contiene comunque un fallback statico con tutti i Comuni.
  const allowed=currentUser?new Set(assignedMunicipalities()):new Set(JOB_CATALOG_2026.map(j=>j.municipality));
  const available=ACTIVE_JOB_CATALOG_2026.filter(j=>allowed.has(j.municipality));
  sel.innerHTML='<option value="">Seleziona Comune...</option>'+available.map(j=>`<option value="${escapeHtml(j.municipality)}">${escapeHtml(j.municipality)}</option>`).join('');
  sel.onchange=()=>applyCatalogSelection(sel.value);
  $('#jobCatalogMeta').textContent=TEST_ALL_MUNICIPALITIES?`${ACTIVE_JOB_CATALOG_2026.length} Comuni disponibili · modalità TEST.`:(currentUser?.role==='OPERATOR'?`${assignedMunicipalities().length} Comuni assegnati.`:`${ACTIVE_JOB_CATALOG_2026.length} Comuni disponibili.`);
}
function applyCatalogSelection(name, preserveTarget=false){
  const j=JOB_CATALOG_2026.find(x=>x.municipality===name);
  if(!j){$('#jobCatalogMeta').textContent='Seleziona un Comune disponibile.';$('#jobClass').value='';if(!preserveTarget)$('#targetCount').value='';return}
  $('#jobClass').value=j.jobClass;
  if(!preserveTarget)$('#targetCount').value=j.target??'';
  $('#targetCount').readOnly=j.target!=null;
  $('#jobCatalogMeta').innerHTML=j.target!=null
    ? `<strong>${j.target.toLocaleString('it-IT')} pozzetti</strong> · ${escapeHtml(j.jobClass)}`
    : `<strong>Quantità non definita</strong> · inserire il numero previsto quando la commessa sarà valorizzata.`;
}


function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2600)}
function jobKey(j){return `${j.jobName}|||${j.municipality}`}
function nowIso(){return new Date().toISOString()}
function fmtDate(iso){return new Date(iso).toLocaleString('it-IT')}
function fmtNum(n,d=1){return Number(n).toLocaleString('it-IT',{maximumFractionDigits:d,minimumFractionDigits:d})}
function safePrefix(s){return (s||'PZZ').normalize('NFD').replace(/[^A-Za-z]/g,'').slice(0,3).toUpperCase().padEnd(3,'X')}
function haversine(a,b){if(!a||!b)return null;const R=6371000,toRad=x=>x*Math.PI/180;const dLat=toRad(b.lat-a.lat),dLon=toRad(b.lon-a.lon);const q=Math.sin(dLat/2)**2+Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(q))}
function fmtDur(sec){if(sec==null)return '—';const m=Math.floor(sec/60),s=sec%60;return `${m}m ${String(s).padStart(2,'0')}s`}

function openDB(){return new Promise((res,rej)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE)){const s=d.createObjectStore(STORE,{keyPath:'id'});s.createIndex('jobKey','jobKey');s.createIndex('createdAt','createdAt')}};r.onsuccess=()=>{db=r.result;res(db)};r.onerror=()=>rej(r.error)})}
function dbPut(obj){return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(obj);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
function dbDelete(id){return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
function dbRowsForJob(key){return new Promise((res,rej)=>{const tx=db.transaction(STORE);const idx=tx.objectStore(STORE).index('jobKey');const r=idx.getAll(key);r.onsuccess=()=>res(r.result.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)));r.onerror=()=>rej(r.error)})}

function show(view){
  if(view==='exportView'&&!canAdmin()){toast('OUTPUT riservato all’amministratore.');view='dashboardView'}
  if(view==='adminView'&&!canAdmin()){toast('Area riservata all’amministratore.');view=currentJob?'dashboardView':'setupView'}
  $$('.view').forEach(v=>v.classList.remove('active'));$('#'+view).classList.add('active');window.scrollTo({top:0,behavior:'smooth'});if(view==='listView')renderFullList();if(view==='anomalyView')renderAnomalies();if(view==='mapView')renderMap();if(view==='adminView')renderAdmin();setTimeout(updateHardwareHint,0)}

async function refresh(){if(!currentJob)return;currentRows=await dbRowsForJob(jobKey(currentJob));renderDashboard()}
function renderDashboard(){
  $('#jobTitle').textContent=currentJob.jobName;$('#municipalityTitle').textContent=currentJob.municipality;$('#targetLabel').textContent=currentJob.target;
  const done=currentRows.length, valid=currentRows.filter(r=>r.status==='VALID').length, review=currentRows.filter(r=>r.status==='REVIEW').length, blocked=currentRows.filter(r=>r.status==='BLOCKED').length;
  $('#doneCount').textContent=done;$('#validCount').textContent=valid;$('#reviewCount').textContent=review;$('#blockedCount').textContent=blocked;
  const pct=currentJob.target?Math.min(100,done/currentJob.target*100):0;$('#progressPct').textContent=fmtNum(pct,1)+'%';$('#progressBar').style.width=pct+'%';
  const recent=currentRows.slice(0,5);$('#recentList').innerHTML=recent.length?recent.map(rowHtml).join(''):'Nessun intervento registrato.';$('#outputBtn')?.classList.toggle('hidden',!canAdmin());renderSyncState();
}
function rowHtml(r){const st=r.status==='VALID'?'valid':r.status==='REVIEW'?'review':'blocked';const lab=r.status==='VALID'?'VALIDO':r.status==='REVIEW'?'VERIFICA':'NON ESEG.';return `<div class="row"><div><div class="id">${escapeHtml(r.id)}</div><div class="sub">${fmtDate(r.createdAt)} · ${escapeHtml(r.outcome)} · GPS ±${fmtNum(r.beforeGps?.accuracy||0,1)} m</div></div><span class="status ${st}">${lab}</span></div>`}
function escapeHtml(s){return String(s??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}

function nextId(){const prefix=safePrefix(currentJob.municipality), y=new Date().getFullYear();let max=0;for(const r of currentRows){const m=r.id.match(/-(\d{4})$/);if(m)max=Math.max(max,+m[1])}return `${prefix}-${y}-${String(max+1).padStart(4,'0')}`}
function newDraft(){draft={id:nextId(),jobKey:jobKey(currentJob),jobName:currentJob.jobName,municipality:currentJob.municipality,target:currentJob.target,createdAt:nowIso(),assetType:'Caditoia',initialCondition:'Normale',outcome:'Pulito',notes:'',beforeGps:null,afterGps:null,beforePhoto:null,afterPhoto:null,beforeAt:null,afterAt:null,duplicateCandidate:null,operatorId:currentUser?.id||null,operatorName:currentUser?.fullName||currentUser?.username||'',operatorRole:currentUser?.role||'',company:currentUser?.company||'',team:currentUser?.team||'',syncState:'PENDING'};$('#draftId').textContent=draft.id;resetCaptureUI();show('captureView')}
function resetCaptureUI(){
  ['beforePreview','afterPreview'].forEach(id=>{$('#'+id).innerHTML='Nessuna foto'});$('#beforeMeta').textContent='';$('#afterMeta').textContent='';$('#assetType').value='Caditoia';$('#initialCondition').value='Normale';$('#outcome').value='Pulito';setChoice('assetType','Caditoia');setChoice('initialCondition','Normale');setChoice('outcome','Pulito');$('#notes').value='';$('#duplicateConfirm').checked=false;$('#duplicateConfirmWrap').classList.add('hidden');$('#validationBox').className='validation';$('#validationBox').textContent='Completa foto PRIMA e DOPO per ottenere la validazione.'
}

function getGps(){return new Promise((res,rej)=>{if(!navigator.geolocation)return rej(new Error('Geolocalizzazione non disponibile'));navigator.geolocation.getCurrentPosition(p=>res({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,altitude:p.coords.altitude,heading:p.coords.heading,speed:p.coords.speed,capturedAt:nowIso()}),e=>rej(new Error(e.message)),{enableHighAccuracy:true,timeout:15000,maximumAge:0})})}
function nativeCameraAvailable(){return !!(window.SpurgNativeCamera && typeof window.SpurgNativeCamera.open==='function')}
function dataUrlToFile(dataUrl,name){const [meta,b64]=dataUrl.split(',');const mime=(meta.match(/data:([^;]+)/)||[])[1]||'image/jpeg';const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new File([bytes],name,{type:mime,lastModified:Date.now()})}

async function beginCapture(which){const btn=which==='before'?$('#beforeBtn'):$('#afterBtn');const old=btn.textContent;btn.disabled=true;btn.textContent='📍 ACQUISIZIONE GPS...';try{const gps=await getGps();draft[which+'Gps']=gps;toast(`GPS acquisito ±${fmtNum(gps.accuracy,1)} m`);if(nativeCameraAvailable()){btn.textContent='📷 APERTURA FOTOCAMERA...';window.SpurgNativeCamera.open(which)}else{$(which==='before'?'#beforeInput':'#afterInput').click()}}catch(e){toast('GPS non acquisito: '+e.message);draft[which+'Gps']=null}finally{btn.disabled=false;btn.textContent=old;validateDraft()}}
async function photoChosen(which,file){if(!file)return;draft[which+'Photo']=file;draft[which+'At']=nowIso();const url=URL.createObjectURL(file);const box=$(which==='before'?'#beforePreview':'#afterPreview');box.innerHTML=`<img alt="Foto ${which}" src="${url}">`;const gps=draft[which+'Gps'];$(which==='before'?'#beforeMeta':'#afterMeta').innerHTML=gps?`📍 ${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}<br>Precisione ±${fmtNum(gps.accuracy,1)} m · ${fmtDate(draft[which+'At'])}`:`⚠️ Foto presente ma GPS assente`;
  if(which==='before')await findDuplicate();validateDraft()
}
async function findDuplicate(){draft.duplicateCandidate=null;if(!draft.beforeGps)return;let best=null;for(const r of currentRows){if(!r.beforeGps)continue;const d=haversine(draft.beforeGps,r.beforeGps);if(d<=8 && (!best||d<best.distance))best={id:r.id,distance:d}}draft.duplicateCandidate=best;$('#duplicateConfirmWrap').classList.toggle('hidden',!best);if(best)toast(`Possibile duplicato: ${best.id} a ${fmtNum(best.distance,1)} m`)}

function validation(){
  const issues=[];let status='VALID';
  if(!draft.beforePhoto||!draft.afterPhoto){issues.push('Mancano una o entrambe le foto obbligatorie.');status='REVIEW'}
  if(!draft.beforeGps||!draft.afterGps){issues.push('GPS mancante su una fotografia.');status='REVIEW'}
  if(draft.beforeGps?.accuracy>30||draft.afterGps?.accuracy>30){issues.push('Precisione GPS superiore a 30 m.');status='REVIEW'}
  const dist=haversine(draft.beforeGps,draft.afterGps);if(dist!=null&&dist>20){issues.push(`Foto PRIMA/DOPO distanti ${fmtNum(dist,1)} m (>20 m).`);status='REVIEW'}
  const dur=null;
  if(draft.duplicateCandidate&&!$('#duplicateConfirm').checked){issues.push(`Possibile duplicato ${draft.duplicateCandidate.id} a ${fmtNum(draft.duplicateCandidate.distance,1)} m: serve conferma.`);status='REVIEW'}
  if($('#outcome').value==='Non apribile'){issues.push('Pozzetto non apribile: intervento non completato.');status='BLOCKED'}
  else if($('#outcome').value==='Danneggiato'){issues.push('Pozzetto danneggiato: verifica richiesta.');status='REVIEW'}
  else if($('#outcome').value==='Parzialmente pulito 50%'){issues.push('Pulizia parziale 50%: verifica richiesta.');status='REVIEW'}
  return {status,issues,dist,dur}
}
function validateDraft(){if(!draft)return;const v=validation(),box=$('#validationBox');box.className='validation '+(v.status==='VALID'?'good':v.status==='BLOCKED'?'bad':'warn');box.innerHTML=v.issues.length?v.issues.map(x=>'• '+escapeHtml(x)).join('<br>'):'✓ Tutti i controlli automatici sono coerenti: intervento VALIDABILE.';return v}

async function saveDraft(){if(!draft)return;draft.assetType=$('#assetType').value;draft.initialCondition=$('#initialCondition').value;draft.outcome=$('#outcome').value;draft.notes=$('#notes').value.trim();if(!draft.workEndedAt&&draft.afterPhoto)draft.workEndedAt=nowIso();const v=validateDraft();
  if(!draft.beforePhoto){toast('Foto PRIMA obbligatoria.');return}if(!draft.afterPhoto && draft.outcome!=='Non apribile'){toast('Foto DOPO obbligatoria per un intervento eseguito.');return}
  draft.status=v.status;draft.validationIssues=v.issues;draft.distanceBeforeAfter=v.dist;draft.durationSeconds=v.dur;draft.closedAt=nowIso();draft.duplicateConfirmed=$('#duplicateConfirm').checked;draft.operatorId=currentUser?.id||draft.operatorId;draft.operatorName=currentUser?.fullName||draft.operatorName;draft.company=currentUser?.company||draft.company;draft.team=currentUser?.team||draft.team;draft.syncState='PENDING';
  await dbPut(draft);toast(v.status==='VALID'?'Intervento validato e salvato.':v.status==='BLOCKED'?'Intervento salvato come non eseguibile.':'Intervento salvato: da verificare.');draft=null;await refresh();show('dashboardView')
}

function renderFullList(){const q=($('#searchInput').value||'').toLowerCase();const rows=currentRows.filter(r=>JSON.stringify({id:r.id,outcome:r.outcome,notes:r.notes,status:r.status}).toLowerCase().includes(q));$('#fullList').innerHTML=rows.length?rows.map(rowHtml).join(''):'<div class="empty">Nessun risultato.</div>'}
function renderAnomalies(){const rows=currentRows.filter(r=>r.status!=='VALID');$('#anomalyList').innerHTML=rows.length?rows.map(r=>`<div class="row"><div><div class="id">${escapeHtml(r.id)}</div><div class="sub">${(r.validationIssues||[]).map(escapeHtml).join(' · ')||escapeHtml(r.outcome)}</div></div><span class="status ${r.status==='BLOCKED'?'blocked':'review'}">${r.status}</span></div>`).join(''):'<div class="card small-note">Nessuna anomalia. Evento statisticamente raro, godiamocelo.</div>'}
function renderMap(){const svg=$('#mapSvg');svg.innerHTML='';const pts=currentRows.filter(r=>r.beforeGps);$('#mapEmpty').style.display=pts.length?'none':'grid';if(!pts.length)return;const lats=pts.map(r=>r.beforeGps.lat),lons=pts.map(r=>r.beforeGps.lon);let minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons);if(maxLat===minLat){maxLat+=.0001;minLat-=.0001}if(maxLon===minLon){maxLon+=.0001;minLon-=.0001}const pad=55;
  for(const r of pts){const x=pad+(r.beforeGps.lon-minLon)/(maxLon-minLon)*(1000-pad*2);const y=700-pad-(r.beforeGps.lat-minLat)/(maxLat-minLat)*(700-pad*2);let shape;if(r.status==='VALID')shape=`<circle cx="${x}" cy="${y}" r="13" fill="#20c67a"/>`;else if(r.status==='REVIEW')shape=`<rect x="${x-10}" y="${y-10}" width="20" height="20" transform="rotate(45 ${x} ${y})" fill="#ffc857"/>`;else shape=`<g stroke="#ff5d5d" stroke-width="9"><path d="M${x-10},${y-10} L${x+10},${y+10}"/><path d="M${x+10},${y-10} L${x-10},${y+10}"/></g>`;svg.insertAdjacentHTML('beforeend',`<a href="https://www.google.com/maps?q=${r.beforeGps.lat},${r.beforeGps.lon}" target="_blank">${shape}<title>${escapeHtml(r.id)} · ${escapeHtml(r.outcome)}</title></a>`)}
}

function csvEscape(v){if(v==null)return '';let s=String(v);if(/[;\n"]/.test(s))s='"'+s.replace(/"/g,'""')+'"';return s}
function download(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}
function exportCsv(){if(!canAdmin()){toast('OUTPUT riservato all’amministratore.');return}const head=['ID','Commessa','Comune','Previsti','Operatore','ID Operatore','Impresa','Squadra','Sync','Data creazione','Esito','Stato','Tipologia','Condizione iniziale','Lat PRIMA','Lon PRIMA','Accuratezza PRIMA m','Data foto PRIMA','Lat DOPO','Lon DOPO','Accuratezza DOPO m','Data foto DOPO','Distanza PRIMA-DOPO m','Duplicato vicino','Duplicato confermato','Note','Anomalie'];const rows=currentRows.map(r=>[r.id,r.jobName,r.municipality,r.target,r.operatorName||'',r.operatorId||'',r.company||'',r.team||'',r.syncState||'PENDING',r.createdAt,r.outcome,r.status,r.assetType,r.initialCondition,r.beforeGps?.lat,r.beforeGps?.lon,r.beforeGps?.accuracy,r.beforeAt,r.afterGps?.lat,r.afterGps?.lon,r.afterGps?.accuracy,r.afterAt,r.distanceBeforeAfter,r.duplicateCandidate?.id||'',r.duplicateConfirmed?'SI':'NO',r.notes,(r.validationIssues||[]).join(' | ')]);const txt='\ufeff'+[head,...rows].map(row=>row.map(csvEscape).join(';')).join('\n');download(`${safePrefix(currentJob.municipality)}_rendicontazione.csv`,new Blob([txt],{type:'text/csv;charset=utf-8'}))}
function exportGeo(){if(!canAdmin()){toast('OUTPUT riservato all’amministratore.');return}const fc={type:'FeatureCollection',name:`Pozzetti ${currentJob.municipality}`,features:currentRows.filter(r=>r.beforeGps).map(r=>({type:'Feature',geometry:{type:'Point',coordinates:[r.beforeGps.lon,r.beforeGps.lat]},properties:{id:r.id,commessa:r.jobName,comune:r.municipality,esito:r.outcome,stato:r.status,data:r.closedAt,accuracy_m:r.beforeGps.accuracy,distanza_foto_m:r.distanceBeforeAfter,note:r.notes}}))};download(`${safePrefix(currentJob.municipality)}_pozzetti.geojson`,new Blob([JSON.stringify(fc,null,2)],{type:'application/geo+json'}))}
async function report(){if(!canAdmin()){toast('OUTPUT riservato all’amministratore.');return}if(!currentRows.length){toast('Nessun intervento da stampare.');return}const w=window.open('','_blank');if(!w){toast('Il browser ha bloccato la finestra del report.');return}const cards=[];for(const r of [...currentRows].reverse()){const b=r.beforePhoto?URL.createObjectURL(r.beforePhoto):null,a=r.afterPhoto?URL.createObjectURL(r.afterPhoto):null;cards.push(`<section class="sheet"><h2>${escapeHtml(r.id)} <span>${escapeHtml(r.status)}</span></h2><div class="meta"><b>${escapeHtml(r.municipality)}</b> · ${fmtDate(r.closedAt||r.createdAt)} · ${escapeHtml(r.outcome)}<br>GPS: ${r.beforeGps?`${r.beforeGps.lat.toFixed(6)}, ${r.beforeGps.lon.toFixed(6)} ±${fmtNum(r.beforeGps.accuracy,1)} m`:'assente'} · distanza foto ${r.distanceBeforeAfter!=null?fmtNum(r.distanceBeforeAfter,1)+' m':'—'}</div><div class="photos"><div><h3>PRIMA</h3>${b?`<img src="${b}">`:'<div class="missing">mancante</div>'}</div><div><h3>DOPO</h3>${a?`<img src="${a}">`:'<div class="missing">mancante</div>'}</div></div><p><b>Tipologia:</b> ${escapeHtml(r.assetType)} · <b>Condizione:</b> ${escapeHtml(r.initialCondition)}</p><p><b>Note:</b> ${escapeHtml(r.notes||'—')}</p>${r.validationIssues?.length?`<p class="warn"><b>Controlli:</b> ${r.validationIssues.map(escapeHtml).join(' | ')}</p>`:''}</section>`)}
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Report ${escapeHtml(currentJob.municipality)}</title><style>body{font-family:Arial,sans-serif;color:#111;margin:0}.cover,.sheet{padding:18mm}.cover{min-height:250mm;display:flex;flex-direction:column;justify-content:center}.sheet{break-before:page}.sheet h2{border-bottom:3px solid #111;padding-bottom:8px}.sheet h2 span{float:right;font-size:12px}.meta{font-size:12px;line-height:1.5}.photos{display:grid;grid-template-columns:1fr 1fr;gap:10mm;margin-top:8mm}.photos img{width:100%;height:95mm;object-fit:cover;border:1px solid #777}.missing{height:95mm;border:1px dashed #999;display:grid;place-items:center}.warn{background:#fff2c7;padding:8px}@media print{button{display:none}}</style></head><body><div class="cover"><h1>Rendicontazione spurghi</h1><h2>${escapeHtml(currentJob.jobName)}</h2><p><b>Comune:</b> ${escapeHtml(currentJob.municipality)}<br><b>Previsti:</b> ${currentJob.target}<br><b>Registrati:</b> ${currentRows.length}<br><b>Generato:</b> ${fmtDate(nowIso())}</p><button onclick="print()">Stampa / Salva PDF</button></div>${cards.join('')}</body></html>`);w.document.close()}

async function wipe(){if(!canAdmin()){toast('Cancellazione riservata all’amministratore.');return}if(!confirm(`Cancellare tutti i dati locali della commessa ${currentJob.municipality}?`))return;for(const r of currentRows)await dbDelete(r.id);await refresh();toast('Dati della commessa cancellati.')}



function activeViewId(){return document.querySelector('.view.active')?.id||''}
function getPrimaryAction(){
  const view=activeViewId();
  if(view==='loginView') return {el:$('#loginBtn'),label:'ACCEDI'};
  if(view==='setupView') return {el:$('#openJobBtn'),label:'APRI COMMESSA'};
  if(view==='dashboardView') return {el:$('#newBtn'),label:'NUOVO POZZETTO'};
  if(view==='captureView'){
    if(!draft?.beforePhoto) return {el:$('#beforeBtn'),label:'SCATTA FOTO PRIMA'};
    if(!draft?.afterPhoto && ($('#outcome')?.value||'')!=='Non apribile') return {el:$('#afterBtn'),label:'SCATTA FOTO DOPO'};
    return {el:$('#saveBtn'),label:'CHIUDI E RENDICONTA'};
  }
  return null;
}
function getBackAction(){
  const view=activeViewId();
  if(['captureView','listView','anomalyView','mapView','exportView'].includes(view)){
    return ()=>show('dashboardView');
  }
  return null;
}
function updateHardwareHint(){
  $$('.primary-action').forEach(el=>el.classList.remove('primary-action'));
  const a=getPrimaryAction();
  if(a?.el) a.el.classList.add('primary-action');
}
function triggerPrimaryHardware(source='hardware'){
  const a=getPrimaryAction();
  if(!a?.el || a.el.disabled){toast('Azione principale non disponibile.');return false}
  try{navigator.vibrate?.(45)}catch(_e){}
  a.el.click();
  setTimeout(updateHardwareHint,80);
  return true;
}
function triggerBackHardware(){
  const back=getBackAction(); if(!back){toast('Nessuna schermata precedente.');return false}
  try{navigator.vibrate?.(30)}catch(_e){}
  back(); return true;
}
// API stabile usata dal bridge nativo Android/Capacitor.
window.PozzettiHardware={
  primary:()=>triggerPrimaryHardware('native'),
  back:()=>triggerBackHardware(),
  action:(name)=>String(name).toUpperCase()==='PRIMARY'?triggerPrimaryHardware('native'):String(name).toUpperCase()==='BACK'?triggerBackHardware():false
};
window.addEventListener('pozzetti-hardware',e=>window.PozzettiHardware.action(e.detail?.action));

// API chiamata dalla fotocamera nativa Android: lo scatto viene accettato automaticamente.
window.PozzettiNativeCamera={
  receive:async(which,dataUrl)=>{
    try{
      const file=dataUrlToFile(dataUrl,`${draft?.id||'pozzetto'}_${which}_${Date.now()}.jpg`);
      await photoChosen(which,file);
      toast('✓ FOTO ACQUISITA');
      try{navigator.vibrate?.([45,35,45])}catch(_e){}
      setTimeout(updateHardwareHint,80);
    }catch(e){console.error(e);toast('Errore acquisizione foto: '+e.message)}
  },
  cancelled:()=>toast('Scatto annullato')
};

function setChoice(kind,value){
  const input=$('#'+kind); if(input) input.value=value;
  const attrs={assetType:'data-asset',initialCondition:'data-condition',outcome:'data-outcome'};
  const attr=attrs[kind];
  if(attr) $$('['+attr+']').forEach(btn=>btn.classList.toggle('selected',btn.getAttribute(attr)===value));
  if(kind==='outcome') validateDraft();
  setTimeout(updateHardwareHint,40);
}
function bindChoiceButtons(){
  $$('[data-asset]').forEach(btn=>btn.onclick=()=>setChoice('assetType',btn.dataset.asset));
  $$('[data-condition]').forEach(btn=>btn.onclick=()=>setChoice('initialCondition',btn.dataset.condition));
  $$('[data-outcome]').forEach(btn=>btn.onclick=()=>setChoice('outcome',btn.dataset.outcome));
}

function physicalKeyAction(e){
  const tag=(document.activeElement?.tagName||'').toLowerCase();
  if(['input','select','textarea'].includes(tag)) return;
  const k=String(e.key||'');
  // Tasto Camera se esposto dal browser; i Volume sono affidabili nella build APK tramite bridge nativo.
  if(['Camera','AudioVolumeUp','VolumeUp'].includes(k) || e.code==='F8'){
    e.preventDefault(); triggerPrimaryHardware(k==='F8'?'desktop-test':'keyboard');
  }else if(['AudioVolumeDown','VolumeDown'].includes(k) || e.code==='F7'){
    e.preventDefault(); triggerBackHardware();
  }
}

function bind(){
  ensureUsers();populateAdminMunicipalities();setupJobCatalog();
  $('#loginBtn').onclick=login;$('#loginPassword').addEventListener('keydown',e=>{if(e.key==='Enter')login()});$('#userTopBtn').onclick=logout;$('#adminTopBtn').onclick=()=>show('adminView');$('#adminBackBtn').onclick=()=>currentJob?show('dashboardView'):show('setupView');$('#saveUserBtn').onclick=saveAdminUser;$('#clearUserBtn').onclick=adminResetForm;
  bindChoiceButtons();
  $('#openJobBtn').onclick=async()=>{const jobName=$('#jobName').value.trim(),municipality=$('#municipality').value.trim(),target=+$('#targetCount').value;const catalog=JOB_CATALOG_2026.find(x=>x.municipality===municipality);if(!jobName||!municipality||!target){toast('Seleziona il Comune e indica il numero di pozzetti previsto.');return}currentJob={jobName,municipality,target,jobClass:catalog?.jobClass||'MANUALE',catalogTarget:catalog?.target??null};localStorage.setItem(userJobStorageKey(),JSON.stringify(currentJob));await refresh();show('dashboardView')};
  $('#changeJobBtn').onclick=()=>show('setupView');$('#newBtn').onclick=newDraft;$$('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
  $('#beforeBtn').onclick=()=>beginCapture('before');$('#afterBtn').onclick=()=>beginCapture('after');$('#beforeInput').onchange=e=>photoChosen('before',e.target.files[0]);$('#afterInput').onchange=e=>photoChosen('after',e.target.files[0]);$('#saveBtn').onclick=saveDraft;$('#duplicateConfirm').onchange=validateDraft;$('#searchInput').oninput=renderFullList;
  $('#csvBtn').onclick=exportCsv;$('#geoBtn').onclick=exportGeo;$('#reportBtn').onclick=report;$('#wipeBtn').onclick=wipe;
  window.addEventListener('keydown',physicalKeyAction);
  ['beforeInput','afterInput','duplicateConfirm'].forEach(id=>$('#'+id)?.addEventListener('change',()=>setTimeout(updateHardwareHint,60)));
  ['beforeBtn','afterBtn','saveBtn','newBtn','openJobBtn'].forEach(id=>$('#'+id)?.addEventListener('click',()=>setTimeout(updateHardwareHint,120)));
  const net=()=>{$('#netBadge').textContent=navigator.onLine?'● ONLINE':'● OFFLINE';$('#netBadge').classList.toggle('off',!navigator.onLine)};window.addEventListener('online',net);window.addEventListener('offline',net);net();updateHardwareHint();
}

(async function init(){try{await cleanupDevPwaCache();await openDB();bind();currentUser=sessionUser();updateUserChrome();if(currentUser)await loadUserWorkspace();else show('loginView');if('serviceWorker' in navigator && location.protocol!=='file:' && !LOCAL_DEV) navigator.serviceWorker.register('./sw.js')}catch(e){console.error(e);alert('Errore inizializzazione app: '+e.message)}})();

// v12.6 password toggle
document.addEventListener('click', function(e){ if(e.target && e.target.id==='togglePasswordBtn'){ const inp=document.getElementById('loginPassword'); if(!inp) return; inp.type = inp.type==='password' ? 'text' : 'password'; e.target.textContent = inp.type==='password' ? '◉' : '◎'; } });
