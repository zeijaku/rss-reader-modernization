(function installVoiceWidgets(window,document){
    'use strict';
    if(window.IGuguruVoiceWidgets)return;
    const labels=Object.freeze({weather:'Weather',traffic:'Traffic',disaster:'Disaster'});
    const bridges=Object.freeze({weather:'IGuguruWeatherRead',traffic:'IGuguruTrafficRead',disaster:'IGuguruDisasterRead'});
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const fail=text=>({ok:false,text});
    function valid(req,ctx,intent){
        return req?.intent===intent&&own(labels,req.target)&&ctx?.isCurrent()&&ctx.card?.isConnected&&
            ctx.card.dataset.dashboardWidgetType===req.target&&ctx.card.dataset.dashboardWidgetId===ctx.widgetId;
    }
    async function refresh(req,ctx){
        if(!valid(req,ctx,'widget.refresh'))return fail('更新対象を確認できません。');
        const name=labels[req.target],bridge=window[bridges[req.target]];
        if(typeof bridge?.refresh!=='function')return fail(name+' Widgetの更新処理を利用できません。');
        const operation=bridge.refresh(ctx.card);
        if(operation?.kind==='blocked')return fail(name+' Widgetは更新間隔制限中です。時間をおいて再実行してください。');
        if(!['started','joined'].includes(operation?.kind)||!operation.task||typeof operation.task.then!=='function')
            return fail(name+' Widgetの更新を開始できません。');
        const data=await operation.task;
        if(!ctx.isCurrent())return fail('更新対象が変更されました。');
        if(!data||typeof bridge.isCurrent!=='function'||!bridge.isCurrent(ctx.card,data))return fail(name+' Widgetの情報取得を確認できませんでした。Widgetの表示をご確認ください。');
        if(req.target==='weather'&&data.stale!==false)return fail('Weather Widgetの取得処理は終了しましたが、最新の予報を確認できません。Widgetをご確認ください。');
        const text=name+' Widgetの'+(operation.kind==='joined'?'進行中の取得処理':'更新処理')+'が完了しました。取得結果はキャッシュや一部未確認の情報を含む場合があります。Widgetで詳細をご確認ください。';
        return {ok:true,text};
    }
    function show(req,ctx){
        if(!valid(req,ctx,'widget.show')||!ctx.card.getClientRects().length||window.getComputedStyle(ctx.card).visibility!=='visible')
            return fail('表示対象を確認できません。');
        return {ok:true,text:labels[req.target]+' Widgetを表示します。',showWidget:true};
    }
    function reveal(resolveTarget,modal){
        const instance=window.bootstrap?.Modal?.getInstance(modal);
        if(typeof resolveTarget!=='function'||!instance||!modal.classList.contains('show')||!resolveTarget())return false;
        let cancelled=false,timeout=null;
        const cancel=()=>{cancelled=true;cleanup();};
        const visibility=()=>{if(document.hidden)cancel();};
        const cleanup=()=>{
            if(timeout!==null){window.clearTimeout(timeout);timeout=null;}
            modal.removeEventListener('hidden.bs.modal',hidden);
            window.removeEventListener('pagehide',cancel);
            document.removeEventListener('visibilitychange',visibility);
        };
        const hidden=()=>{
            cleanup();
            // Bootstrap restores the invoking button synchronously on hidden.
            // Focus the actual card afterwards, with no arbitrary selectors.
            Promise.resolve().then(()=>{
                if(cancelled||document.hidden||modal.classList.contains('show')||document.querySelector('.modal.show,.offcanvas.show,.offcanvas.showing,[aria-modal="true"]'))return;
                const card=resolveTarget();
                if(!card?.isConnected||!card.getClientRects().length||window.getComputedStyle(card).visibility!=='visible')return;
                const had=card.hasAttribute('tabindex');
                if(!had)card.setAttribute('tabindex','-1');
                card.classList.add('voice-widget-target');
                const clear=()=>{
                    card.classList.remove('voice-widget-target');
                    if(!had&&card.getAttribute('tabindex')==='-1')card.removeAttribute('tabindex');
                };
                card.addEventListener('blur',clear,{once:true});
                card.focus({preventScroll:true});
                if(document.activeElement!==card){clear();card.removeEventListener('blur',clear);return;}
                card.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});
            });
        };
        modal.addEventListener('hidden.bs.modal',hidden,{once:true});
        window.addEventListener('pagehide',cancel,{once:true});
        document.addEventListener('visibilitychange',visibility);
        // If Bootstrap never delivers hidden (e.g. interrupted transition),
        // do not retain the card/owner closure and listeners indefinitely.
        timeout=window.setTimeout(cancel,5000);
        try{instance.hide();}catch(ignore){cancel();return false;}
        if(modal.classList.contains('show')){cancel();return false;}
        return true;
    }
    window.IGuguruVoiceWidgets=Object.freeze({refresh,show,reveal});
})(window,document);
