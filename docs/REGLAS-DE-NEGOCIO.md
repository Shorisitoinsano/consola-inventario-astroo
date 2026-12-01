# Reglas de negocio

Reglas definidas por el estudiante (Etapa 1) y refinadas tras la revisión crítica. Cada regla indica dónde vive en el código y qué prueba la verifica.
Moneda: pesos chilenos (CLP).

## 1. Modelo de datos

La fuente es `src/data/inventario.json`, con forma de respuesta de API: `{ "status", "total", "data": [...] }`.

| Campo | Obligatorio | Notas |
|---|---|---|
| `id` | sí | Si se repite, se usa el **primer** registro y se avisa. |
| `nombre` | sí | Si falta se muestra "(sin nombre)". |
| `descripcion`, `categoria` | no | Se muestran como "Sin descripción" / "Sin categoría". |
| `tipo` | no | `simple`, `kit` (paquete de oferta) o `compuesto` (ensamblado). Si falta: `compuesto` si tiene insumos, si no `simple`. |
| `costo` | simples | Costo unitario. Los kits **no** lo traen: se calcula. |
| `costo_propio` | kits | Costo de armado, se suma al total del kit. |
| `stock` | sí | Stock propio. En un kit es su stock de oferta. |
| `stock_minimo` | no | Si falta se asume **6**. |
| `insumos` | kits | `[{ id, cantidad }]`. Afectan costo y disponibilidad. |
| `dependencias` | no | `[id]`. Obligatorias: afectan la disponibilidad, no el costo. |
| `compatibles` | no | `[id]`. Solo informativas. |
| `estado_declarado` | no | Se compara con el estado calculado. |

El modelo admite registros incompletos e inconsistentes: nada se descarta ni lanza error, todo se marca con una alerta.
*Código:* `src/lib/reglas.ts` (`normalizarArticulo`). *Pruebas:* "registro mínimo", "entradas vacías o basura".

## 2. Estados de disponibilidad

El estado **no se guarda**: se calcula siempre a partir del stock efectivo.

| Estado | Condición |
|---|---|
| `no_disponible` | Stock inválido: negativo, decimal, texto o ausente (artículo simple). Se asume que no llegará más stock. |
| `agotado` | Stock efectivo = 0 |
| `bajo_minimo` | 0 < stock efectivo **<** stock mínimo (el mínimo por defecto es 6, así la alerta cubre 1 a 5 unidades) |
| `disponible` | Cualquier otro caso |

- **Stock válido:** número entero mayor o igual a 0.
- *Pruebas:* "stock = mínimo es disponible", "sin mínimo se asume 6", "stock decimal es inválido".

## 3. Stock de kits y compuestos

```
armables(kit)  = mínimo de  ⌊ stock efectivo del insumo ÷ cantidad requerida ⌋   (el insumo más escaso manda)
stock efectivo = mínimo( stock propio del kit , armables )
```

- Un insumo que **no existe** limita a 0 (no se puede armar).
- Una línea con **cantidad inválida** (0, negativa, decimal) se ignora para el stock y se avisa.
- Los kits anidados se resuelven recursivamente.
- Un kit **bloqueado por un ciclo** tiene stock efectivo 0.
- Si el stock propio del kit es inválido, el kit es `no_disponible`. Si no trae stock propio, solo lo limitan los insumos.

*Código:* `calcularStock` en `src/lib/calculos.ts`. *Pruebas:* sección "Stock de kits".

## 4. Costos

- **Simple:** su `costo` si es válido (número ≥ 0). Costo ausente = "Sin dato". Costo negativo o no numérico = inválido. Costo 0 es válido, con aviso.
- **Kit / compuesto:** `Σ (costo del insumo × cantidad) + costo propio`. Si no tiene costo propio, se ignora. Un kit anidado usa el costo ya calculado del kit interior.
- **Costo parcial:** si un insumo no existe, no tiene costo válido o tiene cantidad inválida, **no se cuenta como 0**: el kit muestra el total con la etiqueta "parcial" y se indica qué falta. El costo parcial **se propaga** a los kits que contienen a ese kit. Un costo propio inválido también deja el total parcial.
- **Costo extremo:** costo unitario > $1.000.000 en artículos **simples** (un kit puede superarlo legítimamente). Se muestra igual, con alerta.
- **No calculable:** un kit bloqueado por un ciclo no tiene costo.

