/**
 * Names and descriptions of the verification levels. The level itself and every limit come from the server
 * (`GET /me`, `GET /me/limits`); this is only how a level reads.
 */
export const KYC_LEVELS = [
  { level: 0, label: "تأیید نشده", needs: "", eta: "" },
  { level: 1, label: "پایه", needs: "کد ملی و تاریخ تولد", eta: "همین حالا" },
  { level: 2, label: "میانی", needs: "تطبیق چهره و کارت ملی", eta: "حدود ۵ دقیقه" },
  { level: 3, label: "کامل", needs: "مدرک نشانی و تأیید کارشناس", eta: "حداکثر یک روز کاری" },
] as const;

export const kycLabel = (level: number): string => KYC_LEVELS[level]?.label ?? KYC_LEVELS[0].label;

/** "احراز نشده" for a new account, otherwise "سطح …". */
export const kycBadge = (level: number): string =>
  level > 0 ? `سطح ${kycLabel(level)}` : "احراز نشده";
