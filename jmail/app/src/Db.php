<?php
declare(strict_types=1);

namespace Jmail;

use PDO;

final class Db
{
    private static ?PDO $pdo = null;

    public static function init(string $dataDir): void
    {
        if (!is_dir($dataDir) && !@mkdir($dataDir, 0700, true)) {
            throw new \RuntimeException('Nie mogę utworzyć katalogu danych: ' . $dataDir);
        }
        // nazwa pliku bazy z losowym sufiksem (trudna do odgadnięcia nawet przy błędnej konfiguracji serwera)
        $marker = $dataDir . '/dbname.php';
        if (!is_file($marker)) {
            $name = 'jmail-' . bin2hex(random_bytes(12)) . '.sqlite';
            file_put_contents($marker, "<?php return '" . $name . "';\n", LOCK_EX);
            @chmod($marker, 0600);
        }
        $file = $dataDir . '/' . (require $marker);
        $new = !is_file($file);
        self::$pdo = new PDO('sqlite:' . $file, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        if ($new) { @chmod($file, 0600); }
        self::$pdo->exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
        self::migrate();
    }

    public static function pdo(): PDO
    {
        return self::$pdo;
    }

    public static function one(string $sql, array $args = []): ?array
    {
        $st = self::$pdo->prepare($sql);
        $st->execute($args);
        $r = $st->fetch();
        return $r === false ? null : $r;
    }

    public static function all(string $sql, array $args = []): array
    {
        $st = self::$pdo->prepare($sql);
        $st->execute($args);
        return $st->fetchAll();
    }

    public static function run(string $sql, array $args = []): int
    {
        $st = self::$pdo->prepare($sql);
        $st->execute($args);
        return $st->rowCount();
    }

    public static function lastId(): int
    {
        return (int) self::$pdo->lastInsertId();
    }

    private static function migrate(): void
    {
        $pdo = self::$pdo;
        $ver = (int) $pdo->query('PRAGMA user_version')->fetchColumn();
        if ($ver < 2) {
            // v1 miało konta jmail (users) i zapisane skrzynki z hasłami (accounts); v2 loguje się skrzynką i nie zapisuje haseł
            $pdo->exec('BEGIN');
            try {
                $has = static fn(string $t): bool => (bool) $pdo->query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='" . $t . "'")->fetchColumn();
                $pdo->exec('DROP TABLE IF EXISTS sessions');
                $pdo->exec('CREATE TABLE IF NOT EXISTS settings (email TEXT PRIMARY KEY COLLATE NOCASE, display_name TEXT NOT NULL DEFAULT \'\', save_sent INTEGER NOT NULL DEFAULT 1, signature TEXT NOT NULL DEFAULT \'\')');
                if ($has('accounts')) {
                    // zachowaj stopki i ustawienia (po adresie), hasła przepadają
                    $pdo->exec('INSERT OR IGNORE INTO settings (email, display_name, save_sent, signature) SELECT lower(email), display_name, save_sent, signature FROM accounts');
                    $pdo->exec('DROP TABLE accounts');
                }
                $pdo->exec('DROP TABLE IF EXISTS users');
                $pdo->exec('PRAGMA user_version = 2');
                $pdo->exec('COMMIT');
            } catch (\Throwable $e) {
                $pdo->exec('ROLLBACK');
                throw $e;
            }
        }
        $pdo->exec(<<<SQL
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  csrf TEXT NOT NULL,
  data_enc TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT, ua TEXT
);
CREATE INDEX IF NOT EXISTS sessions_email ON sessions(email);
CREATE TABLE IF NOT EXISTS settings (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  display_name TEXT NOT NULL DEFAULT '',
  save_sent INTEGER NOT NULL DEFAULT 1,
  signature TEXT NOT NULL DEFAULT '',
  aliases TEXT NOT NULL DEFAULT '[]',
  templates TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS totp (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  secret_enc TEXT,
  pending_enc TEXT,
  last INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS attempts (
  k TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  until INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS snippets (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  at INTEGER NOT NULL
);
SQL);
        // v3: aliasy nadawcy i szablony odpowiedzi w ustawieniach skrzynki (starsze bazy dostają kolumny)
        $cols = array_column($pdo->query('PRAGMA table_info(settings)')->fetchAll(\PDO::FETCH_ASSOC), 'name');
        foreach (['aliases', 'templates'] as $c) {
            if ($cols && !in_array($c, $cols, true)) { $pdo->exec("ALTER TABLE settings ADD COLUMN $c TEXT NOT NULL DEFAULT '[]'"); }
        }
    }
}
