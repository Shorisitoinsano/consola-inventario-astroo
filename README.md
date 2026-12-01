# Consola Inteligente de Inventario y Dependencias

Consola de consulta y análisis de inventario (tienda de computación) hecha con **Astro 7** y **Tailwind CSS 4.3.5**.
Trabaja con un JSON que simula la respuesta de una API, calcula estados, costos de kits, dependencias y ciclos, y muestra qué artículos se ven afectados cuando falta un insumo.

## Requisitos

- Node.js 22.23.4 o superior
- npm

## Instalación y ejecución

```bash
npm install        # instala dependencias
npm run dev        # servidor de desarrollo en http://localhost:4321
npm run build      # compilación estática en dist/
npm run preview    # sirve la compilación
npm test           # pruebas de la lógica de negocio
```

## Qué incluye

- Indicadores generales clicables, panel con las 5 alertas más graves (y lista completa).
- Búsqueda por nombre o ID, filtro por categoría, filtro por estado y orden por nombre, costo y stock. Los filtros se combinan.
- Vista de **tabla** y de **tarjetas** con la misma información calculada.
- Modal de detalle: explicación en lenguaje simple, desglose del costo de kits, insumos, dependencias, compatibilidades, "incluido en", e impacto. Se navega entre artículos relacionados y se puede volver.
- Tema claro y oscuro (se recuerda), guía "Cómo usar" descartable, diseño adaptable a celular.
- Nombres y descripciones largos, estados vacíos y registros incompletos tratados explícitamente.

## Estructura

```
src/
  data/inventario.json     Fuente de datos tipo API (28 registros, 27 IDs únicos)
  lib/                     Lógica de negocio (sin dependencias del navegador)
    reglas.ts              Normalización y estados
    grafo.ts               Grafo, ciclos (Tarjan) e impacto
    calculos.ts            Stock y costo de kits
    analizar.ts            Orquesta todo y genera alertas e indicadores
    formato.ts             Formato y etiquetas para la interfaz
  components/              Componentes reutilizables de Astro
  scripts/consola.ts       Filtros, orden, vistas, modal y preferencias
  pages/index.astro        Página única
tests/                     Pruebas con node:test (51)
docs/REGLAS-DE-NEGOCIO.md  Reglas de cálculo documentadas
BITACORA-IA.md             Bitácora del uso de IA
```

La lógica corre **una sola vez al compilar**. El navegador solo filtra, ordena y muestra, por eso tabla y tarjetas no pueden quedar con datos distintos.

## Reglas de negocio (resumen)

- **Estados:** agotado = stock 0; bajo mínimo = stock menor al mínimo (6 por defecto, cubre 1 a 5); no disponible = stock negativo, decimal, texto o ausente.
- **Kits:** stock = mínimo entre su stock propio y las unidades que alcanzan a armar los insumos. Costo = Σ(costo × cantidad) + costo propio; si falta algo queda **parcial** y no se cuenta como 0.
- **Ciclos:** se detectan y se informa la ruta; los kits implicados no tienen costo calculable.
- **Impacto:** transitivo, por insumos y dependencias.

Detalle completo, con ejemplos y pruebas asociadas, en [`docs/REGLAS-DE-NEGOCIO.md`](docs/REGLAS-DE-NEGOCIO.md).

## Pruebas

`npm test` ejecuta 51 pruebas. Los resultados esperados se calcularon a mano (por ejemplo, el computador armado K-006 cuesta $637.000 y el valor del inventario es $17.957.000). Incluyen una **prueba de regresión** que agrega dos artículos nuevos solo al JSON (una dependencia inexistente y un kit circular) y comprueba que los 27 artículos originales no cambian.

## Fuera de alcance

Precio de venta separado, descuentos, tope de compra y descuento de stock al pagar.

## Bitácora de IA

Ver [`BITACORA-IA.md`](BITACORA-IA.md).
