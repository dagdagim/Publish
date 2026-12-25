import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Search, Menu, X, Heart, LogIn, LogOut, ChevronDown, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppActions } from '../hooks/useAppActions';
import { isAdminSignedIn } from '../utils/adminApi';
import BrandMark from './BrandMark';

const LINKS = [
  { to: '/apps', label: 'Android apps' },
  { to: '/web', label: 'Web apps' },
  { to: '/games', label: 'Games' },
  { to: '/collections', label: 'Collections' }
];

function readSavedCount() {
  try {
    return JSON.parse(localStorage.getItem('tobiyastudio_wishlist') || '[]').length;
  } catch {
    return 0;
  }
}

function Avatar({ user, size = 30 }) {
  const [broken, setBroken] = useState(false);
  if (user.picture && !broken) {
    return (
      <img
        src={user.picture}
        alt=""
        width={size}
        height={size}
        className="avatar"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    );
  }
  return <span className="avatar avatar-initials" style={{ width: size, height: size }}>{user.avatar || (user.name || 'U').slice(0, 1)}</span>;
}

export default function Navbar() {
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const { openApp } = useAppActions();
  const navigate = useNavigate();
  const location = useLocation();

  const [savedCount, setSavedCount] = useState(readSavedCount);
  const [isAdmin, setIsAdmin] = useState(isAdminSignedIn);
  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const searchRef = useRef(null);
  const accountRef = useRef(null);

  useEffect(() => {
    setMenuOpen(false);
    setShowSuggestions(false);
    setAccountOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const syncSaved = () => setSavedCount(readSavedCount());
    const syncAdmin = () => setIsAdmin(isAdminSignedIn());
    window.addEventListener('wishlist-updated', syncSaved);
    window.addEventListener('admin-session-changed', syncAdmin);
    return () => {
      window.removeEventListener('wishlist-updated', syncSaved);
      window.removeEventListener('admin-session-changed', syncAdmin);
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setAccountOpen(false);
        setShowSuggestions(false);
      }
    };
    const onClick = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setShowSuggestions(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, []);

  // Suggestions while typing (debounced, cancels stale requests)
  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length <= 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/products?search=${encodeURIComponent(query)}&limit=5`, { signal: controller.signal })
        .then(res => res.json())
        .then(data => {
          setSuggestions(data.products || []);
          setShowSuggestions(true);
        })
        .catch(err => { if (err.name !== 'AbortError') setSuggestions([]); });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm]);

  const submitSearch = (e) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) return;
    setShowSuggestions(false);
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const pickSuggestion = (product) => {
    setShowSuggestions(false);
    setSearchTerm('');
    openApp(product);
  };

  return (
    <header className={`site-header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="container site-header-row">
        <Link to="/" className="brand-link" id="nav-brand-logo" aria-label="TobiyaStudio home">
          <BrandMark size={32} />
          <span className="brand-word">TobiyaStudio</span>
        </Link>

        <nav className="header-links" aria-label="Main">
          {LINKS.map(link => (
            <NavLink key={link.to} to={link.to} className={({ isActive }) => `header-link${isActive ? ' is-active' : ''}`}>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="header-search" ref={searchRef}>
          <form onSubmit={submitSearch} role="search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              id="global-search-input"
              aria-label="Search apps"
              placeholder="Search apps"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onFocus={() => { if (suggestions.length) setShowSuggestions(true); }}
              autoComplete="off"
            />
          </form>
          {showSuggestions && (
            <div className="suggest-panel">
              {suggestions.length === 0 ? (
                <p className="suggest-empty">No apps match "{searchTerm.trim()}"</p>
              ) : (
                <ul>
                  {suggestions.map(p => (
                    <li key={p.id}>
                      <button type="button" className="suggest-item" onClick={() => pickSuggestion(p)}>
                        <img src={p.icon} alt="" width="32" height="32" />
                        <span>
                          <strong>{p.name}</strong>
                          <small>{p.category}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Link to={`/search?q=${encodeURIComponent(searchTerm.trim())}`} className="suggest-all" onClick={() => setShowSuggestions(false)}>
                See all results
              </Link>
            </div>
          )}
        </div>

        <div className="header-actions">
          <Link to="/search" className="icon-btn show-sm" aria-label="Search">
            <Search size={20} aria-hidden="true" />
          </Link>

          <Link to="/saved" className="icon-btn hide-sm" aria-label={`Saved apps, ${savedCount}`}>
            <Heart size={19} aria-hidden="true" fill={savedCount ? 'currentColor' : 'none'} />
            {savedCount > 0 && <span className="count-dot">{savedCount}</span>}
          </Link>

          {isAdmin && (
            <Link to="/admin" className="btn btn-secondary btn-sm hide-sm" id="nav-admin-btn">
              <Shield size={15} aria-hidden="true" /> Admin
            </Link>
          )}

          {isAuthenticated && user ? (
            <div className="account" ref={accountRef}>
              <button
                type="button"
                className="account-btn"
                id="user-profile-menu-btn"
                onClick={() => setAccountOpen(open => !open)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                aria-label={`Account: ${user.name}`}
              >
                <Avatar user={user} />
                <span className="account-name hide-sm">{(user.name || '').split(' ')[0]}</span>
                <ChevronDown size={15} aria-hidden="true" className="hide-sm" />
              </button>
              {accountOpen && (
                <div className="account-menu" role="menu">
                  <div className="account-who">
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </div>
                  <Link to="/saved" role="menuitem" className="account-item">
                    <Heart size={16} aria-hidden="true" /> Saved apps
                  </Link>
                  <button type="button" role="menuitem" className="account-item is-danger" onClick={() => { setAccountOpen(false); logout(); }}>
                    <LogOut size={16} aria-hidden="true" /> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" id="nav-signin-btn" onClick={() => openAuthModal()}>
              <LogIn size={15} aria-hidden="true" /> Sign in
            </button>
          )}

          <button
            type="button"
            className="icon-btn show-sm"
            onClick={() => setMenuOpen(open => !open)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-drawer"
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {menuOpen && <div className="mobile-drawer-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      {menuOpen && (
        <nav id="mobile-drawer" className="mobile-drawer" aria-label="Menu">
          {[{ to: '/explore', label: 'All apps' }, ...LINKS, { to: '/saved', label: `Saved apps${savedCount ? ` (${savedCount})` : ''}` }].map(item => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `mobile-drawer-link${isActive ? ' active' : ''}`}>
              {item.label}
            </NavLink>
          ))}
          <div className="mobile-drawer-rule" />
          <NavLink to="/privacy" className="mobile-drawer-link">Privacy policy</NavLink>
          <NavLink to="/terms" className="mobile-drawer-link">Terms of use</NavLink>
          {isAdmin && <NavLink to="/admin" className="mobile-drawer-link">Admin</NavLink>}
          {isAuthenticated && user && (
            <button type="button" className="mobile-drawer-link is-danger" onClick={() => { setMenuOpen(false); logout(); }}>
              Sign out
            </button>
          )}
        </nav>
      )}
    </header>
  );
}
