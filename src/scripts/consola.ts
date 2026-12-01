// Interactividad de la consola. No calcula reglas de negocio (eso se hizo al compilar):
// solo filtra, ordena, cambia de vista, abre el modal y recuerda preferencias.

type Campo = 'nombre' | 'costo' | 'stock';
type Vista = 'tabla' | 'tarjetas';

const estado = {
  busqueda: '',
  categoria: '',
  estados: new Set<string>(),
  soloProblemas: false,
  orden: { campo: 'nombre' as Campo, dir: 'asc' as 'asc' | 'desc' },
  vista: 'tabla' as Vista,
};

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel);
const $$ = <T extends HTMLElement>(sel: string) => Array.from(document.querySelectorAll<T>(sel));

// Preferencias del usuario: el navegador puede bloquear el almacenamiento, así que todo va protegido.
const guardar = (clave: string, valor: string) => {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: la página funciona igual */
  }
};
const leer = (clave: string) => {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
};

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* ------------------------------------------------------------------ Filtros y orden */

const filas = $$<HTMLElement>('#tabla-cuerpo > [data-item]');
const tarjetas = new Map($$<HTMLElement>('#vista-tarjetas > [data-item]').map((t) => [t.dataset.id!, t]));
const cuerpo = $<HTMLElement>('#tabla-cuerpo')!;
const contenedorTarjetas = $<HTMLElement>('#vista-tarjetas')!;

/** Todos los filtros se combinan con "y"; dentro de los estados elegidos se combina con "o". */
function coincide(el: HTMLElement): boolean {
  const d = el.dataset;
  if (estado.busqueda && !d.buscar!.includes(estado.busqueda)) return false;
  if (estado.categoria === '__sin' ? d.categoria !== '' : estado.categoria !== '' && d.categoria !== estado.categoria) return false;
  if (estado.estados.size > 0 && !estado.estados.has(d.estado!)) return false;
  if (estado.soloProblemas && d.problemas !== '1') return false;
  return true;
}

/** Los valores vacíos o inválidos van siempre al final, sin importar el sentido del orden. */
function comparar(a: HTMLElement, b: HTMLElement): number {
  const { campo, dir } = estado.orden;
  const signo = dir === 'asc' ? 1 : -1;
  if (campo === 'nombre') return a.dataset.nombre!.localeCompare(b.dataset.nombre!, 'es', { numeric: true }) * signo;
  const va = a.dataset[campo] ?? '';
  const vb = b.dataset[campo] ?? '';
  if (va === '' && vb === '') return 0;
  if (va === '') return 1;
  if (vb === '') return -1;
  return (Number(va) - Number(vb)) * signo;
}

