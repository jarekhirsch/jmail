<?php
declare(strict_types=1);

namespace Jmail;

final class HttpError extends \RuntimeException
{
    public function __construct(string $message, int $code = 400, public array $extra = [])
    {
        parent::__construct($message, $code);
    }
}
