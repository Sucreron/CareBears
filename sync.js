// CareTrack sync.js - talks to Google Apps Script backend
(function(){
  const QUEUE_KEY = 'caretrack_push_queue_v1';
  let apiUrl = '';
  let apiKey = '';
  let onPulled = null;
  let onStatus = null;
  let pullTimer = null;

  function loadQueue(){ try{ return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; }catch(e){ return []; } }
  function saveQueue(q){ localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); }

  function isConfigured(){ return !!(apiUrl && apiKey); }

  function init(url, key, pulledCb, statusCb){
    apiUrl = url; apiKey = key; onPulled = pulledCb; onStatus = statusCb;
    if(pullTimer) clearInterval(pullTimer);
    if(isConfigured()){
      pullTimer = setInterval(() => { pullNow(); flushQueue(); }, 25000);
      flushQueue();
    } else {
      reportStatus(false, 'Not connected — add sync details in Settings');
    }
    window.addEventListener('focus', () => { if(isConfigured()){ pullNow(); flushQueue(); } });
  }

  function reportStatus(connected, message){
    if(onStatus) onStatus({ connected, message });
  }

  function queuePush(collection, record){
    if(!isConfigured()){ reportStatus(false, 'Not connected — saved locally only'); return; }
    const q = loadQueue();
    q.push({ collection, record });
    saveQueue(q);
    flushQueue();
  }

  async function flushQueue(){
    if(!isConfigured()) return;
    let q = loadQueue();
    if(q.length === 0) return;
    try{
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action:'push', key: apiKey, items: q })
      });
      const json = await resp.json();
      if(json.status === 'success'){
        saveQueue([]);
        reportStatus(true, 'Synced just now (' + new Date().toLocaleTimeString() + ')');
      } else {
        reportStatus(false, 'Sync error: ' + (json.message||'unknown'));
      }
    } catch(e){
      reportStatus(false, 'Offline — will retry (' + q.length + ' pending)');
    }
  }

  async function pullNow(){
    if(!isConfigured()) return;
    try{
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action:'pull', key: apiKey })
      });
      const json = await resp.json();
      if(json.status === 'success'){
        if(onPulled) onPulled(json.data);
        reportStatus(true, 'Last pulled ' + new Date().toLocaleTimeString());
      } else {
        reportStatus(false, 'Pull error: ' + (json.message||'unknown'));
      }
    } catch(e){
      reportStatus(false, 'Offline — cannot reach shared sheet');
    }
  }

  async function exportToSheet(patientName, equipmentName, exportData){
    if(!isConfigured()) throw new Error('Sync not configured');
    const resp = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action:'export', key: apiKey, payload: { patientName, equipmentName, exportData } })
    });
    return await resp.json();
  }

  window.CTSync = { init, queuePush, pullNow, flushQueue, isConfigured, exportToSheet };
})();
