import crypto from "crypto";
import type argon2Type from "argon2";

type Argon2Module = typeof argon2Type;

const SCRYPT_PREFIX = "$scrypt$";
const SCRYPT_KEYLEN = 64;

let argon2ModulePromise: Promise<Argon2Module | null> | null = null;

async function loadArgon2(): Promise<Argon2Module | null> {
  if (!argon2ModulePromise) {
    argon2ModulePromise = import("argon2")
      .then((mod) => (mod.default ?? mod) as Argon2Module)
      .catch(() => null);
  }
  return argon2ModulePromise;
}

function scryptHash(plainPassword: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(
      plainPassword,
      salt,
      SCRYPT_KEYLEN,
      { N: 16384, r: 8, p: 1 },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(`${SCRYPT_PREFIX}${salt}$${derivedKey.toString("hex")}`);
      }
    );
  });
}

function scryptVerify(storedHash: string, plainPassword: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.slice(SCRYPT_PREFIX.length).split("$");
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    const expected = Buffer.from(keyHex, "hex");
    crypto.scrypt(
      plainPassword,
      salt,
      expected.length,
      { N: 16384, r: 8, p: 1 },
      (err, derivedKey) => {
        if (err || derivedKey.length !== expected.length) {
          resolve(false);
          return;
        }
        resolve(crypto.timingSafeEqual(derivedKey, expected));
      }
    );
  });
}

// Precomputed valid hash used to equalize timing when a user does not exist.
let dummyHashPromise: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword("dummy-timing-equalizer-password");
  }
  return dummyHashPromise;
}

export async function hashPassword(plainPassword: string): Promise<string> {
  const argon2 = await loadArgon2();
  if (argon2) {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MiB
      timeCost: 3,
      parallelism: 1,
    });
  }
  return scryptHash(plainPassword);
}

export async function verifyPassword(
  passwordHash: string,
  plainPassword: string
): Promise<boolean> {
  try {
    if (passwordHash.startsWith(SCRYPT_PREFIX)) {
      return await scryptVerify(passwordHash, plainPassword);
    }
    const argon2 = await loadArgon2();
    if (!argon2) {
      return false;
    }
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(plainPassword: string): Promise<void> {
  try {
    const dummy = await getDummyHash();
    await verifyPassword(dummy, plainPassword);
  } catch {
    // Ignore errors during dummy check
  }
}
