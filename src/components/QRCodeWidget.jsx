import React, { useEffect, useRef, useState } from 'react';

/**
 * A QR code of this app's page, for people browsing on a computer.
 * It links to the page, not to the file: the phone opens the page,
 * signs in with Google there, and downloads with its own session.
 */
export default function QRCodeWidget({ product }) {
  const canvasRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const pageUrl = typeof window !== 'undefined' && product
    ? `${window.location.origin}/product/${product.slug}`
    : '';

  useEffect(() => {
    if (!canvasRef.current || !pageUrl) return undefined;
    // Phones don't show the QR code, so they never download the QR library
    if (!window.matchMedia('(min-width: 961px)').matches) return undefined;
    let alive = true;
    import('qrcode')
      .then(({ default: QRCode }) => {
        if (!alive || !canvasRef.current) return;
        QRCode.toCanvas(canvasRef.current, pageUrl, {
          width: 148,
          margin: 1,
          color: { dark: '#16231C', light: '#FFFFFF' }
        }, (err) => setFailed(Boolean(err)));
      })
      .catch(() => setFailed(true));
    return () => { alive = false; };
  }, [pageUrl]);

  if (!product || failed) return null;

  return (
    <div className="qr-card">
      <canvas ref={canvasRef} width="148" height="148" aria-label={`QR code for the ${product.name} page`} role="img" />
      <div>
        <h3 className="qr-title">On a computer?</h3>
        <p className="qr-text">Scan this with your Android phone's camera to open {product.name} there and install it.</p>
      </div>
    </div>
  );
}
