'use strict';
const app=document.getElementById('app'),$=(s,e=document)=>e.querySelector(s),L='ABCD';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const byId=new Map(QUESTIONS.map(q=>[q.id,q]));
// stats[id] = 1 last answer right, 0 last answer wrong
let stats=load('mln.stats',{}),run=null,tick=null;
/* srs:start - spaced repetition */
const DAY = 864e5, STEPS = [1, 3, 7, 16, 35, 70];
const dayOf = t => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// card: {level, days, lapses, last, due}; "last" and "due" are local calendar-day numbers
function review(card, correct, sure, now) {
  const c = { level: 0, days: 0, lapses: 0, last: null, due: null, ...card };
  const today = dayOf(now), firstToday = c.last !== today, wasDue = c.due === null || c.due <= today;
  if (!correct) {
    c.level = 0; c.days = 0; c.lapses++;
    c.due = today;                                   // repeat later today
  } else {
    if (firstToday && sure) {
      c.days++;
      if (wasDue) c.level = Math.min(c.level + 1, STEPS.length);   // early reviews don't stretch the gap
    }
    c.due = today + (sure ? STEPS[Math.max(c.level - 1, 0)] : 1);
  }
  c.last = today;
  return c;
}
// Day to show the card. Reviews that would fall after the exam are spread over the 7 days before it.
// exam: local calendar-day number of the exam, or null
function dueDay(id, c, exam) {
  const eve = exam - 1;
  if (exam === null || c.due <= eve) return c.due;
  if (c.last !== null && c.last >= eve - 6) return c.due;          // already reviewed in the final week
  return Math.max(eve - hash(id) % 7, (c.last ?? 0) + 1);
}
const mastered = c => c.days >= 3;                   // sure and correct on 3 different days
/* srs:end */
const topicOf=Object.fromEntries(CHAPTERS.flatMap(c=>c.topics.map(t=>[t.id,{...t,ch:c}])));
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// Options that point at other options ("Cả A và B") must keep their order.
const fixedOrder=q=>q.f===1;
const order=q=>{const i=q.o.map((_,k)=>k);return fixedOrder(q)?i:shuffle(i)};
const wrongIds=()=>QUESTIONS.filter(q=>stats[q.id]===0).map(q=>q.id);
// srs[id] = review card, log = [time, id, right, sure, mode, cause of a miss] for every answer, examDate = 'YYYY-MM-DD'
let srs=load('mln.srs',{}),log=load('mln.log',[]),examDate=load('mln.exam','');
// notes[id] = learner's own explanation, exams = [time, right, total, right on fresh, fresh total]
let notes=load('mln.notes',{}),exams=load('mln.exams',[]),recall=load('mln.recall',true);
const today=()=>dayOf(Date.now());
const examDay=()=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(examDate||'');if(!m)return null;const d=Date.UTC(+m[1],m[2]-1,+m[3])/DAY;return d>=today()?d:null};
const shownDay=(id,x=examDay())=>dueDay(id,srs[id],x);
// Progress saved before the schedule existed: missed questions are due now, the rest within 5 days.
function migrate(){let n=0;for(const q of QUESTIONS)if(q.id in stats&&!srs[q.id]){const ok=stats[q.id]===1;srs[q.id]={level:ok?1:0,days:0,lapses:ok?0:1,last:null,due:today()+(ok?1+hash(q.id)%5:0)};n++}if(n)save('mln.srs',srs)}
// Weakest first
function dueIds(){const x=examDay(),t=today();return QUESTIONS.filter(q=>srs[q.id]&&shownDay(q.id,x)<=t).map(q=>q.id).sort((a,b)=>srs[a].level-srs[b].level||srs[b].lapses-srs[a].lapses||srs[a].due-srs[b].due)}
function mark(id,ok,sure,mode){const now=Date.now(),old=srs[id]||null;stats[id]=ok?1:0;srs[id]={...review(old,ok,sure,now),first:old?old.first:dayOf(now)};
  log.push([now,id,ok?1:0,sure?1:0,mode]);if(log.length>10000)log=log.slice(-10000);
  save('mln.stats',stats);save('mln.srs',srs);save('mln.log',log);badge();return{card:old,t:now}}
const setText=(s,v)=>{const e=$(s);if(e)e.textContent=v||''};
function badge(){setText('#mc',wrongIds().length);setText('#dc',dueIds().length)}
const inDays=n=>n<=0?'later today':n===1?'tomorrow':`in ${n} days`;