*Código:* `calcularCosto`. *Pruebas:* sección "Costos" (cuentas hechas a mano, p. ej. K-006 = $637.000).

## 5. Relaciones, dependencias y ciclos

- **Insumo / dependencia / compatibilidad:** ver tabla del punto 1. El grafo se arma con insumos y dependencias (ids existentes).
- **Dependencia faltante:** un ID referenciado en insumos o dependencias que no existe. Un ID que existe pero está agotado es otro caso: se informa como causa de afectación, no como "faltante". Una compatibilidad inexistente es solo un aviso informativo.
- **Ciclo:** componente fuertemente conexo de 2 o más nodos, o un artículo que se referencia a sí mismo (algoritmo de Tarjan). Se informa la ruta, por ejemplo `ROU-001 → ROU-002 → ROU-001`.
- **Contagio:** un artículo que depende (directa o indirectamente) de uno que está en un ciclo queda "conectado a ciclo". Si es un kit, su costo no es calculable y su stock efectivo es 0. Los artículos simples conservan su costo propio, y los insumos sanos de un kit circular no se contagian.
- **Relación inversa:** cada artículo muestra en qué kits se usa.

*Código:* `src/lib/grafo.ts`. *Pruebas:* sección "Dependencias y ciclos".

## 6. Impacto: qué se afecta cuando falta un insumo

- **"Si falta este artículo se afectan":** todos los dependientes transitivos (por insumos y dependencias), con un conjunto de visitados que evita bucles. Es una consulta hipotética, calculada para todos los artículos.
- **"Está afectado por":** causas **reales** presentes hoy. Son artículos agotados o no disponibles por su propio stock, miembros de un ciclo, o IDs inexistentes. Un artículo agotado solo porque su insumo está agotado no es causa raíz: la causa es el insumo.
- Un artículo afectado **no cambia su estado propio**, salvo los kits, cuyo stock efectivo sí depende de sus insumos.

*Código:* `dependientes` en `grafo.ts` y `analizarInventario`. *Pruebas:* sección "Impacto".

## 7. Alertas y severidad

| # | Alerta | Nivel | Cuándo |
|---|---|---|---|
| 1 | Ciclo | crítica | Está en un ciclo o conectado a uno |
| 2 | Dato inválido | crítica | Stock, costo, costo propio o cantidades inválidas |
| 3 | Dependencia faltante | crítica | Referencia a un ID que no existe |
| 4 | Sin disponibilidad | crítica | Agotado o no disponible |
| 5 | Bajo mínimo | advertencia | Ver punto 2 |
| 6 | Costo extremo | advertencia | Ver punto 4 |
| 7 | Costo parcial | advertencia | Ver punto 4 |
| 8 | ID duplicado, estado declarado distinto del calculado, sin costo, sin stock | advertencia | Inconsistencias de carga |
| 8–9 | Costo en cero, datos opcionales sin cargar, compatibilidad inexistente | informativa | No cuentan como "problema de datos" |

El panel de alertas ordena por severidad y, en empate, por cantidad de artículos afectados.

## 8. Indicadores

- **Valor del inventario:** `Σ costo × stock` solo de artículos **simples** con costo y stock válidos. Se informa cuántos se excluyeron y por qué. Los kits no se suman, para no contar dos veces sus insumos.
- **Kits armables (aparte):** costo del kit × stock efectivo, solo informativo. Los kits parciales se cuentan e indican.
- **Con problemas de datos:** artículos con al menos una alerta de datos de nivel crítico o advertencia.

## 9. Consola

- Los filtros se combinan con **"y"**; dentro de los estados elegidos se combina con **"o"**.
- La búsqueda ignora mayúsculas y tildes, y busca en nombre e ID.
- Al ordenar por costo o stock, los valores inválidos o vacíos van **siempre al final**.
- El filtro de disponibilidad usa el estado efectivo.

## 10. Fuera de alcance (decisión consciente)

Precio de venta separado, descuentos de kits, tope de unidades por compra y descuento de stock al pagar (checkout). La pauta pide una consola de consulta y análisis.
