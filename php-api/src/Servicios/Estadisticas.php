<?php
declare(strict_types=1);

namespace Alci\Servicios;

use Alci\Core\Db;
use Alci\Core\Fmt;

/** Estadísticas del panel de Promociones: promociones, combos y puntos de fidelidad. Todo se calcula en el servidor. */
final class Estadisticas
{
    private static function n(mixed $x): int|float { return Fmt::num($x ?: 0) ?? 0; }

    /**
     * Condición y parámetros del rango ?desde&hasta sobre una columna de fecha (sin rango = todo el tiempo).
     * @return array{0: string, 1: list<string>}
     */
    private static function rango(array $query, string $col): array
    {
        $f = Rango::rango(Rango::validar($query), false);
        $sql = '';
        $p = [];
        if ($f['desde']) { $sql .= " AND $col >= ?"; $p[] = Fmt::sql($f['desde']); }
        if ($f['hasta']) { $sql .= " AND $col < ?"; $p[] = Fmt::sql($f['hasta']); }
        return [$sql, $p];
    }

    /** Clave de config con el instante (hora de Bogotá) del último "Reiniciar promociones". */
    public const CLAVE_REINICIO_PROMOS = 'promos_reinicio';

    /** Instante del último reinicio de promociones y combos (texto para comparar con DATETIME), o null si nunca. */
    public static function reinicioPromos(): ?string
    {
        $v = Db::valor('SELECT valor FROM config WHERE clave = ?', [self::CLAVE_REINICIO_PROMOS]);
        $d = is_string($v) ? json_decode($v, true) : null;
        return is_string($d) && $d !== '' ? $d : null;
    }

