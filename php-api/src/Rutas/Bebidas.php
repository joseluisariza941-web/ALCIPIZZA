<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, Fmt, HttpError, Request, Respuesta, Router, V};
use Alci\Servicios\{Bitacora, TiposBebida as Tb};
use Alci\Servicios\Pedidos as P;

/** Tipos de bebida (CRUD, rol cocina), sus productos de inventario y el listado público para la portada. */
final class Bebidas
{
    private const CLAVES = ['nombre', 'activo', 'media'];

    public static function registrar(Router $r): void
    {
        $r->get('/api/tipos-bebida', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Tb::todos();
        });

        $r->post('/api/tipos-bebida', function (Request $req) {
            Auth::rol($req, 'cocina');
            $v = Tb::validar(array_intersect_key($req->datos(), array_flip(self::CLAVES)));
            $id = Db::tx(function () use ($v) {
                $fila = $v['fila'];
                $fila['orden'] = ((int) Db::valor('SELECT COALESCE(MAX(orden), -1) FROM tipos_bebida')) + 1;
                if ($v['media'] !== null && $v['media'][0] !== null) {
                    $fila += ['media_url' => $v['media'][0], 'media_tipo' => $v['media'][1], 'media_version' => 1];
                }
                return Db::insertar('tipos_bebida', $fila);
            });
            Bitacora::registrar($req, "Creó el tipo de bebida {$v['fila']['nombre']}");
            return Respuesta::con(201, Tb::uno($id));
        });

        // Debe ir antes de /:id. Recibe TODOS los ids en el orden nuevo.
        $r->put('/api/tipos-bebida/orden', function (Request $req) {
            Auth::rol($req, 'cocina');
            $ids = $req->datos()['ids'] ?? null;
            if (!is_array($ids) || !array_is_list($ids)) V::fallo('Envía la lista de tipos en el orden nuevo', 'ids');
            foreach ($ids as $i) if (!is_int($i)) V::fallo('Lista de tipos no válida', 'ids');
            $actuales = array_map('intval', array_column(Db::todos('SELECT id FROM tipos_bebida'), 'id'));
            $a = $ids;
            $b = $actuales;
            sort($a);
            sort($b);
            if ($a !== $b) V::fallo('La lista debe traer todos los tipos de bebida, una sola vez cada uno', 'ids');
            Db::tx(function () use ($ids) {
                foreach ($ids as $orden => $id) Db::actualizar('tipos_bebida', ['orden' => $orden], 'id = ?', [$id]);
            });
            Bitacora::registrar($req, 'Reordenó los tipos de bebida');
            return Tb::todos();
        });

        $r->put('/api/tipos-bebida/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $actual = Tb::existente($id);
            $base = ['nombre' => $actual['nombre'], 'activo' => $actual['activo']];
            $v = Tb::validar(array_replace($base, array_intersect_key($req->datos(), array_flip(self::CLAVES))), $id);
            Db::tx(function () use ($id, $v) {
                $fila = $v['fila'];
                if ($v['media'] !== null) {
                    $fila += ['media_url' => $v['media'][0], 'media_tipo' => $v['media'][1]];
                    Db::ejecutar('UPDATE tipos_bebida SET media_version = media_version + 1 WHERE id = ?', [$id]);
                }
                Db::actualizar('tipos_bebida', $fila, 'id = ?', [$id]);
            });
            Bitacora::registrar($req, "Editó el tipo de bebida {$v['fila']['nombre']}");
            return Tb::uno($id);
        });

        // Borrado real. Si hay productos o fichas de venta con ese tipo, se rechaza.
        $r->delete('/api/tipos-bebida/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $t = Tb::existente($id);
            if ($t['productos'] > 0 || $t['platos'] > 0) {
                $partes = [];
                if ($t['productos'] > 0) $partes[] = $t['productos'] . ($t['productos'] === 1 ? ' producto de inventario' : ' productos de inventario');
                if ($t['platos'] > 0) $partes[] = $t['platos'] . ($t['platos'] === 1 ? ' bebida a la venta' : ' bebidas a la venta');
                throw new HttpError(409, "No se puede borrar el tipo \"{$t['nombre']}\": lo usan " . implode(' y ', $partes) . '. Quítalo de ahí primero.',
                    'EN_USO', ['productos' => $t['productos'], 'platos' => $t['platos']]);
            }
            Db::tx(function () use ($id) {
                // lo que ya está oculto (eliminado) deja de apuntar al tipo para no impedir el borrado
                Db::ejecutar('UPDATE insumos SET tipo_bebida_id = NULL WHERE tipo_bebida_id = ? AND eliminado_en IS NOT NULL', [$id]);
                Db::ejecutar('UPDATE platos SET tipo_bebida_id = NULL WHERE tipo_bebida_id = ? AND eliminado_en IS NOT NULL', [$id]);
                Db::ejecutar('DELETE FROM tipos_bebida WHERE id = ?', [$id]);
            });
            Bitacora::registrar($req, "Eliminó el tipo de bebida {$t['nombre']}");
            return ['ok' => true];
        });

        // Productos de inventario de un tipo: base para proponer los tamaños (variantes) de la ficha de venta.
        $r->get('/api/tipos-bebida/:id/productos', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            Tb::existente($id);
            $insumos = Db::todos("SELECT id, nombre, tamano, unidad, stock, costo FROM insumos
                WHERE tipo = 'bebida' AND tipo_bebida_id = ? AND eliminado_en IS NULL ORDER BY id", [$id]);
            $ligadas = [];
            if ($insumos) {
                $ids = array_map(fn($i) => (int) $i['id'], $insumos);
                foreach (Db::todos('SELECT v.insumo_id, v.id AS variante_id, v.precio, p.id AS plato_id FROM plato_variantes v
                    JOIN platos p ON p.id = v.plato_id WHERE p.eliminado_en IS NULL AND v.insumo_id IN (' . Db::marcas($ids) . ')', $ids) as $v) {
                    $ligadas[(int) $v['insumo_id']] ??= ['platoId' => (int) $v['plato_id'], 'varianteId' => (int) $v['variante_id'], 'precio' => Fmt::num($v['precio'])];
                }
            }
            return array_map(fn($i) => [
                'insumoId' => (int) $i['id'], 'nombre' => $i['nombre'], 'tamano' => $i['tamano'], 'unidad' => $i['unidad'],
                'stock' => Fmt::num($i['stock']), 'costo' => Fmt::num($i['costo']), 'enVenta' => $ligadas[(int) $i['id']] ?? null,
            ], $insumos);
        });

        // Público: tipos con bebidas activas a la venta, para agrupar "Bebidas" en la portada.
        $r->get('/api/public/tipos-bebida', fn() => Tb::publicos());
    }
}
