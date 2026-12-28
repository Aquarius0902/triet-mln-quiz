'use strict';
const app=document.getElementById('app'),$=(s,e=document)=>e.querySelector(s),L='ABCD';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const byId=new Map(QUESTIONS.map(q=>[q.id,q]));
// stats[id] = 1 last answer right, 0 last answer wrong
let stats=load('mln.stats',{}),run=null,tick=null;
const topicOf=Object.fromEntries(CHAPTERS.flatMap(c=>c.topics.map(t=>[t.id,{...t,ch:c}])));
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// Options that point at other options ("Cả A và B") must keep their order.
const fixedOrder=q=>q.f===1;
const order=q=>{const i=q.o.map((_,k)=>k);return fixedOrder(q)?i:shuffle(i)};
const wrongIds=()=>QUESTIONS.filter(q=>stats[q.id]===0).map(q=>q.id);
function mark(id,ok){stats[id]=ok?1:0;save('mln.stats',stats);badge()}
function badge(){const n=wrongIds().length;$('#mc').textContent=n||''}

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
  run={mode,title,ids,ord:ids.map(id=>order(byId.get(id))),ans:ids.map(()=>null),flag:ids.map(()=>false),i:0,end:min?Date.now()+min*60000:0,t0:Date.now(),over:false};
  persist();location.hash='run';route();
}
const persist=()=>save('mln.run',run);

function home(){
  const seen=QUESTIONS.filter(q=>q.id in stats).length,right=QUESTIONS.filter(q=>stats[q.id]===1).length,open=run&&!run.over;
  app.innerHTML=`<h1>Practise for the computer-based final exam</h1>
  <p class="mute">${QUESTIONS.length} questions across the ${CHAPTERS.length} textbook chapters. You have answered ${seen}, ${right} of them correctly on your last try.</p>
  ${open?`<div class="card row"><span>You have an unfinished session: <b>${esc(run.title)}</b> (${run.ans.filter(a=>a!==null).length}/${run.ids.length} answered).</span><a class="btn pri" style="text-decoration:none" href="#run">Resume</a></div>`:''}
  <h2>Mock exam</h2>${examForm()}<h2>Practice by topic</h2>${topicTable()}`;
  bindExam();bindTopics();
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
  app.innerHTML=`<div class="quiz"><section class="card" id="q"></section><aside class="card side"><div id="tm" class="time" ${run.end?'':'hidden'}></div><div class="mute" id="cnt"></div><div class="pal" id="pal"></div><button class="btn pri" id="fin" style="width:100%">${run.mode==='exam'?'Submit exam':'Finish'}</button><p class="mute" style="font-size:13.5px;margin:12px 0 0">Keys: A–D or 1–4 to answer, ← → to move, F to flag.</p></aside></div>`;
  $('#pal').innerHTML=run.ids.map((_,i)=>`<button data-i="${i}" aria-label="Question ${i+1}">${i+1}</button>`).join('');
  $('#pal').onclick=e=>{if(e.target.dataset.i){run.i=+e.target.dataset.i;draw()}};
  $('#fin').onclick=()=>{const n=run.ans.filter(a=>a===null).length;if(run.mode!=='exam'||!n||confirm(`${n} question${n>1?'s are':' is'} unanswered. Submit anyway?`))finish()};
  if(run.end){const f=()=>{const s=Math.max(0,Math.ceil((run.end-Date.now())/1000)),el=$('#tm');if(!el)return clearInterval(tick);el.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;el.classList.toggle('low',s<300);if(!s)finish()};tick=setInterval(f,500);f();if(run.over)return}
  draw();
}
function draw(){
  const i=run.i,q=byId.get(run.ids[i]),a=run.ans[i],show=run.mode!=='exam'&&a!==null;
  $('#q').innerHTML=`<div class="qmeta"><span>Question ${i+1} of ${run.ids.length}</span><span>${run.mode==='exam'?'':esc(topicOf[q.t].name)}</span></div><p class="qt" lang="vi">${esc(q.q)}</p>
  <div lang="vi">${run.ord[i].map((k,p)=>{const c=show?(k===q.a?'ok':k===a?'bad':''):(k===a?'sel':'');return `<button class="opt ${c}" data-k="${k}" ${show?'disabled':''}><b>${L[p]}</b><span>${esc(q.o[k])}</span>${show&&k===q.a?'<em>Correct</em>':show&&k===a?'<em>Your answer</em>':''}</button>`}).join('')}</div>
  ${show?why(q):''}<div class="row" style="margin-top:16px"><button class="btn" id="pv" ${i?'':'disabled'}>Previous</button><button class="btn ${show?'pri':''}" id="nx" ${i<run.ids.length-1?'':'disabled'}>Next</button><button class="btn" id="fl" aria-pressed="${run.flag[i]}">${run.flag[i]?'Remove flag':'Flag'}</button></div>`;
  $('#q').querySelectorAll('.opt').forEach(b=>b.onclick=()=>pick(+b.dataset.k));
  $('#pv').onclick=()=>move(-1);$('#nx').onclick=()=>move(1);$('#fl').onclick=flag;
  [...$('#pal').children].forEach((b,j)=>{const x=run.ans[j],ok=x===byId.get(run.ids[j]).a;b.className=(x===null?'':run.mode==='exam'?'done':ok?'ok':'bad')+(run.flag[j]?' flag':'')+(j===i?' cur':'')});
  const pal=$('#pal'),cur=pal.children[i];if(cur.offsetTop<pal.scrollTop+pal.offsetTop||cur.offsetTop+34>pal.scrollTop+pal.offsetTop+pal.clientHeight)pal.scrollTop=cur.offsetTop-pal.offsetTop-60;
  $('#cnt').textContent=`${run.ans.filter(x=>x!==null).length} of ${run.ids.length} answered`;persist();
}
const why=q=>`<div class="why" lang="vi">${esc(q.e||`Ôn lại: Giáo trình 2021, tr. ${topicOf[q.t].p}`)}</div>`;
function pick(k){if(run.mode!=='exam'){if(run.ans[run.i]!==null)return;mark(run.ids[run.i],k===byId.get(run.ids[run.i]).a)}run.ans[run.i]=k;draw()}
function move(d){const n=run.i+d;if(n>=0&&n<run.ids.length){run.i=n;draw()}}
function flag(){run.flag[run.i]=!run.flag[run.i];draw()}
function finish(){clearInterval(tick);run.over=true;run.t1=run.end?Math.min(Date.now(),run.end):Date.now();
  if(run.mode==='exam')run.ids.forEach((id,i)=>mark(id,run.ans[i]===byId.get(id).a));persist();result();scrollTo(0,0)}
