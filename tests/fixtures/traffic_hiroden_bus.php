<?php
declare(strict_types=1);

// Synthetic page with two all-area notices and a dedicated airport bus notice.
$regional = '<a href="https://kuruken.jp/">バス検索</a><a href="https://www.hiroden.co.jp/bus/delay.html">延着証明</a>';
$groups = [
    'ZENIKI'=>['all','全域','HDic-trainbus',[
        ['101','18:01','遅延','西部方面への高速バス','渋滞'],
        ['102','18:03','遅延','北部エリアの各路線',$regional],
    ]],
    'DENSHA'=>[], 'SHINAI'=>[], 'KOUSOKU'=>[],
    'KUKOU'=>['airport','空港連絡バス','HDic-bus',[
        ['103','18:02','お知らせ','テスト空港リムジンバス','遅れの可能性'],
    ]],
];
$index = $list = '';
foreach ($groups as $key=>$group) {
    $index .= "<!-- $key INDEX START -->";
    $list .= "<!-- $key LIST START -->";
    if ($group) {
        [$area,$label,$icon,$items] = $group;
        $heading = '<span class="icon '.$icon.'"></span>'.$label;
        $index .= '<div id="'.$area.'"><h3>'.$heading.'</h3>';
        $list .= '<h2 id="'.$area.'2">'.$heading.'</h2>';
        foreach ($items as [$id,$time,$status,$title,$notes]) {
            $date = '<tr><th class="date">2026/12/6 '.$time.' 更新</th><td class="rosen">';
            $content = '<span class="situation2">'.$status.'</span><p>'.$title.'</p>';
            $index .= '<a href="#'.$id.'"><table class="johoTable">'.$date.'<div>'.$content.'</div></td></tr></table></a>';
            $list .= '<table class="johoTable" id="'.$id.'">'.$date.$content.'</td></tr>'
                .'<tr><th>区間</th><td>全区間</td></tr><tr><th>事由</th><td>交通渋滞</td></tr>'
                .'<tr><th>詳細・備考</th><td>'.$notes.'</td></tr></table>';
        }
        $index .= '</div>';
    }
    $index .= "<!-- $key INDEX ENDED -->";
    $list .= "<!-- $key LIST ENDED -->";
}
return '<html><body><div class="main unkou"><!-- NO INFO START --><!-- NO INFO ENDED -->'
    .'<h2 id="present">現在の運行情報</h2><section id="mdtp">'.$index.'</section>'
    .'<!-- ALL INFO START --><h4 class="tb2">詳細</h4><!-- ALL INFO ENDED -->'.$list.'</div></body></html>';
