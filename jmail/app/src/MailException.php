<?php
declare(strict_types=1);

namespace Jmail;

final class MailException extends \RuntimeException
{
    /** true, gdy serwer poczty odrzucił login lub hasło (a nie np. nie odpowiada) */
    public bool $authFailed = false;

    public function __construct(string $message, int $code = 502, public ?string $imapStatus = null)
    {
        parent::__construct($message, $code);
    }

    public static function friendly(string $msg, string $proto): self
    {
        $m = match (true) {
            (bool) preg_match('/certificate|SSL|self.signed|verify|peer/i', $msg) => 'Certyfikat TLS serwera jest nieprawidłowy lub nie pasuje do nazwy hosta',
            (bool) preg_match('/getaddrinfo|name or service|not known|no address/i', $msg) => 'Nie znaleziono serwera (sprawdź nazwę hosta)',
            (bool) preg_match('/refused/i', $msg) => 'Serwer odrzucił połączenie (sprawdź port)',
            (bool) preg_match('/timed? ?out/i', $msg) => 'Przekroczono czas połączenia z serwerem',
            default => mb_substr($msg, 0, 200),
        };
        return new self($proto . ': ' . $m, 400);
    }
}
