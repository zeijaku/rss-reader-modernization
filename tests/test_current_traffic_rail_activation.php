<?php
declare(strict_types=1);
// Isolated process only: app constants must never leak into bus regressions.
define('TRAFFIC_TEST_ACTIVATION',true);
require __DIR__.'/test_current_traffic_api.php';
