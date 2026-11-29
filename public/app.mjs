import {emptyState,advance,readback,phasePrompt,prompts,money,total,capturedSpeech} from './engine.mjs';

const $=id=>document.getElementById(id);
const storageKey='kaamlekha.round2.v1';
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
const synthesis=window.speechSynthesis;
let state=emptyState(), history=[], lang='hi', storageOK=true, viewed=null;
let active=null, recognitionTimer=null, voiceToken=0, speaking=false, speechTimer=null, lastResponse='';
let captureBuffer='', finishing=false, finishTimer=null;

try {
  const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
  if(saved && Array.isArray(saved.history) && saved.state && ['home','draft','worker-review','customer-review','active','final-review','completed'].includes(saved.state.phase)){
    state=saved.state;history=saved.history;lang=saved.lang==='en'?'en':'hi';
  }
} catch { storageOK=false; }

function persist() {
  try {localStorage.setItem(storageKey,JSON.stringify({state,history,lang}));storageOK=true;}
  catch {storageOK=false; $('micState').textContent='Local storage unavailable. Download the summary before closing.';}
}

const labels={home:['Start a new job','Ready'],draft:['Describe the work','Draft'], 'worker-review':['Review proposed charges','Worker review'], 'customer-review':['Hand the phone to the customer','Customer approval'],active:['Update your job','Approved work'], 'final-review':['Check the final amount','Final review'],completed:['Job completed','Saved']};
const examples={
  home:{hi:'नया जॉब शुरू करो',en:'Start a new job'},
  draft:{hi:'Kitchen ka switchboard replace karna hai, labour charge 300 rupaye, material alag.',en:'Replace the kitchen switchboard, labour charge 300 rupees, materials separate.'},
  'worker-review':{hi:'हाँ सही है  ·  या: 250 नहीं 350 रुपये',en:'Yes, I confirm  ·  or: 250 change to 350'},
  'customer-review':{hi:'हाँ मंजूर है  ·  या: मंजूर नहीं',en:'I approve  ·  or: I disagree'},
  active:{hi:'सामान के 250 रुपये जोड़ो  ·  या: काम हो गया, फाइनल हिसाब बताओ',en:'Add material 250 rupees  ·  or: Complete job, final total'},
  'final-review':{hi:'हाँ सही है  ·  या: मंजूर नहीं',en:'Yes, I confirm  ·  or: I disagree'},
  completed:{hi:'नया जॉब शुरू करो',en:'Start a new job'},
};

function element(tag, text, cls) {
  const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;
}

function item(label,value){const row=element('div',undefined,'item');row.append(element('span',label),element('strong',value));return row;}

function cardSection(card,title,kind){
  const box=element('section',undefined,'card-section '+kind);
  box.append(element('h3',title),element('p',card.scope||'Work not specified','card-scope'));
  box.append(item('Labour / मजदूरी',card.labour===null?'Not set':money(card.labour)));
  if(!card.materials.length)box.append(item('Materials / सामान',card.materialsPending?'Not determined':money(0)));
  else for(const m of card.materials)box.append(item(m.description,money(m.amount)));
  const sum=element('div',undefined,'total');sum.append(element('span',card.materialsPending?'Running total':'Total'),element('span',money(total(card))));box.append(sum);
  return box;
}