function result(){
  const rows=run.ids.map((id,i)=>({q:byId.get(id),a:run.ans[i],ord:run.ord[i],i})).filter(r=>run.mode==='exam'||r.a!==null),ok=rows.filter(r=>r.a===r.q.a).length,n=rows.length,sec=Math.round((run.t1-run.t0)/1000),g={};
  rows.forEach(r=>{const t=g[r.q.t]??=[0,0];t[1]++;if(r.a===r.q.a)t[0]++});
  const bad=rows.filter(r=>r.a!==r.q.a);
  app.innerHTML=`<h1>${esc(run.title)}</h1><div class="card"><div class="score">${n?(ok/n*10).toFixed(1):'0.0'}<span style="font-size:20px" class="mute"> / 10</span></div><p>${ok} of ${n} correct in ${Math.floor(sec/60)} min ${sec%60} s.</p><div class="row">${bad.length?'<button class="btn pri" id="re">Practise the ones I missed</button>':''}<a class="btn" style="text-decoration:none" href="#">Back to start</a></div></div>
  <h2>By topic</h2><div class="card" style="padding:4px 14px"><table class="topics">${CHAPTERS.flatMap(c=>c.topics).filter(t=>g[t.id]).map(t=>`<tr><td>${esc(t.name)}</td><td class="n">${g[t.id][0]}/${g[t.id][1]}</td></tr>`).join('')}</table></div>
  <h2>Review</h2><label class="row"><input type="checkbox" id="ob" ${bad.length?'checked':''}> Only show missed questions</label><div id="rv"></div>`;
  const rv=()=>$('#rv').innerHTML=($('#ob').checked?bad:rows).map(r=>item(r.q,r.ord,r.a,r.i+1)).join('')||'<p class="mute">Nothing missed.</p>';rv();$('#ob').onchange=rv;
  if($('#re'))$('#re').onclick=()=>start('practice',bad.map(r=>r.q.id),'Missed questions');
}
const item=(q,ord,a,n)=>`<div class="item" lang="vi"><b>${n}. ${esc(q.q)}</b><ol>${ord.map(k=>`<li class="${k===q.a?'ok':k===a?'bad':''}">${esc(q.o[k])}</li>`).join('')}</ol>${a===null?'<p class="mute" lang="en" style="margin:6px 0 0">Not answered</p>':''}${why(q)}</div>`;
function mistakes(){const ids=wrongIds();
  app.innerHTML=`<h1>Mistakes</h1>${ids.length?`<p>${ids.length} question${ids.length>1?'s':''} you got wrong last time. Answer one correctly and it leaves this list.</p><button class="btn pri" id="go">Practise these</button><div style="margin-top:16px">${ids.map((id,i)=>{const q=byId.get(id);return item(q,q.o.map((_,k)=>k),undefined,i+1)}).join('')}</div>`:'<p class="mute">Nothing here yet. Questions you answer wrongly are collected here so you can redo them.</p>'}`;
  if(ids.length)$('#go').onclick=()=>{if(okLeave())start('practice',shuffle(ids),'Mistakes')}}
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
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.hash==='#'+h));
  ({exam(){app.innerHTML=`<h1>Mock exam</h1><p class="mute">Questions are drawn from every topic in proportion to its size. Check your faculty's question count and time, then set the same here.</p>${examForm()}`;bindExam()},practice(){app.innerHTML=`<h1>Practice by topic</h1><p class="mute">You see the right answer after each question. New questions come first, then ones you missed.</p>${topicTable()}`;bindTopics()},mistakes,browse,run:quiz}[h]||home)();
}
addEventListener('hashchange',()=>{route();scrollTo(0,0)});
addEventListener('keydown',e=>{if(!$('#q')||e.metaKey||e.ctrlKey||e.altKey||/INPUT|SELECT/.test(e.target.tagName))return;const k=e.key.toLowerCase();let p='abcd'.indexOf(k);if(p<0)p='1234'.indexOf(k);
  if(p>=0){const o=run.ord[run.i][p];if(o!==undefined)pick(o)}else if(k==='arrowright')move(1);else if(k==='arrowleft')move(-1);else if(k==='f')flag()});
const setTheme=t=>{document.documentElement.dataset.theme=t;save('mln.theme',t)};
setTheme(load('mln.theme',matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
$('#theme').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
run=load('mln.run',null);if(run&&(!Array.isArray(run.ids)||run.ids.some(id=>!byId.has(id))))run=null;
badge();route();
