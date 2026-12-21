/**
 * Runtime workspace mode & dataset classification constants.
 * Keeps DEMO working data and future PRODUCTION data strictly separated without
 * disabling or hiding the active 8,460-record demo CSV dataset during development.
 */

export const DATA_CLASSIFICATION_DEMO = "demo";
export const DATA_CLASSIFICATION_SYNTHETIC = "synthetic";
export const DATA_CLASSIFICATION_PRODUCTION = "production";

export const APP_MODE_LABEL = "Demo & Synthetic Test Workspace + Dev Multi-User Auth";

export const VPS_PRODUCTION_NOTES = [
  "Original Demo CSV (Metadata-Format.csv, 8,460 rows) is preserved separately for compatibility checks.",
  "Synthetic Test CSV (TKD_Synthetic_Test_Metadata.csv, 2,520 rows) provides 5 synthetic users across 10 countries, 3 years, all 12 months, and 7 platforms for full feature testing.",
  "Neither demo nor synthetic User IDs represent real TKD production customers.",
  "When real production CSV data is supplied later, it imports cleanly under 'production' classification without mixing test data.",
  "External TKD VPS database & KHRONIQ SMS OTP provider remain separate production integrations.",
];