function renderCard(){
  const body=$('cardBody');body.replaceChildren();
  const card=viewed||state.job, proposal=viewed?null:state.proposal;
  if(!card&&!proposal)body.append(element('div','Your job card will appear here after you speak.','empty'));
  if(card){
    const title=card.completedAt?'Completed job · agreed charges':'Customer-approved charges';
    body.append(cardSection(card,title,'confirmed'));
    if(card.approvals?.length){
      const details=element('details',undefined,'approval');details.append(element('summary',`${card.approvals.length} recorded approval${card.approvals.length===1?'':'s'}`));
      for(const a of card.approvals){details.append(element('p',`${new Date(a.at).toLocaleString('en-IN')} · ${a.kind} · labour ${money(a.labour)} · total ${money(a.total)}${a.materialsPending?' (materials pending)':''}`));}
      body.append(details);
    }
  }
  if(proposal){const box=cardSection(proposal.card,'Pending proposal — not yet agreed','pending');box.append(element('p',proposal.workerReviewedAt?'Worker reviewed; waiting for customer approval.':'Worker review required.','muted'));body.append(box);}
  $('download').disabled=!card?.completedAt;
  $('print').disabled=!card?.completedAt;
  $('approvalNote').textContent=storageOK?'Worker review and customer approval are separate. Pending charges do not change an agreed job.':'Local storage unavailable. Download completed summaries before leaving.';
}

function renderHistory(){
  const list=$('historyList');list.replaceChildren();$('count').textContent=String(history.length);
  if(!history.length){list.append(element('div','No completed job cards yet.','empty'));return;}
  for(const card of [...history].reverse()){
    const record=element('article',undefined,'history-record');const left=element('div');left.append(element('p',card.scope,'card-scope'),element('p',`${money(total(card))} · ${new Date(card.completedAt).toLocaleDateString('en-IN')}`,'muted'));
    const actions=element('div',undefined,'actions');const open=element('button','View summary','secondary');open.onclick=()=>{viewed=card;showWorkspace();render();};const save=element('button','Download','primary');save.onclick=()=>download(card);actions.append(open,save);record.append(left,actions);list.append(record);
  }
}

function render(){
  $('language').value=lang;
  $('heading').textContent=viewed?'Saved job summary':labels[state.phase][0];$('phaseLabel').textContent=viewed?'History':labels[state.phase][1];
  $('roleLabel').textContent=viewed?'Read-only history':state.phase==='customer-review'?'Customer · ग्राहक':'Worker · काम करने वाले';
  $('example').textContent=viewed?'Return to workspace to continue.':examples[state.phase][lang];
  $('response').textContent=viewed?summaryText(viewed,lang):(lastResponse||readback(state,lang,phasePrompt(state)));
  $('newJob').hidden=!viewed&&state.phase!=='completed';$('newJob').textContent=viewed?'Return to current workspace':'New job workspace';
  renderCard();renderHistory();updateControls();
}

function showWorkspace(){ $('history').hidden=true;$('workspace').hidden=false;$('goHome').classList.add('active');$('goHistory').classList.remove('active');$('goHome').setAttribute('aria-current','page');$('goHistory').removeAttribute('aria-current'); }
function showHistory(){ if(active||speaking||captureBuffer)return; $('workspace').hidden=true;$('history').hidden=false;$('goHistory').classList.add('active');$('goHome').classList.remove('active');$('goHistory').setAttribute('aria-current','page');$('goHome').removeAttribute('aria-current');renderHistory(); }

function summaryText(card,language){
  const hi=language==='hi', materials=card.materials.reduce((a,m)=>a+m.amount,0);
  return `${card.scope}. ${hi?`मजदूरी ${card.labour/100} रुपये। सामान ${materials/100} रुपये। कुल ${total(card)/100} रुपये।`:`Labour ${card.labour/100} rupees. Materials ${materials/100} rupees. Total ${total(card)/100} rupees.`}`;
}

