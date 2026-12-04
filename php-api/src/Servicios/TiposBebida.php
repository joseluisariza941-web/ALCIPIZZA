<?php
declare(strict_types=1);

namespace Alci\Servicios;

use Alci\Core\Db;
use Alci\Core\HttpError;
use Alci\Core\V;

/** Tipos de bebida (Coca-Cola, Sprite, Jugos…): agrupan los productos de inventario y la ficha de venta, con una multimedia. */
final class TiposBebida
{
    private const SELECT = 'SELECT t.id, t.nombre, t.media_tipo, t.media_version, t.orden, t.activo, (t.media_url IS NOT NULL) AS tiene_media,
        (SELECT COUNT(*) FROM insumos i WHERE i.tipo_bebida_id = t.id AND i.eliminado_en IS NULL) AS productos,
        (SELECT COUNT(*) FROM platos p WHERE p.tipo_bebida_id = t.id AND p.eliminado_en IS NULL) AS platos
        FROM tipos_bebida t';

    private static function aDto(array $f): array
    {
        $id = (int) $f['id'];
        $media = (int) $f['tiene_media'] === 1;
        return [
            'id' => $id, 'nombre' => $f['nombre'],
            'mediaUrl' => $media ? Medios::url('tipo-bebida', $id, $f['media_version']) : null,
            'mediaTipo' => $media ? $f['media_tipo'] : null,
            'orden' => (int) $f['orden'], 'activo' => (bool) (int) $f['activo'],
            'productos' => (int) $f['productos'], 'platos' => (int) $f['platos'],
        ];
    }

    /** @return list<array> todos, por su orden. */
    public static function todos(): array
    {
        return array_map([self::class, 'aDto'], Db::todos(self::SELECT . ' ORDER BY t.orden, t.id'));
    }

    public static function uno(int $id): ?array
    {
        $f = Db::uno(self::SELECT . ' WHERE t.id = ?', [$id]);
        return $f ? self::aDto($f) : null;
    }

    public static function existente(int $id): array
    {
        return self::uno($id) ?? throw new HttpError(404, 'Tipo de bebida no encontrado');
    }

    /** ¿Existe el tipo? (para validar referencias desde insumos y platos). */
    public static function existe(int $id): bool
    {
        return Db::valor('SELECT id FROM tipos_bebida WHERE id = ?', [$id]) !== null;
    }

    /**
     * Valida nombre, activo y media (ya mezclados con lo existente).
     * @return array{fila: array, media: ?array}  media: null = no cambia; [url|null, tipo|null] = cambia.
     */
    public static function validar(array $d, ?int $id = null): array
    {
        $nombre = is_string($d['nombre'] ?? null) ? Pedidos::trim($d['nombre']) : '';
        if ($nombre === '' || mb_strlen($nombre) > 60) V::fallo('Escribe el nombre del tipo de bebida (máximo 60 caracteres)', 'nombre');
        $dup = Db::valor('SELECT id FROM tipos_bebida WHERE nombre = ?' . ($id ? ' AND id <> ?' : '') . ' LIMIT 1', $id ? [$nombre, $id] : [$nombre]);
        if ($dup !== null) throw new HttpError(409, 'Ya existe un tipo de bebida con ese nombre');
        $activo = $d['activo'] ?? true;
        if (!is_bool($activo)) V::fallo('"activo" debe ser verdadero o falso', 'activo');
        $media = null;
        if (array_key_exists('media', $d)) $media = $d['media'] === null ? [null, null] : Medios::validar($d['media']);
        return ['fila' => ['nombre' => $nombre, 'activo' => (int) $activo], 'media' => $media];
    }

    /** Tipos con al menos una bebida activa a la venta (para agrupar la portada). */
    public static function publicos(): array
    {
        $f = Db::todos(self::SELECT . ' WHERE t.activo = 1 AND EXISTS (SELECT 1 FROM platos p WHERE p.tipo_bebida_id = t.id AND p.activo = 1 AND p.eliminado_en IS NULL)
            ORDER BY t.orden, t.id');
        return array_map(fn($x) => array_diff_key(self::aDto($x), ['productos' => 0, 'platos' => 0, 'activo' => 0]), $f);
    }
}
