import test from 'node:test';
import assert from 'node:assert/strict';

// Simulated browser DOM/event contract: no claim of real microphone recognition.
class Element {
  constructor(){this.textContent='';this.checked=false;this.value='';this.disabled=false;this.hidden=false;this.children=[];this.classList={add(){},remove(){},toggle(){}};}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(){} removeAttribute(){}
}
const elements=new Map();
globalThis.document={getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement(){return new Element();}};
const el=id=>document.getElementById(id);
let lastRec=null;
class FakeRecognition {
  constructor(){lastRec=this;}
  start(){this.onstart?.();}
  stop(){this.onend?.();}
  abort(){this.onend?.();}
  emit(...texts){this.onresult?.({results:texts.map(t=>Object.assign([{transcript:t}],{isFinal:true}))});}
  interim(text){this.onresult?.({results:[Object.assign([{transcript:text}],{isFinal:false})]});}
  end(){this.onend?.();}
}
globalThis.window={SpeechRecognition:FakeRecognition,isSecureContext:true,addEventListener(){}};
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
await import('../public/app.mjs');
const storage=()=>JSON.parse(store.get('kaamlekha.round2.v1')??'null');
const start=()=>{el('mic').onclick();return lastRec;};

test('capture requires deliberate finish; interruption preserves final speech; cancellation discards; approval is single-turn',()=>{
  el('consent').checked=true;el('consent').onchange();
  let r=start();assert.equal(r.continuous,true);assert.equal(r.interimResults,true);
  r.emit('start a new job');r.end();
  assert.equal(storage(),null);assert.match(el('transcript').textContent,/Captured \(not applied\)/);
  el('stop').onclick();assert.equal(storage().state.phase,'draft');
  r=start();r.emit('repair the tap');r.end();assert.equal(storage().state.phase,'draft');assert.equal(storage().state.proposal.card.scope,'');
  r=start();r.emit('labour charge 200 materials separate');el('mic').onclick();
  assert.equal(storage().state.phase,'worker-review');assert.equal(storage().state.proposal.card.labour,20000);
  r=start();r.emit('yes');el('cancelCapture').onclick();assert.equal(storage().state.phase,'worker-review');
  r=start();r.interim('yes');el('mic').onclick();assert.equal(storage().state.phase,'worker-review');
  r=start();r.emit('yes yes');el('mic').onclick();assert.equal(storage().state.phase,'customer-review');assert.equal(storage().state.job,null);
  r=start();r.emit('yes no');el('mic').onclick();assert.equal(storage().state.phase,'customer-review');assert.equal(storage().state.job,null);
  r=start();r.emit('I approve');el('mic').onclick();assert.equal(storage().state.phase,'active');assert.equal(storage().state.job.labour,20000);
  r=start();r.emit('add material 100');r.end();assert.equal(storage().state.phase,'active');el('cancelCapture').onclick();assert.equal(storage().state.job.materials.length,0);
});
