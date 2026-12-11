(function installVoiceDashboard(window,document){
    'use strict';
    if(window.IGuguruVoiceDashboard)return;
    const failure=text=>({ok:false,text});
    const tabIndex=n=>Number.isInteger(n)&&n>=0&&n<=3;
    function switchTab(req,ctx){
        const tab=req?.params?.tabIndex;
        if(req?.intent!=='dashboard.switchTab'||req.target!=='dashboard'||!ctx?.isCurrent()||!tabIndex(tab)||!tabIndex(ctx.tabIndex))
            return failure('移動先のタブを確認できません。');
        if(tab===ctx.tabIndex)return {ok:true,text:'すでにタブ '+(tab+1)+' を表示しています。再読み込みは行いません。'};
        return {ok:true,text:'タブ '+(tab+1)+' へ移動します。',switchTab:tab};
    }
    function guard(modal){
        if(document.hidden||!modal?.isConnected||!modal.classList.contains('show'))return '音声操作画面を確認できません。';
        const overlays=Array.from(document.querySelectorAll('.modal.show,.modal[aria-modal="true"],.offcanvas.show,.offcanvas.showing,.offcanvas.hiding,[aria-modal="true"]'));
        if(overlays.some(n=>n!==modal)||document.querySelector('.widget-dragging,.widget-sort-saving,.game-widget-expanded'))
            return '別の画面操作が進行中です。完了してからタブを切り替えてください。';
        if(document.querySelector('[data-memo-inline-editing="true"],[data-memo-inline-saving="true"],[data-memo-check-saving="true"],.memo-card[aria-busy="true"]'))
            return 'Memoを編集中または保存中です。保存・編集終了後にタブを切り替えてください。';
        if(document.querySelector('#composeMailForm .compose-mail-submit[aria-busy="true"]')||
            Array.from(document.querySelectorAll('#composeMailForm .composeMailTo,#composeMailForm .composeMailSubject,#composeMailForm .composeMailBody')).some(n=>n.value.length>0)||
            document.querySelector('#composeMailForm .composeMailAttachmentList')?.children.length)
            return 'Mailの未送信入力・添付ファイルまたは送信処理があります。先に確認してください。';
        if(Array.from(document.querySelectorAll('.openai-widget')).some(card=>card.getAttribute('data-voice-navigation-blocked')!=='false'))
            return 'GPT Widgetに未送信の入力・添付ファイル、または処理中の操作があります。先に確認してください。';
        if(document.querySelector('[data-request-pending="true"]'))
            return '保存などの処理が進行中です。完了してからタブを切り替えてください。';
        if(window.IGuguruVoiceAudio&&window.IGuguruVoiceAudio.state().state!=='IDLE')
            return '音声操作の終了後にタブを切り替えてください。';
        return '';
    }
    function navigate(resolveTab,modal){
        if(typeof resolveTab!=='function')return failure('移動先を確認できません。');
        const plan=resolveTab();
        if(!plan||!tabIndex(plan.tabIndex)||!tabIndex(plan.fromTab)||plan.fromTab===plan.tabIndex)return failure('移動先が変更されました。');
        const blocked=guard(modal);
        if(blocked)return failure(blocked);
        const navigation=window.IGuguruDashboardTabSwipe;
        if(typeof navigation?.navigateFromVoice!=='function')return failure('タブ切替機能を利用できません。');
        // Known drafts cannot be discarded through voice navigation. A second
        // confirmation protects other transient state not covered by these guards.
        if(!window.confirm('タブ '+(plan.tabIndex+1)+' へ移動します。ページが切り替わるため、未保存の入力や作業状態が失われる場合があります。移動しますか？'))
            return failure('タブ移動を中止しました。');
        const next=resolveTab();
        if(!next||next.main!==plan.main||next.owner!==plan.owner||next.fromTab!==plan.fromTab||next.tabIndex!==plan.tabIndex)
            return failure('移動対象が変更されました。');
        const changed=guard(modal);
        if(changed)return failure(changed);
        if(!navigation.navigateFromVoice(next))return failure('タブ移動を開始できませんでした。現在の画面を確認してください。');
        return {ok:true,text:'タブ '+(next.tabIndex+1)+' への移動を開始しました。'};
    }
    window.IGuguruVoiceDashboard=Object.freeze({switchTab,navigate});
})(window,document);
