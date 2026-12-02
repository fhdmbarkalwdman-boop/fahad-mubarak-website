(function(){
var f=document.getElementById('f'),steps=[].slice.call(f.querySelectorAll('.step')),cur=0,LAST=6,DONE=7;
var bar=document.getElementById('bar'),count=document.getElementById('count'),prev=document.getElementById('prev'),next=document.getElementById('next'),nav=document.getElementById('nav'),alertBox=document.getElementById('alert');
var KEY='atallam-survey-sent';
var starWords=['','ضعيف','مقبول','جيد','جيد جدًا','ممتاز'];
function store(k,v){try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){return null}}
function show(i,back){
  steps[cur].classList.remove('on','back');
  cur=i;var s=steps[cur];s.classList.add('on');if(back)s.classList.add('back');
  var pct=cur>=DONE?100:Math.round(cur/LAST*100);bar.style.width=pct+'%';
  count.textContent=(cur>0&&cur<DONE)?('الصفحة '+cur+' من '+LAST):'';
  nav.style.display=cur>=DONE?'none':'flex';
  prev.style.display=cur===0?'none':'';
  next.textContent=cur===0?'ابدأ':(cur===LAST?'إرسال':'التالي');
  window.scrollTo({top:0,behavior:'smooth'});
}
function valid(i){
  var ok=true,first=null;
  [].forEach.call(steps[i].querySelectorAll('.q[data-req]'),function(q){
    var t=q.getAttribute('data-req'),good=true;
    if(t==='r'||t==='c')good=!!q.querySelector('input:checked');
    if(t==='t'){var el=q.querySelector('input.field,textarea');good=el.value.trim().length>0}
    q.classList.toggle('bad',!good);
    if(!good){ok=false;if(!first)first=q}
  });
  if(first){first.scrollIntoView({behavior:'smooth',block:'center'});var el=first.querySelector('input,textarea');if(el)el.focus({preventScroll:true})}
  return ok;
}
f.addEventListener('change',function(e){var q=e.target.closest('.q');if(q)q.classList.remove('bad');paintStars(e.target)});
f.addEventListener('input',function(e){var q=e.target.closest('.q');if(q&&e.target.value.trim())q.classList.remove('bad')});
function paintStars(inp){
  var box=inp.closest('.stars');if(!box)return;
  var labels=[].slice.call(box.querySelectorAll('label')),n=0;
  labels.forEach(function(l,k){if(l.querySelector('input').checked)n=k+1});
  labels.forEach(function(l,k){l.classList.toggle('f',k<n)});
  box.parentNode.querySelector('.star-txt').textContent=n?(starWords[n]+' · '+n+' من 5'):'';
}
[].forEach.call(f.querySelectorAll('.stars'),function(box){
  var labels=[].slice.call(box.querySelectorAll('label'));
  labels.forEach(function(l,k){
    l.addEventListener('mouseenter',function(){labels.forEach(function(x,j){x.classList.toggle('f',j<=k)})});
  });
  box.addEventListener('mouseleave',function(){paintStars(box.querySelector('input'))});
});
next.addEventListener('click',function(){
  if(cur===0){show(1);return}
  if(!valid(cur))return;
  if(cur<LAST){show(cur+1);return}
  send();
});
prev.addEventListener('click',function(){if(cur>0)show(cur-1,true)});
f.addEventListener('keydown',function(e){if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type==='text'){e.preventDefault();next.click()}});
f.addEventListener('submit',function(e){e.preventDefault();if(cur!==LAST){show(LAST);return}if(valid(LAST))send()});
function send(){
  next.disabled=true;prev.disabled=true;next.textContent='جارٍ الإرسال…';alertBox.classList.remove('on');
  var body=new URLSearchParams(new FormData(f)).toString();
  fetch('/atallam/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:body})
  .then(function(r){if(!r.ok)throw new Error(r.status);store(KEY,'1');show(DONE);confetti()})
  .catch(function(){alertBox.textContent='تعذّر الإرسال، تأكدوا من الاتصال بالإنترنت ثم اضغطوا «إرسال» مرة أخرى.';alertBox.classList.add('on');next.textContent='إرسال'})
  .then(function(){next.disabled=false;prev.disabled=false});
}
function confetti(){
  var c=document.getElementById('conf');c.innerHTML='';
  for(var k=0;k<34;k++){var i=document.createElement('i');i.style.left=(Math.random()*100)+'%';i.style.animationDelay=(Math.random()*.9)+'s';i.style.animationDuration=(2+Math.random()*1.6)+'s';c.appendChild(i)}
  setTimeout(function(){c.innerHTML=''},4200);
}
document.getElementById('again').addEventListener('click',function(){store(KEY,null);f.reset();[].forEach.call(f.querySelectorAll('.stars label'),function(l){l.classList.remove('f')});[].forEach.call(f.querySelectorAll('.star-txt'),function(p){p.textContent=''});show(0)});
steps[0].classList.add('on');
show(store(KEY)==='1'?DONE:0);
})();
