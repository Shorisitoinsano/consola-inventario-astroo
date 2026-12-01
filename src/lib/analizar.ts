import { calcularCosto, calcularStock, crearContexto } from './calculos.ts';
import { construirGrafo, dependientes, detectarCiclos } from './grafo.ts';
import { estadoDesdeStock, normalizarArticulo, UMBRAL_COSTO_EXTREMO } from './reglas.ts';
import type {
  Alerta,
  AlertaGlobal,
  Analisis,
  ArticuloAnalizado,
  Causa,
  Estado,
  Indicadores,
  InsumoResuelto,
  Normalizado,
  RelacionResuelta,
} from './tipos.ts';

type Crudo = Record<string, unknown>;
const esObjeto = (v: unknown): v is Crudo => typeof v === 'object' && v !== null && !Array.isArray(v);

const NOMBRE_ESTADO: Record<Estado, string> = {
  disponible: 'Disponible',
  bajo_minimo: 'Bajo mínimo',
  agotado: 'Agotado',
  no_disponible: 'No disponible',
};

function alerta(
  codigo: Alerta['codigo'],
  severidad: number,
  grupo: Alerta['grupo'],
  nivel: Alerta['nivel'],
  titulo: string,
  detalle: string,
  relacionados: string[] = [],
): Alerta {
  return { codigo, severidad, grupo, nivel, titulo, detalle, relacionados };
}

const fmt = (n: number) => n.toLocaleString('es-CL');
const clp = (n: number) => `$${fmt(n)}`;

