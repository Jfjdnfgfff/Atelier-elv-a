import { normalizeSearchText, tokenizeSearchText } from './searchIndexCore';

/**
 * تطبيع الأرقام الهاتفية (يحوّل الأرقام العربية/الفارسية إلى لاتينية ويزيل المسافات والرموز)
 */
export function normalizePhoneDigits(input?: string | null): string {
  if (!input) return '';
  return String(input)
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\D+/g, '');
}

/**
 * توليد صيغ الهاتف المكافئة (مثلاً +213550... ↔ 0550... ↔ 550...)
 */
function buildPhoneVariants(digits: string): string[] {
  if (!digits) return [];
  const variants = new Set<string>([digits]);
  if (digits.startsWith('00213') && digits.length > 5) {
    const local = digits.slice(5);
    variants.add(local);
    variants.add(`0${local}`);
  } else if (digits.startsWith('213') && digits.length > 3) {
    const local = digits.slice(3);
    variants.add(local);
    variants.add(`0${local}`);
  } else if (digits.startsWith('0') && digits.length > 1) {
    variants.add(digits.slice(1));
  }
  return Array.from(variants);
}

/**
 * فحص ذكي لمطابقة استعلام بحث (بالاسم العربي/الفرنسي أو برقم الهاتف أو أي نص مرافق):
 * - يوحّد الهمزات (أ/إ/آ/ء -> ا)، التاء المربوطة (ة -> ه)، الياء (ى -> ي)، التشكيل، والأرقام العربية.
 * - يدعم البحث بعدة كلمات بأي ترتيب (كل كلمة في البحث يجب أن تطابق نصاً أو رقماً هاتفياً).
 * - يدعم البحث برقم الهاتف مع أو بدون مسافات/شرطات ومع +213 أو 0.
 */
export function matchesPersonQuery(
  query: string,
  fields: {
    names?: Array<string | undefined | null>;
    phones?: Array<string | undefined | null>;
    extras?: Array<string | undefined | null>;
  }
): boolean {
  const rawQuery = (query || '').trim();
  if (!rawQuery) return true;

  const haystackText = normalizeSearchText(
    [...(fields.names || []), ...(fields.extras || []), ...(fields.phones || [])]
      .filter(Boolean)
      .join(' ')
  );

  const candidatePhones = (fields.phones || [])
    .map(p => normalizePhoneDigits(p))
    .filter(Boolean);

  // 1) إذا كان البحث عبارة عن رقم هاتف (يحتوي على أرقام فقط مع مسافات/رموز مثل 05 50 أو +213...)
  const queryDigits = normalizePhoneDigits(rawQuery);
  const queryHasLetters = /\p{L}/u.test(rawQuery);
  if (!queryHasLetters && queryDigits.length > 0) {
    const qPhoneVariants = buildPhoneVariants(queryDigits);
    for (const cand of candidatePhones) {
      const candVariants = buildPhoneVariants(cand);
      for (const qv of qPhoneVariants) {
        if (!qv) continue;
        if (candVariants.some(cv => cv.includes(qv))) {
          return true;
        }
      }
    }
    return haystackText.includes(queryDigits);
  }

  // 2) بحث بالاسم (أو اسم + رقم معاً): كل توكن مُطبَّع يجب أن يظهر في النص الموحَّد أو في الهاتف
  const queryTokens = tokenizeSearchText(rawQuery);
  if (queryTokens.length === 0) {
    return haystackText.includes(rawQuery.toLowerCase());
  }

  return queryTokens.every(token => {
    if (haystackText.includes(token)) return true;
    const tokenDigits = normalizePhoneDigits(token);
    if (tokenDigits.length >= 2) {
      const tv = buildPhoneVariants(tokenDigits);
      for (const cand of candidatePhones) {
        const cv = buildPhoneVariants(cand);
        if (tv.some(q => q && cv.some(c => c.includes(q)))) {
          return true;
        }
      }
    }
    return false;
  });
}
