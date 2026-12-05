<?php

declare(strict_types=1);

use Anthropic\Client;
use GuzzleHttp\Client as GuzzleClient;
use LabmallBot\Bot;
use LabmallBot\Logger;
use LabmallBot\Mailer;
use LabmallBot\Store;
use LabmallBot\WhatsApp;

require __DIR__ . '/vendor/autoload.php';

date_default_timezone_set('Africa/Lusaka');

/** Loads config.php (or the file in BOT_CONFIG, used by the tests). */
function bot_config(): array
{
    $file = getenv('BOT_CONFIG') ?: __DIR__ . '/config.php';
    if (!is_file($file)) {
        throw new RuntimeException('config.php is missing. Copy config.example.php to config.php and fill it in.');
    }
    return require $file;
}

function bot_logger(): Logger
{
    return new Logger(__DIR__ . '/data/bot.log');
}

function bot_make(array $config, Logger $log): Bot
{
    $store = new Store($config['db_file'] ?? __DIR__ . '/data/bot.sqlite');
    $claude = new Client(
        apiKey: $config['anthropic_api_key'],
        baseUrl: $config['anthropic_base_url'] ?? null,
        requestOptions: [
            'transporter' => new GuzzleClient(['timeout' => 45.0]),
            'maxRetries' => 2,
        ],
    );
    return new Bot(
        $config,
        $store,
        new WhatsApp($config, $log),
        new Mailer($config, $log),
        $claude,
        $log,
    );
}