    /** Promociones y combos vendidos, ingresos por cada uno y combo estrella (pedidos no cancelados). */
    public static function promociones(array $query): array
    {
        [$r, $pr] = self::rango($query, 'p.creado_en');
        // "Reiniciar promociones" deja el panel en cero: solo cuentan los pedidos hechos después del reinicio.
        $desde = self::reinicioPromos();
        if ($desde !== null) { $r .= ' AND p.creado_en >= ?'; $pr[] = $desde; }
        $base = "p.estado <> 'cancelado'$r";

        $tot = Db::uno("SELECT COUNT(*) AS pedidos, COALESCE(SUM(p.total),0) AS ventas,
            COALESCE(SUM(CASE WHEN p.promocion_id IS NOT NULL OR p.promocion_nombre IS NOT NULL THEN 1 ELSE 0 END),0) AS con_promo,
            COALESCE(SUM(CASE WHEN p.promocion_id IS NOT NULL OR p.promocion_nombre IS NOT NULL THEN p.descuento_promo ELSE 0 END),0) AS descuento,
            COALESCE(SUM(CASE WHEN p.promocion_id IS NOT NULL OR p.promocion_nombre IS NOT NULL THEN p.total ELSE 0 END),0) AS ingresos_promo
            FROM pedidos p WHERE $base", $pr);
        $conPromo = (int) $tot['con_promo'];
        $sinPromo = (int) $tot['pedidos'] - $conPromo;
        $ventas = self::n($tot['ventas']);

        $porPromo = Db::todos("SELECT p.promocion_id, MAX(p.promocion_nombre) AS nombre, COUNT(*) AS pedidos,
            SUM(p.descuento_promo) AS descuento, SUM(p.total) AS ingresos
            FROM pedidos p WHERE $base AND (p.promocion_id IS NOT NULL OR p.promocion_nombre IS NOT NULL)
            GROUP BY p.promocion_id, p.promocion_nombre ORDER BY pedidos DESC, ingresos DESC", $pr);

        $porCombo = Db::todos("SELECT i.combo_id, MAX(i.nombre) AS nombre, SUM(i.cantidad) AS unidades, COUNT(DISTINCT p.id) AS pedidos,
            SUM(i.precio_unitario * i.cantidad) AS ingresos
            FROM pedido_items i JOIN pedidos p ON p.id = i.pedido_id
            WHERE (i.combo_id IS NOT NULL OR EXISTS (SELECT 1 FROM pedido_item_combo c WHERE c.item_id = i.id)) AND $base
            GROUP BY i.combo_id, CASE WHEN i.combo_id IS NULL THEN i.nombre END ORDER BY unidades DESC, ingresos DESC, nombre ASC", $pr);

        $combos = array_map(function ($f) {
            // Un combo borrado deja sus ventas con el nombre copiado en el pedido; sin combo_id ya no hay ficha que consultar.
            $c = $f['combo_id'] !== null ? Combos::uno((int) $f['combo_id']) : null;
            return [
                'comboId' => $f['combo_id'] !== null ? (int) $f['combo_id'] : null, 'nombre' => $c['nombre'] ?? $f['nombre'], 'unidades' => (int) $f['unidades'],
                'pedidos' => (int) $f['pedidos'], 'ingresos' => self::n($f['ingresos']),
                'mediaUrl' => $c['mediaUrl'] ?? null, 'mediaTipo' => $c['mediaTipo'] ?? null, 'eliminado' => $c === null,
            ];
        }, $porCombo);
        $unidades = array_sum(array_column($combos, 'unidades'));
        $ingresosCombos = Fmt::num(array_sum(array_column($combos, 'ingresos')));

        $ticket = fn($total, int $n) => $n > 0 ? Fmt::num(round(self::n($total) / $n)) : 0;
        return [
            'promociones' => [
                'pedidos' => $conPromo, 'descuentoTotal' => self::n($tot['descuento']), 'ingresos' => self::n($tot['ingresos_promo']),
                'porcentajePedidos' => (int) $tot['pedidos'] > 0 ? round($conPromo * 100 / (int) $tot['pedidos'], 1) : 0,
                'ticketPromedioConPromo' => $ticket($tot['ingresos_promo'], $conPromo),
                'ticketPromedioSinPromo' => $ticket($ventas - self::n($tot['ingresos_promo']), $sinPromo),
                'porPromocion' => array_map(fn($f) => [
                    'promocionId' => $f['promocion_id'] !== null ? (int) $f['promocion_id'] : null, 'nombre' => $f['nombre'],
                    'pedidos' => (int) $f['pedidos'], 'descuento' => self::n($f['descuento']), 'ingresos' => self::n($f['ingresos']),
                ], $porPromo),
            ],
            'combos' => [
                'unidades' => $unidades, 'ingresos' => $ingresosCombos,
                'porcentajeVentas' => $ventas > 0 ? round($ingresosCombos * 100 / $ventas, 1) : 0,
                'estrella' => $combos[0] ?? null,
                'porCombo' => $combos,
            ],
            'pedidos' => (int) $tot['pedidos'], 'ventas' => $ventas,
        ];
    }

    /** Puntos emitidos, canjeados, clientes activos, mejores clientes y últimos movimientos. */
    public static function puntos(array $query): array
    {
        [$r, $pr] = self::rango($query, 'm.creado_en');
        $mov = Db::todos("SELECT m.tipo, COALESCE(SUM(m.puntos),0) AS puntos, COUNT(*) AS n FROM puntos_movimientos m WHERE 1=1$r GROUP BY m.tipo", $pr);
        $por = [];
        foreach ($mov as $f) $por[$f['tipo']] = ['puntos' => (int) $f['puntos'], 'n' => (int) $f['n']];
        $suma = fn(string $t) => $por[$t]['puntos'] ?? 0;
        $ganados = $suma('ganado');
        $canjeados = -$suma('canjeado');
        $devueltos = $suma('devuelto');
        $revertidos = -$suma('revertido');

        $cli = Db::uno('SELECT COUNT(*) AS total, COALESCE(SUM(saldo),0) AS saldo, COALESCE(SUM(CASE WHEN saldo > 0 THEN 1 ELSE 0 END),0) AS con_saldo FROM puntos_clientes');
        // activos: con algún movimiento en el rango (por defecto, los últimos 30 días)
        if (isset($query['desde']) || isset($query['hasta'])) { $ra = $r; $pa = $pr; $dias = null; }
        else { $ra = ' AND m.creado_en >= ?'; $pa = [Fmt::sql(Horario::ahora()->modify('-30 days'))]; $dias = 30; }
        $activos = (int) Db::valor("SELECT COUNT(DISTINCT m.celular) FROM puntos_movimientos m WHERE 1=1$ra", $pa);

        $top = Db::todos("SELECT c.celular, c.nombre, c.saldo,
            COALESCE(SUM(CASE WHEN m.tipo = 'ganado' THEN m.puntos ELSE 0 END),0) AS ganados,
            COALESCE(-SUM(CASE WHEN m.tipo = 'canjeado' THEN m.puntos ELSE 0 END),0) AS canjeados
            FROM puntos_clientes c LEFT JOIN puntos_movimientos m ON m.celular = c.celular$r
            GROUP BY c.celular, c.nombre, c.saldo ORDER BY ganados DESC, c.saldo DESC, c.celular LIMIT 10", $pr);
        $recientes = Db::todos("SELECT m.id, m.celular, m.pedido_id, m.tipo, m.puntos, m.creado_en, c.nombre
            FROM puntos_movimientos m LEFT JOIN puntos_clientes c ON c.celular = m.celular WHERE 1=1$r ORDER BY m.id DESC LIMIT 50", $pr);

        return [
            'activo' => Puntos::ajustes()['activo'],
            'emitidos' => $ganados, 'canjeados' => $canjeados, 'devueltos' => $devueltos, 'revertidos' => $revertidos,
            'emitidosNetos' => $ganados - $revertidos, 'canjesNetos' => $canjeados - $devueltos,
            'movimientos' => array_sum(array_column($por, 'n')),
            'clientes' => (int) $cli['total'], 'clientesConSaldo' => (int) $cli['con_saldo'], 'saldoTotal' => (int) $cli['saldo'],
            'clientesActivos' => $activos, 'diasActivos' => $dias,
            'top' => array_map(fn($f) => [
                'celular' => $f['celular'], 'nombre' => $f['nombre'], 'saldo' => (int) $f['saldo'],
                'ganados' => (int) $f['ganados'], 'canjeados' => (int) $f['canjeados'],
            ], $top),
            'recientes' => array_map(fn($f) => [
                'id' => (int) $f['id'], 'celular' => $f['celular'], 'nombre' => $f['nombre'],
                'pedidoId' => $f['pedido_id'] !== null ? (int) $f['pedido_id'] : null,
                'tipo' => $f['tipo'], 'puntos' => (int) $f['puntos'], 'creadoEn' => Fmt::iso($f['creado_en']),
            ], $recientes),
        ];
    }
}