function download(card){
  if(!card?.completedAt)return;
  const lines=['KAAMLEKHA — COMPLETED JOB CARD','Prototype · non-binding self-declared acknowledgements','',`Job reference: ${card.id}`,`Created: ${card.createdAt}`,`Completed: ${card.completedAt}`,`Work: ${card.scope}`,`Labour: ${money(card.labour)}`,...(card.materials.length?card.materials.map(m=>`${m.description}: ${money(m.amount)}`):['Materials: ₹0']),`TOTAL: ${money(total(card))}`,'','Approval history:',...card.approvals.map(a=>`${a.at} — ${a.kind} — labour ${money(a.labour)}, material ${a.materialsPending?'not determined':money(a.materials.reduce((s,m)=>s+m.amount,0))}, ${a.materialsPending?'running total':'total'} ${money(a.total)}`),'','Not a payment receipt or verified signature.'];
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));const a=element('a');a.href=url;a.download=`KaamLekha-${card.id.slice(0,8)}.txt`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function process(text,source){
  if(viewed||active||speaking||captureBuffer)return;
  $('transcript').textContent=`${source==='voice'?'Voice':'Typed fallback'}: ${text}`;
  const result=advance(state,text);state=result.state;
  if(state.phase==='completed'&&state.job&&!history.some(j=>j.id===state.job.id))history.push(JSON.parse(JSON.stringify(state.job)));
  lastResponse=readback(state,lang,result.message);persist();render();speak(lastResponse);
}

function updateControls(){
  const busy=!!active||speaking||!!captureBuffer;
  $('mic').disabled=finishing||speaking||!Recognition||!window.isSecureContext||!$('consent').checked||!!viewed;
  $('mic').classList.toggle('listening',!!active);$('micLabel').textContent=finishing?'Finishing…':active?'Tap to finish':speaking?'Speaking…':captureBuffer?'Tap to continue':'Tap to speak';
  $('mic').setAttribute('aria-label',active?'Finish and use captured speech':captureBuffer?'Continue speaking':'Start microphone');
  $('stop').disabled=finishing||(!active&&!captureBuffer);$('stop').textContent=active?'Finish & use speech':'Use captured speech';
  $('cancelCapture').disabled=!active&&!captureBuffer;
  $('replay').disabled=busy||!synthesis;$('silence').disabled=!speaking;
  $('send').disabled=busy||!!viewed;$('typedText').disabled=busy||!!viewed;$('language').disabled=busy||!!viewed;
  $('goHome').disabled=busy;$('goHistory').disabled=busy;$('historyBack').disabled=busy;$('newJob').disabled=busy;$('consent').disabled=busy;
  if(!Recognition||!window.isSecureContext)$('micState').textContent='Voice recognition unavailable. Use Chrome on localhost or HTTPS, or the labelled typed fallback.';
}

function stopSpeech(){
  voiceToken++;clearTimeout(speechTimer);if(synthesis)synthesis.cancel();speaking=false;updateControls();
}

function speak(text){
  if(!synthesis||active||captureBuffer||!text)return;
  stopSpeech();const voices=synthesis.getVoices();const locale=lang==='hi'?'hi-IN':'en-IN';
  const voice=voices.find(v=>v.lang.toLowerCase()===locale.toLowerCase())||voices.find(v=>v.lang.toLowerCase().startsWith(lang+'-'));
  const u=new SpeechSynthesisUtterance(text);u.lang=locale;if(voice)u.voice=voice;u.rate=.92;
  const token=++voiceToken; speaking=true;updateControls();$('micState').textContent=voice?'Reading the response aloud. Wait before speaking.':'No matching device voice listed; trying the browser fallback. Read the on-screen text if unclear.';
  const finish=msg=>{if(token!==voiceToken)return;clearTimeout(speechTimer);speaking=false;$('micState').textContent=msg;updateControls();};
  u.onend=()=>finish('Ready for the next voice turn.');u.onerror=()=>finish('Speech output unavailable. Read the displayed response.');
  speechTimer=setTimeout(()=>{if(token===voiceToken){stopSpeech();$('micState').textContent='Readback timed out. Read the displayed response or replay.';}},35000);
  try{synthesis.speak(u);}catch{finish('Speech output unavailable. Read the displayed response.');}
}