/* Mock exam draws from each topic in proportion to its size. */
function drawExam(n,ch){
  const pool=QUESTIONS.filter(q=>!ch||topicOf[q.t].ch.id===ch),g={};
  shuffle(pool).forEach(q=>(g[q.t]??=[]).push(q));
  const parts=Object.values(g).map(a=>({a,x:a.length/pool.length*n}));
  parts.forEach(p=>p.k=Math.floor(p.x));
  let left=Math.min(n,pool.length)-parts.reduce((s,p)=>s+p.k,0);
  parts.sort((a,b)=>(b.x-b.k)-(a.x-a.k));
  for(const p of parts)if(left>0&&p.k<p.a.length){p.k++;left--}
  return shuffle(parts.flatMap(p=>p.a.slice(0,p.k))).map(q=>q.id);
}
function start(mode,ids,title,min){
  run={mode,title,ids,ord:ids.map(id=>order(byId.get(id))),ans:ids.map(()=>null),flag:ids.map(()=>false),pre:{},guess:{},i:0,end:min?Date.now()+min*60000:0,t0:Date.now(),over:false};
  persist();location.hash='run';route();
}
const persist=()=>save('mln.run',run);

function home(){
  const seen=QUESTIONS.filter(q=>q.id in stats).length,right=QUESTIONS.filter(q=>stats[q.id]===1).length,open=run&&!run.over;
  app.innerHTML=`<h1>Practise for the computer-based final exam</h1>
  <p class="mute">${QUESTIONS.length} questions across the ${CHAPTERS.length} textbook chapters. You have answered ${seen}, ${right} of them correctly on your last try.</p>
  ${open?`<div class="card row"><span>You have an unfinished session: <b>${esc(run.title)}</b> (${run.ans.filter(a=>a!==null).length}/${run.ids.length} answered).</span><a class="btn pri" style="text-decoration:none" href="#run">Resume</a></div>`:''}
  <h2>Today</h2>${todayCard()}<h2>Mock exam</h2>${examForm()}<h2>Practice by topic</h2>${topicTable()}`;
  bindToday();bindExam();bindTopics();
}
const REVIEW=30;
/* New questions follow the textbook order; with an exam date, the pace finishes them up to a week early. */
function newPlan(){
  const fresh=QUESTIONS.filter(q=>!srs[q.id]),x=examDay(),t=today(),done=QUESTIONS.filter(q=>srs[q.id]?.first===t).length;
  const pace=x===null?20:Math.ceil((fresh.length+done)/Math.max(1,x-t-Math.min(7,Math.floor((x-t)/4))));
  const topic=CHAPTERS.flatMap(c=>c.topics).find(k=>fresh.some(q=>q.t===k.id));
  return{fresh,done,pace,x,t,topic,n:topic?Math.min(20,Math.max(5,pace-done),fresh.filter(q=>q.t===topic.id).length):0};
}
const pretested=t=>log.some(e=>e[4]==='pretest'&&byId.get(e[1])?.t===t);
function todayCard(){
  const due=dueIds(),p=newPlan(),n=Math.min(REVIEW,due.length),cards=QUESTIONS.filter(q=>srs[q.id]),m=cards.filter(q=>mastered(srs[q.id])).length;
  const next=due.length||!cards.length?null:Math.min(...cards.map(q=>shownDay(q.id,p.x)));
  const pre=p.topic&&!cards.some(q=>q.t===p.topic.id)&&!pretested(p.topic.id),lastExam=exams.length?p.t-dayOf(exams.at(-1)[0]):null;
  const steps=[];
  if(cards.length)steps.push({ok:!n,h:'Review what is due',d:n?`${due.length} due${due.length>REVIEW?`, ${REVIEW} at a time, weakest first`:''}. Topics are mixed.`:`Nothing is due. Next review: ${inDays(next-p.t)}.`,b:n&&['rvw',`Review ${n}`]});
  if(p.topic){
    if(pre)steps.push({ok:false,h:'Pretest the next topic',d:`${esc(p.topic.name)}. Guess before you read; wrong answers don't count and help you notice the answers later.`,b:['pre','Pretest 5']});
    steps.push({ok:p.done>=p.pace,h:'Read, close the book, then learn new questions',d:`${esc(p.topic.name)}, textbook pp. ${p.topic.p}. ${p.done} of ${p.pace} new done today.`,b:['new',`Learn ${p.n} new`]});
  }
  if(cards.length)steps.push({ok:lastExam!==null&&lastExam<7,h:'Take a mock exam each week',d:lastExam===null?'None taken yet. Set it up below.':`Last one: ${lastExam?`${lastExam} day${lastExam>1?'s':''} ago`:'today'}.`});
  const cur=steps.findIndex(x=>!x.ok&&x.b);
  return `<div class="card"><ol class="flow">${steps.map((x,i)=>`<li class="${x.ok?'done':''}"><div><b>${x.h}</b>${x.ok?' <em>Done</em>':''}<br><span class="mute">${x.d}</span></div>${x.b?`<button class="btn ${i===cur?'pri':''}" id="${x.b[0]}">${x.b[1]}</button>`:''}</li>`).join('')}</ol>
  <div class="row plan"><label>Exam date <input type="date" id="xd" value="${esc(examDate||'')}"></label><span class="mute">${p.x===null?(examDate?'That date has passed.':'Set it to fit every review in before the exam.'):p.x===p.t?'The exam is today.':`${p.x-p.t} day${p.x-p.t>1?'s':''} left.`}</span></div>
  <label class="row" style="margin-top:12px"><input type="checkbox" id="rc" ${recall?'checked':''}> Hide the options until I have tried to recall the answer</label>
  <p class="mute" style="margin:12px 0 0">Mastered: ${m} of ${QUESTIONS.length}, meaning right without guessing on 3 different days. <a href="#progress">See progress</a></p></div>`;
}
function bindToday(){
  if($('#rvw'))$('#rvw').onclick=()=>{if(okLeave())start('review',shuffle(dueIds().slice(0,REVIEW)),'Review')};
  if($('#new'))$('#new').onclick=()=>{if(!okLeave())return;const p=newPlan();const tried=new Set(log.filter(e=>e[4]==='pretest').map(e=>e[1]));
    start('learn',shuffle(shuffle(p.fresh.filter(q=>q.t===p.topic.id)).sort((a,b)=>tried.has(b.id)-tried.has(a.id)).slice(0,p.n)).map(q=>q.id),`New: ${p.topic.name}`)};
  if($('#pre'))$('#pre').onclick=()=>{if(!okLeave())return;const p=newPlan();start('pretest',shuffle(p.fresh.filter(q=>q.t===p.topic.id)).slice(0,5).map(q=>q.id),`Pretest: ${p.topic.name}`)};
  $('#rc').onchange=e=>{recall=e.target.checked;save('mln.recall',recall)};
  $('#xd').onchange=e=>{examDate=e.target.value;save('mln.exam',examDate);badge();home()};
}
const examForm=()=>`<form class="card setup" id="ex"><label>Questions<select name="n"><option>20<option>30<option selected>40<option>50<option>60<option>100</select></label>
<label>Minutes<select name="m"><option>15<option>20<option>30<option selected>45<option>60<option>90<option value="0">No limit</select></label>
<label>Content<select name="c"><option value="">Whole course</option>${CHAPTERS.map(c=>`<option value="${c.id}">Chapter ${c.id}</option>`).join('')}</select></label>
<button class="btn pri">Start exam</button><span class="mute">Answers stay hidden until you submit.</span></form>`;
function bindExam(){$('#ex').onsubmit=e=>{e.preventDefault();if(!okLeave())return;const f=new FormData(e.target),c=+f.get('c');start('exam',drawExam(+f.get('n'),c),c?`Mock exam, chapter ${c}`:'Mock exam',+f.get('m'))}}
const okLeave=()=>!(run&&!run.over&&run.ans.some(a=>a!==null))||confirm('This replaces your unfinished session. Continue?');
function topicTable(){return `<div class="card" style="padding:4px 14px 12px"><table class="topics">${CHAPTERS.map(c=>`<tr class="ch"><td colspan="4">Chapter ${c.id}. ${esc(c.name)}</td></tr>`+c.topics.map(t=>{const qs=QUESTIONS.filter(q=>q.t===t.id),r=qs.filter(q=>stats[q.id]===1).length,w=qs.filter(q=>stats[q.id]===0).length;
  return `<tr><td>${esc(t.name)} <span class="mute">pp. ${t.p}</span></td><td><div class="meter" title="${r} right, ${w} wrong"><i style="width:${r/qs.length*100}%"></i><u style="width:${w/qs.length*100}%"></u></div></td><td class="n">${r+w}/${qs.length}</td><td class="go"><button class="btn" data-t="${t.id}" aria-label="Practise ${esc(t.name)}">Practise</button></td></tr>`}).join('')).join('')}</table></div>`}
