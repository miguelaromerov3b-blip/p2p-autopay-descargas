// Datos de la pagina desde Supabase (proyecto "p2pautopay", tablas web_*).
// La llave publicable solo puede leer planes, videos y ajustes, y solo puede
// insertar descargas: no lee lo que mandan otros visitantes.
// Si Supabase no responde, la pagina se queda con el contenido escrito en el HTML.
const SUPABASE_URL = "https://zgkicomjnrgtjhnjtrxm.supabase.co/rest/v1";
const SUPABASE_LLAVE = "sb_publishable_N-SIwaLCYvcD2CBh2HO9MA_suMsJFWW";
const CABECERAS = { apikey: SUPABASE_LLAVE, "Content-Type": "application/json" };

async function leer(tabla, consulta) {
  const r = await fetch(`${SUPABASE_URL}/${tabla}?${consulta}`, { headers: CABECERAS });
  if (!r.ok) throw new Error(`${tabla}: ${r.status}`);
  return r.json();
}

async function insertar(tabla, fila, opciones = {}) {
  const r = await fetch(`${SUPABASE_URL}/${tabla}`, {
    method: "POST",
    headers: { ...CABECERAS, Prefer: "return=minimal" },
    body: JSON.stringify(fila),
    ...opciones,
  });
  if (!r.ok) throw new Error(`${tabla}: ${r.status}`);
}

function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

function precio(plan) {
  return `$${Number(plan.precio_usdt).toLocaleString("es-VE", { maximumFractionDigits: 2 })}`;
}

// Precio y periodo de cada version, en la portada, en las tarjetas y en la lista de Licencias.
const PLANES_WEB = ["ilimitada", "verificados"];
async function cargarPlanes() {
  const planes = (await leer("web_planes", "select=id,nombre,precio_usdt,periodo&order=orden"))
    .filter((p) => PLANES_WEB.includes(p.id) && p.precio_usdt != null);
  for (const p of planes) {
    document.querySelectorAll(`[data-precio="${p.id}"]`).forEach((el) => { el.textContent = precio(p); });
    document.querySelectorAll(`[data-periodo="${p.id}"]`).forEach((el) => { el.textContent = p.periodo || ""; });
    const opcion = document.querySelector(`#solicitud-plan option[value="${p.id}"]`);
    if (opcion) opcion.textContent = `${p.nombre} · ${precio(p)} ${p.periodo || ""}`;
  }
}

// Videos publicados en esta misma pagina (carpeta videos/, portada .jpg con el mismo nombre).
// Si web_videos trae enlace de YouTube para uno, se muestra ese enlace en su lugar.
const VIDEOS_PROPIOS = {
  "instalar": "videos/1-instalar-y-configurar",
  "primer-pago": "videos/2-tu-primer-pago",
  "posicionamiento": "videos/3-posicionamiento-y-calculadora",
  "telegram": "videos/4-telegram-y-revision",
};

// Los cuatro videos ya vienen en el HTML; el que tenga youtube_url se cambia por su enlace.
async function cargarVideos() {
  const videos = (await leer("web_videos", "select=id,titulo,youtube_url&order=orden"))
    .filter((v) => VIDEOS_PROPIOS[v.id] && v.youtube_url);
  for (const v of videos) {
    const video = document.querySelector(`#lista-videos video[src="${VIDEOS_PROPIOS[v.id]}.mp4"]`);
    if (!video) continue;
    const enlace = crear("a");
    enlace.href = v.youtube_url;
    enlace.target = "_blank";
    enlace.rel = "noopener";
    const portada = crear("img");
    portada.src = video.poster;
    portada.alt = `Ver en YouTube: ${v.titulo}`;
    enlace.append(portada);
    video.replaceWith(enlace);
  }
}

// Convierte el contacto de ventas ("@usuario" o "t.me/usuario") en un enlace que abre
// el chat con un mensaje ya escrito. Telegram es el unico contacto para licencias:
// cualquier otro valor se ignora y queda CONTACTO_FIJO.
const MENSAJE_CONTACTO = "Hola, vengo de la página de P2P AutoPay y quiero información sobre la licencia{plan}.";

function enlaceContacto(valor, mensaje) {
  const texto = String(valor).trim();
  const escrito = encodeURIComponent(mensaje);
  const telegram = /^(?:@|(?:https?:\/\/)?t\.me\/)([A-Za-z0-9_]{4,})$/.exec(texto);
  if (telegram) return { href: `https://t.me/${telegram[1]}?text=${escrito}` };
  return null;
}

// Nombre del plan elegido en Licencias ("No verificados", "Verificados").
function planElegido() {
  const opcion = document.getElementById("solicitud-plan")?.selectedOptions[0];
  return opcion ? opcion.textContent.split("·")[0].trim() : "";
}

