import React from 'react';

// TobiyaStudio mark: a "T" on highland green with a saffron flourish
export default function BrandMark({ size = 32, className = '' }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#0E7A55" />
      <path d="M8 10H24M16 10V24" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
      <path d="M12 21.5C12 18.8 20 18.8 20 21.5C20 24.2 12 24.2 12 27" stroke="#E9A23B" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
