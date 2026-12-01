import type { Normalizado } from './tipos.ts';

export interface Grafo {
  /** id -> ids existentes de los que depende (insumos + dependencias). */
  adelante: Map<string, Set<string>>;
  /** id -> ids que dependen de él (grafo inverso). */
  atras: Map<string, Set<string>>;
  /** id -> referencias a ids inexistentes. */
  faltantes: Map<string, string[]>;
}

export function construirGrafo(mapa: Map<string, Normalizado>): Grafo {
  const adelante = new Map<string, Set<string>>();
  const atras = new Map<string, Set<string>>();
  const faltantes = new Map<string, string[]>();
  for (const id of mapa.keys()) {
    adelante.set(id, new Set());
    atras.set(id, new Set());
  }
  for (const a of mapa.values()) {
    const refs = [...a.insumos.map((l) => l.id), ...a.dependencias];
    for (const ref of refs) {
      if (mapa.has(ref)) {
        adelante.get(a.id)!.add(ref);
        atras.get(ref)!.add(a.id);
      } else {
        const lista = faltantes.get(a.id) ?? [];
        if (!lista.includes(ref)) lista.push(ref);
        faltantes.set(a.id, lista);
      }
    }
  }
  return { adelante, atras, faltantes };
}

export interface Ciclo {
  nodos: string[];
  /** Ruta legible: A -> B -> A */
  ruta: string[];
}

/** Componentes fuertemente conexos (Tarjan). Un ciclo es un componente de 2+ nodos o un nodo que se referencia a sí mismo. */
export function detectarCiclos(grafo: Grafo, orden: string[]): Ciclo[] {
  const indice = new Map<string, number>();
  const bajo = new Map<string, number>();
  const enPila = new Set<string>();
  const pila: string[] = [];
  const componentes: string[][] = [];
  let contador = 0;

  const visitar = (v: string) => {
    indice.set(v, contador);
    bajo.set(v, contador);
    contador++;
    pila.push(v);
    enPila.add(v);
    for (const w of grafo.adelante.get(v) ?? []) {
      if (!indice.has(w)) {
        visitar(w);
        bajo.set(v, Math.min(bajo.get(v)!, bajo.get(w)!));
      } else if (enPila.has(w)) {
        bajo.set(v, Math.min(bajo.get(v)!, indice.get(w)!));
      }
    }
    if (bajo.get(v) === indice.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = pila.pop()!;
        enPila.delete(w);
        comp.push(w);
      } while (w !== v);
      componentes.push(comp);
    }
  };
  for (const id of orden) if (!indice.has(id)) visitar(id);

  const posicion = new Map(orden.map((id, i) => [id, i]));
  const ciclos: Ciclo[] = [];
  for (const comp of componentes) {
    const nodos = [...comp].sort((a, b) => posicion.get(a)! - posicion.get(b)!);
    const autoReferencia = nodos.length === 1 && grafo.adelante.get(nodos[0])!.has(nodos[0]);
    if (nodos.length < 2 && !autoReferencia) continue;
    ciclos.push({ nodos, ruta: rutaDelCiclo(grafo, nodos) });
  }
  return ciclos.sort((a, b) => posicion.get(a.nodos[0])! - posicion.get(b.nodos[0])!);
}

function rutaDelCiclo(grafo: Grafo, nodos: string[]): string[] {
  const permitidos = new Set(nodos);
  const inicio = nodos[0];
  const visitados = new Set<string>();
  const buscar = (actual: string, camino: string[]): string[] | null => {
    for (const siguiente of grafo.adelante.get(actual) ?? []) {
      if (!permitidos.has(siguiente)) continue;
      if (siguiente === inicio) return [...camino, inicio];
      if (visitados.has(siguiente)) continue;
      visitados.add(siguiente);
      const r = buscar(siguiente, [...camino, siguiente]);
      if (r) return r;
    }
    return null;
  };
  return buscar(inicio, [inicio]) ?? [...nodos, inicio];
}

/** Todos los artículos que dependen (directa o indirectamente) de `id`. Usa un conjunto de visitados, por lo que soporta ciclos. */
export function dependientes(grafo: Grafo, id: string): string[] {
  const visitados = new Set<string>();
  const cola = [id];
  while (cola.length > 0) {
    const actual = cola.shift()!;
    for (const dep of grafo.atras.get(actual) ?? []) {
      if (!visitados.has(dep)) {
        visitados.add(dep);
        cola.push(dep);
      }
    }
  }
  visitados.delete(id);
  return [...visitados];
}
