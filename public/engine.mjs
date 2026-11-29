// Voice intent and job state logic, independent of browser and audio engine.
const LABOUR = /(?:labou?r(?:\s+(?:charge|cost|fee))?|लेबर(?:\s+चार्ज)?|मजदूरी|मज़दूरी|मजूरी|मज़दूरी|mazdoori|majdoori)/iu;
const MATERIAL = /(?:materials?|मटेरियल|मटीरियल|मटीरिअल|सामान|पदार्थ|सामग्री|samaan|samagri)/iu;
const ADD = /(?:\badd\b|\binclude\b|ऐड|एड|जोड़|जोड़|डाल|jod|jodna)/iu;
const CORRECT = /(?:\bnot\b|\bchange\b|\bcorrect\b|\binstead\b|नहीं|नही|बदल|सही\s+कर|\bnahi[n]?\b|\bbadal)/iu;
const COMPLETE = /(?:\bcomplete\b|\bfinish\b|\bfinal\b|फाइनल|फ़ाइनल|काम\s+हो\s+गया|अंतिम|\bkaam\s+ho\s+gaya\b)/iu;
const START = /(?:\b(?:start|new)\b.*\bjob\b|नया\s+(?:जॉब|जोब|काम)|नये\s+काम|\bnaya\s+(?:job|kaam)\b)/iu;
const SUMMARY = /(?:\b(?:total|summary|balance)\b|हिसाब|कुल|\bhisaab\b|\bhisab\b)/iu;
const CANCEL = /^(?:cancel(?:\s+proposal)?|withdraw(?:\s+proposal)?|रद्द\s+करो|कैंसल|cancel\s+karo)$/iu;
const YES = /^(?:(?:yes|yeah|approve|approved|confirm|confirmed|i approve|i confirm|i agree|okay|ok|correct|yes i approve|yes i confirm|yes that is correct|yes correct|yes approve|yes confirmed|yes confirm)|(?:हाँ|हां|हा|जी हाँ|जी हां|जी|मंजूर है|मंज़ूर है|सही है|हाँ सही है|हां सही है|हाँ मंजूर है|हां मंजूर है|हाँ मुझे मंजूर है|हां मुझे मंजूर है|हाँ मंज़ूर है|हां मंज़ूर है|कन्फर्म|कंफर्म|haan|ha|haan manzoor hai|haan sahi hai|haan confirm))$/iu;
const NO = /^(?:no|reject|decline|not approved|i disagree|no i do not agree|नहीं|नही|ना|न|नामंजूर|मंजूर नहीं|नहीं मंजूर|नहीं सही|nahi|nahin|naa)$/iu;
const ZERO_MATERIAL = /(?:no materials?|no material charge|materials? (?:are )?free|material(?:s)? zero|सामान नहीं|सामान का कोई खर्च नहीं|मटेरियल नहीं|मटेरियल जीरो|material nahi|samaan nahi|material zero)/iu;
const SMALL = {zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const HI_NUMBERS = [
  ['साढ़े तीन सौ','350'],['साढे तीन सौ','350'],['साढ़े चार सौ','450'],['साढ़े छह सौ','650'],
  ['ढाई सौ','250'],['डेढ़ सौ','150'],['डेढ सौ','150'],['सवा सौ','125'],
  ['दो सौ','200'],['तीन सौ','300'],['चार सौ','400'],['पांच सौ','500'],['पाँच सौ','500'],
  ['छह सौ','600'],['सात सौ','700'],['आठ सौ','800'],['नौ सौ','900'],['एक सौ','100'],
  ['तीनसौ','300'],['चारसौ','400'],['पाँचसौ','500'],['पचास','50'],['सौ','100'],['एक हजार','1000'],
  ['dhai sau','250'],['sade teen sau','350'],['saadhe teen sau','350'],['teen sau','300'],['do sau','200'],['char sau','400'],['paanch sau','500'],
];

export function normalize(text) {
  return String(text).normalize('NFKC').toLowerCase()
    .replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x0966))
    .replace(/[,،](?=\d{3}(?:\D|$))/g, '')
    .replace(/[,،।!?;:]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/[.]+$/, '').trim();
}

// A repeated standalone yes/no is still only one decision, never two turns.
// Mixed or qualified answers remain ambiguous and must not commit charges.
export function confirmationText(raw) {
  const text=normalize(raw);
  const words=text.split(' ');
  if(words.length>1 && words.every(w=>/^(?:yes|yeah|हाँ|हां|हा|haan|ha)$/u.test(w))) return 'yes';
  if(words.length>1 && words.every(w=>/^(?:no|नहीं|नही|ना|nahi|nahin)$/u.test(w))) return 'no';
  return text;
}

