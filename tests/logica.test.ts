// Pruebas de las reglas de negocio. Cada resultado esperado se calculó a mano (ver comentarios).
// Ejecutar con: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import inventario from '../src/data/inventario.json' with { type: 'json' };
import { analizarInventario } from '../src/lib/analizar.ts';

const real = analizarInventario(inventario);
const por = (id: string) => real.articulos.find((a) => a.id === id)!;
const codigos = (id: string) => por(id).alertas.map((a) => a.codigo);

// Utilidad para casos pequeños y controlados.
const api = (...data: Record<string, unknown>[]) => analizarInventario({ status: 'ok', total: data.length, data });
const simple = (id: string, extra: Record<string, unknown> = {}) => ({
  id, nombre: id, tipo: 'simple', costo: 1000, stock: 10, stock_minimo: 5, ...extra,
});

test('carga: 28 registros recibidos, 27 únicos (1 ID duplicado) y cumple el mínimo de 20', () => {
  assert.equal(real.meta.totalRecibido, 28);
  assert.equal(real.articulos.length, 27);
  assert.equal(real.meta.duplicados.length, 1);
  assert.equal(real.meta.duplicados[0].id, 'RAM-001');
  assert.ok(real.articulos.length >= 20);
});

test('ID duplicado: se usa el primer registro y se avisa', () => {
  assert.equal(por('RAM-001').costo.valor, 45000); // el duplicado traía 47000
  assert.ok(codigos('RAM-001').includes('id_duplicado'));
});

// ---- Regla de estados ----
test('estados: stock 0 = agotado', () => assert.equal(por('GPU-001').estado, 'agotado'));
test('estados: stock 3 con mínimo 5 = bajo mínimo', () => assert.equal(por('MON-001').estado, 'bajo_minimo'));
test('estados: stock negativo = no disponible + dato inválido', () => {
  assert.equal(por('TEC-001').estado, 'no_disponible');
  assert.ok(codigos('TEC-001').includes('dato_invalido'));
});
test('estados: stock texto "N/A" = no disponible + dato inválido', () => {
  assert.equal(por('MOU-001').estado, 'no_disponible');
  assert.ok(codigos('MOU-001').includes('dato_invalido'));
});
test('bajo mínimo es estrictamente "inferior": stock = mínimo es disponible', () => {
  const r = api(simple('A', { stock: 5 }), simple('B', { stock: 4 }));
  assert.equal(r.articulos[0].estado, 'disponible');
  assert.equal(r.articulos[1].estado, 'bajo_minimo');
});
test('sin stock mínimo se asume 6: la alerta cubre de 1 a 5', () => {
  const r = api(simple('A', { stock: 5, stock_minimo: undefined }), simple('B', { stock: 6, stock_minimo: undefined }));
  assert.equal(r.articulos[0].estado, 'bajo_minimo');
  assert.equal(r.articulos[0].stock.minimoPorDefecto, true);
  assert.equal(r.articulos[1].estado, 'disponible');
});
test('stock decimal es inválido', () => {
  assert.equal(api(simple('A', { stock: 2.5 })).articulos[0].estado, 'no_disponible');
});
test('registro mínimo (sin descripción, categoría, tipo, mínimo ni costo) no rompe nada', () => {
  const w = por('WEB-001');
  assert.equal(w.estado, 'disponible'); // 7 >= 6 por defecto
  assert.equal(w.costo.valor, null);
  assert.ok(codigos('WEB-001').includes('registro_incompleto'));
});

