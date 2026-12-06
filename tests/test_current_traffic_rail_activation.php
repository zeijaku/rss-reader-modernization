<?php
declare(strict_types=1);
// Independently run both activation configurations; constants are process-local.
$provider=$argv[1]??'';
if (!in_array($provider,['jr_west','hiroden_tram'],true)) { exit(64); }
define('TRAFFIC_TEST_ACTIVATION',$provider);
require __DIR__.'/test_current_traffic_api.php';
