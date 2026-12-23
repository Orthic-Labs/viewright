import type { ComponentProps } from "react";
import { BlockDraftViewConfirm } from "@rightkit/document-core/app/chrome";
import { useAppDialogsHostModel, type AppDialogsHostInput } from "@rightkit/document-workspace";
import { AppDialogs } from "./AppDialogs";

type ConfirmProps = ComponentProps<typeof BlockDraftViewConfirm>;

/** The dialog cluster fed from the composed app state, plus the block-draft view/fullscreen confirms. */
export function AppDialogsHost({
  viewConfirm,
  fullscreenConfirm,
  ...input
}: AppDialogsHostInput & {
  viewConfirm: ConfirmProps | null;
  fullscreenConfirm: ConfirmProps | null;
}) {
  const dialogs = useAppDialogsHostModel(input);
  return (
    <>
      <AppDialogs {...dialogs} />
      {viewConfirm && <BlockDraftViewConfirm {...viewConfirm} />}
      {fullscreenConfirm && <BlockDraftViewConfirm {...fullscreenConfirm} />}
    </>
  );
}
