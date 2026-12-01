import type { Alerta, ArticuloAnalizado, Estado, TipoArticulo } from './tipos.ts';

const formatoClp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
export const clp = (n: number) => formatoClp.format(n);

export const ETIQUETA_ESTADO: Record<Estado, string> = {
  disponible: 'Disponible',
  bajo_minimo: 'Bajo mínimo',
  agotado: 'Agotado',
  no_disponible: 'No disponible',
};

/** El estado nunca se comunica solo con color: lleva icono y texto. */
export const ICONO_ESTADO: Record<Estado, string> = {
  disponible: '✓',
  bajo_minimo: '▲',
  agotado: '✕',
  no_disponible: '⊘',
};

export const CLASE_ESTADO: Record<Estado, string> = {
  disponible: 'bg-ok-soft text-ok',
  bajo_minimo: 'bg-warn-soft text-warn',
  agotado: 'bg-bad-soft text-bad',
  no_disponible: 'bg-off-soft text-off',
};

export const CLASE_BARRA: Record<Estado, string> = {
  disponible: 'bg-ok',
  bajo_minimo: 'bg-warn',
  agotado: 'bg-bad',
  no_disponible: 'bg-off',
};

export const ETIQUETA_TIPO: Record<TipoArticulo, string> = {
  simple: 'Simple',
  kit: 'Kit',
  compuesto: 'Compuesto',
};

export const CLASE_NIVEL: Record<Alerta['nivel'], string> = {
  critica: 'bg-bad-soft text-bad',
  advertencia: 'bg-warn-soft text-warn',
  info: 'bg-info-soft text-info',
};

export const ICONO_NIVEL: Record<Alerta['nivel'], string> = {
  critica: '⛔',
  advertencia: '⚠',
  info: 'ℹ',
};

/** Minúsculas y sin tildes, para que "camara" encuentre "Cámara". */
export function normalizarTexto(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Texto y etiqueta que se muestran en la columna de costo. */
export function costoVisible(a: ArticuloAnalizado): { texto: string; etiqueta: string | null } {
  if (a.costo.valor !== null) {
    const etiqueta = a.costo.parcial ? 'parcial' : a.costo.extremo ? 'extremo' : null;
    return { texto: clp(a.costo.valor), etiqueta };
  }
  if (!a.costo.calculable) return { texto: 'No calculable', etiqueta: null };
  if (a.costo.invalido) return { texto: 'Inválido', etiqueta: null };
  return { texto: 'Sin dato', etiqueta: null };
}

/** Atributos de datos que usa el script del navegador para filtrar y ordenar (filas y tarjetas comparten los mismos). */
export function datosItem(a: ArticuloAnalizado): Record<string, string> {
  return {
    'data-id': a.id,
    'data-buscar': normalizarTexto(`${a.id} ${a.nombre}`),
    'data-nombre': normalizarTexto(a.nombre),
    'data-categoria': a.categoria ?? '',
    'data-estado': a.estado,
    'data-problemas': a.tieneProblemasDatos ? '1' : '0',
    'data-costo': a.costo.valor === null ? '' : String(a.costo.valor),
    'data-stock': a.stock.invalido ? '' : String(a.stock.efectivo),
  };
}

export function resumenAlertas(a: ArticuloAnalizado): { n: number; nivel: Alerta['nivel']; titulos: string } {
  const relevantes = a.alertas.filter((x) => x.nivel !== 'info');
  const nivel = relevantes.some((x) => x.nivel === 'critica') ? 'critica' : relevantes.length > 0 ? 'advertencia' : 'info';
  return { n: relevantes.length, nivel, titulos: relevantes.map((x) => x.titulo).join(', ') };
}

export function porcentajeStock(a: ArticuloAnalizado): number {
  if (a.stock.invalido) return 0;
  return Math.min(100, Math.round((a.stock.efectivo / (Math.max(a.stock.minimo, 1) * 2)) * 100));
}

export function textoRelaciones(a: ArticuloAnalizado): string {
  const partes: string[] = [];
  if (a.insumos.length > 0) partes.push(`${a.insumos.length} ${a.insumos.length === 1 ? 'insumo' : 'insumos'}`);
  if (a.incluidoEn.length > 0) partes.push(`en ${a.incluidoEn.length} ${a.incluidoEn.length === 1 ? 'kit' : 'kits'}`);
  if (a.dependencias.length > 0) partes.push(`${a.dependencias.length} ${a.dependencias.length === 1 ? 'dependencia' : 'dependencias'}`);
  return partes.length > 0 ? partes.join(' · ') : '—';
}
