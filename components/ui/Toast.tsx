import { useDialog, type ToastVariant } from '../../context/DialogContext';

export type { ToastVariant };

/** Convenience hook for showing toasts from the global DialogProvider stack. */
export function useToast() {
  const { toast, confirm: confirmAction } = useDialog();
  return { toast, confirm };
}

export default useToast;
