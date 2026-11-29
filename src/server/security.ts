import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { env } from "./env";
function derive(
  password: string,
  salt: string,
  N: number,
  r: number,
  p: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(
      password,
      salt,
      64,
      { N, r, p, maxmem: 256 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
export const randomToken = () => randomBytes(32).toString("base64url");
export const hashToken = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await derive(password, salt, 131072, 8, 1);
  return `scrypt$131072$8$1$${salt}$${derived.toString("hex")}`;
}
export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  const legacy = hash.startsWith("scrypt:");
  const parts = hash.split(legacy ? ":" : "$");
  const algorithm = parts[0],
    salt = legacy ? parts[1] : parts[4],
    key = legacy ? parts[2] : parts[5];
  const [N, r, p] = legacy ? [16384, 8, 1] : parts.slice(1, 4).map(Number);
  if (
    algorithm !== "scrypt" ||
    !salt ||
    !key ||
    (!legacy && (N !== 131072 || r !== 8 || p !== 1))
  )
    return false;
  const original = Buffer.from(key, "hex");
  const derived = await derive(password, salt, N, r, p);
  return (
    original.length === derived.length && timingSafeEqual(original, derived)
  );
}
function encryptionKey() {
  if (!/^[a-f\d]{64}$/i.test(env.encryptionKey))
    throw new Error("Server encryption key is not configured.");
  return Buffer.from(env.encryptionKey, "hex");
}
export function encrypt(value: string): string {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), ciphertext]
    .map((x) => x.toString("base64url"))
    .join(".");
}
export function decrypt(value: string): string {
  const [iv, tag, text] = value
    .split(".")
    .map((x) => Buffer.from(x, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(text), decipher.final()]).toString(
    "utf8",
  );
}
export function toMinor(value: string): bigint {
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(value))
    throw new Error(
      "Nilai uang harus angka positif dengan maksimal dua desimal.",
    );
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function fromMinor(value: bigint): string {
  const negative = value < 0n;
  const n = negative ? -value : value;
  return `${negative ? "-" : ""}${n / 100n}.${String(n % 100n).padStart(2, "0")}`;
}
export function safeAuditData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      /password|secret|token|cookie|recovery|email|phone|contact|notes|needs|authority|address|reason|summary|title|company|idea|scope|evidence/i.test(
        key,
      )
        ? "[disamarkan]"
        : value,
    ]),
  );
}
