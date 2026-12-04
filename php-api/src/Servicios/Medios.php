<?php
declare(strict_types=1);

namespace Alci\Servicios;

use Alci\Core\Request;
use Alci\Core\Respuesta;
use Alci\Core\V;

/**
 * Multimedia de combos y promociones (imagen, GIF o video). Se guarda en la base como data URL
 * (LONGTEXT), nunca como archivo en disco, y se sirve desde un endpoint del mismo origen con caché
 * y rangos (Safari exige Range para reproducir video).
 */
final class Medios
{
    public const MAX_BYTES = 8 * 1024 * 1024;
    private const MAX_MB = 'máximo 8 MB';

    /** tipo MIME → [tipo de media, firma inicial en hex o null si se revisa aparte]. */
    private const TIPOS = [
        'image/png' => 'imagen', 'image/jpeg' => 'imagen', 'image/webp' => 'imagen', 'image/gif' => 'gif',
        'video/mp4' => 'video', 'video/webm' => 'video',
    ];

    private static function firmaValida(string $mime, string $b): bool
    {
        return match ($mime) {
            'image/png' => str_starts_with($b, "\x89PNG"),
            'image/jpeg' => str_starts_with($b, "\xFF\xD8\xFF"),
            'image/gif' => str_starts_with($b, 'GIF8'),
            'image/webp' => str_starts_with($b, 'RIFF') && substr($b, 8, 4) === 'WEBP',
            'video/mp4' => substr($b, 4, 4) === 'ftyp',
            'video/webm' => str_starts_with($b, "\x1A\x45\xDF\xA3"),
            default => false,
        };
    }

    /**
     * Valida una data URL y devuelve [data URL a guardar, tipo de media].
     * @return array{0: string, 1: string}
     */
    public static function validar(mixed $m, string $campo = 'media'): array
    {
        if (!is_string($m) || !str_starts_with($m, 'data:')) V::fallo('Sube una imagen, un GIF o un video (PNG, JPG, WEBP, GIF, MP4 o WEBM)', $campo);
        $coma = strpos($m, ';base64,');
        if ($coma === false || $coma > 40) V::fallo('El archivo no es válido. Usa PNG, JPG, WEBP, GIF, MP4 o WEBM', $campo);
        $mime = substr($m, 5, $coma - 5);
        if (!isset(self::TIPOS[$mime])) V::fallo('Formato no admitido. Usa PNG, JPG, WEBP, GIF, MP4 o WEBM', $campo);
        $b64 = substr($m, $coma + 8);
        if (strlen($b64) > (int) ceil(self::MAX_BYTES * 4 / 3) + 4) V::fallo('El archivo es demasiado grande (' . self::MAX_MB . ')', $campo);
        if ($b64 === '' || strspn($b64, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=') !== strlen($b64)) {
            V::fallo('El archivo no es válido', $campo);
        }
        $bytes = base64_decode($b64, true);
        if ($bytes === false || $bytes === '') V::fallo('El archivo no es válido', $campo);
        if (strlen($bytes) > self::MAX_BYTES) V::fallo('El archivo es demasiado grande (' . self::MAX_MB . ')', $campo);
        if (!self::firmaValida($mime, $bytes)) V::fallo('El contenido no corresponde al formato del archivo', $campo);
        return [$m, self::TIPOS[$mime]];
    }

    /** Ruta pública de la multimedia ('combo', 'promocion', 'plato' o 'tipo-bebida'); la versión rompe la caché al cambiarla. */
    public static function url(string $tipo, int $id, mixed $version): string
    {
        return "/api/public/medios/$tipo/$id?v=" . (int) $version;
    }

    /** Tipo de media ('imagen', 'gif' o 'video') de un tipo MIME, o null si no se admite. */
    public static function tipoDeMime(?string $mime): ?string
    {
        return self::TIPOS[$mime ?? ''] ?? null;
    }

    /** Sirve la data URL guardada como binario, con caché y soporte de Range. */
    public static function servir(Request $req, string $dataUrl, int $version): Respuesta
    {
        $coma = strpos($dataUrl, ';base64,');
        $mime = $coma === false ? '' : substr($dataUrl, 5, $coma - 5);
        $bytes = $coma === false ? false : base64_decode(substr($dataUrl, $coma + 8), true);
        if ($bytes === false || !isset(self::TIPOS[$mime])) return Respuesta::vacia(404);
        $total = strlen($bytes);
        $etag = '"m' . $version . '-' . $total . '"';
        $cab = ['Cache-Control' => 'public, max-age=3600', 'ETag' => $etag, 'Accept-Ranges' => 'bytes', 'Content-Length' => (string) $total];
        if (($req->header('if-none-match') ?? '') === $etag) return Respuesta::vacia(304);

        $rango = $req->header('range');
        if ($rango !== null && preg_match('/^bytes=(\d*)-(\d*)$/', trim($rango), $r) && ($r[1] !== '' || $r[2] !== '')) {
            if ($r[1] === '') { // últimos N bytes
                $ini = max(0, $total - (int) $r[2]);
                $fin = $total - 1;
            } else {
                $ini = (int) $r[1];
                $fin = $r[2] === '' ? $total - 1 : min((int) $r[2], $total - 1);
            }
            if ($ini > $fin || $ini >= $total) {
                return Respuesta::binario(416, '', $mime, ['Content-Range' => "bytes */$total", 'Content-Length' => '0']);
            }
            $trozo = substr($bytes, $ini, $fin - $ini + 1);
            return Respuesta::binario(206, $trozo, $mime, [...$cab, 'Content-Range' => "bytes $ini-$fin/$total", 'Content-Length' => (string) strlen($trozo)]);
        }
        return Respuesta::binario(200, $bytes, $mime, $cab);
    }
}
