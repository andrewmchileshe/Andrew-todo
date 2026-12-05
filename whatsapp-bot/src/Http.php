<?php

declare(strict_types=1);

namespace LabmallBot;

/** Minimal JSON-over-HTTPS helper for the WhatsApp and Resend APIs. */
final class Http
{
    /** @return array{status:int, body:array|null, raw:string} */
    public static function postJson(string $url, array $payload, array $headers, int $timeout = 15): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);

        if ($raw === false) {
            throw new \RuntimeException("HTTP request to $url failed: $err");
        }
        $body = json_decode((string) $raw, true);
        return ['status' => $status, 'body' => is_array($body) ? $body : null, 'raw' => (string) $raw];
    }
}
