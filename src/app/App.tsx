import { AppProvider } from "@rightkit/document-workspace";
import { AppShell } from "./AppShell";
import { useRetiredFontMigration } from "../theme/useRetiredFontMigration";

export function App() {
  useRetiredFontMigration();
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
