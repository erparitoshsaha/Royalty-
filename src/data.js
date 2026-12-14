import { parseAndValidateFile } from "./utils/importer.js";
import { DATA_CLASSIFICATION_DEMO } from "./config/environment.js";

export const DEMO_CSV_URL = "/Metadata-Format.csv";
export const DEMO_CSV_NAME = "Metadata-Format.csv";

export const EMPTY_DATASET_INFO = {
  sourceType: "empty",
  dataClassification: DATA_CLASSIFICATION_DEMO,
  isDemo: false,
  label: "No Active Dataset",
  fileName: "",
  importedAt: null,
};

export const DEMO_WORKING_INFO = {
  sourceType: "demo-working",
  dataClassification: DATA_CLASSIFICATION_DEMO,
  isDemo: true,
  label: "Demo Working Dataset (Metadata-Format.csv — Non-Production)",
  fileName: DEMO_CSV_NAME,
};

/**
 * Loads all 8,460 demo records from the active Metadata-Format.csv working dataset
 * through the canonical 21-column CSV parser and validation pipeline.
 */
export async function loadDemoWorkingDataset() {
  const response = await fetch(DEMO_CSV_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Unable to load ${DEMO_CSV_NAME} (HTTP ${response.status})`);
  }
  const csvText = await response.text();
  const parsed = await parseAndValidateFile(
    {
      name: DEMO_CSV_NAME,
      text: async () => csvText,
    },
    [],
    "replace"
  );

  return {
    records: parsed.validRecords,
    datasetInfo: {
      sourceType: "demo-working",
      dataClassification: DATA_CLASSIFICATION_DEMO,
      isDemo: true,
      label: "Demo Working Dataset (Metadata-Format.csv — Non-Production)",
      fileName: DEMO_CSV_NAME,
      importedAt: new Date().toISOString(),
      summary: {
        totalRecords: parsed.totalRecords,
        validCount: parsed.validCount,
        invalidCount: parsed.invalidCount,
        duplicateCount: parsed.duplicateCount,
      },
    },
  };
}
