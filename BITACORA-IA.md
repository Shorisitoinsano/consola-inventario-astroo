# BITÁCORA-IA

**Ejercicio 2: Consola Inteligente de Inventario y Dependencias**
**Herramienta de IA:** Claude (Claude Code, modelo Sonnet 5.5). **Fecha de trabajo:** 2026-12-01.

Los prompts se transcriben tal como se escribieron. La conversación siguió el orden de las etapas de la pauta: primero las reglas, después los datos, la lógica, la interfaz y la auditoría. La IA preguntó y el estudiante decidió las reglas.

---

## 1. Prompts para definir las reglas de negocio (Etapa 1)

### Prompt 1: arranque, con el enunciado adjunto
> Mira este documento. necesito realizar esta tarea, en la seccion 3 vamos armando la estructura y limites en base a preguntas que tu me hagas , aun asi hay que seguir con la pauta. seguir estrictamente lo que hay en el documento, por ahora estemos en una fase de planeacion

La IA respondió con un resumen de la pauta y 14 preguntas sobre disponibilidad, kits, costos y dependencias.

### Prompt 2: reglas definidas por el estudiante
> 1- que sea algo de tipo simple sin mucho trabajo, esos que me colocas tu.
> 2- cuando es agotado es agotado es cuando esta en 0 o igual a 0
> 3 -cuando es bajo minimo es de 1-5 productos la alerta
> 4- stock negativo o invalido, dira simplemente que el producto ya no esta disponible, que ya no llegaran stock de ese producto.
>
> Kits y productos compuestos cada kit tiene su stock propio, que sea algo que se tira como ofertas, pero si se tuviera que calcular. seria armar los productos, tener la suma de todos estos y aplicarle un descuento de un 5-8% al pack entero, solo limite de hasta 3 en productos seleccionados, que les reste la unidad del producto al momento del pago.
>
> 6- Asi es, si todos los articulos estan, de 3 productos que se pueden armar solo se haran de limites de kits 3 solamente, lo otro me apoyas tu
> 7-Si
>
> Costos
> 8- El costo del kit lo calculo sumando el costo de cada insumo multiplicado por la cantidad que el kit necesita. O sea, si un kit usa 3 tornillos y el tornillo vale $10, eso cuenta como $30, no como $10. Además, si el kit tiene un costo propio cargado (por el armado o lo que sea), ese se suma al total. Si no tiene costo propio, no pasa nada, se ignora y listo. El costo final del kit sería: suma de (costo del insumo × cantidad) + costo propio del kit(los precios seran en clp)
>
> 9- Si un insumo no existe, está vacío o tiene un costo inválido (por ejemplo negativo), el kit igual calcula el costo con lo que puede y muestra una advertencia diciendo que el costo está incompleto, indicando qué insumo falta. No quiero que ponga 0 en el insumo faltante, porque así el kit parecería más barato de lo que es y eso sería mentir con el número. Prefiero que diga "costo parcial" y avise.
>
> 10- Sí, pongo un umbral, todo costo unitario mayor a $1.000.000 se marca como "costo extremo" con una alerta, y todo costo negativo se toma como inválido y se marca también. No los borro ni los oculto: se muestran igual en la tabla con un aviso, así los puedo ver y detectar si fue un error de carga.
>
> sobre las dependencias asisteme en esta seccion, tambien lo que te coloco por aca asisteme las respuestas y mejoralas para integrarlo en el mismo armado.

La IA integró las reglas, marcó contradicciones y ambigüedades (bajo mínimo fijo o por artículo, costo y precio, stock propio del kit o calculado, alcance del tope de 3, checkout) y propuso las reglas de dependencias.

### Prompts 3 y 4: pedir criterio a la IA y recortar alcance
> Corrigeme de los puntos que debo aclarar dime que es lo mejor para esto?

> que puntos sacarias de esto?,

Decisión: se recortaron el descuento de 5 a 8 %, el precio de venta separado, el descuento de stock al pagar, el tope de 3 kits y la separación entre impacto directo e indirecto. Motivo: la pauta no los pide y el ejercicio dura 2 horas.

### Prompt 5: revisión de la IA contra la pauta
> Las etapas anteriores estan terminadas? como la descripcion de desafio o requerimientos funcionales?, los tienes en cuenta

