<?php
declare(strict_types=1);

namespace Alci\Rutas;

use Alci\Core\{Auth, Db, HttpError, Request, Respuesta, Router};
use Alci\Servicios\{Archivo, Bitacora, Esquema as Z, Unidades};

/** Medidas personalizadas (rol cocina): se suman a und, g, kg, lb, L y ml; se archivan, nunca se borran. */
final class UnidadesMedida
{
    private static function schema(): \Closure
    {
        return Z::objeto([
            'codigo' => Z::texto(trim: true, min: [1, 'Escribe la abreviatura'], max: [10, 'La abreviatura admite hasta 10 caracteres']),
            'nombre' => Z::texto(trim: true, min: [1, 'Escribe el nombre de la medida'], max: [60, null]),
            'familia' => Z::texto(trim: true, min: [1, 'Elige la familia de la medida'], max: [30, null]),
            'factor' => Z::porDefecto(Z::numero('Escribe el factor', positivo: 'El factor debe ser mayor que 0',
                max: [1_000_000_000, 'El factor es demasiado grande']), 1),
        ], estricto: true);
    }

    private static function aBasica(string $c): array
    {
        $g = Unidades::GRUPO[$c];
        return ['id' => null, 'codigo' => $c, 'nombre' => Unidades::NOMBRES[$c], 'familia' => $g, 'factor' => Unidades::F[$c], 'base' => true];
    }

    private static function aUnidad(array $u): array
    {
        return Archivo::marcar([
            'id' => (int) $u['id'], 'codigo' => $u['codigo'], 'nombre' => $u['nombre'], 'familia' => $u['familia'],
            'factor' => (float) $u['factor'], 'base' => false,
        ], $u);
    }

    private static function fila(int $id): ?array
    {
        return Db::uno('SELECT * FROM unidades_medida WHERE id = ?', [$id]);
    }

    public static function registrar(Router $r): void
    {
        // Lista para los selectores: las básicas y las personalizadas activas. Con ?eliminados=1, solo las archivadas.
        $r->get('/api/unidades', function (Request $req) {
            Auth::rol($req, 'cocina', 'dev');
            if (Archivo::eliminados($req) === 'eliminados') {
                return array_map([self::class, 'aUnidad'], Db::todos('SELECT * FROM unidades_medida WHERE eliminado_en IS NOT NULL ORDER BY nombre'));
            }
            return [
                ...array_map([self::class, 'aBasica'], Unidades::LISTA),
                ...array_map([self::class, 'aUnidad'], Db::todos('SELECT * FROM unidades_medida WHERE eliminado_en IS NULL ORDER BY nombre')),
            ];
        });

        $r->post('/api/unidades', function (Request $req) {
            Auth::rol($req, 'cocina');
            $b = Z::validar(self::schema(), $req->body);
            if (!preg_match('/^[\p{L}\p{N}.\/%°-]+$/u', $b['codigo'])) {
                throw new HttpError(400, 'La abreviatura solo admite letras, números y . / % - °', 'VALIDACION',
                    [['path' => ['codigo'], 'message' => 'La abreviatura solo admite letras, números y . / % - °']]);
            }
            foreach (Unidades::LISTA as $base) {
                if (mb_strtolower($base) === mb_strtolower($b['codigo'])) throw new HttpError(409, "«{$b['codigo']}» ya es una medida básica");
            }
            $familia = mb_strtolower($b['familia']);
            if (in_array($familia, ['unidad', 'unidades', 'conteo', 'cantidad'], true)) $familia = 'und';
            $b['familia'] = $familia;
            Unidades::olvidar();
            $anterior = Db::uno('SELECT id, eliminado_en FROM unidades_medida WHERE codigo = ? LIMIT 1', [$b['codigo']]);
            if ($anterior) {
                if (empty($anterior['eliminado_en'])) throw new HttpError(409, 'Ya existe una medida con esa abreviatura');
                throw new HttpError(409, 'Esa medida está archivada: restáurala desde "Ver archivadas"');
            }
            $id = Db::insertar('unidades_medida', $b);
            Unidades::olvidar();
            Bitacora::registrar($req, "Creó la medida {$b['nombre']} ({$b['codigo']}, familia {$b['familia']}, factor {$b['factor']})");
            return Respuesta::con(201, self::aUnidad(self::fila($id)));
        });

        $r->delete('/api/unidades/:id', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $u = self::fila($id);
            if (!$u || !empty($u['eliminado_en'])) throw new HttpError(404, 'Medida no encontrada');
            Db::ejecutar('UPDATE unidades_medida SET eliminado_en = NOW() WHERE id = ?', [$id]);
            Unidades::olvidar();
            Bitacora::registrar($req, "Archivó la medida {$u['nombre']} ({$u['codigo']})");
            return ['ok' => true];
        });

        $r->post('/api/unidades/:id/restaurar', function (Request $req, array $p) {
            Auth::rol($req, 'cocina');
            $id = Z::idUrl($p);
            $u = self::fila($id);
            if (!$u || empty($u['eliminado_en'])) throw new HttpError(404, 'Medida no encontrada');
            Db::ejecutar('UPDATE unidades_medida SET eliminado_en = NULL WHERE id = ?', [$id]);
            Unidades::olvidar();
            Bitacora::registrar($req, "Restauró la medida {$u['nombre']} ({$u['codigo']})");
            return self::aUnidad(self::fila($id));
        });
    }
}
