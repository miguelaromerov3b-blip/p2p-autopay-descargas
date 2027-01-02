// Cuenta visitas y clics de la pagina de forma anonima (tabla web_eventos de Supabase,
// se ve en el panel del negocio, pestana Pagina). No guarda nombre, correo ni IP: el
// visitante es un numero al azar en su navegador. Si algo falla, la pagina sigue igual.
// Las visitas del dueno no cuentan: el panel deja la marca p2pa-no-contar en su navegador.
(() => {
  const leer = (caja, clave) => { try { return window[caja].getItem(clave); } catch { return null; } };
  const guardar = (caja, clave, valor) => { try { window[caja].setItem(clave, valor); } catch { /* sin permiso */ } };
  if (location.hostname !== "p2pautopay.com" || navigator.webdriver || leer("localStorage", "p2pa-no-contar")) return;

  const azar = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g,
    (c) => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
  let visitante = leer("localStorage", "p2pa-visitante");
  const nuevo = !visitante;
  if (nuevo) guardar("localStorage", "p2pa-visitante", visitante = azar());

  // De donde viene: el ?utm_source= del enlace, la app que abrio la pagina o el sitio anterior.
  const ua = navigator.userAgent, sitio = new URLSearchParams(location.search);
  const CONOCIDOS = [["TikTok", /tiktok|musical_ly|bytedance/i], ["Instagram", /instagram|^ig$/i], ["Facebook", /facebook|fban|fbav|^fb$/i],
    ["WhatsApp", /whatsapp|wa\.me/i], ["Telegram", /telegram|^t\.me$/i], ["YouTube", /youtube|youtu\.be/i], ["Google", /google/i],
    ["Bing", /bing\./i], ["ChatGPT", /chatgpt|openai/i], ["GitHub", /github/i], ["Binance", /binance/i], ["X", /^t\.co$|twitter|^x\.com$/i]];
  const conocido = (t) => CONOCIDOS.find(([, r]) => r.test(t))?.[0];
  function origenDe() {
    const fuente = sitio.get("utm_source");
    if (fuente) return conocido(fuente) || fuente;
    const app = /musical_ly|bytedance|tiktok/i.test(ua) ? "TikTok" : /instagram/i.test(ua) ? "Instagram" : /fban|fbav/i.test(ua) ? "Facebook" : "";
    if (app) return app;
    try {
      const host = new URL(document.referrer).hostname.replace(/^www\./, "");
      return host === location.hostname ? "Directo" : conocido(host) || host;
    } catch { return "Directo"; }
  }

  // Una visita dura lo que la pestana, y el origen es el de la primera carga.
  let visita = leer("sessionStorage", "p2pa-visita"), origen = leer("sessionStorage", "p2pa-origen");
  if (!visita) {
    guardar("sessionStorage", "p2pa-visita", visita = azar());
    guardar("sessionStorage", "p2pa-origen", origen = origenDe());
  }
  const tableta = /ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua)) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const sistema = /windows/i.test(ua) ? "Windows" : /android/i.test(ua) ? "Android" : /iphone|ipad/i.test(ua) || (tableta && /macintosh/i.test(ua)) ? "iPhone o iPad"
    : /macintosh/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "Otro";
  const fijo = { p_visitante: visitante, p_visita: visita, p_origen: origen || "Directo", p_campana: sitio.get("utm_campaign"),
    p_equipo: tableta ? "Tableta" : /mobi|iphone/i.test(ua) ? "Teléfono" : "Computadora", p_sistema: sistema, p_nuevo: nuevo };

  const vistos = new Set();
  function anotar(tipo, dato = null, segundos = null) {
    fetch(`${SUPABASE_URL}/rpc/web_medir`, { method: "POST", headers: CABECERAS, keepalive: true,
      body: JSON.stringify({ ...fijo, p_tipo: tipo, p_dato: dato, p_segundos: segundos, p_edicion: document.documentElement.dataset.ed || "n" }),
    }).catch(() => {});
  }
  const unaVez = (tipo, dato) => { const k = `${tipo}|${dato}`; if (!vistos.has(k)) { vistos.add(k); anotar(tipo, dato); } };

  anotar("visita");

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (a?.dataset.descarga) return anotar("descarga", a.dataset.descarga === "verificados" ? "Verificados" : "No verificados");
    if (a && "contacto" in a.dataset) return anotar("contacto", a.dataset.mide || "Otro");
    if (a && a.host !== location.host) return unaVez("enlace", a.textContent.trim() || a.host);
    const v = e.target.closest("button[data-v]");
    if (v) unaVez("version", v.dataset.v === "1" ? "Verificados" : "No verificados");
  }, true);
  document.querySelectorAll("#preguntas details").forEach((d) => d.addEventListener("toggle", () => {
    if (d.open) unaVez("pregunta", d.querySelector("summary").textContent.trim());
  }));
  document.addEventListener("play", (e) => {
    if (e.target.matches?.("video")) unaVez("video", e.target.closest("figure")?.querySelector("figcaption")?.firstChild?.textContent.trim() || "Video");
  }, true);

  // Hasta donde bajan: se anota cada parte que pasa por el centro de la pantalla al menos un segundo.
  const PARTES = { inicio: "Portada", ventas: "Compras y ventas", posicionamiento: "Posicionamiento", bots: "Quién hace qué", dia: "Así cambia tu día",
    versiones: "En qué se diferencian", descargar: "Descargar", prueba: "Semana gratis", videos: "Videos", novedades: "Novedades",
    preguntas: "Preguntas", servicio: "Servicio al cliente", licencias: "Licencias" };
  const esperas = new Map();
  const centro = new IntersectionObserver((es) => es.forEach(({ target, isIntersecting }) => {
    clearTimeout(esperas.get(target));
    if (isIntersecting) esperas.set(target, setTimeout(() => { centro.unobserve(target); unaVez("seccion", PARTES[target.id]); }, 1000));
  }), { rootMargin: "-50% 0px -50% 0px" });
  Object.keys(PARTES).forEach((id) => { const el = document.getElementById(id); if (el) centro.observe(el); });

  // Tiempo con la pagina a la vista; se manda al salir o cambiar de pestana.
  let desde = document.hidden ? 0 : Date.now(), suma = 0, enviado = 0;
  const cortar = () => {
    if (desde) suma += Date.now() - desde;
    desde = 0;
    const s = Math.round(suma / 1000);
    if (s - enviado >= 3) { enviado = s; anotar("tiempo", null, s); }
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) cortar(); else desde = Date.now(); });
  addEventListener("pagehide", cortar);
})();
