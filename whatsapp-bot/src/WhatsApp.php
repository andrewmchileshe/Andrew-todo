<?php

declare(strict_types=1);

namespace LabmallBot;

/** Sends messages through the WhatsApp Cloud API. */
final class WhatsApp
{
    private const MAX_TEXT = 4000; // API limit is 4096; keep a margin

    public function __construct(
        private readonly array $config,
        private readonly Logger $log,
    ) {
    }

    public function sendText(string $to, string $text): void
    {
        foreach (self::chunks($text) as $chunk) {
            $this->post([
                'messaging_product' => 'whatsapp',
                'recipient_type' => 'individual',
                'to' => $to,
                'type' => 'text',
                'text' => ['preview_url' => false, 'body' => $chunk],
            ], "text to $to");
        }
    }

    /** Blue ticks + "typing..." while Claude thinks. Failure here is harmless. */
    public function markReadAndTyping(string $messageId): void
    {
        try {
            $this->post([
                'messaging_product' => 'whatsapp',
                'status' => 'read',
                'message_id' => $messageId,
                'typing_indicator' => ['type' => 'text'],
            ], "read receipt $messageId");
        } catch (\Throwable $e) {
            $this->log->warn('Read receipt failed: ' . $e->getMessage());
        }
    }

    private function post(array $payload, string $what): void
    {
        if (!empty($this->config['dry_run'])) {
            $this->log->info("[dry run] WhatsApp $what: " . json_encode($payload, JSON_UNESCAPED_UNICODE));
            return;
        }
        $url = sprintf(
            'https://graph.facebook.com/%s/%s/messages',
            $this->config['graph_version'],
            $this->config['wa_phone_number_id'],
        );
        $res = Http::postJson($url, $payload, ['Authorization: Bearer ' . $this->config['wa_access_token']]);
        if ($res['status'] >= 300) {
            throw new \RuntimeException("WhatsApp $what failed ({$res['status']}): " . substr($res['raw'], 0, 500));
        }
    }

    /** @return string[] */
    private static function chunks(string $text): array
    {
        $text = trim($text);
        if (mb_strlen($text) <= self::MAX_TEXT) {
            return [$text];
        }
        $out = [];
        while (mb_strlen($text) > self::MAX_TEXT) {
            $slice = mb_substr($text, 0, self::MAX_TEXT);
            $cut = mb_strrpos($slice, "\n");
            if ($cut === false || $cut < self::MAX_TEXT / 2) {
                $cut = mb_strrpos($slice, ' ') ?: self::MAX_TEXT;
            }
            $out[] = trim(mb_substr($text, 0, $cut));
            $text = trim(mb_substr($text, $cut));
        }
        if ($text !== '') {
            $out[] = $text;
        }
        return $out;
    }
}
