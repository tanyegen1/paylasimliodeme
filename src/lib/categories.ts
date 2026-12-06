export const CATEGORIES = [
  "rent", "utilities", "internet", "groceries", "food", "transport", "lodging", "fun", "shopping", "health",
  "software", "hosting", "marketing", "legal", "office", "other",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_EMOJI: Record<Category, string> = {
  rent: "🏠", utilities: "💡", internet: "📶", groceries: "🛒", food: "🍽️", transport: "🚕", lodging: "🛏️", fun: "🎟️", shopping: "🛍️", health: "💊",
  software: "💻", hosting: "🌐", marketing: "📣", legal: "⚖️", office: "🪑", other: "🧾",
};
/** Grup türüne göre öne çıkan kategoriler. */
export const CATEGORIES_BY_TYPE: Record<string, Category[]> = {
  home: ["rent", "utilities", "internet", "groceries", "shopping", "other"],
  trip: ["lodging", "transport", "food", "fun", "groceries", "other"],
  meal: ["food", "fun", "transport", "other"],
  event: ["food", "fun", "shopping", "transport", "other"],
  work: ["software", "hosting", "marketing", "legal", "office", "transport", "food", "other"],
  other: [...CATEGORIES],
};