// Contacto de ventas de siempre; web_ajustes.contacto_ventas lo puede cambiar.
const CONTACTO_FIJO = "@p2pautopay";

// Pone el enlace en todos los botones de contacto (cabecera, cada app, Licencias
// y el flotante). Cada boton puede nombrar su plan con data-contacto-plan; si no,
// toma el elegido en Licencias (que sigue a la version que se esta viendo). Los de
// servicio al cliente traen su mensaje en data-mensaje. El de Licencias (data-contacto-solicitud) agrega
// el codigo de la PC si el visitante lo escribio.
let contactoActual = { valor: CONTACTO_FIJO, plantilla: MENSAJE_CONTACTO };

function enlaceDe(el, { valor, plantilla }) {
  const plan = el.dataset.contactoPlan || planElegido();
  if (el.dataset.mensaje) return enlaceContacto(valor, el.dataset.mensaje.replace("{version}", plan));
  let mensaje = plantilla.replace("{plan}", plan ? ` de ${plan}` : "");
  const codigo = document.getElementById("solicitud-codigo").value.trim().toUpperCase();
  if ("contactoSolicitud" in el.dataset && codigo) mensaje += ` El código de mi PC es ${codigo}.`;
  return enlaceContacto(valor, mensaje);
}

function enlazarContacto(nuevo) {
  if (!enlaceDe(document.body, nuevo)) return;
  contactoActual = nuevo;
  document.querySelectorAll("[data-contacto]").forEach((el) => { el.href = enlaceDe(el, nuevo).href; });
}

// Al pulsar, el mensaje toma el plan y el codigo que haya en ese momento.
function prepararContacto() {
  enlazarContacto(contactoActual);
  document.getElementById("solicitud").addEventListener("input", () => enlazarContacto(contactoActual));
  document.addEventListener("edicion", () => setTimeout(() => enlazarContacto(contactoActual)));
  document.addEventListener("click", (e) => {
    const el = e.target.closest("a[data-contacto]");
    if (el) el.href = enlaceDe(el, contactoActual).href;
  });
}

// Ordenes que el bot ha pagado de verdad. La cifra sale de web_ajustes
// (ordenes_pagadas = numero entero, ordenes_pagadas_fecha = AAAA-MM-DD);
// sin una cifra valida, la linea queda escondida.
function mostrarOrdenesPagadas(cifra, fecha) {
  const total = Number(cifra);
  if (!Number.isInteger(total) || total <= 0) return;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(fecha || "") ? new Date(`${fecha}T12:00:00`) : null;
  document.querySelectorAll("[data-ordenes]").forEach((el) => {
    el.querySelector("[data-ordenes-cifra]").textContent = total.toLocaleString("es-VE");
    el.querySelector("[data-ordenes-fecha]").textContent = dia
      ? `Contadas hasta el ${dia.toLocaleDateString("es-VE", { day: "numeric", month: "long", year: "numeric" })}` : "";
    el.hidden = false;
  });
}

async function cargarAjustes() {
  const filas = await leer("web_ajustes", "select=clave,valor");
  const ajustes = Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
  if (ajustes.medios_pago) {
    document.querySelectorAll("[data-medios-pago]").forEach((el) => { el.textContent = ajustes.medios_pago; });
  }
  mostrarOrdenesPagadas(ajustes.ordenes_pagadas, ajustes.ordenes_pagadas_fecha);
  enlazarContacto({ valor: ajustes.contacto_ventas || CONTACTO_FIJO, plantilla: ajustes.mensaje_contacto || MENSAJE_CONTACTO });
}

// Los botones de descarga bajan el instalador directo: de las versiones publicadas
// en GitHub se toma la mas nueva y se pone el enlace de su .exe. Si GitHub no
// responde, el boton sigue llevando a la pagina de la ultima version.
async function enlazarInstalador() {
  const versiones = await leerVersiones();
  const ediciones = [
    { tipo: "no-verificados", etiqueta: /^v(\d+\.\d+\.\d+)$/, marca: "P2PAutoPay-Setup", selector: "[data-version]" },
    { tipo: "verificados", etiqueta: /^verificados-v(\d+\.\d+\.\d+)$/, marca: "P2PAutoPay-Verificados-Setup", selector: "[data-version-verificados]" },
  ];
  for (const { tipo, etiqueta, marca, selector } of ediciones) {
    const candidatas = versiones.flatMap((version) => {
      const numero = etiqueta.exec(version.tag_name)?.[1];
      if (!numero) return [];
      const exe = (version.assets || []).find((a) => a.name === `${marca}-${numero}.exe` && a.state === "uploaded");
      return exe ? [{ numero, url: exe.browser_download_url }] : [];
    });
    const actual = candidatas.sort((a, b) => b.numero.localeCompare(a.numero, "en", { numeric: true }))[0];
    if (!actual) continue;
    document.querySelectorAll(`a[data-descarga="${tipo}"]`).forEach((a) => { a.href = actual.url; });
    document.querySelectorAll(selector).forEach((el) => { el.textContent = actual.numero; });
  }
}