function render() {
  const visibles = filas.filter(coincide).sort(comparar);
  const ocultas = filas.filter((f) => !visibles.includes(f));
  const orden = [...visibles, ...ocultas];

  cuerpo.append(...orden);
  contenedorTarjetas.append(...orden.map((f) => tarjetas.get(f.dataset.id!)!));
  for (const f of orden) {
    const oculto = !visibles.includes(f);
    f.hidden = oculto;
    tarjetas.get(f.dataset.id!)!.hidden = oculto;
  }

  $('#contador')!.textContent = `Mostrando ${visibles.length} de ${filas.length} artículos`;
  const sinResultados = visibles.length === 0;
  $('#vacio')!.hidden = !sinResultados;
  $('#vista-tabla')!.hidden = estado.vista !== 'tabla' || sinResultados;
  $('#vista-tarjetas')!.hidden = estado.vista !== 'tarjetas' || sinResultados;

  // Controles reflejan el estado.
  $$('[data-chip-estado]').forEach((b) => b.setAttribute('aria-pressed', String(estado.estados.has(b.dataset.chipEstado!))));
  $('#chip-problemas')!.setAttribute('aria-pressed', String(estado.soloProblemas));
  $$('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === estado.vista)));
  $<HTMLSelectElement>('#orden')!.value = `${estado.orden.campo}-${estado.orden.dir}`;
  $<HTMLSelectElement>('#categoria')!.value = estado.categoria;
  $$('[data-th-orden]').forEach((th) => {
    const activo = th.dataset.thOrden === estado.orden.campo;
    th.setAttribute('aria-sort', activo ? (estado.orden.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    th.querySelector('[data-flecha]')!.textContent = activo ? (estado.orden.dir === 'asc' ? '▲' : '▼') : '';
  });
}

function limpiar() {
  estado.busqueda = '';
  estado.categoria = '';
  estado.estados.clear();
  estado.soloProblemas = false;
  $<HTMLInputElement>('#busqueda')!.value = '';
  render();
}

function alternarEstado(e: string) {
  if (estado.estados.has(e)) estado.estados.delete(e);
  else estado.estados.add(e);
  render();
}

/** Los indicadores aplican un filtro único (reemplaza los demás) para que el resultado sea el número que se ve. */
function aplicarAccion(accion: string) {
  limpiar();
  if (accion.startsWith('estados:')) accion.slice(8).split(',').forEach((e) => estado.estados.add(e));
  if (accion === 'problemas') estado.soloProblemas = true;
  render();
  $('#contador')!.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function cambiarVista(v: Vista) {
  estado.vista = v;
  guardar('vista', v);
  render();
}

function ordenarPor(campo: Campo) {
  estado.orden = {
    campo,
    dir: estado.orden.campo === campo && estado.orden.dir === 'asc' ? 'desc' : 'asc',
  };
  render();
}

/* ------------------------------------------------------------------ Modal de detalle */

const modal = $<HTMLDialogElement>('#modal')!;
const contenido = $('#modal-contenido')!;
const botonVolver = $<HTMLButtonElement>('#modal-volver')!;
const plantillas = new Map($$<HTMLTemplateElement>('template[data-detalle]').map((t) => [t.dataset.detalle!, t]));
const recorrido: string[] = [];

function mostrar(id: string) {
  const plantilla = plantillas.get(id);
  if (!plantilla) return;
  contenido.replaceChildren(plantilla.content.cloneNode(true));
  modal.scrollTop = 0;
  const anterior = recorrido.length > 1 ? plantillas.get(recorrido[recorrido.length - 2]) : undefined;
  botonVolver.hidden = !anterior;
  if (anterior) $('#modal-volver-texto')!.textContent = `Volver a ${anterior.dataset.nombre}`;
  if (!modal.open) modal.showModal();
  $<HTMLElement>('#modal-titulo')?.focus();
}

function abrir(id: string, desdeModal: boolean) {
  if (!plantillas.has(id)) return;
  if (!desdeModal) recorrido.length = 0;
  recorrido.push(id);
  mostrar(id);
}

function volver() {
  recorrido.pop();
  const anterior = recorrido[recorrido.length - 1];
  if (anterior) mostrar(anterior);
}

/* ------------------------------------------------------------------ Tema y ayuda */

const raiz = document.documentElement;
function actualizarTema() {
  const oscuro = raiz.classList.contains('dark');
  $('#btn-tema')!.setAttribute('aria-pressed', String(oscuro));
  $('#icono-tema')!.textContent = oscuro ? '☾' : '☀';
  $('#texto-tema')!.textContent = oscuro ? 'Tema oscuro' : 'Tema claro';
}

function alternarAyuda(mostrar: boolean) {
  raiz.classList.toggle('sin-ayuda', !mostrar);
  guardar('ayuda', mostrar ? '1' : '0');
  $('#btn-ayuda')!.setAttribute('aria-expanded', String(mostrar));
}

/* ------------------------------------------------------------------ Eventos (delegados) */

document.addEventListener('click', (ev) => {
  const t = ev.target as HTMLElement;

  const abrirBtn = t.closest<HTMLElement>('[data-abrir]');
  if (abrirBtn) return abrir(abrirBtn.dataset.abrir!, !!abrirBtn.closest('#modal'));

  const accion = t.closest<HTMLElement>('[data-accion]');
  if (accion) return accion.dataset.accion === 'limpiar' ? limpiar() : aplicarAccion(accion.dataset.accion!);

  const chip = t.closest<HTMLElement>('[data-chip-estado]');
  if (chip) return alternarEstado(chip.dataset.chipEstado!);

  const vista = t.closest<HTMLElement>('[data-vista]');
  if (vista) return cambiarVista(vista.dataset.vista as Vista);

  const orden = t.closest<HTMLElement>('[data-ordenar]');
  if (orden) return ordenarPor(orden.dataset.ordenar as Campo);

  if (t.closest('#chip-problemas')) {
    estado.soloProblemas = !estado.soloProblemas;
    return render();
  }
  if (t.closest('#limpiar')) return limpiar();

  const alternar = t.closest<HTMLElement>('#alternar-alertas');
  if (alternar) {
    const lista = $('#alertas-resto')!;
    const abierto = lista.hidden;
    lista.hidden = !abierto;
    alternar.setAttribute('aria-expanded', String(abierto));
    alternar.textContent = abierto ? 'Ver solo las 5 más graves' : `Ver las ${alternar.dataset.total} alertas`;
    return;
  }

  if (t.closest('#modal-volver')) return volver();
  if (t.closest('#modal-cerrar') || t === modal) return modal.close(); // clic en el fondo oscuro

  if (t.closest('#btn-tema')) {
    raiz.classList.toggle('dark');
    guardar('tema', raiz.classList.contains('dark') ? 'dark' : 'light');
    return actualizarTema();
  }
  if (t.closest('#btn-ayuda')) return alternarAyuda(raiz.classList.contains('sin-ayuda'));
  if (t.closest('#cerrar-ayuda')) return alternarAyuda(false);

  // Clic en cualquier parte de una fila o tarjeta abre su detalle.
  const item = t.closest<HTMLElement>('[data-item]');
  if (item) abrir(item.dataset.id!, false);
});

$<HTMLInputElement>('#busqueda')!.addEventListener('input', (ev) => {
  estado.busqueda = normalizar((ev.target as HTMLInputElement).value.trim());
  render();
});
$('#categoria')!.addEventListener('change', (ev) => {
  estado.categoria = (ev.target as HTMLSelectElement).value;
  render();
});
$('#orden')!.addEventListener('change', (ev) => {
  const [campo, dir] = (ev.target as HTMLSelectElement).value.split('-');
  estado.orden = { campo: campo as Campo, dir: dir as 'asc' | 'desc' };
  render();
});
modal.addEventListener('close', () => {
  recorrido.length = 0;
  contenido.replaceChildren();
});

/* ------------------------------------------------------------------ Inicio */

const vistaGuardada = leer('vista');
if (vistaGuardada === 'tabla' || vistaGuardada === 'tarjetas') estado.vista = vistaGuardada;
actualizarTema();
$('#btn-ayuda')!.setAttribute('aria-expanded', String(!raiz.classList.contains('sin-ayuda')));
render();
