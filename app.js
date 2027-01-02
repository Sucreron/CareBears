// CareTrack app.js
const LS_KEY = 'caretrack_state_v1';
const uid = () => 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2,9);
const nowIso = () => new Date().toISOString();
const todayStr = () => new Date().toISOString().slice(0,10);
const nowTimeStr = () => new Date().toTimeString().slice(0,5);

function defaultState(){
  return {
    caregiverName: '',
    patients: [],
    currentPatientId: null,
    equipmentDefs: [],
    equipmentLogs: [],
    customTabs: [],
    customTabLogs: [],
    medications: [],
    doseLogs: [],
    injectionLogs: [],
    activityLog: [],
    settings: { apiUrl:'', apiKey:'', showArchived:false },
    currentTab: 'condition',
    currentEquipmentId: null
  };
}

let state = loadState();

function loadState(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      return Object.assign(defaultState(), parsed);
    }
  }catch(e){}
  return defaultState();
}
function saveState(){
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

function logActivity(action, detail){
  const entry = { id: uid(), patientId: state.currentPatientId, action, detail, by: state.caregiverName || 'Unknown', at: nowIso(), lastModified: Date.now() };
  state.activityLog.push(entry);
  saveState();
  if(window.CTSync) window.CTSync.queuePush('activityLog', entry);
}

function currentPatient(){
  return state.patients.find(p => p.id === state.currentPatientId);
}

// ---------- INIT ----------
function init(){
  if(!state.caregiverName){
    let n = prompt('Welcome! Please enter your name (caregiver) so entries can be attributed to you:');
    state.caregiverName = (n && n.trim()) ? n.trim() : 'Caregiver';
    saveState();
  }
  if(state.patients.filter(p=>!p.deleted).length === 0){
    const id = uid();
    state.patients.push({ id, name:'New Patient', archived:false, deleted:false, lastModified: Date.now() });
    state.currentPatientId = id;
    saveState();
  }
  if(!state.currentPatientId || !currentPatient()){
    const first = state.patients.find(p=>!p.deleted && !p.archived);
    state.currentPatientId = first ? first.id : null;
  }

  document.getElementById('btnAddPatient').onclick = addPatient;
  document.getElementById('btnArchivePatient').onclick = archivePatient;
  document.getElementById('btnDeletePatient').onclick = deletePatient;
  document.getElementById('patientSelect').onchange = (e) => {
    state.currentPatientId = e.target.value;
    saveState();
    renderAll();
  };
  document.getElementById('btnSettings').onclick = openSettingsModal;
  document.getElementById('btnActivityLog').onclick = openActivityLogModal;
  document.getElementById('btnExportAll').onclick = openExportAllModal;

  renderAll();

  if(window.CTSync){
    window.CTSync.init(state.settings.apiUrl, state.settings.apiKey, onSyncPulled, onSyncStatus);
    window.CTSync.pullNow();
  }
}

function renderAll(){
  renderPatientSelect();
  renderTabBar();
  renderTabContent();
}

function renderPatientSelect(){
  const sel = document.getElementById('patientSelect');
  sel.innerHTML = '';
  const list = state.patients.filter(p => !p.deleted && (state.settings.showArchived || !p.archived));
  list.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name + (p.archived ? ' (archived)' : '');
    if(p.id === state.currentPatientId) opt.selected = true;
    sel.appendChild(opt);
  });
  if(list.length && !list.find(p=>p.id===state.currentPatientId)){
    state.currentPatientId = list[0].id;
    saveState();
  }
}

function addPatient(){
  const name = prompt('Enter new patient\'s name:');
  if(!name || !name.trim()) return;
  const id = uid();
  const rec = { id, name: name.trim(), archived:false, deleted:false, lastModified: Date.now() };
  state.patients.push(rec);
  state.currentPatientId = id;
  saveState();
  if(window.CTSync) window.CTSync.queuePush('patients', rec);
  logActivity('patient_add', name.trim());
  renderAll();
}

function archivePatient(){
  const p = currentPatient();
  if(!p) return;
  p.archived = !p.archived;
  p.lastModified = Date.now();
  saveState();
  if(window.CTSync) window.CTSync.queuePush('patients', p);
  logActivity(p.archived ? 'patient_archive' : 'patient_unarchive', p.name);
  renderAll();
}

function deletePatient(){
  const p = currentPatient();
  if(!p) return;
  const remaining = state.patients.filter(x=>!x.deleted);
  if(remaining.length <= 1){ alert('Cannot delete the only remaining patient.'); return; }
  const typed = prompt('Type the patient name exactly to confirm permanent deletion:\n"' + p.name + '"');
  if(typed !== p.name){ alert('Name did not match. Deletion cancelled.'); return; }
  p.deleted = true;
  p.lastModified = Date.now();
  saveState();
  if(window.CTSync) window.CTSync.queuePush('patients', p);
  logActivity('patient_delete', p.name);
  const next = state.patients.find(x=>!x.deleted);
  state.currentPatientId = next ? next.id : null;
  renderAll();
}

// ---------- TABS ----------
const CORE_TABS = [
  { id:'condition', name:'Condition', color:'var(--sky)', icon:'🩺' },
  { id:'medication', name:'Medication', color:'var(--peach)', icon:'💊' },
  { id:'injection', name:'Injections', color:'var(--pink)', icon:'💉' }
];
const TAB_COLORS = ['#d7ece3','#d9e9f5','#fbe3d9','#e6dff5','#fbdde6','#fbf0cf','#e3e9d7','#d7e3fb'];
const ICON_KEYWORDS = [
  [/wound|dress|ulcer/i,'🩹'], [/pain/i,'😣'], [/mood|mental|emotion/i,'🧠'],
  [/diet|food|meal|nutrition/i,'🍽️'], [/mobility|walk|move/i,'🚶'],
  [/sleep/i,'😴'], [/bowel|toilet|stool/i,'🚽'], [/skin/i,'🧴'],
  [/note/i,'📝'], [/bath|hygiene/i,'🛁']
];
const GENERIC_ICONS = ['⭐','🌸','🍀','🔔','📌','🧩','🌙','🎗️'];

function pickTabStyle(name){
  const used = state.customTabs.length;
  const color = TAB_COLORS[used % TAB_COLORS.length];
  let icon = null;
  for(const [re, ic] of ICON_KEYWORDS){ if(re.test(name)){ icon = ic; break; } }
  if(!icon) icon = GENERIC_ICONS[used % GENERIC_ICONS.length];
  return { color, icon };
}

function renderTabBar(){
  const bar = document.getElementById('tabBar');
  bar.innerHTML = '';
  const patientTabs = state.customTabs.filter(t => t.patientId === state.currentPatientId && !t.deleted);
  const allTabs = [...CORE_TABS, ...patientTabs.map(t => ({ id:t.id, name:t.name, color:t.color, icon:t.icon }))];
  allTabs.forEach(t => {
    const btn = document.createElement('button');
    btn.className = 'tab-btn' + (state.currentTab === t.id ? ' active' : '');
    btn.style.background = t.color;
    btn.innerHTML = `<span>${t.icon}</span><span>${t.name}</span>`;
    btn.onclick = () => { state.currentTab = t.id; saveState(); renderTabBar(); renderTabContent(); };
    bar.appendChild(btn);
  });
  const addBtn = document.createElement('button');
  addBtn.className = 'tab-btn';
  addBtn.style.background = '#eee';
  addBtn.textContent = '+ Tab';
  addBtn.onclick = addCustomTab;
  bar.appendChild(addBtn);
}

function addCustomTab(){
  const name = prompt('New tab name (e.g. "Wound Care", "Daily Notes"):');
  if(!name || !name.trim()) return;
  const { color, icon } = pickTabStyle(name.trim());
  const id = uid();
  const rec = { id, patientId: state.currentPatientId, name: name.trim(), color, icon, fields: [{id:uid(), label:'Notes', type:'textarea'}], deleted:false, lastModified: Date.now() };
  state.customTabs.push(rec);
  state.currentTab = id;
  saveState();
  if(window.CTSync) window.CTSync.queuePush('customTabs', rec);
  logActivity('tab_add', name.trim());
  renderTabBar();
  renderTabContent();
  openCustomTabFieldsEditor(rec);
}

function renderTabContent(){
  const root = document.getElementById('tabContent');
  root.innerHTML = '';
  if(state.currentTab === 'condition') return renderConditionTab(root);
  if(state.currentTab === 'medication') return renderMedicationTab(root);
  if(state.currentTab === 'injection') return renderInjectionTab(root);
  return renderCustomTab(root, state.currentTab);
}

// ---------- CONDITION / EQUIPMENT ----------
function patientEquipment(){
  return state.equipmentDefs.filter(e => e.patientId === state.currentPatientId && !e.deleted);
}

