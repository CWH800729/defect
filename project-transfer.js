/* Shared project transfer UI. NAS credentials are supplied only by the backend. */
(function(global){
'use strict';
const API='https://amigo-pyramid-pork.ngrok-free.dev/api/projects';
const LIMIT=512*1024*1024;
const kinds={defect:'缺失追蹤',welding:'電銲記錄',unknown:'其他 ZIP'};
function create(options){
 const $=id=>document.getElementById(id);
 if($('ptRoot'))throw Error('Project transfer UI already mounted');
 const root=document.createElement('div');root.id='ptRoot';
 root.innerHTML=`<style>
 #ptRoot dialog{box-sizing:border-box;width:min(92vw,760px);max-height:85vh;border:1px solid #bcccd4;border-radius:14px;padding:22px;background:#fff;color:#203443;font:16px/1.6 system-ui}
 #ptRoot dialog::backdrop{background:#142e3d88}#ptRoot h3{margin:0 0 12px}#ptRoot .ptActions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
 #ptRoot button{font:inherit;padding:9px 16px;border:1px solid #c8d7de;border-radius:8px;background:#f4f8fa;color:#204254;cursor:pointer}
 #ptRoot button.ptPrimary{background:#127d7b;color:white;border-color:#127d7b}#ptRoot button:disabled{opacity:.5;cursor:default}
 #ptRoot input[type=text]{box-sizing:border-box;width:100%;padding:10px;border:1px solid #bfcfd9;border-radius:8px;font:inherit}
 #ptFiles{max-height:46vh;overflow:auto;margin-top:12px}#ptFiles button{display:block;width:100%;text-align:left;margin:6px 0}#ptFiles small{display:block;color:#607683}
 #ptNameError{color:#ae2733;white-space:pre-wrap}#ptProgress{box-sizing:border-box;padding:10px 20px;background:#eef7f7;color:#154e56;font:15px/1.5 system-ui;white-space:pre-wrap}
 #ptProgress progress{display:block;width:100%;height:9px;margin-top:6px;accent-color:#127d7b}#ptListStatus{white-space:pre-wrap;color:#526c7a}
 </style>
 <dialog id="ptImportDialog"><h3>匯入專案</h3><p>選擇專案來源，匯入前會確認是否取代目前專案。</p><div class="ptActions"><button id="ptImportNas" class="ptPrimary">由 NAS 匯入</button><button id="ptImportDevice">從手機／PC 載入</button><button data-close="ptImportDialog">取消</button></div></dialog>
 <dialog id="ptExportDialog"><h3>匯出專案</h3><p>將完整專案存入 NAS，或下載 ZIP 備份。</p><div class="ptActions"><button id="ptExportNas" class="ptPrimary">直接傳入 NAS</button><button id="ptExportZip">下載 ZIP</button><button data-close="ptExportDialog">取消</button></div></dialog>
 <dialog id="ptNameDialog"><form id="ptNameForm"><h3 id="ptNameTitle">專案名稱</h3><label for="ptName">檔名（可不含 .zip）</label><input id="ptName" type="text" maxlength="176" autocomplete="off" required><p id="ptSourceInfo" style="font-size:13px;overflow-wrap:anywhere"></p><p id="ptNameError" role="alert"></p><div class="ptActions"><button type="submit" class="ptPrimary">確定</button><button type="button" id="ptNameCancel">取消</button></div></form></dialog>
 <dialog id="ptNasDialog"><h3>選擇 NAS 專案 ZIP</h3><p>讀取共用專案資料夾，各網站只能載入相容格式。</p><input type="text" id="ptSearch" placeholder="搜尋檔名" aria-label="搜尋 NAS 檔名"><div class="ptActions"><button id="ptRefresh">重新整理</button><button data-close="ptNasDialog">關閉</button></div><p id="ptListStatus" role="status"></p><div id="ptFiles"></div></dialog>
 <input type="file" id="ptDeviceFile" hidden>
 `;
 document.body.append(root);
 const progress=document.createElement('div');progress.id='ptProgress';progress.hidden=true;
 progress.setAttribute('role','status');progress.setAttribute('aria-live','polite');
 progress.innerHTML='<span id="ptProgressText"></span><progress id="ptProgressBar" max="100" value="0"></progress>';
 const header=document.querySelector('header');if(header)header.after(progress);else root.before(progress);
 const notice=document.createElement('section');notice.id='ptSourceNotice';notice.hidden=true;notice.setAttribute('role','status');notice.style.cssText='margin:10px 16px;padding:12px 15px;border:1px solid #dfbc6a;border-radius:8px;background:#fff8e7;color:#704c10;font:14px/1.6 system-ui;overflow-wrap:anywhere';
 const noticeTitle=document.createElement('strong'),noticeText=document.createElement('div'),noticeActions=document.createElement('div'),noticeRetry=document.createElement('button'),noticeDismiss=document.createElement('button');noticeTitle.id='ptSourceNoticeTitle';noticeText.id='ptSourceNoticeText';noticeActions.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:8px';noticeRetry.type=noticeDismiss.type='button';noticeRetry.id='ptSourceRetry';noticeDismiss.id='ptSourceDismiss';noticeRetry.textContent='重新檢查';noticeDismiss.textContent='保留目前資料';for(const button of [noticeRetry,noticeDismiss])button.style.cssText='font:inherit;padding:5px 10px;border:1px solid #cfb77d;border-radius:6px;background:white;cursor:pointer';noticeActions.append(noticeRetry,noticeDismiss);notice.append(noticeTitle,noticeText,noticeActions);progress.after(notice);
 const controls=(options.controls||[]).map(id=>$(id)).filter(Boolean);
 let busy=false,percent=0,files=[],nameResolve=null,nameBlocked=new Set();
 function report(value,message){
  percent=Math.max(percent,Math.min(100,Math.max(0,Number(value)||0)));
  const rounded=Math.floor(percent),filled=Math.floor(rounded/10);
  progress.hidden=false;
  $('ptProgressText').textContent='['+'■'.repeat(filled)+'□'.repeat(10-filled)+'] '+rounded+'%　'+message;
  $('ptProgressBar').value=percent;
 }
 async function job(fn){
  if(busy){report(percent,'請等待目前作業完成');return}
  busy=true;percent=0;controls.forEach(b=>b.disabled=true);
  try{return await fn()}catch(error){report(percent,'未完成：'+(error.message||'作業失敗'));return false}
  finally{busy=false;controls.forEach(b=>b.disabled=false)}
 }
 function request(method,url,{body=null,type='json',headers={},onProgress=()=>{},uploadProgress=false,timeout=300000}={}){
  return new Promise((resolve,reject)=>{
   const xhr=new XMLHttpRequest();xhr.open(method,url);xhr.responseType=type;xhr.timeout=timeout;
   xhr.setRequestHeader('ngrok-skip-browser-warning','true');xhr.setRequestHeader('X-Project-App',options.app);
   for(const [key,value] of Object.entries(headers))xhr.setRequestHeader(key,value);
   const source=uploadProgress?xhr.upload:xhr;
   source.onprogress=e=>{if(e.lengthComputable&&e.total)onProgress(e.loaded/e.total*100)};
   xhr.onload=()=>{
    let data=xhr.response;
    if(xhr.status<200||xhr.status>=300){
     if(type==='arraybuffer'){try{data=JSON.parse(new TextDecoder().decode(data))}catch{data=null}}
     resolve({status:xhr.status,data});return;
    }
    const header=name=>xhr.getResponseHeader?.(name)||'';
    resolve({status:xhr.status,data,version:header('X-Project-Version'),modified:header('X-Project-Modified'),timestamp:header('X-Project-Timestamp')});
   };
   xhr.onerror=()=>reject(Error('連線中斷。請確認外網與 NAS 服務，並保留目前資料。'));
   xhr.ontimeout=()=>reject(Error('連線逾時。請確認 NAS 是否已有檔案後再試。'));
   xhr.onabort=()=>reject(Error('傳輸已取消'));
   xhr.send(body);
  });
 }
 function readFile(file,onProgress){
  return new Promise((resolve,reject)=>{const reader=new FileReader;
   reader.onprogress=e=>{if(e.lengthComputable&&e.total)onProgress(e.loaded/e.total*100)};
   reader.onload=()=>{onProgress(100);resolve(reader.result)};
   reader.onerror=()=>reject(Error('無法讀取裝置檔案'));reader.readAsArrayBuffer(file);
  });
 }
 function askName(delivery,{warning='',blocked=new Set()}={}){
  return new Promise(resolve=>{
   nameResolve=resolve;$('ptNameTitle').textContent=delivery==='nas'?'設定傳入 NAS 的檔名':'下載 ZIP 檔名';
   nameBlocked=blocked;let suggested=options.defaultName().replace(/\.zip$/i,'');if(blocked.has((suggested+'.zip').toLowerCase()))suggested+='-另存'+fileTimestamp();
   $('ptName').value=suggested;
   const source=options.getSource?.();$('ptSourceInfo').textContent=source?'來源：'+source.name+'｜匯入版本時間：'+(source.timestamp||source.remote?.timestamp||(source.modified?new Date(source.modified).toLocaleString('zh-TW'):'')):'新專案';
   $('ptNameError').textContent=warning;$('ptNameDialog').showModal();$('ptName').focus();
  });
 }
 function cancelName(){if(nameResolve){const resolve=nameResolve;nameResolve=null;resolve(null)}$('ptNameDialog').close()}
 $('ptNameCancel').onclick=cancelName;$('ptNameDialog').addEventListener('cancel',e=>{e.preventDefault();cancelName()});
 $('ptNameForm').onsubmit=e=>{
  e.preventDefault();let name=$('ptName').value.trim().replace(/\.zip$/i,'');
  if(!name||/[<>:"/\\|?*\x00-\x1f]/.test(name)||/[. ]$/.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)){
   $('ptNameError').textContent='請輸入有效檔名，不可包含路徑或特殊符號。';return;
  }
  if(name.length>172){$('ptNameError').textContent='檔名太長，請縮短。';return}
  if(nameBlocked.has((name+'.zip').toLowerCase())){$('ptNameError').textContent='來源檔案已變更或無法確認版本，請使用不同檔名另存';return}
  const resolve=nameResolve;nameResolve=null;$('ptNameDialog').close();resolve(name+'.zip');
 };
 function fileTimestamp(){const d=new Date();return d.getFullYear()+[d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes(),d.getSeconds()].map(n=>String(n).padStart(2,'0')).join('')}

 let sourceCheckSequence=0;
 const sourceIdentity=()=>JSON.stringify(options.getSource?.()||null);
 function clearSourceNotice(){sourceCheckSequence++;notice.hidden=true;noticeRetry.disabled=false;noticeDismiss.hidden=false}
 function sourceTime(source){const modified=Number(source?.modified);if(Number.isFinite(modified)&&modified>0)return new Date(source?.kind==='device'?modified:modified*1000).toLocaleString('zh-TW',{hour12:false});const value=String(source?.timestamp||'');return /^\d{14}$/.test(value)?value.slice(0,4)+'/'+value.slice(4,6)+'/'+value.slice(6,8)+' '+value.slice(8,10)+':'+value.slice(10,12)+':'+value.slice(12):'未記錄'}
 function sourceSize(source){return typeof source?.size==='number'&&Number.isFinite(source.size)?source.size.toLocaleString('zh-TW')+' B':'未記錄'}
 function showSourceNotice(state,title,text){notice.dataset.state=state;noticeTitle.textContent=title;noticeText.textContent=text;notice.hidden=false;noticeRetry.disabled=state==='checking';noticeDismiss.hidden=state==='checking'}
 function localFingerprint(source=options.getSource?.()){return source?.kind==='device'&&source.app===options.app&&/^[a-f0-9]{64}$/i.test(source.sha256||'')&&Number.isSafeInteger(source.size)&&source.size>0?source:null}
 function sameLocalContent(local,current){return !!local&&current?.app===options.app&&current.size===local.size&&typeof current.sha256==='string'&&current.sha256.toLowerCase()===local.sha256.toLowerCase()}
 function matchedRemote(name,current){return {kind:'nas',app:options.app,name,version:current.version,size:current.size,modified:current.modified,timestamp:current.timestamp}}
 async function inspectLoadedSource(){
  const source=options.getSource?.(),identity=sourceIdentity(),local=localFingerprint(source),remote=remoteSource();let original=null;
  if(remote){const current=await statFile(remote.name);original={state:current?'changed':'removed',source,identity,remote,current,name:remote.name,baseline:remote};if(current?.version===remote.version&&current.app===options.app)return {...original,state:'unchanged'}}
  if(local){
   const names=[...new Set([local.name,remote?.name].filter(name=>typeof name==='string'&&/\.zip$/i.test(name)))];let difference=null,unsupported=false;
   for(const name of names){const current=await statFile(name,{fingerprint:true});if(!current)continue;if(sameLocalContent(local,current))return {state:'unchanged',source,identity,remote:matchedRemote(name,current),current,name,baseline:local,localMatched:true};if(!current.sha256&&current.app===options.app)unsupported=true;else difference??={state:'changed',source,identity,remote:null,current,name,baseline:local};}
   if(original)return original;if(difference)return difference;return {state:unsupported?'unverifiable':'unmatched',source,identity,remote:null,name:local.name,baseline:local};
  }
  return original||{state:'unverifiable',source,identity,remote:null};
 }
 async function checkLoadedSource(){
  const sequence=++sourceCheckSequence,identity=sourceIdentity(),source=options.getSource?.();
  if(!source&&!options.hasProject?.()){notice.hidden=true;notice.dataset.state='empty';return {state:'empty'}}
  if(!remoteSource()&&!localFingerprint(source)){showSourceNotice('unverifiable','目前專案沒有可核對的來源資料',source?.name?'來源：'+source.name+'。未記錄 NAS 版本或本機檔案內容指紋；請重新匯入原始檔案，目前工作資料不變。':'此專案僅有本機資料或屬於舊版備份。請確認使用最新專案；目前資料不變。');return {state:'unverifiable'}}
  showSourceNotice('checking','正在核對已載入檔案與 NAS 版本…',source?.name||'');
  try{
   const result=await inspectLoadedSource();
   if(sequence!==sourceCheckSequence||identity!==sourceIdentity()){if(sequence===sourceCheckSequence)notice.hidden=true;return {state:'superseded'}}
   const baseline=result.baseline||result.remote||source,current=result.current,name=result.name||source?.name||'';
   if(result.state==='removed'){showSourceNotice('removed','提醒：NAS 來源檔案已移除或更名','來源：'+name+'。載入時修改時間：'+sourceTime(baseline)+'；大小：'+sourceSize(baseline)+'。目前工作資料保留，請確認來源或另存新檔。');return {state:'removed'}}
   if(result.state==='changed'){showSourceNotice('changed','提醒：NAS 檔案與載入時內容不同','來源：'+name+'。載入時：'+sourceTime(baseline)+'，'+sourceSize(baseline)+'；NAS 目前：'+sourceTime(current)+'，'+sourceSize(current)+'。檔案已被更新或內容不同，建議重新匯入或另存。目前工作資料不會被取代。');return {state:'changed'}}
   if(result.state==='unmatched'){showSourceNotice('unmatched','已記錄本機匯入檔案，尚未找到 NAS 同名檔案','來源：'+name+'；大小：'+sourceSize(source)+'。匯出時會再次核對所選目的檔案；內容相同可確認覆蓋，不會一律要求另存。');return {state:'unmatched'}}
   if(result.state==='unverifiable'){showSourceNotice('unverifiable','暫時沒有足夠資訊核對來源','NAS 尚未提供內容指紋，或備份沒有可核對的來源資料。請重新檢查或改由 NAS 匯入；目前資料保留。');return {state:'unverifiable'}}
   notice.hidden=true;notice.dataset.state='unchanged';noticeRetry.disabled=false;return {state:'unchanged'};
  }catch(error){if(sequence!==sourceCheckSequence||identity!==sourceIdentity()){if(sequence===sourceCheckSequence)notice.hidden=true;return {state:'superseded'}}showSourceNotice('unavailable','暫時無法確認 NAS 來源版本','來源：'+(source?.name||'')+'。NAS 或網路暫時無法連線，不能判定是否已更新；目前資料保留，可稍後重新檢查。');return {state:'unavailable'}}
 }

 noticeRetry.onclick=()=>{void checkLoadedSource()};noticeDismiss.onclick=clearSourceNotice;
 window.addEventListener('pageshow',event=>{if(event.persisted)void checkLoadedSource()});

 function remoteSource(){const source=options.getSource?.();const remote=source?.kind==='nas'?source:source?.remote;return remote&&remote.app===options.app&&typeof remote.name==='string'&&typeof remote.version==='string'&&remote.version?remote:null}
 async function statFile(name,{fingerprint=false}={}){const result=await request('GET',API+'?action=stat&app='+options.app+'&name='+encodeURIComponent(name)+(fingerprint?'&fingerprint=sha256':''),{timeout:fingerprint?60000:10000});if(result.data?.versioning!==1)throw Error('NAS 尚未支援版本檢查，請下載 ZIP 備份');if(result.status===404)return null;if(result.status!==200||!result.data?.version)throw Error(result.data?.message||'無法確認 NAS 檔案版本');return result.data}
 async function upload(blob,name,expected,overwrite){const headers={'Content-Type':'application/zip','X-Defect-Export':'1','X-Defect-Filename':encodeURIComponent(name),'X-Project-Expected-Version':expected};if(overwrite)headers['X-Defect-Overwrite']='1';const response=await request('POST',API,{body:blob,headers,uploadProgress:true,onProgress:p=>report(60+p*.35,'上傳 '+name)});report(95,'正在等待 NAS 寫入完成…');if([409,412,428].includes(response.status))return {conflict:true,message:response.data?.message||'檔案已被其他人更新，請另存新檔'};if(response.status!==200||response.data?.ok!==true)throw Error(response.data?.message||'NAS 上傳失敗');return response.data}
let deltaCapability;
 async function supportsDelta(){if(!options.prepareDelta||!options.buildDelta)return false;if(deltaCapability!==undefined)return deltaCapability;const r=await request('GET',API+'?action=capabilities&app='+options.app,{timeout:10000});if(r.status===200)return deltaCapability=r.data?.deltaProtocol===1;if([400,404].includes(r.status))return deltaCapability=false;throw Error(r.data?.message||'無法核對 NAS 差異上傳能力')}
 async function uploadDelta(pack,name,expected,overwrite){const headers={'X-Defect-Export':'1','X-Defect-Filename':encodeURIComponent(name),'X-Project-Expected-Version':expected};if(overwrite)headers['X-Defect-Overwrite']='1';let result;for(let retry=0;retry<60;retry++){result=await request('POST',API+'?action=diff',{body:JSON.stringify({protocol:1,inventory:pack.inventory,project:pack.project,source:pack.source}),headers:{...headers,'Content-Type':'application/json'}});if(result.status!==503||!result.data?.retryable)break;report(5,'NAS 正在核對來源，稍後自動重試…');await new Promise(resolve=>setTimeout(resolve,1000))}if([409,412,428].includes(result.status))return {conflict:true,message:result.data?.message||'來源版本已變更'};if(result.status!==200||result.data?.deltaProtocol!==1)throw Error(result.data?.message||'差異核對失敗');const diff=result.data;report(10,'沿用 '+diff.reusedPhotos+' 張照片，新增 '+diff.missingPhotos.length+' 張');const blob=await options.buildDelta(pack,diff,(p,msg)=>report(10+p*.45,msg));if(!(blob instanceof Blob)||blob.size>LIMIT)throw Error('差異資料過大或無法封裝');const uploaded=await request('POST',API+'?action=delta',{body:blob,headers:{...headers,'Content-Type':'application/zip'},uploadProgress:true,onProgress:p=>report(55+p*.4,'上傳異動資料 '+name)});if([409,412,428].includes(uploaded.status))return {conflict:true,message:uploaded.data?.message||'來源版本已變更'};if(uploaded.status!==200||uploaded.data?.ok!==true)throw Error(uploaded.data?.message||'差異上傳失敗');return {...uploaded.data,differential:true,uploadedBytes:blob.size}}
  async function exportFile(delivery,context){
  if(busy)return;
  return job(async()=>{
   let remote=remoteSource();const local=localFingerprint(),blocked=new Set();let warning='',unchanged=false;
   if(remote||local){report(0,'核對匯入檔案與 NAS 來源…');try{const result=await inspectLoadedSource();remote=result.remote;unchanged=result.state==='unchanged';if(['changed','removed'].includes(result.state)){warning='NAS 檔案已被更新或與匯入時內容不同，請另存新檔。';if(delivery==='nas'&&result.name)blocked.add(result.name.toLowerCase())}else if(result.state==='unverifiable')warning='暫時無法核對來源；匯出時會再次檢查目的檔案。'}catch(error){warning='目前無法核對 NAS 來源；匯出時會再次檢查目的檔案。'}}
   let name=await askName(delivery,{warning,blocked});if(!name)return false;let blob=null,deltaPack=null;const useDelta=delivery==='nas'&&await supportsDelta();
   for(;;){
    let expected='missing',overwrite=false;
    if(delivery==='nas'){
     const target=await statFile(name,{fingerprint:!!local});
     if(target){
      if((remote&&unchanged&&name.toLowerCase()===remote.name.toLowerCase()&&target.version===remote.version)||sameLocalContent(local,target)){if(!confirm('NAS 目的檔案與匯入來源核對一致，是否覆蓋？')){report(percent,'已取消覆蓋，NAS 原檔案保持不變');return false}expected=target.version;overwrite=true}
      else{blocked.add(name.toLowerCase());name=await askName(delivery,{blocked,warning:'此檔案已被更新、屬於其他專案，或沒有可核對的匯入版本。請另存不同檔名。'});if(!name)return false;continue}
     }
    }
    const deltaSaved=useDelta?await uploadDelta(deltaPack||=await options.prepareDelta((p,msg)=>report(p*.08,msg)),name,expected,overwrite):null;
    if(!useDelta&&!blob){report(0,'正在整理完整專案…');const cap=delivery==='nas'?60:99;blob=await options.buildZip((p,message)=>report(p*cap/100,message||'正在產生 ZIP'),context);if(!(blob instanceof Blob))throw Error('ZIP 產生失敗')}
    if(delivery!=='nas'){options.download(blob,name);report(100,'ZIP 已產生並交付瀏覽器下載　'+name);return true}
    if(blob&&blob.size>LIMIT)throw Error('ZIP 超過 512 MB，請改用下載 ZIP');
    const saved=deltaSaved||await upload(blob,name,expected,overwrite);
    if(saved.conflict){blocked.add(name.toLowerCase());name=await askName(delivery,{blocked,warning:saved.message+'。請另存不同檔名。'});if(!name)return false;continue}
    if(saved.version){try{const source={kind:'nas',app:options.app,name,version:saved.version,size:saved.size??blob?.size??0,modified:Number(saved.modified),timestamp:saved.timestamp,importedAt:new Date().toISOString()};if(saved.differential)await options.afterDeltaSave?.(source,deltaPack);await options.setSource?.(source);clearSourceNotice()}catch{report(100,'已傳入 NAS，但本機版本記錄儲存失敗；下次請重新匯入　'+name);return true}}
    report(100,saved.differential?'已差異更新 NAS　'+name+'，新增照片 '+saved.uploadedPhotos+' 張，沿用 '+saved.reusedPhotos+' 張，移除 '+saved.removedPhotos+' 張':'已傳入 NAS　'+name+(saved.version?'':'（未取得版本，下次請重新匯入）'));return true;
   }
  });
 }
 async function applyFile(file,buffer,base,source=null){
  report(base,'正在檢查及還原專案…');
  const result=await options.importProject(file,(p,message)=>report(base+(99-base)*p/100,message||'正在還原專案'),buffer);
  if(result===false){report(percent,'已取消匯入，目前專案保持不變');return false}
  const prior=remoteSource();if(source?.kind==='device')source={...source,remote:prior};await options.setSource?.(source||{kind:'device',app:options.app,name:file.name,size:file.size,modified:file.lastModified,importedAt:new Date().toISOString(),remote:prior});
  clearSourceNotice();report(100,'已匯入專案　'+file.name);return true;
 }
 async function importFile(file){
  if(!file)return;
  return job(async()=>{
   report(0,'正在讀取裝置檔案…');
   const buffer=await readFile(file,p=>report(p*.2,'讀取 '+file.name));
   report(20,'記錄本機檔案內容指紋…');let sha256='';try{if(global.crypto?.subtle){const value=await global.crypto.subtle.digest('SHA-256',buffer);sha256=[...new Uint8Array(value)].map(n=>n.toString(16).padStart(2,'0')).join('')}}catch{}
   return applyFile(file,buffer,22,{kind:'device',app:options.app,name:file.name,size:file.size,modified:file.lastModified,sha256,importedAt:new Date().toISOString()});
  });
 }
 function renderFiles(){
  const box=$('ptFiles');box.replaceChildren();
  const term=$('ptSearch').value.trim().toLowerCase();
  const shown=files.filter(f=>f.app===options.app&&f.name.toLowerCase().includes(term));
  for(const file of shown){
   const button=document.createElement('button');button.type='button';button.dataset.filename=file.name;
   button.disabled=file.app!==options.app;
   const label=document.createElement('strong');label.textContent=file.name;
   const info=document.createElement('small');info.textContent=(kinds[file.app]||kinds.unknown)+'　'+(file.size/1024/1024).toFixed(2)+' MB　'+new Date(file.modified*1000).toLocaleString('zh-TW',{hour12:false});
   button.append(label,info);
   button.onclick=()=>{$('ptNasDialog').close();importNas(file)};
   box.append(button);
  }
  $('ptListStatus').textContent=shown.length?'共 '+shown.length+' 個專案 ZIP':'目前沒有符合的專案 ZIP';
 }
 async function refreshFiles(){
  const outcome=await job(async()=>{
   files=[];$('ptFiles').replaceChildren();
   report(0,'讀取 NAS 共用資料夾…');$('ptListStatus').textContent='讀取中…';
   const result=await request('GET',API+'?action=list&app='+options.app,{onProgress:p=>report(p*.99,'讀取 NAS 清單')});
   if(result.status!==200||result.data?.ok!==true)throw Error(result.data?.message||'NAS 清單讀取失敗');
   files=result.data.files||[];renderFiles();report(100,'NAS 清單已更新');
  });
  if(outcome===false)$('ptListStatus').textContent=$('ptProgressText').textContent;
 }
 async function importNas(file){
  if(!file||file.app!==options.app)throw Error('這份 ZIP 與本站專案格式不符，已停止匯入');
  return job(async()=>{
   if(options.importCore){
    report(0,'先載入平面圖與點位，照片按需下載…');
    const url=API+'?action=core&app='+options.app+'&name='+encodeURIComponent(file.name)+(file.version?'&version='+encodeURIComponent(file.version):'');let response;
    for(let retry=0;retry<60;retry++){response=await request('GET',url,{onProgress:p=>report(p*.6,'讀取平面圖與點位')});if(response.status!==503||!response.data?.retryable)break;report(1,'NAS 正在自動整理照片索引，無需人工操作…');await new Promise(resolve=>setTimeout(resolve,1500))}
    if(response.status===200&&response.data?.assetProtocol===1){const data=response.data;if(data.project?.format!==(options.app==='defect'?'defect-tracker-v1':'welding-tracker-v1')||data.name!==file.name||(file.version&&data.version!==file.version))throw Error('專案格式、檔名或版本不符，請重新整理清單');const source={kind:'nas',app:options.app,name:file.name,version:data.version,size:data.size,modified:data.modified,timestamp:data.timestamp,importedAt:new Date().toISOString()};const result=await options.importCore(data.project,source,(p,msg)=>report(60+p*.39,msg));if(result===false){report(percent,'已取消匯入，目前專案保持不變');return false}await options.setSource?.(source);clearSourceNotice();report(100,'平面圖與點位已載入，照片按需下載；完整離線下載可補齊全部照片');return true}
    const oldService=/僅供電[銲焊]專案/.test(String(response.data?.message||''));if(!oldService&&!(response.status===400&&response.data?.message==='操作不正確'))throw Error(response.data?.message||'專案資料讀取失敗；請保留目前資料');
    report(0,'NAS 尚未啟用缺失照片分段讀取，暫以完整 ZIP 匯入…');
   }
   report(0,'正在從 NAS 下載 '+file.name);
   const url=API+'?action=download&app='+options.app+'&name='+encodeURIComponent(file.name);
   const response=await request('GET',url,{type:'arraybuffer',onProgress:p=>report(p*.45,'從 NAS 讀取 '+file.name)});
   if(response.status!==200)throw Error(response.data?.message||'NAS 專案讀取失敗');
   if(file.version&&file.version!==response.version)throw Error('專案版本已變更，請重新整理清單');
   const source={kind:'nas',app:options.app,name:file.name,version:response.version||'',size:response.data.byteLength,modified:Number(response.modified),timestamp:response.timestamp||'',importedAt:new Date().toISOString()};
   return applyFile(new File([response.data],file.name,{type:'application/zip',lastModified:Number(response.modified)*1000||Date.now()}),response.data,45,source);
  });
 }

 function chooseImport(){if(!busy)$('ptImportDialog').showModal()}
 function chooseExport(){if(!busy)$('ptExportDialog').showModal()}
 $('ptImportNas').onclick=()=>{$('ptImportDialog').close();$('ptNasDialog').showModal();refreshFiles()};
 $('ptImportDevice').onclick=()=>{$('ptImportDialog').close();$('ptDeviceFile').click()};
 $('ptDeviceFile').accept=options.accept||'.zip';
 $('ptDeviceFile').onchange=e=>{const file=e.target.files[0];e.target.value='';importFile(file)};
 $('ptExportNas').onclick=()=>{$('ptExportDialog').close();exportFile('nas')};
 if(options.importCore){$('ptExportZip').textContent='完整離線下載 ZIP';$('ptExportDialog').querySelector('p').textContent='完整專案會自動補齊全部照片後，再存入 NAS 或下載 ZIP。';$('ptNasDialog').querySelector('p').textContent='先讀取平面圖與點位，照片按需下載。既有 ZIP 由服務自動整理，無需解壓。'}
 $('ptExportZip').onclick=()=>{$('ptExportDialog').close();exportFile('zip')};
 $('ptRefresh').onclick=refreshFiles;
 $('ptSearch').oninput=renderFiles;
 root.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>$(button.dataset.close).close());
 return {chooseImport,chooseExport,importFile,exportFile,report,refreshFiles,importNas,checkLoadedSource,getSource:()=>options.getSource?.()||null,isBusy:()=>busy};
}
global.ProjectTransfer={create};
})(window);


