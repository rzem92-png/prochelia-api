const SENSITIVE_INPUT_PATTERNS = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i,
  /(?:\\+33|0033|0)[1-9](?:[\\s.-]?\\d{2}){4}/,
  /(?:sk_(?:live|test)_[A-Za-z0-9]{12,}|rk_(?:live|test)_[A-Za-z0-9]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\\s+[A-Za-z0-9._~+\\/-]{20,}|whsec_[A-Za-z0-9]{12,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:api[_-]?key|password|token|secret)\\s*[:=]\\s*\\S+)/i,
  /\\b[12][\\s.-]?\\d{2}[\\s.-]?\\d{2}[\\s.-]?\\d{2}[\\s.-]?\\d{3}[\\s.-]?\\d{3}[\\s.-]?\\d{2}\\b/
];

const IBAN_CANDIDATE = /\\b[A-Z]{2}\\d{2}(?:[\\s-]?[A-Z0-9]){11,30}\\b/gi;
const CARD_CANDIDATE = /\\b(?:\\d[ -]?){12,18}\\d\\b/g;

function hasIban(value) {
  for (const match of value.matchAll(IBAN_CANDIDATE)) {
    const normalized = match[0].replace(/[\\s-]/g, "").toUpperCase();
    if (normalized.length >= 15 && normalized.length <= 34 &&
        /^[A-Z]{2}\\d{2}[A-Z0-9]+$/.test(normalized) &&
        /\\d/.test(normalized.slice(4))) return true;
  }
  return false;
}

function passesLuhn(value) {
  const digits = value.replace(/[ -]/g, "");
  if (digits.length < 13 || digits.length > 19 || !/^\\d+$/.test(digits)) return false;
  let sum = 0;
  let doubleDigit = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum > 0 && sum % 10 === 0;
}

function hasPaymentCard(value) {
  for (const match of value.matchAll(CARD_CANDIDATE)) {
    if (passesLuhn(match[0])) return true;
  }
  return false;
}

export function containsSensitiveInput(value) {
  if (typeof value !== "string") return true;
  return SENSITIVE_INPUT_PATTERNS.some((pattern) => pattern.test(value)) ||
    hasIban(value) ||
    hasPaymentCard(value);
}
