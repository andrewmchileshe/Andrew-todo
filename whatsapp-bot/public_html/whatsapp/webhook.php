<?php

// WhatsApp Cloud API webhook for LabMall Scientific.
// Public URL: https://labmallscientific.com/whatsapp/webhook.php
// All the code and secrets live in ../../whatsapp-bot (above public_html).

declare(strict_types=1);

// BOT_ROOT is only set by the local tests.
require (getenv('BOT_ROOT') ?: __DIR__ . '/../../whatsapp-bot') . '/bootstrap.php';

$log = bot_logger();

try {
    $config = bot_config();
} catch (Throwable $e) {
    $log->error($e->getMessage());
    http_response_code(500);
    exit;
}

// 1. Meta's one-time check when you save the webhook URL.
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $mode = $_GET['hub_mode'] ?? '';
    $token = (string) ($_GET['hub_verify_token'] ?? '');
    if ($mode === 'subscribe' && $config['wa_verify_token'] !== '' && hash_equals($config['wa_verify_token'], $token)) {
        header('Content-Type: text/plain');
        echo (string) ($_GET['hub_challenge'] ?? '');
        $log->info('Webhook verified by Meta');
    } else {
        http_response_code(403);
        $log->warn('Webhook verification refused (wrong verify token)');
    }
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit;
}

// 2. Incoming event. Prove it came from Meta.
$raw = (string) file_get_contents('php://input');
$sig = (string) ($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? '');
$expected = 'sha256=' . hash_hmac('sha256', $raw, (string) $config['meta_app_secret']);
if ($config['meta_app_secret'] === '' || !hash_equals($expected, $sig)) {
    http_response_code(401);
    $log->warn('Rejected webhook with a bad signature');
    exit;
}

// 3. Answer Meta straight away, then do the slow work (Claude) afterwards.
//    Meta resends events that aren't acknowledged quickly.
http_response_code(200);
header('Content-Type: text/plain');
header('Content-Length: 2');
header('Connection: close');
echo 'OK';
if (function_exists('litespeed_finish_request')) {
    litespeed_finish_request();
} elseif (function_exists('fastcgi_finish_request')) {
    fastcgi_finish_request();
} else {
    @ob_end_flush();
    flush();
}
ignore_user_abort(true);
set_time_limit(120);

// 4. Handle each customer message in the event.
$event = json_decode($raw, true);
if (!is_array($event) || ($event['object'] ?? '') !== 'whatsapp_business_account') {
    exit;
}

try {
    $bot = bot_make($config, $log);
    foreach ($event['entry'] ?? [] as $entry) {
        foreach ($entry['changes'] ?? [] as $change) {
            $value = $change['value'] ?? [];
            if (($change['field'] ?? '') !== 'messages' || empty($value['messages'])) {
                continue; // delivery/read statuses etc.
            }
            if (($value['metadata']['phone_number_id'] ?? '') !== (string) $config['wa_phone_number_id']) {
                $log->warn('Event for another phone number ignored');
                continue;
            }
            $names = [];
            foreach ($value['contacts'] ?? [] as $c) {
                $names[$c['wa_id'] ?? ''] = $c['profile']['name'] ?? null;
            }
            foreach ($value['messages'] as $msg) {
                $bot->handle($msg, $names[$msg['from'] ?? ''] ?? null);
            }
        }
    }
} catch (Throwable $e) {
    $log->error('Webhook crashed: ' . get_class($e) . ': ' . $e->getMessage());
}
