// Prueba de exigencia (sección 4 de la pauta): el docente agrega 2 artículos con condiciones especiales.
// Se agregan SOLO al JSON, sin tocar el código, y los resultados existentes no deben cambiar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import inventario from '../src/data/inventario.json' with { type: 'json' };
import { analizarInventario } from '../src/lib/analizar.ts';

const sorpresa = [
  // 1) Un artículo que depende de otro que no existe.
  {
    id: 'SOP-001', nombre: 'Soporte articulado para monitor', categoria: 'Periféricos', tipo: 'simple',
    costo: 21000, stock: 4, stock_minimo: 5, dependencias: ['XXX-404'],
  },
  // 2) Un kit cuya dependencia genera una relación circular (se incluye a sí mismo como insumo).
  {
    id: 'K-008', nombre: 'Kit de escritorio completo', categoria: 'Kits', tipo: 'kit', stock: 3, stock_minimo: 1,
    insumos: [{ id: 'MON-001', cantidad: 1 }, { id: 'K-008', cantidad: 1 }],
  },
];

const con = (...extra: Record<string, unknown>[]) =>
  analizarInventario({ ...inventario, total: inventario.total + extra.length, data: [...inventario.data, ...extra] });

const antes = analizarInventario(inventario);
const despues = con(...sorpresa);
const nuevo = (id: string) => despues.articulos.find((a) => a.id === id)!;

test('los 2 artículos sorpresa se incorporan solo agregando datos', () => {
  assert.equal(despues.articulos.length, antes.articulos.length + 2);
});

test('REGRESIÓN: estado, stock, costo y tipos de alerta de los 27 originales no cambian', () => {
  for (const a of antes.articulos) {
    const b = despues.articulos.find((x) => x.id === a.id)!;
    assert.equal(b.estado, a.estado, `${a.id}: estado`);
    assert.equal(b.stock.efectivo, a.stock.efectivo, `${a.id}: stock efectivo`);
    assert.equal(b.costo.valor, a.costo.valor, `${a.id}: costo`);
    assert.equal(b.costo.parcial, a.costo.parcial, `${a.id}: costo parcial`);
    assert.deepEqual(b.alertas.map((x) => x.codigo), a.alertas.map((x) => x.codigo), `${a.id}: alertas`);
  }
});

test('REGRESIÓN: el valor del inventario solo suma el simple nuevo (21.000 × 4 = 84.000)', () => {
  assert.equal(despues.indicadores.valorInventario.valor, antes.indicadores.valorInventario.valor + 84000);
});

test('sorpresa 1: dependencia inexistente → alerta crítica y afectado por XXX-404', () => {
  const s = nuevo('SOP-001');
  assert.ok(s.alertas.some((a) => a.codigo === 'dependencia_faltante'));
  assert.ok(s.afectadoPor.some((c) => c.id === 'XXX-404' && c.motivo === 'inexistente'));
  assert.equal(s.estado, 'bajo_minimo'); // 4 < 5: la dependencia faltante no cambia su estado propio
});

test('sorpresa 2: el kit circular se detecta, no se calcula y no rompe a sus insumos', () => {
  const k = nuevo('K-008');
  assert.equal(k.enCiclo, true);
  assert.deepEqual(k.ruta, ['K-008', 'K-008']);
  assert.equal(k.costo.valor, null);
  assert.equal(k.costo.calculable, false);
  assert.equal(k.stock.efectivo, 0);
  assert.equal(k.estado, 'agotado');
  assert.equal(despues.ciclos.length, antes.ciclos.length + 1);
  // El insumo sano MON-001 no se contagia.
  assert.equal(nuevo('MON-001').enCiclo, false);
  assert.equal(nuevo('MON-001').estado, 'bajo_minimo');
});

test('las alertas de ciclo siguen siendo las más graves y aparecen primero', () => {
  const ciclos = despues.alertas.filter((a) => a.codigo === 'ciclo').length;
  assert.ok(despues.alertas.slice(0, ciclos).every((a) => a.codigo === 'ciclo'));
});

// ---- Escenarios adicionales para endurecer la solución ----
test('variante: ciclo entre DOS kits nuevos (K-008 ↔ K-009) con ruta y sin contagiar a CAB-001', () => {
  const r = con(
    { id: 'K-008', nombre: 'A', tipo: 'kit', stock: 3, insumos: [{ id: 'MON-001', cantidad: 1 }, { id: 'K-009', cantidad: 1 }] },
    { id: 'K-009', nombre: 'B', tipo: 'kit', stock: 2, insumos: [{ id: 'CAB-001', cantidad: 2 }, { id: 'K-008', cantidad: 1 }] },
  );
  const k8 = r.articulos.find((a) => a.id === 'K-008')!;
  const cab = r.articulos.find((a) => a.id === 'CAB-001')!;
  assert.deepEqual(k8.ruta, ['K-008', 'K-009', 'K-008']);
  assert.equal(cab.bloqueado, false);
  assert.equal(cab.costo.valor, 2500);
  assert.ok(cab.incluidoEn.some((x) => x.id === 'K-009'));
});

test('variante: un artículo nuevo que cierra un ciclo con un artículo existente (SW-001 ↔ ROU-999)', () => {
  // ROU-999 era una dependencia inexistente de SW-001: al agregarlo apuntando a SW-001 se forma un ciclo.
  const r = con({ id: 'ROU-999', nombre: 'Router de respaldo', tipo: 'simple', costo: 30000, stock: 8, stock_minimo: 2, dependencias: ['SW-001'] });
  const sw = r.articulos.find((a) => a.id === 'SW-001')!;
  assert.equal(sw.enCiclo, true);
  assert.ok(!sw.alertas.some((a) => a.codigo === 'dependencia_faltante')); // ya no falta
  assert.ok(sw.alertas.some((a) => a.codigo === 'ciclo'));
});
