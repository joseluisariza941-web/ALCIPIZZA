<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, Fmt, HttpError, RateLimit, Request, Router, V};
use Alci\Servicios\{Bitacora, Esquema as Z, Estadisticas, Puntos as Pt};

/** Puntos de fidelidad: saldo público por celular y consulta para cocina. Los clientes se identifican por su celular. */
final class Puntos
{
    private static function aCliente(array $c): array
    {
        return ['celular' => $c['celular'], 'nombre' => $c['nombre'], 'saldo' => (int) $c['saldo'], 'actualizadoEn' => Fmt::iso($c['actualizado_en'])];
    }

    /** Cliente de la ruta (:id = su celular actual); 404 si no existe. */
    private static function cliente(array $params, bool $bloquear = false): array
    {
        $cel = Pt::normalizar(urldecode((string) $params['id']), 'id');
        $c = Db::uno('SELECT * FROM puntos_clientes WHERE celular = ?' . ($bloquear ? ' FOR UPDATE' : ''), [$cel]);
        if (!$c) throw new HttpError(404, 'Cliente no encontrado');
        return $c;
    }

    public static function registrar(Router $r): void
    {
        // Público: solo devuelve el saldo del celular consultado (nunca nombre ni movimientos).
        $r->get('/api/public/puntos/:celular', function (Request $req, array $params) {
            RateLimit::exigir('puntos-saldo', max(1, (int) env('PUNTOS_SALDO_MAX', '10')), 600, $req->ip, 'Demasiadas consultas. Espera unos minutos.');
            $cel = Pt::normalizar(urldecode((string) $params['celular']));
            $a = Pt::ajustes();
            return ['celular' => $cel, 'activo' => $a['activo'], 'saldo' => Pt::saldo($cel),
                'puntosCanje' => $a['canje'], 'descuentoCanje' => $a['descuento']];
        });

        $r->get('/api/puntos/estadisticas', function (Request $req) {
            Auth::rol($req, 'cocina');
            return Estadisticas::puntos($req->query);
        });

        // Editar nombre y celular. Si cambia el celular, sus movimientos y sus pedidos pasan al número nuevo.
        $r->put('/api/admin/clientes/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $b = Z::validar(Z::objeto([
                'nombre' => Z::opcional(Z::nulable(Z::texto(trim: true, max: [100, 'El nombre admite máximo 100 caracteres']))),
                'celular' => Z::opcional(Z::texto('Escribe el celular', trim: true, max: [20, null])),
            ], estricto: true), $req->body);
            if (!array_key_exists('nombre', $b) && !array_key_exists('celular', $b)) V::fallo('Envía el nombre o el celular', 'celular');
            $nuevo = array_key_exists('celular', $b) ? Pt::normalizar($b['celular']) : null;
            $cel = Db::tx(function () use ($params, $b, $nuevo) {
                $c = self::cliente($params, true);
                $vieja = $c['celular'];
                if ($nuevo !== null && $nuevo !== $vieja
                    && Db::valor('SELECT celular FROM puntos_clientes WHERE celular = ?', [$nuevo]) !== null) {
                    throw new HttpError(409, 'Ese celular ya pertenece a otro cliente', 'CELULAR_REPETIDO');
                }
                $fila = [];
                if (array_key_exists('nombre', $b)) $fila['nombre'] = ($b['nombre'] ?? '') === '' ? null : $b['nombre'];
                if ($nuevo !== null) $fila['celular'] = $nuevo;
                Db::actualizar('puntos_clientes', $fila, 'celular = ?', [$vieja]);
                if ($nuevo !== null && $nuevo !== $vieja) {
                    Db::ejecutar('UPDATE puntos_movimientos SET celular = ? WHERE celular = ?', [$nuevo, $vieja]);
                    Db::ejecutar('UPDATE pedidos SET celular = ? WHERE celular = ?', [$nuevo, $vieja]);
                }
                return $nuevo ?? $vieja;
            });
            Bitacora::registrar($req, "Editó el cliente $cel");
            return self::aCliente(Db::uno('SELECT * FROM puntos_clientes WHERE celular = ?', [$cel]));
        });

        // Borrado real: el cliente, su saldo y sus movimientos de puntos. Sus pedidos ya cobrados conservan el celular
        // escrito en la factura; a los que aún no se cobran se les quita para que el cobro no vuelva a crearlo.
        $r->delete('/api/admin/clientes/:id', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $cel = Db::tx(function () use ($params) {
                $c = self::cliente($params, true);
                Db::ejecutar('DELETE FROM puntos_movimientos WHERE celular = ?', [$c['celular']]);
                Db::ejecutar('DELETE FROM puntos_clientes WHERE celular = ?', [$c['celular']]);
                Db::ejecutar("UPDATE pedidos SET celular = NULL WHERE celular = ? AND pago_estado <> 'pagado'", [$c['celular']]);
                return $c['celular'];
            });
            Bitacora::registrar($req, "Eliminó el cliente $cel");
            return ['ok' => true];
        });

        // Borra todos los movimientos y deja todos los saldos en 0, conservando los clientes.
        $r->post('/api/admin/puntos/reiniciar', function (Request $req) {
            Auth::rol($req, 'cocina');
            if (($req->datos()['confirmar'] ?? null) !== 'BORRAR') V::fallo('Escribe BORRAR para confirmar', 'confirmar');
            $n = Db::tx(fn() => [
                'movimientos' => Db::ejecutar('DELETE FROM puntos_movimientos'),
                'clientes' => Db::ejecutar('UPDATE puntos_clientes SET saldo = 0'),
            ]);
            Bitacora::registrar($req, 'Reinició los puntos de fidelidad');
            return ['ok' => true, ...$n];
        });

        $r->get('/api/puntos/clientes', function (Request $req) {
            Auth::rol($req, 'cocina');
            $q = trim((string) ($req->query['q'] ?? ''));
            $where = '1=1';
            $p = [];
            if ($q !== '') {
                $like = '%' . addcslashes(mb_substr($q, 0, 60), '%_\\') . '%';
                $where = '(celular LIKE ? OR nombre LIKE ?)';
                $p = [$like, $like];
            }
            return array_map([self::class, 'aCliente'], Db::todos("SELECT * FROM puntos_clientes WHERE $where ORDER BY saldo DESC, celular LIMIT 200", $p));
        });

        $r->get('/api/puntos/clientes/:celular/movimientos', function (Request $req, array $params) {
            Auth::rol($req, 'cocina');
            $cel = Pt::normalizar(urldecode((string) $params['celular']));
            $c = Db::uno('SELECT * FROM puntos_clientes WHERE celular = ?', [$cel]);
            if (!$c) throw new HttpError(404, 'Cliente sin puntos');
            return [
                'celular' => $cel, 'nombre' => $c['nombre'], 'saldo' => (int) $c['saldo'],
                'movimientos' => array_map(fn($m) => [
                    'id' => (int) $m['id'], 'pedidoId' => $m['pedido_id'] !== null ? (int) $m['pedido_id'] : null,
                    'tipo' => $m['tipo'], 'puntos' => (int) $m['puntos'], 'creadoEn' => Fmt::iso($m['creado_en']),
                ], Db::todos('SELECT * FROM puntos_movimientos WHERE celular = ? ORDER BY id DESC LIMIT 200', [$cel])),
            ];
        });
    }
}
