import React, { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, useLocation, Link, Navigate } from 'react-router-dom';
import { Home, Compass, Smartphone, Gamepad2, Heart } from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import AuthModal from './components/AuthModal';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Toaster from './components/Toaster';
import HomePage from './pages/HomePage';

// Every page except Home loads on demand, so the first visit downloads only what it shows
const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const PublisherPage = lazy(() => import('./pages/PublisherPage'));
const CollectionsPage = lazy(() => import('./pages/CollectionsPage'));
const WishlistPage = lazy(() => import('./pages/WishlistPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="page-loader-spinner" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

const TABS = [
  { to: '/', label: 'Home', icon: Home, match: (p) => p === '/' },
  { to: '/explore', label: 'Explore', icon: Compass, match: (p) => p === '/explore' || p.startsWith('/collections') },
  { to: '/apps', label: 'Apps', icon: Smartphone, match: (p) => p === '/apps' || p === '/web' },
  { to: '/games', label: 'Games', icon: Gamepad2, match: (p) => p === '/games' },
  { to: '/saved', label: 'Saved', icon: Heart, match: (p) => p === '/saved' }
];

function Layout({ children }) {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith('/admin');

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <Navbar />
      <main id="main" className="app-main">
        <Suspense fallback={<PageLoader />}>{children}</Suspense>
      </main>
      {!isAdmin && <Footer />}
      <AuthModal />
      <Toaster />

      {!isAdmin && (
        <nav className="mobile-bottom-nav" aria-label="Main">
          {TABS.map(({ to, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <Link key={to} to={to} className={`mobile-nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
                <Icon size={21} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/explore" element={<CatalogPage key="all" kind="all" />} />
            <Route path="/apps" element={<CatalogPage key="android" kind="android" />} />
            <Route path="/games" element={<CatalogPage key="games" kind="games" />} />
            <Route path="/web" element={<CatalogPage key="web" kind="web" />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/product/:slug" element={<ProductDetailPage />} />
            <Route path="/publishers/:slug" element={<PublisherPage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/collections/:slug" element={<CollectionsPage />} />
            <Route path="/saved" element={<WishlistPage />} />
            <Route path="/privacy" element={<LegalPage page="privacy" />} />
            <Route path="/terms" element={<LegalPage page="terms" />} />
            <Route path="/developer" element={<Navigate to="/admin" replace />} />
            <Route path="/developer/submit" element={<Navigate to="/admin" replace />} />
            <Route path="/publish" element={<Navigate to="/admin" replace />} />
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AuthProvider>
  );
}
