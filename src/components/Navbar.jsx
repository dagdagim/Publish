import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Search, Menu, X, PlusCircle, Shield, Globe, Gamepad2, Smartphone, Layers, Compass, Heart, User, LogIn, LogOut, ChevronDown } from 'lucide-react';

export default function Navbar() {
  const { user, isAuthenticated, logout, openAuthModal } = useAuth();
  const [savedCount, setSavedCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef(null);
  const userDropdownRef = useRef(null);

  useEffect(() => {
    setMobileMenuOpen(false);
    setShowSuggestions(false);
    setUserDropdownOpen(false);
  }, [location.pathname]);

  // Wishlist live count sync
  const updateSavedCount = () => {
    try {
      const stored = localStorage.getItem('tobiyastudio_wishlist');
      setSavedCount(stored ? JSON.parse(stored).length : 0);
    } catch {
      setSavedCount(0);
    }
  };

  useEffect(() => {
    updateSavedCount();
    window.addEventListener('wishlist-updated', updateSavedCount);
    return () => window.removeEventListener('wishlist-updated', updateSavedCount);
  }, []);

  // Elevate the header once the page is scrolled
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Escape closes any open menu
  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setUserDropdownOpen(false);
        setShowSuggestions(false);
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  // Handle outside click for search suggestions & user dropdown
  useEffect(() => {
    function handleClickOutside(event) {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
      if (userDropdownRef.current && !userDropdownRef.current.contains(event.target)) {
        setUserDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch search suggestions with 250ms debounce + abort support
  useEffect(() => {
    const query = searchTerm.trim();
    if (query.length <= 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/products?search=${encodeURIComponent(query)}&limit=5`, {
        signal: controller.signal
      })
        .then(res => res.json())
        .then(data => {
          setSuggestions(data.products || []);
          setShowSuggestions(true);
        })
        .catch((err) => {
          if (err.name !== 'AbortError') setSuggestions([]);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchTerm]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      setShowSuggestions(false);
      navigate(`/search?q=${encodeURIComponent(searchTerm.trim())}`);
    }
  };

  return (
    <header className={`navbar-wrapper ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="container navbar-container">
        {/* Brand Logo & Wordmark */}
        <Link to="/" className="brand-link" id="nav-brand-logo">
          <svg className="brand-logo-icon" viewBox="0 0 32 32" fill="none">
            <rect width="32" height="32" rx="8" fill="#2563EB"/>
            <path d="M7 10H25M16 10V24" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M12 21C12 18 20 18 20 21C20 24 12 24 12 27" stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span>TobiyaStudio</span>
        </Link>

        {/* Desktop Navigation Links */}
        <nav className="nav-links">
          <Link to="/explore" className={`nav-link ${location.pathname === '/explore' ? 'active' : ''}`} id="nav-explore">
            Explore
          </Link>
          <Link to="/apps" className={`nav-link ${location.pathname === '/apps' ? 'active' : ''}`} id="nav-apps">
            Apps
          </Link>
          <Link to="/games" className={`nav-link ${location.pathname === '/games' ? 'active' : ''}`} id="nav-games">
            Games
          </Link>
          <Link to="/web" className={`nav-link ${location.pathname === '/web' ? 'active' : ''}`} id="nav-web">
            Web Apps
          </Link>
          <Link to="/collections" className={`nav-link ${location.pathname === '/collections' ? 'active' : ''}`} id="nav-collections">
            Collections
          </Link>
        </nav>

        {/* Global Instant Search Bar */}
        <div className="nav-search-wrap" ref={searchRef}>
          <form onSubmit={handleSearchSubmit}>
            <Search className="nav-search-icon" size={17} />
            <input
              type="search"
              aria-label="Search apps, games and web apps"
              className="nav-search-input"
              placeholder="Search the store"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
              id="global-search-input"
            />
          </form>

          {/* Autocomplete suggestions dropdown */}
          {showSuggestions && suggestions.length > 0 && (
            <div style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              marginTop: '8px',
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              boxShadow: 'var(--shadow-lg)',
              overflow: 'hidden',
              zIndex: 200
            }}>
              <div style={{ padding: '8px 12px', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: '#94A3B8', borderBottom: '1px solid #F1F5F9' }}>
                Products
              </div>
              {suggestions.map(p => (
                <Link
                  key={p.id}
                  to={`/product/${p.slug}`}
                  onClick={() => setShowSuggestions(false)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '10px 14px',
                    borderBottom: '1px solid #F8FAFC',
                    transition: 'background 0.15s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F8FAFC'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#FFFFFF'}
                >
                  <img src={p.icon} alt="" style={{ width: '28px', height: '28px', borderRadius: '6px' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13.5px', fontWeight: '600', color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                      {p.category} · {p.platform}
                    </div>
                  </div>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: '#2563EB' }}>
                    ★ {p.rating}
                  </span>
                </Link>
              ))}
              <div style={{ padding: '8px 12px', textAlign: 'center', backgroundColor: '#F8FAFC', borderTop: '1px solid #F1F5F9' }}>
                <Link
                  to={`/search?q=${encodeURIComponent(searchTerm)}`}
                  style={{ fontSize: '12.5px', fontWeight: '600', color: '#2563EB' }}
                >
                  See all results for "{searchTerm}" →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Right Actions Container */}
        <div className="nav-actions">
          {/* Search shortcut (small screens, where the inline search is hidden) */}
          <Link to="/search" className="nav-search-icon-btn" aria-label="Search">
            <Search size={18} />
          </Link>

          {/* Publish App Button */}
          <Link
            to="/developer"
            aria-label="Publish an app"
            className="btn btn-primary btn-sm nav-hide-sm"
            title="Developer Portal — Publish & Manage Applications"
            id="nav-publish-btn"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <PlusCircle size={15} />
            <span className="hide-mobile">Publish</span>
          </Link>

          <Link
            to="/saved"
            className="btn btn-secondary btn-sm nav-hide-sm"
            aria-label={`Saved apps (${savedCount})`}
            title="Saved Applications Library"
            id="nav-saved-btn"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Heart size={15} color={savedCount > 0 ? '#EF4444' : '#64748B'} fill={savedCount > 0 ? '#EF4444' : 'none'} />
            <span className="hide-mobile">Saved</span>
            {savedCount > 0 && (
              <span style={{
                backgroundColor: '#EF4444',
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: '800',
                borderRadius: '10px',
                padding: '0 6px',
                lineHeight: '1.4'
              }}>
                {savedCount}
              </span>
            )}
          </Link>

          {/* User Auth Buttons or Profile Menu */}
          {isAuthenticated && user ? (
            <div style={{ position: 'relative' }} ref={userDropdownRef}>
              <button
                type="button"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                aria-haspopup="menu"
                aria-expanded={userDropdownOpen}
                aria-label={`Account menu for ${user.name}`}
                id="user-profile-menu-btn"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '4px 10px 4px 6px',
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  borderRadius: '20px',
                  cursor: 'pointer',
                  transition: 'all 0.15s'
                }}
              >
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '11.5px',
                  fontWeight: '700'
                }}>
                  {user.avatar || 'US'}
                </div>
                <span className="nav-label-xs" style={{ fontSize: '13px', fontWeight: '700', color: '#1E40AF', maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {user.name.split(' ')[0]}
                </span>
                <ChevronDown size={14} color="#2563EB" />
              </button>

              {userDropdownOpen && (
                <div style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: '8px',
                  width: '220px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: '14px',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.15)',
                  padding: '8px',
                  zIndex: 200,
                  animation: 'fadeIn 0.15s ease-out'
                }}>
                  <div style={{ padding: '10px 12px', borderBottom: '1px solid #F1F5F9', marginBottom: '6px' }}>
                    <div style={{ fontSize: '13.5px', fontWeight: '800', color: '#0F172A' }}>
                      {user.name}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {user.email}
                    </div>
                    <span className="badge badge-success" style={{ marginTop: '6px', fontSize: '10px' }}>
                      Verified Member
                    </span>
                  </div>

                  <Link
                    to="/developer"
                    onClick={() => setUserDropdownOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      color: '#334155',
                      textDecoration: 'none'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F8FAFC'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    <PlusCircle size={15} color="#2563EB" /> Developer Console
                  </Link>

                  <Link
                    to="/saved"
                    onClick={() => setUserDropdownOpen(false)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      color: '#334155',
                      textDecoration: 'none'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#F8FAFC'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    <Heart size={15} color="#EF4444" /> My Saved Apps
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setUserDropdownOpen(false);
                      logout();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      color: '#DC2626',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#FEF2F2'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    <LogOut size={15} color="#DC2626" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal({ tab: 'login' })}
              className="btn btn-secondary btn-sm"
              id="nav-signin-btn"
              aria-label="Sign in"
              style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12.5px' }}
            >
              <LogIn size={14} />
              <span className="nav-label-xs">Sign In</span>
            </button>
          )}

          <Link
            to="/admin"
            className="btn btn-secondary btn-sm hide-mobile"
            title="Platform Management Dashboard"
            id="nav-admin-btn"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Shield size={15} />
            <span>Admin</span>
          </Link>

          {/* Mobile Menu Toggle Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="mobile-menu-trigger"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-drawer"
          >
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="mobile-drawer-backdrop" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      )}
      {mobileMenuOpen && (
        <nav id="mobile-drawer" className="mobile-drawer" aria-label="Site navigation">
          {isAuthenticated && user ? (
            <div style={{ padding: '12px', backgroundColor: '#F8FAFC', borderRadius: '12px', border: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '14px', fontWeight: '800', color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</div>
                <div style={{ fontSize: '12px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
              </div>
              <button onClick={() => { setMobileMenuOpen(false); logout(); }} className="btn btn-outline btn-sm" style={{ color: '#DC2626', borderColor: '#FECACA', flexShrink: 0 }}>
                Log out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => { setMobileMenuOpen(false); openAuthModal({ tab: 'login' }); }}
              className="btn btn-secondary btn-block"
              style={{ marginBottom: '8px' }}
            >
              <LogIn size={15} /> Sign In
            </button>
          )}

          <Link
            to="/developer"
            onClick={() => setMobileMenuOpen(false)}
            className="btn btn-primary btn-block"
            style={{ fontWeight: '700', marginBottom: '8px' }}
          >
            <PlusCircle size={17} /> Publish App / Console
          </Link>

          {[
            { to: '/search', label: 'Search', icon: <Search size={18} /> },
            { to: '/explore', label: 'Explore', icon: <Compass size={18} /> },
            { to: '/apps', label: 'Apps', icon: <Smartphone size={18} /> },
            { to: '/games', label: 'Games', icon: <Gamepad2 size={18} /> },
            { to: '/web', label: 'Web Apps', icon: <Globe size={18} /> },
            { to: '/collections', label: 'Collections', icon: <Layers size={18} /> },
            {
              to: '/saved',
              label: `Saved Apps (${savedCount})`,
              icon: <Heart size={18} color="#EF4444" fill={savedCount > 0 ? '#EF4444' : 'none'} />
            }
          ].map(item => {
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`mobile-drawer-link ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
              >
                {item.icon} {item.label}
              </Link>
            );
          })}

          <div style={{ height: '1px', backgroundColor: '#E2E8F0', margin: '8px 0' }} />
          <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="btn btn-secondary btn-block">
            <Shield size={16} /> Admin Management
          </Link>
        </nav>
      )}
    </header>
  );
}
