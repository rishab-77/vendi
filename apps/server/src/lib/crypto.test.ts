import test from "node:test";
import assert from "node:assert/strict";

process.env.ENCRYPTION_KEY = "ab".repeat(32);
process.env.SESSION_SECRET = "cd".repeat(32);
process.env.DATABASE_URL = "postgresql://localhost/vendi_test";

// Load crypto after setting the variables that env.ts validates.
const { encrypt, decrypt } = await import("./crypto.ts");

test("a secret survives a round trip and gets a fresh IV each time", () => {
  const first = encrypt("practice-api-key");
  const second = encrypt("practice-api-key");

  assert.equal(decrypt(first), "practice-api-key");
  assert.equal(decrypt(second), "practice-api-key");
  assert.notEqual(first.iv, second.iv);
});

test("changing one bit of ciphertext makes decryption throw", () => {
  const encrypted = encrypt("practice-api-key");
  const bytes = Buffer.from(encrypted.ciphertext, "base64");

  bytes[0] ^= 1;

  const tampered = { ...encrypted, ciphertext: bytes.toString("base64") };
  assert.throws(() => decrypt(tampered));
});