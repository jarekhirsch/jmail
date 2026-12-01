<?php
// Czyszczenie HTML maili (HTMLPurifier) + własne reguły: tylko adresy bezwzględne, bezpieczny CSS w <style>
declare(strict_types=1);

namespace Jmail;

final class NoRelativeUriFilter extends \HTMLPurifier_URIFilter
{
    public $name = 'JmailNoRelative';

    public function filter(&$uri, $config, $context)
    {
        if ($uri->scheme === null) { return false; } // względne i //protokół-względne -> usuń
        if (in_array($uri->scheme, ['http', 'https'], true)) { return $uri->host !== null && $uri->host !== ''; }
        return in_array($uri->scheme, ['mailto', 'tel', 'data'], true);
    }
}

final class Sanitizer
{
    private static function base(string $id): \HTMLPurifier_Config
    {
        $c = \HTMLPurifier_Config::createDefault();
        $cache = App::dataDir() . '/cache';
        if (!is_dir($cache)) { @mkdir($cache, 0700, true); }
        if (is_dir($cache) && is_writable($cache)) { $c->set('Cache.SerializerPath', $cache); }
        else { $c->set('Cache.DefinitionImpl', null); }
        $c->set('Core.Encoding', 'UTF-8');
        $c->set('HTML.Doctype', 'HTML 4.01 Transitional');
        $c->set('URI.AllowedSchemes', ['http' => true, 'https' => true, 'mailto' => true, 'tel' => true, 'data' => true]);
        $c->set('HTML.TargetBlank', true);
        $c->set('HTML.TargetNoopener', true);
        $c->set('HTML.TargetNoreferrer', true);
        $c->set('Attr.AllowedFrameTargets', ['_blank']);
        $c->set('Attr.EnableID', false);
        $c->set('HTML.SafeIframe', false);
        $c->set('HTML.SafeEmbed', false);
        $c->set('HTML.SafeObject', false);
        $c->set('CSS.AllowTricky', true);
        $c->set('URI.DefinitionID', $id);
        $c->set('URI.DefinitionRev', 3);
        return $c;
    }

    /** Rejestruje filtr adresów - po tym wywołaniu konfiguracji nie można już zmieniać */
    private static function purifier(\HTMLPurifier_Config $c): \HTMLPurifier
    {
        if ($def = $c->maybeGetRawURIDefinition()) {
            $def->addFilter(new NoRelativeUriFilter(), $c);
        }
        return new \HTMLPurifier($c);
    }

    /** Bezpieczny CSS z bloków <style> (CSP w ramce i tak blokuje skrypty i zewnętrzne zasoby) */
    private static function cleanCss(string $css): string
    {
        $css = str_replace(['<', '>'], ' ', $css);
        $css = preg_replace('/@import[^;]*;?/i', '', $css);
        $css = preg_replace('/expression\s*\(|javascript\s*:|vbscript\s*:|behavior\s*:|-moz-binding/i', 'x', $css);
        return mb_substr($css, 0, 100000);
    }

    public static function incoming(string $html): string
    {
        $styles = '';
        if (preg_match_all('#<style\b[^>]*>(.*?)</style>#is', $html, $m)) {
            foreach ($m[1] as $css) { $styles .= self::cleanCss($css) . "\n"; }
        }
        $c = self::base('jmail-in');
        $c->set('HTML.ForbiddenElements', ['form', 'input', 'button', 'select', 'textarea', 'iframe', 'frame', 'object', 'embed', 'applet', 'script', 'meta', 'base', 'link']);
        $body = self::purifier($c)->purify($html);
        return ($styles !== '' ? '<style>' . $styles . '</style>' : '') . $body;
    }

    /** Podpis (stopka): formatowanie, linki, logo (obrazek https lub osadzony data:image) */
    public static function signature(string $html): string
    {
        if (strlen($html) > 600 * 1024) { throw new HttpError('Podpis jest za duży (maks. ok. 400 KB razem z logo)', 413); }
        if (trim($html) === '') { return ''; }
        if (!preg_match('/<[a-z!\/]/i', $html)) { // zwykły tekst (stare podpisy)
            $html = nl2br(htmlspecialchars($html, ENT_QUOTES, 'UTF-8'), false);
        }
        $c = self::base('jmail-sig');
        $c->set('HTML.Allowed', 'a[href],b,strong,i,em,u,s,br,p[style|align],div[style|align],span[style],font[color|face|size],img[src|alt|width|height|style],table[style|cellpadding|cellspacing|border],tbody,tr,td[style|width|valign],hr,small,sub,sup');
        $c->set('CSS.AllowedProperties', ['color', 'font-size', 'font-weight', 'font-style', 'font-family', 'text-decoration', 'text-align', 'margin', 'padding', 'width', 'height', 'max-width', 'vertical-align', 'border', 'line-height']);
        return trim(self::purifier($c)->purify($html));
    }

    public static function outgoing(string $html): string
    {
        $c = self::base('jmail-out');
        $c->set('HTML.Allowed', 'a[href],b,strong,i,em,u,s,strike,br,p[style|align],div[style|align|dir|class],span[style],ul,ol,li,blockquote[style],pre,code,hr,h1,h2,h3,table[style|cellpadding|cellspacing|border],thead,tbody,tr,td[style|width|valign],th,font[color|face|size],img[src|alt|width|height|style],small,sub,sup');
        return self::purifier($c)->purify($html);
    }
}
