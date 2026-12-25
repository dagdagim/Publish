import React from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="container empty-state not-found">
      <h1 className="catalog-title">This page doesn't exist</h1>
      <p className="catalog-lead">The link may be old or have a typo. Search for the app, or start from the home page.</p>
      <div className="not-found-actions">
        <Link to="/" className="btn btn-primary">Go to the home page</Link>
        <Link to="/search" className="btn btn-outline">Search apps</Link>
      </div>
    </div>
  );
}
