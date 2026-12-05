const companyThemes: Record<string, { color: string; rgb: string }> = {
  netflix: { color: "#e50914", rgb: "229, 9, 20" },
  nvidia: { color: "#76b900", rgb: "118, 185, 0" },
  oracle: { color: "#f44336", rgb: "244, 67, 54" },
  zomato: { color: "#ef4f5f", rgb: "239, 79, 95" },
  spacex: { color: "#60a5fa", rgb: "96, 165, 250" },
  swiggy: { color: "#fc8019", rgb: "252, 128, 25" },
  apple: { color: "#cbd5e1", rgb: "203, 213, 225" },
  google: { color: "#4285f4", rgb: "66, 133, 244" },
  microsoft: { color: "#00a4ef", rgb: "0, 164, 239" },
  amazon: { color: "#ff9900", rgb: "255, 153, 0" },
};

export function getCompanyTheme(company = "", type = "Technical") {
  const name = company.toLowerCase().replace(/[^a-z0-9]/g, "");
  return companyThemes[name]
    || (/behavior/i.test(type) ? { color: "#2dd4bf", rgb: "45, 212, 191" }
      : /mix/i.test(type) ? { color: "#fbbf24", rgb: "251, 191, 36" }
        : { color: "#8b8dff", rgb: "139, 141, 255" });
}
