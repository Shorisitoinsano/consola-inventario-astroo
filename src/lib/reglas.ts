import type { Estado, LineaInsumo, Normalizado, TipoArticulo } from './tipos.ts';

/** Costo unitario mayor a este valor (CLP) se marca como "costo extremo". */
export const UMBRAL_COSTO_EXTREMO = 1_000_000;
/** Si el artículo no trae stock mínimo se asume 6, así la alerta "bajo mínimo" cubre de 1 a 5 unidades. */
export const STOCK_MINIMO_POR_DEFECTO = 6;

const ESTADOS: Estado[] = ['disponible', 'bajo_minimo', 'agotado', 'no_disponible'];
const TIPOS: TipoArticulo[] = ['simple', 'kit', 'compuesto'];

type Crudo = Record<string, unknown>;

const esObjeto = (v: unknown): v is Crudo => typeof v === 'object' && v !== null && !Array.isArray(v);
const textoONulo = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
const vacio = (v: unknown) => v === undefined || v === null;
const listaDeTextos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

/** Regla de stock: entero mayor o igual a 0. Cualquier otra cosa es inválida. */
function evaluarStock(v: unknown): { estado: 'valido' | 'invalido' | 'ausente'; valor: number | null; motivo: string | null } {
  if (vacio(v)) return { estado: 'ausente', valor: null, motivo: 'No tiene stock cargado.' };
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return { estado: 'valido', valor: v, motivo: null };
  if (typeof v === 'number' && Number.isInteger(v)) {
    return { estado: 'invalido', valor: null, motivo: `Stock negativo (${v}). Se considera sin reposición.` };
  }
  return { estado: 'invalido', valor: null, motivo: `Stock inválido (${JSON.stringify(v)}). Se considera sin reposición.` };
}

/** Regla de costo: número finito mayor o igual a 0. Vacío es "ausente"; lo demás, inválido. */
function evaluarCosto(v: unknown): { estado: 'valido' | 'invalido' | 'ausente'; valor: number | null; motivo: string | null } {
  if (vacio(v)) return { estado: 'ausente', valor: null, motivo: 'No tiene costo cargado.' };
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return { estado: 'valido', valor: v, motivo: null };
  return { estado: 'invalido', valor: null, motivo: `Costo inválido (${JSON.stringify(v)}).` };
}

function normalizarInsumos(v: unknown): LineaInsumo[] {
  if (!Array.isArray(v)) return [];
  const lineas: LineaInsumo[] = [];
  for (const item of v) {
    if (!esObjeto(item) || typeof item.id !== 'string' || item.id.trim() === '') continue;
    const c = item.cantidad;
    const valida = typeof c === 'number' && Number.isInteger(c) && c > 0;
    lineas.push({ id: item.id.trim(), cantidad: valida ? c : null, cantidadValida: valida, cantidadOriginal: c });
  }
  return lineas;
}

export function normalizarArticulo(raw: Crudo): Normalizado {
  const id = textoONulo(raw.id) ?? 'SIN-ID';
  const insumos = normalizarInsumos(raw.insumos);
  const faltantes: string[] = [];

  const descripcion = textoONulo(raw.descripcion);
  const categoria = textoONulo(raw.categoria);
  if (!descripcion) faltantes.push('descripción');
  if (!categoria) faltantes.push('categoría');

  let tipo: TipoArticulo;
  let tipoInferido = false;
  if (typeof raw.tipo === 'string' && (TIPOS as string[]).includes(raw.tipo)) {
    tipo = raw.tipo as TipoArticulo;
  } else {
    tipo = insumos.length > 0 ? 'compuesto' : 'simple';
    tipoInferido = true;
    faltantes.push('tipo');
  }

  const stock = evaluarStock(raw.stock);
  const costo = evaluarCosto(raw.costo);
  const costoPropio = evaluarCosto(raw.costo_propio);

  let stockMinimo = STOCK_MINIMO_POR_DEFECTO;
  let minimoPorDefecto = true;
  if (typeof raw.stock_minimo === 'number' && Number.isInteger(raw.stock_minimo) && raw.stock_minimo >= 0) {
    stockMinimo = raw.stock_minimo;
    minimoPorDefecto = false;
  } else {
    faltantes.push('stock mínimo');
  }

  const declarado = typeof raw.estado_declarado === 'string' && (ESTADOS as string[]).includes(raw.estado_declarado)
    ? (raw.estado_declarado as Estado)
    : null;

  return {
    id,
    nombre: textoONulo(raw.nombre) ?? '(sin nombre)',
    descripcion,
    categoria,
    tipo,
    tipoInferido,
    stockPropio: stock.valor,
    stockEstado: stock.estado,
    stockMotivo: stock.motivo,
    stockMinimo,
    minimoPorDefecto,
    costoUnitario: costo.valor,
    costoEstado: costo.estado,
    costoMotivo: costo.motivo,
    costoPropio: costoPropio.valor,
    costoPropioEstado: costoPropio.estado,
    insumos,
    dependencias: listaDeTextos(raw.dependencias),
    compatibles: listaDeTextos(raw.compatibles),
    estadoDeclarado: declarado,
    camposFaltantes: faltantes,
  };
}

/** Regla de estado a partir de un stock ya resuelto (efectivo). Prioridad: no disponible > agotado > bajo mínimo > disponible. */
export function estadoDesdeStock(efectivo: number, stockInvalido: boolean, minimo: number): Estado {
  if (stockInvalido) return 'no_disponible';
  if (efectivo <= 0) return 'agotado';
  if (efectivo < minimo) return 'bajo_minimo';
  return 'disponible';
}