// Todas las versiones publicadas (una sola consulta a GitHub para el contador
// y para las novedades).
let versionesPublicadas = null;
function leerVersiones() {
  versionesPublicadas ??= fetch("https://api.github.com/repos/miguelaromerov3b-blip/p2p-autopay-descargas/releases?per_page=100", {
    headers: { Accept: "application/vnd.github+json" },
  }).then((r) => {
    if (!r.ok) throw new Error(`versiones: ${r.status}`);
    return r.json();
  }).then((lista) => lista.filter((v) => !v.draft && !v.prerelease && v.published_at));
  return versionesPublicadas;
}

// Total publico de descargas: suma lo que GitHub cuenta de cada .exe publicado,
// en todas las versiones. Si GitHub no responde, el contador queda escondido.
async function mostrarTotalDescargas() {
  const versiones = await leerVersiones();
  const total = versiones.flatMap((v) => v.assets || [])
    .filter((a) => a.name.toLowerCase().endsWith(".exe"))
    .reduce((suma, a) => suma + (a.download_count || 0), 0);
  if (!total) return;
  document.querySelectorAll("[data-descargas]").forEach((el) => { el.textContent = total.toLocaleString("es-VE"); });
  document.querySelectorAll("[data-contador]").forEach((el) => { el.hidden = false; });
}

// Novedades: las notas de cada version tal como se publican en GitHub, la mas
// nueva arriba, una lista por app. Los titulos, las lineas tecnicas y la que
// solo repite el numero no se muestran.
const LINEA_INTERNA = /^#|^versi[oó]n\s+\d|supabase|app_reportes|python|mantis|patron del correo/i;
const MAX_NOTAS = 5;          // lineas por version
const MAX_ANTERIORES = 6;     // versiones viejas en "Ver versiones anteriores"
const MAX_LARGO = 320;        // letras por linea; las notas viejas eran largas

function notasDe(version) {
  return String(version.body || "").split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*]\s*/, "").replace(/`/g, "").trim())
    .filter((l) => l && !LINEA_INTERNA.test(l))
    .slice(0, MAX_NOTAS)
    .map((l) => (l.length > MAX_LARGO ? `${l.slice(0, l.lastIndexOf(" ", MAX_LARGO))}…` : l));
}

function tarjetaCambio(version, reciente) {
  const li = crear("li", reciente ? "cambio reciente" : "cambio");
  const cabeza = crear("div", "cambio-cabeza");
  const numero = String(version.tag_name || "").replace(/^(verificados-)?v/, "");
  const fecha = new Date(version.published_at).toLocaleDateString("es-VE", { day: "numeric", month: "short", year: "numeric" });
  cabeza.append(crear("strong", null, `Versión ${numero}`), crear("span", "cambio-fecha", fecha));
  if (reciente) cabeza.append(crear("span", "nueva", "Nueva"));
  const lista = crear("ul");
  lista.append(...notasDe(version).map((n) => crear("li", null, n)));
  li.append(cabeza, lista);
  return li;
}

function pintarNovedades(versiones, app) {
  const conNotas = versiones
    .sort((a, b) => new Date(b.published_at) - new Date(a.published_at))
    .filter((v) => notasDe(v).length);
  if (!conNotas.length) return;
  const recientes = conNotas.slice(0, 3);
  const viejas = conNotas.slice(3, 3 + MAX_ANTERIORES);
  const lista = document.getElementById(`cambios-${app}`);
  lista.replaceChildren(...recientes.map((v, i) => tarjetaCambio(v, i === 0)));
  lista.hidden = false;
  const anteriores = document.getElementById(`anteriores-${app}`);
  if (viejas.length) {
    anteriores.querySelector(".cambios").replaceChildren(...viejas.map((v) => tarjetaCambio(v, false)));
    anteriores.hidden = false;
  }
}

async function mostrarNovedades() {
  const versiones = await leerVersiones();
  const esVerificados = (v) => String(v.tag_name || "").startsWith("verificados-");
  pintarNovedades(versiones.filter((v) => !esVerificados(v)), "no-verificados");
  pintarNovedades(versiones.filter(esVerificados), "verificados");
}

function contarDescargas() {
  document.querySelectorAll("a[data-descarga]").forEach((a) => {
    a.addEventListener("click", () => {
      insertar("web_descargas", { origen: a.dataset.descarga }, { keepalive: true }).catch(() => {});
    });
  });
}

contarDescargas();
prepararContacto();
Promise.allSettled([enlazarInstalador(), mostrarTotalDescargas(), mostrarNovedades(), cargarPlanes(), cargarVideos(), cargarAjustes()]);
