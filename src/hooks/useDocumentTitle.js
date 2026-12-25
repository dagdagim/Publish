import { useEffect } from 'react';

const SITE = 'TobiyaStudio';

// Sets the browser tab title, e.g. "DagiPharmacy — TobiyaStudio"
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} — ${SITE}` : `${SITE} — Android apps and web apps`;
  }, [title]);
}
