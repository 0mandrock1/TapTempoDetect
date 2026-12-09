const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const median=a=>{const b=[...a].sort((x,y)=>x-y), n=b.length;return n%2?b[n>>1]:(b[n/2-1]+b[n/2])/2};
export class TapTempo {
  times=[];
  clear(){this.times=[]}
  tap(t){
    const last=this.times.at(-1);
    if(last!==undefined&&t-last<100)return this.result();
    if(last!==undefined&&t-last>3000)this.clear();
    this.times.push(t);if(this.times.length>17)this.times.shift();
    return this.result();
  }
  result(){
    const a=this.times.slice(1).map((t,i)=>t-this.times[i]);
    if(!a.length)return {bpm:0,confidence:0,stability:0,count:this.times.length,intervals:a};
    const m=median(a), mad=median(a.map(x=>Math.abs(x-m)));
    const good=a.filter(x=>Math.abs(x-m)<=Math.max(m*.12,3*mad,18));
    const mean=good.reduce((s,x)=>s+x,0)/good.length, bpm=60000/mean;
    const cv=Math.sqrt(good.reduce((s,x)=>s+(x-mean)**2,0)/good.length)/mean;
    const stability=clamp(1-3*cv,0,1)*good.length/a.length;
    return {bpm:bpm>=30&&bpm<=280?bpm:0,confidence:Math.min(1,good.length/8)*stability,stability,count:this.times.length,intervals:a};
  }
}
export class SpectralFlux {
  constructor(rate,n=2048,hop=512){
    this.rate=rate;this.n=n;this.hop=hop;this.ring=new Float32Array(n);this.re=new Float64Array(n);this.im=new Float64Array(n);this.prev=new Float64Array(n/2);this.win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(n-1)));this.rev=new Uint16Array(n);this.cos=new Float64Array(n/2);this.sin=new Float64Array(n/2);
    for(let i=0,j=0;i<n;i++){this.rev[i]=j;let b=n>>1;while(b&&(j&b)){j^=b;b>>=1}j^=b}
    for(let i=0;i<n/2;i++){this.cos[i]=Math.cos(-2*Math.PI*i/n);this.sin[i]=Math.sin(-2*Math.PI*i/n)}
    this.pos=0;this.total=0;this.floor=new Float64Array(4).fill(.002);
  }
  push(samples,emit){
    for(const v of samples){this.ring[this.pos]=v;this.pos=(this.pos+1)%this.n;this.total++;
      if(this.total>=this.n&&this.total%this.hop===0)emit(this.frame());}
  }
  frame(){
    const {n,re,im,ring,win,rev}=this;let power=0;
    for(let i=0;i<n;i++){const v=ring[(this.pos+i)%n];power+=v*v;re[rev[i]]=v*win[i];im[rev[i]]=0}
    for(let len=2;len<=n;len*=2){const half=len/2,step=n/len;
      for(let i=0;i<n;i+=len)for(let j=0;j<half;j++){const a=i+j,b=a+half,k=j*step, x=re[b]*this.cos[k]-im[b]*this.sin[k],y=re[b]*this.sin[k]+im[b]*this.cos[k];re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y}}
    const bands=[0,0,0,0],count=[0,0,0,0], levels=[0,0,0,0];
    for(let k=1;k<n/2;k++){const f=k*this.rate/n;if(f<35||f>12000)continue;const b=f<160?0:f<650?1:f<2500?2:3;
      const m=Math.log1p(80*Math.hypot(re[k],im[k])/n);
      bands[b]+=Math.max(0,m-this.prev[k]);levels[b]+=m;count[b]++;this.prev[k]=m;}
    const rms=Math.sqrt(power/n);
    const novelty=bands.map((v,b)=>{v/=Math.max(1,count[b]);this.floor[b]=.985*this.floor[b]+.015*v;return rms<.0005?0:Math.min(12,v/(.001+this.floor[b]));});
    return {flux:novelty[0]*.42+novelty[1]*.28+novelty[2]*.2+novelty[3]*.1,low:novelty[0],rms,bands:levels.map((v,b)=>v/Math.max(1,count[b]))};
  }
}
export class TempoEstimator {
  constructor(rate,hop=512){this.hz=rate/hop;this.max=Math.round(this.hz*12);this.frames=[];this.silent=0}
  push(frame){this.frames.push(frame);if(this.frames.length>this.max)this.frames.shift();this.silent=frame.rms<.0005?this.silent+1:0}
  estimate(hint=0){
    const {frames,hz}=this,n=frames.length;
    if(n<hz*4||this.silent>hz*1.8)return null;
    const values=frames.map(x=>x.flux), mean=values.reduce((s,x)=>s+x,0)/n;
    if(mean<.005)return null;
    const a=values.map(x=>Math.max(0,x-mean*.8));
    const center=a.reduce((s,x)=>s+x,0)/n;for(let i=0;i<n;i++)a[i]-=center;
    const maxlag=Math.ceil(hz*60/45)+2,minlag=Math.floor(hz*60/240)-1,ac=new Float64Array(maxlag+1);
    for(let lag=0;lag<=maxlag;lag++){let xy=0,xx=0,yy=0;for(let i=lag;i<n;i++){const x=a[i],y=a[i-lag];xy+=x*y;xx+=x*x;yy+=y*y}ac[lag]=xy/Math.sqrt(xx*yy||1)}
    const candidates=[];
    for(let l=minlag+1;l<maxlag;l++){
      if(ac[l]<.12||ac[l]<ac[l-1]||ac[l]<ac[l+1])continue;
      const d=ac[l-1]-2*ac[l]+ac[l+1],delta=d?clamp(.5*(ac[l-1]-ac[l+1])/d,-.5,.5):0;
      const bpm=60*hz/(l+delta);
      if(bpm<45||bpm>240)continue;
      const prior=hint?Math.exp(-.5*(Math.log2(bpm/hint)/.17)**2):Math.exp(-.5*(Math.log2(bpm/120)/.85)**2);
      const sub=Math.max(0,...[2,3,4].map(k=>{const j=Math.round(l/k);return j>=minlag?Math.max(ac[j-1],ac[j],ac[j+1]):0}));
      const score=ac[l]*(.82+.18*prior)-.13*Math.max(0,sub-.35)+(hint?.32*prior:0);
      candidates.push({bpm,score,periodicity:ac[l]});
    }
    candidates.sort((a,b)=>b.score-a.score);
    const best=candidates[0];if(!best||best.periodicity<.35)return null;
    const alternative=candidates.find(x=>Math.abs(Math.log2(x.bpm/best.bpm))>.35);
    return {bpm:best.bpm,confidence:clamp(best.periodicity*(.7+.3*Math.min(1,n/(hz*8))),0,1),alternative:alternative?.bpm??null};
  }
}
