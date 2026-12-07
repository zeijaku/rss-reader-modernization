/* V1.60 D1: owner-scoped settings only; no live status requests. */
(function ($, window) {
    'use strict';
    $(function () {
        var $modal=$('#registerDisasterWidget'), common=window.iGuguruInformationWidgetCommon;
        if (!$modal.length || !common || $modal.data('disaster-bound')) { return; }
        $modal.data('disaster-bound',true);
        var $form=$('#disasterSettingsForm'), $fields=$('#disasterSettingsFields'), $submit=$form.find('[type=submit]'), $delete=$('#disasterDelete');
        var catalog=[], lookup=new Map(), scopes={}, categories={}, hierarchy=null, selected=[], id='', location=null, ready=false, busy=false, epoch=0, reads=[];
        function error(message) { $('#disasterSettingsError').text(message||'').prop('hidden',!message); }
        function key(r) { return r.scope+':'+r.code; }
        function label(r) { return r.name+(r.scope==='primary'?'（一次細分区域）':r.scope==='group'?'（広域）':''); }
        function controls() {
            $fields.prop('disabled',!ready||busy);
            $submit.prop('disabled',!ready||busy||selected.length<1||!$('#disasterCategories input:checked').length);
            $delete.prop('hidden',!id).prop('disabled',!ready||busy);
        }
        function updateSelection() {
            var $selected=$('#disasterSelected').empty(), chosen=new Set(selected.map(key));
            selected.forEach(function(r){
                var entry=lookup.get(key(r)),name=entry?label(entry):'地域コード '+r.code+'（一覧未掲載）';
                $('<button>',{type:'button'}).addClass('list-group-item list-group-item-action text-break').text(name+'　×').prop('disabled',busy)
                    .attr('aria-label',name+'を削除').on('click',function(){if(!busy){selected=selected.filter(function(x){return key(x)!==key(r);});updateSelection();}}).appendTo($selected);
            });
            if(!selected.length)$('<div>').addClass('small text-muted py-1').text('未選択').appendTo($selected);
            $('#disasterSelectedCount').text(selected.length+' / 10');
            $('#disasterOptions input[data-region-key]').each(function(){
                var has=chosen.has(this.getAttribute('data-region-key'));
                this.checked=has;this.disabled=busy||(!has&&selected.length>=10);
            });
            controls();
        }
        function branch($parent,name,id,open){
            var $node=$('<details>').addClass('disaster-region-branch').attr('data-branch-id',id).prop('open',open).appendTo($parent);
            $('<summary>').addClass('disaster-region-summary').text(name).appendTo($node);
            return $('<div>').addClass('disaster-region-children').appendTo($node);
        }
        function regionOption($parent,r,displayName){
            var k=key(r),$label=$('<label>').addClass('disaster-region-option').appendTo($parent);
            $('<input>',{type:'checkbox'}).addClass('form-check-input').attr('data-region-key',k)
                .on('change',function(){
                    if(busy){updateSelection();return;}
                    var has=selected.some(function(x){return key(x)===k;});
                    if(this.checked&&!has&&selected.length<10)selected.push({scope:r.scope,code:r.code});
                    else if(!this.checked&&has)selected=selected.filter(function(x){return key(x)!==k;});
                    updateSelection();
                }).appendTo($label);
            $('<span>').addClass('text-break').text(displayName||label(r)).appendTo($label);
        }
        function render() {
            var $options=$('#disasterOptions'),q=String($('#disasterSearch').val()||'').normalize('NFKC').trim();
            var words=q.split(/\s+/).filter(Boolean),scope=$('#disasterScope').val()||'standard';
            var opened=new Set($options.find('details[open]').map(function(){return $(this).attr('data-branch-id');}).get());
            var wasSearching=$options.data('searching')===true;
            if(!wasSearching&&q)$options.data('beforeSearch',Array.from(opened));
            if(wasSearching&&!q)opened=new Set($options.data('beforeSearch')||[]);
            $options.data('searching',!!q).empty();
            function permitted(r){return scope==='all'||(scope==='standard'&&(r.scope==='office'||r.scope==='municipality'))||r.scope===scope;}
            function matches(r,pref,city){return permitted(r)&&words.every(function(w){return (pref+' '+(city||'')+' '+r.name+' '+r.code).normalize('NFKC').includes(w);});}
            var prefs=hierarchy&&Array.isArray(hierarchy.prefectures)?hierarchy.prefectures:[],cities=hierarchy&&hierarchy.city_groups||{},assigned=new Set(),count=0;
            function showRegions($parent,rows,prefId){
                var offices=rows.filter(function(r){return r.scope==='office';}),towns=rows.filter(function(r){return r.scope==='municipality';});
                offices.forEach(function(r){regionOption($parent,r,label(r)+(offices.length===1&&prefs.length&&prefId!=='unmapped'?'（予報区）':''));});
                var grouped=new Map();
                towns.forEach(function(r){
                    var city=Object.prototype.hasOwnProperty.call(cities,key(r))&&typeof cities[key(r)]==='string'?cities[key(r)]:null;
                    if(!city)return;
                    if(!grouped.has(city))grouped.set(city,[]);
                    grouped.get(city).push(r);
                });
                // Render city groups at their first catalog position rather than after every municipality.
                var displayed=new Set();
                towns.forEach(function(r){
                    var city=Object.prototype.hasOwnProperty.call(cities,key(r))&&typeof cities[key(r)]==='string'?cities[key(r)]:null;
                    if(!city){regionOption($parent,r);return;}
                    if(displayed.has(city))return;displayed.add(city);
                    var bid='city:'+prefId+':'+city,$city=branch($parent,city,bid,!!q||opened.has(bid));
                    grouped.get(city).forEach(function(a){regionOption($city,a);});
                });
                ['primary','group'].forEach(function(s){
                    var list=rows.filter(function(r){return r.scope===s;});if(!list.length)return;
                    var bid='scope:'+prefId+':'+s,$sub=branch($parent,scopes[s]||s,bid,!!q||opened.has(bid)||scope===s);
                    list.forEach(function(r){regionOption($sub,r);});
                });
            }
            prefs.forEach(function(p){
                if(!p||typeof p.id!=='string'||typeof p.name!=='string'||!Array.isArray(p.keys))return;
                var rows=[];
                p.keys.forEach(function(k){
                    if(assigned.has(k)||!lookup.has(k))return;assigned.add(k);
                    var r=lookup.get(k);if(matches(r,p.name,cities[k]))rows.push(r);
                });
                if(!rows.length&&q)return;
                count+=rows.length;
                var bid='pref:'+p.id,$pref=branch($options,p.name,bid,!!q||opened.has(bid));
                if(rows.length)showRegions($pref,rows,p.id);
                else $('<div>').addClass('small text-muted p-2').text('該当地域なし').appendTo($pref);
            });
            var remaining=catalog.filter(function(r){return !assigned.has(key(r));});
            var rest=remaining.filter(function(r){return matches(r,'その他・階層未確認','');});
            if(rest.length){
                count+=rest.length;
                var $rest=branch($options,'その他・階層未確認','pref:unmapped',!!q||opened.has('pref:unmapped'));
                showRegions($rest,rest,'unmapped');
            }
            $('#disasterCatalogState').text((q?count+'件一致':count+'件の登録候補')+(remaining.length?' / 階層未確認 '+remaining.length+'件（その他から選択できます）':'')+(count?'':' / 地域名・地域区分を確認してください'));
            updateSelection();
        }
        function abortReads(){epoch++;reads.forEach(function(r){r.abort();});reads=[];}
        function load(session, cfg) {
            var req=common.apiRequest('disaster.regions',{},10000); reads.push(req);
            req.done(function(response){
                if(session!==epoch)return;
                var d=common.responseData(response);
                if(!d||!Array.isArray(d.regions)||!d.regions.length||!d.scopes||!d.categories){error('地域一覧を読み込めませんでした。');return;}
                catalog=d.regions; scopes=d.scopes; categories=d.categories; hierarchy=d.hierarchy||null; lookup=new Map(catalog.map(function(r){return [key(r),r];}));
                var $scope=$('#disasterScope').empty();
                $('<option>').val('standard').text('都道府県・市区町村等').appendTo($scope);
                $('<option>').val('all').text('全地域区分（詳細）').appendTo($scope);
                Object.keys(scopes).forEach(function(k){$('<option>').val(k).text(scopes[k]).appendTo($scope);});
                $scope.val('standard');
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
            abortReads();ready=false;busy=false;catalog=[];lookup=new Map();hierarchy=null;selected=[];error('');
            $form[0].reset();$('#disasterOptions').removeData('searching').removeData('beforeSearch');$('#disasterOptions,#disasterSelected,#disasterCategories,#disasterScope').empty();$('#disasterCatalogState,#disasterSelectedCount').empty();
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
