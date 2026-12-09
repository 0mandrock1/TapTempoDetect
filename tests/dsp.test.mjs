import test from 'node:test';import assert from 'node:assert/strict';import {TapTempo,SpectralFlux,TempoEstimator} from '../src/dsp.js';
test('tap first, debounce, robust outlier, restart',()=>{const t=new TapTempo();assert.equal(t.tap(0).count,1);t.tap(20);assert.equal(t.tap(500).bpm,120);for(const x of [1000,1500,2000,3000,3500,4000])t.tap(x);assert.equal(t.result().bpm,120);assert.equal(t.tap(8000).bpm,0);assert.equal(t.tap(8400).bpm,150)});
function signal(bpm,rate,seconds,mode='kick'){
 const d=new SpectralFlux(rate),e=new TempoEstimator(rate);let seed=7;
 for(let i=0;i<seconds*rate;i+=512){const a=new Float32Array(512);for(let j=0;j<a.length;j++){const t=(i+j)/rate,p=t%(60/bpm);seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=(seed/4294967296-.5);a[j]=mode==='silence'?0:mode==='tone'?.12*Math.sin(2*Math.PI*440*t):mode==='noise'?noise*.05:(.7*Math.exp(-p*45)*Math.sin(2*Math.PI*85*p)+.18*Math.exp(-p*85)*noise+(mode==='mixed'?.12*Math.exp(-((t+60/bpm/2)%(60/bpm))*90)*noise:0));}d.push(a,f=>e.push(f))}
 return e;
}
for(const rate of [44100,48000])for(const bpm of [70,90,120,128,145,174,200])test('FFT '+rate+' Hz / '+bpm+' BPM',()=>{const e=signal(bpm,rate,10,'mixed');const r=e.estimate();assert.ok(r,JSON.stringify(r));assert.ok(Math.abs(r.bpm-bpm)<1.5,JSON.stringify(r))});
for(const mode of ['silence','tone','noise'])test('reject '+mode,()=>assert.equal(signal(120,48000,8,mode).estimate(),null));
test('silence after music clears old result',()=>{const e=signal(128,48000,8);assert.ok(e.estimate());for(let i=0;i<200;i++)e.push({flux:0,rms:0});assert.equal(e.estimate(),null)});
