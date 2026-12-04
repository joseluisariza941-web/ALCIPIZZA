<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, HttpError, Request, Respuesta, Router};
use Alci\Servicios\{Archivo, Bitacora, Combos as Cb, Config, Medios, Promociones as Pr};
use Alci\Servicios\Pedidos as P;

/** Combos (rol cocina), su multimedia y el carrusel público de promociones. */
final class Combos
{
    private const CLAVES = ['nombre', 'descripcion', 'precio', 'platos', 'fechaLimite', 'activo', 'media'];

    private static function existente(int $id): array
    {
        return Cb::uno($id) ?? throw new HttpError(404, 'Combo no encontrado');
    }

    /** Guarda los platos del combo (reemplaza los anteriores). Dentro de Db::tx. */
    private static function guardarPlatos(int $id, array $platos): void
    {
        Db::ejecutar('DELETE FROM combo_platos WHERE combo_id = ?', [$id]);
        foreach ($platos as $p) Db::insertar('combo_platos', ['combo_id' => $id, ...$p]);
    }

    public static function registrar(Router $r): void
    {
        $r->get('/api/combos', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Cb::todos(Archivo::eliminados($req) === 'eliminados');
        });

        $r->post('/api/combos', function (Request $req) {
            Auth::rol($req, 'cocina');
            $v = Cb::validar(array_intersect_key($req->datos(), array_flip(self::CLAVES)));
            $id = Db::tx(function () use ($v) {
                $fila = $v['fila'];
                if ($v['media'] !== null && $v['media'][0] !== null) {
                    $fila += ['media_url' => $v['media'][0], 'media_tipo' => $v['media'][1], 'media_version' => 1];
                }
                $id = Db::insertar('combos', $fila);
                self::guardarPlatos($id, $v['platos']);
                return $id;
            });
            Bitacora::registrar($req, "Creó el combo {$v['fila']['nombre']}");
            return Respuesta::con(201, Cb::uno($id));
        });

        $r->put('/api/combos/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $actual = self::existente($id);
            $base = [
                'nombre' => $actual['nombre'], 'descripcion' => $actual['descripcion'], 'precio' => $actual['precio'],
                'fechaLimite' => $actual['fechaLimite'], 'activo' => $actual['activo'],
                'platos' => array_map(fn($c) => ['platoId' => $c['platoId'], 'varianteId' => $c['varianteId'], 'cantidad' => $c['cantidad']], $actual['componentes']),
            ];
            $v = Cb::validar(array_replace($base, array_intersect_key($req->datos(), array_flip(self::CLAVES))));
            Db::tx(function () use ($id, $v) {
                $fila = $v['fila'];
                if ($v['media'] !== null) {
                    $fila += ['media_url' => $v['media'][0], 'media_tipo' => $v['media'][1]];
                    Db::ejecutar('UPDATE combos SET media_version = media_version + 1 WHERE id = ?', [$id]);
                }
                Db::actualizar('combos', $fila, 'id = ?', [$id]);
                self::guardarPlatos($id, $v['platos']);
            });
            $nuevo = Cb::uno($id);
            Bitacora::registrar($req, "Editó el combo {$nuevo['nombre']}");
            return $nuevo;
        });

        $r->delete('/api/combos/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $c = self::existente($id);
            Db::ejecutar('UPDATE combos SET eliminado_en = NOW() WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Eliminó el combo {$c['nombre']}");
            return ['ok' => true];
        });

        $r->post('/api/combos/:id/restaurar', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $c = Cb::uno($id, true);
            if (!$c || empty($c['eliminadoEn'])) throw new HttpError(404, 'Combo no encontrado');
            Db::ejecutar('UPDATE combos SET eliminado_en = NULL WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Restauró el combo {$c['nombre']}");
            return Cb::uno($id);
        });

        // Público: combos que se pueden pedir ahora (activos, dentro de su fecha límite y con todos sus platos).
        $r->get('/api/public/combos', fn() => Cb::vigentes());

        // Multimedia de un combo, promoción, plato o tipo de bebida, desde el mismo origen (la CSP no deja cargar video desde data:).
        $r->get('/api/public/medios/:tipo/:id', function (Request $req, array $params) {
            $cols = match ($params['tipo'] ?? '') {
                'combo' => 'combos', 'promocion' => 'promociones',
                'plato' => 'platos', 'tipo-bebida' => 'tipos_bebida',
                default => throw new HttpError(404, 'Archivo no encontrado'),
            };
            $id = P::id($params);
            $f = match ($cols) {
                'platos' => Db::uno("SELECT imagen_url AS media_url, imagen_version AS media_version FROM platos WHERE id = ? AND eliminado_en IS NULL AND LEFT(imagen_url, 5) = 'data:'", [$id]),
                'tipos_bebida' => Db::uno('SELECT media_url, media_version FROM tipos_bebida WHERE id = ? AND media_url IS NOT NULL', [$id]),
                default => Db::uno("SELECT media_url, media_version FROM $cols WHERE id = ? AND eliminado_en IS NULL AND media_url IS NOT NULL", [$id]),
            };
            if (!$f) throw new HttpError(404, 'Archivo no encontrado');
            return Medios::servir($req, $f['media_url'], (int) $f['media_version']);
        });

        // Carrusel de la pantalla principal: combos y promociones vigentes con multimedia. Vacío si Promociones está apagado.
        $r->get('/api/public/carrusel', function () {
            $cfg = Config::leer();
            $activo = ($cfg['promocionesActivas'] ?? true) !== false;
            $items = [];
            if ($activo) {
                foreach (Cb::vigentes() as $c) {
                    if ($c['mediaUrl'] === null) continue;
                    $items[] = ['tipo' => 'combo', 'id' => $c['id'], 'nombre' => $c['nombre'], 'descripcion' => $c['descripcion'],
                        'mediaUrl' => $c['mediaUrl'], 'mediaTipo' => $c['mediaTipo'], 'precio' => $c['precio'], 'etiqueta' => null,
                        'platoId' => null, 'fechaLimite' => $c['fechaLimite']];
                }
                foreach (Pr::vigentes() as $p) {
                    if ($p['mediaUrl'] === null) continue;
                    $items[] = ['tipo' => 'promocion', 'id' => $p['id'], 'nombre' => $p['nombre'], 'descripcion' => null,
                        'mediaUrl' => $p['mediaUrl'], 'mediaTipo' => $p['mediaTipo'], 'precio' => null, 'etiqueta' => $p['etiqueta'],
                        'platoId' => $p['alcance'] === 'plato' ? $p['platoId'] : null, 'fechaLimite' => $p['fin']];
                }
            }
            return ['activo' => $activo && $items !== [], 'items' => $items];
        });
    }
}
