import { AppProvider } from "@rightkit/document-workspace";
import { AppShell } from "./AppShell";

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
