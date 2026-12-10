import { NAV_ITEMS } from "@/lib/validations/view-catalog";
import type { NavItemKey, NavItemSetting } from "@/lib/validations/view-types";

export type NavRow = { key: NavItemKey; label: string; hidden: boolean };

/** Every menu item in the account's order. Items not in the settings follow their standard predecessor. */
export function orderNavItems(settings: NavItemSetting[] | null): NavRow[] {
  const standard = (key: NavItemKey) => NAV_ITEMS.find((n) => n.key === key)?.label ?? key;
  const rows: NavRow[] = (settings ?? []).map((s) => ({
    key: s.key,
    label: s.label ?? standard(s.key),
    hidden: s.hidden,
  }));
  NAV_ITEMS.forEach((item, index) => {
    if (rows.some((r) => r.key === item.key)) return;
    const after = rows.findIndex((r) => r.key === NAV_ITEMS[index - 1]?.key);
    rows.splice(after + 1, 0, { key: item.key, label: item.label, hidden: false });
  });
  return rows;
}