function renderConditionTab(root){
  const sortMode = state.settings.equipSort || 'added';
  const equip = sortByMode(patientEquipment(), sortMode, 'name');
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
      <h2 style="margin:0;">Equipment</h2>
      <div>
        <label style="margin:0;">Sort</label>
        <select id="equipSortSelect">
          <option value="added" ${sortMode==='added'?'selected':''}>Order added</option>
          <option value="az" ${sortMode==='az'?'selected':''}>Alphabetical (A-Z)</option>
        </select>
      </div>
    </div>
  `;
  const grid = document.createElement('div');
  grid.className = 'equip-grid';
  equip.forEach(eq => {
    const tile = document.createElement('div');
    tile.className = 'equip-tile';
    tile.innerHTML = eq.photo ? `<img src="${eq.photo}">` : `<div class="ph">🧰</div>`;
    const span = document.createElement('span');
    span.textContent = eq.name;
    tile.appendChild(span);
    tile.onclick = () => { state.currentEquipmentId = eq.id; saveState(); openEquipmentDetail(eq.id); };
    grid.appendChild(tile);
  });
  const addTile = document.createElement('div');
  addTile.className = 'equip-tile';
  addTile.innerHTML = '<div class="ph">➕</div><span>Add New</span>';
  addTile.onclick = () => openEquipmentEditor(null);
  grid.appendChild(addTile);
  card.appendChild(grid);
  root.appendChild(card);
  document.getElementById('equipSortSelect').onchange = (e) => {
    state.settings.equipSort = e.target.value;
    saveState();
    renderTabContent();
  };

  if(state.currentEquipmentId && equip.find(e=>e.id===state.currentEquipmentId)){
    renderEquipmentDetailInline(root, state.currentEquipmentId);
  }
}

function openEquipmentDetail(id){
  state.currentEquipmentId = id;
  renderTabContent();
  setTimeout(()=>{ document.getElementById('equipDetailAnchor')?.scrollIntoView({behavior:'smooth'}); }, 50);
}

function renderEquipmentDetailInline(root, eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  if(!eq) return;
  const card = document.createElement('div');
  card.className = 'card';
  card.id = 'equipDetailAnchor';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h2 style="margin:0;">${eq.name}</h2>
      <div>
        <button class="btn-ghost" id="editEqBtn">✏️ Edit</button>
        <button class="btn-danger" id="removeEqBtn">🗑</button>
      </div>
    </div>
    <div style="margin-top:10px;">
      <button class="btn-primary" id="addLogBtn">+ Add Reading</button>
      <button class="btn-ghost" id="editSettingsBtn">⚙️ Machine Settings</button>
    </div>
    <div id="chartArea" class="chart-wrap" style="margin-top:14px;"></div>
    <div style="margin-top:10px;">
      <button class="btn-ghost" id="exportSheetBtn">⬆️ Export to Google Sheet</button>
      <button class="btn-ghost" id="exportCsvBtn">⬇️ Download CSV</button>
    </div>
    <h3>History</h3>
    <div id="historyList"></div>
  `;
  root.appendChild(card);
  document.getElementById('editEqBtn').onclick = () => openEquipmentEditor(eqId);
  document.getElementById('removeEqBtn').onclick = () => removeEquipment(eqId);
  document.getElementById('addLogBtn').onclick = () => openLogEditor(eqId, null);
  document.getElementById('editSettingsBtn').onclick = () => openSettingsLogEditor(eqId);
  document.getElementById('exportSheetBtn').onclick = () => exportEquipmentToSheet(eqId);
  document.getElementById('exportCsvBtn').onclick = () => exportEquipmentToCsv(eqId);

  renderEquipmentChart(eqId);
  renderEquipmentHistory(eqId);
}

function removeEquipment(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  if(!confirm(`Remove "${eq.name}" and all its history? This cannot be undone.`)) return;
  eq.deleted = true;
  eq.lastModified = Date.now();
  saveState();
  if(window.CTSync) window.CTSync.queuePush('equipmentDefs', eq);
  logActivity('equipment_remove', eq.name);
  state.currentEquipmentId = null;
  renderTabContent();
}

function openEquipmentEditor(eqId){
  const isNew = !eqId;
  let eq = isNew
    ? { id: uid(), patientId: state.currentPatientId, name:'', photo:null, fields:[{id:uid(),label:'Reason for use',type:'text'}], settingsFields:[], deleted:false, lastModified: Date.now() }
    : JSON.parse(JSON.stringify(state.equipmentDefs.find(e=>e.id===eqId)));

  const body = document.createElement('div');
  body.innerHTML = `
    <h2>${isNew ? 'Add New Equipment' : 'Edit Equipment'}</h2>
    <label>Equipment Name</label>
    <input type="text" id="eqName" value="${escapeHtml(eq.name)}">
    <label>Photo</label>
    <div>${eq.photo ? `<img src="${eq.photo}" style="width:80px;height:80px;object-fit:cover;border-radius:10px;">` : ''}</div>
    <input type="file" id="eqPhoto" accept="image/*">
    <h3>Reading Fields <span class="small-note">(shown every time a new reading is logged)</span></h3>
    <div id="fieldsList"></div>
    <button class="btn-ghost" id="addFieldBtn" type="button">+ Add Field</button>
    <h3>Machine Settings Fields <span class="small-note">(for recording device configuration, separate from daily readings)</span></h3>
    <div id="settingsFieldsList"></div>
    <button class="btn-ghost" id="addSettingFieldBtn" type="button">+ Add Setting Field</button>
    <div class="modal-actions">
      <button class="btn-primary" id="saveEqBtn">Save</button>
      <button class="btn-ghost" id="cancelEqBtn">Cancel</button>
    </div>
  `;
  showModal(body);

  renderFieldDefRows('fieldsList', eq, 'fields');
  renderFieldDefRows('settingsFieldsList', eq, 'settingsFields');

  document.getElementById('addFieldBtn').onclick = () => { eq.fields.push({id:uid(), label:'', type:'number', unit:''}); renderFieldDefRows('fieldsList', eq, 'fields'); };
  document.getElementById('addSettingFieldBtn').onclick = () => { eq.settingsFields.push({id:uid(), label:'', type:'text', unit:''}); renderFieldDefRows('settingsFieldsList', eq, 'settingsFields'); };

  document.getElementById('eqPhoto').onchange = (e) => {
    const file = e.target.files[0];
    if(!file) return;
    compressImage(file, 400, 0.7).then(dataUrl => { eq.photo = dataUrl; });
  };

  document.getElementById('cancelEqBtn').onclick = closeModal;
  document.getElementById('saveEqBtn').onclick = () => {
    eq.name = document.getElementById('eqName').value.trim();
    if(!eq.name){ alert('Please enter an equipment name.'); return; }
    eq.lastModified = Date.now();
    const existingIdx = state.equipmentDefs.findIndex(x=>x.id===eq.id);
    if(existingIdx>-1) state.equipmentDefs[existingIdx] = eq; else state.equipmentDefs.push(eq);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('equipmentDefs', eq);
    logActivity(isNew ? 'equipment_add' : 'equipment_edit', eq.name);
    state.currentEquipmentId = eq.id;
    closeModal();
    renderTabContent();
  };
}

