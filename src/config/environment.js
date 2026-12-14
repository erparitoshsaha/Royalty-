/**
 * Runtime workspace mode & dataset classification constants.
 * Keeps DEMO working data and future PRODUCTION data strictly separated without
 * disabling or hiding the active 8,460-record demo CSV dataset during development.
 */

export const DATA_CLASSIFICATION_DEMO = "demo";
export const DATA_CLASSIFICATION_PRODUCTION = "production";

export const APP_MODE_LABEL = "Demo Working Dataset + Dev Multi-User Auth";

export const VPS_PRODUCTION_NOTES = [
  "Current active dataset (Metadata-Format.csv, 8,460 rows) is DEMO DATA for development and testing.",
  "Demo User IDs and dev test accounts do NOT represent real TKD production customer accounts.",
  "When a real production 21-column CSV is uploaded later, it replaces demo records cleanly under 'production' classification without rebuilding the app.",
  "External TKD VPS database & KHRONIQ SMS OTP provider remain separate production integrations.",
];
