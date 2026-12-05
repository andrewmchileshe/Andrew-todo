<?php

declare(strict_types=1);

namespace LabmallBot;

/** Sends notification emails to the sales inbox through Resend. */
final class Mailer
{
    public function __construct(
        private readonly array $config,
        private readonly Logger $log,
    ) {
    }

    /** Returns true only when Resend confirmed it accepted the email. */
    public function send(string $subject, string $html, ?string $replyTo = null): bool
    {
        $payload = [
            'from' => $this->config['mail_from'],
            'to' => [$this->config['mail_to']],
            'subject' => $subject,
            'html' => $html,
        ];
        if ($replyTo !== null && filter_var($replyTo, FILTER_VALIDATE_EMAIL)) {
            $payload['reply_to'] = $replyTo;
        }

        if (!empty($this->config['dry_run'])) {
            $this->log->info("[dry run] Email: $subject");
            return true;
        }

        try {
            $res = Http::postJson(
                'https://api.resend.com/emails',
                $payload,
                ['Authorization: Bearer ' . $this->config['resend_api_key']],
            );
        } catch (\Throwable $e) {
            $this->log->error('Email failed: ' . $e->getMessage());
            return false;
        }
        if ($res['status'] >= 300 || empty($res['body']['id'])) {
            $this->log->error("Email failed ({$res['status']}): " . substr($res['raw'], 0, 500));
            return false;
        }
        return true;
    }
}