function bindTopics(){app.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{if(!okLeave())return;const qs=shuffle(QUESTIONS.filter(q=>q.t===b.dataset.t));
  const rank=q=>q.id in stats?(stats[q.id]?2:1):0;qs.sort((a,b)=>rank(a)-rank(b));start('practice',qs.map(q=>q.id),topicOf[b.dataset.t].name)})}

function quiz(){
  if(!run)return location.hash='';
  if(run.over)return result();
  clearInterval(tick);
  app.innerHTML=`<div class="quiz"><section class="card" id="q"></section><aside class="card side"><div id="tm" class="time" ${run.end?'':'hidden'}></div><div class="mute" id="cnt"></div><div class="pal" id="pal"></div><button class="btn pri" id="fin" style="width:100%">${run.mode==='exam'?'Submit exam':'Finish'}</button><p class="mute" style="font-size:13.5px;margin:12px 0 0">Keys: A–D or 1–4 to answer, ← → to move, F to flag, G if you are guessing.</p></aside></div>`;
  $('#pal').onclick=e=>{if(e.target.dataset.i){run.i=+e.target.dataset.i;draw()}};
  $('#fin').onclick=()=>{const n=run.ans.filter(a=>a===null).length;if(run.mode!=='exam'||!n||confirm(`${n} question${n>1?'s are':' is'} unanswered. Submit anyway?`))finish()};
  if(run.end){const f=()=>{const s=Math.max(0,Math.ceil((run.end-Date.now())/1000)),el=$('#tm');if(!el)return clearInterval(tick);el.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;el.classList.toggle('low',s<300);if(!s)finish()};tick=setInterval(f,500);f();if(run.over)return}
  draw();
}
function draw(){
  const P=$('#pal');if(P.children.length!==run.ids.length)P.innerHTML=run.ids.map((_,i)=>`<button data-i="${i}" aria-label="Question ${i+1}">${i+1}</button>`).join('');
  const i=run.i,q=byId.get(run.ids[i]),a=run.ans[i],show=run.mode!=='exam'&&a!==null;
  const hide=hidden(i),g=!!run.guess?.[i];
  $('#q').innerHTML=`<div class="qmeta"><span>Question ${i+1} of ${run.ids.length}</span><span>${run.mode==='exam'?'':esc(topicOf[q.t].name)}</span></div><p class="qt" lang="vi">${esc(q.q)}</p>
  ${hide?'<div class="think"><p>Say the answer to yourself first, then check the options.</p><button class="btn pri" id="sh">Show options</button> <span class="mute">or press Space</span></div>':`<div lang="vi">${run.ord[i].map((k,p)=>{const c=show?(k===q.a?'ok':k===a?'bad':''):(k===a?'sel':'');return `<button class="opt ${c}" data-k="${k}" ${show?'disabled':''}><b>${L[p]}</b><span>${esc(q.o[k])}</span>${show&&k===q.a?'<em>Correct</em>':show&&k===a?'<em>Your answer</em>':''}</button>`}).join('')}</div>`}
  ${show?why(q)+nextNote(i):''}<div class="row" style="margin-top:16px"><button class="btn" id="pv" ${i?'':'disabled'}>Previous</button><button class="btn ${show?'pri':''}" id="nx" ${i<run.ids.length-1?'':'disabled'}>Next</button><button class="btn" id="fl" aria-pressed="${run.flag[i]}">${run.flag[i]?'Remove flag':'Flag'}</button>${hide||show?'':`<button class="btn" id="gs" aria-pressed="${g}">${g?'Marked as a guess':"I'm guessing"}</button>`}</div>`;
  $('#q').querySelectorAll('.opt').forEach(b=>b.onclick=()=>pick(+b.dataset.k));
  $('#pv').onclick=()=>move(-1);$('#nx').onclick=()=>move(1);$('#fl').onclick=flag;if($('#gs'))$('#gs').onclick=guess;if($('#sh'))$('#sh').onclick=reveal;
  [...$('#pal').children].forEach((b,j)=>{const x=run.ans[j],ok=x===byId.get(run.ids[j]).a;b.className=(x===null?'':run.mode==='exam'?'done':ok?'ok':'bad')+(run.flag[j]?' flag':'')+(j===i?' cur':'')});
  const pal=$('#pal'),cur=pal.children[i];if(cur.offsetTop<pal.scrollTop+pal.offsetTop||cur.offsetTop+34>pal.scrollTop+pal.offsetTop+pal.clientHeight)pal.scrollTop=cur.offsetTop-pal.offsetTop-60;
  $('#cnt').textContent=`${run.ans.filter(x=>x!==null).length} of ${run.ids.length} answered`;persist();
}
const why=q=>`<div class="why" lang="vi">${esc(q.e||`Ôn lại: Giáo trình 2021, tr. ${topicOf[q.t].p}`)}</div>`;
// Recall first, unless the question cannot be answered without its options.
const alone=q=>!fixedOrder(q)&&!/sau đây|dưới đây|phương án|đáp án|câu trả lời|không phải|không đúng|đâu là|là sai|điền|chỗ trống|\.\.\.|chọn/i.test(q.q)&&!/SAI|ĐÚNG|KHÔNG/.test(q.q)&&(!/:\s*$/.test(q.q)||/(là|do|khi|trong|bằng|có thể|ở chỗ)\s*:\s*$/.test(q.q));
const hidden=i=>recall&&(run.mode==='review'||run.mode==='learn'||run.mode==='practice')&&run.ans[i]===null&&!run.open?.[i]&&alone(byId.get(run.ids[i]));
function reveal(){(run.open??={})[run.i]=true;draw()}
const CAUSES=["Didn't know it",'Mixed up two ideas','Misread it'];
const lastLog=id=>log.findLast(e=>e[1]===id&&e[4]!=='pretest');
const chips=id=>{const e=lastLog(id);return !e||e[2]?'':`<div class="row chips" lang="en" data-chips="${id}"><span class="mute">Why did you miss it?</span>${CAUSES.map((c,k)=>`<button class="btn sm" data-cause="${k}" aria-pressed="${e[5]===k}">${c}</button>`).join('')}</div>`};
const noteBox=(id,open)=>`<details class="note" lang="en" ${open||notes[id]?'open':''}><summary>${notes[id]?'Your explanation':'Explain it in your own words'}</summary><textarea lang="vi" rows="2" data-note="${id}" maxlength="1000" aria-label="Your explanation" placeholder="Why is this right, and why are the others wrong?">${esc(notes[id]||'')}</textarea></details>`;
app.addEventListener('click',e=>{const b=e.target.closest('[data-cause]');if(!b)return;const w=b.closest('[data-chips]'),id=w.dataset.chips,x=lastLog(id),k=+b.dataset.cause;if(!x)return;
  if(x[5]===k)x.length=5;else x[5]=k;save('mln.log',log);w.querySelectorAll('[data-cause]').forEach(c=>c.setAttribute('aria-pressed',+c.dataset.cause===x[5]))});
