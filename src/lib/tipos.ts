// Tipos del dominio. Ver docs/REGLAS-DE-NEGOCIO.md para el significado de cada regla.

export type Estado = 'disponible' | 'bajo_minimo' | 'agotado' | 'no_disponible';
export type TipoArticulo = 'simple' | 'kit' | 'compuesto';

export type CodigoAlerta =
  | 'ciclo'
  | 'dato_invalido'
  | 'dependencia_faltante'
  | 'sin_disponibilidad'
  | 'bajo_minimo'
  | 'costo_extremo'
  | 'costo_parcial'
  | 'estado_inconsistente'
  | 'id_duplicado'
  | 'registro_incompleto'
  | 'compatibilidad_inexistente';

export type NivelAlerta = 'critica' | 'advertencia' | 'info';

export interface Alerta {
  codigo: CodigoAlerta;
  /** 1 = más grave. Define el orden del panel de alertas. */
  severidad: number;
  grupo: 'stock' | 'datos';
  nivel: NivelAlerta;
  titulo: string;
  detalle: string;
  relacionados: string[];
}

export interface LineaInsumo {
  id: string;
  cantidad: number | null;
  cantidadValida: boolean;
  cantidadOriginal: unknown;
}

/** Artículo ya limpio: acepta registros incompletos o inválidos sin lanzar errores. */
export interface Normalizado {
  id: string;
  nombre: string;
  descripcion: string | null;
  categoria: string | null;
  tipo: TipoArticulo;
  tipoInferido: boolean;
  stockPropio: number | null;
  stockEstado: 'valido' | 'invalido' | 'ausente';
  stockMotivo: string | null;
  stockMinimo: number;
  minimoPorDefecto: boolean;
  costoUnitario: number | null;
  costoEstado: 'valido' | 'invalido' | 'ausente';
  costoMotivo: string | null;
  costoPropio: number | null;
  costoPropioEstado: 'valido' | 'invalido' | 'ausente';
  insumos: LineaInsumo[];
  dependencias: string[];
  compatibles: string[];
  estadoDeclarado: Estado | null;
  camposFaltantes: string[];
}

export interface StockCalculado {
  efectivo: number;
  /** Cuántos kits permiten armar los insumos. null = sin límite de insumos. */
  armables: number | null;
  limitadoPor: string | null;
  motivos: string[];
}

export type EstadoLineaCosto = 'ok' | 'parcial' | 'faltante' | 'sin_costo' | 'cantidad_invalida';

export interface LineaDesglose {
  id: string;
  nombre: string | null;
  cantidad: number | null;
  costoUnitario: number | null;
  subtotal: number | null;
  estado: EstadoLineaCosto;
}

export interface CostoCalculado {
  valor: number | null;
  parcial: boolean;
  /** false cuando el artículo está bloqueado por una dependencia circular. */
  calculable: boolean;
  motivos: string[];
  desglose: LineaDesglose[];
  costoPropio: number | null;
}

export interface Causa {
  id: string;
  motivo: 'agotado' | 'no_disponible' | 'ciclo' | 'inexistente';
}

export interface RelacionResuelta {
  id: string;
  existe: boolean;
  nombre: string | null;
  estado: Estado | null;
}

export interface InsumoResuelto extends RelacionResuelta {
  cantidad: number | null;
  cantidadValida: boolean;
}

export interface ArticuloAnalizado {
  id: string;
  nombre: string;
  descripcion: string | null;
  categoria: string | null;
  tipo: TipoArticulo;
  stock: {
    propio: number | null;
    invalido: boolean;
    motivoInvalido: string | null;
    efectivo: number;
    armables: number | null;
    limitadoPor: string | null;
    minimo: number;
    minimoPorDefecto: boolean;
  };
  costo: CostoCalculado & { extremo: boolean; invalido: boolean; incompleto: boolean };
  valorEnStock: number | null;
  estado: Estado;
  estadoDeclarado: Estado | null;
  insumos: InsumoResuelto[];
  dependencias: RelacionResuelta[];
  compatibles: RelacionResuelta[];
  incluidoEn: RelacionResuelta[];
  enCiclo: boolean;
  ruta: string[] | null;
  conectadoACiclo: boolean;
  bloqueado: boolean;
  afectadoPor: Causa[];
  afectaA: RelacionResuelta[];
  alertas: Alerta[];
  tieneProblemasDatos: boolean;
  explicacion: string;
}

export interface Indicadores {
  registrosRecibidos: number;
  articulosUnicos: number;
  disponibles: number;
  bajoMinimo: number;
  agotados: number;
  noDisponibles: number;
  sinDisponibilidad: number;
  conProblemasDatos: number;
  alertasCriticas: number;
  valorInventario: { valor: number; incluidos: number; excluidos: { id: string; motivo: string }[] };
  valorKits: { valor: number; incluidos: number; parciales: number; excluidos: { id: string; motivo: string }[] };
}

export interface AlertaGlobal extends Alerta {
  articuloId: string;
  articuloNombre: string;
  impacto: number;
}

export interface Analisis {
  articulos: ArticuloAnalizado[];
  indicadores: Indicadores;
  alertas: AlertaGlobal[];
  ciclos: { nodos: string[]; ruta: string[] }[];
  categorias: string[];
  meta: {
    estado: string;
    totalDeclarado: number | null;
    totalRecibido: number;
    duplicados: { id: string; posicion: number }[];
  };
}
