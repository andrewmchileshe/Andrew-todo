<?php
// Copy this file to config.php (same folder) and fill in the values.
// config.php lives ABOVE public_html, so the web can never read it.
// Never paste these values into a chat.

return [
    // --- Meta / WhatsApp Cloud API ---
    // Any long random phrase you make up. You type the same phrase into
    // Meta's webhook settings so Meta can prove it is talking to this server.
    'wa_verify_token'    => 'CHANGE-ME-make-up-a-long-random-phrase',

    // Access token from Meta (temporary 24h token for testing, then the
    // permanent System User token).
    'wa_access_token'    => '',

    // Phone number ID from API Setup (NOT the phone number itself).
    'wa_phone_number_id' => '',

    // App secret: developers.facebook.com > your app > App settings > Basic > App secret.
    // Used to check that incoming webhooks really come from Meta.
    'meta_app_secret'    => '',

    'graph_version'      => 'v27.0',

    // --- Claude ---
    'anthropic_api_key'  => '',
    'claude_model'       => 'claude-haiku-5-5',

    // --- Email (Resend) for RFQs and handovers ---
    'resend_api_key'     => '',
    'mail_from'          => 'LabMall WhatsApp <website@labmallscientific.com>',
    'mail_to'            => 'sales@labmallscientific.com',

    // --- Behaviour ---
    'company_name'       => 'LabMall Scientific',
    'knowledge_file'     => __DIR__ . '/knowledge/labmall.md',
    // After a handover the bot stays quiet for this many hours on that chat,
    // so a person can take over without the bot talking over them.
    'handover_hours'     => 24,
    // Cost guard: max customer messages the bot answers per chat per hour.
    'max_msgs_per_hour'  => 30,
    // How many past messages of the chat the bot remembers.
    'history_messages'   => 20,

    // true = log what would be sent instead of sending (for testing).
    'dry_run'            => false,
];
