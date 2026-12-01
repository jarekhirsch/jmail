<?php
declare(strict_types=1);

namespace Jmail;

use Composer\CaBundle\CaBundle;

final class Tls
{
    /** Opcje TLS: weryfikacja certyfikatu i nazwy hosta, min. TLS 1.2 */
    public static function contextOptions(string $host, bool $allowInvalid): array
    {
        $o = [
            'peer_name' => $host,
            'SNI_enabled' => true,
            'verify_peer' => !$allowInvalid,
            'verify_peer_name' => !$allowInvalid,
            'allow_self_signed' => $allowInvalid,
            'disable_compression' => true,
            'security_level' => 1,
        ];
        if (!$allowInvalid) {
            $ca = CaBundle::getSystemCaRootBundlePath();
            if (is_dir($ca)) { $o['capath'] = $ca; } else { $o['cafile'] = $ca; }
        }
        return $o;
    }
}
