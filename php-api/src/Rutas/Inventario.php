<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, Fmt, HttpError, Request, Respuesta, Router};
use Alci\Servicios\{Archivo, Bitacora, Esquema as Z, Rango, TiposBebida, Unidades};

/** Insumos, surtidores y compras (rol cocina). Igual que routes/inventario.js (montado en /api). */
final class Inventario
{
    private static function unidad(): \Closure
    {
        return Unidades::esquema();
    }

    private static function tipo(): \Closure { return Z::enumeracion(['insumo', 'salsa', 'bebida'], 'Tipo no válido'); }

    private static function noNeg(): \Closure { return Z::numero(min: [0, 'No puede ser negativo']); }

    private static function insumoSchema(): \Closure
    {
        return Z::objeto([
            'nombre' => Z::texto(trim: true, min: [1, 'Escribe el nombre'], max: [120, null]),
            'tipo' => Z::porDefecto(self::tipo(), 'insumo'),
            'unidad' => self::unidad(),
            'stock' => Z::porDefecto(self::noNeg(), 0),
            'stockReferencia' => Z::porDefecto(self::noNeg(), 0),
            'costo' => Z::porDefecto(self::noNeg(), 0),
            'surtidorId' => Z::porDefecto(Z::nulable(Z::numero(entero: true, positivo: true)), null),
            // Solo bebidas: tipo de bebida y tamaño ("237 ml", "1.5 L"). En los demás tipos se guardan vacíos.
            'tipoBebidaId' => Z::porDefecto(Z::nulable(Z::numero(entero: true, positivo: true)), null),
            'tamano' => Z::porDefecto(Z::nulable(Z::texto(trim: true, max: [40, null])), null),
        ]);
    }

    /** Bebida: unidad siempre und, y tipo de bebida y tamaño obligatorios. Los demás tipos no llevan tipo de bebida ni tamaño. */
    private static function normalizarBebida(array $b): array
    {
        if (($b['tipo'] ?? 'insumo') !== 'bebida') return [...$b, 'tipoBebidaId' => null, 'tamano' => null];
        if (empty($b['tipoBebidaId'])) throw new HttpError(400, 'Elige el tipo de bebida', 'VALIDACION');
        if (!TiposBebida::existe((int) $b['tipoBebidaId'])) throw new HttpError(400, 'El tipo de bebida no existe', 'VALIDACION');
        if (trim((string) ($b['tamano'] ?? '')) === '') throw new HttpError(400, 'Escribe el tamaño de la bebida (por ejemplo 237 ml)', 'VALIDACION');
        return [...$b, 'unidad' => 'und'];
    }

    /** Cuerpo de un insumo: si es bebida y no trae unidad, es und. */
    private static function validarInsumo(mixed $body): array
    {
        if (is_array($body) && ($body['tipo'] ?? null) === 'bebida' && !isset($body['unidad'])) $body['unidad'] = 'und';
        return self::normalizarBebida(Z::validar(self::insumoSchema(), $body));
    }

    private static function surtidorSchema(): \Closure
    {
        $opc = fn(int $max) => Z::porDefecto(Z::nulable(Z::texto(trim: true, max: [$max, null])), null);
        return Z::objeto([
            'nombre' => Z::texto(trim: true, min: [1, 'Escribe el nombre del surtidor'], max: [120, null]),
            'empresa' => $opc(120),
            'correo' => $opc(120),
            'telefono' => $opc(40),
        ]);
    }

    private static function compraSchema(): \Closure
    {
        return Z::objeto([
            'insumoId' => Z::opcional(Z::numero(entero: true, positivo: true)),
            'nuevoInsumo' => Z::opcional(Z::objeto([
                'nombre' => Z::texto(trim: true, min: [1, 'Escribe el producto'], max: [120, null]),
                'tipo' => Z::porDefecto(self::tipo(), 'insumo'),
                'unidad' => Z::opcional(self::unidad()),
                'tipoBebidaId' => Z::porDefecto(Z::nulable(Z::numero(entero: true, positivo: true)), null),
                'tamano' => Z::porDefecto(Z::nulable(Z::texto(trim: true, max: [40, null])), null),
            ])),
            'cantidad' => Z::numero('Escribe la cantidad', positivo: 'Escribe la cantidad'),
            'unidad' => self::unidad(),
            'costo' => Z::porDefecto(self::noNeg(), 0),
            'surtidorId' => Z::porDefecto(Z::nulable(Z::numero(entero: true, positivo: true)), null),
        ]);
    }