// ---- Costos ----
test('costo extremo: > $1.000.000 alerta pero se muestra', () => {
  assert.equal(por('SRV-001').costo.valor, 2500000);
  assert.ok(codigos('SRV-001').includes('costo_extremo'));
});
test('costo negativo: inválido, sin valor', () => {
  assert.equal(por('HUB-001').costo.valor, null);
  assert.ok(codigos('HUB-001').includes('dato_invalido'));
});
test('kit sin costo propio: 3 × $6.500 + 1 × $2.500 = $22.000', () => {
  assert.equal(por('K-001').costo.valor, 22000);
  assert.equal(por('K-001').costo.parcial, false);
});
test('kit anidado: 189.000 + 142.000 + 2×45.000 + 68.000 + 59.000 + 52.000 + K-001 (22.000) + armado 15.000 = $637.000', () => {
  assert.equal(por('K-006').costo.valor, 637000);
  assert.equal(por('K-006').costo.parcial, false);
});
test('kit con insumo inexistente: costo PARCIAL, no cuenta el faltante como 0', () => {
  const k = por('K-002'); // 24.000 (switch) + 3.000 propio; CAB-998 no existe
  assert.equal(k.costo.valor, 27000);
  assert.equal(k.costo.parcial, true);
  assert.ok(k.costo.motivos.some((m) => m.includes('CAB-998')));
  assert.ok(codigos('K-002').includes('costo_parcial'));
});
test('kit con insumo de costo inválido: parcial y nombra al insumo', () => {
  const k = por('K-005'); // HUB-001 inválido; solo suma 1 × 2.500
  assert.equal(k.costo.valor, 2500);
  assert.equal(k.costo.parcial, true);
  assert.ok(k.costo.motivos.some((m) => m.includes('HUB-001')));
});
test('kit con cantidades inválidas: esas líneas no suman y queda parcial', () => {
  const k = por('K-007'); // solo SSD-001 × 1 = 68.000
  assert.equal(k.costo.valor, 68000);
  assert.equal(k.costo.parcial, true);
  assert.equal(k.costo.desglose.filter((d) => d.estado === 'cantidad_invalida').length, 2);
});
test('el costo parcial se propaga a un kit que contiene a otro kit parcial', () => {
  const r = api(
    simple('X', { costo: 100 }),
    { id: 'K1', nombre: 'K1', tipo: 'kit', stock: 5, insumos: [{ id: 'X', cantidad: 1 }, { id: 'NO', cantidad: 1 }] },
    { id: 'K2', nombre: 'K2', tipo: 'kit', stock: 5, insumos: [{ id: 'K1', cantidad: 2 }] },
  );
  const k2 = r.articulos.find((a) => a.id === 'K2')!;
  assert.equal(k2.costo.valor, 200); // 2 × 100 (parcial)
  assert.equal(k2.costo.parcial, true);
});
test('costo propio inválido del kit: no se suma y marca parcial', () => {
  const r = api(simple('X', { costo: 100 }), { id: 'K', nombre: 'K', tipo: 'kit', stock: 1, costo_propio: -5, insumos: [{ id: 'X', cantidad: 1 }] });
  assert.equal(r.articulos[1].costo.valor, 100);
  assert.equal(r.articulos[1].costo.parcial, true);
});

// ---- Stock de kits ----
test('stock de kit = mínimo entre su stock propio y lo que alcanzan los insumos', () => {
  assert.equal(por('K-001').stock.armables, 26); // ⌊80/3⌋ = 26; cable 200
  assert.equal(por('K-001').stock.efectivo, 5); // propio 5 < 26
  assert.equal(por('K-006').stock.armables, 5); // limita K-001 (5)
  assert.equal(por('K-006').stock.limitadoPor, 'K-001');
  assert.equal(por('K-006').stock.efectivo, 2); // propio 2 < 5
});
test('kit con insumo agotado: stock efectivo 0 y queda agotado', () => {
  assert.equal(por('K-004').stock.efectivo, 0);
  assert.equal(por('K-004').estado, 'agotado');
});
test('kit con insumo inexistente: no se puede armar (agotado)', () => {
  assert.equal(por('K-002').stock.efectivo, 0);
  assert.equal(por('K-002').estado, 'agotado');
});
test('kit con costo parcial pero stock válido sigue disponible', () => {
  assert.equal(por('K-005').stock.efectivo, 6); // propio 6, armables ⌊30/2⌋ = 15
  assert.equal(por('K-005').estado, 'disponible');
});

// ---- Dependencias y ciclos ----
test('dependencia inexistente: alerta crítica y afecta a quien depende', () => {
  assert.ok(codigos('SW-001').includes('dependencia_faltante'));
  assert.ok(por('SW-001').afectadoPor.some((c) => c.id === 'ROU-999' && c.motivo === 'inexistente'));
  assert.ok(por('K-002').afectadoPor.some((c) => c.id === 'ROU-999')); // K-002 usa SW-001
});
test('ciclo simple ROU-001 ↔ ROU-002 con ruta', () => {
  assert.equal(por('ROU-001').enCiclo, true);
  assert.deepEqual(por('ROU-001').ruta, ['ROU-001', 'ROU-002', 'ROU-001']);
  assert.ok(codigos('ROU-002').includes('ciclo'));
});
test('ciclo que atraviesa un kit: K-003 ↔ CIC-001; costo no calculable y stock 0', () => {
  assert.equal(por('K-003').enCiclo, true);
  assert.equal(por('K-003').costo.valor, null);
  assert.equal(por('K-003').costo.calculable, false);
  assert.equal(por('K-003').stock.efectivo, 0);
  assert.equal(por('CIC-001').enCiclo, true);
});
test('la fuente de un kit en ciclo conserva su propio costo (PSU-001 no está en el ciclo)', () => {
  assert.equal(por('PSU-001').enCiclo, false);
  assert.equal(por('PSU-001').costo.valor, 59000);
});
test('hay exactamente 2 ciclos en los datos', () => assert.equal(real.ciclos.length, 2));
test('auto-referencia A → A es un ciclo', () => {
  const r = api(simple('A', { dependencias: ['A'] }));
  assert.equal(r.articulos[0].enCiclo, true);
});
test('ciclo de 3 nodos A → B → C → A', () => {
  const r = api(simple('A', { dependencias: ['B'] }), simple('B', { dependencias: ['C'] }), simple('C', { dependencias: ['A'] }));
  assert.deepEqual(r.articulos[0].ruta, ['A', 'B', 'C', 'A']);
});
test('contagio: un kit que usa un artículo en ciclo queda no calculable', () => {
  const r = api(
    simple('A', { dependencias: ['B'] }),
    simple('B', { dependencias: ['A'] }),
    { id: 'K', nombre: 'K', tipo: 'kit', stock: 3, insumos: [{ id: 'A', cantidad: 1 }] },
  );
  const k = r.articulos[2];
  assert.equal(k.costo.calculable, false);
  assert.equal(k.conectadoACiclo, true);
  assert.equal(k.stock.efectivo, 0);
});
test('un kit sano no se ve afectado por ciclos ajenos', () => {
  assert.equal(por('K-001').bloqueado, false);
  assert.equal(por('K-006').bloqueado, false);
});

