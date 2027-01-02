// Cifrado entre este teléfono y la PC. Espejo de src/verificados/telefono/cifrado.py
// (repo p2p-autopay): si se cambia algo aquí, hay que cambiarlo allá.
const txt = (s) => new TextEncoder().encode(s);
const SUB = crypto.subtle;

export const b64 = (buf) => btoa(Array.from(new Uint8Array(buf), (c) => String.fromCharCode(c)).join(""))
  .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
export const deB64 = (s) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
export const azar = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async (s) => Array.from(new Uint8Array(await SUB.digest("SHA-256", txt(s))),
  (b) => b.toString(16).padStart(2, "0")).join("");

// Lee lo que trae el QR: 1.<teléfono>.<secreto>.<llave pública de la PC>
export function leerCodigo(texto) {
  const m = /#1\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]{43})\.([\w-]{87})$/.exec(texto || "");
  return m && { tel: m[1], secreto: m[2], publicaPc: m[3] };
}

// La llave privada nace aquí y no se puede sacar del teléfono; la llave común tampoco.
export async function preparar({ tel, secreto, publicaPc }) {
  const par = await SUB.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const publica = b64(await SUB.exportKey("raw", par.publicKey));
  const pc = await SUB.importKey("raw", deB64(publicaPc), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const comun = await SUB.importKey("raw", await SUB.deriveBits({ name: "ECDH", public: pc }, par.privateKey, 256), "HKDF", false, ["deriveKey"]);
  const llave = await SUB.deriveKey({ name: "HKDF", hash: "SHA-256", salt: deB64(secreto), info: txt("p2pautopay-telefono-v1|" + tel) },
    comun, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const mac = await SUB.importKey("raw", deB64(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prueba = b64(await SUB.sign("HMAC", mac, txt(`vincular|${tel}|${publica}`)));
  return { llave, publica, prueba };
}

const atado = (hacia, tel, id) => txt(`${hacia}|${tel}|${id}`);

export async function cifrar(llave, tel, id, datos) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await SUB.encrypt({ name: "AES-GCM", iv, additionalData: atado("pc", tel, id) }, llave, txt(JSON.stringify(datos))));
  const todo = new Uint8Array(12 + ct.length);
  todo.set(iv); todo.set(ct, 12);
  return b64(todo);
}

export async function descifrar(llave, tel, id, texto) {
  const crudo = deB64(texto);
  const claro = await SUB.decrypt({ name: "AES-GCM", iv: crudo.subarray(0, 12), additionalData: atado("tel", tel, id) }, llave, crudo.subarray(12));
  return JSON.parse(new TextDecoder().decode(claro));
}
