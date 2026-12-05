<?php
$c = require __DIR__ . '/../config.example.php';
return array_merge($c, [
    'wa_verify_token' => 'test-verify', 'wa_access_token' => 'x', 'wa_phone_number_id' => '1589688110886431',
    'meta_app_secret' => 'test-secret', 'anthropic_api_key' => 'sk-test', 'resend_api_key' => 'x',
    'anthropic_base_url' => 'http://127.0.0.1:8091', 'db_file' => __DIR__ . '/../data/test.sqlite',
    'dry_run' => true, 'knowledge_file' => __DIR__ . '/../knowledge/labmall.md',
]);
