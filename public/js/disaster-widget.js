/* V1.60 D1: owner-scoped settings only; no live status requests. */
(function ($, window) {
    'use strict';
    $(function () {
        var $modal=$('#registerDisasterWidget'), common=window.iGuguruInformationWidgetCommon;
        if (!$modal.length || !common || $modal.data('disaster-bound')) { return; }
        $modal.data('disaster-bound',true);
        var $form=$('#disasterSettingsForm'), $fields=$('#disasterSettingsFields'), $submit=$form.find('[type=submit]'), $delete=$('#disasterDelete');
        var catalog=[], lookup=new Map(), scopes={}, categories={}, selected=[], id='', location=null, ready=false, busy=false, epoch=0, reads=[];
        function error(message) { $('#disasterSettingsError').text(message||'').prop('hidden',!message); }
        function key(r) { return r.scope+':'+r.code; }
        function label(r) { return r.name+'（'+r.code+'）'; }
        function controls() {
            $fields.prop('disabled',!ready||busy);
            $submit.prop('disabled',!ready||busy||selected.length<1||!$('#disasterCategories input:checked').length);
            $delete.prop('hidden',!id).prop('disabled',!ready||busy);
        }
        function render() {
            var $selected=$('#disasterSelected').empty(), $options=$('#disasterOptions').empty();
            selected.forEach(function (r) {
                var entry=lookup.get(key(r)), name=entry?label(entry):'地域コード '+r.code+'（一覧未掲載）';
                $('<button>',{type:'button'}).addClass('list-group-item list-group-item-action text-break').text(name+'　×').prop('disabled',busy)
                    .attr('aria-label',name+'を削除').on('click',function(){if(!busy){selected=selected.filter(function(x){return key(x)!==key(r);});render();}}).appendTo($selected);
            });
            $('#disasterSelectedCount').text(selected.length+' / 10');
            var q=String($('#disasterSearch').val()||'').trim(), scope=$('#disasterScope').val(), chosen=new Set(selected.map(key));
            var matches=catalog.filter(function(r){return r.scope===scope && (!q||r.name.includes(q)||r.code.includes(q));});
            matches.slice(0,50).forEach(function(r){
                var has=chosen.has(key(r));
                $('<button>',{type:'button'}).addClass('list-group-item list-group-item-action text-break').text(label(r)+(has?'（登録済み）':''))
                    .prop('disabled',busy||has||selected.length>=10).on('click',function(){if(!busy&&selected.length<10&&!chosen.has(key(r))){selected.push({scope:r.scope,code:r.code});render();}}).appendTo($options);
            });
            $('#disasterCatalogState').text(matches.length+'件'+(matches.length>50?'（先頭50件。検索で絞り込んでください）':''));
            controls();
        }
        function abortReads(){epoch++;reads.forEach(function(r){r.abort();});reads=[];}
        function load(session, cfg) {
            var req=common.apiRequest('disaster.regions',{},10000); reads.push(req);
            req.done(function(response){
                if(session!==epoch)return;
                var d=common.responseData(response);
                if(!d||!Array.isArray(d.regions)||!d.regions.length||!d.scopes||!d.categories){error('地域一覧を読み込めませんでした。');return;}
                catalog=d.regions; scopes=d.scopes; categories=d.categories; lookup=new Map(catalog.map(function(r){return [key(r),r];}));
                var $scope=$('#disasterScope').empty(); Object.keys(scopes).forEach(function(k){$('<option>').val(k).text(scopes[k]).appendTo($scope);});
                $scope.val('municipality');
                var $cats=$('#disasterCategories').empty(), checked=new Set(cfg?cfg.categories:Object.keys(categories));
                Object.keys(categories).forEach(function(k){
                    var fieldId='disaster-category-'+k, $wrap=$('<div>').addClass('form-check');
                    $('<input>',{type:'checkbox',id:fieldId,value:k}).addClass('form-check-input').prop('checked',checked.has(k)).appendTo($wrap);
                    $('<label>',{'for':fieldId}).addClass('form-check-label').text(categories[k]).appendTo($wrap);$wrap.appendTo($cats);
                });
                ready=true;render();
            }).fail(function(xhr,status){if(session===epoch)error(common.errorMessage(xhr,status));});
        }
        $modal.on('show.bs.modal.disasterSettings',function(event){
            abortReads();ready=false;busy=false;catalog=[];lookup=new Map();selected=[];error('');
            $form[0].reset();$('#disasterOptions,#disasterSelected,#disasterCategories,#disasterScope').empty();$('#disasterCatalogState,#disasterSelectedCount').empty();
            id=String($(event.relatedTarget).attr('data-disaster-edit-id')||'');location=common.currentLocation();
            $('#disasterSettingsTitle').text(id?'Disasterを編集':'Disasterを追加');controls();
            var session=epoch;
            if(!id){if(location===null){error('Dashboardタブで追加してください。');return;}load(session,null);return;}
            if(!/^[1-9][0-9]*$/.test(id)){error('Widget IDが不正です。');return;}
            var req=common.apiRequest('widget.disaster.get',{widget_id:id},10000);reads.push(req);
            req.done(function(response){
                if(session!==epoch)return;
                var d=common.responseData(response), cfg=d&&d.config;
                if(!cfg||cfg.schema!==1||!Array.isArray(cfg.regions)||!Array.isArray(cfg.categories)){error('設定を読み込めませんでした。');return;}
                selected=cfg.regions.map(function(r){return {scope:r.scope,code:r.code};});
                $('#disasterTitle').val(cfg.title);$('#disasterWidth').val(String(d.widget_width));$('#disasterHeight').val(String(d.widget_height));$('#disasterStyle').val(d.widget_style);
                load(session,cfg);
            }).fail(function(xhr,status){if(session===epoch)error(common.errorMessage(xhr,status));});
        }).on('hide.bs.modal.disasterSettings',function(event){if(busy){event.preventDefault();return;}abortReads();ready=false;controls();});
        // Search blur must not replace the option being clicked.
        $('#disasterScope').on('change',render);
        $('#disasterSearch').on('input',render);
        $('#disasterCategories').on('change','input',controls);
        function mutate(action,payload){
            if(busy||!ready)return;busy=true;error('');controls();
            common.apiRequest(action,payload,12000).done(function(response){
                var d=common.responseData(response);
                if(!d){busy=false;controls();error('保存できませんでした。');return;}
                if(action!=='widget.disaster.update'){window.location.reload();return;}
                var $card=$('.disaster-card').filter(function(){return $(this).attr('data-dashboard-widget-id')===id;}).first();
                if(!$card.length||String(d.widget_id)!==id||!d.config||!Array.isArray(d.labels)){busy=false;controls();error('保存済みです。画面を再読み込みしてください。');return;}
                $card.removeClass('col-12 col-md-6 col-md-12 col-lg-3 col-lg-6 col-lg-9').addClass(common.widthClass(payload.widget_width))
                    .attr({'data-widget-width':payload.widget_width,'data-widget-height':payload.widget_height});
                $card.find('.information-widget-header').removeClass('text-bg-info text-bg-primary text-bg-success text-bg-secondary text-bg-dark text-bg-warning text-bg-danger').addClass('text-bg-'+payload.widget_style);
                $card.find('.information-widget-title').text(d.config.title);$card.find('.disaster-region-labels').text(d.labels.join(' / '));
                $card.trigger('disaster:settings-changed');
                busy=false;controls();var modal=window.bootstrap&&window.bootstrap.Modal.getInstance($modal[0]);if(modal)modal.hide();
            }).fail(function(xhr,status){busy=false;controls();error(common.errorMessage(xhr,status));});
        }
        $form.on('submit',function(event){
            event.preventDefault();if(!ready||busy)return;
            var title=String($('#disasterTitle').val()||'').trim(), cats=$('#disasterCategories input:checked').map(function(){return this.value;}).get();
            if(!title||!selected.length||!cats.length){error('見出し、地域、表示対象を確認してください。');return;}
            var payload={disaster_config:JSON.stringify({schema:1,title:title,regions:selected,categories:cats}),
                widget_style:$('#disasterStyle').val(),widget_width:$('#disasterWidth').val(),widget_height:$('#disasterHeight').val()};
            if(id)payload.widget_id=id;else payload.widget_location=String(location);
            mutate(id?'widget.disaster.update':'widget.disaster.create',payload);
        });
        $delete.on('click',function(){if(id&&ready&&!busy&&window.confirm('このDisaster Widgetを削除しますか？'))mutate('widget.disaster.delete',{widget_id:id});});
    });
}(jQuery,window));