// Continuous recognition events contain a cumulative result list. Read each
// final segment once, rather than appending repeated interim updates.
export function capturedSpeech(results) {
  const final=[], interim=[];
  for(const result of Array.from(results||[])) {
    const value=result[0]?.transcript?.trim();
    if(value) (result.isFinal?final:interim).push(value);
  }
  return {final:final.join(' '),interim:interim.join(' ')};
}

function numberWords(text) {
  // Recognise common whole-rupee expressions without requiring every word from ASR.
  for (const [phrase,value] of HI_NUMBERS) text = text.replaceAll(phrase, value);
  const vocab = Object.keys(SMALL).join('|') + '|hundred|thousand';
  const pattern = new RegExp(`\\b(?:${vocab})(?:(?:[ -]+(?:and[ -]+)?)(?:${vocab}))*\\b`, 'gi');
  return text.replace(pattern, phrase => {
    let total=0, group=0;
    for(const token of phrase.toLowerCase().split(/[ -]+/)) {
      if (token === 'and') continue;
      if (token === 'hundred') group = (group || 1)*100;
      else if (token === 'thousand') { total += (group||1)*1000; group=0; }
      else group += SMALL[token] ?? 0;
    }
    return String(total+group);
  });
}

export function amounts(text) {
  const s = numberWords(normalize(text));
  // No negative or malformed amount may be interpreted as a positive charge.
  if (/(?:-\s*\d|−\s*\d|\bminus\b|\bnegative\b|माइनस|ऋणात्मक|\bpoint\b|दशमलव|\d+\.\d+\.|\d+\/\d+)/iu.test(s)) return null;
  const matches = [...s.matchAll(/\d+(?:\.\d+)?/g)];
  const values = [];
  for (const [token] of matches) {
    if (!/^\d+(?:\.\d{1,2})?$/.test(token)) return null;
    const [whole, fraction=''] = token.split('.');
    const paise = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
    if (!Number.isSafeInteger(paise) || paise < 0 || paise > 100000000) return null;
    values.push(paise);
  }
  return values;
}

export const money = paise => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2}).format(paise/100);
const clone = obj => JSON.parse(JSON.stringify(obj));
const now = () => new Date().toISOString();
export const emptyState = () => ({phase:'home',job:null,proposal:null});
export const total = card => card ? (card.labour??0)+(card.materials??[]).reduce((a,b)=>a+b.amount,0) : 0;
const P = (en,hi) => ({en,hi});
export const prompts = {
  home:P('Say start a new job.','कहिए नया जॉब शुरू करो।'),
  draft:P('Describe the work and labour charge. You can say materials are separate.','काम और मजदूरी की रकम बताइए। सामान अलग है तो बताइए।'),
  scope:P('What work needs to be done?','क्या काम करना है?'),
  labour:P('Tell me only the labour charge in rupees.','सिर्फ मजदूरी की रकम रुपये में बताइए।'),
  amount:P('I did not get one clear amount. Please repeat the amount in rupees. Nothing was changed.','रकम साफ नहीं समझी। कृपया रुपये में दोबारा बताइए। कोई बदलाव नहीं हुआ।'),
  worker:P('Worker: review the proposal. Say yes, I confirm, or correct the amount.','काम करने वाले: प्रस्ताव सुनिए। सही है तो कहिए हाँ सही है, या रकम सुधारिए।'),
  customer:P('Customer: listen to the proposal. Say I approve, or I disagree.','ग्राहक: पूरा प्रस्ताव सुनिए। कहिए हाँ मंजूर है, या मंजूर नहीं।'),
  active:P('Approved. Add materials, ask for the total, or say complete job.','मंजूर हो गया। सामान जोड़ें, हिसाब पूछें, या कहें काम हो गया।'),
  final:P('Review the final total. Say yes, I confirm, to save the job, or I disagree to return.','अंतिम हिसाब सुनिए। सहेजने के लिए कहिए हाँ सही है, वापस जाने के लिए कहिए मंजूर नहीं।'),
  completed:P('Job completed and saved. You can download the summary.','काम पूरा हुआ और सहेज दिया गया। आप हिसाब डाउनलोड कर सकते हैं।'),
  rejected:P('Not approved. Previously agreed charges are unchanged. Worker, revise or cancel the proposal.','मंजूरी नहीं मिली। पहले की तय रकम नहीं बदली। प्रस्ताव सुधारिए या रद्द करिए।'),
  unknown:P('I did not understand that command. No changes were made. Try the prompt shown on screen.','बात समझ नहीं आई। कोई बदलाव नहीं हुआ। स्क्रीन पर दिया गया उदाहरण बोलिए।'),
  unresolved:P('Please confirm the separate materials charge, or say no materials, before completing.','काम पूरा करने से पहले सामान की रकम बताइए, या कहिए सामान नहीं लगा।'),
  cancelled:P('Proposal cancelled. Previously agreed charges are unchanged.','प्रस्ताव रद्द हो गया। पहले की तय रकम नहीं बदली।'),
  noActive:P('There is no approved job to update. Start a new job first.','कोई मंजूर काम नहीं है। पहले नया काम शुरू करिए।'),
};

