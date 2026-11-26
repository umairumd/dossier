import { toast } from "sonner";

/**
 * A reversible action is done at once and reported with an Undo button, in
 * place of a confirmation dialog. Dialogs stay for what cannot be undone.
 * `undo` runs on the button; its own failure is shown as an error toast.
 */
export function undoToast(message: string, undo: () => Promise<{ success?: boolean; ok?: boolean; error?: string } | void>) {
  toast.success(message, {
    duration: 8000,
    action: {
      label: "Undo",
      onClick: () => {
        void undo().then((result) => {
          if (result && ((result.success ?? result.ok) === false)) {
            toast.error(result.error ?? "Couldn't undo that.");
          }
        });
      },
    },
  });
}