(Con el texto de las secciones 1 y 2 de la pauta pegado como referencia.)

La IA revisó cada requisito y encontró huecos: forma del JSON tipo API, tipo `compuesto`, estado declarado frente al calculado, relación inversa "incluido en", orden de valores inválidos y la regla "inferior al mínimo" (ver sección 4, error 1).

### Segunda parte de la Etapa 1: la IA cuestiona las reglas
La IA revisó las reglas del estudiante y propuso cerrar 8 huecos, todos aceptados y documentados en `docs/REGLAS-DE-NEGOCIO.md`:
1. Costo vacío distinto de costo inválido.
2. El costo parcial se propaga entre kits.
3. El ciclo también se contagia a quien depende de él.
4. Kit con insumo inexistente: stock efectivo 0.
5. Auto-referencia A→A cuenta como ciclo.
6. Kit sin insumos: solo costo propio, con aviso.
7. Stock decimal es inválido.
8. IDs duplicados: se usa el primero y se marca la inconsistencia.

## 2. Instrucciones para generar los datos (Etapa 2)

### Prompt
> Ok entonces dejalo sobre las situaciones problematicas asisteme tu, ya defini una parte, luego sigue con la etapa 3 de desarrolo de la logica de las reglas de negocio. plantemoslo y lo vamos dejando para cuando lo armemos

La IA propuso un catálogo de 20 situaciones problemáticas que cubre las 8 de la pauta. Después de contestar las preguntas de la IA se decidió: temática de computación, kits anidados permitidos, valor del inventario solo con simples válidos y dependencias de artículos simples con marca "afectado".

Resultado: `src/data/inventario.json` con 28 registros y 27 IDs únicos. Todos los cálculos esperados se hicieron a mano antes de escribir las pruebas.

| Situación de la pauta | Artículo |
|---|---|
| Sin stock | GPU-001 |
| Bajo mínimo | MON-001 |
| Stock negativo / inválido | TEC-001, MOU-001 |
| Costo inválido / extremo | HUB-001, SRV-001 |
| Dependencia inexistente | SW-001 (ROU-999), K-002 (CAB-998) |
| Dependencia circular | ROU-001 ↔ ROU-002, K-003 ↔ CIC-001 |
| Kit con insumos faltantes / agotados | K-002, K-004, K-005, K-007 |
| Descripción y nombre extensos | UPS-001 |
| Registro sin datos opcionales | WEB-001 |
| ID duplicado | RAM-001 (segundo registro) |

## 3. Prompts de implementación

### Etapa 3: lógica de negocio
Planeada con la IA (orden de funciones y ejemplos con cuentas hechas a mano) y luego implementada. Prompt de arranque de la construcción:

> Comienza a armar el proyecto con todo lo que planeamos

Resultado: `src/lib/` (reglas, grafo con Tarjan, cálculos recursivos con memoria) y `tests/logica.test.ts`, con 43 pruebas cuyos resultados esperados se calcularon a mano (por ejemplo K-001 = 3 × 6.500 + 2.500 = $22.000).

### Etapa 4: interfaz
Decisiones tomadas por preguntas sucesivas. Respuestas del estudiante:
> la estructura de paginas que sea una en todo, que tenga coherencia de armado, que en general tengas en consideracion que podria usar esto alguien que no sabe mucho por por lo que tienes que definir un happy path de esto. que sea de tipo modal. [...] la interactividad que sea java en astro, en realidad lo que sea mejor con la rubrica

> tema claro y oscuro, que sea preferencia del usuario [...] Si por que no añadelo [banner de ayuda] [...] las 5 más graves pero que tambien puedas despues visualizar la lista completa [...] Hazlo en tabla

Durante la construcción:
> tambien tener en cuenta la reutilización de componentes y no caer el DRY code

Con este prompt se refactorizó la interfaz en componentes reutilizables (ver sección 5, corrección 6).

Resultado: una sola página con indicadores clicables, alertas, filtros combinables, orden, tabla y tarjetas con los mismos datos, y un modal con navegación entre artículos. Se verificó en el navegador integrado, en escritorio y en ancho de celular.

### Etapa 5: auditoría y artículos sorpresa
Se escribió `tests/sorpresa.test.ts` (ver sección 6).

