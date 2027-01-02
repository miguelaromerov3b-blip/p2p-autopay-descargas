import { leerCodigo } from "./cifrado.js";
import { Fallo, leer, olvidar, pedir, vincular } from "./enlace.js";

const CADA_MS = 5000;            // con una pantalla abierta
const BLOQUEO_MS = 2 * 60000;    // tiempo fuera de la página antes de volver a pedir el PIN
const app = document.getElementById("app");
const hoja = document.getElementById("hoja");
let vinculo = null, sesion = null, pc = "";
let pantalla = "inicio", filtro = { ordenes: "ahora", finanzas: "semana" };
let vistos = {}, reloj = null, turno = 0, ocultoDesde = 0, pendientes = 0, dedo = false;
addEventListener("pointerdown", () => { dedo = true; }, true);
for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => setTimeout(() => { dedo = false; }, 50), true);

// ---- piezas (todo texto entra como texto, nunca como HTML)
function h(que, atr, ...hijos) {
  const [etiqueta, ...clases] = que.split("."), e = document.createElement(etiqueta || "div");
  if (clases.length) e.className = clases.join(" ");
  for (const [k, v] of Object.entries(atr || {})) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...hijos.flat().filter((x) => x != null && x !== false));
  return e;
}
function icono(trazo, lado = 22) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const [k, v] of Object.entries({ width: lado, height: lado, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  p.setAttribute("d", trazo); s.append(p);
  return s;
}
const num = (v, d = 2) => v == null ? "–" : Number(v).toLocaleString("es-VE", { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always" }).replace("-", "−");
const bs = (v) => `Bs ${num(v)}`;
const usdt = (v) => v == null ? "" : `${num(v)} USDT`;
function hora(t) {
  if (!t) return "";
  const d = new Date(t), hoy = new Date().toDateString() === d.toDateString();
  return d.toLocaleString("es-VE", hoy ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit" });
}
const diaCorto = (s) => { const [, m, d] = s.split("-"); return `${+d}/${+m}`; };
const MENU = [["inicio", "Inicio", "M4 11 12 4l8 7v9h-5v-6H9v6H4z"], ["ordenes", "Órdenes", "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"],
  ["anuncios", "Anuncios", "M5 20v-7M12 20V4M19 20v-11"], ["finanzas", "Finanzas", "M3 17l6-6 4 4 8-9M15 6h6v6"]];

// ---- pantallas
const PINTAR = {
  inicio(d) {
    const a = d.anuncios, lados = a.lados.map((l) => `${l.lado === "COMPRA" ? "compra" : "venta"} ${l.mas ? "+" : ""}${l.puesto}º`).join(", ");
    const linea = (nombre, bien, texto) => h("div.linea", null, h(`span.punto.${bien ? "bien" : "mal"}`, null, h("span", null, nombre)), h(`strong.${bien ? "bien" : "mal"}`, null, texto));
    return [
      h("section.dorada.con-robot", null, h("div", null, "Ganancia de hoy", h("div.cifra", null, d.hoy ? num(d.hoy.ganancia_usdt) : "–"), d.hoy ? `USDT, unos Bs ${num(d.hoy.ganancia_bs, 0)}` : "Sin datos de hoy"), h("img", { src: "robot.svg", alt: "" })),
      d.atencion_total ? h("section.clara", null, h("h2", null, "Necesita de ti"),
        d.atencion.slice(0, 3).map(filaAtencion),
        d.atencion_total > 3 && h("button.item", { onclick: () => ir("ordenes") }, h("strong", null, `Ver las ${d.atencion_total}`), "")) : h("section.caja", null, h("strong", null, "No hay nada pendiente de ti.")),
      a.alerta || a.error ? h("p.aviso", null, a.alerta || a.error) : null,
      h("section.caja", null,
        linea(d.banco.nombre || "Banco", d.banco.conectado, d.banco.conectado ? "Conectado" : "Sin sesión"),
        linea("Bot de pagos", d.pagos, d.pagos ? "Trabajando" : "Detenido"),
        linea("Anuncios", a.disponible && a.activo, !a.disponible ? "Sin datos" : !a.activo ? "Detenidos" : !a.real ? "En prueba" : lados ? lados[0].toUpperCase() + lados.slice(1) : "Calculando puesto")),
      h("div.dos", null,
        h("section.caja", null, h("div.suave", null, "Compras hoy"), h("div.cifra", null, d.hoy ? d.hoy.compras : "–"), h("div.chico.suave", null, `${d.compras_en_cola} en cola`)),
        h("section.caja", null, h("div.suave", null, "Ventas hoy"), h("div.cifra", null, d.hoy ? d.hoy.ventas : "–"), h("div.chico.suave", null, `${d.ventas_esperando} esperando pago`))),
    ];
  },
  ordenes(d) {
    const cual = filtro.ordenes, filas = cual === "ahora" ? d.marcha : d[cual];
    return [
      opciones("ordenes", [["ahora", "Ahora"], ["compras", "Compras"], ["ventas", "Ventas"]]),
      d.aviso ? h("p.aviso", null, d.aviso) : null,
      cual === "ahora" && d.atencion.length ? h("section.clara", null, h("h2", null, "Necesita de ti"), d.atencion.map(filaAtencion)) : null,
      h("section.caja", null, h("h2", null, { ahora: "En marcha", compras: "Últimas compras pagadas", ventas: "Ventas de las últimas 24 horas" }[cual]),
        filas.length ? filas.map(filaOrden) : h("p.suave", null, cual === "ahora" ? "No hay órdenes en marcha." : "Todavía no hay ninguna.")),
    ];
  },
  anuncios(d) {
    if (!d.disponible) return [h("p.aviso", null, "La PC no pudo leer tus anuncios. Revisa que la app esté abierta completa.")];
    return [
      d.alerta || d.error ? h("p.aviso", null, d.alerta || d.error) : null,
      h("section.caja", null, h("h2", null, "Estrategia"),
        h("div.linea", null, h("span.suave", null, "Activa"), h("strong", null, d.activo ? d.nombre || "Sí" : "Ninguna")),
        d.activo && !d.real ? h("div.linea", null, h("span.suave", null, "Modo"), h("strong", null, "Prueba, anuncios apagados")) : null,
        d.ganancia_ciclo_bs != null ? h("div.linea", null, h("span.suave", null, "Deja por ciclo"), h("strong", null, bs(d.ganancia_ciclo_bs))) : null,
        d.activo ? h("div.linea", null, h("span.suave", null, "Ciclos hechos"), h("strong", null, d.ciclos_meta ? `${d.ciclos_hechos} de ${d.ciclos_meta}` : String(d.ciclos_hechos ?? 0))) : null,
        d.activo && d.haciendo ? h("p.chico.suave.aparte", null, d.haciendo) : null),
      d.lados.map((l) => h("section.caja", null, h("div.lado-cab", null, h("h2", null, l.lado === "COMPRA" ? "Compra" : "Venta"), h("span.cifra.oro", null, `${l.mas ? "+" : ""}${l.puesto}º`), h("span.suave", null, `de ${l.de}${l.mas ? " o más" : ""}`), h(`span.${l.conectado ? "bien" : "mal"}`, null, l.conectado ? "En línea" : "Apagado")),
        h("p.chico.suave", null, `Tu precio: ${num(l.precio, 3)}`),
        l.primeros.map((f) => h(`div.puesto${f.mio ? ".mio" : ""}`, null, h("span", null, `${f.puesto}º`), h("span", null, f.mio ? "Tu anuncio" : f.nick), h("span", null, num(f.precio, 3)))))),
      d.activo && !d.lados.length ? h("p.suave", null, "Calculando tu puesto con la próxima lectura del mercado.") : null,
    ];
  },
  finanzas(d) {
    const arriba = opciones("finanzas", [["hoy", "Hoy"], ["semana", "7 días"], ["mes", "Este mes"]]);
    if (!d.disponible) return [arriba, h("p.aviso", null, d.motivo || "No hay datos de finanzas.")];
    const c = d.en_curso;
    return [
      arriba,
      h("section.dorada", null, "Ganancia neta", h("div.cifra", null, `${num(d.ganancia_usdt)} USDT`), `Unos Bs ${num(d.ganancia_bs, 0)}`),
      d.dias.length > 1 ? h("section.caja", null, h("h2", null, "Ganancia por día, en USDT"), grafico(d.dias)) : null,
      h("div.dos", null,
        h("section.caja", null, h("div.suave", null, "Ciclos completos"), h("div.cifra", null, d.ciclos), h("div.mini.suave", null, c ? "Uno en curso" : "Ninguno en curso")),
        h("section.caja", null, h("div.suave", null, "Retorno"), h("div.cifra", null, d.roi_pct == null ? "–" : `${num(d.roi_pct)} %`), h("div.mini.suave", null, d.base_roi === "capital" ? `Sobre ${num(d.capital_usdt, 0)} USDT` : "Sobre lo que moviste"))),
      h("section.caja", null, h("div.linea", null, h("span.suave", null, "Compras y ventas"), h("strong", null, `${d.compras} y ${d.ventas}`)), h("div.linea", null, h("span.suave", null, "Gastos"), h("strong", null, usdt(d.gastos_usdt)))),
      c ? h("section.caja", null, h("div.linea", null, h("strong", null, `Ciclo ${c.numero} en curso`), h(`strong.${c.ganancia_usdt < 0 ? "mal" : "bien"}`, null, `${c.ganancia_usdt > 0 ? "+" : ""}${usdt(c.ganancia_usdt)}`)),
        h("div.chico.suave", null, `Vendido ${num(c.vendido_usdt, 0)} de ${num(c.meta_usdt ?? c.comprado_usdt, 0)} USDT`), progreso(c.pct_vendido)) : null,
    ];
  },
};
function opciones(cual, xs) {
  return h("div.opciones", null, xs.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(filtro[cual] === v), onclick: () => {
    filtro[cual] = v;
    if (cual === "finanzas") { delete vistos.finanzas; pintar(); refrescar(); } else pintar();
  } }, t)));
}
function progreso(pct) {
  const i = h("i"); i.style.width = `${Math.min(100, Math.max(0, pct || 0))}%`;
  return h("div.progreso", null, i);
}
function grafico(dias) {
  const arriba = Math.max(0, ...dias.map((d) => d.usdt)), abajo = Math.min(0, ...dias.map((d) => d.usdt));
  const alto = 190 - 22 - (abajo < 0 ? 22 : 0), px = alto / (arriba - abajo || 1), cero = (abajo < 0 ? 22 : 0) - abajo * px, pocos = dias.length <= 10;
  const caja = h("div.barras", { role: "img", "aria-label": dias.map((d) => `${diaCorto(d.dia)}: ${num(d.usdt)}`).join("; ") }, dias.map((d) => {
    const i = h(`i${d.usdt < 0 ? ".menos" : ""}`), largo = Math.max(2, Math.abs(d.usdt) * px), base = d.usdt < 0 ? cero - largo : cero;
    i.style.height = `${largo}px`; i.style.bottom = `${base}px`;
    const s = pocos ? h("span", null, num(d.usdt, 1)) : null;
    if (s) s.style.bottom = `${d.usdt < 0 ? base - 20 : base + largo + 1}px`;
    return h("div.barra", null, i, s);
  }));
  const cuales = pocos ? dias : [dias[0], dias[dias.length >> 1], dias.at(-1)];
  return h("div", null, caja, h(`div.fechas${pocos ? ".todas" : ""}`, null, cuales.map((d) => h("span", null, diaCorto(d.dia)))));
}
const ESTADO_COMPRA = { PROCESANDO: "Pagando", PENDIENTE: "En cola", COMPLETADA: "Pagada", REVISION: "En revisión" };
const ESTADO_VENTA = { 1: "Esperando pago", 2: "Por liberar", 3: "En apelación" };
const estadoDe = (o) => o.tipo === "compra" ? ESTADO_COMPRA[o.estado] || o.estado : o.resultado ? o.resultado[0].toUpperCase() + o.resultado.slice(1) : ESTADO_VENTA[o.estado] || "";
function filaAtencion(o) {
  const titulo = o.tipo === "compra" ? "Una compra en revisión" : o.revision ? "Una venta en revisión" : o.estado === 3 ? "Una venta en apelación" : "Una venta por liberar";
  return h("button.item", { type: "button", onclick: () => detalle(o) }, h("span", null, h("strong", null, titulo), h("span.chico.suave", null, [bs(o.bs), usdt(o.usdt)].filter(Boolean).join(", "))), h("span.chico.suave", null, hora(o.hora)));
}
function filaOrden(o) {
  return h("button.item", { type: "button", onclick: () => detalle(o) },
    h("span", null, h("strong", null, `${o.tipo === "compra" ? "Compra a" : "Venta a"} ${o.quien || "…" + o.orden}`), h("span.chico.suave", null, [usdt(o.usdt), hora(o.hora)].filter(Boolean).join(", "))),
    h("span", null, h("strong", null, bs(o.bs)), h(`span.chico.${o.estado === "PROCESANDO" ? "oro" : "suave"}`, null, estadoDe(o))));
}

// ---- detalle de una orden
function abrirHoja(titulo, ...hijos) {
  hoja.replaceChildren(h("div.hoja-cab", null, h("h2", { id: "hoja-titulo" }, titulo), h("button.cuadro", { type: "button", "aria-label": "Cerrar", onclick: () => hoja.close() }, icono("M6 6l12 12M18 6L6 18"))), ...hijos.filter(Boolean));
  if (!hoja.open) hoja.showModal();
}
hoja.addEventListener("click", (e) => { if (e.target === hoja) hoja.close(); });
hoja.addEventListener("close", () => hoja.replaceChildren());
function detalle(o) {
  const dato = (a, b) => b ? h("div.linea", null, h("span.suave", null, a), h("strong", null, b)) : null;
  const ver = h("button.boton.otro", { type: "button", onclick: async () => {
    ver.disabled = true; ver.textContent = "Trayendo el comprobante…";
    try {
      const { datos } = await pedir(vinculo, { que: "comprobante", sesion, tipo: o.tipo, id: o.id });
      ver.replaceWith(datos.disponible ? h("img.comprobante", { src: `data:image/jpeg;base64,${datos.jpeg}`, alt: "Comprobante" }) : h("p.suave", null, "Esta orden no tiene comprobante."));
    } catch (err) { ver.disabled = false; ver.textContent = "Ver comprobante"; manejar(err); }
  } }, "Ver comprobante");
  abrirHoja(`${o.tipo === "compra" ? "Compra" : "Venta"} …${o.orden}`,
    h("section.clara", null, h("strong", null, estadoDe(o)), h("div.cifra.grande", null, bs(o.bs)), h("div.suave", null, [usdt(o.usdt), o.quien].filter(Boolean).join(", "))),
    o.motivo ? h("p.aviso", null, o.motivo) : null,
    h("section.caja", null, dato("Hora", hora(o.hora)), o.banco ? dato("En el banco", o.banco.titulo) : null, (o.banco?.datos || []).map(([a, b]) => dato(a, String(b))), dato("Orden de Binance", "…" + o.orden)),
    o.tipo === "venta" ? !o.resultado && o.estado !== 1 && ver : o.comprobante && ver,
    o.motivo || o.estado === 2 ? h("p.chico.suave", null, "Por ahora esto se resuelve en la PC.") : null);
}

// ---- marco y lectura
function pintar() {
  const d = vistos[pantalla], nombre = MENU.find((m) => m[0] === pantalla)[1];
  if (d?.atencion) pendientes = d.atencion_total ?? d.atencion.length;
  const donde = scrollY, foco = [...app.querySelectorAll("button")].indexOf(document.activeElement);
  app.replaceChildren(
    h("header", null, h("img", { src: "icono.svg", alt: "" }), h("div", null, h("h1", null, nombre), h("div.mini.suave", { id: "cuando" }, pc)),
      h("button.cuadro", { type: "button", "aria-label": "Este teléfono", onclick: esteTelefono }, icono("M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"))),
    h("main", null, h("p.aviso", { id: "fallo", role: "status", hidden: true }), d ? PINTAR[pantalla](d).flat().filter(Boolean) : h("p.suave", null, "Leyendo tu PC…")),
    h("nav", { "aria-label": "Pantallas" }, MENU.map(([v, t, i]) => h("button", { type: "button", "aria-current": v === pantalla && "page", onclick: () => ir(v) }, icono(i), h("span", null, t), v === "ordenes" && pendientes ? h("b", { "aria-label": `${pendientes} pendientes` }, pendientes > 9 ? "9+" : pendientes) : null))));
  if (foco >= 0) app.querySelectorAll("button")[foco]?.focus({ preventScroll: true });
  scrollTo(0, donde);
  edad();
}
function ir(v) { pantalla = v; scrollTo(0, 0); pintar(); refrescar(); }
function edad() {
  const c = document.getElementById("cuando"), t = vistos[pantalla]?.leido;
  if (!c || !t) return;
  const s = Math.round((Date.now() - t) / 1000);
  c.textContent = `${pc}, ${s < 8 ? "al día" : s < 90 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`}`;
}
setInterval(edad, 1000);
async function refrescar() {
  clearTimeout(reloj);
  const mio = ++turno, cual = pantalla;
  if (!sesion || document.hidden) return;
  try {
    const { datos } = await pedir(vinculo, { que: cual, sesion, ...(cual === "finanzas" && { periodo: filtro.finanzas }) });
    if (mio !== turno) return;
    const texto = JSON.stringify(datos), antes = vistos[cual]?.texto;
    vistos[cual] = { ...datos, texto, leido: Date.now() };
    const f = document.getElementById("fallo");
    if (f) f.hidden = true;
    // sin cambios no se repinta; con el dedo puesto, se espera a la próxima lectura
    if (antes !== texto) { if (dedo && antes != null) vistos[cual].texto = ""; else pintar(); }
  } catch (err) { if (mio === turno) manejar(err); }
  if (mio === turno && sesion) reloj = setTimeout(refrescar, CADA_MS);
}
function manejar(err) {
  if (!(err instanceof Fallo)) console.error(err);
  if (err.tipo === "sesion") { entrar("Escribe tu PIN para seguir."); return; }
  if (err.tipo === "desvinculado" || err.tipo === "bloqueado") { salir(err.tipo === "bloqueado" ? "Cinco PIN equivocados. Por seguridad hay que vincular este teléfono otra vez." : "Este teléfono ya no está vinculado con tu PC."); return; }
  const f = document.getElementById("fallo");
  if (f) { f.textContent = err instanceof Fallo ? err.message : "Algo salió mal en esta página. Ciérrala y ábrela otra vez."; f.hidden = false; }
}
async function salir(motivo) {
  cerrarSesion();
  if (vinculo) vinculo.fuera = true;
  vinculo = null;
  await olvidar();
  pantallaVincular(motivo);
}
function cerrarSesion() { sesion = null; vistos = {}; pendientes = 0; turno++; clearTimeout(reloj); if (hoja.open) hoja.close(); }
function esteTelefono() {
  const quitar = h("button.boton.otro.mal", { type: "button", onclick: () => {
    if (quitar.dataset.seguro) { salir("Este teléfono ya no guarda nada de tu PC. Quítalo también en Ajustes, Teléfono."); return; }
    quitar.dataset.seguro = "1"; quitar.textContent = "Tocar otra vez para desvincular";
  } }, "Desvincular este teléfono");
  abrirHoja("Este teléfono", h("p.suave", null, `Vinculado con ${pc}. Las claves del banco y de Binance se cambian solo en la PC.`),
    h("button.boton", { type: "button", onclick: () => entrar() }, "Bloquear con PIN"), quitar);
}

// ---- PIN
function entrada(...hijos) { app.replaceChildren(h("main.entrada", null, h("img", { src: "robot.svg", alt: "" }), ...hijos)); }
function pedirPin(titulo, texto, alTerminar) {
  let pin = "", ocupado = false;
  const puntos = h("div.puntos", { role: "img" }), nota = h("p.suave", { role: "status" }, texto);
  const pintarPuntos = () => { puntos.replaceChildren(...Array.from({ length: 6 }, (_, i) => h(`i${i < pin.length ? ".lleno" : ""}`))); puntos.setAttribute("aria-label", `${pin.length} de 6 números`); };
  const control = { nota: (t) => { nota.textContent = t; }, limpiar: () => { pin = ""; ocupado = false; pintarPuntos(); } };
  const tocar = (n) => {
    if (ocupado || pin.length > 5) return;
    pin += n; pintarPuntos();
    if (pin.length === 6) { ocupado = true; alTerminar(pin, control); }
  };
  const borrar = () => { if (!ocupado) { pin = pin.slice(0, -1); pintarPuntos(); } };
  const tecla = (n) => h("button.tecla", { type: "button", onclick: () => tocar(n) }, n);
  const teclado = h("div.teclado", null, [..."123456789"].map(tecla), h("span"), tecla("0"), h("button.tecla.borrar", { type: "button", "aria-label": "Borrar", onclick: borrar }, icono("M9 5h12v14H9l-6-7zM12 9l6 6M18 9l-6 6", 26)));
  document.onkeydown = (e) => { if (!teclado.isConnected) { document.onkeydown = null; return; } if (/^\d$/.test(e.key)) tocar(e.key); else if (e.key === "Backspace") borrar(); };
  pintarPuntos();
  entrada(h("div", null, h("h1", null, titulo), nota), puntos, teclado);
}
function abrir(r) { sesion = r.sesion; pc = r.pc; pantalla = "inicio"; vistos = {}; pintar(); refrescar(); }
async function entrar(texto = "Es el PIN que creaste en este teléfono.") {
  cerrarSesion();
  if (!vinculo.con_pin) {
    entrada(h("p.suave", { role: "status" }, "Conectando con tu PC…"));
    try { vinculo.con_pin = (await pedir(vinculo, { que: "hola" })).con_pin; }
    catch (err) { if (err.tipo === "desvinculado") return manejar(err); return reintentar(err); }
    if (!vinculo.con_pin) return crearPin();
  }
  pedirPin("Escribe tu PIN", texto, async (pin, c) => {
    c.nota("Abriendo…");
    try { abrir(await pedir(vinculo, { que: "abrir", pin })); }
    catch (err) {
      if (["bloqueado", "desvinculado"].includes(err.tipo)) return manejar(err);
      c.limpiar(); c.nota(err.tipo === "pin" ? `PIN equivocado. Te ${err.quedan === 1 ? "queda 1 intento" : `quedan ${err.quedan} intentos`}.` : err.message);
    }
  });
}
function crearPin(aviso) {
  pedirPin("Crea tu PIN", aviso || "Seis números. Te lo pedirá cada vez que abras el panel.", (pin) => {
    pedirPin("Repite tu PIN", "Para estar seguros.", async (otro, c) => {
      if (otro !== pin) return crearPin("No coinciden. Empieza otra vez.");
      c.nota("Guardando…");
      try {
        const r = await pedir(vinculo, { que: "crear_pin", pin, nombre: nombreTelefono() });
        vinculo.con_pin = true; abrir(r);
      } catch (err) { if (err.tipo === "desvinculado") manejar(err); else if (err.tipo === "pin") crearPin(err.message); else reintentar(err); }
    });
  });
}
const nombreTelefono = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Teléfono Android" : "Otro equipo";
function reintentar(err) { entrada(h("div", null, h("h1", null, "No pude conectar"), h("p.suave", { role: "status" }, err instanceof Fallo ? err.message : "Algo salió mal. Intenta otra vez.")), h("button.boton", { type: "button", onclick: () => entrar() }, "Intentar otra vez")); }

// ---- vincular
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const comoApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
function pantallaVincular(motivo) {
  if (iOS && !comoApp) {
    // en iPhone el ícono guarda sus datos aparte de Safari: hay que vincular desde el ícono
    entrada(h("div", null, h("h1", null, "Guarda el ícono"), h("p.suave", null, motivo || "Primero ponlo en tu pantalla de inicio:")),
      h("ol", null, h("li", null, "Toca el botón Compartir de Safari."), h("li", null, "Elige «Agregar a inicio»."), h("li", null, "Abre P2P AutoPay desde el ícono nuevo.")));
    return;
  }
  entrada(h("div", null, h("h1", null, "Vincula tu teléfono"), h("p.suave", { role: "status" }, motivo || "En tu PC abre P2P AutoPay Verificados, entra en Ajustes, Teléfono, y pulsa «Mostrar código».")),
    h("button.boton", { type: "button", onclick: escanear }, "Escanear el código"),
    comoApp ? null : h("p.chico.suave", null, "Para tenerlo como app, abre el menú del navegador y elige «Agregar a pantalla principal»."));
}
async function usarCodigo(codigo) {
  entrada(h("div", null, h("h1", null, "Vinculando"), h("p.suave", { role: "status" }, "Un momento, tu PC está confirmando.")));
  try { vinculo = await vincular(codigo); await entrar(); }
  catch (err) { if (!(err instanceof Fallo)) console.error(err); pantallaVincular(err instanceof Fallo ? err.message : "No se pudo vincular. Muestra un código nuevo en la PC."); }
}
async function escanear() {
  const video = h("video", { playsinline: true, muted: true, autoplay: true }), nota = h("p.suave", { role: "status" }, "Apunta al código que sale en tu PC.");
  let flujo = null;
  const parar = () => flujo?.getTracks().forEach((t) => t.stop());
  app.replaceChildren(h("main.entrada", null, h("h1", null, "Escanea el código"), video, nota, h("button.boton.otro", { type: "button", onclick: () => { parar(); pantallaVincular(); } }, "Cancelar")));
  try {
    const [f] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 1280 } } }), cargarLector()]);
    flujo = f;
  } catch { pantallaVincular("No pude usar la cámara. Dale permiso a esta página y vuelve a intentar."); return; }
  if (!video.isConnected) { parar(); return; }
  video.muted = true; video.srcObject = flujo;
  await video.play().catch(() => {});
  const lienzo = document.createElement("canvas"), cx = lienzo.getContext("2d", { willReadFrequently: true });
  const mirar = () => {
    if (!video.isConnected) { parar(); return; }
    if (video.videoWidth) {
      const e = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
      lienzo.width = video.videoWidth * e; lienzo.height = video.videoHeight * e;
      cx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
      const img = cx.getImageData(0, 0, lienzo.width, lienzo.height), leido = self.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      if (leido?.data) {
        const codigo = leerCodigo(leido.data);
        if (codigo) { parar(); usarCodigo(codigo); return; }
        nota.textContent = "Ese código no es de P2P AutoPay.";
      }
    }
    setTimeout(mirar, 150);
  };
  mirar();
}
function cargarLector() {
  if (self.jsQR) return null;
  return new Promise((bien, mal) => document.head.append(h("script", { src: "jsqr.js", onload: bien, onerror: mal })));
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) { ocultoDesde = Date.now(); clearTimeout(reloj); return; }
  if (!sesion) return;
  if (Date.now() - ocultoDesde > BLOQUEO_MS) entrar(); else refrescar();
});

async function empezar() {
  if (self.top !== self) { app.textContent = "Abre el panel directamente."; return; }   // nunca dentro de otra página
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  const codigo = leerCodigo(location.hash);
  if (location.hash) history.replaceState(null, "", location.pathname);
  try { vinculo = (await leer()) || null; }
  catch { entrada(h("p.suave", null, "Este navegador no deja guardar datos. Abre la página fuera del modo privado.")); return; }
  if (codigo && vinculo) entrada(h("div", null, h("h1", null, "Ya está vinculado"), h("p.suave", null, "Usa el código nuevo solo si quieres conectar este teléfono otra vez o con otra PC tuya.")),
    h("button.boton", { type: "button", onclick: () => entrar() }, "Seguir como estaba"), h("button.boton.otro", { type: "button", onclick: () => usarCodigo(codigo) }, "Usar el código nuevo"));
  else if (codigo && !(iOS && !comoApp)) usarCodigo(codigo);
  else if (vinculo) entrar();
  else pantallaVincular();
}
empezar();
