'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';

/**
 * Shows every form error as a pop-up too, so it is seen even when the
 * red message box at the top of a long form is scrolled out of view.
 */
export function useErrorToast(error: string | null | undefined) {
  useEffect(() => {
    if (error) toast.error(error, { id: 'form-error', duration: 7000 });
    else toast.dismiss('form-error');
  }, [error]);
}
