import {TapTempo,TempoEstimator} from './dsp.js';
const $=id=>document.getElementById(id), manual=new TapTempo();
let session=null, generation=0, micResult=null, heldResult=null, multiplier=1, lastTap=-Infinity, pulseTimer, trace=[], previous=null,lastDraw=0, lastMosh=-Infinity;
const canvas=$('trace'),ctx=canvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
const genre=b=>b<80?'Ambient / Hip Hop':b<110?'Hip Hop / Downtempo':b<130?'House / Disco':b<155?'Techno / Trance':b<185?'Drum & Bass / Jungle':'Hardcore';
function current(){
 const tap=manual.result(), recent=performance.now()-lastTap<3000;
 if(session&&micResult){if(recent&&tap.bpm&&tap.count>=3){const a=micResult.bpm,b=tap.bpm;if(Math.abs(a/b-1)<.06)return {...micResult,bpm:a*.65+b*.35,source:'HYBRID',stability:tap.stability};return {...tap,source:'TAP / MIC HINT'}}return {...micResult,source:'MIC',stability:null}}
 if(!session&&heldResult)return {...heldResult,source:'MIC / HOLD'};
 if(!session||recent)return {...tap,source:'MANUAL / TAP'};
 return {bpm:0,confidence:0,stability:null,source:'MIC'};
}
function render(){
 const r=current(), b=r.bpm*multiplier, m=manual.result();
 $('bpm').textContent=b?b.toFixed(1):'---';$('source').textContent=r.source;
 $('genre').textContent=b?genre(b):session?'Слухаю ритм…':'Торкнись у ритмі';
 $('alternate').textContent=r.alternative?'ALT '+(r.alternative*multiplier).toFixed(1):'';
 for(const id of ['confidence','stability']){const v=r[id];$(id).textContent=b&&v!=null?Math.round(v*100)+'%':'—';$(id+'-meter').value=b&&v!=null?v:0}
 $('count').textContent=m.count;$('interval').textContent=m.intervals.length?Math.round(m.intervals.at(-1))+' ms':'—';
 $('half').disabled=!b||b/2<20;$('double').disabled=!b||b*2>400;
}
function draw(force=false){
 if(!force&&performance.now()-lastDraw<80)return;lastDraw=performance.now();
 const css=getComputedStyle(document.documentElement), ink=css.getPropertyValue('--foreground').trim(),accent=css.getPropertyValue('--page-accent').trim(),w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);ctx.strokeStyle=ink;ctx.globalAlpha=.18;
 for(let i=0;i<=8;i++){ctx.beginPath();ctx.moveTo(i*w/8,0);ctx.lineTo(i*w/8,h);ctx.stroke()}
 ctx.globalAlpha=1;ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.beginPath();
 const points=trace.slice(-160);points.forEach((v,i)=>{const x=(160-points.length+i)*w/159,y=h-8-Math.min(1,v/8)*(h-16);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();
 // Temporal block retention: reuse a region of the preceding signal frame after a tap,
 // offset into the new frame. Never touch measurement text or controls.
 if(previous&&!reduce.matches&&performance.now()-lastMosh<110){ctx.globalAlpha=.55;ctx.drawImage(previous,500,12,112,70,465,12,112,70);ctx.globalAlpha=1}
 if(!previous){previous=document.createElement('canvas');previous.width=w;previous.height=h}
 const p=previous.getContext('2d');p.clearRect(0,0,w,h);p.drawImage(canvas,0,0);
}
function tap(){
 const now=performance.now();if(now-lastTap<100)return;
 if(heldResult){manual.clear();multiplier=1;$('state').textContent='READY';$('message').textContent='Новий ручний вимір.';}
 if(now-lastTap>3000)multiplier=1;
 heldResult=null;lastTap=now;manual.tap(now);if($('haptics').checked)navigator.vibrate?.(10);
 $('tap').classList.add('hit');clearTimeout(pulseTimer);pulseTimer=setTimeout(()=>$('tap').classList.remove('hit'),80);
 if(now-lastMosh>1200)lastMosh=now;
 if(!session){trace.push(8);if(trace.length>160)trace.shift();draw(true)}
 render();
}
$('tap').addEventListener('click',tap);
window.addEventListener('keydown',e=>{if(e.code!=='Space'||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;if(e.target instanceof Element&&e.target.closest('button,input,textarea,select,summary,a,[contenteditable]'))return;e.preventDefault();tap()});
function close(s){if(!s)return;s.stream?.getTracks().forEach(t=>t.stop());if(s.node){s.node.port.onmessage=null;s.node.disconnect()}if(s.context&&s.context.state!=='closed')s.context.close().catch(()=>{})}
function stop(){generation++;const s=session;if(s&&micResult)heldResult={...current()};session=null;close(s);micResult=null;$('mic').textContent='MIC / OFF';$('mic').setAttribute('aria-pressed','false');$('state').textContent=heldResult?'HOLD':'READY';$('message').textContent=heldResult?'Мікрофон вимкнено. Останній темп збережено.':'Мікрофон вимкнено.';render()}
async function start(){
 const token=++generation,s={};heldResult=null;multiplier=1;session=s;$('mic').textContent='MIC / CANCEL';$('mic').setAttribute('aria-pressed','true');$('state').textContent='CONNECTING';
 try{
  const C=window.AudioContext||window.webkitAudioContext;if(!C||!navigator.mediaDevices?.getUserMedia)throw Error('Web Audio або мікрофон недоступний');
  s.context=new C();await s.context.resume();
  s.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});
  if(token!==generation){close(s);return}
  await s.context.audioWorklet.addModule(new URL('./worklet.js',import.meta.url));if(token!==generation){close(s);return}
  const source=s.context.createMediaStreamSource(s.stream),node=new AudioWorkletNode(s.context,'tap-analysis');s.node=node;const mute=s.context.createGain();mute.gain.value=0;source.connect(node).connect(mute).connect(s.context.destination);
  const estimator=new TempoEstimator(s.context.sampleRate);let frames=0;
  node.port.onmessage=e=>{if(token!==generation)return;for(const f of e.data){estimator.push(f);trace.push(f.flux);if(trace.length>160)trace.shift();frames++}draw();if(frames>=Math.round(estimator.hz*.5)){frames=0;const hint=performance.now()-lastTap<3000&&manual.result().count>=3?manual.result().bpm:0;micResult=estimator.estimate(hint);$('state').textContent=micResult?'TRACKING':'LISTENING';render()}};
  s.stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(token===generation){stop();$('message').textContent='Мікрофон відключено.'}},{once:true}));
  $('mic').textContent='MIC / ON';$('state').textContent='LISTENING';$('message').textContent='Аналіз локальний. Для оцінки потрібно приблизно 4–12 секунд.';
 }catch(e){close(s);if(token===generation){stop();$('message').textContent='Мікрофон: '+(e.message||e.name);}}
}
$('mic').onclick=()=>{if(session)stop();else start()};
$('reset').onclick=()=>{stop();heldResult=null;$('state').textContent='READY';manual.clear();lastTap=-Infinity;multiplier=1;trace=[];previous=null;draw(true);$('message').textContent='Скинуто. Торкнись у ритмі або ввімкни мікрофон.';render()};
$('half').onclick=()=>{multiplier/=2;render()};$('double').onclick=()=>{multiplier*=2;render()};
window.addEventListener('pagehide',stop);setInterval(()=>{if(!session&&performance.now()-lastTap<3000){trace.push(0);if(trace.length>160)trace.shift();draw()}},80);
draw(true);render();
