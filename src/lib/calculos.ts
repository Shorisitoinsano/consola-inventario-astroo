import type { CostoCalculado, LineaDesglose, Normalizado, StockCalculado } from './tipos.ts';

export interface Contexto {
  mapa: Map<string, Normalizado>;
  /** Artículos que están en un ciclo o dependen de uno: no se pueden calcular. */
  bloqueados: Set<string>;
  memoStock: Map<string, StockCalculado>;
  memoCosto: Map<string, CostoCalculado>;
}

export function crearContexto(mapa: Map<string, Normalizado>, bloqueados: Set<string>): Contexto {
  return { mapa, bloqueados, memoStock: new Map(), memoCosto: new Map() };
}

/**
 * Stock efectivo.
 * - Simple: su stock válido (inválido o ausente = 0).
 * - Kit / compuesto: mínimo entre su stock propio y cuántas unidades permiten armar los insumos
 *   (⌊stock efectivo del insumo ÷ cantidad requerida⌋, el insumo más escaso manda).
 */
export function calcularStock(id: string, ctx: Contexto): StockCalculado {
  const memo = ctx.memoStock.get(id);
  if (memo) return memo;
  const a = ctx.mapa.get(id)!;
  let r: StockCalculado;

  if (a.tipo === 'simple') {
    r = { efectivo: a.stockPropio ?? 0, armables: null, limitadoPor: null, motivos: [] };
  } else if (ctx.bloqueados.has(id)) {
    r = {
      efectivo: 0,
      armables: 0,
      limitadoPor: null,
      motivos: ['No se puede armar: forma parte de una dependencia circular o depende de una.'],
    };
  } else {
    const motivos: string[] = [];
    let armables = Infinity;
    let limitadoPor: string | null = null;
    for (const linea of a.insumos) {
      if (!linea.cantidadValida || linea.cantidad === null) continue; // línea inválida: se ignora y se avisa en las alertas
      const insumo = ctx.mapa.get(linea.id);
      let posibles: number;
      if (!insumo) {
        posibles = 0;
        motivos.push(`Falta el insumo ${linea.id}, que no existe en el inventario.`);
      } else {
        posibles = Math.floor(calcularStock(insumo.id, ctx).efectivo / linea.cantidad);
        if (posibles === 0) motivos.push(`El insumo ${insumo.id} no tiene stock suficiente (necesita ${linea.cantidad}).`);
      }
      if (posibles < armables) {
        armables = posibles;
        limitadoPor = linea.id;
      }
    }
    const propio = a.stockEstado === 'valido' ? (a.stockPropio as number) : a.stockEstado === 'ausente' ? Infinity : 0;
    if (a.stockEstado === 'invalido' && a.stockMotivo) motivos.push(a.stockMotivo);
    const efectivo = Math.min(propio, armables);
    r = {
      efectivo: Number.isFinite(efectivo) ? efectivo : 0,
      armables: Number.isFinite(armables) ? armables : null,
      limitadoPor,
      motivos,
    };
  }
  ctx.memoStock.set(id, r);
  return r;
}

/**
 * Costo.
 * - Simple: su costo unitario válido.
 * - Kit / compuesto: Σ (costo del insumo × cantidad) + costo propio.
 *   Si un insumo falta o no tiene costo válido NO se cuenta como 0: el resultado queda "parcial" y se indica cuál.
 *   Un costo parcial se propaga a los kits que contienen a ese kit.
 *   Si el kit está bloqueado por un ciclo, el costo no es calculable.
 */
export function calcularCosto(id: string, ctx: Contexto): CostoCalculado {
  const memo = ctx.memoCosto.get(id);
  if (memo) return memo;
  const a = ctx.mapa.get(id)!;
  let r: CostoCalculado;

  if (a.tipo === 'simple') {
    r = {
      valor: a.costoEstado === 'valido' ? a.costoUnitario : null,
      parcial: false,
      calculable: true,
      motivos: a.costoMotivo ? [a.costoMotivo] : [],
      desglose: [],
      costoPropio: null,
    };
  } else if (ctx.bloqueados.has(id)) {
    r = {
      valor: null,
      parcial: false,
      calculable: false,
      motivos: ['Costo no calculable: forma parte de una dependencia circular o depende de una.'],
      desglose: [],
      costoPropio: null,
    };
  } else {
    const motivos: string[] = [];
    const desglose: LineaDesglose[] = [];
    let suma = 0;
    let aportes = 0;
    let parcial = false;

    for (const linea of a.insumos) {
      const insumo = ctx.mapa.get(linea.id);
      const nombre = insumo?.nombre ?? null;
      if (!linea.cantidadValida || linea.cantidad === null) {
        parcial = true;
        motivos.push(`La cantidad de ${linea.id} es inválida (${JSON.stringify(linea.cantidadOriginal)}); esa línea no se suma.`);
        desglose.push({ id: linea.id, nombre, cantidad: null, costoUnitario: null, subtotal: null, estado: 'cantidad_invalida' });
        continue;
      }
      if (!insumo) {
        parcial = true;
        motivos.push(`Falta el insumo ${linea.id}, que no existe en el inventario.`);
        desglose.push({ id: linea.id, nombre, cantidad: linea.cantidad, costoUnitario: null, subtotal: null, estado: 'faltante' });
        continue;
      }
      const sub = calcularCosto(insumo.id, ctx);
      if (sub.valor === null) {
        parcial = true;
        motivos.push(`El insumo ${insumo.id} no tiene un costo válido.`);
        desglose.push({ id: linea.id, nombre, cantidad: linea.cantidad, costoUnitario: null, subtotal: null, estado: 'sin_costo' });
        continue;
      }
      const subtotal = sub.valor * linea.cantidad;
      suma += subtotal;
      aportes++;
      if (sub.parcial) {
        parcial = true;
        motivos.push(`El insumo ${insumo.id} tiene costo parcial.`);
      }
      desglose.push({
        id: linea.id,
        nombre,
        cantidad: linea.cantidad,
        costoUnitario: sub.valor,
        subtotal,
        estado: sub.parcial ? 'parcial' : 'ok',
      });
    }

    let costoPropio: number | null = null;
    if (a.costoPropioEstado === 'valido') {
      costoPropio = a.costoPropio;
      suma += a.costoPropio as number;
    } else if (a.costoPropioEstado === 'invalido') {
      parcial = true;
      motivos.push('El costo propio del kit es inválido y no se suma.');
    }

    const hayAlgo = aportes > 0 || costoPropio !== null;
    r = {
      valor: hayAlgo ? suma : null,
      parcial: hayAlgo && parcial,
      calculable: true,
      motivos,
      desglose,
      costoPropio,
    };
  }
  ctx.memoCosto.set(id, r);
  return r;
}