/** Punto de entrada: recibe la respuesta tipo API y devuelve todo el análisis ya calculado. */
export function analizarInventario(respuesta: unknown): Analisis {
  const resp: Crudo = esObjeto(respuesta) ? respuesta : {};
  const crudos = (Array.isArray(resp.data) ? resp.data : []).filter(esObjeto);

  // 1. Normalizar y descartar IDs duplicados (se usa el primero).
  const mapa = new Map<string, Normalizado>();
  const orden: string[] = [];
  const duplicados: { id: string; posicion: number }[] = [];
  crudos.forEach((raw, i) => {
    const n = normalizarArticulo(raw);
    if (mapa.has(n.id)) {
      duplicados.push({ id: n.id, posicion: i + 1 });
      return;
    }
    mapa.set(n.id, n);
    orden.push(n.id);
  });
  const idsDuplicados = new Set(duplicados.map((d) => d.id));

  // 2. Grafo, ciclos y artículos bloqueados por ciclos.
  const grafo = construirGrafo(mapa);
  const ciclos = detectarCiclos(grafo, orden);
  const cicloDe = new Map<string, number>();
  const conexionCiclo = new Map<string, Set<string>>(); // id -> nodos de ciclo a los que está conectado
  const bloqueados = new Set<string>();
  ciclos.forEach((c, i) => {
    for (const n of c.nodos) {
      cicloDe.set(n, i);
      bloqueados.add(n);
      for (const dep of dependientes(grafo, n)) {
        bloqueados.add(dep);
        if (!conexionCiclo.has(dep)) conexionCiclo.set(dep, new Set());
        conexionCiclo.get(dep)!.add(n);
      }
    }
  });

  // 3. Stock, costo y estado de cada artículo.
  const ctx = crearContexto(mapa, bloqueados);
  const estados = new Map<string, Estado>();
  for (const id of orden) {
    const a = mapa.get(id)!;
    const stock = calcularStock(id, ctx);
    const invalido = a.tipo === 'simple' ? a.stockEstado !== 'valido' : a.stockEstado === 'invalido';
    estados.set(id, estadoDesdeStock(stock.efectivo, invalido, a.stockMinimo));
  }

  // 4. Causas reales de afectación y propagación transitiva.
  const causas = new Map<string, Causa['motivo']>();
  for (const id of orden) {
    const a = mapa.get(id)!;
    const estado = estados.get(id)!;
    if (cicloDe.has(id)) causas.set(id, 'ciclo');
    else if (estado === 'agotado' || estado === 'no_disponible') {
      const propia =
        a.tipo === 'simple' ||
        a.stockEstado === 'invalido' ||
        (a.stockEstado === 'valido' && a.stockPropio === 0);
      if (propia) causas.set(id, estado);
    }
  }
  const afectaA = new Map<string, string[]>();
  for (const id of orden) afectaA.set(id, dependientes(grafo, id));

  const afectadoPor = new Map<string, Causa[]>();
  const agregarCausa = (x: string, c: Causa) => {
    const lista = afectadoPor.get(x) ?? [];
    if (!lista.some((k) => k.id === c.id && k.motivo === c.motivo)) lista.push(c);
    afectadoPor.set(x, lista);
  };
  for (const [causaId, motivo] of causas) {
    for (const x of afectaA.get(causaId)!) {
      if (motivo === 'ciclo' && cicloDe.get(x) === cicloDe.get(causaId)) continue; // mismo ciclo: ya se informa como ciclo
      agregarCausa(x, { id: causaId, motivo });
    }
  }
  for (const [y, refs] of grafo.faltantes) {
    for (const ref of refs) {
      for (const x of [y, ...afectaA.get(y)!]) agregarCausa(x, { id: ref, motivo: 'inexistente' });
    }
  }

  // 5. Relación inversa: en qué kits se usa cada artículo.
  const incluidoEn = new Map<string, string[]>();
  for (const a of mapa.values()) {
    for (const l of a.insumos) {
      if (!mapa.has(l.id)) continue;
      const lista = incluidoEn.get(l.id) ?? [];
      if (!lista.includes(a.id)) lista.push(a.id);
      incluidoEn.set(l.id, lista);
    }
  }

  const rel = (id: string): RelacionResuelta => {
    const x = mapa.get(id);
    return { id, existe: !!x, nombre: x?.nombre ?? null, estado: x ? estados.get(id)! : null };
  };

  // 6. Armar el resultado por artículo, con sus alertas.
  const articulos: ArticuloAnalizado[] = orden.map((id) => {
    const a = mapa.get(id)!;
    const stock = calcularStock(id, ctx);
    const costo = calcularCosto(id, ctx);
    const estado = estados.get(id)!;
    const ruta = cicloDe.has(id) ? ciclos[cicloDe.get(id)!].ruta : null;
    const faltantes = grafo.faltantes.get(id) ?? [];
    const causasDe = (afectadoPor.get(id) ?? []).sort((p, q) => p.id.localeCompare(q.id));
    const stockInvalido = a.tipo === 'simple' ? a.stockEstado !== 'valido' : a.stockEstado === 'invalido';
    const alertas: Alerta[] = [];

    // Ciclos
    if (cicloDe.has(id)) {
      alertas.push(
        alerta('ciclo', 1, 'datos', 'critica', 'Dependencia circular', `Ruta: ${ruta!.join(' → ')}. El costo y el stock de los kits implicados no se pueden calcular.`, [
          ...new Set(ruta!),
        ].filter((x) => x !== id)),
      );
    } else if (conexionCiclo.has(id)) {
      const nodos = [...conexionCiclo.get(id)!];
      alertas.push(
        alerta('ciclo', 1, 'datos', 'critica', 'Depende de una dependencia circular', `Usa artículos que forman un ciclo: ${nodos.join(', ')}. No se puede calcular su costo ni su stock.`, nodos),
      );
    }

    // Datos inválidos
    const invalidos: string[] = [];
    if (a.stockEstado === 'invalido' && a.stockMotivo) invalidos.push(a.stockMotivo);
    if (a.costoEstado === 'invalido' && a.costoMotivo) invalidos.push(a.costoMotivo);
    if (a.costoPropioEstado === 'invalido') invalidos.push('El costo propio del kit es inválido.');
    const lineasInvalidas = a.insumos.filter((l) => !l.cantidadValida);
    for (const l of lineasInvalidas) invalidos.push(`Cantidad inválida (${JSON.stringify(l.cantidadOriginal)}) para el insumo ${l.id}.`);
    if (invalidos.length > 0) {
      alertas.push(alerta('dato_invalido', 2, 'datos', 'critica', 'Dato inválido', invalidos.join(' '), lineasInvalidas.map((l) => l.id)));
    }

    // Dependencias faltantes
    if (faltantes.length > 0) {
      alertas.push(
        alerta('dependencia_faltante', 3, 'datos', 'critica', 'Dependencia faltante', `No existen en el inventario: ${faltantes.join(', ')}.`, faltantes),
      );
    }

    // Disponibilidad
    if (estado === 'agotado' || estado === 'no_disponible') {
      const detalle =
        estado === 'no_disponible'
          ? (a.stockMotivo ?? 'No tiene un stock válido.')
          : stock.motivos[0] ?? (a.tipo === 'simple' ? 'No quedan unidades en stock.' : 'No hay unidades armadas ni armables.');
      alertas.push(alerta('sin_disponibilidad', 4, 'stock', 'critica', estado === 'agotado' ? 'Agotado' : 'No disponible', detalle));
    } else if (estado === 'bajo_minimo') {
      alertas.push(
        alerta('bajo_minimo', 5, 'stock', 'advertencia', 'Stock bajo el mínimo', `Quedan ${stock.efectivo} unidades y el mínimo es ${a.stockMinimo}${a.minimoPorDefecto ? ' (valor por defecto)' : ''}.`),
      );
    }

    // Costos
    const costoExtremo = a.tipo === 'simple' && a.costoEstado === 'valido' && (a.costoUnitario as number) > UMBRAL_COSTO_EXTREMO;
    if (costoExtremo) {
      alertas.push(alerta('costo_extremo', 6, 'datos', 'advertencia', 'Costo extremo', `El costo unitario ${clp(a.costoUnitario as number)} supera el umbral de ${clp(UMBRAL_COSTO_EXTREMO)}. Revisá que no sea un error de carga.`));
    }
    if (a.tipo !== 'simple' && costo.parcial) {
      alertas.push(alerta('costo_parcial', 7, 'datos', 'advertencia', 'Costo parcial', `${costo.motivos.join(' ')} El valor mostrado no incluye lo que falta.`));
    }

    // Inconsistencias menores
    if (idsDuplicados.has(id)) {
      alertas.push(alerta('id_duplicado', 8, 'datos', 'advertencia', 'ID duplicado', 'Existe otro registro con este mismo ID. Se usa el primero y se ignora el resto.'));
    }
    if (a.estadoDeclarado && a.estadoDeclarado !== estado) {
      alertas.push(
        alerta('estado_inconsistente', 8, 'datos', 'advertencia', 'Estado declarado no coincide', `El registro dice "${NOMBRE_ESTADO[a.estadoDeclarado]}" pero según las reglas está "${NOMBRE_ESTADO[estado]}".`),
      );
    }
    if (a.tipo === 'simple' && a.costoEstado === 'ausente') {
      alertas.push(alerta('registro_incompleto', 8, 'datos', 'advertencia', 'Sin costo', 'No tiene costo cargado; no se incluye en el valor del inventario.'));
    }
    if (a.tipo === 'simple' && a.stockEstado === 'ausente') {
      alertas.push(alerta('registro_incompleto', 8, 'datos', 'advertencia', 'Sin stock', 'No tiene stock cargado; se considera no disponible.'));
    }
    if (a.tipo === 'simple' && a.costoEstado === 'valido' && a.costoUnitario === 0) {
      alertas.push(alerta('registro_incompleto', 8, 'datos', 'info', 'Costo en cero', 'El costo está en $0. Confirmá que sea correcto.'));
    }
    if (a.camposFaltantes.length > 0) {
      alertas.push(alerta('registro_incompleto', 9, 'datos', 'info', 'Datos opcionales sin cargar', `Falta: ${a.camposFaltantes.join(', ')}.${a.minimoPorDefecto ? ` Se asume stock mínimo ${a.stockMinimo}.` : ''}`));
    }
    const compatFaltantes = a.compatibles.filter((c) => !mapa.has(c));
    if (compatFaltantes.length > 0) {
      alertas.push(
        alerta('compatibilidad_inexistente', 9, 'datos', 'info', 'Compatibilidad con ID inexistente', `Declara compatibilidad con artículos que no existen: ${compatFaltantes.join(', ')}.`, compatFaltantes),
      );
    }

    const insumos: InsumoResuelto[] = a.insumos.map((l) => ({
      ...rel(l.id),
      cantidad: l.cantidad,
      cantidadValida: l.cantidadValida,
    }));

    const valorEnStock =
      a.tipo === 'simple' && a.costoEstado === 'valido' && a.stockEstado === 'valido'
        ? (a.costoUnitario as number) * (a.stockPropio as number)
        : null;

    const partes: string[] = [];
    if (estado === 'disponible') partes.push(`Hay ${stock.efectivo} unidades disponibles, por encima del mínimo (${a.stockMinimo}).`);
    else if (estado === 'bajo_minimo') partes.push(`Quedan solo ${stock.efectivo} unidades y el mínimo recomendado es ${a.stockMinimo}. Conviene reponer pronto.`);
    else if (estado === 'agotado') partes.push(a.tipo === 'simple' ? 'No quedan unidades en stock.' : `Hoy no se puede ofrecer: ${stock.motivos[0] ?? 'no tiene unidades disponibles.'}`);
    else partes.push(`${a.stockMotivo ?? 'Su stock no es válido.'} Se considera que no llegará más stock.`);
    if (ruta) partes.push(`Tiene una dependencia circular (${ruta.join(' → ')}): hay que corregir los datos.`);
    if (causasDe.length > 0) {
      partes.push(
        `Está afectado por: ${causasDe.map((c) => `${c.id} (${c.motivo === 'inexistente' ? 'no existe' : c.motivo === 'ciclo' ? 'ciclo' : NOMBRE_ESTADO[c.motivo].toLowerCase()})`).join(', ')}.`,
      );
    }

    return {
      id,
      nombre: a.nombre,
      descripcion: a.descripcion,
      categoria: a.categoria,
      tipo: a.tipo,
      stock: {
        propio: a.stockPropio,
        invalido: stockInvalido,
        motivoInvalido: stockInvalido ? a.stockMotivo : null,
        efectivo: stock.efectivo,
        armables: stock.armables,
        limitadoPor: stock.limitadoPor,
        minimo: a.stockMinimo,
        minimoPorDefecto: a.minimoPorDefecto,
      },
      costo: {
        ...costo,
        extremo: costoExtremo,
        invalido: a.costoEstado === 'invalido',
        incompleto: a.costoEstado === 'ausente' && a.tipo === 'simple',
      },
      valorEnStock,
      estado,
      estadoDeclarado: a.estadoDeclarado,
      insumos,
      dependencias: a.dependencias.map(rel),
      compatibles: a.compatibles.map(rel),
      incluidoEn: (incluidoEn.get(id) ?? []).map(rel),
      enCiclo: cicloDe.has(id),
      ruta,
      conectadoACiclo: !cicloDe.has(id) && conexionCiclo.has(id),
      bloqueado: bloqueados.has(id),
      afectadoPor: causasDe,
      afectaA: afectaA.get(id)!.map(rel),
      alertas: alertas.sort((p, q) => p.severidad - q.severidad),
      tieneProblemasDatos: alertas.some((al) => al.grupo === 'datos' && al.nivel !== 'info'),
      explicacion: partes.join(' '),
    };
  });

  // 7. Lista global de alertas, de la más grave a la menos grave (empata por impacto).
  const alertasGlobales: AlertaGlobal[] = articulos
    .flatMap((a) =>
      a.alertas
        .filter((al) => al.nivel !== 'info')
        .map((al) => ({ ...al, articuloId: a.id, articuloNombre: a.nombre, impacto: a.afectaA.length })),
    )
    .sort((p, q) => p.severidad - q.severidad || q.impacto - p.impacto || p.articuloId.localeCompare(q.articuloId));

  // 8. Indicadores.
  const valorInv: Indicadores['valorInventario'] = { valor: 0, incluidos: 0, excluidos: [] };
  const valorKits: Indicadores['valorKits'] = { valor: 0, incluidos: 0, parciales: 0, excluidos: [] };
  for (const a of articulos) {
    if (a.tipo === 'simple') {
      if (a.valorEnStock !== null) {
        valorInv.valor += a.valorEnStock;
        valorInv.incluidos++;
      } else {
        valorInv.excluidos.push({
          id: a.id,
          motivo: a.stock.invalido ? 'stock inválido o ausente' : 'costo inválido o ausente',
        });
      }
    } else if (a.costo.valor !== null) {
      valorKits.valor += a.costo.valor * a.stock.efectivo;
      valorKits.incluidos++;
      if (a.costo.parcial) valorKits.parciales++;
    } else {
      valorKits.excluidos.push({ id: a.id, motivo: a.bloqueado ? 'dependencia circular' : 'sin costo calculable' });
    }
  }
  const cuenta = (e: Estado) => articulos.filter((a) => a.estado === e).length;
  const indicadores: Indicadores = {
    registrosRecibidos: crudos.length,
    articulosUnicos: articulos.length,
    disponibles: cuenta('disponible'),
    bajoMinimo: cuenta('bajo_minimo'),
    agotados: cuenta('agotado'),
    noDisponibles: cuenta('no_disponible'),
    sinDisponibilidad: cuenta('agotado') + cuenta('no_disponible'),
    conProblemasDatos: articulos.filter((a) => a.tieneProblemasDatos).length,
    alertasCriticas: articulos.reduce((n, a) => n + a.alertas.filter((al) => al.nivel === 'critica').length, 0),
    valorInventario: valorInv,
    valorKits,
  };

  const categorias = [...new Set(articulos.map((a) => a.categoria).filter((c): c is string => !!c))].sort((p, q) => p.localeCompare(q, 'es'));

  return {
    articulos,
    indicadores,
    alertas: alertasGlobales,
    ciclos: ciclos.map((c) => ({ nodos: c.nodos, ruta: c.ruta })),
    categorias,
    meta: {
      estado: typeof resp.status === 'string' ? resp.status : 'desconocido',
      totalDeclarado: typeof resp.total === 'number' ? resp.total : null,
      totalRecibido: crudos.length,
      duplicados,
    },
  };
}
