'use strict';
let collection,saveQueue=Promise.resolve(),lastQueued='',storageFailed=false,loading=true,formDirty=false,installPrompt=null,registration=null,rawRecovery=null,canExport=false,pendingWrites=0;
let updateRequested=false,updatePreparing=false,reloadReady=false,reloading=false;
const today=()=>EggModel.localDate();
const recentDate=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return EggModel.localDate(d);};
function resetDaily(){if(state.dailyDate!==today()){state.daily=EggModel.daily();state.dailyDate=today();state.selectedDay=today();}}
const toast=message;
message=async text=>{await saveQueue;if(!storageFailed)toast(text);};
function lockEditing(){document.querySelectorAll('#screen input,#screen select,#screen textarea,#screen button[type=submit]').forEach(el=>el.disabled=true);}
function showStorageError(error){lockEditing();storageFailed=true;$('#patient-select').disabled=true;$('#storage-status').textContent='Изменения не сохранены';$('#storage-error').hidden=false;$('#storage-error').innerHTML=`<strong>Не удалось сохранить дневник.</strong><p>${esc(error.message||error)}</p><p>Редактирование остановлено, чтобы не потерять данные. ${canExport?'Скачайте текущую копию перед перезагрузкой.':'Данные прочитать не удалось. Не очищайте данные сайта; восстановите доступ к хранилищу и перезагрузите страницу.'}</p>${canExport?'<button type="button" class="em-wide" data-runtime="export">Скачать текущую копию</button>':''}<button type="button" class="em-wide" data-runtime="reload">Перезагрузить</button>`;}
function persist(){if(loading||storageFailed)return saveQueue;let snapshot,text;try{snapshot=EggModel.validate(collection);text=JSON.stringify(snapshot);}catch(e){showStorageError(e);return saveQueue;}if(text===lastQueued)return saveQueue;lastQueued=text;pendingWrites++;$('#storage-status').textContent='Сохраняем на устройстве…';saveQueue=saveQueue.then(async()=>{try{if(!storageFailed)await DiaryStore.write(snapshot);}catch(e){showStorageError(e);}finally{pendingWrites--;if(!storageFailed&&!pendingWrites)$('#storage-status').textContent='Сохранено на этом устройстве';}});return saveQueue;}
let patientDialogOrigin='today';
function render(next=view){if(next==='patients'){returnRequested=false;if(!loading&&state){if(!patientsDialog.isOpen())patientDialogOrigin=view;patientsDialog.open();}return;}if(next==='patients-return'){render(patientDialogOrigin);if(!loading&&state)patientsDialog.open();return;}if(next==='help'){helpOverlay.open();return;}if(next==='about'){aboutOverlay.open();return;}if(!state)return;aboutOverlay.close(false);if(next!==view)helpOverlay.close(false);resetDaily();view=Object.hasOwn(screens,next)?next:'today';rememberNavigation(view,state.id);const active={entry:'diary',report:'diary',step:'ladder',recipe:'more',chooseRecipe:'plan',recipeChange:'plan',clinicalReview:'plan',doctorTable:'more',progress:'ladder',about:'more',guide:'more',rules:'more',recipes:'more',settings:'more',welcome:'today',profile:'plan',patients:'plan',newPatient:'plan',help:'more'}[view]||view;
 document.querySelectorAll('.nav button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.go===active));if(b.dataset.go===active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 document.querySelector('[data-family-empty]').hidden=storageFailed||state.records.length>0;$('#profile-label').textContent='Изменить профиль';renderPatientSelect();
 $('#screen').innerHTML=screens[view]();$('#author-slot').replaceChildren($('#author-template').content.cloneNode(true));bindScreen();bindRuntime();applyOriginalIcon();if(storageFailed)lockEditing();formDirty=false;persist();refreshUpdateUI();window.scrollTo({top:0});const heading=$('#screen h1, #screen h2');if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}
}
function profileForm(create=false){return (create?'<button type="button" class="textbutton back" data-go="patients-return">← К пациентам</button>':back('today','Назад'))+header('ПАЦИЕНТ',create?'Добавить пациента':'Изменить профиль','У каждого пациента свой дневник, план врача и история рецептов.')+`<form id="patient-form" data-create="${create}">${inputField('Имя или удобное обращение','patientName',create?'':state.name,'text',true,'maxlength="80"')}${inputField('Дата рождения (необязательно)','dob',create?'':state.dob,'date',false,'min="1900-01-01" max="'+today()+'"')}<p class="input-error" id="patient-error" role="alert"></p><button class="em-primary em-wide" type="submit">${create?'Создать отдельный дневник':'Сохранить профиль'}</button></form>`;}
screens.profile=()=>profileForm();screens.newPatient=()=>profileForm(true);
const patientsDialog=FamilyPatients.create({
  accent:'#895122',
  getPatients:()=>collection.patients.map(p=>({id:p.id,name:p.name,details:[p.dob?'Дата рождения: '+new Date(p.dob+'T12:00:00').toLocaleDateString('ru-RU'):'Дата рождения не указана','Записей: '+p.records.length],active:p.id===state.id})),
  onChoose:async id=>{if(loading||storageFailed||patientSwitchBusy||!canLeaveForPatient())return false;await selectPatient(id);return state.id===id;},
  onEdit:async id=>{if(loading||storageFailed||patientSwitchBusy)return false;if(state.id===id&&view==='profile')return true;if(!canLeaveForPatient())return false;await selectPatient(id,'profile');return state.id===id&&view==='profile';},
  onDelete:id=>deletePatient(id,'modal'),
  onAdd:()=>{if(loading||storageFailed||patientSwitchBusy||collection.patients.length>=100)return false;if(view==='newPatient')return true;if(!canLeaveForPatient())return false;render('newPatient');return view==='newPatient';},
});
function canLeaveForPatient(){return !formDirty||confirm('Изменения формы ещё не сохранены. Перейти без сохранения?');}
screens.settings=()=>back('more','Памятка')+header('На вашем устройстве','Данные и установка')+`<div class="family-data" data-app-name="ЕмЯйцо">
<section class="family-data-card" data-family-section="device"><h3>Ваш дневник на этом устройстве</h3><p>Ваши записи хранятся только на вашем устройстве — в браузере или установленном приложении. Мы не отправляем их на серверы и не передаём автору приложения. Регистрация не нужна, облачной синхронизации нет. Чтобы перенести дневники на другое устройство, сохраните резервную копию.</p><p data-family-count></p><p data-family-save role="status">Проверяем сохранение…</p><div class="family-data-patient"><label>Пациент, чей дневник нужно удалить<select data-family-delete-patient aria-label="Пациент, чей дневник нужно удалить"></select></label><p class="family-data-note">Удалятся профиль и записи только выбранного пациента. Дневники остальных останутся. Перед удалением рекомендуем скачать резервную копию.</p><button type="button" data-runtime="delete-patient" class="family-data-button">Удалить дневник пациента</button></div></section>
<section class="family-data-card" data-family-section="install"><h3>Установка приложения</h3><div class="family-install-qr"><button type="button" class="family-qr" data-family-qr data-app-name="ЕмЯйцо" data-app-url="https://maksimkorsunov259-lab.github.io/em-yaytso/" aria-label="Увеличить QR-код приложения ЕмЯйцо" title="Открыть приложение на другом телефоне"><img src="./app-qr.svg" width="90" height="90" alt="QR-код приложения ЕмЯйцо"></button><div><p>Откройте «ЕмЯйцо» на другом телефоне: наведите камеру на QR-код. Нажмите на код, чтобы увеличить.</p><a href="https://maksimkorsunov259-lab.github.io/em-yaytso/" target="_blank" rel="noopener noreferrer">Открыть страницу приложения</a></div></div><p data-family-install-help></p><p class="family-data-note" data-family-install-android><strong>Android:</strong> откройте приложение в Chrome → меню ⋮ → «Установить приложение» или «Добавить на главный экран».</p><p class="family-data-note" data-family-install-ios><strong>iPhone и iPad:</strong> откройте приложение в Safari → «Поделиться» → «На экран Домой» → «Добавить».</p><button type="button" data-runtime="install" class="family-data-button family-data-primary" hidden>Установить приложение</button><p id="install-status" class="family-data-note" role="status"></p></section>
<section class="family-data-card" data-family-section="update"><h3>Обновление и работа без интернета</h3><p>Версия <span id="version">1.0.24</span></p><p id="offline-status" role="status">Подготовка работы без интернета…</p><p class="family-data-note">Для первого открытия нужен интернет. После подготовки дневник доступен без сети; внешние ссылки требуют подключения.</p><button type="button" data-runtime="check-update" class="family-data-button">Проверить обновления</button><button type="button" data-runtime="update" class="family-data-button family-data-primary" hidden>Обновить приложение</button><p id="update-check-status" role="status"></p></section>
<section class="family-data-card" data-family-section="backup"><h3>Резервная копия и перенос данных</h3><p>Копия содержит дневники всех пациентов. Сохраните её перед сменой устройства, переустановкой приложения или очисткой данных браузера.</p><button type="button" data-runtime="export" class="family-data-button family-data-primary">Скачать резервную копию</button><label class="family-data-file">Восстановить из файла<input type="file" id="import-file" accept=".json,application/json"></label><div id="import-preview" class="family-data-preview"></div><p id="import-error" role="status"></p><p class="family-data-note">Файл содержит медицинские сведения без шифрования. Храните его в доступном только вам месте. Подходит только копия приложения «ЕмЯйцо».</p></section>

</div>`;
let pendingImport=null,importSequence=0;
async function exportBackup(){if(!canExport){toast('Данные пока не прочитаны; выгрузка недоступна.');return;}if(rawRecovery){download('em-yaytso-recovery-'+today()+'.json',JSON.stringify(rawRecovery,null,2));toast('Исходные данные выгружены для восстановления.');return;}if(!collection)return;await saveQueue;download('em-yaytso-backup-'+today()+'.json',JSON.stringify({...collection,exportedAt:new Date().toISOString()},null,2));toast(storageFailed?'Копия текущих изменений подготовлена. Хранилище остаётся недоступным.':'Резервная копия всех пациентов подготовлена.');}
let patientSwitchBusy=false;
function renderPatientSelect(){const select=$('#patient-select');select.replaceChildren(...collection.patients.map(q=>new Option(q.name+(q.dob?', '+new Date(q.dob+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):''),q.id)));select.value=state.id;select.disabled=loading||storageFailed||patientSwitchBusy;}
async function selectPatient(id,next='today'){if(loading||storageFailed||patientSwitchBusy)return;if(id===state.id){if(next!=='today')render(next);return;}patientSwitchBusy=true;$('#screen').inert=true;renderPatientSelect();try{await saveQueue;if(storageFailed)return;const p=collection.patients.find(p=>p.id===id);if(!p)return;collection.activePatientId=id;state=p;filter='all';dateFilter='';editId=null;recipeIndex=0;pendingRecipe=null;pendingImport=null;render(next);}finally{patientSwitchBusy=false;$('#screen').inert=false;renderPatientSelect();}}
$('#patient-select').addEventListener('change',async e=>{const id=e.target.value;e.target.value=state.id;if(loading||storageFailed||patientSwitchBusy||id===state.id)return;if(formDirty&&!confirm('Изменения формы ещё не сохранены. Перейти без сохранения?'))return;await selectPatient(id);});
function bindRuntime(){FamilyData.refresh(collection.patients.length,state.name,collection.patients.map(p=>({id:p.id,label:p.name+(p.dob?', '+new Date(p.dob+'T12:00:00').toLocaleDateString('ru-RU'):'')})),collection.activePatientId);FamilyData.syncStorage?.();refreshInstallUI();refreshUpdateCheckUI();if($('#offline-status'))$('#offline-status').textContent=offlineStatus();if($('#patient-form [name=patientName]'))$('#patient-form [name=patientName]').maxLength=80;
 $('#screen')?.querySelectorAll('form input, form select, form textarea').forEach(el=>{el.addEventListener('input',()=>formDirty=true);el.addEventListener('change',()=>formDirty=true);});
 $('#report-question')?.addEventListener('input',e=>{state.reportQuestion=e.target.value;persist();});
 $('#patient-form')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target),name=String(f.get('patientName')).trim(),dob=String(f.get('dob'));if(!name){$('#patient-error').textContent='Укажите имя или удобное обращение.';return;}try{EggModel.date(dob,true);}catch{$('#patient-error').textContent='Проверьте дату рождения.';return;}if(e.target.dataset.create==='true'){if(collection.patients.length>=100)return;const p=EggModel.patient(name,dob);collection.patients.push(p);collection.activePatientId=p.id;state=p;editId=null;filter='all';dateFilter='';}else{state.name=name;state.dob=dob;}render('today');await message('Профиль сохранён.');});
 $('#import-file')?.addEventListener('change',async e=>{pendingImport=null;$('#import-preview').replaceChildren();$('#import-error').textContent='';const f=e.target.files[0],formElement=e.target,sequence=++importSequence;if(!f)return;try{if(f.size>32*1024*1024)throw new Error('Файл больше 32 МБ.');const validated=EggModel.validate(JSON.parse(await f.text()));if(!formElement.isConnected||sequence!==importSequence)return;pendingImport=validated;$('#import-preview').innerHTML=`<div class="em-notice"><strong>ЕмЯйцо. Пациентов: ${pendingImport.patients.length}; ${pendingImport.patients.reduce((n,p)=>n+p.records.length,0)} записей</strong><p>${pendingImport.patients.map(p=>esc(p.name)).join(', ')}</p><button class="family-data-button family-data-primary" data-runtime="import-add">Добавить пациентов из копии</button><button class="family-data-button" data-runtime="import-replace">Заменить все данные</button><button type="button" class="family-data-button" data-runtime="import-cancel">Отмена</button></div>`;}catch(error){if(formElement.isConnected&&sequence===importSequence)$('#import-error').textContent=error.message;}});
}
async function deletePatient(id,returnTo){
 if(loading||storageFailed||patientSwitchBusy)return;
 const patient=collection.patients.find(p=>p.id===id);if(!patient)return;
 if(!confirm('Удалить профиль, план и все записи пациента «'+patient.name+'» на этом устройстве? Другие пациенты останутся. Отменить удаление нельзя. Сначала сохраните резервную копию.'+(formDirty&&state.id===id?' Несохранённые изменения этого профиля тоже будут потеряны.':'')))return;
 patientSwitchBusy=true;const screen=$('#screen');screen.inert=true;renderPatientSelect();
 try{
  await saveQueue;if(storageFailed||!collection.patients.some(p=>p.id===id))return;
  const prior=collection.activePatientId,patients=collection.patients.filter(p=>p.id!==id);
  if(!patients.length)patients.push(EggModel.patient());
  const activePatientId=patients.some(p=>p.id===prior)?prior:patients[0].id;
  const snapshot=EggModel.validate({...collection,patients,activePatientId});
  await DiaryStore.write(snapshot);
  lastQueued=JSON.stringify(snapshot);collection=snapshot;
  state=collection.patients.find(p=>p.id===collection.activePatientId);
  if(prior!==state.id){filter='all';dateFilter='';editId=null;recipeIndex=0;pendingRecipe=null;}
  pendingImport=null;importSequence++;
  patientSwitchBusy=false;if(returnTo==='settings')render('settings');else if(prior!==state.id)render('today');await message('Дневник выбранного пациента удалён.');return true;
 }catch(error){showStorageError(error);if(returnTo==='modal')throw error;return false;}
 finally{patientSwitchBusy=false;screen.inert=false;renderPatientSelect();}
}
// Capture guards run before the prototype's delegated navigation and submit handlers.
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const navigation=b.dataset.go||b.dataset.patient||b.dataset.recipe!==undefined||b.dataset.step!==undefined||b.dataset.edit||b.dataset.editPatient||b.dataset.chooseRecipe;if(formDirty&&navigation&&!['help','patients'].includes(b.dataset.go)&&!confirm('Изменения формы ещё не сохранены. Перейти без сохранения?')){e.preventDefault();e.stopImmediatePropagation();return;}if(storageFailed&&!b.dataset.runtime&&!b.dataset.go&&!b.dataset.recipe&&!b.dataset.step){e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener('submit',e=>{if(storageFailed){e.preventDefault();e.stopImmediatePropagation();toast('Сначала сохраните копию и восстановите доступ к хранилищу.');}},true);
document.addEventListener('input',e=>{if(storageFailed)e.stopImmediatePropagation();},true);
document.addEventListener('change',e=>{if(storageFailed){e.preventDefault();e.stopImmediatePropagation();}},true);
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.patient){await selectPatient(b.dataset.patient);return;}const action=b.dataset.runtime;if(!action)return;if(action==='export'){await exportBackup();return;}if(action==='import-cancel'){importSequence++;pendingImport=null;$('#import-preview').replaceChildren();$('#import-file').value='';$('#import-error').textContent='Восстановление отменено.';return;}if(action==='reload'){if(confirm('Скачайте копию несохранённых изменений перед перезагрузкой. Перезагрузить сейчас?'))location.reload();return;}if(storageFailed)return;
 if(action==='install'){await startInstallation();return;}if(action==='check-update'){await checkAppUpdate();return;}
 if(action==='persistent'){$('#persistence-result').textContent=await navigator.storage?.persist?.()?'Браузер разрешил постоянное хранение. Резервные копии всё равно нужны.':'Браузер не предоставил защиту. Регулярно сохраняйте резервные копии.';}
 if(action==='update'){await activateUpdate();return;}
 if(action==='delete-patient'){await deletePatient(FamilyData.selectedPatient(),'settings');return;}
 if((action==='import-add'||action==='import-replace')&&pendingImport){if(action==='import-add'&&collection.patients.length+pendingImport.patients.length>100){$('#import-error').textContent='Можно хранить до 100 пациентов.';return;}if(!confirm(action==='import-replace'?'Заменить все данные проверенной копией? Сохраните текущую копию перед заменой.':'Добавить пациентов из файла как новые отдельные профили?'))return;const source=pendingImport,sequence=importSequence;await saveQueue;if(storageFailed||source!==pendingImport||sequence!==importSequence)return;const imported=structuredClone(source);if(action==='import-replace'){collection=imported;}else{imported.patients.forEach(p=>{p.id=crypto.randomUUID();});collection.patients.push(...imported.patients);collection.activePatientId=imported.patients[0].id;}state=collection.patients.find(p=>p.id===collection.activePatientId);pendingImport=null;editId=null;filter='all';dateFilter='';render('today');await message('Резервная копия восстановлена.');}
});
window.addEventListener('beforeunload',e=>{if(formDirty||storageFailed||$('#storage-status').textContent.includes('Сохраняем')){e.preventDefault();e.returnValue='';}});
let installBusy=false,installStatus='',offlineError='',updateChecking=false,updateCheckStatus='';
function offlineStatus(){return registration?.active?'Приложение подготовлено для работы без интернета.':offlineError||'Подготовка работы без интернета…';}
function refreshInstallUI(){const b=$('[data-runtime=install]');if(b){b.hidden=!installPrompt||FamilyData.standalone();b.disabled=installBusy;}if($('#install-status'))$('#install-status').textContent=installStatus;FamilyData.refresh();}
async function startInstallation(){if(!installPrompt||installBusy||FamilyData.standalone())return;const prompt=installPrompt;installPrompt=null;installBusy=true;refreshInstallUI();try{await prompt.prompt();const choice=await prompt.userChoice;installStatus=choice.outcome==='accepted'?'Запрос передан браузеру. Дождитесь завершения установки.':'Установка отменена. Дневником можно пользоваться в браузере.';}catch{installStatus='Не удалось запустить установку. Попробуйте меню браузера; дневник остаётся доступен по этой ссылке.';}finally{installBusy=false;refreshInstallUI();}}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;refreshInstallUI();});
window.addEventListener('appinstalled',()=>{installPrompt=null;installStatus='Браузер сообщил об установке. Откройте приложение с главного экрана.';refreshInstallUI();});
function refreshUpdateCheckUI(){const b=$('[data-runtime=check-update]');if(b)b.disabled=updateChecking;if($('#update-check-status'))$('#update-check-status').textContent=updateCheckStatus;}
async function checkAppUpdate(){if(updateChecking)return;updateChecking=true;updateCheckStatus='Проверяем обновления…';refreshUpdateCheckUI();try{if(!navigator.onLine)throw Error('Нет подключения к интернету. Повторите проверку после подключения.');if(!registration)throw Error('Обновления пока недоступны. Повторите открытие с интернетом.');const ready=await AppUpdates.check(registration);updateCheckStatus=ready||reloadReady?'Обновление готово. Нажмите «Обновить приложение».':'Проверка завершена. Готовых обновлений нет.';}catch(e){updateCheckStatus=e.message;}finally{updateChecking=false;refreshUpdateUI();}}
function refreshUpdateUI(){refreshUpdateCheckUI();if($('#offline-status'))$('#offline-status').textContent=offlineStatus();
 const ready=!!registration?.waiting||reloadReady;
 $('#update-banner').hidden=!ready;
 document.querySelectorAll('[data-runtime=update]').forEach(b=>{b.hidden=!ready;b.disabled=loading||storageFailed||updateRequested||updatePreparing;});
}
function updateMessage(text){$('#update-message').textContent=text;}
function reloadUpdatedApp(){if(!reloading){reloading=true;location.reload();}}
async function activateUpdate(){
 if(loading||storageFailed||updateRequested||updatePreparing||(!registration?.waiting&&!reloadReady))return;
 if(formDirty){updateMessage('Сначала сохраните запись или настройки, затем нажмите «Обновить приложение».');return;}
 if(!confirm('Обновить приложение? Сохранённый дневник останется на устройстве.'))return;
 updatePreparing=true;refreshUpdateUI();
 try{
  await saveQueue;
  if(storageFailed||pendingWrites){updateMessage('Не удалось подтвердить сохранение. Проверьте сообщение об ошибке и сохраните резервную копию перед обновлением.');return;}
  if(formDirty){updateMessage('Сначала завершите и сохраните запись, затем повторите обновление.');return;}
  if(!registration?.waiting&&!reloadReady)return;
  updateRequested=true;updateMessage('Обновляем приложение…');
  if(reloadReady)reloadUpdatedApp();else registration.waiting.postMessage({type:'ACTIVATE'});
 }catch{updateRequested=false;updateMessage('Не удалось выполнить обновление. Повторите попытку.');}
 finally{updatePreparing=false;refreshUpdateUI();}
}
async function setupOffline(){
 if(!('serviceWorker'in navigator)){offlineError='Этот браузер не поддерживает работу приложения без интернета.';refreshUpdateUI();return;}
 try{
  let previousController=navigator.serviceWorker.controller,checking=false,lastCheck=0;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
   const next=navigator.serviceWorker.controller;
   if(updateRequested){reloadUpdatedApp();return;}
   if(previousController&&next!==previousController)reloadReady=true;
   previousController=next;refreshUpdateUI();
  });
  registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  const watch=()=>{const worker=registration.installing;if(worker)worker.addEventListener('statechange',refreshUpdateUI);refreshUpdateUI();};
  registration.addEventListener('updatefound',watch);watch();
  await AppUpdates.waitForInstall(registration);
  if($('#offline-status'))$('#offline-status').textContent='Приложение подготовлено для работы без сети.';
  const check=async()=>{if(checking||document.hidden||!navigator.onLine||Date.now()-lastCheck<300000)return;checking=true;lastCheck=Date.now();try{await registration.update();}catch{}finally{checking=false;refreshUpdateUI();}};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});window.addEventListener('online',check);check();
 }catch{offlineError='Не удалось подготовить работу без интернета. Повторите открытие с подключением к сети.';refreshUpdateUI();}
}
async function init(){try{const saved=await DiaryStore.read();canExport=true;rawRecovery=saved;collection=saved?EggModel.validate(saved):EggModel.fresh();rawRecovery=null;state=collection.patients.find(p=>p.id===collection.activePatientId);lastQueued=saved?JSON.stringify(saved):'';loading=false;$('#storage-status').textContent='Сохранено на этом устройстве';render('today');await saveQueue;setupOffline();}catch(e){loading=false;if(!collection){collection=EggModel.fresh();state=collection.patients[0];}storageFailed=true;if(canExport){$('#screen').innerHTML=screens.help();}else{render('help');}showStorageError(new Error('Не удалось прочитать дневник. Существующие данные не перезаписаны. '+e.message));}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state&&!loading){if(state.dailyDate!==today()&&!formDirty)render(view);}});
setInterval(()=>{if(state&&!loading&&!formDirty&&!storageFailed&&state.dailyDate!==today())render(view);},30000);
FamilyData.watchStorage('#storage-status');
init();
