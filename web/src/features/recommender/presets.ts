export interface RecommenderPreset {
  id: string;
  name: string;
  summary: string;
  holdings: string[];
  needs: string[];
}

export const RECOMMENDER_PRESETS: RecommenderPreset[] = [
  {
    id: "cold-start",
    name: "New Household (Cold-Start)",
    summary: "0 policies held; family & home needs routed to rules",
    holdings: [],
    needs: ["family", "home", "bicycle"],
  },
  {
    id: "car-liability",
    name: "Car + Liability Holder",
    summary: "Personalized EASE co-occurrence ranking",
    holdings: ["APERSAUT", "AWAPART"],
    needs: [],
  },
  {
    id: "multi-policy",
    name: "Multi-Policy Household",
    summary: "Car, fire, and caravan held; rank unheld products",
    holdings: ["APERSAUT", "ABRAND", "CARAVAN"],
    needs: [],
  },
];

export const PRODUCT_GROUPS: Array<{ label: string; codes: string[] }> = [
  {
    label: "Liability",
    codes: ["AWAPART", "AWABEDR", "AWALAND"],
  },
  {
    label: "Motor & Transport",
    codes: ["APERSAUT", "ABESAUT", "AMOTSCO", "AVRAAUT", "AAANHANG", "ATRACTOR", "AWERKT", "ABROM"],
  },
  {
    label: "Property & Fire",
    codes: ["ABRAND", "AINBOED", "CARAVAN"],
  },
  {
    label: "Personal, Life & Leisure",
    codes: ["ALEVEN", "APERSONG", "AGEZONG", "AWAOREG", "ABYSTAND", "AZEILPL", "APLEZIER", "AFIETS"],
  },
];