    /** CompraSchema con su .refine(): o insumoId o nuevoInsumo. */
    private static function validarCompra(mixed $body): array
    {
        $issues = [];
        $b = self::compraSchema()($body ?? [], [], $issues);
        if (is_array($b) && !empty($b['insumoId']) === array_key_exists('nuevoInsumo', $b)) {
            Z::issue($issues, 'Elige un insumo o escribe uno nuevo', ['insumoId']);
        }
        if ($issues) throw new HttpError(400, $issues[0]['message'], 'VALIDACION', $issues);
        if (isset($b['nuevoInsumo'])) $b['nuevoInsumo'] = self::normalizarBebida($b['nuevoInsumo']);
        return $b;
    }

    public static function aInsumo(array $i, ?array $ult = null): array
    {
        $r = [
            'id' => (int) $i['id'], 'nombre' => $i['nombre'], 'tipo' => $i['tipo'], 'unidad' => $i['unidad'],
            'stock' => Fmt::num($i['stock']), 'stockReferencia' => Fmt::num($i['stock_referencia']),
            'costo' => Fmt::num($i['costo']), 'surtidorId' => isset($i['surtidor_id']) ? (int) $i['surtidor_id'] : null,
            'tipoBebidaId' => isset($i['tipo_bebida_id']) ? (int) $i['tipo_bebida_id'] : null,
            'tipoBebida' => $i['tipo_bebida_nombre'] ?? null, 'tamano' => $i['tamano'] ?? null,
            // costo invertido: suma de sus compras (sin las anuladas ni las archivadas)
            'invertido' => Fmt::num($i['invertido'] ?? 0) ?? 0,
            'ultimaCompra' => $ult ? [
                'fecha' => Fmt::iso($ult['fecha']), 'cantidad' => Fmt::num($ult['cantidad']), 'unidad' => $ult['unidad'],
                'usuario' => $ult['usuario'] ?? null,
            ] : null,
        ];
        return Archivo::marcar($r, $i);
    }

    /** Insumos con su última compra (fecha, cantidad, unidad y quién la registró). */
    private static function cargarInsumos(?int $id = null, bool $soloEliminados = false): array
    {
        $where = $soloEliminados ? 'i.eliminado_en IS NOT NULL' : 'i.eliminado_en IS NULL';
        $sqlInsumos = 'SELECT i.*, t.nombre AS tipo_bebida_nombre,
            (SELECT COALESCE(SUM(k.costo), 0) FROM compras k WHERE k.insumo_id = i.id AND k.eliminado_en IS NULL AND k.archivado_en IS NULL) AS invertido
            FROM insumos i LEFT JOIN tipos_bebida t ON t.id = i.tipo_bebida_id WHERE ' . $where;
        $p = [];
        if ($id !== null) { $sqlInsumos .= ' AND i.id = ?'; $p[] = $id; }
        $filas = Db::todos($sqlInsumos . ' ORDER BY i.id', $p);
        $sql = 'SELECT c.insumo_id, c.fecha, c.cantidad, c.unidad, u.nombre AS usuario
            FROM compras c LEFT JOIN usuarios u ON u.id = c.registrado_por
            WHERE c.eliminado_en IS NULL AND c.id IN (SELECT MAX(id) FROM compras WHERE eliminado_en IS NULL GROUP BY insumo_id)';
        $ult = $id !== null ? Db::todos($sql . ' AND c.insumo_id = ?', [$id]) : Db::todos($sql);
        $porInsumo = [];
        foreach ($ult as $u) $porInsumo[(int) $u['insumo_id']] = $u;
        return array_map(fn($i) => self::aInsumo($i, $porInsumo[(int) $i['id']] ?? null), $filas);
    }

    private static function unInsumo(int $id, bool $incluirEliminados = false): ?array
    {
        return self::cargarInsumos($id, $incluirEliminados)[0] ?? null;
    }