function startListening(){
  if(active||speaking||viewed||!Recognition||!$('consent').checked||!window.isSecureContext)return;
  const rec=new Recognition();active=rec;let transcript='',error=null,ended=false;
  const prefix=captureBuffer;
  rec.lang=lang==='hi'?'hi-IN':'en-IN';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=1;
  $('micState').textContent='Requesting microphone access…';updateControls();
  function finish(){
    if(ended||active!==rec)return;
    ended=true;clearTimeout(recognitionTimer);clearTimeout(finishTimer);
    const requested=finishing;active=null;finishing=false;
    captureBuffer=[prefix,transcript].filter(Boolean).join(' ').trim();
    $('transcript').textContent=captureBuffer?`Captured (not applied): ${captureBuffer}`:'No speech captured';
    updateControls();
    if(requested&&!error&&captureBuffer){useCaptured();return;}
    if(captureBuffer){$('micState').textContent='Listening stopped. Nothing applied. Tap to continue, or use captured speech.';return;}
    $('micState').textContent=`No change made. ${error?'Recognition: '+error:'No speech recognised'}. Tap again and wait for Listening.`;
  }
  rec.onstart=()=>{if(active===rec&&!finishing)$('micState').textContent=state.phase==='customer-review'?'Listening to the customer… tap to finish.':'Listening… speak naturally, then tap to finish.';};
  rec.onresult=e=>{if(active!==rec)return;const parts=capturedSpeech(e.results);transcript=parts.final;$('transcript').textContent=`Capturing: ${[prefix,parts.final,parts.interim].filter(Boolean).join(' ')}`;};
  rec.onerror=e=>{error=e.error;};rec.onend=finish;
  try{rec.start();recognitionTimer=setTimeout(()=>{error='timeout';try{rec.abort();}catch{}finish();},30000);}catch(e){error=e.message;finish();}
}

function useCaptured(){
  if(active||speaking||!captureBuffer)return;
  const text=captureBuffer;captureBuffer='';updateControls();$('micState').textContent='Speech recognised.';process(text,'voice');
}

function finishListening(){
  if(!active){useCaptured();return;}
  if(finishing)return;
  finishing=true;updateControls();$('micState').textContent='Finishing recognition…';
  const rec=active;
  try{rec.stop();}catch{cancelListening();return;}
  // Some browser services omit onend. Abort safely without applying anything.
  if(active===rec)finishTimer=setTimeout(()=>{if(active===rec)cancelListening('Recognition did not finish. No changes made. Please try again.');},5000);
}

function cancelListening(message='Capture cancelled. No changes made.'){
  const rec=active;active=null;finishing=false;captureBuffer='';clearTimeout(recognitionTimer);clearTimeout(finishTimer);
  if(rec)try{rec.abort();}catch{}
  $('transcript').textContent='No speech captured';$('micState').textContent=message;updateControls();
}

$('mic').onclick=()=>active?finishListening():startListening();$('stop').onclick=finishListening;$('cancelCapture').onclick=()=>cancelListening();
$('replay').onclick=()=>speak($('response').textContent);$('silence').onclick=()=>{stopSpeech();$('micState').textContent='Speech stopped. The displayed response is unchanged.';};
$('consent').onchange=()=>{updateControls();if(Recognition&&window.isSecureContext)$('micState').textContent=$('consent').checked?'Tap the microphone when you are ready.':'Voice input is paused.';};
$('language').onchange=()=>{lang=$('language').value;lastResponse='';persist();render();};
$('typed').onsubmit=e=>{e.preventDefault();const v=$('typedText').value.trim();if(!v)return;$('typedText').value='';process(v,'typed');};
$('goHome').onclick=()=>{viewed=null;showWorkspace();render();};$('goHistory').onclick=showHistory;$('historyBack').onclick=()=>{viewed=null;showWorkspace();render();};
$('newJob').onclick=()=>{if(viewed){viewed=null;render();return;}if(state.phase==='completed'){state=emptyState();lastResponse='';persist();render();}};
$('download').onclick=()=>download(viewed||state.job);$('print').onclick=()=>window.print();
window.addEventListener('pagehide',()=>{const rec=active;active=null;finishing=false;captureBuffer='';clearTimeout(recognitionTimer);clearTimeout(finishTimer);if(rec){try{rec.abort();}catch{}}if(synthesis)synthesis.cancel();});
render();
