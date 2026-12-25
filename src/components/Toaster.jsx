import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

// Short notices for actions like "Downloading…" or "No connection"
export default function Toaster() {
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let timer;
    const onToast = (e) => {
      clearTimeout(timer);
      setToast({ ...e.detail, id: Date.now() });
      timer = setTimeout(() => setToast(null), 6000);
    };
    window.addEventListener('app-toast', onToast);
    return () => {
      window.removeEventListener('app-toast', onToast);
      clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertCircle : toast.tone === 'success' ? CheckCircle2 : Info;

  return (
    <div className={`toast toast-${toast.tone || 'info'}`} role={toast.tone === 'error' ? 'alert' : 'status'} key={toast.id}>
      <Icon size={18} aria-hidden="true" />
      <span>{toast.message}</span>
      <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
