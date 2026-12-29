import type { QuotePayload } from "../../lib/api";

export interface QuotePreset {
  id: string;
  name: string;
  summary: string;
  payload: QuotePayload;
}

export const QUOTE_PRESETS: QuotePreset[] = [
  {
    id: "young-urban",
    name: "Young Urban High-BM",
    summary: "Age 21, BM 110, dense city core",
    payload: {
      VehPower: 8,
      VehAge: 3,
      DrivAge: 21,
      BonusMalus: 110,
      Density: 12000,
      VehBrand: "B12",
      VehGas: "Regular",
      Area: "F",
      Region: "R11",
    },
  },
  {
    id: "experienced-rural",
    name: "Experienced Rural Low-BM",
    summary: "Age 52, BM 50, low-density village",
    payload: {
      VehPower: 5,
      VehAge: 7,
      DrivAge: 52,
      BonusMalus: 50,
      Density: 45,
      VehBrand: "B2",
      VehGas: "Diesel",
      Area: "A",
      Region: "R53",
    },
  },
  {
    id: "mid-suburban",
    name: "Mid-Tier Suburban",
    summary: "Age 38, BM 60, commuter belt",
    payload: {
      VehPower: 6,
      VehAge: 4,
      DrivAge: 38,
      BonusMalus: 60,
      Density: 350,
      VehBrand: "B1",
      VehGas: "Regular",
      Area: "C",
      Region: "R24",
    },
  },
];
