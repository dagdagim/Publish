import React from 'react';
import { Link } from 'react-router-dom';
import BrandMark from './BrandMark';
import { CONTACT_EMAIL } from '../config/site';

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="footer-logo">
              <BrandMark size={30} />
              <span>TobiyaStudio</span>
            </Link>
            <p>Android apps and web apps from independent makers in Ethiopia and beyond. Sign in with Google, tap Get, install.</p>
          </div>

          <nav aria-label="Browse">
            <h2 className="footer-heading">Browse</h2>
            <ul className="footer-links">
              <li><Link to="/apps" className="footer-link">Android apps</Link></li>
              <li><Link to="/web" className="footer-link">Web apps</Link></li>
              <li><Link to="/games" className="footer-link">Games</Link></li>
              <li><Link to="/collections" className="footer-link">Collections</Link></li>
              <li><Link to="/saved" className="footer-link">Saved apps</Link></li>
            </ul>
          </nav>

          <nav aria-label="About">
            <h2 className="footer-heading">About</h2>
            <ul className="footer-links">
              <li><Link to="/publishers/tobiyastudio" className="footer-link">About TobiyaStudio</Link></li>
              <li><Link to="/privacy" className="footer-link">Privacy policy</Link></li>
              <li><Link to="/terms" className="footer-link">Terms of use</Link></li>
              {CONTACT_EMAIL && <li><a href={`mailto:${CONTACT_EMAIL}`} className="footer-link">Contact</a></li>}
            </ul>
          </nav>
        </div>

        <div className="footer-bottom">
          <span>© {year} TobiyaStudio</span>
        </div>
      </div>
    </footer>
  );
}
