<?php

declare(strict_types=1);

namespace LabmallBot;

/** Appends to data/bot.log (above public_html, never web-readable). */
final class Logger
{
    private const MAX_BYTES = 2_000_000;

    public function __construct(private readonly string $path)
    {
    }

    public function info(string $msg): void
    {
        $this->write('INFO', $msg);
    }

    public function warn(string $msg): void
    {
        $this->write('WARN', $msg);
    }

    public function error(string $msg): void
    {
        $this->write('ERROR', $msg);
    }

    private function write(string $level, string $msg): void
    {
        if (is_file($this->path) && filesize($this->path) > self::MAX_BYTES) {
            @rename($this->path, $this->path . '.old');
        }
        @file_put_contents(
            $this->path,
            sprintf("[%s] %s %s\n", date('Y-m-d H:i:s'), $level, $msg),
            FILE_APPEND | LOCK_EX,
        );
    }
}