    private static function filaInsumo(array $b): array
    {
        return [
            'nombre' => $b['nombre'], 'tipo' => $b['tipo'], 'unidad' => $b['unidad'], 'stock' => $b['stock'],
            'stock_referencia' => $b['stockReferencia'], 'costo' => $b['costo'], 'surtidor_id' => $b['surtidorId'],
            'tipo_bebida_id' => $b['tipoBebidaId'] ?? null, 'tamano' => ($b['tamano'] ?? '') === '' ? null : $b['tamano'],
        ];
    }

    private static function aSurtidor(array $s): array
    {
        $r = [
            'id' => (int) $s['id'], 'nombre' => $s['nombre'], 'empresa' => $s['empresa'] ?? null,
            'correo' => $s['correo'] ?? null, 'telefono' => $s['telefono'] ?? null,
        ];
        return Archivo::marcar($r, $s);
    }

    private static function surtidor(int $id, bool $incluirEliminados = false): ?array
    {
        return Db::uno('SELECT * FROM surtidores WHERE id = ?' . ($incluirEliminados ? '' : ' AND eliminado_en IS NULL'), [$id]);
    }

    private static function revisarSurtidor(?int $id): void
    {
        if ($id && Db::valor('SELECT id FROM surtidores WHERE id = ? AND eliminado_en IS NULL', [$id]) === null) throw new HttpError(400, 'El surtidor no existe');
    }

    private const COMPRAS = 'SELECT c.*, i.nombre AS insumo_nombre, s.nombre AS surtidor_nombre, u.nombre AS usuario_nombre
        FROM compras c JOIN insumos i ON i.id = c.insumo_id
        LEFT JOIN surtidores s ON s.id = c.surtidor_id
        LEFT JOIN usuarios u ON u.id = c.registrado_por';

    private static function aCompra(array $c): array
    {
        $r = [
            'id' => (int) $c['id'], 'fecha' => Fmt::iso($c['fecha']),
            'insumo' => ['id' => (int) $c['insumo_id'], 'nombre' => $c['insumo_nombre']],
            'cantidad' => Fmt::num($c['cantidad']), 'unidad' => $c['unidad'], 'costo' => Fmt::num($c['costo']),
            'surtidor' => $c['surtidor_id'] ? ['id' => (int) $c['surtidor_id'], 'nombre' => $c['surtidor_nombre']] : null,
            'registradoPor' => $c['registrado_por'] ? ['id' => (int) $c['registrado_por'], 'nombre' => $c['usuario_nombre']] : null,
        ];
        return Archivo::marcar($r, $c, true);
    }

    public static function registrar(Router $r): void
    {
        /* ---------- Insumos ---------- */
        $r->get('/api/insumos', function (Request $req) {
            Auth::rol($req, 'cocina');
            return self::cargarInsumos(null, Archivo::eliminados($req) === 'eliminados');
        });

        $r->post('/api/insumos', function (Request $req) {
            Auth::rol($req, 'cocina');
            $b = self::validarInsumo($req->body);
            self::revisarSurtidor($b['surtidorId']);
            $anterior = Db::uno('SELECT id, eliminado_en FROM insumos WHERE nombre = ? LIMIT 1', [$b['nombre']]);
            if ($anterior) {
                if (empty($anterior['eliminado_en'])) throw new HttpError(409, 'Ya existe un insumo con ese nombre');
                $id = (int) $anterior['id'];
                Db::actualizar('insumos', [...self::filaInsumo($b), 'eliminado_en' => null], 'id = ?', [$id]);
                $accion = 'Restauró';
            } else {
                $id = Db::insertar('insumos', self::filaInsumo($b));
                $accion = 'Creó';
            }
            Bitacora::registrar($req, "$accion el insumo {$b['nombre']}");
            return Respuesta::con(201, self::unInsumo($id));
        });

        $r->put('/api/insumos/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $actual = Db::uno('SELECT * FROM insumos WHERE id = ? AND eliminado_en IS NULL', [$id]);
            if (!$actual) throw new HttpError(404, 'Insumo no encontrado');
            $b = self::validarInsumo(array_replace(self::aInsumo($actual), $req->datos()));
            self::revisarSurtidor($b['surtidorId']);
            if (Db::valor('SELECT id FROM insumos WHERE nombre = ? AND id <> ? LIMIT 1', [$b['nombre'], $id]) !== null) {
                throw new HttpError(409, 'Ya existe un insumo con ese nombre');
            }
            Db::actualizar('insumos', self::filaInsumo($b), 'id = ?', [$id]);
            Bitacora::registrar($req, "Editó el insumo {$b['nombre']}");
            return self::unInsumo($id);
        });

