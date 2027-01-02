// Habla con la PC a través del servicio intermedio, que solo ve texto cifrado.
import { azar, cifrar, descifrar, preparar, sha256 } from "./cifrado.js";

const URL_API = "https://zgkicomjnrgtjhnjtrxm.supabase.co/rest/v1/rpc/";
const LLAVE_PUBLICA = "sb_publishable_N-SIwaLCYvcD2CBh2HO9MA_suMsJFWW"; // solo deja llamar funciones públicas
const ESPERA_MS = 25000;
const PC_SIN_SENAL_S = 75;   // la PC reintenta como mucho cada minuto
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export class Fallo extends Error {
  constructor(tipo, texto, extra) { super(texto); this.tipo = tipo; Object.assign(this, extra); }
}

// ---- lo que se guarda en este teléfono (IndexedDB: admite llaves que no se pueden copiar)
function base() {
  return new Promise((bien, mal) => {
    const r = indexedDB.open("p2pautopay-telefono", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("v");
    r.onsuccess = () => bien(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function guardado(modo, hacer) {
  const db = await base();
  try {
    return await new Promise((bien, mal) => {
      const t = db.transaction("v", modo), r = hacer(t.objectStore("v"));
      t.oncomplete = () => bien(r.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  } finally { db.close(); }
}
export const leer = () => guardado("readonly", (s) => s.get("vinculo"));
export const olvidar = () => guardado("readwrite", (s) => s.delete("vinculo"));
const guardar = (v) => guardado("readwrite", (s) => s.put(v, "vinculo"));

async function rpc(funcion, cuerpo) {
  let r;
  try {
    r = await fetch(URL_API + funcion, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: { apikey: LLAVE_PUBLICA, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  } catch { throw new Fallo("internet", "Tu teléfono no tiene conexión."); }
  const d = await r.json().catch(() => null);
  if (r.ok) return d;
  if (d?.code === "42501") throw new Fallo("desvinculado", "Este teléfono ya no está vinculado.");
  if (d?.code === "P0002") throw new Fallo("vencido", "El código venció o ya se usó. Muestra uno nuevo en la PC.");
  throw new Fallo("servicio", "El servicio no responde. Intenta otra vez en un momento.");
}

export async function vincular(codigo) {
  const { llave, publica, prueba } = await preparar(codigo);
  const clave = azar(32);
  await rpc("tel_vincular", { p_tel: codigo.tel, p_tel_hash: await sha256(clave), p_publica: publica, p_prueba: prueba });
  const fin = Date.now() + 40000;
  while (Date.now() < fin) {
    await espera(1000);
    const e = await rpc("tel_estado", { p_tel: codigo.tel, p_clave: clave });
    if (e.estado === "activo") {
      const v = { tel: codigo.tel, clave, llave, n: 0 };
      await guardar(v);
      navigator.storage?.persist?.().catch(() => {});
      return v;
    }
  }
  throw new Fallo("pc", "La PC no respondió. Revisa que la app esté abierta y muestra un código nuevo.");
}

// ---- pedidos: uno a la vez, cada uno con un número mayor que el anterior
let cola = Promise.resolve();
export function pedir(v, datos) {
  const turno = cola.then(() => unPedido(v, datos));
  cola = turno.catch(() => {});
  return turno;
}
async function unPedido(v, datos) {
  if (v.fuera) throw new Fallo("desvinculado", "Este teléfono ya no está vinculado.");
  const id = crypto.randomUUID();
  v.n = Math.max(v.n + 1, Date.now());
  await guardar(v);
  let e = await rpc("tel_pedir", { p_tel: v.tel, p_clave: v.clave, p_id: id, p_cuerpo: await cifrar(v.llave, v.tel, id, { ...datos, n: v.n }) });
  const fin = Date.now() + ESPERA_MS;
  while (Date.now() < fin) {
    if (e.pc_hace_s > PC_SIN_SENAL_S) break;
    await espera(600);
    e = await rpc("tel_respuesta", { p_tel: v.tel, p_clave: v.clave, p_id: id });
    if (!e.respuesta) continue;
    const r = await descifrar(v.llave, v.tel, id, e.respuesta)
      .catch(() => { throw new Fallo("servicio", "Llegó una respuesta que no es de tu PC."); });
    if (r.error) throw new Fallo(r.error, r.motivo || "La PC no pudo responder.", { quedan: r.quedan });
    return r;
  }
  throw new Fallo("pc", "Tu PC no responde. Revisa que esté encendida, con internet y con la app abierta.");
}