function compressImage(file, maxDim, quality){
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if(width > maxDim || height > maxDim){
          if(width > height){ height = Math.round(height * maxDim/width); width = maxDim; }
          else { width = Math.round(width * maxDim/height); height = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function openLogEditor(eqId, logId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  const isNew = !logId;
  let log = isNew
    ? { id: uid(), patientId: state.currentPatientId, equipmentId: eqId, date: todayStr(), time: nowTimeStr(), values:{}, by: state.caregiverName, createdAt: nowIso(), lastModified: Date.now() }
    : JSON.parse(JSON.stringify(state.equipmentLogs.find(l=>l.id===logId)));

  const body = document.createElement('div');
  let fieldsHtml = eq.fields.map(f => fieldBlockHtml(f, log.values[f.id])).join('');
  body.innerHTML = `
    <h2>${isNew ? 'Add Reading' : 'Edit Reading'} - ${eq.name}</h2>
    <label>Date</label><input type="date" id="logDate" value="${log.date}">
    <label>Time</label><input type="time" id="logTime" value="${log.time}">
    ${fieldsHtml}
    <div class="modal-actions">
      <button class="btn-primary" id="saveLogBtn">Save</button>
      <button class="btn-ghost" id="cancelLogBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  wireDynFields(body);
  document.getElementById('cancelLogBtn').onclick = closeModal;
  document.getElementById('saveLogBtn').onclick = () => {
    log.date = document.getElementById('logDate').value;
    log.time = document.getElementById('logTime').value;
    collectDynFields(body, log.values);
    log.lastModified = Date.now();
    log.by = log.by || state.caregiverName;
    const idx = state.equipmentLogs.findIndex(x=>x.id===log.id);
    if(idx>-1) state.equipmentLogs[idx] = log; else state.equipmentLogs.push(log);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('equipmentLogs', log);
    logActivity(isNew ? 'reading_add' : 'reading_edit', eq.name + ' ' + log.date + ' ' + log.time);
    closeModal();
    renderTabContent();
  };
}

function openSettingsLogEditor(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  if(!eq.settingsFields || eq.settingsFields.length===0){
    alert('No machine-setting fields defined yet. Edit this equipment to add some (e.g. "Pressure", "Mode").');
    return;
  }
  eq.currentSettings = eq.currentSettings || {};
  const body = document.createElement('div');
  let fieldsHtml = eq.settingsFields.map(f => fieldBlockHtml(f, eq.currentSettings[f.id])).join('');
  body.innerHTML = `
    <h2>Machine Settings - ${eq.name}</h2>
    <p class="small-note">Record the current device configuration. This is separate from daily readings.</p>
    ${fieldsHtml}
    <div class="modal-actions">
      <button class="btn-primary" id="saveSetBtn">Save</button>
      <button class="btn-ghost" id="cancelSetBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  wireDynFields(body);
  document.getElementById('cancelSetBtn').onclick = closeModal;
  document.getElementById('saveSetBtn').onclick = () => {
    collectDynFields(body, eq.currentSettings);
    eq.lastModified = Date.now();
    saveState();
    if(window.CTSync) window.CTSync.queuePush('equipmentDefs', eq);
    logActivity('settings_update', eq.name);
    closeModal();
  };
}

function eqLogs(eqId){
  return state.equipmentLogs.filter(l => l.equipmentId === eqId && !l.deleted)
    .sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
}

function renderEquipmentHistory(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  const list = eqLogs(eqId).slice().reverse();
  const container = document.getElementById('historyList');
  if(list.length === 0){ container.innerHTML = '<p class="small-note">No readings yet.</p>'; return; }
  container.innerHTML = '';
  list.forEach(log => {
    const valsText = eq.fields.map(f => `${f.label}: ${log.values[f.id] ?? '-'}${f.unit?' '+f.unit:''}`).join(' · ');
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `
      <div>
        <div><strong>${log.date} ${log.time}</strong></div>
        <div>${valsText}</div>
        <div class="meta">by ${log.by || 'Unknown'}</div>
      </div>
      <button class="edit-pencil" data-id="${log.id}">✏️</button>
    `;
    div.querySelector('.edit-pencil').onclick = () => openLogEditor(eqId, log.id);
    container.appendChild(div);
  });
}

function renderEquipmentChart(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  const numFields = eq.fields.filter(f=>f.type==='number');
  const area = document.getElementById('chartArea');
  if(numFields.length === 0){ area.innerHTML = '<p class="small-note">No numeric fields to chart for this equipment.</p>'; return; }
  const logs = eqLogs(eqId);
  if(logs.length === 0){ area.innerHTML = '<p class="small-note">No data yet to chart.</p>'; return; }
  area.innerHTML = '<canvas id="eqCanvas" height="180"></canvas>';
  const ctx = document.getElementById('eqCanvas').getContext('2d');
  drawLineChart(ctx, logs.map(l=>l.date+' '+l.time), numFields.map(f => ({
    label: f.label + (f.unit?` (${f.unit})`:''),
    data: logs.map(l => parseFloat(l.values[f.id]) || 0)
  })));
}

// simple canvas line chart, no external library
function drawLineChart(ctx, labels, series){
  const canvas = ctx.canvas;
  const w = canvas.width = canvas.clientWidth || 600;
  const h = canvas.height;
  ctx.clearRect(0,0,w,h);
  const colors = ['#7ca9c9','#e59aa6','#8fbf8f','#c9a4d6','#d6b36b'];
  const pad = 36;
  const allVals = series.flatMap(s=>s.data);
  const maxV = Math.max(...allVals, 1);
  const minV = Math.min(...allVals, 0);
  const n = labels.length;
  const xStep = n>1 ? (w - pad*2)/(n-1) : 0;
  // axes
  ctx.strokeStyle = '#ccc';
  ctx.beginPath(); ctx.moveTo(pad, h-pad); ctx.lineTo(w-10, h-pad); ctx.stroke();
  series.forEach((s, si) => {
    ctx.strokeStyle = colors[si % colors.length];
    ctx.lineWidth = 2;
    ctx.beginPath();
    s.data.forEach((v, i) => {
      const x = pad + i*xStep;
      const y = h-pad - ((v-minV)/(maxV-minV || 1))*(h-pad*2);
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    });
    ctx.stroke();
    s.data.forEach((v,i) => {
      const x = pad + i*xStep;
      const y = h-pad - ((v-minV)/(maxV-minV || 1))*(h-pad*2);
      ctx.fillStyle = colors[si % colors.length];
      ctx.beginPath(); ctx.arc(x,y,3,0,7); ctx.fill();
    });
  });
  // legend
  let lx = pad;
  ctx.font = '12px Lexend, sans-serif';
  series.forEach((s, si) => {
    ctx.fillStyle = colors[si % colors.length];
    ctx.fillRect(lx, 4, 10, 10);
    ctx.fillStyle = '#333';
    ctx.fillText(s.label, lx+14, 13);
    lx += ctx.measureText(s.label).width + 36;
  });
}

function exportEquipmentToCsv(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  const logs = eqLogs(eqId);
  const headers = ['date','time','by', ...eq.fields.map(f=>f.label)];
  const rows = logs.map(l => [l.date, l.time, l.by||'', ...eq.fields.map(f=>l.values[f.id] ?? '')]);
  const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `${currentPatient().name}_${eq.name}_${todayStr()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportEquipmentToSheet(eqId){
  const eq = state.equipmentDefs.find(e=>e.id===eqId);
  const logs = eqLogs(eqId);
  if(logs.length === 0){ alert('No data to export yet.'); return; }
  const exportData = logs.map(l => {
    const row = { date:l.date, time:l.time, by:l.by||'' };
    eq.fields.forEach(f => { row[f.label] = l.values[f.id] ?? ''; });
    return row;
  });
  if(!window.CTSync || !window.CTSync.isConfigured()){
    alert('Google Sheet sync is not configured yet. Go to Settings to add your sync URL and key, or use Download CSV instead.');
    return;
  }
  window.CTSync.exportToSheet(currentPatient().name, eq.name, exportData).then(res => {
    alert(res.message || 'Export complete.');
  }).catch(err => alert('Export failed: ' + err));
}

// ---------- CUSTOM TABS ----------
function renderCustomTab(root, tabId){
  const tab = state.customTabs.find(t=>t.id===tabId);
  if(!tab){ state.currentTab='condition'; return renderConditionTab(root); }
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h2 style="margin:0;">${tab.icon} ${tab.name}</h2>
      <button class="btn-danger" id="delTabBtn">🗑 Delete Tab</button>
    </div>
    <div style="margin-top:10px;">
      <button class="btn-primary" id="addCustomEntryBtn">+ Add Entry</button>
      <button class="btn-ghost" id="editTabFieldsBtn">⚙️ Set What To Track</button>
    </div>
    <h3>History</h3>
    <div id="customHistory"></div>
  `;
  root.appendChild(card);
  document.getElementById('editTabFieldsBtn').onclick = () => openCustomTabFieldsEditor(tab);
  document.getElementById('delTabBtn').onclick = () => {
    if(!confirm(`Delete tab "${tab.name}" and its history?`)) return;
    tab.deleted = true; tab.lastModified = Date.now();
    saveState();
    if(window.CTSync) window.CTSync.queuePush('customTabs', tab);
    logActivity('tab_delete', tab.name);
    state.currentTab = 'condition';
    renderTabBar(); renderTabContent();
  };
  document.getElementById('addCustomEntryBtn').onclick = () => openCustomEntryEditor(tab, null);

  const entries = state.customTabLogs.filter(l=>l.tabId===tab.id && l.patientId===state.currentPatientId && !l.deleted)
    .sort((a,b)=> (b.date+b.time).localeCompare(a.date+a.time));
  const hist = document.getElementById('customHistory');
  if(entries.length===0){ hist.innerHTML = '<p class="small-note">No entries yet.</p>'; return; }
  entries.forEach(e => {
    const text = tab.fields.map(f => `<div><strong>${escapeHtml(f.label)}:</strong> ${escapeHtml(String(e.values[f.id] ?? '-')).replace(/\n/g,'<br>')}</div>`).join('');
    const div = document.createElement('div');
    div.className = 'history-item';
    div.innerHTML = `<div><strong>${e.date} ${e.time}</strong>${text}<div class="meta">by ${e.by||'Unknown'}</div></div><button class="edit-pencil">✏️</button>`;
    div.querySelector('.edit-pencil').onclick = () => openCustomEntryEditor(tab, e.id);
    hist.appendChild(div);
  });
}

function openCustomEntryEditor(tab, entryId){
  const isNew = !entryId;
  let entry = isNew
    ? { id: uid(), patientId: state.currentPatientId, tabId: tab.id, date: todayStr(), time: nowTimeStr(), values:{}, by: state.caregiverName, lastModified: Date.now() }
    : JSON.parse(JSON.stringify(state.customTabLogs.find(l=>l.id===entryId)));
  const body = document.createElement('div');
  const fieldsHtml = tab.fields.map(f => fieldBlockHtml(f, entry.values[f.id])).join('');
  body.innerHTML = `
    <h2>${isNew?'Add':'Edit'} Entry - ${tab.name}</h2>
    <label>Date</label><input type="date" id="centDate" value="${entry.date}">
    <label>Time</label><input type="time" id="centTime" value="${entry.time}">
    ${fieldsHtml}
    <div class="modal-actions">
      <button class="btn-primary" id="saveCentBtn">Save</button>
      <button class="btn-ghost" id="cancelCentBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  wireDynFields(body);
  document.getElementById('cancelCentBtn').onclick = closeModal;
  document.getElementById('saveCentBtn').onclick = () => {
    entry.date = document.getElementById('centDate').value;
    entry.time = document.getElementById('centTime').value;
    collectDynFields(body, entry.values);
    entry.lastModified = Date.now();
    const idx = state.customTabLogs.findIndex(x=>x.id===entry.id);
    if(idx>-1) state.customTabLogs[idx]=entry; else state.customTabLogs.push(entry);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('customTabLogs', entry);
    logActivity(isNew?'custom_entry_add':'custom_entry_edit', tab.name);
    closeModal();
    renderTabContent();
  };
}

function openCustomTabFieldsEditor(tab){
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>Set What To Track - ${tab.name}</h2>
    <p class="small-note">Define exactly what you want to record each time, e.g. "Duration" (text), "Amount" (text), "Passed Motion" (Tap buttons: Yes,No), "Amount of Stool" (Tap buttons: Little,Medium,Large). Existing history entries are kept even if you change these.</p>
    <div id="tabFieldsList"></div>
    <button class="btn-ghost" id="addTabFieldBtn" type="button">+ Add Field</button>
    <div class="modal-actions">
      <button class="btn-primary" id="saveTabFieldsBtn">Save</button>
      <button class="btn-ghost" id="cancelTabFieldsBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  const draft = { fields: JSON.parse(JSON.stringify(tab.fields)) };
  renderFieldDefRows('tabFieldsList', draft, 'fields');
  document.getElementById('addTabFieldBtn').onclick = () => { draft.fields.push({id:uid(), label:'', type:'text', unit:'', options:[]}); renderFieldDefRows('tabFieldsList', draft, 'fields'); };
  document.getElementById('cancelTabFieldsBtn').onclick = closeModal;
  document.getElementById('saveTabFieldsBtn').onclick = () => {
    tab.fields = draft.fields.filter(f => f.label && f.label.trim());
    if(tab.fields.length === 0) tab.fields = [{id:uid(), label:'Notes', type:'textarea'}];
    tab.lastModified = Date.now();
    saveState();
    if(window.CTSync) window.CTSync.queuePush('customTabs', tab);
    logActivity('tab_fields_update', tab.name);
    closeModal();
    renderTabContent();
  };
}

// ---------- MEDICATION ----------
const MED_SEED = [
  { category:'oral', name:'Riluzole', dosage:'50', unit:'mg', purpose:'Disease-modifying therapy', howToAdminister:'2 times a day before food' },
  { category:'oral', name:'Flumicil (acetylcysteine)', dosage:'600', unit:'mg', purpose:'For phlegm', howToAdminister:'1 tablet 2 times a day when required' },
  { category:'oral', name:'Calcium carbonate 450mg + Vitamin D', dosage:'2', unit:'pills', purpose:'Supplement', howToAdminister:'2 tablets every morning' },
  { category:'oral', name:'ClonNAZEpam', dosage:'0.25', unit:'mg', purpose:'Anxiolytic', howToAdminister:'2 times a day' },
  { category:'oral', name:'Senna', dosage:'7.5', unit:'mg', purpose:'For constipation', howToAdminister:'2 tablets every night' },
  { category:'injection', name:'Morphine', dosage:'2', unit:'mg', purpose:'Pain/breathlessness', howToAdminister:'1 hourly as needed', waitMinutes:25, escalationNote:'If still breathless after 20-30 min, call the doctor.' },
  { category:'injection', name:'Haloperidol', dosage:'1.5', unit:'mg', purpose:'Nausea/Vomiting/Agitation/Confusion', howToAdminister:'4 hourly', waitMinutes:60, escalationNote:'If still very agitated, give Midazolam.' },
  { category:'injection', name:'Buscopan', dosage:'20', unit:'mg', purpose:'Throat secretion/Phlegm', howToAdminister:'4 hourly', waitMinutes:60, escalationNote:'' },
  { category:'injection', name:'Midazolam', dosage:'2.5', unit:'mg', purpose:'Severe agitation/Restlessness/Seizure', howToAdminister:'1 hourly', waitMinutes:30, escalationNote:'If no improvement, call the doctor.' },
  { category:'rectum', name:'Paracetamol', dosage:'650', unit:'mg', purpose:'Fever/Pain', howToAdminister:'Through rectum' },
  { category:'rectum', name:'BisACODYl', dosage:'10', unit:'mg', purpose:'No bowel movement for 2 days', howToAdminister:'Once a day when required. Lubricate with Aqua before insertion.' }
];

function ensureSeedMedications(){
  const p = state.currentPatientId;
  const existing = state.medications.filter(m=>m.patientId===p);
  if(existing.length>0) return;
  if(!confirm('No medications set up for this patient yet. Load the standard palliative medication list as a starting point? (You can edit or remove any of them afterwards)')) return;
  MED_SEED.forEach(seed => {
    const rec = Object.assign({ id: uid(), patientId:p, timing:'', waitMinutes:null, escalationNote:'', lastModified: Date.now() }, seed);
    state.medications.push(rec);
    if(window.CTSync) window.CTSync.queuePush('medications', rec);
  });
  saveState();
}

function patientMeds(category){
  return state.medications.filter(m=>m.patientId===state.currentPatientId && !m.deleted && (!category || m.category===category));
}

function renderMedicationTab(root){
  if(patientMeds().length===0) ensureSeedMedications();

  const watchCard = document.createElement('div');
  watchCard.className = 'card';
  watchCard.innerHTML = '<h2 style="margin-top:0;">⏱ Dose Watch</h2><div class="watch-panel" id="watchPanel"></div>';
  root.appendChild(watchCard);
  renderWatchPanel();

  const sortCard = document.createElement('div');
  sortCard.className = 'card';
  const sortMode = state.settings.medSort || 'added';
  sortCard.innerHTML = `
    <label style="margin:0;">Sort medications by</label>
    <select id="medSortSelect">
      <option value="added" ${sortMode==='added'?'selected':''}>Order added</option>
      <option value="az" ${sortMode==='az'?'selected':''}>Alphabetical (A-Z)</option>
      <option value="timing" ${sortMode==='timing'?'selected':''}>Time of day (Morning → Night)</option>
    </select>
  `;
  root.appendChild(sortCard);
  document.getElementById('medSortSelect').onchange = (e) => {
    state.settings.medSort = e.target.value;
    saveState();
    renderTabContent();
  };

  ['oral','injection','rectum'].forEach(cat => {
    const card = document.createElement('div');
    card.className = 'card';
    const label = cat === 'oral' ? 'Oral Medications' : cat==='injection' ? 'Injections' : 'Rectum Medications';
    card.innerHTML = `<h2 style="margin-top:0;">${label}</h2><div id="medList_${cat}"></div><button class="btn-ghost" id="addMed_${cat}">+ Add Medication</button>`;
    root.appendChild(card);
  });

  ['oral','injection','rectum'].forEach(cat => {
    const listDiv = document.getElementById(`medList_${cat}`);
    sortByMode(patientMeds(cat), sortMode, 'name').forEach(m => listDiv.appendChild(renderMedCard(m)));
    document.getElementById(`addMed_${cat}`).onclick = () => openMedEditor(cat, null);
  });
}

function renderWatchPanel(){
  const panel = document.getElementById('watchPanel');
  if(!panel) return;
  panel.innerHTML = '';
  const meds = patientMeds();
  if(meds.length===0){ panel.innerHTML = '<p class="small-note">No medications yet.</p>'; return; }
  meds.forEach(m => {
    const doses = state.doseLogs.filter(d=>d.medicationId===m.id).sort((a,b)=>b.takenAt.localeCompare(a.takenAt));
    const last = doses[0];
    const div = document.createElement('div');
    if(!last){
      div.className = 'watch-item ok';
      div.innerHTML = `<span>${m.name}</span><span>No doses logged</span>`;
    } else {
      const mins = Math.round((Date.now() - new Date(last.takenAt).getTime())/60000);
      const wait = m.waitMinutes || null;
      let cls = 'ok', msg = `${mins} min ago (by ${last.by||'?'})`;
      if(wait && last.taken){
        if(mins >= wait){ cls='alert'; msg += ` — past ${wait} min window. ${m.escalationNote||''}`; }
        else { cls='warn'; msg += ` — within ${wait} min window`; }
      }
      div.className = 'watch-item ' + cls;
      div.innerHTML = `<span><strong>${m.name}</strong></span><span>${msg}</span>`;
    }
    if(m.dosesPerDay){
      const badge = document.createElement('div');
      badge.className = 'small-note';
      badge.style.marginLeft = '4px';
      badge.innerHTML = renderDailyDoseBadge(m);
      div.appendChild(badge);
    }
    panel.appendChild(div);
  });
}

function renderDailyDoseBadge(m){
  if(!m.dosesPerDay) return '';
  const today = todayStr();
  const takenToday = state.doseLogs.filter(d=>d.medicationId===m.id && d.taken && d.takenAt.slice(0,10)===today).length;
  const target = m.dosesPerDay;
  const full = takenToday >= target;
  let nextDueTxt = '';
  if(m.frequencyHours){
    const doses = state.doseLogs.filter(d=>d.medicationId===m.id && d.taken).sort((a,b)=>b.takenAt.localeCompare(a.takenAt));
    if(doses[0]){
      const nextDue = new Date(new Date(doses[0].takenAt).getTime() + m.frequencyHours*3600000);
      const mins = Math.round((nextDue.getTime()-Date.now())/60000);
      if(mins<=0) nextDueTxt = `<span style="color:#b00;font-weight:600;">Next dose due now</span>`;
      else nextDueTxt = `Next dose due in ${mins<60?mins+' min':(mins/60).toFixed(1)+' hr'} (${nextDue.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})})`;
    }
  }
  return `<div class="dose-badge ${full?'done':''}">📅 Today: <strong>${takenToday}/${target}</strong> doses${m.frequencyHours?` · every ${m.frequencyHours}h`:''}${nextDueTxt?`<div class="small-note">${nextDueTxt}</div>`:''}</div>`;
}

function renderMedCard(m){
  const div = document.createElement('div');
  div.className = 'med-card';
  div.style.background = m.category==='injection' ? 'var(--pink)' : m.category==='rectum' ? 'var(--lav)' : 'var(--mint)';
  const doses = state.doseLogs.filter(d=>d.medicationId===m.id).sort((a,b)=>b.takenAt.localeCompare(a.takenAt));
  const last = doses[0];
  div.innerHTML = `
    <div class="med-head">
      <div style="display:flex;align-items:center;gap:10px;">
        ${m.photo ? `<img src="${m.photo}" style="width:56px;height:56px;object-fit:cover;border-radius:10px;">` : `<div class="ph" style="width:56px;height:56px;display:flex;align-items:center;justify-content:center;font-size:24px;background:#fff8;border-radius:10px;">💊</div>`}
        <div><strong>${m.name}</strong> — ${m.dosage}${m.unit}${m.timing?`<div class="small-note">${m.timing}</div>`:''}</div>
      </div>
      <div>
        <button class="btn-ghost editMedBtn">✏️</button>
      </div>
    </div>
    <div class="med-info">
      <div><strong>Purpose:</strong> ${m.purpose||'-'}</div>
      <div><strong>How to give:</strong> ${m.howToAdminister||'-'}</div>
      ${m.escalationNote ? `<div><strong>If not effective:</strong> ${m.escalationNote}</div>` : ''}
      ${m.waitMinutes ? `<div><strong>Check effect after:</strong> ${m.waitMinutes} min</div>` : ''}
    </div>
    ${renderDailyDoseBadge(m)}
    <div class="dose-actions">
      <button class="btn-primary takenBtn">✅ Taken</button>
      <button class="btn-danger notTakenBtn">❌ Not Taken</button>
    </div>
    ${last ? `<div class="small-note" style="margin-top:6px;">Last: ${last.taken?'Taken':'Not taken'} at ${new Date(last.takenAt).toLocaleString()} by ${last.by||'?'}</div>` : ''}
    <div id="doseHist_${m.id}" style="margin-top:8px;"></div>
  `;
  div.querySelector('.editMedBtn').onclick = () => openMedEditor(m.category, m.id);
  div.querySelector('.takenBtn').onclick = () => openDoseConfirm(m, true);
  div.querySelector('.notTakenBtn').onclick = () => openDoseConfirm(m, false);
  setTimeout(()=>renderDoseHistory(m), 0);
  return div;
}

function renderDoseHistory(m){
  const container = document.getElementById(`doseHist_${m.id}`);
  if(!container) return;
  const doses = state.doseLogs.filter(d=>d.medicationId===m.id).sort((a,b)=>b.takenAt.localeCompare(a.takenAt)).slice(0,5);
  container.innerHTML = doses.map(d => `<div class="history-item"><div><strong>${d.taken?'✅':'❌'} ${new Date(d.takenAt).toLocaleString()}</strong><div>${d.amount||''} ${d.reason?(' · '+d.reason):''}</div><div class="meta">by ${d.by||'Unknown'}</div></div><button class="edit-pencil" data-id="${d.id}">✏️</button></div>`).join('');
  container.querySelectorAll('.edit-pencil').forEach(btn => {
    btn.onclick = () => openDoseEditEditor(m, btn.dataset.id);
  });
}

function openDoseConfirm(m, taken){
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>${taken?'Confirm Dose Taken':'Confirm Dose Not Taken'} - ${m.name}</h2>
    <label>Amount / Dosage given</label>
    <input type="text" id="doseAmount" value="${m.dosage}${m.unit}">
    <label>Reason (optional)</label>
    <input type="text" id="doseReason" placeholder="e.g. for breathlessness">
    <div class="modal-actions">
      <button class="btn-primary" id="confirmDoseBtn">Confirm</button>
      <button class="btn-ghost" id="cancelDoseBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('cancelDoseBtn').onclick = closeModal;
  document.getElementById('confirmDoseBtn').onclick = () => {
    const rec = {
      id: uid(), patientId: state.currentPatientId, medicationId: m.id,
      takenAt: nowIso(), taken,
      amount: document.getElementById('doseAmount').value,
      reason: document.getElementById('doseReason').value,
      by: state.caregiverName, lastModified: Date.now()
    };
    state.doseLogs.push(rec);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('doseLogs', rec);
    logActivity('dose_log', `${m.name} - ${taken?'Taken':'Not taken'}`);
    closeModal();
    renderTabContent();
  };
}

function openDoseEditEditor(m, doseId){
  const dose = state.doseLogs.find(d=>d.id===doseId);
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>Edit Dose Log - ${m.name}</h2>
    <label>Date/Time</label>
    <input type="datetime-local" id="editDoseAt" value="${dose.takenAt.slice(0,16)}">
    <label>Status</label>
    <select id="editDoseTaken"><option value="true" ${dose.taken?'selected':''}>Taken</option><option value="false" ${!dose.taken?'selected':''}>Not Taken</option></select>
    <label>Amount</label><input type="text" id="editDoseAmount" value="${escapeHtml(dose.amount||'')}">
    <label>Reason</label><input type="text" id="editDoseReason" value="${escapeHtml(dose.reason||'')}">
    <div class="modal-actions">
      <button class="btn-primary" id="saveDoseEditBtn">Save</button>
      <button class="btn-ghost" id="cancelDoseEditBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('cancelDoseEditBtn').onclick = closeModal;
  document.getElementById('saveDoseEditBtn').onclick = () => {
    dose.takenAt = new Date(document.getElementById('editDoseAt').value).toISOString();
    dose.taken = document.getElementById('editDoseTaken').value === 'true';
    dose.amount = document.getElementById('editDoseAmount').value;
    dose.reason = document.getElementById('editDoseReason').value;
    dose.lastModified = Date.now();
    saveState();
    if(window.CTSync) window.CTSync.queuePush('doseLogs', dose);
    logActivity('dose_edit', m.name);
    closeModal();
    renderTabContent();
  };
}

function openMedEditor(category, medId){
  const isNew = !medId;
  let m = isNew
    ? { id: uid(), patientId: state.currentPatientId, category, name:'', photo:null, dosage:'', unit:'mg', purpose:'', howToAdminister:'', timing:'', waitMinutes:null, escalationNote:'', lastModified: Date.now() }
    : JSON.parse(JSON.stringify(state.medications.find(x=>x.id===medId)));
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>${isNew?'Add':'Edit'} Medication</h2>
    <label>Name</label><input type="text" id="medName" value="${escapeHtml(m.name)}">
    <label>Photo <span class="small-note">(helps caregivers recognise it by sight)</span></label>
    <div>${m.photo ? `<img src="${m.photo}" style="width:80px;height:80px;object-fit:cover;border-radius:10px;">` : ''}</div>
    <input type="file" id="medPhoto" accept="image/*">
    <label>Dosage amount</label><input type="text" id="medDosage" value="${escapeHtml(m.dosage)}">
    <label>Unit</label>
    <select id="medUnit">
      ${['mg','ml','syringe','pills','tablet'].map(u=>`<option value="${u}" ${m.unit===u?'selected':''}>${u}</option>`).join('')}
    </select>
    <label>Time of day</label>
    <select id="medTiming">
      ${['','Morning','Afternoon','Evening','Night/Bedtime','As Needed'].map(t=>`<option value="${t}" ${m.timing===t?'selected':''}>${t||'(not set)'}</option>`).join('')}
    </select>
    <label>Purpose</label><input type="text" id="medPurpose" value="${escapeHtml(m.purpose)}">
    <label>How to administer (before/after food, frequency)</label>
    <input type="text" id="medHow" value="${escapeHtml(m.howToAdminister)}">
    <label>Give every how many hours? <span class="small-note">(optional — e.g. 3 for "every 3 hours")</span></label>
    <input type="number" step="0.5" id="medFreqHours" value="${m.frequencyHours||''}">
    <label>Doses per day <span class="small-note">(optional — e.g. 4 for "4 times a day")</span></label>
    <input type="number" id="medDosesPerDay" value="${m.dosesPerDay||''}">
    <label>Wait time before checking effect (minutes, optional)</label>
    <input type="number" id="medWait" value="${m.waitMinutes||''}">
    <label>What to do if not effective (escalation note, optional)</label>
    <input type="text" id="medEscalation" value="${escapeHtml(m.escalationNote||'')}">
    <div class="modal-actions">
      <button class="btn-primary" id="saveMedBtn">Save</button>
      <button class="btn-danger" id="delMedBtn" ${isNew?'style="display:none;"':''}>Delete</button>
      <button class="btn-ghost" id="cancelMedBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('medPhoto').onchange = (e) => {
    const file = e.target.files[0];
    if(!file) return;
    compressImage(file, 400, 0.7).then(dataUrl => { m.photo = dataUrl; });
  };
  document.getElementById('cancelMedBtn').onclick = closeModal;
  document.getElementById('delMedBtn').onclick = () => {
    if(!confirm('Delete this medication?')) return;
    m.deleted = true; m.lastModified = Date.now();
    saveState();
    if(window.CTSync) window.CTSync.queuePush('medications', m);
    logActivity('med_delete', m.name);
    closeModal();
    renderTabContent();
  };
  document.getElementById('saveMedBtn').onclick = () => {
    m.name = document.getElementById('medName').value.trim();
    if(!m.name){ alert('Please enter a medication name.'); return; }
    m.dosage = document.getElementById('medDosage').value;
    m.unit = document.getElementById('medUnit').value;
    m.timing = document.getElementById('medTiming').value;
    m.purpose = document.getElementById('medPurpose').value;
    m.howToAdminister = document.getElementById('medHow').value;
    m.frequencyHours = parseFloat(document.getElementById('medFreqHours').value) || null;
    m.dosesPerDay = parseInt(document.getElementById('medDosesPerDay').value) || null;
    m.waitMinutes = parseInt(document.getElementById('medWait').value) || null;
    m.escalationNote = document.getElementById('medEscalation').value;
    m.lastModified = Date.now();
    const idx = state.medications.findIndex(x=>x.id===m.id);
    if(idx>-1) state.medications[idx]=m; else state.medications.push(m);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('medications', m);
    logActivity(isNew?'med_add':'med_edit', m.name);
    closeModal();
    renderTabContent();
  };
}

// ---------- INJECTION BODY MAP ----------
const INJECTION_ZONES = [
  { id:'front_left_arm', label:'Front - Left Upper Arm', x:14.2, y:37.6 },
  { id:'front_right_arm', label:'Front - Right Upper Arm', x:42.7, y:37.6 },
  { id:'abdomen', label:'Abdomen', x:30.6, y:57.5 },
  { id:'front_left_thigh', label:'Front - Left Thigh', x:18.5, y:80.6 },
  { id:'front_right_thigh', label:'Front - Right Thigh', x:38.5, y:80.6 },
  { id:'back_left_arm', label:'Back - Left Upper Arm', x:56.3, y:37.6 },
  { id:'back_right_arm', label:'Back - Right Upper Arm', x:91.9, y:37.6 },
  { id:'back_left_buttock', label:'Back - Left Upper Buttock', x:65.5, y:43 },
  { id:'back_right_buttock', label:'Back - Right Upper Buttock', x:75.5, y:43 },
  { id:'back_left_hip', label:'Back - Left Hip/Thigh', x:59.1, y:80.6 },
  { id:'back_right_hip', label:'Back - Right Hip/Thigh', x:84.0, y:80.6 }
];

function renderInjectionTab(root){
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `
    <h2 style="margin-top:0;">Injection Sites — ${new Date().toLocaleDateString()}</h2>
    <p class="small-note">Tap a highlighted zone to record where today's injection was given. Dots reset each day; full history stays in the log below.</p>
    <div class="bodymap-wrap" id="bodyMapWrap">
      <img src="body-map.png" alt="Injection site diagram">
    </div>
    <h3>Today's Injections</h3>
    <div id="todayInjList"></div>
    <h3>Full History</h3>
    <div id="injHistoryList"></div>
  `;
  root.appendChild(card);
  const wrap = document.getElementById('bodyMapWrap');
  INJECTION_ZONES.forEach(z => {
    const zoneEl = document.createElement('div');
    zoneEl.className = 'zone-tap';
    zoneEl.style.left = z.x + '%';
    zoneEl.style.top = z.y + '%';
    zoneEl.title = z.label;
    zoneEl.onclick = () => openInjectionPrompt(z);
    wrap.appendChild(zoneEl);
  });
  renderInjectionDots(wrap);
  renderInjectionLists();
}

function renderInjectionDots(wrap){
  wrap.querySelectorAll('.dot-mark').forEach(d=>d.remove());
  const today = todayStr();
  const todays = state.injectionLogs.filter(l => l.patientId===state.currentPatientId && l.date===today && !l.deleted);
  todays.forEach(l => {
    const z = INJECTION_ZONES.find(zz=>zz.id===l.zoneId);
    if(!z) return;
    const dot = document.createElement('div');
    dot.className = 'dot-mark';
    dot.style.left = z.x + '%';
    dot.style.top = z.y + '%';
    dot.title = l.medicationName + ' at ' + l.time;
    wrap.appendChild(dot);
  });
}

function openInjectionPrompt(zone){
  const meds = patientMeds('injection');
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>Record Injection - ${zone.label}</h2>
    <label>Medication</label>
    <select id="injMed">${meds.map(m=>`<option value="${m.id}" data-name="${escapeHtml(m.name)}">${m.name}</option>`).join('')}</select>
    <label>Date</label><input type="date" id="injDate" value="${todayStr()}">
    <label>Time</label><input type="time" id="injTime" value="${nowTimeStr()}">
    <div class="modal-actions">
      <button class="btn-primary" id="saveInjBtn">Save</button>
      <button class="btn-ghost" id="cancelInjBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('cancelInjBtn').onclick = closeModal;
  document.getElementById('saveInjBtn').onclick = () => {
    const sel = document.getElementById('injMed');
    const medName = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].dataset.name : 'Unknown';
    const rec = {
      id: uid(), patientId: state.currentPatientId, zoneId: zone.id, zoneLabel: zone.label,
      medicationId: sel.value || null, medicationName: medName,
      date: document.getElementById('injDate').value, time: document.getElementById('injTime').value,
      by: state.caregiverName, lastModified: Date.now()
    };
    state.injectionLogs.push(rec);
    saveState();
    if(window.CTSync) window.CTSync.queuePush('injectionLogs', rec);
    logActivity('injection_log', `${medName} @ ${zone.label}`);
    closeModal();
    renderTabContent();
  };
}

function renderInjectionLists(){
  const today = todayStr();
  const all = state.injectionLogs.filter(l=>l.patientId===state.currentPatientId && !l.deleted).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  const todays = all.filter(l=>l.date===today);
  document.getElementById('todayInjList').innerHTML = todays.length
    ? todays.map(l=>`<div class="history-item"><div><strong>${l.time}</strong> — ${l.medicationName} @ ${l.zoneLabel}<div class="meta">by ${l.by||'Unknown'}</div></div></div>`).join('')
    : '<p class="small-note">No injections recorded yet today.</p>';
  document.getElementById('injHistoryList').innerHTML = all.length
    ? all.slice(0,50).map(l=>`<div class="history-item"><div><strong>${l.date} ${l.time}</strong> — ${l.medicationName} @ ${l.zoneLabel}<div class="meta">by ${l.by||'Unknown'}</div></div></div>`).join('')
    : '<p class="small-note">No injection history yet.</p>';
}

// ---------- SETTINGS / ACTIVITY LOG MODALS ----------
function openSettingsModal(){
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>Settings</h2>
    <label>Your name (caregiver)</label>
    <input type="text" id="setCaregiver" value="${escapeHtml(state.caregiverName)}">
    <label>Google Sheet Sync URL (Apps Script Web App .../exec)</label>
    <input type="text" id="setApiUrl" value="${escapeHtml(state.settings.apiUrl)}">
    <label>API Key</label>
    <input type="text" id="setApiKey" value="${escapeHtml(state.settings.apiKey)}">
    <label><input type="checkbox" id="setShowArchived" ${state.settings.showArchived?'checked':''} style="width:auto;display:inline;"> Show archived patients in dropdown</label>
    <div class="modal-actions">
      <button class="btn-primary" id="saveSettingsBtn">Save</button>
      <button class="btn-ghost" id="cancelSettingsBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('cancelSettingsBtn').onclick = closeModal;
  document.getElementById('saveSettingsBtn').onclick = () => {
    state.caregiverName = document.getElementById('setCaregiver').value.trim() || state.caregiverName;
    state.settings.apiUrl = document.getElementById('setApiUrl').value.trim();
    state.settings.apiKey = document.getElementById('setApiKey').value.trim();
    state.settings.showArchived = document.getElementById('setShowArchived').checked;
    saveState();
    if(window.CTSync) window.CTSync.init(state.settings.apiUrl, state.settings.apiKey, onSyncPulled, onSyncStatus);
    closeModal();
    renderAll();
  };
}

function openActivityLogModal(){
  const body = document.createElement('div');
  const logs = state.activityLog.filter(a=>a.patientId===state.currentPatientId).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,100);
  body.innerHTML = `
    <h2>Activity Log</h2>
    <div>${logs.map(l=>`<div class="history-item"><div><strong>${new Date(l.at).toLocaleString()}</strong> — ${l.action}<div class="meta">${l.detail||''} · by ${l.by}</div></div></div>`).join('') || '<p class="small-note">No activity yet.</p>'}</div>
    <div class="modal-actions"><button class="btn-ghost" id="closeActBtn">Close</button></div>
  `;
  showModal(body);
  document.getElementById('closeActBtn').onclick = closeModal;
}

function openExportAllModal(){
  const p = currentPatient();
  const body = document.createElement('div');
  body.innerHTML = `
    <h2>Export All Data${p ? ' — ' + escapeHtml(p.name) : ''}</h2>
    <p class="small-note">Exports everything currently in the app for this patient: equipment readings, medication doses, injection sites, custom tab notes, and activity log. Nothing is deleted or changed — this only reads your existing data.</p>
    <div class="modal-actions" style="flex-direction:column;gap:8px;">
      <button class="btn-primary" id="exportXlsxBtn">⬇️ Download Excel file (.xls, all sheets)</button>
      <button class="btn-ghost" id="exportZipCsvBtn">⬇️ Download as separate CSV files (.zip-like, one per category)</button>
      <button class="btn-ghost" id="exportCancelBtn">Cancel</button>
    </div>
  `;
  showModal(body);
  document.getElementById('exportCancelBtn').onclick = closeModal;
  document.getElementById('exportXlsxBtn').onclick = () => { exportAllAsExcel(); closeModal(); };
  document.getElementById('exportZipCsvBtn').onclick = () => { exportAllAsCsvFiles(); closeModal(); };
}

function buildExportTables(){
  const p = currentPatient();
  const pid = state.currentPatientId;
  const patientName = p ? p.name : 'Patient';

  const eqDefs = state.equipmentDefs.filter(e=>e.patientId===pid);
  const eqDefMap = {}; eqDefs.forEach(e=>eqDefMap[e.id]=e);
  const equipmentRows = state.equipmentLogs.filter(l=>!l.deleted && eqDefMap[l.equipmentId]).map(l=>{
    const def = eqDefMap[l.equipmentId];
    const row = { Equipment: def.name, Date: l.date, Time: l.time };
    (def.fields||[]).forEach(f=> row[f.label] = (l.values && l.values[f.id]!==undefined) ? l.values[f.id] : '');
    row['Logged By'] = l.by || '';
    return row;
  });

  const medMap = {}; state.medications.filter(m=>m.patientId===pid).forEach(m=>medMap[m.id]=m);
  const medicationRows = state.doseLogs.filter(d=>medMap[d.medicationId]).map(d=>{
    const m = medMap[d.medicationId];
    return {
      Medication: m.name, Category: m.category||'', Status: d.taken ? 'Taken' : 'Not Taken',
      'Date/Time': d.takenAt, Amount: d.amount||'', Reason: d.reason||'', 'Given By': d.by||''
    };
  });

  const injectionRows = state.injectionLogs.filter(l=>l.patientId===pid && !l.deleted).map(l=>({
    Date: l.date, Time: l.time, Medication: l.medicationName, Site: l.zoneLabel, 'Given By': l.by||''
  }));

  const customTabMap = {}; state.customTabs.filter(t=>t.patientId===pid).forEach(t=>customTabMap[t.id]=t);
  const customTabRows = state.customTabLogs.filter(l=>l.patientId===pid && !l.deleted && customTabMap[l.tabId]).map(l=>{
    const tab = customTabMap[l.tabId];
    const row = { Tab: tab ? tab.name : '', Date: l.date, Time: l.time||'' };
    (tab && tab.fields ? tab.fields : []).forEach(f => row[f.label] = (l.values && l.values[f.id]!==undefined) ? l.values[f.id] : '');
    row['Logged By'] = l.by || '';
    return row;
  });

  const activityRows = state.activityLog.filter(a=>a.patientId===pid).map(a=>({
    When: new Date(a.at).toLocaleString(), Action: a.action, Detail: a.detail||'', By: a.by||''
  }));

  return {
    patientName,
    sheets: [
      { name: 'Equipment', rows: equipmentRows },
      { name: 'Medication', rows: medicationRows },
      { name: 'Injections', rows: injectionRows },
      { name: 'Custom Tabs', rows: customTabRows },
      { name: 'Activity Log', rows: activityRows }
    ]
  };
}

function rowsToCsv(rows){
  if(!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = v => `"${String(v===undefined||v===null?'':v).replace(/"/g,'""')}"`;
  return [headers.join(','), ...rows.map(r=>headers.map(h=>esc(r[h])).join(','))].join('\r\n');
}

