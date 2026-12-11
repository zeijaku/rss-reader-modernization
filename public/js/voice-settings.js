(function installVoiceSettings(window){
    'use strict';
    if(window.IGuguruVoiceSettings)return;
    const defaults=Object.freeze({version:1,enabled:true,localOnly:false,voiceURI:'',rate:1,pitch:1,volume:1,rememberConsent:false,recognitionMode:'standard',autoSubmit:false,autoSpeak:false,silenceMs:1500,autoDelayMs:3000});
    function validate(v){
        const num=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
        if(!v||v.version!==1||typeof v.enabled!=='boolean'||typeof v.localOnly!=='boolean'||
            typeof v.rememberConsent!=='boolean'||typeof v.voiceURI!=='string'||v.voiceURI.length>512||
            !num(v.rate,.5,2)||!num(v.pitch,.5,2)||!num(v.volume,0,1))return null;
        if(v.recognitionMode!==undefined&&!['standard','prefer','local','off'].includes(v.recognitionMode))return null;
        if((v.autoSubmit!==undefined&&typeof v.autoSubmit!=='boolean')||(v.autoSpeak!==undefined&&typeof v.autoSpeak!=='boolean')||
            (v.silenceMs!==undefined&&(!Number.isInteger(v.silenceMs)||v.silenceMs<500||v.silenceMs>3000||v.silenceMs%500!==0)))return null;
        if(v.autoDelayMs!==undefined&&![1000,2000,3000,5000,10000].includes(v.autoDelayMs))return null;
        return {version:1,enabled:v.enabled,localOnly:v.localOnly,voiceURI:v.voiceURI,
            rate:v.rate,pitch:v.pitch,volume:v.volume,rememberConsent:v.rememberConsent,recognitionMode:v.recognitionMode??'standard',autoSubmit:v.autoSubmit??false,autoSpeak:v.autoSpeak??false,silenceMs:v.silenceMs??1500,autoDelayMs:v.autoDelayMs??3000};
    }
    function open(owner){
        const key=typeof owner==='string'&&/^[1-9]\d{0,19}$/.test(owner)?'iguguru.voice.settings.v1.'+owner:null;
        const safeDefaults=()=>({...defaults,recognitionMode:'off',localOnly:true});
        let settings={...defaults},persistent=false;
        try{
            if(key){
                const raw=window.localStorage.getItem(key);
                if(raw!==null){const parsed=JSON.parse(raw);const v=validate(parsed);settings=v||safeDefaults();}
                persistent=true;
            }
        }catch(ignore){settings=safeDefaults();}
        function get(){return {...settings};}
        function save(next){
            const value=validate(next);
            if(!value)return {ok:false,code:'invalid-settings',persistent};
            settings=value;
            try{
                if(!key)throw Error('owner');
                window.localStorage.setItem(key,JSON.stringify(value));persistent=true;
            }catch(ignore){
                persistent=false;
                settings={...value,rememberConsent:false};
                // Best effort removal of old consent if the write is denied.
                try{if(key)window.localStorage.removeItem(key);}catch(ignored){}
            }
            return {ok:true,persistent};
        }
        function reset(){return save({...defaults});}
        function revokeConsent(){return settings.rememberConsent?save({...settings,rememberConsent:false}):{ok:true,persistent};}
        return Object.freeze({get,save,reset,revokeConsent,persistent:()=>persistent});
    }
    window.IGuguruVoiceSettings=Object.freeze({open});
})(window);
