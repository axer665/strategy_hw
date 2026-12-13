<?php

declare(strict_types=1);

$vendorAutoload = __DIR__ . '/vendor/autoload.php';
if (is_file($vendorAutoload)) {
    require_once $vendorAutoload;
} else {
    require_once __DIR__ . '/autoload.php';
}

use App\Core\App;

$app = new App();
$registerRoutes = require __DIR__ . '/config/routes.php';
$registerRoutes($app);

$app->run();