        $r->delete('/api/insumos/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            Db::tx(function () use ($req, $id) {
                $actual = Db::uno('SELECT * FROM insumos WHERE id = ? AND eliminado_en IS NULL FOR UPDATE', [$id]);
                if (!$actual) throw new HttpError(404, 'Insumo no encontrado');
                $platos = Db::todos('SELECT DISTINCT p.id, p.nombre FROM plato_ingredientes pi JOIN platos p ON p.id = pi.plato_id
                    WHERE pi.insumo_id = ? ORDER BY p.nombre', [$id]);
                $forzar = ($req->query['forzar'] ?? '') === '1';
                if ($platos && !$forzar) {
                    $nombres = implode(', ', array_map(fn($p) => $p['nombre'], $platos));
                    throw new HttpError(409, (count($platos) > 1 ? "No se puede borrar: lo usan los platos $nombres" : "No se puede borrar: lo usa el plato $nombres"),
                        'EN_USO', array_map(fn($p) => ['platoId' => (int) $p['id'], 'plato' => $p['nombre']], $platos));
                }
                if ($platos) {
                    Db::ejecutar('DELETE FROM plato_ingredientes WHERE insumo_id = ?', [$id]);
                    foreach ($platos as $pl) Bitacora::registrar($req, "Quitó {$actual['nombre']} de la receta de {$pl['nombre']}");
                }
                Db::ejecutar('UPDATE insumos SET eliminado_en = NOW() WHERE id = ?', [$id]);
                Bitacora::registrar($req, "Eliminó el insumo {$actual['nombre']}");
            });
            return ['ok' => true];
        });

        $r->post('/api/insumos/:id/restaurar', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $ins = self::unInsumo($id, true);
            if (!$ins || empty($ins['eliminadoEn'])) throw new HttpError(404, 'Insumo no encontrado');
            Db::ejecutar('UPDATE insumos SET eliminado_en = NULL WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Restauró el insumo {$ins['nombre']}");
            return self::unInsumo($id);
        });

        /* ---------- Surtidores ---------- */
        $r->get('/api/surtidores', function (Request $req) {
            Auth::rol($req, 'cocina');
            $where = Archivo::eliminados($req) === 'eliminados' ? 'eliminado_en IS NOT NULL' : 'eliminado_en IS NULL';
            return array_map([self::class, 'aSurtidor'], Db::todos("SELECT * FROM surtidores WHERE $where ORDER BY nombre"));
        });

        $r->post('/api/surtidores', function (Request $req) {
            Auth::rol($req, 'cocina');
            $b = Z::validar(self::surtidorSchema(), $req->body);
            $anterior = Db::uno('SELECT id, eliminado_en FROM surtidores WHERE nombre = ? LIMIT 1', [$b['nombre']]);
            if ($anterior) {
                if (empty($anterior['eliminado_en'])) throw new HttpError(409, 'Ya existe un surtidor con ese nombre');
                $id = (int) $anterior['id'];
                Db::actualizar('surtidores', [...$b, 'eliminado_en' => null], 'id = ?', [$id]);
                $accion = 'Restauró';
            } else {
                $id = Db::insertar('surtidores', $b);
                $accion = 'Creó';
            }
            Bitacora::registrar($req, "$accion el surtidor {$b['nombre']}");
            return Respuesta::con(201, self::aSurtidor(self::surtidor($id)));
        });

        $r->put('/api/surtidores/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $actual = self::surtidor($id);
            if (!$actual) throw new HttpError(404, 'Surtidor no encontrado');
            $b = Z::validar(self::surtidorSchema(), array_replace(self::aSurtidor($actual), $req->datos()));
            Db::actualizar('surtidores', $b, 'id = ?', [$id]);
            Bitacora::registrar($req, "Editó el surtidor {$b['nombre']}");
            return self::aSurtidor(self::surtidor($id));
        });

        $r->delete('/api/surtidores/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $actual = self::surtidor($id);
            if (!$actual) throw new HttpError(404, 'Surtidor no encontrado');
            Db::ejecutar('UPDATE surtidores SET eliminado_en = NOW() WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Eliminó el surtidor {$actual['nombre']}");
            return ['ok' => true];
        });

        $r->post('/api/surtidores/:id/restaurar', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $actual = self::surtidor($id, true);
            if (!$actual || empty($actual['eliminado_en'])) throw new HttpError(404, 'Surtidor no encontrado');
            Db::ejecutar('UPDATE surtidores SET eliminado_en = NULL WHERE id = ?', [$id]);
            Bitacora::registrar($req, "Restauró el surtidor {$actual['nombre']}");
            return self::aSurtidor(self::surtidor($id));
        });

        /* ---------- Compras ---------- */
        $r->get('/api/compras', function (Request $req) {
            Auth::rol($req, 'cocina');
            $f = Rango::rango(Rango::validar($req->query));
            $sql = self::COMPRAS . ' WHERE 1=1' . Archivo::condicion($req, true, true, 'c.');
            $p = [];
            if ($f['desde']) { $sql .= ' AND c.fecha >= ?'; $p[] = Fmt::sql($f['desde']); }
            if ($f['hasta']) { $sql .= ' AND c.fecha < ?'; $p[] = Fmt::sql($f['hasta']); }
            return array_map([self::class, 'aCompra'], Db::todos($sql . ' ORDER BY c.id DESC LIMIT 1000', $p));
        });

        $r->post('/api/compras', function (Request $req) {
            $u = Auth::rol($req, 'cocina');
            $b = self::validarCompra($req->body);
            $id = Db::tx(function () use ($req, $b, $u) {
                self::revisarSurtidor($b['surtidorId']);
                $nuevo = false;
                if (!empty($b['insumoId'])) {
                    $ins = Db::uno('SELECT * FROM insumos WHERE id = ? AND eliminado_en IS NULL LIMIT 1 FOR UPDATE', [$b['insumoId']]);
                    if (!$ins) throw new HttpError(400, 'El insumo no existe');
                } else {
                    $n = $b['nuevoInsumo'];
                    $ins = Db::uno('SELECT * FROM insumos WHERE nombre = ? LIMIT 1 FOR UPDATE', [$n['nombre']]);
                    if ($ins && !empty($ins['eliminado_en'])) {
                        Db::ejecutar('UPDATE insumos SET eliminado_en = NULL, tipo = ?, unidad = ?, tipo_bebida_id = ?, tamano = ? WHERE id = ?',
                            [$n['tipo'], ($n['unidad'] ?? '') ?: $b['unidad'], $n['tipoBebidaId'] ?? null, ($n['tamano'] ?? '') === '' ? null : $n['tamano'], $ins['id']]);
                        $ins = Db::uno('SELECT * FROM insumos WHERE id = ?', [$ins['id']]);
                    }
                    if (!$ins) {
                        $nid = Db::insertar('insumos', [
                            'nombre' => $n['nombre'], 'tipo' => $n['tipo'], 'unidad' => ($n['unidad'] ?? '') ?: $b['unidad'],
                            'stock' => 0, 'stock_referencia' => 0,
                            'tipo_bebida_id' => $n['tipoBebidaId'] ?? null, 'tamano' => ($n['tamano'] ?? '') === '' ? null : $n['tamano'],
                        ]);
                        $ins = Db::uno('SELECT * FROM insumos WHERE id = ?', [$nid]);
                        $nuevo = true;
                    }
                }
                if (!Unidades::compatibles($b['unidad'], $ins['unidad'])) {
                    throw new HttpError(400, "Unidad incompatible: {$ins['nombre']} se mide en {$ins['unidad']}");
                }
                $suma = Unidades::cv($b['cantidad'], $b['unidad'], $ins['unidad']);
                Db::ejecutar('UPDATE insumos SET stock = ROUND(stock + ?, 3), stock_referencia = ROUND(stock_referencia + ?, 3),
                    costo = ?, surtidor_id = ? WHERE id = ?', [$suma, $suma, $b['costo'], $b['surtidorId'], $ins['id']]);
                $cid = Db::insertar('compras', [
                    'insumo_id' => $ins['id'], 'cantidad' => $b['cantidad'], 'unidad' => $b['unidad'], 'costo' => $b['costo'],
                    'surtidor_id' => $b['surtidorId'], 'registrado_por' => $u['id'],
                ]);
                $accion = ($nuevo ? 'Creó e ingresó' : 'Ingresó') . ' ' . Z::jsNum($b['cantidad']) . " {$b['unidad']} de {$ins['nombre']} ($"
                    . Z::jsNum($b['costo']) . ')';
                Bitacora::registrar($req, $accion);
                return $cid;
            });
            return Respuesta::con(201, self::aCompra(Db::uno(self::COMPRAS . ' WHERE c.id = ? LIMIT 1', [$id])));
        });

        $r->delete('/api/compras/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            Db::tx(function () use ($req, $id) {
                $c = Db::uno(self::COMPRAS . ' WHERE c.id = ? AND c.eliminado_en IS NULL LIMIT 1 FOR UPDATE', [$id]);
                if (!$c) throw new HttpError(404, 'Compra no encontrada');
                $ins = Db::uno('SELECT * FROM insumos WHERE id = ? FOR UPDATE', [$c['insumo_id']]);
                $resta = Unidades::cv($c['cantidad'], $c['unidad'], $ins['unidad']);
                Db::ejecutar('UPDATE insumos SET stock = GREATEST(0, ROUND(stock - ?, 3)),
                    stock_referencia = GREATEST(0, ROUND(stock_referencia - ?, 3)) WHERE id = ?', [$resta, $resta, $ins['id']]);
                Db::ejecutar('UPDATE compras SET eliminado_en = NOW() WHERE id = ?', [$id]);
                Bitacora::registrar($req, 'Eliminó la compra de ' . Z::jsNum(Fmt::num($c['cantidad'])) . " {$c['unidad']} de {$c['insumo_nombre']} (#$id)");
            });
            return ['ok' => true];
        });

        $r->post('/api/compras/:id/restaurar', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            Db::tx(function () use ($req, $id) {
                $c = Db::uno(self::COMPRAS . ' WHERE c.id = ? LIMIT 1 FOR UPDATE', [$id]);
                if (!$c) throw new HttpError(404, 'Compra no encontrada');
                if (empty($c['eliminado_en'])) throw new HttpError(404, 'Compra no encontrada');
                $ins = Db::uno('SELECT * FROM insumos WHERE id = ? FOR UPDATE', [$c['insumo_id']]);
                $suma = Unidades::cv($c['cantidad'], $c['unidad'], $ins['unidad']);
                Db::ejecutar('UPDATE insumos SET stock = ROUND(stock + ?, 3), stock_referencia = ROUND(stock_referencia + ?, 3) WHERE id = ?',
                    [$suma, $suma, $ins['id']]);
                Db::ejecutar('UPDATE compras SET eliminado_en = NULL WHERE id = ?', [$id]);
                Bitacora::registrar($req, "Restauró la compra de " . Z::jsNum(Fmt::num($c['cantidad'])) . " {$c['unidad']} de {$c['insumo_nombre']} (#$id)");
            });
            return self::aCompra(Db::uno(self::COMPRAS . ' WHERE c.id = ? LIMIT 1', [$id]));
        });

        // Costo invertido (suma de compras, sin anuladas ni archivadas) por categoría y en total.
        $r->get('/api/inventario/totales', function (Request $req) {
            Auth::rol($req, 'cocina');
            $por = ['insumo' => 0, 'salsa' => 0, 'bebida' => 0];
            foreach (Db::todos('SELECT i.tipo, COALESCE(SUM(c.costo), 0) AS total FROM compras c JOIN insumos i ON i.id = c.insumo_id
                WHERE c.eliminado_en IS NULL AND c.archivado_en IS NULL AND i.eliminado_en IS NULL GROUP BY i.tipo') as $f) {
                $por[$f['tipo']] = Fmt::num($f['total']) ?? 0;
            }
            return ['insumos' => $por['insumo'], 'salsas' => $por['salsa'], 'bebidas' => $por['bebida'], 'total' => Fmt::num(array_sum($por))];
        });

        // r.use(['/insumos', '/surtidores', '/compras'], requireRole('cocina')): el resto de esas rutas pide rol antes del 404.
        foreach (['get', 'post', 'put', 'patch', 'delete'] as $m) {
            $r->$m('/api/(insumos|surtidores|compras)(/.*)?', function (Request $req) {
                Auth::rol($req, 'cocina');
                throw new HttpError(404, 'Ruta no encontrada');
            });
        }
    }
}