app.addEventListener('input',e=>{const id=e.target.dataset?.note;if(!id)return;const v=e.target.value;if(v.trim())notes[id]=v;else delete notes[id];save('mln.notes',notes)});
// Only the latest answer to a question can still be changed to a guess.
const canGuess=i=>{const id=run.ids[i],p=run.pre?.[i];return !!p&&run.mode!=='pretest'&&run.ans[i]===byId.get(id).a&&log.findLast(e=>e[1]===id)?.[0]===p.t};
function nextNote(i){if(run.mode==='pretest')return'<p class="mute next">Pretest answers don\'t count. You will learn this question in the next step.</p>';
  const c=srs[run.ids[i]],miss=run.ans[i]!==byId.get(run.ids[i]).a;if(!c)return'';const ok=canGuess(i),g=!!run.guess?.[i],again=run.ids.indexOf(run.ids[i],i+1)>0;
  return `<div class="row next"><span class="mute">${again&&run.ans[i]!==byId.get(run.ids[i]).a?'You will see this again at the end of the session.':`Next review: ${inDays(shownDay(run.ids[i])-today())}.`}</span>${ok?`<button class="btn sm" id="gs" aria-pressed="${g}">${g?'Marked as a guess. Undo':'I guessed'}</button>`:''}</div>${miss?chips(run.ids[i]):''}${noteBox(run.ids[i],miss)}`}
