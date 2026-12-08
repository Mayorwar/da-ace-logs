/**
 * Exact integer kobo <-> Naira formatting utilities (avoids IEEE-754 floating-point drift).
 */

export function formatNairaFromKobo(amountKobo: number): string {
  const safeInt = Math.trunc(Number.isFinite(amountKobo) ? amountKobo : 0);
  const negative = safeInt < 0;
  const abs = Math.abs(safeInt);
  const naira = Math.floor(abs / 100);
  const kobo = abs % 100;

  const formattedNaira = naira.toLocaleString("en-NG");
  const formattedKobo = String(kobo).padStart(2, "0");
  return `${negative ? "-" : ""}₦${formattedNaira}.${formattedKobo}`;
}

export function formatNairaAsciiFromKobo(amountKobo: number): string {
  return formatNairaFromKobo(amountKobo).replace("₦", "NGN ");
}

/**
 * Parse a decimal Naira string (e.g. "12500", "12,500.50") strictly into integer kobo.
 * Returns null if invalid or negative.
 */
export function parseNairaStringToKobo(raw: string): number | null {
  const cleaned = raw.trim().replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [nairaPart, koboPart = ""] = cleaned.split(".");
  const nairaInt = Number(nairaPart);
  const koboInt = Number(koboPart.padEnd(2, "0"));
  if (!Number.isSafeInteger(nairaInt) || !Number.isSafeInteger(koboInt)) {
    return null;
  }
  const total = nairaInt * 100 + koboInt;
  if (!Number.isSafeInteger(total) || total > 2_000_000_000) {
    return null;
  }
  return total;
}
