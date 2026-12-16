// Pix "copia e cola" estático (BR Code, padrão público do Banco Central / EMV). Só monta o texto que o cliente cola
// no app do banco, com o valor já preenchido. Não há confirmação automática de pagamento: a equipe confere no extrato.
export interface PixInput { key: string; name: string; city: string; amount: number; txid?: string }

const ascii = (s: string, max: number) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").trim().toUpperCase().slice(0, max);
const tlv = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;

/** CRC16/CCITT-FALSE (polinômio 0x1021, inicial 0xFFFF), como o padrão exige. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function pixCopiaECola(i: PixInput): string {
  if (!(i.amount > 0) || i.amount >= 1e9) throw new Error("valor inválido");
  const key = i.key.trim();
  if (!key || key.length > 77) throw new Error("chave inválida");
  const txid = (i.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body = tlv("00", "01")
    + tlv("26", tlv("00", "br.gov.bcb.pix") + tlv("01", key))
    + tlv("52", "0000") + tlv("53", "986") + tlv("54", i.amount.toFixed(2)) + tlv("58", "BR")
    + tlv("59", ascii(i.name, 25) || "RECEBEDOR") + tlv("60", ascii(i.city, 15) || "BRASIL")
    + tlv("62", tlv("05", txid)) + "6304";
  return body + crc16(body);
}