function describe(card, language) {
  const hi=language==='hi';
  const parts = [card.scope || (hi?'काम अभी तय नहीं':'Work not specified')];
  if(card.labour!==null) parts.push(hi?`मजदूरी ${card.labour/100} रुपये`:`Labour ${card.labour/100} rupees`);
  else parts.push(hi?'मजदूरी तय नहीं':'Labour not set');
  if(card.materialsPending) parts.push(hi?'सामान की रकम अभी तय नहीं है':'Materials not yet determined');
  if(card.materials.length) {
    for (const m of card.materials) {
      const label=m.description===languageNeutralMaterial?(hi?'सामान':'Materials'):m.description;
      parts.push(hi?`${label} ${m.amount/100} रुपये`:`${label} ${m.amount/100} rupees`);
    }
  }
  if(card.labour!==null) parts.push(hi?`${card.materialsPending?'अभी तक की रकम':'कुल'} ${total(card)/100} रुपये`:`${card.materialsPending?'Running total':'Total'} ${total(card)/100} rupees`);
  return parts.join('. ')+'.';
}

export function readback(state, language, message) {
  const card=state.proposal?.card ?? state.job;
  const detail = card && ['worker-review','customer-review','final-review','active','completed'].includes(state.phase) ? describe(card,language)+' ' : '';
  return detail+(message?.[language]??prompts.unknown[language]);
}

export function phasePrompt(state) {
  const p=state.phase;
  if(p==='draft') return state.proposal?.card.scope ? prompts.labour : prompts.draft;
  return ({home:prompts.home,'worker-review':prompts.worker,'customer-review':prompts.customer,active:prompts.active,'final-review':prompts.final,completed:prompts.completed})[p]??prompts.unknown;
}

function newDraft() {
  return {phase:'draft',job:null,proposal:{kind:'initial',card:{scope:'',labour:null,materials:[],materialsPending:true},workerReviewedAt:null}};
}

function extractInitial(state, raw) {
  const card=state.proposal.card;
  const text=normalize(raw);
  const labourMatch=text.match(LABOUR);
  const materialMatch=text.match(MATERIAL);
  const scopeEnd=labourMatch?.index ?? materialMatch?.index ?? text.length;
  let scope=text.slice(0,scopeEnd).replace(/\s+(?:and|और|aur)$/iu,'').trim();
  if(!card.scope && scope && !START.test(scope) && !YES.test(scope) && !NO.test(scope) && !SUMMARY.test(scope) && !COMPLETE.test(scope) && (amounts(scope)?.length===0)) card.scope=scope;
  if(labourMatch) {
    const end=materialMatch && materialMatch.index>labourMatch.index ? materialMatch.index : text.length;
    const values=amounts(text.slice(labourMatch.index+labourMatch[0].length,end));
    if(values?.length===1) card.labour=values[0];
    else return {state,message:prompts.amount};
  } else if(card.scope) {
    const values=amounts(text);
    if(values?.length===1 && !MATERIAL.test(text)) card.labour=values[0];
  }
  if(materialMatch) {
    const materialText=text.slice(materialMatch.index+materialMatch[0].length);
    const values=amounts(materialText);
    if(ZERO_MATERIAL.test(text)) {card.materials=[];card.materialsPending=false;}
    else if(values?.length===1) {card.materials=[{description:languageNeutralMaterial,amount:values[0]}];card.materialsPending=false;}
    else if(values===null || values.length>1) return {state,message:prompts.amount};
  }
  if(!card.scope && !labourMatch && !materialMatch && amounts(text)?.length===0 && text.length>2 && !YES.test(text) && !NO.test(text) && !SUMMARY.test(text) && !COMPLETE.test(text) && !START.test(text)) card.scope=text;
  if(!card.scope) return {state,message:prompts.scope};
  if(card.labour===null) return {state,message:prompts.labour};
  state.phase='worker-review';
  return {state,message:prompts.worker};
}

const languageNeutralMaterial='Materials / सामान';

function correction(card, text) {
  const vals=amounts(text);
  if(!vals || vals.length<1 || vals.length>2) return false;
  if(vals.length===2 && !CORRECT.test(text)) return false;
  const value=vals.at(-1), old=vals.length===2 ? vals[0] : null;
  const targets=[];
  if(!MATERIAL.test(text) && (old===null || card.labour===old)) targets.push({type:'labour'});
  if(!LABOUR.test(text)) card.materials.forEach((m,i)=>{if(old===null||m.amount===old)targets.push({type:'material',i});});
  if(targets.length!==1) return false;
  const t=targets[0];
  if(t.type==='labour') card.labour=value; else card.materials[t.i].amount=value;
  return true;
}