function downloadBlob(content, filename, mime){
  const blob = new Blob([content], {type:mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 2000);
}

function exportAllAsCsvFiles(){
  const { patientName, sheets } = buildExportTables();
  const safeName = patientName.replace(/[^a-zA-Z0-9_]/g,'_');
  sheets.forEach(s=>{
    if(!s.rows.length) return;
    downloadBlob(rowsToCsv(s.rows), `${safeName}_${s.name.replace(/\s+/g,'')}_${todayStr()}.csv`, 'text/csv');
  });
  logActivity('Export', 'Exported all data as separate CSV files');
}

// Builds a real multi-sheet .xls file (SpreadsheetML/HTML table based, opens natively in Excel) with no external libraries.
function exportAllAsExcel(){
  const { patientName, sheets } = buildExportTables();
  const safeName = patientName.replace(/[^a-zA-Z0-9_]/g,'_');
  const esc = v => String(v===undefined||v===null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

  let xmlSheets = '';
  sheets.forEach(s=>{
    const rows = s.rows;
    const headers = rows.length ? Object.keys(rows[0]) : ['No Data'];
    let rowsXml = `<Row>${headers.map(h=>`<Cell><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('')}</Row>`;
    rows.forEach(r=>{
      rowsXml += `<Row>${headers.map(h=>`<Cell><Data ss:Type="String">${esc(r[h])}</Data></Cell>`).join('')}</Row>`;
    });
    const safeSheetName = s.name.replace(/[\\\/\?\*\[\]:]/g,'').slice(0,31);
    xmlSheets += `<Worksheet ss:Name="${esc(safeSheetName)}"><Table>${rowsXml}</Table></Worksheet>`;
  });

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${xmlSheets}
</Workbook>`;

  downloadBlob(xml, `${safeName}_FullExport_${todayStr()}.xls`, 'application/vnd.ms-excel');
  logActivity('Export', 'Exported all data as Excel workbook');
}

// ---------- GENERIC MODAL ----------
function showModal(innerEl){
  closeModal();
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'activeModalOverlay';
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.appendChild(innerEl);
  overlay.appendChild(modal);
  overlay.onclick = (e) => { if(e.target === overlay) closeModal(); };
  document.getElementById('modalRoot').appendChild(overlay);
}
function closeModal(){
  const existing = document.getElementById('activeModalOverlay');
  if(existing) existing.remove();
}

function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------- GENERIC DYNAMIC FIELD SYSTEM ----------
// Field types: text, number, textarea, select (dropdown), choice (tap buttons)
// Used by: equipment reading fields, equipment settings fields, custom tab fields.
function fieldInputHtml(f, val){
  val = val ?? '';
  const type = f.type || 'text';
  if(type === 'number'){
    return `<input type="number" step="any" data-fid="${f.id}" data-ftype="number" class="dynField" value="${escapeHtml(String(val))}">`;
  }
  if(type === 'textarea'){
    return `<textarea data-fid="${f.id}" data-ftype="textarea" class="dynField dynTextarea" rows="3">${escapeHtml(String(val))}</textarea>`;
  }
  if(type === 'select'){
    const opts = (f.options||[]).map(o => `<option value="${escapeHtml(o)}" ${String(val)===o?'selected':''}>${escapeHtml(o)}</option>`).join('');
    return `<select data-fid="${f.id}" data-ftype="select" class="dynField"><option value="">-</option>${opts}</select>`;
  }
  if(type === 'choice'){
    const opts = f.options && f.options.length ? f.options : ['Yes','No'];
    const btns = opts.map(o => `<button type="button" class="choice-btn${String(val)===o?' selected':''}" data-fid="${f.id}" data-val="${escapeHtml(o)}">${escapeHtml(o)}</button>`).join('');
    return `<div class="choice-group" data-fid="${f.id}" data-ftype="choice" data-current="${escapeHtml(String(val))}">${btns}</div>`;
  }
  return `<input type="text" data-fid="${f.id}" data-ftype="text" class="dynField" value="${escapeHtml(String(val))}">`;
}

// Renders a labeled block (label + input) for a field definition.
function fieldBlockHtml(f, val){
  return `<label>${escapeHtml(f.label)}${f.unit?` (${escapeHtml(f.unit)})`:''}</label>${fieldInputHtml(f, val)}`;
}

// Call after inserting fieldBlockHtml markup into the DOM, to wire up choice-button clicks.
function wireDynFields(container){
  container.querySelectorAll('.choice-group').forEach(group => {
    group.querySelectorAll('.choice-btn').forEach(btn => {
      btn.onclick = () => {
        group.dataset.current = btn.dataset.val;
        group.querySelectorAll('.choice-btn').forEach(b => b.classList.toggle('selected', b === btn));
      };
    });
  });
}

// Reads current values of all .dynField / .choice-group elements within container into valuesObj, keyed by field id.
function collectDynFields(container, valuesObj){
  container.querySelectorAll('.dynField').forEach(el => { valuesObj[el.dataset.fid] = el.value; });
  container.querySelectorAll('.choice-group').forEach(el => { valuesObj[el.dataset.fid] = el.dataset.current || ''; });
}

// Generic editor for a list of field definitions (used by Equipment readings/settings fields, and Custom Tab fields).
// obj[arrName] is the array of {id,label,type,unit,options} being edited in place.
function renderFieldDefRows(containerId, obj, arrName){
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  obj[arrName].forEach((f, idx) => {
    const row = document.createElement('div');
    row.className = 'field-row';
    const needsOptions = f.type === 'select' || f.type === 'choice';
    row.innerHTML = `
      <input type="text" placeholder="Label (e.g. Amount of food)" value="${escapeHtml(f.label||'')}" data-idx="${idx}" data-arr="${arrName}" class="fLabel">
      <select data-idx="${idx}" data-arr="${arrName}" class="fType">
        <option value="text" ${f.type==='text'?'selected':''}>Text (short)</option>
        <option value="textarea" ${f.type==='textarea'?'selected':''}>Text (expandable notes)</option>
        <option value="number" ${f.type==='number'?'selected':''}>Number</option>
        <option value="select" ${f.type==='select'?'selected':''}>Dropdown</option>
        <option value="choice" ${f.type==='choice'?'selected':''}>Tap buttons (e.g. Yes/No)</option>
      </select>
      <input type="text" placeholder="Unit (optional)" value="${escapeHtml(f.unit||'')}" data-idx="${idx}" data-arr="${arrName}" class="fUnit">
      <input type="text" placeholder="Options, comma separated (e.g. Yes,No or Little,Medium,Large)" value="${escapeHtml((f.options||[]).join(','))}" data-idx="${idx}" data-arr="${arrName}" class="fOptions" style="${needsOptions?'':'display:none;'}">
      <button type="button" class="remove-x" data-idx="${idx}" data-arr="${arrName}">✕</button>
    `;
    container.appendChild(row);
  });
  container.querySelectorAll('.fLabel').forEach(el => el.oninput = e => { obj[e.target.dataset.arr][e.target.dataset.idx].label = e.target.value; });
  container.querySelectorAll('.fType').forEach(el => el.onchange = e => {
    obj[e.target.dataset.arr][e.target.dataset.idx].type = e.target.value;
    renderFieldDefRows(containerId, obj, arrName);
  });
  container.querySelectorAll('.fUnit').forEach(el => el.oninput = e => { obj[e.target.dataset.arr][e.target.dataset.idx].unit = e.target.value; });
  container.querySelectorAll('.fOptions').forEach(el => el.oninput = e => {
    obj[e.target.dataset.arr][e.target.dataset.idx].options = e.target.value.split(',').map(s=>s.trim()).filter(Boolean);
  });
  container.querySelectorAll('.remove-x').forEach(el => el.onclick = e => {
    const arr = e.target.dataset.arr, idx = parseInt(e.target.dataset.idx);
    obj[arr].splice(idx,1);
    renderFieldDefRows(containerId, obj, arr);
  });
}

// ---------- SORT HELPERS ----------
const TIMING_ORDER = ['Morning','Afternoon','Evening','Night/Bedtime','As Needed',''];
function sortByMode(list, mode, nameKey){
  const arr = list.slice();
  if(mode === 'az') arr.sort((a,b)=> (a[nameKey]||'').localeCompare(b[nameKey]||''));
  else if(mode === 'timing') arr.sort((a,b)=> TIMING_ORDER.indexOf(a.timing||'') - TIMING_ORDER.indexOf(b.timing||''));
  return arr; // mode === 'added' (default): keep original/array order
}

// ---------- SYNC CALLBACKS ----------
function onSyncPulled(remote){
  // Merge remote collections into local state by id, keeping the newer lastModified
  const mergeArr = (localArr, remoteArr) => {
    const map = new Map(localArr.map(x=>[x.id, x]));
    remoteArr.forEach(r => {
      const existing = map.get(r.id);
      if(!existing || (r.lastModified||0) >= (existing.lastModified||0)) map.set(r.id, r);
    });
    return Array.from(map.values());
  };
  if(remote.patients) state.patients = mergeArr(state.patients, remote.patients);
  if(remote.equipmentDefs) state.equipmentDefs = mergeArr(state.equipmentDefs, remote.equipmentDefs);
  if(remote.equipmentLogs) state.equipmentLogs = mergeArr(state.equipmentLogs, remote.equipmentLogs);
  if(remote.customTabs) state.customTabs = mergeArr(state.customTabs, remote.customTabs);
  if(remote.customTabLogs) state.customTabLogs = mergeArr(state.customTabLogs, remote.customTabLogs);
  if(remote.medications) state.medications = mergeArr(state.medications, remote.medications);
  if(remote.doseLogs) state.doseLogs = mergeArr(state.doseLogs, remote.doseLogs);
  if(remote.injectionLogs) state.injectionLogs = mergeArr(state.injectionLogs, remote.injectionLogs);
  if(remote.activityLog) state.activityLog = mergeArr(state.activityLog, remote.activityLog);
  saveState();
  renderAll();
}

function onSyncStatus(status){
  const dot = document.getElementById('syncDot');
  const text = document.getElementById('syncText');
  if(!dot) return;
  if(status.connected){ dot.className = 'dot green'; }
  else { dot.className = 'dot red'; }
  text.textContent = status.message;
}

document.addEventListener('DOMContentLoaded', init);
