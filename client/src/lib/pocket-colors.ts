export const pocketColor = (type: string, product: string) =>
  type === "goal"
    ? "var(--color-goal)"
    : (
        {
          kif: "var(--color-lapis-deep)",
          amian: "var(--color-amian)",
          qatreh: "var(--color-qatreh)",
          gold: "var(--color-gold)",
        } as Record<string, string>
      )[product];

/** رنگ‌های جیب: هر دو سر طیف با متن سفید خوانا هستند */
export const POCKET_COLORS: Record<string, { from: string; to: string; name: string }> = {
  lapis: { from: "#10247f", to: "#2f4bd0", name: "آبی ایرانی" },
  firoozeh: { from: "#0a6f7a", to: "#0e8a96", name: "فیروزه‌ای" },
  anar: { from: "#8c1738", to: "#c92f5a", name: "اناری" },
  saffron: { from: "#8f5200", to: "#b87408", name: "زعفرانی" },
  plum: { from: "#3d1f73", to: "#6a43b5", name: "بادمجانی" },
  kariman: { from: "#0b3f4f", to: "#0e7490", name: "کریمان" },
  slate: { from: "#1f2a44", to: "#46557a", name: "سربی" },
  pistachio: { from: "#1f5c3b", to: "#378a5b", name: "پسته‌ای" },
};
