<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, Request, Respuesta, Router};
use Alci\Servicios\{Bitacora, Pizzas as Pz};
use Alci\Servicios\Pedidos as P;

/** Tamaños y preparaciones de pizza (CRUD, rol cocina) y la lectura pública para armar el pedido. */
final class Pizzas
{
    private const CLAVES_TAMANO = ['nombre', 'precio', 'multiplicador', 'porciones', 'orden', 'activo'];
    private const CLAVES_PREP = ['nombre', 'sabores', 'orden', 'activo'];

    public static function registrar(Router $r): void
    {
        // ------------------------------------------------------------ tamaños
        $r->get('/api/pizza-tamanos', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Pz::tamanos();
        });

        $r->post('/api/pizza-tamanos', function (Request $req) {
            Auth::rol($req, 'cocina');
            $d = array_intersect_key($req->datos(), array_flip(self::CLAVES_TAMANO));
            if (!array_key_exists('orden', $d)) $d['orden'] = ((int) Db::valor('SELECT COALESCE(MAX(orden), -1) FROM pizza_tamanos')) + 1;
            $fila = Pz::validarTamano($d);
            $id = Db::tx(function () use ($fila) {
                $id = Db::insertar('pizza_tamanos', $fila);
                if ($fila['activo']) Pz::sincronizar(); // crea la variante en cada tipo de pizza
                return $id;
            });
            Bitacora::registrar($req, "Creó el tamaño de pizza {$fila['nombre']}");
            return Respuesta::con(201, Pz::tamano($id));
        });

        $r->put('/api/pizza-tamanos/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $a = Pz::tamano($id);
            $base = array_intersect_key($a, array_flip(self::CLAVES_TAMANO));
            $fila = Pz::validarTamano(array_replace($base, array_intersect_key($req->datos(), array_flip(self::CLAVES_TAMANO))), $id);
            Db::tx(function () use ($id, $a, $fila) {
                if ($fila['activo']) Pz::revisarNombreLibre($id, $fila['nombre']);
                Db::actualizar('pizza_tamanos', $fila, 'id = ?', [$id]);
                // editar sincroniza nombre, precio y consumo de la variante de cada tipo; desactivar la quita (con la misma regla que borrar)
                if ($fila['activo']) Pz::sincronizar();
                else Pz::retirarTamano($id, $fila['nombre']);
            });
            Bitacora::registrar($req, "Editó el tamaño de pizza {$fila['nombre']}");
            return Pz::tamano($id);
        });

        $r->delete('/api/pizza-tamanos/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $a = Pz::tamano($id);
            Db::tx(function () use ($id, $a) {
                Pz::retirarTamano($id, $a['nombre']); // 409 si una pizza activa solo tiene este tamaño
                Db::ejecutar('DELETE FROM pizza_tamanos WHERE id = ?', [$id]);
            });
            Bitacora::registrar($req, "Eliminó el tamaño de pizza {$a['nombre']}");
            return ['ok' => true];
        });

        // ------------------------------------------------------------ preparaciones
        $r->get('/api/pizza-preparaciones', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Pz::preparaciones();
        });

        $r->post('/api/pizza-preparaciones', function (Request $req) {
            Auth::rol($req, 'cocina');
            $d = array_intersect_key($req->datos(), array_flip(self::CLAVES_PREP));
            if (!array_key_exists('orden', $d)) $d['orden'] = ((int) Db::valor('SELECT COALESCE(MAX(orden), -1) FROM pizza_preparaciones')) + 1;
            $fila = Pz::validarPreparacion($d);
            $id = Db::insertar('pizza_preparaciones', $fila);
            Bitacora::registrar($req, "Creó la preparación de pizza {$fila['nombre']}");
            return Respuesta::con(201, Pz::preparacion($id));
        });

        $r->put('/api/pizza-preparaciones/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $a = Pz::preparacion($id);
            $base = array_intersect_key($a, array_flip(self::CLAVES_PREP));
            $fila = Pz::validarPreparacion(array_replace($base, array_intersect_key($req->datos(), array_flip(self::CLAVES_PREP))), $id);
            Db::actualizar('pizza_preparaciones', $fila, 'id = ?', [$id]);
            Bitacora::registrar($req, "Editó la preparación de pizza {$fila['nombre']}");
            return Pz::preparacion($id);
        });

        // Borrado real. Los pedidos guardan copia del nombre de la preparación, así que no quedan datos huérfanos.
        $r->delete('/api/pizza-preparaciones/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $id = P::id($params);
            $a = Pz::preparacion($id);
            Db::ejecutar('DELETE FROM pizza_preparaciones WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Eliminó la preparación de pizza {$a['nombre']}");
            return ['ok' => true];
        });

        // Público: tamaños y preparaciones activos y los ingredientes de cada tipo de pizza ("¿Qué lleva?").
        $r->get('/api/public/pizzas', fn() => Pz::publico());
    }
}
