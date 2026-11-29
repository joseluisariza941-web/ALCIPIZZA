<?php
declare(strict_types=1);

namespace Alci\Servicios;

use Alci\Core\Db;

/**
 * Conversión de unidades. Básicas: masa (g, kg, lb), volumen (ml, L) y und. A esas se suman las medidas
 * personalizadas de la tabla unidades_medida (familia + factor a la base de la familia).
 * Solo se convierte dentro de la misma familia.
 */
final class Unidades
{
    /** Factor a la unidad base de su grupo (g o ml). */
    public const F = ['g' => 1, 'kg' => 1000, 'lb' => 453.592, 'ml' => 1, 'L' => 1000, 'und' => 1];
    public const GRUPO = ['g' => 'masa', 'kg' => 'masa', 'lb' => 'masa', 'ml' => 'volumen', 'L' => 'volumen', 'und' => 'und'];
    public const LISTA = ['und', 'g', 'kg', 'lb', 'L', 'ml'];
    public const NOMBRES = ['und' => 'und', 'g' => 'g', 'kg' => 'kg', 'lb' => 'lb', 'L' => 'Litros', 'ml' => 'ml'];

    /** @var array<string,array{id:int,codigo:string,nombre:string,familia:string,factor:float,eliminado_en:?string}>|null */
    private static ?array $propias = null;

    /** Medidas personalizadas por código (incluye archivadas: los datos viejos siguen convirtiéndose). */
    public static function propias(): array
    {
        if (self::$propias === null) {
            self::$propias = [];
            try {
                foreach (Db::todos('SELECT id, codigo, nombre, familia, factor, eliminado_en FROM unidades_medida') as $u) {
                    $u['id'] = (int) $u['id'];
                    $u['factor'] = (float) $u['factor'];
                    self::$propias[$u['codigo']] = $u;
                }
            } catch (\Throwable) {
                // Sin la tabla (migración pendiente): solo las básicas.
            }
        }
        return self::$propias;
    }

    /** Olvida lo cargado (tras crear, archivar o restaurar una medida). */
    public static function olvidar(): void { self::$propias = null; }

    /** Todos los códigos válidos: básicas + personalizadas (activas o archivadas). */
    public static function codigos(): array { return [...self::LISTA, ...array_keys(self::propias())]; }

    public static function grupo(?string $u): ?string
    {
        if ($u === null || $u === '') return null;
        return self::GRUPO[$u] ?? (self::propias()[$u]['familia'] ?? null);
    }

    public static function factor(?string $u): ?float
    {
        if ($u === null || $u === '') return null;
        if (isset(self::F[$u])) return (float) self::F[$u];
        return self::propias()[$u]['factor'] ?? null;
    }

    /** Convierte q de la unidad a a la b. Sin unidad, desconocidas o de otra familia: no convierte. */
    public static function cv(mixed $q, ?string $a, ?string $b): float
    {
        $q = (float) $q;
        if (!$a || !$b || $a === $b) return $q;
        $ga = self::grupo($a);
        if ($ga === null || $ga !== self::grupo($b)) return $q;
        return ($q * self::factor($a)) / self::factor($b);
    }

    /** Esquema de validación de una unidad: básica o personalizada. */
    public static function esquema(): \Closure
    {
        return function (mixed $v, array $path, array &$is) {
            $validas = self::codigos();
            if (!is_string($v) || !in_array($v, $validas, true)) {
                Esquema::issue($is, 'Unidad no válida (' . implode(', ', $validas) . ')', $path);
            }
            return $v;
        };
    }

    /** ¿Se puede pasar de a a b? (misma familia). */
    public static function compatibles(?string $a, ?string $b): bool
    {
        $g = self::grupo($a);
        return $g !== null && $g === self::grupo($b);
    }
}
