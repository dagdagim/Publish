import { useEffect } from 'react';

const SITE = 'Dagi Apps by TobiyaStudio';

// Sets the browser tab title, e.g. "DagiPharmacy — Dagi Apps by TobiyaStudio"
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} — ${SITE}` : `${SITE} — Android apps and web apps`;
  }, [title]);
}
