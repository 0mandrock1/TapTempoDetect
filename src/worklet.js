import {SpectralFlux} from './dsp.js';
class TapAnalysis extends AudioWorkletProcessor {
  constructor(){super();this.flux=new SpectralFlux(sampleRate);this.batch=[]}
  process(inputs){
    const input=inputs[0]?.[0];if(input)this.flux.push(input,frame=>{this.batch.push(frame);if(this.batch.length>=8){this.port.postMessage(this.batch);this.batch=[]}});
    return true;
  }
}
registerProcessor('tap-analysis',TapAnalysis);