// ---- Impacto ----
test('impacto transitivo de 3 niveles: sin FAN-001 se afectan K-001 y K-006', () => {
  assert.deepEqual(por('FAN-001').afectaA.map((r) => r.id).sort(), ['K-001', 'K-006']);
});
test('impacto: GPU-001 agotada afecta a K-004', () => {
  assert.deepEqual(por('GPU-001').afectaA.map((r) => r.id), ['K-004']);
  assert.ok(por('K-004').afectadoPor.some((c) => c.id === 'GPU-001' && c.motivo === 'agotado'));
});
test('relación inversa: CAB-001 está incluido en 3 kits', () => {
  assert.deepEqual(por('CAB-001').incluidoEn.map((r) => r.id).sort(), ['K-001', 'K-005', 'K-007']);
});
test('el impacto soporta ciclos sin entrar en bucle', () => {
  const r = api(simple('A', { dependencias: ['B'] }), simple('B', { dependencias: ['A'] }));
  assert.deepEqual(r.articulos[0].afectaA.map((x) => x.id), ['B']);
});

// ---- Estado declarado ----
test('estado declarado que no coincide se marca como inconsistencia', () => {
  assert.ok(codigos('MON-001').includes('estado_inconsistente')); // dice disponible, está bajo mínimo
  assert.ok(codigos('K-004').includes('estado_inconsistente'));
  assert.ok(!codigos('GPU-001').includes('estado_inconsistente')); // coincide
});
test('compatibilidad con ID inexistente: aviso informativo', () => {
  assert.ok(codigos('CAS-001').includes('compatibilidad_inexistente'));
});

// ---- Indicadores ----
test('indicadores de estado: 20 disponibles, 1 bajo mínimo, 4 agotados, 2 no disponibles', () => {
  const i = real.indicadores;
  assert.equal(i.disponibles, 20);
  assert.equal(i.bajoMinimo, 1);
  assert.equal(i.agotados, 4); // GPU-001, K-002, K-003, K-004
  assert.equal(i.noDisponibles, 2); // TEC-001, MOU-001
  assert.equal(i.disponibles + i.bajoMinimo + i.agotados + i.noDisponibles, 27);
});
test('valor del inventario: solo simples con costo y stock válidos = $17.957.000 (16 incluidos, 4 excluidos)', () => {
  const v = real.indicadores.valorInventario;
  assert.equal(v.valor, 17957000);
  assert.equal(v.incluidos, 16);
  assert.deepEqual(v.excluidos.map((e) => e.id).sort(), ['HUB-001', 'MOU-001', 'TEC-001', 'WEB-001']);
});
test('valor de kits (aparte del inventario): K-001 5×22.000 + K-005 6×2.500 + K-006 2×637.000 + K-007 8×68.000 = $1.943.000', () => {
  // K-002 y K-004 valen 0 (stock efectivo 0); K-003 se excluye por ciclo.
  const v = real.indicadores.valorKits;
  assert.equal(v.valor, 1943000);
  assert.equal(v.incluidos, 6);
  assert.equal(v.parciales, 3); // K-002, K-005, K-007
  assert.deepEqual(v.excluidos.map((e) => e.id), ['K-003']);
});
test('alertas ordenadas por severidad: primero los ciclos', () => {
  assert.equal(real.alertas[0].codigo, 'ciclo');
  const sev = real.alertas.map((a) => a.severidad);
  assert.deepEqual(sev, [...sev].sort((a, b) => a - b));
});

// ---- Robustez ----
test('entradas vacías o basura no lanzan errores', () => {
  assert.equal(analizarInventario(null).articulos.length, 0);
  assert.equal(analizarInventario({}).articulos.length, 0);
  assert.equal(analizarInventario({ data: [1, 'x', null, {}] }).articulos.length, 1);
});
