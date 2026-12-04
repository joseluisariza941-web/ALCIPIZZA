<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, Fmt, HttpError, Request, Respuesta, Router, V};
use Alci\Servicios\{Bitacora, Estadisticas, Horario, Medios, Promociones as Pr};
use Alci\Servicios\Pedidos as P;

/** CRUD de promociones (rol cocina). */
final class Promociones
{
    private const CLAVES = ['nombre', 'tipo', 'alcance', 'platoId', 'categoria', 'valor', 'montoMinimo', 'inicio', 'fin', 'dias', 'horaDesde', 'horaHasta', 'activa', 'media'];

    private static function existente(int $id): array
    {
        return Pr::una($id) ?? throw new HttpError(404, 'Promoción no encontrada');
    }

    /** Multimedia del cuerpo: null = no cambia; [url|null, tipo|null] = cambia (o se quita). */
    private static function media(array $d): ?array
    {
        if (!array_key_exists('media', $d)) return null;
        return $d['media'] === null ? [null, null] : Medios::validar($d['media']);
    }

    public static function registrar(Router $r): void
    {
        $r->get('/api/promociones/estadisticas', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Estadisticas::promociones($req->query);
        });

        // Borra las estadísticas de promociones y combos sin tocar las promociones ni los combos configurados.
        $r->post('/api/admin/promociones/reiniciar', function (Request $req) {
            Auth::rol($req, 'cocina');
            if (($req->datos()['confirmar'] ?? null) !== 'BORRAR') V::fallo('Escribe BORRAR para confirmar', 'confirmar');
            $n = Db::tx(function () {
                // Se borra el vínculo pedido ↔ promoción. El descuento ya aplicado (descuento_promo) se conserva: forma parte
                // del total cobrado y de las facturas. Las ventas de combos son ítems del pedido (ingresos reales), así que no
                // se borran: el panel las deja de contar con la fecha del reinicio.
                $pedidos = Db::ejecutar('UPDATE pedidos SET promocion_id = NULL, promocion_nombre = NULL
                    WHERE promocion_id IS NOT NULL OR promocion_nombre IS NOT NULL');
                $ahora = json_encode(Fmt::sql(Horario::ahora()));
                Db::ejecutar('INSERT INTO config (clave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)',
                    [Estadisticas::CLAVE_REINICIO_PROMOS, $ahora]);
                return $pedidos;
            });
            Bitacora::registrar($req, 'Reinició las estadísticas de promociones y combos');
            return ['ok' => true, 'pedidos' => $n];
        });

        $r->get('/api/promociones', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Pr::todas();
        });

        $r->post('/api/promociones', function (Request $req) {
            Auth::rol($req, 'cocina');
            $d = array_intersect_key($req->datos(), array_flip(self::CLAVES));
            $media = self::media($d);
            $fila = Pr::validar($d);
            if ($media !== null && $media[0] !== null) $fila += ['media_url' => $media[0], 'media_tipo' => $media[1], 'media_version' => 1];
            $id = Db::insertar('promociones', $fila);
            Bitacora::registrar($req, "Creó la promoción {$d['nombre']}");
            return Respuesta::con(201, Pr::una($id));
        });

        $r->put('/api/promociones/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $actual = self::existente($id);
            $d = array_replace(array_intersect_key($actual, array_flip(self::CLAVES)), array_intersect_key($req->datos(), array_flip(self::CLAVES)));
            $media = self::media($d);
            $fila = Pr::validar($d);
            if ($media !== null) {
                $fila += ['media_url' => $media[0], 'media_tipo' => $media[1]];
                Db::ejecutar('UPDATE promociones SET media_version = media_version + 1 WHERE id = ?', [$id]);
            }
            Db::actualizar('promociones', $fila, 'id = ?', [$id]);
            $nueva = Pr::una($id);
            Bitacora::registrar($req, "Editó la promoción {$nueva['nombre']}");
            return $nueva;
        });

        $r->delete('/api/promociones/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $p = self::existente($id);
            // Borrado real. Los pedidos ya hechos conservan el nombre de la promoción y el descuento aplicado.
            Db::ejecutar('DELETE FROM promociones WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Eliminó la promoción {$p['nombre']}");
            return ['ok' => true];
        });
    }
}