## 4. Errores detectados en las respuestas de la IA

| # | Error | Cómo se detectó |
|---|---|---|
| 1 | La IA propuso "bajo mínimo = stock ≤ mínimo", pero la pauta dice "stock **inferior** al mínimo". | Al revisar el enunciado requisito por requisito (Prompt 5). |
| 2 | La IA sumó alcance que la pauta no pide: precio de venta, descuento de kits, tope de 3 y checkout. | El estudiante pidió "¿qué puntos sacarías?" (Prompt 4). |
| 3 | La IA dio las etapas 1 a 3 por "cerradas" antes de contrastarlas con la pauta. La revisión mostró huecos: JSON tipo API, tipo `compuesto`, estado declarado, relación inversa y orden de valores inválidos. | Prompt 5. |
| 4 | Una prueba escrita por la IA era tautológica (`notEqual(x, x + y)`) y pasaba siempre. | Revisión de las pruebas luego de que las 43 pasaran a la primera. |
| 5 | La prueba de los artículos sorpresa usaba 3 registros, y la pauta dice 2. | Releyendo la sección 4 de la pauta. |
| 6 | Defectos visuales: falta de espacio en el subtítulo ("afectan.27"), la nota "propio · armables" se partía en dos líneas, y una línea residual `&& false` en un filtro. | Inspección visual en el navegador y relectura del código. |
| 7 | Primera versión de la interfaz con markup repetido (ítems de alerta, costo, barra de stock, secciones del modal) y un encabezado de tabla enredado. | El estudiante pidió reutilización y DRY (Prompt de la Etapa 4). |
| 8 | Entorno: no hay `gh` instalado y git no tenía identidad configurada. Además los primeros commits quedaron con el correo institucional del estudiante, que habría sido público en GitHub. | Al intentar commitear y al revisar el historial antes de publicar. |
| 9 | El `package-lock.json` quedó incompleto (faltaban binarios nativos opcionales): con `npm ci` en una carpeta limpia las pruebas pasaban pero `npm run build` fallaba. En el equipo del estudiante funcionaba porque `node_modules` ya estaba instalado. | Al clonar el repositorio desde GitHub en una carpeta vacía y repetir instalación, pruebas y compilación. |

## 5. Correcciones realizadas

1. **Bajo mínimo:** ahora es estrictamente menor que el mínimo. Si el artículo no trae mínimo se asume 6, así la alerta cubre de 1 a 5 como definió el estudiante. Probado en `logica.test.ts`.
2. **Alcance:** se eliminaron del diseño precio de venta, descuento, tope de 3 y checkout. Quedó documentado como "fuera de alcance".
3. **Huecos de la pauta:** se agregaron el tipo `compuesto`, `estado_declarado` con alerta de inconsistencia, la sección "Incluido en kits" del modal y el orden con inválidos siempre al final.
4. **Prueba tautológica:** se reemplazó por el valor de kits calculado a mano: 5×22.000 + 6×2.500 + 2×637.000 + 8×68.000 = $1.943.000.
5. **Prueba sorpresa:** ahora usa exactamente 2 registros, y el ciclo entre dos kits quedó como escenario adicional.
6. **DRY:** se extrajeron `ItemAlerta`, `InsigniaAlertas`, `IconoNivel`, `Costo`, `BarraStock`, `SeccionLista`, `ThOrdenable`, `Rel` y `EstadoBadge`. Tabla, tarjetas, panel de alertas y modal los reutilizan, y los datos de cada vista salen de una sola función (`datosItem`).
7. **Visual:** se agregó el espacio faltante, `whitespace-nowrap` en la nota de stock y se quitó la línea residual.
8. **Entorno y privacidad:** identidad de git configurada solo en este repositorio. Antes de publicar se reescribió el historial con el correo `noreply` de GitHub del estudiante, para no exponer el correo institucional. Se quitaron además los archivos de plantilla sin uso (`.vscode/`, `AGENTS.md`, `favicon.ico`). El repositorio se creó en GitHub desde la sesión iniciada por el estudiante, y el acceso de Git para subir el código lo autorizó el propio estudiante.
9. **Lockfile:** se regeneró `package-lock.json` desde cero (sin `node_modules`) para incluir todos los binarios nativos opcionales. Se comprobó de nuevo con un clon limpio: `npm ci`, 51 pruebas y compilación correctas.