function guess(){const i=run.i;run.guess??={};if(run.mode==='exam'||run.ans[i]===null){if(hidden(i))return;run.guess[i]=!run.guess[i];return draw()}if(!canGuess(i))return;const id=run.ids[i],p=run.pre[i],g=run.guess[i]=!run.guess[i];
  srs[id]={...review(p.card,true,!g,p.t),first:p.card?p.card.first:dayOf(p.t)};log.findLast(e=>e[1]===id)[3]=g?0:1;save('mln.srs',srs);save('mln.log',log);badge();draw()}
function pick(k){const i=run.i,id=run.ids[i],q=byId.get(id);if(hidden(i))return;
  if(run.mode!=='exam'){if(run.ans[i]!==null)return;const ok=k===q.a;run.pre??={};run.guess??={};
    if(run.mode==='pretest'){log.push([Date.now(),id,ok?1:0,run.guess[i]?0:1,'pretest']);save('mln.log',log)}else run.pre[i]=mark(id,ok,!run.guess[i],run.mode);
    // Review and new-question sessions repeat a missed question until it is right.
    if(!ok&&(run.mode==='review'||run.mode==='learn')){run.ids.push(id);run.ord.push(order(q));run.ans.push(null);run.flag.push(false)}}
  run.ans[i]=k;draw()}