function proposeMaterials(card,text) {
  if(ZERO_MATERIAL.test(text)) {
    if(card.materials.length) return false; // Existing items require explicit corrections.
    card.materialsPending=false;return true;
  }
  const values=amounts(text);
  if(!values || values.length!==1) return false;
  const at=text.search(MATERIAL);
  let desc=at>0?text.slice(0,at).replace(ADD,'').trim():'';
  if(!desc || desc.length>80 || amounts(desc)?.length) desc=languageNeutralMaterial;
  card.materials.push({description:desc,amount:values[0]});
  card.materialsPending=false;
  return true;
}

function review(state,text) {
  const p=state.proposal;
  if(CANCEL.test(text)) {
    if(state.phase==='customer-review') {state.phase='worker-review';p.workerReviewedAt=null;return {state,message:prompts.rejected};}
    if(state.job) {state.proposal=null;state.phase='active';return {state,message:prompts.cancelled};}
    return {state:emptyState(),message:prompts.cancelled};
  }
  if(CORRECT.test(text) && !YES.test(text) && !NO.test(text)) {
    if(!correction(p.card,text)) return {state,message:prompts.amount};
    p.workerReviewedAt=null;state.phase='worker-review';return {state,message:prompts.worker};
  }
  if(NO.test(text)) {p.workerReviewedAt=null;state.phase='worker-review';return {state,message:prompts.rejected};}
  if(!YES.test(text)) return {state,message:prompts.unknown};
  if(state.phase==='worker-review') {
    p.workerReviewedAt=now();state.phase='customer-review';return {state,message:prompts.customer};
  }
  if(!p.workerReviewedAt) {state.phase='worker-review';return {state,message:prompts.worker};}
  const accepted=clone(p.card);
  const prior=state.job;
  const approval={at:now(),workerReviewedAt:p.workerReviewedAt,kind:p.kind,scope:accepted.scope,labour:accepted.labour,materials:clone(accepted.materials),materialsPending:accepted.materialsPending,total:total(accepted)};
  state.job={...accepted,id:prior?.id??(globalThis.crypto?.randomUUID?.()??String(Date.now())),createdAt:prior?.createdAt??now(),approvals:[...(prior?.approvals??[]),approval],completedAt:null};
  state.proposal=null;state.phase='active';return {state,message:prompts.active};
}

export function advance(original, raw) {
  const state=clone(original);
  const text=confirmationText(raw);
  if(!text || text.length>500) return {state,message:prompts.unknown};
  if(state.phase==='home' || state.phase==='completed') {
    if(START.test(text)) return {state:newDraft(),message:prompts.draft};
    return {state,message:state.phase==='completed'?prompts.completed:prompts.home};
  }
  if(state.phase==='draft') {
    if(CANCEL.test(text)) return {state:emptyState(),message:prompts.cancelled};
    return extractInitial(state,raw);
  }
  if(['worker-review','customer-review'].includes(state.phase)) return review(state,text);
  if(state.phase==='final-review') {
    if(YES.test(text)) {state.job.completedAt=now();state.phase='completed';return {state,message:prompts.completed};}
    if(NO.test(text) || CANCEL.test(text)) {state.phase='active';return {state,message:prompts.active};}
    return {state,message:prompts.final};
  }
  if(state.phase!=='active' || !state.job) return {state,message:prompts.unknown};
  if(COMPLETE.test(text)) {
    if(state.job.materialsPending) return {state,message:prompts.unresolved};
    state.phase='final-review';return {state,message:prompts.final};
  }
  if(CORRECT.test(text) && !ZERO_MATERIAL.test(text)) {
    const card=clone(state.job);if(!correction(card,text))return {state,message:prompts.amount};
    state.proposal={kind:'correction',card:{scope:card.scope,labour:card.labour,materials:card.materials,materialsPending:card.materialsPending},workerReviewedAt:null};state.phase='worker-review';return {state,message:prompts.worker};
  }
  if(MATERIAL.test(text) && (ADD.test(text)||ZERO_MATERIAL.test(text))) {
    const card=clone(state.job);if(!proposeMaterials(card,text))return {state,message:prompts.amount};
    state.proposal={kind:'materials',card:{scope:card.scope,labour:card.labour,materials:card.materials,materialsPending:card.materialsPending},workerReviewedAt:null};state.phase='worker-review';return {state,message:prompts.worker};
  }
  if(SUMMARY.test(text)) return {state,message:prompts.active};
  return {state,message:prompts.unknown};
}
