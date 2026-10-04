import { capabilitiesFor } from "../../documents/capabilities";
import type { DocFormat, ReadEditMode } from "../../documents/types";

/** Every editable format opens editable with its tools showing — ViewRight edits inline with no
 *  extra step. Formats that cannot edit (web previews) stay read-only. */
export function effectiveReadEdit(doc: { format: DocFormat }): ReadEditMode {
  return capabilitiesFor(doc.format).canEdit ? "edit" : "read";
}
