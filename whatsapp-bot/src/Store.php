<?php

declare(strict_types=1);

namespace LabmallBot;

use PDO;

/**
 * SQLite storage: chat history, handover state, and the message IDs already
 * handled (Meta resends a webhook when it doesn't get a fast 200).
 */
final class Store
{
    private PDO $db;

    public function __construct(string $path)
    {
        $dir = dirname($path);
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
        $this->db = new PDO('sqlite:' . $path, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $this->db->exec('PRAGMA busy_timeout = 5000');
        $this->db->exec('PRAGMA journal_mode = WAL');
        $this->db->exec(<<<SQL
            CREATE TABLE IF NOT EXISTS processed (
                msg_id TEXT PRIMARY KEY,
                at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                wa_id TEXT NOT NULL,
                role TEXT NOT NULL,
                text TEXT NOT NULL,
                at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS messages_wa ON messages (wa_id, id);
            CREATE TABLE IF NOT EXISTS contacts (
                wa_id TEXT PRIMARY KEY,
                name TEXT,
                human_until INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS rfqs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                wa_id TEXT NOT NULL,
                data TEXT NOT NULL,
                emailed INTEGER NOT NULL,
                at INTEGER NOT NULL
            );
        SQL);
    }

    /** Returns false if this message ID was already handled. */
    public function claimMessage(string $msgId): bool
    {
        $stmt = $this->db->prepare('INSERT OR IGNORE INTO processed (msg_id, at) VALUES (?, ?)');
        $stmt->execute([$msgId, time()]);
        return $stmt->rowCount() === 1;
    }

    public function saveContact(string $waId, ?string $name): void
    {
        $this->db->prepare(
            'INSERT INTO contacts (wa_id, name) VALUES (?, ?)
             ON CONFLICT(wa_id) DO UPDATE SET name = COALESCE(excluded.name, contacts.name)'
        )->execute([$waId, $name]);
    }

    public function contactName(string $waId): ?string
    {
        $stmt = $this->db->prepare('SELECT name FROM contacts WHERE wa_id = ?');
        $stmt->execute([$waId]);
        $name = $stmt->fetchColumn();
        return $name === false ? null : $name;
    }

    public function addMessage(string $waId, string $role, string $text): void
    {
        $this->db->prepare('INSERT INTO messages (wa_id, role, text, at) VALUES (?, ?, ?, ?)')
            ->execute([$waId, $role, $text, time()]);
    }

    /** Messages after $since (unix time), oldest first, at most the last $limit. */
    public function historySince(string $waId, int $since, int $limit): array
    {
        $stmt = $this->db->prepare(
            'SELECT role, text FROM messages WHERE wa_id = ? AND at > ? ORDER BY id DESC LIMIT ?'
        );
        $stmt->bindValue(1, $waId);
        $stmt->bindValue(2, $since, PDO::PARAM_INT);
        $stmt->bindValue(3, $limit, PDO::PARAM_INT);
        $stmt->execute();
        return array_reverse($stmt->fetchAll());
    }

    /** Time of this chat's last RFQ, or 0. */
    public function lastRfqAt(string $waId): int
    {
        $stmt = $this->db->prepare('SELECT MAX(at) FROM rfqs WHERE wa_id = ?');
        $stmt->execute([$waId]);
        return (int) $stmt->fetchColumn();
    }

    /** Last $limit messages, oldest first, as [['role'=>..., 'text'=>...], ...]. */
    public function history(string $waId, int $limit): array
    {
        $stmt = $this->db->prepare(
            'SELECT role, text FROM messages WHERE wa_id = ? ORDER BY id DESC LIMIT ?'
        );
        $stmt->bindValue(1, $waId);
        $stmt->bindValue(2, $limit, PDO::PARAM_INT);
        $stmt->execute();
        return array_reverse($stmt->fetchAll());
    }

    public function userMessagesSince(string $waId, int $since): int
    {
        $stmt = $this->db->prepare(
            "SELECT COUNT(*) FROM messages WHERE wa_id = ? AND role = 'user' AND at >= ?"
        );
        $stmt->execute([$waId, $since]);
        return (int) $stmt->fetchColumn();
    }

    public function setHumanUntil(string $waId, int $until): void
    {
        $this->saveContact($waId, null);
        $this->db->prepare('UPDATE contacts SET human_until = ? WHERE wa_id = ?')
            ->execute([$until, $waId]);
    }

    public function isWithHuman(string $waId): bool
    {
        $stmt = $this->db->prepare('SELECT human_until FROM contacts WHERE wa_id = ?');
        $stmt->execute([$waId]);
        return (int) $stmt->fetchColumn() > time();
    }

    public function saveRfq(string $waId, array $data, bool $emailed): void
    {
        $this->db->prepare('INSERT INTO rfqs (wa_id, data, emailed, at) VALUES (?, ?, ?, ?)')
            ->execute([$waId, json_encode($data, JSON_UNESCAPED_UNICODE), $emailed ? 1 : 0, time()]);
    }

    /** Drop dedupe entries older than a week so the table stays small. */
    public function prune(): void
    {
        $this->db->prepare('DELETE FROM processed WHERE at < ?')->execute([time() - 7 * 86400]);
    }
}
