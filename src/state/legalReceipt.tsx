import { createContext, useContext } from "react";
import type { LegalAcceptanceRecord } from "@rightkit/onboarding";

/**
 * The native legal receipt (bogusyogi/viewright#388) as `AppRoot` read it before mounting the app.
 * Settings → About shows its time and version. `null` outside the accepted app (the browser-QA
 * bypass mounts `<App/>` without a receipt).
 */
const LegalReceiptContext = createContext<LegalAcceptanceRecord | null>(null);

export const LegalReceiptProvider = LegalReceiptContext.Provider;

export function useLegalReceipt(): LegalAcceptanceRecord | null {
  return useContext(LegalReceiptContext);
}
