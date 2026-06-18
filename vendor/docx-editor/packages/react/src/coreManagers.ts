export { ErrorManager } from "../../core/src/managers/ErrorManager";
export {
  TableSelectionManager,
  TABLE_DATA_ATTRIBUTES,
  findTableFromClick,
  getTableFromDocument,
  updateTableInDocument,
  deleteTableFromDocument,
} from "../../core/src/managers/TableSelectionManager";
export {
  getSelectionRuns,
  createSelectionFromDOM,
  extractFormattingFromElement,
  rgbToHex,
} from "../../core/src/managers/ClipboardManager";
export type { ClipboardSelection } from "../../core/src/managers/ClipboardManager";
export type { CellCoordinates, ErrorSeverity, ErrorNotification } from "../../core/src/managers/types";
