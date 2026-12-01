<?php
declare(strict_types=1);

if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    exit('jmail wymaga PHP 8.1 lub nowszego (masz ' . PHP_VERSION . '). Zmień wersję PHP w panelu hostingu.');
}
require __DIR__ . '/vendor/autoload.php';

try {
    Jmail\App::boot(dirname(__DIR__));
} catch (Throwable $e) {
    error_log('jmail boot: ' . $e->getMessage());
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    exit('jmail: błąd uruchomienia: ' . $e->getMessage());
}
