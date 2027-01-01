'use strict';
// Silent output. Five transferable buffers bound the backlog even if the
// worker stalls. Frame gaps reset the detector instead of splicing speech.
class SkynetInput extends AudioWorkletProcessor {
    constructor(){
        super();
        this.pool=Array.from({length:5},()=>new Float32Array(sampleRate/10));
        this.seq=this.used=0;
        this.port.onmessage=({data})=>{
            if(data==='close'){
                this.closed=true;
                this.link?.close();
                return;
            }
            this.link=data;
            data.onmessage=event=>this.pool.push(event.data);
        };
    }
    process(inputs){
        if(this.closed)return false;
        const input=inputs[0][0];
        if(!this.link||!input){this.used=0;return true;}
        for(let i=0;i<input.length;i++){
            const pcm=this.pool[this.pool.length-1];
            if(!pcm)break;
            pcm[this.used++]=input[i];
            if(this.used===pcm.length){
                this.pool.pop();
                this.used=0;
                this.link.postMessage({pcm,seq:++this.seq,endFrame:currentFrame+i+1},[pcm.buffer]);
            }
        }
        return true;
    }
}
registerProcessor('skynet-input',SkynetInput);
