/** The two parts of the menu. Every category belongs to one; Food is shown first. */
export type MenuSection = "food" | "drinks";

export const MENU_SECTIONS: { id: MenuSection; label: string }[] = [
  { id: "food", label: "Food" },
  { id: "drinks", label: "Drinks" },
];

export function menuSectionOf(value: unknown): MenuSection {
  return value === "drinks" ? "drinks" : "food";
}
