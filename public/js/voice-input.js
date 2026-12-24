(function installVoiceInput(window){
    'use strict';
    if(window.IGuguruVoiceInput)return;
    const maxLength=600;
    function prepare(value){
        if(typeof value!=='string')return {ok:false,code:'invalid-text'};
        const text=value.trim();
        if(!text)return {ok:false,code:'empty-text'};
        if(value.length>maxLength)return {ok:false,code:'too-long'};
        if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text))return {ok:false,code:'invalid-text'};
        return {ok:true,text};
    }
    function editable(target){
        return !!(target&&(target.isContentEditable||target.closest?.('input,textarea,select,[contenteditable],[role="textbox"],[role="combobox"]')));
    }
    function shortcut(event,document){
        if(event.defaultPrevented||event.repeat||event.isComposing||event.keyCode===229||
            !event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||
            String(event.key).toLowerCase()!=='v'||document.hidden||
            editable(event.target)||editable(document.activeElement))return false;
        if(document.querySelector('.modal.show,.modal[aria-modal="true"],.offcanvas.show,.offcanvas.showing,.offcanvas.hiding,.game-widget-expanded,[aria-modal="true"],#articleActionsMenu:not([hidden])'))return false;
        return true;
    }
    window.IGuguruVoiceInput=Object.freeze({maxLength,prepare,shortcut});
})(window);