function move(d){const n=run.i+d;if(n>=0&&n<run.ids.length){run.i=n;draw()}}
function flag(){run.flag[run.i]=!run.flag[run.i];draw()}
function finish(){clearInterval(tick);run.over=true;run.t1=run.end?Math.min(Date.now(),run.end):Date.now();
  if(run.mode==='exam'){const t=today(),ok=run.ids.map((id,i)=>run.ans[i]===byId.get(id).a),fresh=run.ids.map(id=>{const l=srs[id]?.last;return !srs[id]||l!==null&&t-l>=7}),sum=a=>a.filter(Boolean).length;
    exams.push([Date.now(),sum(ok),ok.length,sum(ok.map((x,i)=>x&&fresh[i])),sum(fresh)]);save('mln.exams',exams);
    run.ids.forEach((id,i)=>mark(id,ok[i],run.ans[i]!==null&&!run.guess?.[i],'exam'))}persist();result();scrollTo(0,0)}
function result(){
  const rows=run.ids.map((id,i)=>({q:byId.get(id),a:run.ans[i],ord:run.ord[i],i})).filter(r=>run.mode==='exam'||r.a!==null),ok=rows.filter(r=>r.a===r.q.a).length,n=rows.length,sec=Math.round((run.t1-run.t0)/1000),g={};
  rows.forEach(r=>{const t=g[r.q.t]??=[0,0];t[1]++;if(r.a===r.q.a)t[0]++});
  const bad=rows.filter(r=>r.a!==r.q.a),pt=run.mode==='pretest',tp=pt&&topicOf[byId.get(run.ids[0]).t];
  app.innerHTML=`<h1>${esc(run.title)}</h1><div class="card">${pt?`<p>${ok} of ${n} right. Mistakes are expected here and don't count.</p><p>Now read textbook pp. ${tp.p}, looking for the answers. Then close the book and learn the questions.</p><div class="row"><a class="btn pri" style="text-decoration:none" href="#">Back to today</a></div></div>`:`<div class="score">${n?(ok/n*10).toFixed(1):'0.0'}<span style="font-size:20px" class="mute"> / 10</span></div><p>${ok} of ${n} correct in ${Math.floor(sec/60)} min ${sec%60} s.</p><div class="row">${bad.length?'<button class="btn pri" id="re">Practise the ones I missed</button>':''}<a class="btn" style="text-decoration:none" href="#">Back to today</a></div></div>`}
  <h2>By topic</h2><div class="card" style="padding:4px 14px"><table class="topics">${CHAPTERS.flatMap(c=>c.topics).filter(t=>g[t.id]).map(t=>`<tr><td>${esc(t.name)}</td><td class="n">${g[t.id][0]}/${g[t.id][1]}</td></tr>`).join('')}</table></div>
  <h2>Review</h2><label class="row"><input type="checkbox" id="ob" ${bad.length?'checked':''}> Only show missed questions</label><div id="rv"></div>`;
  const rv=()=>$('#rv').innerHTML=($('#ob').checked?bad:rows).map(r=>item(r.q,r.ord,r.a,r.i+1)+(!pt&&r.a!==r.q.a?chips(r.q.id):'')).join('')||'<p class="mute">Nothing missed.</p>';rv();$('#ob').onchange=rv;
  if($('#re'))$('#re').onclick=()=>start('practice',[...new Set(bad.map(r=>r.q.id))],'Missed questions');
}
const item=(q,ord,a,n)=>`<div class="item" lang="vi"><b>${n}. ${esc(q.q)}</b><ol>${ord.map(k=>`<li class="${k===q.a?'ok':k===a?'bad':''}">${esc(q.o[k])}</li>`).join('')}</ol>${a===null?'<p class="mute" lang="en" style="margin:6px 0 0">Not answered</p>':''}${why(q)}${notes[q.id]?`<p class="mine">${esc(notes[q.id])}</p>`:''}</div>`;
function mistakes(){const ids=wrongIds();
  app.innerHTML=`<h1>Mistakes</h1>${ids.length?`<p>${ids.length} question${ids.length>1?'s':''} you got wrong last time. Answer one correctly and it leaves this list.</p><button class="btn pri" id="go">Practise these</button><div style="margin-top:16px">${ids.map((id,i)=>{const q=byId.get(id);return item(q,q.o.map((_,k)=>k),undefined,i+1)}).join('')}</div>`:'<p class="mute">Nothing here yet. Questions you answer wrongly are collected here so you can redo them.</p>'}`;
  if(ids.length)$('#go').onclick=()=>{if(okLeave())start('practice',shuffle(ids),'Mistakes')}}
/* Learning is judged on delayed answers, not on same-day scores. */
function insights(){
  const last={},gap=[0,0],cause=[0,0,0];
  for(const e of log){if(e[4]==='pretest'||!byId.has(e[1]))continue;const p=last[e[1]];if(p&&dayOf(e[0])-dayOf(p[0])>=7){gap[1]++;gap[0]+=e[2]}if(!e[2]&&e[5]>=0)cause[e[5]]++;last[e[1]]=e}
  return{gap,cause,sureWrong:Object.values(last).filter(e=>!e[2]&&e[3]).map(e=>e[1])};
}
const pct=(a,b)=>b?Math.round(a/b*100)+'%':'–';
function progress(){
  const v=insights(),cause=v.cause.reduce((a,b)=>a+b,0);
  app.innerHTML=`<h1>Progress</h1><p class="mute">Same-day scores flatter you. These numbers show what stays.</p>
  <div class="stats"><div class="card"><div class="score">${pct(...v.gap)}</div><b>Remembered after a week or more</b><p class="mute">${v.gap[1]?`${v.gap[0]} of ${v.gap[1]} answers to questions last seen at least 7 days earlier.`:'Appears once you answer a question again after 7 days.'}</p></div>
  <div class="card"><div class="score">${QUESTIONS.filter(q=>srs[q.id]&&mastered(srs[q.id])).length}</div><b>Mastered</b><p class="mute">Right without guessing on 3 different days, out of ${QUESTIONS.length}.</p></div>
  <div class="card"><div class="score">${v.sureWrong.length}</div><b>Sure but wrong</b><p class="mute">Fix these first: you would not notice them in the exam.</p>${v.sureWrong.length?'<button class="btn pri" id="sw">Practise these</button>':''}</div></div>
  <h2>By topic</h2><div class="card" style="padding:4px 14px"><table class="topics"><tr><th>Topic</th><th class="n">Practised</th><th class="n">Mastered</th></tr>${CHAPTERS.flatMap(c=>c.topics).map(t=>{const qs=QUESTIONS.filter(q=>q.t===t.id);return `<tr><td>${esc(t.name)}</td><td class="n">${pct(qs.filter(q=>srs[q.id]).length,qs.length)}</td><td class="n">${pct(qs.filter(q=>srs[q.id]&&mastered(srs[q.id])).length,qs.length)}</td></tr>`}).join('')}</table></div>
  <h2>Mock exams</h2>${exams.length?`<div class="card" style="padding:4px 14px"><table class="topics"><tr><th>Date</th><th class="n">Score</th><th class="n">On questions not seen for a week</th></tr>${exams.slice(-10).reverse().map(e=>`<tr><td>${new Date(+e[0]).toLocaleDateString('en-GB')}</td><td class="n">${(e[1]/e[2]*10).toFixed(1)} (${+e[1]}/${+e[2]})</td><td class="n">${e[4]?`${pct(e[3],e[4])} (${+e[3]}/${+e[4]})`:'–'}</td></tr>`).join('')}</table></div>`:'<p class="mute">None yet.</p>'}
  <h2>Why you miss questions</h2>${cause?`<div class="card" style="padding:4px 14px"><table class="topics">${CAUSES.map((c,k)=>`<tr><td>${c}</td><td class="n">${v.cause[k]}</td></tr>`).join('')}</table></div>`:'<p class="mute">After a miss, choose the reason and the totals appear here.</p>'}
  <h2>How it works</h2><div class="card"><p>A right answer brings a question back after 1, 3, 7, 16, 35, then 70 days. A guess comes back tomorrow, and a miss comes back the same day.</p><p style="margin:0">With an exam date set, reviews that would fall after the exam move into the week before it.</p></div>
  <h2>Backup</h2><div class="card"><p>Progress lives only in this browser. Save a file to keep it or move it to another device.</p><div class="row"><button class="btn" id="ex1">Save to a file</button><label class="btn">Load from a file<input type="file" id="im" accept=".json,application/json" class="vh"></label><span id="ms" role="status"></span></div></div>`;
  if($('#sw'))$('#sw').onclick=()=>{if(okLeave())start('practice',shuffle(v.sureWrong),'Sure but wrong')};
  $('#ex1').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'triet-mln-quiz',stats,srs,log,notes,exams,examDate})],{type:'application/json'}));a.download='triet-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  $('#im').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let d;try{d=checkBackup(JSON.parse(await f.text()))}catch{d=null}
    if(!d)return setText('#ms','That file is not a backup from this site.');
    if(!confirm('Replace the progress in this browser with the file?'))return;
    ({stats,srs,log,notes,exams,examDate}=d);for(const k of['stats','srs','log','notes','exams'])save('mln.'+k,d[k]);save('mln.exam',examDate);migrate();badge();progress();setText('#ms','Progress loaded.')};
}
function checkBackup(d){
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x),num=Number.isFinite;
  if(!obj(d)||d.app!=='triet-mln-quiz'||![d.stats,d.srs,d.notes].every(obj)||!Array.isArray(d.log)||!Array.isArray(d.exams)||typeof d.examDate!=='string')return null;
  if(!Object.values(d.srs).every(c=>obj(c)&&[c.level,c.days,c.lapses,c.due].every(num)&&(c.last===null||num(c.last))))return null;
  if(!d.log.every(e=>Array.isArray(e)&&num(e[0])&&typeof e[1]==='string')||!d.exams.every(e=>Array.isArray(e)&&e.length===5&&e.every(num))||!Object.values(d.notes).every(n=>typeof n==='string'))return null;
  return d;
}
const plain=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d');
let hay;
function browse(){
  hay??=QUESTIONS.map(q=>plain(q.q+' '+q.o.join(' ')));
  app.innerHTML=`<h1>All questions and answers</h1><div class="row"><input type="search" id="s" placeholder="Search, with or without accents" aria-label="Search questions" style="flex:1;min-width:220px"><select id="tp" aria-label="Topic"><option value="">All topics</option>${CHAPTERS.map(c=>`<optgroup label="Chapter ${c.id}">${c.topics.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</optgroup>`).join('')}</select></div><p class="mute" id="fc" style="margin-top:12px"></p><div id="ls"></div><button class="btn" id="mo">Show more</button>`;
  let lim=40;const f=()=>{const s=plain($('#s').value.trim()),t=$('#tp').value,r=QUESTIONS.filter((q,i)=>(!t||q.t===t)&&(!s||hay[i].includes(s)));
    $('#fc').textContent=`${r.length} question${r.length===1?'':'s'}`;$('#ls').innerHTML=r.slice(0,lim).map((q,i)=>item(q,q.o.map((_,k)=>k),undefined,i+1)).join('');$('#mo').hidden=r.length<=lim};
  $('#s').oninput=$('#tp').onchange=()=>{lim=40;f()};$('#mo').onclick=()=>{lim+=40;f()};f();
}
function route(){clearInterval(tick);const h=location.hash.slice(1);
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',(a.hash||'#')==='#'+h));
  ({exam(){app.innerHTML=`<h1>Mock exam</h1><p class="mute">Questions are drawn from every topic in proportion to its size. Check your faculty's question count and time, then set the same here.</p>${examForm()}`;bindExam()},practice(){app.innerHTML=`<h1>Practice by topic</h1><p class="mute">You see the right answer after each question. New questions come first, then ones you missed.</p>${topicTable()}`;bindTopics()},mistakes,browse,progress,run:quiz}[h]||home)();
}
addEventListener('hashchange',()=>{route();scrollTo(0,0)});
addEventListener('keydown',e=>{if(!$('#q')||e.metaKey||e.ctrlKey||e.altKey||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;const k=e.key.toLowerCase();if(k===' '&&hidden(run.i)&&e.target.tagName!=='BUTTON'){e.preventDefault();return reveal()}let p='abcd'.indexOf(k);if(p<0)p='1234'.indexOf(k);
  if(p>=0){const o=run.ord[run.i][p];if(o!==undefined)pick(o)}else if(k==='arrowright')move(1);else if(k==='arrowleft')move(-1);else if(k==='f')flag();else if(k==='g')guess()});
const setTheme=t=>{document.documentElement.dataset.theme=t;save('mln.theme',t)};
setTheme(load('mln.theme',matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
$('#theme').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
run=load('mln.run',null);if(run&&(!Array.isArray(run.ids)||run.ids.some(id=>!byId.has(id))))run=null;
addEventListener('storage',e=>{if(!e.key||/^mln\.(stats|srs|log|exam|exams|notes)$/.test(e.key)){stats=load('mln.stats',{});srs=load('mln.srs',{});log=load('mln.log',[]);examDate=load('mln.exam','');exams=load('mln.exams',[]);notes=load('mln.notes',{});badge()}});
migrate();badge();route();
