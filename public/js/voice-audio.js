(function installVoiceAudio(window,document) {
    'use strict';
    if(window.IGuguruVoiceAudio)return;
    // One page-local lease. Only the current token can change or release it.
    let lease=null, phase='IDLE', suspended=false;
    function hidden(){return suspended||document.hidden===true;}
    window.addEventListener('pagehide',()=>{suspended=true;});
    window.addEventListener('pageshow',()=>{suspended=false;});
    function nativeSpeechBusy(){
        try {
            const s=window.speechSynthesis;
            if(!s)return false;
            return s.speaking!==false||s.pending!==false||s.paused!==false;
        } catch(ignore){return true;}
    }
    function acquire(owner){
        if(owner!=='recognition'&&owner!=='synthesis')return {ok:false,code:'invalid-owner'};
        if(hidden())return {ok:false,code:'page-hidden'};
        if(lease)return {ok:false,code:phase==='BLOCKED'?'audio-blocked':lease.owner+'-busy'};
        if(owner==='recognition'&&nativeSpeechBusy())return {ok:false,code:'native-busy'};
        lease=Object.freeze({owner});phase='STARTING';
        return {ok:true,lease};
    }
    function update(token,next){
        if(!lease||token!==lease||!['STARTING','LISTENING','SPEAKING','STOPPING','BLOCKED'].includes(next))return false;
        phase=next;return true;
    }
    // Keep the foreground lock through native end, including cancellation.
    let finish=null;
    function whenReady(token,invoke,fail){
        if(!lease||token!==lease)return;
        const standby=window.IGuguruVoiceStandby;
        if(!standby){invoke();return;}
        const held=new Promise(resolve=>{finish=resolve;});
        standby.foreground(()=>{
            if(token===lease)invoke();
            return held;
        }).catch(()=>{if(token===lease)fail();});
    }
    function release(token){
        if(!lease||token!==lease)return false;
        lease=null;phase='IDLE';
        finish?.();finish=null;return true;
    }
    function state(){return {owner:lease?lease.owner:null,state:phase};}
    window.IGuguruVoiceAudio=Object.freeze({acquire,update,whenReady,release,state,nativeSpeechBusy});
})(window,document);
