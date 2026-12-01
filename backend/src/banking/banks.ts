/**
 * Bank codes as they appear in an Iranian IBAN (characters 5-7). The names are the ones shown to the
 * customer. A code that is not in this table is refused (`IBAN_INVALID`, reason `bank`); add a row when
 * the central bank's list names a bank we should accept. Review the table against the current list
 * before launch (the codes below are the long-standing ones).
 */
export const BANK_NAMES: Readonly<Record<string, string>> = {
  "010": "بانک مرکزی",
  "011": "بانک صنعت و معدن",
  "012": "بانک ملت",
  "013": "بانک رفاه کارگران",
  "014": "بانک مسکن",
  "015": "بانک سپه",
  "016": "بانک کشاورزی",
  "017": "بانک ملی ایران",
  "018": "بانک تجارت",
  "019": "بانک صادرات ایران",
  "020": "بانک توسعه صادرات",
  "021": "پست بانک ایران",
  "022": "بانک توسعه تعاون",
  "051": "موسسه اعتباری توسعه",
  "052": "بانک قوامین",
  "053": "بانک کارآفرین",
  "054": "بانک پارسیان",
  "055": "بانک اقتصاد نوین",
  "056": "بانک سامان",
  "057": "بانک پاسارگاد",
  "058": "بانک سرمایه",
  "059": "بانک سینا",
  "060": "بانک قرض‌الحسنه مهر ایران",
  "061": "بانک شهر",
  "062": "بانک آینده",
  "063": "بانک انصار",
  "064": "بانک گردشگری",
  "065": "بانک حکمت ایرانیان",
  "066": "بانک دی",
  "069": "بانک ایران زمین",
  "070": "بانک قرض‌الحسنه رسالت",
};
