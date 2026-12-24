const SYMBOLS = /CA\$|A\$|KM|CHF|[$€£¥₹]/gi;

/**
 * A number the way people write it: "1,250.50", "1.250,50", "1 250", "€ 12,5", "12%".
 * Null when it isn't one, or when it could be read two ways and one would be wrong.
 */
export function readNumber(text: string): number | null {
  let s = text.trim().replace(/^\((.+)\)$/, "-$1").replace(SYMBOLS, "").replace(/^([-+])\s+/, "$1").trim();
  const percent = s.endsWith("%");
  if (percent) s = s.slice(0, -1).trim();
  if (/^[-+]?\d{1,3}([ \u00a0\u202f'’]\d{3})+(?=[.,]|$)/.test(s)) s = s.replace(/[ \u00a0\u202f'’]/g, "");
  if (!/^[-+]?(\d[\d.,]*|[.,]\d+)$/.test(s)) return null;
  const sign = s.startsWith("-") ? -1 : 1;
  s = s.replace(/^[-+]/, "");
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  // The mark that comes last, or stands alone without three digits after it, is the decimal one.
  let decimal = "";
  if (comma >= 0 && dot >= 0) decimal = comma > dot ? "," : ".";
  else if (dot >= 0 && s.indexOf(".") === dot) decimal = ".";
  else if (comma >= 0 && s.indexOf(",") === comma && !/^[1-9]\d{0,2},\d{3}$/.test(s)) decimal = ",";
  const cut = decimal ? s.lastIndexOf(decimal) : s.length;
  const whole = s.slice(0, cut), part = s.slice(cut + 1);
  if (/[.,]/.test(whole) && !/^\d{1,3}(,\d{3})+$|^\d{1,3}(\.\d{3})+$/.test(whole)) return null;
  if (decimal && whole.includes(decimal)) return null;
  const n = (sign * Number(`${whole.replace(/[.,]/g, "") || 0}.${part || 0}`)) / (percent ? 100 : 1);
  return Number.isFinite(n) ? Number(n.toPrecision(15)) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const EPOCH = Date.UTC(1899, 11, 30);

/** A date as the serial number spreadsheets store: "2027-05-22", "22 May 2027", "22.5.2027", "5/22/2027". */
export function readDate(text: string, monthFirst = false): number | null {
  const s = text.trim().toLowerCase();
  let y = 0, m = 0, d = 0;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})\.?\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/.exec(s))) [d, m, y] = [+x[1], MONTHS.indexOf(x[2]) + 1, +x[3]];
  else if ((x = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s))) [m, d, y] = [MONTHS.indexOf(x[1]) + 1, +x[2], +x[3]];
  else if ((x = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})\.?$/.exec(s))) [d, m, y] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) {
    [d, m, y] = [+x[1], +x[2], +x[3]];
    if (d <= 12 && (monthFirst || m > 12)) [d, m] = [m, d];
  } else return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return Math.round((at.getTime() - EPOCH) / 86_400_000);
}

export const isoDate = (serial: number) => new Date(EPOCH + Math.round(serial) * 86_400_000).toISOString().slice(0, 10);
