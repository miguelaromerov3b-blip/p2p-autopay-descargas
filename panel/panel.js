/* Panel del negocio de P2PAutoPay.
   Lee y escribe en Supabase (tablas neg_*) con la sesion del dueno: las reglas de la
   base (RLS) solo dejan pasar a la cuenta que esta en neg_duenos. Las licencias se
   firman en el servidor (funcion neg-licencias); la llave nunca llega a esta pagina.
   Todo el texto que viene de la base se pone con textContent (nada de innerHTML). */
(() => {
  "use strict";

  const SUPABASE_URL = "https://zgkicomjnrgtjhnjtrxm.supabase.co";
  const SUPABASE_KEY = "sb_publishable_N-SIwaLCYvcD2CBh2HO9MA_suMsJFWW";
  const ILIMITADA = "9999-12-31";
  const PRECIO = { no_verificados: 80, verificados: 100, prueba: 0, dueno: 0 };
  const NOMBRE_PLAN = { no_verificados: "No verificados", verificados: "Verificados", prueba: "Prueba gratis", dueno: "Dueño", otro: "Otro" };

  // ids de web_planes (formulario de la pagina) -> plan y duracion del panel
  const PLAN_WEB = {
    ilimitada: { plan: "no_verificados", duracion: "ilimitada", nombre: "No verificados" },
    verificados: { plan: "verificados", duracion: "1", nombre: "Verificados" },
    "1m": { plan: "no_verificados", duracion: "1", nombre: "1 mes" },
    "3m": { plan: "no_verificados", duracion: "3", nombre: "3 meses" },
    "6m": { plan: "no_verificados", duracion: "6", nombre: "6 meses" },
    "12m": { plan: "no_verificados", duracion: "12", nombre: "12 meses" },
  };

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "p2pa-negocio" },
  });

  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

  /** el("li", {class: "x"}, "texto", otroNodo) */
  function el(tag, attrs = {}, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const h of hijos.flat()) {
      if (h === null || h === undefined || h === false) continue;
      n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    }
    return n;
  }

  // ---------------------------------------------------------------- fechas y dinero
  const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
  const aFecha = (iso) => { const [a, m, d] = iso.slice(0, 10).split("-").map(Number); return Date.UTC(a, m - 1, d); };
  const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / 86400000);
  const fechaHora = (iso) => new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Caracas" }).format(new Date(iso));
  /** "vence el 28 dic. 2026", o con la hora si es una prueba de 24 h. */
  /** Plan con su app cuando no es obvio: "Prueba gratis · Verificados". */
  const nombrePlan = (l) => (NOMBRE_PLAN[l.plan] || l.plan) +
    ((l.plan === "prueba" || l.plan === "dueno") ? (l.licencia?.startsWith("P2PV1.") ? " · Verificados" : " · No verificados") : "");
  const venceTexto = (l) => l.vence === ILIMITADA ? "sin vencimiento"
    : l.vence_hora ? "vence el " + fechaHora(l.vence_hora) : "vence el " + fechaCorta(l.vence);
  const fechaCorta = (iso) => new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(aFecha(iso));
  const usd = (n) => "$" + Number(n || 0).toLocaleString("es-VE", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const mesClave = (iso) => iso.slice(0, 7);
  const nombreMes = (clave, largo) => new Intl.DateTimeFormat("es-VE", { month: largo ? "long" : "short", year: largo ? "numeric" : undefined, timeZone: "UTC" })
    .format(Date.UTC(+clave.slice(0, 4), +clave.slice(5, 7) - 1, 1));
  function mesesAtras(n) {
    const [a, m] = hoy().split("-").map(Number);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(a, m - 1 - i, 1));
      out.push(d.toISOString().slice(0, 7));
    }
    return out;
  }

  let avisoTimer;
  function avisar(texto) {
    const t = $("#toast");
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar("Copiada. Ya puedes pegarla al cliente");
    } catch {
      avisar("No pude copiar: selecciona el texto y cópialo");
    }
  }

  function ocupado(boton, si, texto) {
    if (si) {
      boton.dataset.texto = boton.textContent;
      boton.disabled = true;
      boton.replaceChildren(el("span", { class: "girando" }, texto || "Un momento"));
    } else {
      boton.disabled = false;
      boton.textContent = boton.dataset.texto || boton.textContent;
    }
  }

  function mostrarError(nodo, texto) {
    nodo.textContent = texto || "";
    nodo.hidden = !texto;
  }

  // ---------------------------------------------------------------- pantallas
  function pantalla(id) {
    for (const p of ["cargando", "entrar", "sin-permiso", "panel"]) $("#" + p).hidden = p !== id;
  }

  let modoCrear = false;
  $("#cambiar-modo").addEventListener("click", () => {
    modoCrear = !modoCrear;
    $("#boton-entrar").textContent = modoCrear ? "Crear mi cuenta" : "Entrar";
    $("#cambiar-modo").textContent = modoCrear ? "Ya tengo cuenta: entrar" : "Es mi primera vez: crear mi cuenta";
    $("[name=clave]", $("#form-entrar")).autocomplete = modoCrear ? "new-password" : "current-password";
    mostrarError($("#entrar-error"), "");
  });

  $("#form-entrar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const correo = f.correo.value.trim();
    const clave = f.clave.value;
    const err = $("#entrar-error");
    if (!correo || !clave) return mostrarError(err, "Escribe tu correo y tu contraseña");
    if (modoCrear && clave.length < 10) return mostrarError(err, "Usa una contraseña de al menos 10 caracteres");
    const boton = $("#boton-entrar");
    ocupado(boton, true, modoCrear ? "Creando" : "Entrando");
    mostrarError(err, "");
    const r = modoCrear
      ? await sb.auth.signUp({ email: correo, password: clave })
      : await sb.auth.signInWithPassword({ email: correo, password: clave });
    ocupado(boton, false);
    if (r.error) {
      const m = r.error.message || "";
      return mostrarError(err, /confirm/i.test(m)
        ? "Tu cuenta está creada. Avísale a Claude para que la active y vuelve a entrar"
        : /invalid/i.test(m) ? "Correo o contraseña incorrectos" : "No se pudo: " + m);
    }
    if (modoCrear && !r.data.session) {
      return mostrarError(err, "Cuenta creada. Avísale a Claude en el hilo del panel para que la active");
    }
    f.clave.value = "";
    arrancar();
  });

  async function salir() {
    await sb.auth.signOut();
    location.reload();
  }
  $("#salir").addEventListener("click", salir);
  $("#salir-2").addEventListener("click", salir);

  // pestanas
  function ir(nombre) {
    for (const b of $$(".pestanas button")) {
      if (b.dataset.ir === nombre) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    for (const s of $$("#datos-panel > .seccion")) s.hidden = s.id !== "sec-" + nombre;
    window.scrollTo({ top: 0 });
    if (nombre === "pagina") cargarPagina();
  }
  for (const b of $$(".pestanas button")) b.addEventListener("click", () => ir(b.dataset.ir));

  // dialogos: cualquier [data-cerrar] cierra el suyo
  for (const b of $$("[data-cerrar]")) b.addEventListener("click", () => {
    const dialogo = b.closest("dialog");
    if ((dialogo.id === "dlg-licencia" && emitiendoLicencia) || (dialogo.id === "dlg-gasto" && gastoEnCurso)) return;
    dialogo.close();
  });

  // ---------------------------------------------------------------- datos
  const D = { clientes: [], licencias: [], ventas: [], descargas: 0, instalador: null, solicitudes: [], vistas: [], llave: null };

  let cargaEnCurso = false;
  let recargaPendiente = false;
  let datosActualizados = false;
  let gastosActualizados = false;
  let ventasCompletas = false;
  let gastos = [];
  let gastoEnCurso = false;
  let gastoEditando = null;
  let versionGastos = 0;
  let versionFormularioGasto = 0;
  function exigirDatosActualizados(error) {
    if (datosActualizados) return true;
    mostrarError(error, "Los datos no están actualizados; tus cambios no se han enviado. ");
    error.append(el("button", { type: "button", class: "boton pequeno", onclick: () => cargar() }, "Reintentar carga"));
    return false;
  }
  async function cargar() {
    if (cargaEnCurso) {
      recargaPendiente = true;
      return;
    }
    cargaEnCurso = true;
    gastosActualizados = false;
    pintarGastos();
    const boton = $("#reintentar-carga");
    boton.disabled = true;
    try {
      do {
        recargaPendiente = false;
        versionGastos++;
        gastosActualizados = false;
        ventasCompletas = false;
        pintarGastos();
        try {
    const hace30 = new Date(Date.now() - 30 * 86400000).toISOString();
    const versionCarga = versionGastos;
    cargarGastos(versionCarga);
    const resultados = await Promise.allSettled([
      sb.from("neg_clientes").select("*").order("nombre"),
      sb.from("neg_licencias").select("*").order("creada", { ascending: false }),
      sb.from("neg_ventas").select("*", { count: "exact" }).order("fecha", { ascending: false }).order("id", { ascending: false }),
      sb.from("web_descargas").select("id", { count: "exact", head: true }).gte("creada", hace30),
      sb.from("web_solicitudes").select("*").order("creada", { ascending: false }).limit(100),
      // candado en linea: donde se uso cada licencia (si la tabla aun no existe, se ignora)
      sb.from("lic_vistas").select("huella, pc, equipo, version, ultima").order("ultima", { ascending: false }).limit(2000),
    ]);
    const rechazo = resultados.find(r => r.status === "rejected");
    if (rechazo) throw rechazo.reason;
    const [c, l, v, d, s, w] = resultados.map(r => r.value);
    const fallo = [c, l, v].find((r) => r.error);
    if (fallo) throw fallo.error;
    // La ficha captura objetos y acciones de la lectura anterior.
    if ($("#dlg-ficha").open) $("#dlg-ficha").close();
    D.clientes = c.data;
    D.licencias = l.data;
    D.ventas = v.data;
    ventasCompletas = PanelModel.completo(v);
    D.descargas = d.error ? null : (d.count ?? 0);
    D.solicitudes = s.data || [];
    D.solicitudesError = !!s.error;
    D.vistas = w.error ? [] : w.data || [];
    pintar();
    pintarGastos();
    $("#datos-panel").hidden = false;
    datosActualizados = true;
    // Las visitas del dueno desde este navegador no cuentan en la analitica (medir.js).
    try { localStorage.setItem("p2pa-no-contar", "1"); } catch { /* sin permiso */ }
    if (!$("#sec-pagina").hidden) cargarPagina();
    const fallos = [[d, "descargas"], [s, "solicitudes"], [w, "uso de licencias"]].filter(([r]) => r.error).map(([,n]) => n);
    const nombres = ["clientes", "licencias", "ventas", "solicitudes", "uso de licencias"];
    const limites = PanelModel.limitesAlcanzados([c, l, v, s, w], [1000, 1000, 1000, 100, 1000]).map(i => nombres[i]);
    const avisos = [];
    if (fallos.length) avisos.push("Datos no disponibles: " + fallos.join(", ") + ". No se interpretan como cero.");
    if (!ventasCompletas) avisos.push("Pagos incompletos o sin conteo exacto: las cifras de pagos pueden estar incompletas.");
    if (limites.length) avisos.push("Se alcanzó el límite de resultados en: " + limites.join(", ") + ". Puede haber datos omitidos; los totales y listas pueden estar incompletos.");
    mostrarError($("#error-carga"), avisos.join(" "));
    descargasGithub();
    } catch (e) {
      datosActualizados = false;
      gastosActualizados = false;
      $("#datos-panel").hidden = true;
      if ($("#dlg-ficha").open) $("#dlg-ficha").close();
      mostrarError($("#error-carga"), "No se pudieron actualizar los datos. Reintenta. " + (e.message || e));
        }
      } while (recargaPendiente);
    } finally {
      cargaEnCurso = false;
      boton.disabled = false;
    }
  }

  /** Total que cuenta GitHub de los instaladores (.exe) de todas las versiones: es el
      mismo numero del contador publico de la pagina. Incluye actualizaciones. */
  async function descargasGithub() {
    try {
      const r = await fetch("https://api.github.com/repos/miguelaromerov3b-blip/p2p-autopay-descargas/releases?per_page=100",
        { headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) return;
      let total = 0;
      const versiones = [];
      for (const rel of await r.json()) {
        let suyas = 0;
        for (const a of rel.assets || []) if (/\.exe$/i.test(a.name)) suyas += a.download_count || 0;
        total += suyas;
        versiones.push({ tag: rel.tag_name, fecha: rel.published_at, n: suyas });
      }
      D.instalador = total;
      pintarInstalador(versiones);
      pintarResumen(estados());
    } catch { D.instalador = null; }
  }

  // ---------------------------------------------------------------- pagina (analitica)
  let diasPagina = 7;
  let pedidoPagina = 0;
  for (const b of $$("[data-dias]")) b.addEventListener("click", () => {
    diasPagina = Number(b.dataset.dias);
    for (const o of $$("[data-dias]")) o.setAttribute("aria-pressed", String(o === b));
    cargarPagina();
  });

  const num = (n) => Number(n || 0).toLocaleString("es-VE");
  const paises = new Intl.DisplayNames(["es"], { type: "region" });
  const nombrePais = (c) => { try { return c ? paises.of(c) : "Sin dato"; } catch { return c; } };
  const duracion = (s) => s === null || s === undefined ? "Sin dato" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
  const diaCorto = (iso) => new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", timeZone: "UTC" }).format(aFecha(iso));
  const hora12 = (h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

  async function cargarPagina() {
    const pedido = ++pedidoPagina;
    const { data, error } = await sb.rpc("web_analitica", { p_dias: diasPagina });
    if (pedido !== pedidoPagina) return;
    mostrarError($("#pag-error"), error ? "No se pudieron leer las visitas. Pulsa Actualizar datos. " + error.message : "");
    $("#pag-datos").hidden = !!error;
    if (!error) pintarPagina(data);
  }

  const NOMBRE_ANTES = { 1: "Ayer", 7: "7 días anteriores", 30: "30 días anteriores", 90: "90 días anteriores" };
  let cifraPagina = 0;                       // cifra elegida arriba: su grafico es el que se ve
  const pestanaPagina = { quien: 0, ve: 0, toca: 0 };

  function nodoSvg(tag, attrs = {}, texto) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  /** Linea del periodo, con el anterior punteado si se midio. Al pasar por encima dice cada punto. */
  function graficoLinea(caja, { ahora, antes, nombres, valor, nombreAntes }) {
    const dibujar = () => {
      const W = caja.clientWidth, H = 230;
      if (!W) return;
      const izq = 44, der = 8, arriba = 10, abajo = 26, n = ahora.length;
      const max = Math.max(...ahora, ...(antes || []), 1);
      const paso = [1, 2, 5].flatMap((b) => [1, 10, 100, 1000, 10000].map((m) => b * m)).sort((x, y) => x - y).find((s) => max / s <= 4) || max;
      const tope = Math.ceil(max / paso) * paso;
      const x = (i) => izq + i * (W - izq - der) / Math.max(n - 1, 1);
      const y = (v) => arriba + (H - arriba - abajo) * (1 - v / tope);
      const trazo = (s) => s.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
      const svg = nodoSvg("svg", { height: H, role: "img", "aria-label": nombres.map((m, i) => ahora[i] ? `${m} ${valor(ahora[i])}` : "").filter(Boolean).join(", ") || "Sin datos en este período" });
      for (let v = 0; v <= tope; v += paso) svg.append(nodoSvg("path", { class: "guia", d: `M${izq} ${y(v)}H${W - der}` }), nodoSvg("text", { x: izq - 8, y: y(v) + 4, "text-anchor": "end" }, valor(v)));
      const marcas = W < 520 ? 3 : 6;
      const puestas = [...new Set(Array.from({ length: marcas + 1 }, (_, k) => Math.round(k * (n - 1) / marcas)))];
      for (const i of puestas) svg.append(nodoSvg("text", { x: x(i), y: H - 4, "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle" }, nombres[i]));
      if (antes) svg.append(nodoSvg("path", { class: "antes", d: trazo(antes) }));
      svg.append(nodoSvg("path", { class: "area", d: `${trazo(ahora)}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z` }), nodoSvg("path", { class: "linea", d: trazo(ahora) }));
      const guia = nodoSvg("path", { class: "marca-dia" }), punto = nodoSvg("circle", { class: "punto", r: 4.5 });
      svg.append(guia, punto);
      const globo = el("div", { class: "globo", hidden: true });
      const poner = (i) => { guia.setAttribute("d", `M${x(i)} ${arriba}V${H - abajo}`); punto.setAttribute("cx", x(i)); punto.setAttribute("cy", y(ahora[i])); };
      const soltar = () => { globo.hidden = true; poner(n - 1); guia.setAttribute("d", "M0 0"); };
      soltar();
      caja.onpointermove = caja.onpointerdown = (e) => {
        const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - caja.getBoundingClientRect().left - izq) / (W - izq - der) * (n - 1))));
        poner(i);
        globo.hidden = false;
        globo.replaceChildren(el("b", {}, `${nombres[i]}: ${valor(ahora[i])}`), antes ? `${nombreAntes}: ${valor(antes[i])}` : "");
        globo.style.left = Math.max(80, Math.min(W - 80, x(i))) + "px";
      };
      caja.onpointerleave = soltar;
      caja.replaceChildren(svg, globo);
    };
    caja.observador?.disconnect();
    caja.observador = new ResizeObserver(dibujar);
    caja.observador.observe(caja);
  }

  /** Lista con barra horizontal: [nombre, cantidad]; con total agrega el porcentaje. */
  function barras(filas, { vacio = "Todavía no hay datos.", total = 0 } = {}) {
    if (!filas.length) return el("p", { class: "suave" }, vacio);
    const max = Math.max(...filas.map(([, n]) => n), 1);
    return el("ol", { class: "barras" }, filas.map(([nombre, n]) => {
      const riel = el("i", {});
      riel.style.setProperty("--v", n / max * 100 + "%");
      return el("li", {}, el("span", {}, nombre), el("b", {}, num(n), total ? el("small", {}, Math.round(n / total * 100) + " %") : null), riel);
    }));
  }

  /** Bloque con pestanas: [[nombre, contenido], ...]. Recuerda la elegida al cambiar de periodo. */
  function conPestanas(clave, opciones) {
    const cuerpo = el("div", {});
    const botones = opciones.map(([nombre], i) => el("button", { type: "button", onclick: () => elegir(i) }, nombre));
    function elegir(i) {
      pestanaPagina[clave] = i;
      botones.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      cuerpo.replaceChildren(opciones[i][1]);
    }
    elegir(pestanaPagina[clave]);
    return el("article", { class: "bloque c4" }, el("div", { class: "sub-pestanas", role: "group" }, botones), cuerpo);
  }

  function mapaHoras(calor) {
    const max = Math.max(...(calor || []).map(([, , n]) => n), 1);
    const cuantas = new Map((calor || []).map(([d, h, n]) => [`${d}-${h}`, n]));
    const mejor = (calor || []).reduce((m, c) => !m || c[2] > m[2] ? c : m, null);
    const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
    const lectura = (d, h, n) => `${DIAS[d - 1]}, ${hora12(h)}: ${num(n)} ${n === 1 ? "visita" : "visitas"}`;
    const base = mejor ? "Más visitas: " + lectura(...mejor) : "Todavía no hay datos.";
    const texto = el("p", { class: "lectura" }, base);
    const mapa = el("div", { class: "calor", role: "img", "aria-label": base, onpointerleave: () => { texto.textContent = base; } });
    DIAS.forEach((dia, j) => {
      mapa.append(el("span", {}, dia.slice(0, 3)));
      for (let h = 0; h < 24; h++) {
        const n = cuantas.get(`${j + 1}-${h}`) || 0;
        const ver = () => { texto.textContent = lectura(j + 1, h, n); };
        const celda = el("i", { onpointerenter: ver, onpointerdown: ver });
        celda.style.setProperty("--c", (n ? 15 + 85 * n / max : 0) + "%");
        mapa.append(celda);
      }
    });
    mapa.append(el("span", {}), ...["12 am", "6 am", "12 pm", "6 pm"].map((x) => el("span", { class: "hora" }, x)));
    return [texto, mapa];
  }

  // Partes de la pagina en el orden en que se ven al bajar (mismos nombres que medir.js).
  const PARTES = ["Portada", "Compras y ventas", "Posicionamiento", "Quién hace qué", "Así cambia tu día", "En qué se diferencian",
    "Descargar", "Semana gratis", "Videos", "Novedades", "Preguntas", "Servicio al cliente", "Licencias"];
  const diaCaracas = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date(iso));

  function pintarPagina(a) {
    const n = diasPagina, t = a.total, caja = $("#pag-datos");
    // solo se compara si ya se media durante todo el periodo anterior
    const medido = !!a.desde && Date.now() - Date.parse(a.desde) >= 2 * n * 86400000;
    const inicio = a.desde ? diaCaracas(a.desde) : null;
    $("#pag-nota").textContent = (a.ahora ? `${num(a.ahora)} ${a.ahora === 1 ? "persona" : "personas"} dentro ahora. ` : "Nadie dentro ahora. ") +
      (inicio ? `Contando desde el ${fechaCorta(inicio)}, sin tus visitas desde este navegador.` : "Todavía no hay visitas anotadas.");

    // Pruebas y ventas salen del panel, por dia de Venezuela: 0 = hoy, n-1 = primer dia del periodo.
    const h = hoy();
    const pruebas = D.licencias.filter((l) => l.plan === "prueba" && l.estado !== "anulada").map((l) => ({ dia: diaCaracas(l.creada), v: 1 }));
    const ventas = D.ventas.filter((v) => v.plan !== "otro" && Number(v.monto_usd) > 0).map((v) => ({ dia: v.fecha.slice(0, 10), v: Number(v.monto_usd) }));
    const serieDe = (lista, corrido) => {
      const s = Array(n).fill(0);
      for (const x of lista) { const i = n - 1 - (diasEntre(x.dia, h) - corrido); if (i >= 0 && i < n) s[i] += x.v; }
      return s;
    };
    const suma = (s) => s.reduce((x, y) => x + y, 0);
    const web = (k) => ({ ahora: a.serie.map((f) => f[k]), antes: medido ? a.serie_antes.map((f) => f[k]) : null });
    const propia = (lista) => ({ ahora: serieDe(lista, 0), antes: serieDe(lista, n) });
    const sP = propia(pruebas), sV = propia(ventas);
    const CIFRAS = [
      { nombre: "Personas", total: t.visitantes, previo: medido ? a.antes.visitantes : null, ...web(0) },
      { nombre: "Visitas", total: t.visitas, previo: medido ? a.antes.visitas : null, ...web(1) },
      { nombre: "Pulsaron Descargar", total: t.descargaron, previo: medido ? a.antes.descargaron : null, ...web(2) },
      { nombre: "Pulsaron Telegram", total: t.escribieron, previo: medido ? a.antes.escribieron : null, ...web(3) },
      { nombre: "Pruebas dadas", total: suma(sP.ahora), previo: suma(sP.antes), ...sP, panel: true },
      { nombre: "Ventas", total: suma(sV.ahora), previo: suma(sV.antes), ...sV, panel: true, valor: usd },
    ];
    const cambio = (c) => {
      if (c.previo === null) return el("small", {}, "Aún sin comparación");
      if (c.total === c.previo) return el("small", {}, "Igual que antes");
      const mas = c.total > c.previo;
      const pct = c.previo ? `${Math.abs(Math.round((c.total - c.previo) / c.previo * 100))} % ${mas ? "más" : "menos"}` : `antes ${(c.valor || num)(0)}`;
      return el("small", { class: mas ? "sube" : "baja" }, `${mas ? "▲" : "▼"} ${pct}`);
    };
    const grafico = el("div", { class: "grafico-linea" }), leyenda = el("p", { class: "leyenda" });
    const nombresDia = a.dias.map((d) => diaCorto(d.dia)), nombresHora = Array.from({ length: 24 }, (_, i) => hora12(i));
    const botones = CIFRAS.map((c, i) => el("button", { type: "button", onclick: () => elegir(i) },
      el("span", {}, c.nombre), el("strong", {}, (c.valor || num)(c.total)), cambio(c)));
    function elegir(i) {
      cifraPagina = i;
      const c = CIFRAS[i];
      botones.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
      leyenda.replaceChildren(el("span", {}, `${c.nombre} ${n === 1 && !c.panel ? "por hora" : "por día"}`), c.antes ? el("span", { class: "antes" }, NOMBRE_ANTES[n]) : "");
      if (c.ahora.length > 1) return graficoLinea(grafico, { ...c, nombres: n === 1 ? nombresHora : nombresDia, valor: c.valor || num, nombreAntes: n === 1 ? "Ayer" : "Antes" });
      grafico.observador?.disconnect();
      leyenda.replaceChildren();
      grafico.replaceChildren(el("p", { class: "suave" }, `Hoy: ${(c.valor || num)(c.total)}. Ayer: ${(c.valor || num)(c.previo)}. Elige 7 días o más para ver el gráfico.`));
    }

    const acciones = (tipo) => (a.acciones || []).filter((x) => x.tipo === tipo).map((x) => [x.nombre, x.n]);
    const filas = (lista, nombre = (x) => x || "Sin dato") => (lista || []).map((x) => [nombre(x.nombre), x.n]);
    const partes = new Map(acciones("seccion"));
    // El camino solo suma pruebas y ventas desde que la pagina cuenta visitas.
    const desdeMedida = (lista) => inicio ? lista.filter((x) => { const d = diasEntre(x.dia, h); return d >= 0 && d < n && x.dia >= inicio; }).length : 0;
    const camino = [["Entraron", t.visitantes], ["Vieron Descargar", partes.get("Descargar") || 0], ["Pulsaron Descargar", t.descargaron],
      ["Pulsaron Telegram", t.escribieron], ["Recibieron prueba", desdeMedida(pruebas)], ["Compraron", desdeMedida(ventas)]];
    const origenes = a.origenes || [], ins = a.instalar;
    const bloque = (ancho, titulo, ...hijos) => el("article", { class: "bloque " + ancho }, el("h2", {}, titulo), ...hijos);
    const suave = (texto) => el("p", { class: "suave" }, texto);

    caja.replaceChildren(
      el("article", { class: "bloque cifras-web" }, el("div", { class: "tira", role: "group", "aria-label": "Cifra del gráfico" }, botones), el("div", { class: "lienzo" }, leyenda, grafico)),
      el("div", { class: "rejilla" },
        bloque("c7", "De dónde llegan", origenes.length ? el("table", { class: "tabla" },
          el("thead", {}, el("tr", {}, ["Origen", "Personas", "Descargar", "Telegram", "Cada 100"].map((x) => el("th", { scope: "col", title: x === "Cada 100" ? "De cada 100 personas, cuántas pulsaron Descargar" : null }, x)))),
          el("tbody", {}, origenes.map((o) => el("tr", {}, el("th", { scope: "row" }, o.nombre), [o.n, o.descargas, o.contactos, Math.round(o.descargas / o.n * 100)].map((x) => el("td", {}, num(x)))))))
          : suave("Todavía no hay datos."),
          origenes.length ? el("p", { class: "pie-tabla" }, "Cada 100: de cada 100 personas, cuántas pulsaron Descargar. Directo: escribieron la dirección, o su app no dice de dónde vienen.") : null),
        bloque("c5", "De visita a venta", el("ol", { class: "camino" }, camino.map(([nombre, v], i) => el("li", {}, el("span", {}, nombre), el("b", {}, num(v)), el("small", {}, i && t.visitantes ? Math.round(v / t.visitantes * 100) + " %" : ""))))),
        conPestanas("quien", [["Países", barras(filas(a.paises, nombrePais), { total: t.visitantes })], ["Equipo", barras([...filas(a.equipos)], { total: t.visitantes })],
          ["Sistema", barras(filas(a.sistemas), { total: t.visitantes })], ["Vuelven", barras(t.visitantes ? [["Por primera vez", t.nuevos], ["Ya habían entrado", t.visitantes - t.nuevos]] : [], { total: t.visitantes })]]),
        conPestanas("ve", [["Partes", barras(partes.size ? PARTES.map((x) => [x, partes.get(x) || 0]) : [])], ["Videos", barras(acciones("video"), { vacio: "Nadie ha abierto un video en este período." })],
          ["Preguntas", barras(acciones("pregunta").slice(0, 10), { vacio: "Nadie ha abierto una pregunta en este período." })]]),
        conPestanas("toca", [["Telegram", barras(acciones("contacto"), { vacio: "Nadie ha pulsado Telegram en este período." })], ["Versión", barras(acciones("descarga"), { vacio: "Nadie ha pulsado Descargar en este período." })],
          ["Enlaces", barras(acciones("enlace"), { vacio: "Nadie ha pulsado otros enlaces en este período." })]]),
        bloque("c8", "Cuándo entran", ...mapaHoras(a.calor)),
        el("div", { class: "c4 pila" },
          bloque("", "Quién puede instalar", el("p", { class: "grande" }, num(ins.windows)),
            suave(`${ins.windows === 1 ? "entró" : "entraron"} desde una PC con Windows. De ahí, ${num(ins.windows_descargan)} ${ins.windows_descargan === 1 ? "pulsó" : "pulsaron"} Descargar.`),
            ins.otros_descargan ? suave(`${num(ins.otros_descargan)} más lo ${ins.otros_descargan === 1 ? "pulsó" : "pulsaron"} desde otro equipo, donde no se puede instalar.`) : null),
          bloque("", "Cuánto se quedan", el("p", { class: "grande" }, duracion(t.segundos)), suave(t.visitas ? `es lo típico en una visita. ${Math.round((t.visitas - t.activas) / t.visitas * 100)} % se va sin tocar nada.` : "Todavía no hay visitas en este período."))),
        (a.campanas || []).length ? bloque("c12", "Campañas", barras(filas(a.campanas))) : ""));
    elegir(cifraPagina);
  }

  function pintarInstalador(versiones) {
    const app = (titulo, suyas) => el("div", {}, el("h3", {}, `${titulo}: ${num(suyas.reduce((s, v) => s + v.n, 0))} en total`),
      barras(suyas.slice(0, 6).map((v) => [`Versión ${v.tag.replace(/^(verificados-)?v/, "")}, ${fechaCorta(v.fecha)}`, v.n])));
    const orden = versiones.filter((v) => v.fecha).sort((x, y) => y.fecha.localeCompare(x.fecha));
    $("#pag-instalador").replaceChildren(
      app("No verificados", orden.filter((v) => v.tag.startsWith("v") && !v.tag.startsWith("verificados-"))),
      app("Verificados", orden.filter((v) => v.tag.startsWith("verificados-"))));
  }

  const clientePorId = (id) => D.clientes.find((c) => c.id === id);
  const nombreCliente = (id) => clientePorId(id)?.nombre || "Sin dueño";

  /** Estado de cada licencia: dias que le quedan, si fue reemplazada por una renovacion... */
  function estados() {
    const reemplazadas = new Set(D.licencias.filter((l) => l.renueva_id && l.estado !== "anulada").map((l) => l.renueva_id));
    const h = hoy();
    return D.licencias.map((l) => {
      const ilimitada = l.vence === ILIMITADA;
      // prueba de 24 h: vence a una hora exacta (vence_hora)
      const horas = l.vence_hora ? Math.ceil((Date.parse(l.vence_hora) - Date.now()) / 3600000) : null;
      const dias = horas !== null ? (horas > 0 ? Math.floor(horas / 24) : -1) : l.vence ? diasEntre(h, l.vence) : null;
      let tipo;
      if (l.estado === "anulada") tipo = "anulada";
      else if (reemplazadas.has(l.id)) tipo = "renovada";
      else if (ilimitada) tipo = "ilimitada";
      else if (dias === null) tipo = "sin-fecha";
      else if (dias < 0) tipo = "vencida";
      else if (dias <= 7) tipo = "por-vencer";
      else tipo = "activa";
      const vigente = ["activa", "por-vencer", "ilimitada"].includes(tipo);
      return { ...l, dias, horas, tipo, vigente, uso: uso(l) };
    });
  }

  /** Ultima vez que el programa consulto esta licencia y si la usan dos equipos a la vez. */
  function uso(l) {
    if (!l.huella) return null;
    const suyas = D.vistas.filter((v) => v.huella === l.huella);
    if (!suyas.length) return null;
    const hace24 = Date.now() - 86400000;
    const equipos = new Set(suyas.filter((v) => Date.parse(v.ultima) >= hace24).map((v) => v.equipo));
    return { ultima: suyas[0].ultima, version: suyas[0].version, clon: l.pc !== "*" && equipos.size > 1, equipos: equipos.size };
  }

  function haceCuanto(iso) {
    const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (min < 2) return "ahora";
    if (min < 60) return `hace ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `hace ${h} h`;
    const d = Math.round(h / 24);
    return `hace ${d} ${d === 1 ? "día" : "días"}`;
  }

  function chipDias(e) {
    switch (e.tipo) {
      case "ilimitada": return el("span", { class: "chip siempre" }, "Ilimitada");
      case "activa": case "por-vencer": if (e.horas !== null) return el("span", { class: "chip " + (e.horas <= 48 ? "alerta" : "bien") }, e.horas <= 48 ? `Prueba: quedan ${e.horas} h` : `Prueba: ${e.dias} días`);
        if (e.tipo === "activa") return el("span", { class: "chip bien" }, `${e.dias} días`);
        return el("span", { class: "chip alerta" }, e.dias === 0 ? "Vence hoy" : e.dias === 1 ? "Vence mañana" : `Vence en ${e.dias} días`);
      case "vencida": if (e.horas !== null) return el("span", { class: "chip mal" }, "Prueba terminada");
        return el("span", { class: "chip mal" }, `Venció hace ${-e.dias} ${-e.dias === 1 ? "día" : "días"}`);
      case "renovada": return el("span", { class: "chip gris" }, "Renovada");
      case "anulada": return el("span", { class: "chip gris" }, "Anulada");
      default: return el("span", { class: "chip gris" }, "Sin fecha");
    }
  }

  // ---------------------------------------------------------------- pintar
  function pintar() {
    const E = estados();
    pintarResumen(E);
    pintarLicencias(E);
    pintarClientes(E);
    pintarVentas();
    llenarSelectsClientes();
  }

  function pintarResumen(E) {
    const meses = mesesAtras(6);
    const porMes = Object.fromEntries(meses.map((m) => [m, 0]));
    let total = 0;
    for (const v of D.ventas) {
      total += Number(v.monto_usd);
      const k = mesClave(v.fecha);
      if (k in porMes) porMes[k] += Number(v.monto_usd);
    }
    const actual = meses[meses.length - 1];
    const anterior = meses[meses.length - 2];
    $("#mes-actual").textContent = "Pagos anotados de " + nombreMes(actual, true);
    $("#ingreso-mes").textContent = usd(porMes[actual]);
    const comp = $("#ingreso-comparado");
    comp.replaceChildren();
    if (porMes[anterior] > 0) {
      const dif = porMes[actual] - porMes[anterior];
      const pct = Math.round((dif / porMes[anterior]) * 100);
      comp.append(el("span", { class: dif >= 0 ? "sube" : "baja" }, `${dif >= 0 ? "▲" : "▼"} ${Math.abs(pct)} %`),
        ` frente a ${nombreMes(anterior)} (${usd(porMes[anterior])})`);
    } else {
      comp.textContent = porMes[actual] > 0 ? `En ${nombreMes(anterior)} no hubo ventas anotadas` : "Aún no hay ventas este mes";
    }

    const vigentes = E.filter((e) => e.vigente);
    const porVencer = E.filter((e) => e.tipo === "por-vencer");
    const vencidas = E.filter((e) => e.tipo === "vencida");
    $("#c-activas").textContent = vigentes.length;
    $("#c-por-vencer").textContent = porVencer.length;
    $("#c-por-vencer").className = porVencer.length ? "alerta" : "";
    $("#c-vencidas").textContent = vencidas.length;
    $("#c-vencidas").className = vencidas.length ? "mal" : "";
    const estimada = PanelModel.estimacion(E, D.ventas);
    $("#c-mrr").textContent = estimada.sinDatos && !estimada.monto ? "Sin datos" : usd(Math.round(estimada.monto * 100) / 100);
    $("#mrr-nota").textContent = `Estimación basada en pagos vinculados y duración; ${estimada.sinDatos} licencia(s) sin datos suficientes. No es dinero cobrado este mes.`;
    $("#c-clientes").textContent = D.clientes.length;
    $("#c-total").textContent = usd(total);

    // grafico
    const max = Math.max(...Object.values(porMes), 1);
    const g = $("#grafico");
    g.replaceChildren();
    g.setAttribute("aria-label", "Ingresos de los últimos 6 meses: " + meses.map((m) => `${nombreMes(m, true)} ${usd(porMes[m])}`).join(", "));
    const tbody = $("#grafico-tabla tbody");
    tbody.replaceChildren();
    for (const m of meses) {
      const alto = porMes[m] > 0 ? Math.max(3, (porMes[m] / max) * 100) : 0;
      const barra = el("div", { class: "barra-mes" + (m === actual ? " actual" : ""), tabindex: "0", title: `${nombreMes(m, true)}: ${usd(porMes[m])}` },
        el("b", {}, usd(porMes[m])), el("i", {}));
      barra.querySelector("i").style.height = alto + "%";
      g.append(barra);
      tbody.append(el("tr", {}, el("td", {}, nombreMes(m, true)), el("td", {}, usd(porMes[m]))));
    }
    const etiquetas = el("div", { class: "meses", "aria-hidden": "true" }, meses.map((m) => el("span", {}, nombreMes(m))));
    g.nextElementSibling?.classList?.contains("meses") && g.nextElementSibling.remove();
    g.after(etiquetas);

    // embudo
    const hace30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const sol30 = D.solicitudes.filter((s) => s.creada.slice(0, 10) >= hace30).length;
    const ventasTotal = D.ventas.filter((v) => v.plan !== "otro").length;
    const pasos = [
      ["Descargas del instalador", D.instalador ?? "…", "Total de GitHub, el mismo del contador de la página (incluye actualizaciones)"],
      ["Pulsaron Descargar en la página", D.descargas ?? "No disponible", "Últimos 30 días"],
      ["Pidieron licencia", D.solicitudesError ? "No disponible" : sol30, "Formulario de la página, últimos 30 días"],
      ["Pagos anotados", ventasTotal, "Pagos anotados en el panel"],
    ];
    const tope = Math.max(D.instalador || 0, D.descargas, sol30, ventasTotal, 1);
    $("#embudo").replaceChildren(...pasos.map(([t, n, sub]) => {
      const riel = el("div", { class: "riel" }, el("i", {}));
      riel.firstChild.style.width = (Number(n) || 0) / tope * 100 + "%";
      return el("li", {}, el("span", {}, t), el("strong", {}, n), riel, el("small", {}, sub));
    }));

    // cobrar
    const clones = E.filter((e) => e.vigente && e.uso?.clon);
    $("#bloque-alertas").hidden = !clones.length;
    $("#lista-alertas").replaceChildren(...clones.map(e => filaLicencia(e)));
    const cobrar = E.filter((e) => e.tipo === "por-vencer" || e.tipo === "vencida")
      .sort((a, b) => a.dias - b.dias);
    const lc = $("#lista-cobrar");
    lc.replaceChildren(...(cobrar.length ? cobrar.map(e => filaLicencia(e)) : [el("li", { class: "vacio" }, "No hay vencidas ni licencias que venzan esta semana.")]));

    // solicitudes
    const pend = D.solicitudes.filter((s) => !s.atendida);
    $("#lista-solicitudes").replaceChildren(...(D.solicitudesError ? [el("li", { class: "vacio" }, "Solicitudes no disponibles.")] : pend.length ? pend.map(filaSolicitud)
      : [el("li", { class: "vacio" }, "No hay solicitudes pendientes de la página.")]));
  }

  function filaLicencia(e, desdeFicha = false) {
    const accion = fn => () => {
      if (desdeFicha && $("#dlg-ficha").open) $("#dlg-ficha").close();
      fn();
    };
    const cliente = clientePorId(e.cliente_id);
    const lado = el("div", { class: "lado" }, chipDias(e));
    if (e.uso?.clon) lado.prepend(el("span", { class: "chip mal", title: "La misma licencia se abrió en otro equipo en las últimas 24 h" }, `${e.uso.equipos} equipos`));
    if (e.licencia && e.tipo !== "anulada") lado.append(el("button", { type: "button", class: "boton pequeno", onclick: accion(() => copiar(e.licencia)) }, "Copiar"));
    if (["activa", "por-vencer", "vencida"].includes(e.tipo)) {
      lado.append(el("button", { type: "button", class: "boton pequeno principal", onclick: accion(() => abrirLicencia({ renovar: e })) }, "Renovar"));
    }
    if (e.vigente && e.pc !== "*") {
      lado.append(el("button", { type: "button", class: "boton pequeno", title: "Pasar la licencia a otra PC", onclick: accion(() => abrirLiberar(e)) }, "Liberar equipo"));
    }
    if (e.vigente) {
      lado.append(el("button", { type: "button", class: "boton pequeno peligro", onclick: accion(() => anular(e)) }, "Anular"));
    }
    if (e.tipo === "anulada") {
      lado.append(el("button", { type: "button", class: "boton pequeno", onclick: accion(() => reactivar(e)) }, "Reactivar"));
    }
    const vence = e.tipo === "ilimitada" ? "sin vencimiento" : e.vence ? venceTexto(e) : "";
    return el("li", {},
      el("div", {},
        el("div", { class: "titulo" }, cliente?.nombre || "Sin dueño"),
        el("div", { class: "detalle" }, [`PC ${e.pc}`, nombrePlan(e), vence, cliente?.contacto].filter(Boolean).join(" · ")),
        e.uso ? el("div", { class: "detalle" }, `Abierta ${haceCuanto(e.uso.ultima)}` + (e.uso.version ? ` · versión ${e.uso.version}` : "")) : null),
      lado);
  }

  function filaSolicitud(s) {
    return el("li", {},
      el("div", {},
        el("div", { class: "titulo" }, s.nombre || "Sin nombre"),
        el("div", { class: "detalle" }, [s.contacto, PLAN_WEB[s.plan]?.nombre || NOMBRE_PLAN[s.plan] || s.plan, s.codigo_pc ? "PC " + s.codigo_pc : "", fechaCorta(s.creada)].filter(Boolean).join(" · ")),
        s.mensaje ? el("div", { class: "detalle" }, "“" + s.mensaje + "”") : null),
      el("div", { class: "lado" },
        el("button", { type: "button", class: "boton pequeno", onclick: () => atenderSolicitud(s) }, "Ya la atendí"),
        el("button", { type: "button", class: "boton pequeno principal", onclick: () => abrirLicencia({ solicitud: s }) }, "Venderle")));
  }

  // ---------------------------------------------------------------- licencias
  let filtro = "vigentes";
  for (const b of $$("[data-filtro]")) {
    b.addEventListener("click", () => {
      filtro = b.dataset.filtro;
      for (const x of $$("[data-filtro]")) x.setAttribute("aria-pressed", String(x === b));
      pintarLicencias(estados());
    });
  }
  $("#buscar-licencia").addEventListener("input", () => pintarLicencias(estados()));

  function pintarLicencias(E) {
    const q = $("#buscar-licencia").value.trim().toLowerCase();
    let lista = E.filter((e) => filtro === "todas" ? true : filtro === "vigentes" ? e.vigente : e.tipo === "vencida");
    if (q) lista = lista.filter((e) => (nombreCliente(e.cliente_id) + " " + e.pc).toLowerCase().includes(q));
    const orden = (e) => e.tipo === "ilimitada" ? 1e9 : e.dias ?? 1e9;
    lista.sort((a, b) => filtro === "todas" ? 0 : orden(a) - orden(b));
    const vacio = filtro === "vigentes" ? "Aún no hay licencias vigentes. Crea la primera con «Nueva licencia» o importa tu emitidas.csv."
      : filtro === "vencidas" ? "Ninguna licencia vencida." : "Aún no hay licencias.";
    $("#lista-licencias").replaceChildren(...(lista.length ? lista.map(e => filaLicencia(e)) : [el("li", { class: "vacio" }, vacio)]));
    const nota = $("#nota-llave");
    nota.textContent = D.llave
      ? `Las licencias de este panel se firman con la llave del panel (${D.llave.slice(0, 10)}…). Los clientes las pueden activar desde la versión del programa que ya trae esta llave.`
      : "";
  }

  async function anular(e) {
    if (!confirm(`¿Anular la licencia de ${nombreCliente(e.cliente_id)}?\n\nSu programa la bloquea la próxima vez que se conecte a internet (candado en línea, desde la versión que lo traiga).`)) return;
    const { error } = await sb.from("neg_licencias").update({ estado: "anulada" }).eq("id", e.id);
    if (error) return avisar("No se pudo anular: " + error.message);
    avisar("Licencia anulada");
    cargar();
  }

  async function reactivar(e) {
    // la que se pasó a otra PC no vuelve: serían dos PCs con la misma licencia
    if (D.licencias.some((l) => l.renueva_id === e.id && l.pedido === "cambio_pc" && l.estado !== "anulada")) {
      return avisar("Esta licencia se pasó a otra PC. Usa Liberar equipo en la licencia nueva");
    }
    const { error } = await sb.from("neg_licencias").update({ estado: "emitida" }).eq("id", e.id);
    if (error) return avisar("No se pudo reactivar: " + error.message);
    avisar("Licencia reactivada");
    cargar();
  }

  // liberar equipo: la licencia pasa a otra PC y la vieja queda anulada
  let liberando = null;
  function abrirLiberar(e) {
    liberando = e;
    const f = $("#form-liberar");
    f.reset();
    f.hidden = false;
    $("#liberar-lista").hidden = true;
    mostrarError($("#liberar-error"), "");
    $("#liberar-info").textContent = `${nombreCliente(e.cliente_id)} · ${nombrePlan(e)} · PC actual ${e.pc} · ` +
      venceTexto(e);
    $("#dlg-liberar").showModal();
  }
  $("#form-liberar").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = ev.target, boton = $("#boton-liberar"), err = $("#liberar-error");
    const pc = f.elements.pc.value.trim();
    if (!liberando) return;
    if (!pc) return mostrarError(err, "Escribe el código de la PC nueva (sale en Ajustes → Licencia del programa)");
    if (!confirm(`¿Pasar la licencia de ${nombreCliente(liberando.cliente_id)} a la PC ${pc.toUpperCase()}?\n\nLa licencia de la PC ${liberando.pc} queda anulada.`)) return;
    mostrarError(err, "");
    ocupado(boton, true, "Generando");
    try {
      const { data, error } = await sb.functions.invoke("neg-licencias", { body: { accion: "liberar", licencia_id: liberando.id, pc } });
      if (error) {
        let msg = "No se pudo liberar el equipo";
        try { msg = (await error.context.json()).error || msg; } catch { /* sin detalle */ }
        throw new Error(msg);
      }
      const lic = data.licencia;
      f.hidden = true;
      $("#liberar-lista").hidden = false;
      $("#liberar-lista-info").textContent = `${nombreCliente(lic.cliente_id)} · PC ${lic.pc} · ` +
        venceTexto(lic);
      $("#liberar-texto").value = lic.licencia;
      $("#liberar-aviso").textContent = data.aviso || "";
      $("#liberar-aviso").hidden = !data.aviso;
      $("#copiar-liberada").onclick = () => copiar(lic.licencia);
      liberando = null;
      cargar();
    } catch (e) {
      mostrarError(err, e.message || String(e));
    } finally {
      ocupado(boton, false);
    }
  });

  async function atenderSolicitud(s) {
    const { error } = await sb.from("web_solicitudes").update({ atendida: true }).eq("id", s.id);
    if (error) return avisar("No se pudo marcar: " + error.message);
    s.atendida = true;
    pintar();
  }

  function llenarSelectsClientes() {
    const opts = (conNuevo) => [
      ...(conNuevo ? [el("option", { value: "nuevo" }, "+ Cliente nuevo")] : [el("option", { value: "" }, "Sin cliente")]),
      ...D.clientes.map((c) => el("option", { value: String(c.id) }, c.nombre + (c.contacto ? " · " + c.contacto : ""))),
    ];
    const s1 = $("#sel-cliente"), v1 = s1.value;
    s1.replaceChildren(...opts(true));
    if (v1) s1.value = v1;
    const s2 = $("#sel-cliente-venta"), v2 = s2.value;
    s2.replaceChildren(...opts(false));
    if (v2) s2.value = v2;
  }

  const fl = $("#form-licencia");
  let renovando = null;
  let solicitudActual = null;
  let emitiendoLicencia = false;
  $("#dlg-licencia").addEventListener("cancel", (ev) => {
    if (emitiendoLicencia) ev.preventDefault();
  });

  // El plan sale de dos opciones: tipo (venta, prueba gratis o mia) y app.
  // prueba_dias: prueba gratis que vence a la hora exacta (dias x 24 h).
  function planActual() {
    const tipo = fl.tipo.value, v = fl.app.value === "v";
    if (tipo === "prueba") return v ? "prueba_dias_verificados" : "prueba_dias";
    if (tipo === "mia") return v ? "dueno_verificados" : "dueno";
    return v ? "verificados" : "no_verificados";
  }
  function ponerPlan(plan, verificados = false) {
    const v = verificados || plan === "verificados" || plan.endsWith("_verificados");
    fl.tipo.value = plan.startsWith("prueba") ? "prueba" : plan.startsWith("dueno") ? "mia" : "venta";
    fl.app.value = v ? "v" : "nv";
  }
  function diasPrueba() {
    const d = fl.dias.value === "otro" ? Number(fl.dias_otro.value) : Number(fl.dias.value);
    return Number.isInteger(d) && d >= 1 && d <= 60 ? d : null;
  }
  function precioSugerido() {
    const plan = planActual();
    const dur = fl.duracion.value;
    if (plan === "dueno_verificados" || plan === "dueno" || plan.startsWith("prueba")) return 0;
    if (plan === "verificados") return dur === "ilimitada" ? "" : PRECIO.verificados * Number(dur);
    return renovando ? "" : PRECIO.no_verificados;
  }
  function actualizarMonto() {
    // prueba gratis: dias a elegir y sin pago; Verificados de venta: siempre 1 mes
    const plan = planActual();
    const prueba = plan.startsWith("prueba");
    const mensual = plan === "verificados";
    if (mensual) fl.duracion.value = "1";
    for (const r of $$("[name=duracion]", fl)) r.disabled = mensual && r.value !== "1";
    $("#fs-duracion").hidden = prueba;
    $("#fs-dias").hidden = !prueba;
    $("#dias-otro").hidden = fl.dias.value !== "otro";
    $("#fs-pago").hidden = prueba;
  }
  for (const r of $$("[name=tipo], [name=app], [name=duracion], [name=dias]", fl)) r.addEventListener("change", actualizarMonto);
  $("#sel-cliente").addEventListener("change", () => {
    $("#cliente-nuevo").hidden = $("#sel-cliente").value !== "nuevo";
  });

  function abrirLicencia({ renovar = null, solicitud = null } = {}) {
    if (emitiendoLicencia) return;
    renovando = renovar;
    solicitudActual = solicitud;
    fl.reset();
    fl.hidden = false;
    $("#licencia-lista").hidden = true;
    mostrarError($("#licencia-error"), "");
    llenarSelectsClientes();
    $("#dlg-licencia-titulo").textContent = renovar ? "Renovar licencia" : "Nueva licencia";
    $("#bloque-cliente").hidden = !!renovar;
    $("#renovar-info").hidden = !renovar;
    if (renovar) {
      $("#renovar-info").textContent = `${nombreCliente(renovar.cliente_id)} · PC ${renovar.pc} · ` +
        (renovar.dias >= 0 ? `le quedan ${renovar.dias} días: se suman a los nuevos` : "ya venció: cuenta desde hoy");
      ponerPlan(renovar.plan, renovar.licencia?.startsWith("P2PV1."));
      if (renovar.vence === ILIMITADA) fl.duracion.value = "ilimitada";
      if (renovar.meses && [1, 3, 6, 12].includes(renovar.meses)) fl.duracion.value = String(renovar.meses);
    } else if (solicitud) {
      fl.cliente_id.value = "nuevo";
      fl.nombre.value = solicitud.nombre || "";
      fl.contacto.value = solicitud.contacto || "";
      fl.pc.value = solicitud.codigo_pc || "";
      const pw = PLAN_WEB[solicitud.plan];
      if (pw) ponerPlan(pw.plan);
    } else {
      fl.cliente_id.value = D.clientes.length ? String(D.clientes[0].id) : "nuevo";
    }
    $("#cliente-nuevo").hidden = fl.cliente_id.value !== "nuevo";
    if (planActual() === "no_verificados" && !renovar) fl.duracion.value = "ilimitada";
    if (solicitud && PLAN_WEB[solicitud.plan]) fl.duracion.value = PLAN_WEB[solicitud.plan].duracion;
    actualizarMonto();
    $("#dlg-licencia").showModal();
  }
  for (const b of $$("[data-accion=nueva-licencia]")) b.addEventListener("click", () => abrirLicencia());

  fl.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (emitiendoLicencia || fl.hidden) return;
    const err = $("#licencia-error");
    if (!exigirDatosActualizados(err)) return;
    mostrarError(err, "");
    let clienteId = renovando ? renovando.cliente_id : fl.cliente_id.value;
    const pc = renovando ? renovando.pc : fl.pc.value.trim();
    if (!renovando) {
      if (clienteId === "nuevo" && !fl.nombre.value.trim()) return mostrarError(err, "Escribe el nombre del dueño");
      const limpio = pc.replace(/[^A-Za-z0-9*]/g, "");
      if (pc !== "*" && limpio.length !== 16) return mostrarError(err, "El código de PC tiene 16 letras o números. Lo ve el cliente en Ajustes → Licencia");
    }
    const dur = fl.duracion.value;
    const monto = fl.monto.value === "" ? 0 : Number(fl.monto.value);
    if (!(monto >= 0)) return mostrarError(err, "El monto no es válido");
    const solicitudId = solicitudActual ? solicitudActual.id : null;
    const renuevaId = renovando ? renovando.id : null;
    const nombre = fl.nombre.value.trim();
    const contacto = fl.contacto.value.trim() || null;
    const plan = planActual();
    const prueba = plan.startsWith("prueba");
    const dias = prueba ? diasPrueba() : null;
    if (prueba && dias === null) return mostrarError(err, "Elige cuántos días dura la prueba (de 1 a 60)");
    const venta = monto > 0 && !plan.startsWith("prueba") ? { monto_usd: monto, metodo: fl.metodo.value, nota: fl.nota.value.trim() } : null;

    const boton = $("#boton-generar");
    emitiendoLicencia = true;
    const botonesCerrar = $$("[data-cerrar]", $("#dlg-licencia"));
    botonesCerrar.forEach(b => { b.disabled = true; });
    ocupado(boton, true, "Firmando");
    try {
      if (clienteId === "nuevo") {
        const { data, error } = await sb.from("neg_clientes")
          .insert({ nombre, contacto }).select().single();
        if (error) throw error;
        clienteId = data.id;
        D.clientes.push(data);
        const select = $("#sel-cliente");
        select.append(el("option", { value: String(data.id) }, data.nombre + (data.contacto ? " · " + data.contacto : "")));
        select.value = String(data.id);
        $("#cliente-nuevo").hidden = true;
      }
      const cuerpo = {
        accion: "emitir", cliente_id: Number(clienteId), pc,
        plan: plan.startsWith("dueno") ? "dueno" : prueba ? "prueba" : plan,
        edicion: plan.endsWith("_verificados") ? "verificados" : undefined,
        dias: prueba ? dias : undefined,
        ilimitada: !prueba && dur === "ilimitada", meses: prueba || dur === "ilimitada" ? null : Number(dur),
        renueva_id: renuevaId,
        venta,
      };
      const { data, error } = await sb.functions.invoke("neg-licencias", { body: cuerpo });
      if (error) {
        let msg = "No se pudo generar la licencia";
        try { msg = (await error.context.json()).error || msg; } catch { /* sin detalle */ }
        throw new Error(msg);
      }
      const lic = data.licencia;
      fl.hidden = true;
      $("#licencia-lista").hidden = false;
      $("#licencia-lista-info").textContent = `${nombreCliente(lic.cliente_id)} · PC ${lic.pc} · ` +
        venceTexto(lic);
      $("#licencia-texto").value = lic.licencia;
      $("#licencia-aviso").textContent = data.aviso || "";
      $("#licencia-aviso").hidden = !data.aviso;
      $("#copiar-nueva").onclick = () => copiar(lic.licencia);
      if (solicitudId !== null) {
        try {
          const { error: errorSolicitud } = await sb.from("web_solicitudes").update({ atendida: true }).eq("id", solicitudId);
          if (errorSolicitud) throw errorSolicitud;
        } catch {
          const aviso = $("#licencia-aviso");
          aviso.textContent = [data.aviso, "La licencia se emitió, pero no se pudo marcar la solicitud como atendida. No vuelvas a emitirla; marca la solicitud manualmente."].filter(Boolean).join(" ");
          aviso.hidden = false;
        }
      }
      cargar();
    } catch (e) {
      mostrarError(err, e.message || String(e));
    } finally {
      emitiendoLicencia = false;
      botonesCerrar.forEach(b => { b.disabled = false; });
      ocupado(boton, false);
    }
  });

  // importar el historial de licencias.bat (%APPDATA%\P2PAutoPay-Dueno\emitidas.csv)
  function leerCsv(texto) {
    const filas = [];
    let fila = [], campo = "", comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (comillas) {
        if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (ch === '"') comillas = false;
        else campo += ch;
      } else if (ch === '"') comillas = true;
      else if (ch === ",") { fila.push(campo); campo = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && texto[i + 1] === "\n") i++;
        fila.push(campo); campo = "";
        if (fila.some((x) => x !== "")) filas.push(fila);
        fila = [];
      } else campo += ch;
    }
    fila.push(campo);
    if (fila.some((x) => x !== "")) filas.push(fila);
    return filas;
  }

  /** Lo que dice la licencia por dentro ({cli, pc, ini, fin}); null si no se puede leer. */
  function datosLicencia(texto) {
    try {
      const b = texto.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const crudo = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(crudo, (c) => c.charCodeAt(0))));
    } catch {
      return null;
    }
  }

  /** "2026-10-16" o "16-10-2026" -> "2026-10-16"; otra cosa -> null */
  function fechaIso(texto) {
    const t = String(texto || "").trim();
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
  }

  $("#importar-csv").addEventListener("change", async (ev) => {
    const archivo = ev.target.files[0];
    ev.target.value = "";
    if (!archivo) return;
    const filas = leerCsv((await archivo.text()).replace(/^﻿/, ""));
    if (!filas.length) return avisar("El archivo está vacío");
    const cab = filas[0].map((x) => x.trim().toLowerCase());
    const idx = Object.fromEntries(["fecha", "cliente", "pc", "vence", "licencia"].map((k) => [k, cab.indexOf(k)]));
    if (idx.licencia < 0 || idx.pc < 0) return avisar("Ese no parece el emitidas.csv de licencias.bat");
    const yaEstan = new Set(D.licencias.map((l) => l.licencia));
    let nuevas = 0;
    for (const f of filas.slice(1)) {
      const texto = (f[idx.licencia] || "").trim();
      if (!texto.startsWith("P2PA1.") || yaEstan.has(texto)) continue;
      const nombre = (f[idx.cliente] || "Sin nombre").trim().slice(0, 120) || "Sin nombre";
      let cliente = D.clientes.find((c) => c.nombre.toLowerCase() === nombre.toLowerCase());
      if (!cliente) {
        const { data, error } = await sb.from("neg_clientes").insert({ nombre }).select().single();
        if (error) return avisar("Falló al importar: " + error.message);
        cliente = data;
        D.clientes.push(data);
      }
      // fechas y PC salen de la propia licencia (el csv trae "16-10-2026" e "ilimitada")
      const datos = datosLicencia(texto);
      const pc = String(datos?.pc || f[idx.pc] || "*").trim().toUpperCase();
      const fecha = datos?.ini || fechaIso(f[idx.fecha]);
      const vence = datos?.fin || (/ilimitada/i.test(f[idx.vence] || "") ? ILIMITADA : fechaIso(f[idx.vence]));
      const { error } = await sb.from("neg_licencias").insert({
        cliente_id: cliente.id, pc: pc.slice(0, 64), plan: pc === "*" ? "dueno" : "no_verificados",
        vence, estado: "emitida", pedido: "nueva", licencia: texto,
        ...(fecha ? { creada: fecha + "T12:00:00Z", emitida: fecha + "T12:00:00Z" } : {}),
      });
      if (error) return avisar("Falló al importar: " + error.message);
      yaEstan.add(texto);
      nuevas++;
    }
    avisar(nuevas ? `Importadas ${nuevas} licencias. Anota sus pagos en Ventas si quieres verlos en los ingresos` : "No había licencias nuevas en ese archivo");
    cargar();
  });

  // ---------------------------------------------------------------- clientes
  function pintarClientes(E) {
    const lista = D.clientes.map((c) => {
      const suyas = E.filter((e) => e.cliente_id === c.id);
      const vig = suyas.filter((e) => e.vigente);
      const pagado = D.ventas.filter((v) => v.cliente_id === c.id).reduce((s, v) => s + Number(v.monto_usd), 0);
      const proxima = vig.filter((e) => e.tipo !== "ilimitada").sort((a, b) => a.dias - b.dias)[0];
      return el("li", {},
        el("div", {},
          el("div", { class: "titulo" }, c.nombre),
          el("div", { class: "detalle" }, [c.contacto, `${vig.length} ${vig.length === 1 ? "licencia vigente" : "licencias vigentes"}`, c.notas].filter(Boolean).join(" · "))),
        el("div", { class: "lado" },
          proxima ? chipDias(proxima) : vig.length ? el("span", { class: "chip siempre" }, "Ilimitada") : null,
          el("span", { class: "monto" }, usd(pagado)),
          el("button", { type: "button", class: "boton pequeno", onclick: () => abrirFicha(c) }, "Ver ficha"),
          el("button", { type: "button", class: "boton pequeno", onclick: () => abrirCliente(c) }, "Editar")));
    });
    $("#lista-clientes").replaceChildren(...(lista.length ? lista : [el("li", { class: "vacio" }, "Aún no hay clientes. Se crean solos al generar su licencia.")]));
  }

  function abrirFicha(c) {
    $("#ficha-titulo").textContent = c.nombre;
    $("#ficha-contacto").textContent = [c.contacto, c.notas].filter(Boolean).join(" · ") || "Sin contacto ni notas";
    const lic = estados().filter(e => e.cliente_id === c.id);
    $("#ficha-licencias").replaceChildren(...(lic.length ? lic.map(e => filaLicencia(e, true)) : [el("li", {class:"vacio"}, "Sin licencias") ]));
    const pagos = D.ventas.filter(v => v.cliente_id === c.id);
    $("#ficha-pagos").replaceChildren(...(pagos.length ? pagos.map(v => el("li", {}, el("div", {}, `${fechaCorta(v.fecha)} · ${NOMBRE_PLAN[v.plan] || v.plan} · ${v.metodo || ""} · ${v.nota || ""}`), el("span", {class:"monto"}, usd(v.monto_usd)))) : [el("li", {class:"vacio"}, "Sin pagos anotados") ]));
    $("#ficha-pago").onclick = () => { $("#dlg-ficha").close(); abrirVenta(c); };
    $("#dlg-ficha").showModal();
  }

  let editandoCliente = null;
  function abrirCliente(c = null) {
    editandoCliente = c;
    const f = $("#form-cliente");
    f.reset();
    mostrarError($("#cliente-error"), "");
    $("#dlg-cliente-titulo").textContent = c ? "Editar cliente" : "Nuevo cliente";
    if (c) { f.nombre.value = c.nombre; f.contacto.value = c.contacto || ""; f.notas.value = c.notas || ""; }
    $("#dlg-cliente").showModal();
  }
  $("#nuevo-cliente").addEventListener("click", () => abrirCliente());
  $("#form-cliente").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (!exigirDatosActualizados($("#cliente-error"))) return;
    const f = ev.target;
    const datos = { nombre: f.nombre.value.trim(), contacto: f.contacto.value.trim() || null, notas: f.notas.value.trim() || null };
    if (!datos.nombre) return mostrarError($("#cliente-error"), "Escribe el nombre");
    const q = editandoCliente
      ? sb.from("neg_clientes").update(datos).eq("id", editandoCliente.id)
      : sb.from("neg_clientes").insert(datos);
    const { error } = await q;
    if (error) return mostrarError($("#cliente-error"), error.message);
    $("#dlg-cliente").close();
    avisar("Cliente guardado");
    cargar();
  });

  // ---------------------------------------------------------------- ventas
  function pintarVentas() {
    const lista = D.ventas.map((v) => el("li", {},
      el("div", {},
        el("div", { class: "titulo" }, nombreCliente(v.cliente_id)),
        el("div", { class: "detalle" }, [fechaCorta(v.fecha), NOMBRE_PLAN[v.plan] || v.plan, v.metodo, v.nota].filter(Boolean).join(" · "))),
      el("div", { class: "lado" },
        el("span", { class: "monto" }, usd(v.monto_usd)),
        el("button", { type: "button", class: "boton pequeno peligro", onclick: () => borrarVenta(v) }, "Borrar"))));
    $("#lista-ventas").replaceChildren(...(lista.length ? lista : [el("li", { class: "vacio" }, "Aún no hay pagos anotados. Se anotan solos al generar una licencia con monto.")]));
  }

  async function borrarVenta(v) {
    if (!confirm(`¿Borrar el pago de ${usd(v.monto_usd)} de ${nombreCliente(v.cliente_id)}?`)) return;
    const { error } = await sb.from("neg_ventas").delete().eq("id", v.id);
    if (error) return avisar("No se pudo borrar: " + error.message);
    avisar("Pago borrado");
    cargar();
  }

  function llenarLicenciasVenta() {
    const f = $("#form-venta");
    const sel = f.licencia_id;
    const disponibles = D.licencias.filter(l => f.cliente_id.value && String(l.cliente_id) === f.cliente_id.value);
    sel.replaceChildren(el("option", { value: "" }, "Sin vincular"), ...disponibles.map(l =>
      el("option", { value: String(l.id) }, `PC ${l.pc} · ${NOMBRE_PLAN[l.plan] || l.plan} · ${l.vence ? fechaCorta(l.vence) : "sin fecha"}`)));
  }
  $("#sel-cliente-venta").addEventListener("change", llenarLicenciasVenta);

  function abrirVenta(cliente = null) {
    const f = $("#form-venta");
    f.reset();
    llenarSelectsClientes();
    if (cliente) f.cliente_id.value = String(cliente.id);
    llenarLicenciasVenta();
    f.fecha.value = hoy();
    f.monto.value = "";
    mostrarError($("#venta-error"), "");
    $("#dlg-venta").showModal();
  }
  $("#nueva-venta").addEventListener("click", () => abrirVenta());
  let ventaEnCurso = false;
  $("#form-venta").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (ventaEnCurso) return;
    if (!exigirDatosActualizados($("#venta-error"))) return;
    const f = ev.target;
    const monto = Number(f.monto.value);
    if (!(monto > 0)) return mostrarError($("#venta-error"), "Escribe el monto");
    if (!f.fecha.value) return mostrarError($("#venta-error"), "Elige la fecha");
    if (!PanelModel.licenciaValida(D.licencias, f.cliente_id.value, f.licencia_id.value))
      return mostrarError($("#venta-error"), "Elige una licencia del mismo cliente.");
    ventaEnCurso = true;
    const boton = $('button[type="submit"]', f);
    ocupado(boton, true, "Guardando");
    mostrarError($("#venta-error"), "");
    try {
      const { error } = await sb.from("neg_ventas").insert({
        licencia_id: f.licencia_id.value ? Number(f.licencia_id.value) : null,
        fecha: f.fecha.value, cliente_id: f.cliente_id.value ? Number(f.cliente_id.value) : null,
        plan: f.plan.value, monto_usd: monto, metodo: f.metodo.value, nota: f.nota.value.trim() || null,
      });
      if (error) return mostrarError($("#venta-error"), error.message);
      $("#dlg-venta").close();
      avisar("Pago anotado");
      cargar();
    } catch (error) {
      mostrarError($("#venta-error"), "No se pudo guardar el pago: " + (error.message || error));
    } finally {
      ventaEnCurso = false;
      ocupado(boton, false);
    }
  });

  // La consulta independiente nunca retrasa la carga de las demás secciones.
  async function cargarGastos(version) {
    const controller = new AbortController();
    let timer;
    try {
      const consulta = sb.from("neg_gastos").select("id,fecha,descripcion,categoria,monto_usd,nota", {count:"exact"}).is("deleted_at", null).order("fecha", {ascending:false}).order("id", {ascending:false}).abortSignal(controller.signal);
      const r = await Promise.race([consulta, new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("Tiempo agotado")); }, 5000); })]);
      if (version !== versionGastos) return;
      gastosActualizados = PanelModel.completo(r);
      if (gastosActualizados) gastos = r.data;
    } catch (_) {
      if (version !== versionGastos) return;
      gastosActualizados = false;
    } finally { clearTimeout(timer); }
    if (version === versionGastos) pintarGastos();
  }
  // Los gastos son independientes: un fallo no bloquea ventas ni licencias.
  function pintarGastos() {
    const err = $("#gastos-error");
    if (!gastosActualizados) {
      mostrarError(err, "Gastos no disponibles o incompletos. Actualiza los datos antes de modificar gastos.");
      $("#lista-gastos").replaceChildren();
      $("#resultado-mes").textContent = "No disponible";
      $("#gastos-resumen").textContent = "No se pudieron obtener todos los gastos; no se muestran como cero.";
      return;
    }
    mostrarError(err, "");
    try {
      const r = PanelModel.resultadoRegistrado(ventasCompletas ? D.ventas : [], gastos, hoy().slice(0, 7));
      $("#resultado-mes").textContent = !ventasCompletas ? "No disponible: la lista de pagos puede estar incompleta." : `${usd(r.pagos)} pagos − ${usd(r.gastos)} gastos = ${usd(r.resultado)}`;
      $("#gastos-resumen").textContent = `Gastos anotados en total: ${usd(r.gastosTotal)}`;
    } catch (_) {
      $("#resultado-mes").textContent = "No disponible: hay montos inválidos o fuera de rango.";
      $("#gastos-resumen").textContent = "No disponible: revisa los montos registrados.";
    }
    $("#lista-gastos").replaceChildren(...(gastos.length ? gastos.map(g => el("li", {},
      el("div", {}, el("div", {class:"titulo"}, g.descripcion), el("div", {class:"detalle"}, [fechaCorta(g.fecha), g.categoria, g.nota].filter(Boolean).join(" · "))),
      el("div", {class:"lado"}, el("span", {class:"monto"}, usd(g.monto_usd)), el("button", {type:"button", class:"boton pequeno", onclick: () => abrirGasto(g)}, "Editar"), el("button", {type:"button", class:"boton pequeno peligro", onclick: () => borrarGasto(g)}, "Eliminar")))) : [el("li", {class:"vacio"}, "Aún no hay gastos anotados.")]));
  }
  function puedeGasto(error) {
    if (!exigirDatosActualizados(error)) return false;
    if (!gastosActualizados || cargaEnCurso || recargaPendiente) { mostrarError(error, "Los gastos no están actualizados. Actualiza los datos y vuelve a intentar."); return false; }
    return true;
  }
  // Persistir antes de enviar: una respuesta perdida no demuestra que no se guardó.
  let claveFormularioGasto = null;
  let aperturaGastoVersion = 0;
  async function claveGastoActual() {
    const {data, error} = await sb.auth.getSession();
    if (error || !data?.session?.user?.id) throw new Error("No se puede identificar la cuenta autenticada. Vuelve a iniciar sesión.");
    if (localStorage.getItem("p2p.gasto.pendiente.v1")) throw new Error("Hay un intento antiguo sin cuenta identificable. No se puede resolver automáticamente; contacta soporte antes de crear gastos.");
    return PanelModel.clavePendiente(SUPABASE_URL, data.session.user.id);
  }
  function pendienteGasto(clave) { return JSON.parse(localStorage.getItem(clave) || "null"); }
  async function consultaGastoConLimite(crearConsulta) {
    const controller = new AbortController(); let timer;
    try {
      return await Promise.race([
        crearConsulta().abortSignal(controller.signal),
        new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("Tiempo agotado")); }, 5000); })
      ]);
    } finally { clearTimeout(timer); }
  }
  async function abrirGasto(g = null) {
    if (gastoEnCurso || !puedeGasto($("#gastos-error"))) return;
    const apertura = ++aperturaGastoVersion;
    let clave;
    try { clave = await claveGastoActual(); } catch (e) { return mostrarError($("#gastos-error"), e.message); }
    if (gastoEnCurso || apertura !== aperturaGastoVersion) return;
    claveFormularioGasto = clave;
    gastoEditando = g; versionFormularioGasto = versionGastos; const f = $("#form-gasto"); f.reset();
    let pendiente;
    try { pendiente = !g && pendienteGasto(claveFormularioGasto); } catch (_) { return mostrarError($("#gastos-error"), "No se puede leer el intento pendiente. No se puede crear un gasto con seguridad."); }
    const valores = pendiente?.datos || g;
    f.fecha.value = valores?.fecha || hoy(); f.descripcion.value = valores?.descripcion || ""; f.categoria.value = valores?.categoria || ""; f.monto.value = valores?.monto_usd ?? ""; f.nota.value = valores?.nota || "";
    $("#gasto-titulo").textContent = g ? "Editar gasto" : "Anotar gasto";
    $('button[type="submit"]', f).textContent = pendiente ? "Resolver intento anterior" : "Guardar";
    mostrarError($("#gasto-form-error"), pendiente ? "Hay un intento anterior sin confirmar. Al guardar se comprobará antes de reintentar; pudo haberse guardado." : ""); $("#dlg-gasto").showModal();
  }
  $("#nuevo-gasto").addEventListener("click", () => abrirGasto());
  $("#dlg-gasto").addEventListener("cancel", e => { if (gastoEnCurso) e.preventDefault(); });
  $("#form-gasto").addEventListener("submit", async e => {
    e.preventDefault(); if (gastoEnCurso) return;
    const f = e.target, error = $("#gasto-form-error"), boton = $('button[type="submit"]', f);
    gastoEnCurso = true; ++aperturaGastoVersion;
    f.inert = true; ocupado(boton, true, "Guardando");
    try {
    if (!navigator.locks) return mostrarError(error, "Este navegador no permite coordinar los intentos entre pestañas. No se puede guardar con seguridad.");
    return await navigator.locks.request("p2p-gasto-escritura", {ifAvailable:true}, async lock => {
    if (!lock) return mostrarError(error, "Hay otra operación de gasto en curso en otra pestaña.");
    if (!puedeGasto(error)) return;
    try { if (await claveGastoActual() !== claveFormularioGasto) throw new Error("La cuenta cambió. Cierra el formulario y vuelve a abrirlo."); } catch (err) { return mostrarError(error, err.message); }
    if (gastoEditando && versionFormularioGasto !== versionGastos) return mostrarError(error, "Los datos cambiaron. Copia lo escrito, cierra y vuelve a abrir el gasto antes de guardar.");
    let centavos;
    try { centavos = PanelModel.centavos(f.monto.value); } catch (_) { centavos = 0; }
    const monto = centavos / 100;
    if (!f.fecha.value || !f.descripcion.value.trim() || !f.categoria.value.trim() || centavos <= 0 || !f.monto.validity.valid) return mostrarError(error, "Completa fecha, descripción, categoría y monto positivo en USD (hasta dos decimales).");
    const datos = {fecha:f.fecha.value, descripcion:f.descripcion.value.trim(), categoria:f.categoria.value.trim(), monto_usd:monto, nota:f.nota.value.trim() || null};
    if (!gastoEditando) {
      try { const anterior = pendienteGasto(claveFormularioGasto); if (anterior) PanelModel.verificarPendiente(anterior, datos); }
      catch (err) { return mostrarError(error, err.message); }
    }
    mostrarError(error, "");
    try {
      let r;
      if (gastoEditando) {
        r = await consultaGastoConLimite(() => PanelModel.filtrarGastoOriginal(sb.from("neg_gastos").update(datos), gastoEditando).is("deleted_at", null).select("id"));
      } else {
        let pendiente = pendienteGasto(claveFormularioGasto);
        if (pendiente) {
          PanelModel.verificarPendiente(pendiente, datos);
          const anterior = await consultaGastoConLimite(() => sb.from("neg_gastos").select("id,fecha,descripcion,categoria,monto_usd,nota,client_request_id,deleted_at").eq("client_request_id", pendiente.id));
          if (anterior.error || !Array.isArray(anterior.data) || anterior.data.length > 1) throw new Error("No se pudo comprobar el intento anterior");
          if (await claveGastoActual() !== claveFormularioGasto) throw new Error("La cuenta cambió durante la comprobación.");
          if (anterior.data.length) {
            const guardado = anterior.data[0];
            const coincide = Object.keys(pendiente.datos).every(k => k === "monto_usd" ? Number(guardado[k]) === pendiente.datos[k] : guardado[k] === pendiente.datos[k]);
            if (!coincide && !guardado.deleted_at && !confirm("El gasto anterior existe pero fue modificado. ¿Confirmas que ya revisaste la lista y quieres resolver este intento?")) return;
            if (pendienteGasto(claveFormularioGasto)?.id !== pendiente.id) throw new Error("Otro intento cambió en otra pestaña; actualiza antes de continuar.");
            localStorage.removeItem(claveFormularioGasto); $("#dlg-gasto").close(); avisar(guardado.deleted_at ? "El gasto anterior ya fue eliminado" : "El gasto ya estaba guardado"); gastosActualizados = false; pintarGastos(); cargar(); return;
          }
        }
        if (!pendiente) {
          pendiente = {id:crypto.randomUUID(), datos};
          localStorage.setItem(claveFormularioGasto, JSON.stringify(pendiente));
          if (localStorage.getItem(claveFormularioGasto) !== JSON.stringify(pendiente)) throw new Error("No se pudo conservar la clave del intento");
        }
        r = await consultaGastoConLimite(() => sb.from("neg_gastos").insert({...pendiente.datos, client_request_id:pendiente.id}).select("id"));
      }
      if (r.error) throw r.error;
      if (!r.data || r.data.length !== 1) throw new Error("El gasto cambió o ya no está disponible. Copia tus cambios y actualiza antes de reintentar.");
      if (!gastoEditando) { if (await claveGastoActual() !== claveFormularioGasto) throw new Error("La cuenta cambió; resuelve el intento con la cuenta original."); localStorage.removeItem(claveFormularioGasto); }
      $("#dlg-gasto").close(); avisar("Gasto guardado"); gastosActualizados = false; pintarGastos(); cargar();
    } catch (err) {
      gastosActualizados = false; pintarGastos();
      mostrarError(error, "Resultado incierto: el gasto pudo guardarse. Conserva estos datos y actualiza antes de reintentar. " + (err.message || err));
      error.append(el("button", {type:"button", class:"boton pequeno", onclick: () => cargar()}, "Actualizar datos"));
    }
    });
    } catch (err) {
      mostrarError(error, "No se pudo coordinar el guardado: " + (err.message || err));
    } finally { gastoEnCurso = false; f.inert = false; ocupado(boton, false); }
  });
  async function borrarGasto(g) {
    if (gastoEnCurso || !puedeGasto($("#gastos-error"))) return;
    if (!confirm(`¿Eliminar el gasto ${g.descripcion} de ${usd(g.monto_usd)}?`)) return;
    if (!puedeGasto($("#gastos-error"))) return;
    gastoEnCurso = true;
    try {
      const r = await consultaGastoConLimite(() => PanelModel.filtrarGastoOriginal(sb.from("neg_gastos").update({deleted_at:new Date().toISOString()}), g).is("deleted_at", null).select("id"));
      if (r.error) throw r.error;
      if (!r.data || r.data.length !== 1) throw new Error("El gasto cambió o ya no está disponible; no se eliminó.");
      avisar("Gasto eliminado"); gastosActualizados = false; pintarGastos(); cargar();
    } catch (err) { gastosActualizados = false; pintarGastos(); mostrarError($("#gastos-error"), "Resultado incierto: el gasto pudo eliminarse. Actualiza y comprueba antes de reintentar. " + (err.message || err)); }
    finally { gastoEnCurso = false; }
  }

  $("#reintentar-carga").addEventListener("click", () => cargar());

  // ---------------------------------------------------------------- arranque
  sb.auth.onAuthStateChange?.((_evento, session) => {
    if (!claveFormularioGasto) return;
    let actual;
    try { actual = PanelModel.clavePendiente(SUPABASE_URL, session?.user?.id); } catch (_) { actual = null; }
    if (actual !== claveFormularioGasto) {
      claveFormularioGasto = null;
      $("#form-gasto").reset();
      if ($("#dlg-gasto").open) $("#dlg-gasto").close();
      gastosActualizados = false;
      pintarGastos();
      mostrarError($("#gastos-error"), "La cuenta cambió. Actualiza los datos antes de gestionar gastos.");
    }
  });
  async function arrancar() {
    pantalla("cargando");
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return pantalla("entrar");
    const { data: esDueno, error } = await sb.rpc("neg_es_dueno");
    if (error || esDueno !== true) {
      $("#sin-permiso-correo").textContent = session.user.email;
      return pantalla("sin-permiso");
    }
    try {
      await cargar();
      pantalla("panel");
    } catch (e) {
      pantalla("panel");
      avisar("No pude leer los datos: " + (e.message || e));
    }
    // la llave del panel se prepara sola la primera vez
    sb.functions.invoke("neg-licencias", { body: { accion: "llave" } }).then(({ data }) => {
      if (data?.publica) { D.llave = data.publica; pintarLicencias(estados()); }
    });
  }

  // al volver a la pestana (p. ej. en el telefono) se refrescan los datos
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !$("#panel").hidden) cargar();
  });

  arrancar();
})();