## 6. Auditoría: casos de prueba (Etapa 5)

`npm test` ejecuta 51 pruebas. Todos los resultados esperados se calcularon a mano **antes** de ejecutar.

| Verificación | Caso | Esperado a mano | Resultado |
|---|---|---|---|
| Costo de kit | K-001 | 3 × 6.500 + 1 × 2.500 = $22.000 | coincide |
| Costo de kit anidado | K-006 | 189.000 + 142.000 + 90.000 + 68.000 + 59.000 + 52.000 + 22.000 + 15.000 = $637.000 | coincide |
| Costo parcial (no suma 0) | K-002, K-005, K-007 | $27.000, $2.500, $68.000, todos "parcial" | coincide |
| Stock de kit | K-001 | ⌊80/3⌋ = 26 armables; propio 5; efectivo 5 | coincide |
| Stock de kit anidado | K-006 | armables limitados por K-001 (5); propio 2; efectivo 2 | coincide |
| Estados | 27 artículos | 20 disponibles, 1 bajo mínimo, 4 agotados, 2 no disponibles | coincide |
| Valor del inventario | simples válidos | $17.957.000 (16 incluidos, 4 excluidos) | coincide |
| Ciclos | ROU-001 ↔ ROU-002, K-003 ↔ CIC-001 | 2 ciclos con su ruta; K-003 sin costo y con stock 0 | coincide |
| Impacto transitivo | FAN-001 | afecta a K-001 y, por él, a K-006 | coincide |

**Regresión con artículos sorpresa:** se agregaron solo al JSON un artículo con dependencia inexistente y un kit circular. Los 27 originales no cambian (estado, stock, costo y alertas), el valor del inventario solo suma el simple nuevo y el ciclo se detecta. La compilación de la interfaz también se verificó con los artículos agregados.

## 7. Justificación de decisiones técnicas

- **Lógica en el servidor, al compilar:** la tabla y las tarjetas leen el mismo resultado calculado, así la información no puede quedar distinta al cambiar de vista (exigencia de la Etapa 4). El navegador solo filtra y ordena.
- **JavaScript simple dentro de Astro, sin framework:** menos dependencias, menos código y más fácil de explicar al docente.
- **Tarjan para detectar ciclos:** una sola pasada, detecta también las auto-referencias y permite informar la ruta.
- **Grafo inverso con conjunto de visitados:** el impacto transitivo no entra en bucle aunque haya ciclos.
- **Costo parcial en lugar de 0:** decisión del estudiante: un 0 haría que el kit pareciera más barato de lo que es.
- **Valor del inventario sin kits:** evita contar dos veces los insumos.
- **`<dialog>` nativo para el modal:** ESC, foco y accesibilidad sin código extra.
- **Variables CSS para el tema:** claro y oscuro sin repetir variantes en cada componente. El tema se aplica antes de pintar para evitar el parpadeo.
- **Estado calculado, no guardado:** el JSON puede traer errores y las reglas deciden. `estado_declarado` sirve para detectar inconsistencias.
- **`node:test` con TypeScript nativo:** pruebas sin dependencias nuevas.
- **Tailwind 4.3.5 exacto:** versión fijada para cumplir la pauta (v4.3).

## 8. Artículos sorpresa del docente: prompt de investigación

Esta sección se **completa el día de la prueba** con los artículos reales y el prompt real que escriba el estudiante. Plantilla de la estructura que se pretende usar:

```
Contexto: la consola de inventario (Astro, lógica en src/lib/) recibió dos artículos nuevos: <ID y descripción de cada uno>.
Síntoma observado: <qué se ve mal en la pantalla o en un cálculo>.
Lo que esperaba según mis reglas: <resultado esperado, con la cuenta hecha a mano>.
Pedido: antes de proponer cambios, investigá la causa en <archivo o función sospechosa> y explicá por qué ocurre.
Después proponé la corrección mínima sin alterar los resultados de los otros artículos, y una prueba que lo demuestre.
```

Registro real de la prueba (completar): artículos recibidos, prompt usado, causa encontrada, corrección y prueba agregada.
