/** Tekrarlayan giderlerin sıklıkları (sunucu ve arayüz ortak). */
export const FREQUENCIES = ["daily", "weekly", "monthly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
/** Geçmişe dönük başlangıç sınırı (gün): geriye dönük çok sayıda kayıt birden oluşmasın. */
export const BACKDATE_DAYS: Record<Frequency, number> = { daily: 31, weekly: 92, monthly: 3660, yearly: 3660 };
/** Yaklaşık yıllık tekrar sayısı (yalnızca "yılda yaklaşık" bilgisi için; hesaplamada kullanılmaz). */
export const PER_YEAR: Record<Frequency, number> = { daily: 365, weekly: 52, monthly: 12, yearly: 1 };
