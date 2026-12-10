import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Star, Download, ArrowRight, CheckSquare, GraduationCap, Briefcase, Heart, Coins, Sprout,
  Gamepad2, Film, Wrench, Cpu, Code2, Sparkles, TrendingUp, Layers, Search, Smartphone,
  Globe, ShieldCheck, BadgeCheck, Zap, RefreshCw, ChevronRight
} from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { PhoneMockup, LaptopMockup } from '../components/DeviceMockup';
import DownloadModal from '../components/DownloadModal';
import { useAuth } from '../context/AuthContext';

const FALLBACK_ICON = '/assets/icons/kpi-tracker.svg';

const CATEGORY_STYLES = {
  'productivity': { icon: CheckSquare, color: '#2563EB' },
  'education': { icon: GraduationCap, color: '#4F46E5' },
  'business': { icon: Briefcase, color: '#059669' },
  'health-fitness': { icon: Heart, color: '#E11D48' },
  'finance': { icon: Coins, color: '#D97706' },
  'agriculture': { icon: Sprout, color: '#16A34A' },
  'games': { icon: Gamepad2, color: '#EA580C' },
  'entertainment': { icon: Film, color: '#7C3AED' },
  'utilities': { icon: Wrench, color: '#0284C7' },
  'ai-technology': { icon: Cpu, color: '#0D9488' }
};

const COLLECTION_STYLES = {
  'best-productivity-apps': { icon: TrendingUp, color: '#2563EB' },
  'new-releases': { icon: Sparkles, color: '#7C3AED' },
  'games': { icon: Gamepad2, color: '#EA580C' },
  'business-tools': { icon: Briefcase, color: '#059669' },
  'developer-picks': { icon: Code2, color: '#D97706' },
  'featured-projects': { icon: Layers, color: '#0284C7' }
};

function SectionHeader({ eyebrow, title, subtitle, to, linkLabel = 'View all' }) {
  return (
    <div className="section-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2 className="section-title">{title}</h2>
        {subtitle && <p className="section-subtitle">{subtitle}</p>}
      </div>
      {to && (
        <Link to={to} className="section-link">
          {linkLabel} <ArrowRight size={15} />
        </Link>
      )}
    </div>
  );
}

function EmptyPublishState({ message, cta }) {
  return (
    <div className="state-card" style={{ maxWidth: 'none', padding: '32px 24px', borderStyle: 'dashed', boxShadow: 'none' }}>
      <p style={{ color: '#64748B', fontSize: '14px', marginBottom: '14px' }}>{message}</p>
      <Link to="/developer" className="btn btn-primary btn-sm">{cta}</Link>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading the catalog">
      <section className="hero">
        <div className="hero-bg" aria-hidden="true" />
        <div className="container">
          <span className="skeleton" style={{ width: '180px', height: '28px', borderRadius: '999px' }} />
          <span className="skeleton" style={{ width: 'min(560px, 100%)', height: '52px', marginTop: '20px' }} />
          <span className="skeleton" style={{ width: 'min(420px, 90%)', height: '52px', marginTop: '10px' }} />
          <span className="skeleton" style={{ width: 'min(520px, 100%)', height: '18px', marginTop: '22px' }} />
          <span className="skeleton" style={{ width: 'min(560px, 100%)', height: '56px', marginTop: '28px', borderRadius: '999px' }} />
        </div>
      </section>
      <section className="section">
        <div className="container">
          <span className="skeleton" style={{ width: '200px', height: '26px', marginBottom: '24px' }} />
          <div className="grid-4">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className="product-card" style={{ gap: '12px' }}>
                <div style={{ display: 'flex', gap: '14px' }}>
                  <span className="skeleton" style={{ width: '56px', height: '56px', borderRadius: '14px', flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <span className="skeleton" style={{ width: '70%', height: '16px' }} />
                    <span className="skeleton" style={{ width: '45%', height: '14px', marginTop: '8px' }} />
                  </div>
                </div>
                <span className="skeleton" style={{ width: '100%', height: '14px' }} />
                <span className="skeleton" style={{ width: '80%', height: '14px' }} />
              </div>
            ))}
          </div>
        </div>
      </section>
      <span className="sr-only">Loading the TobiyaStudio catalog…</span>
    </div>
  );
}

export default function HomePage() {
  const { requireAuth } = useAuth();
  const navigate = useNavigate();
  const [featuredData, setFeaturedData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [downloadingProduct, setDownloadingProduct] = useState(null);
  const [heroQuery, setHeroQuery] = useState('');

  const loadHome = useCallback(() => {
    setLoading(true);
    setLoadError(false);
    fetch('/api/products/featured')
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((featuredRes) => {
        setFeaturedData(featuredRes);
        setCategories(featuredRes.categories || []);
        setCollections(featuredRes.collections || []);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error loading homepage data:', err);
        setLoadError(true);
        setLoading(false);
      });
  }, []);

  useEffect(() => { loadHome(); }, [loadHome]);

  const handleHeroSearch = (e) => {
    e.preventDefault();
    const q = heroQuery.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  if (loading) return <HomeSkeleton />;

  if (loadError || !featuredData) {
    return (
      <div className="container" style={{ paddingTop: '80px', paddingBottom: '80px' }}>
        <div className="state-card" role="alert">
          <div style={{ width: '56px', height: '56px', borderRadius: '16px', backgroundColor: '#EFF6FF', color: '#2563EB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
            <RefreshCw size={26} />
          </div>
          <h2 style={{ fontSize: '20px', marginBottom: '8px' }}>We couldn’t load the catalog</h2>
          <p style={{ fontSize: '14.5px', color: '#64748B', marginBottom: '22px' }}>
            Check your connection and try again. Your saved apps are safe.
          </p>
          <button type="button" onClick={loadHome} className="btn btn-primary">
            <RefreshCw size={16} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const featured = featuredData.featuredProduct;
  const totalProducts = categories.reduce((sum, c) => sum + (Number(c.appCount) || 0), 0);
  const latest = featuredData.latestReleases || [];
  const popular = featuredData.popularProducts || [];

  return (
    <div>
      {/* 1. HERO — search-first */}
      <section className="hero">
        <div className="hero-bg" aria-hidden="true" />
        <div className="container r-grid r-collapse-lg hero-grid" style={{ '--cols': '1.1fr 0.9fr' }}>
          <div className="hero-copy">
            <span className="eyebrow-pill">
              <span className="eyebrow-pill-dot"><Sparkles size={12} /></span>
              Apps · Games · Web Apps
            </span>

            <h1 className="hero-title">
              Discover software <br />
              <span className="text-gradient">worth using.</span>
            </h1>

            <p className="hero-lead">
              Explore verified mobile apps, web applications, games and digital products, all in one curated place.
            </p>

            <form className="hero-search" role="search" onSubmit={handleHeroSearch}>
              <Search size={20} aria-hidden="true" />
              <input
                type="search"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Search apps & games…"
                aria-label="Search apps, games and web apps"
                id="hero-search-input"
              />
              <button type="submit" className="btn btn-primary" id="hero-search-btn">
                Search
              </button>
            </form>

            <div className="hero-chips">
              <span className="hero-chips-label">Browse:</span>
              <Link to="/apps" className="chip" id="hero-explore-btn"><Smartphone size={15} /> Android apps</Link>
              <Link to="/games" className="chip"><Gamepad2 size={15} /> Games</Link>
              <Link to="/web" className="chip" id="hero-webapps-btn"><Globe size={15} /> Web apps</Link>
              <Link to="/collections" className="chip"><Layers size={15} /> Collections</Link>
            </div>

            <ul className="hero-trust">
              <li><BadgeCheck size={17} /> Verified publishers</li>
              <li><ShieldCheck size={17} /> Inspected packages</li>
              <li><Zap size={17} /> Direct downloads</li>
            </ul>
          </div>

          <div className="hero-visual">
            <div className="hero-devices" aria-hidden="true">
              <div className="hero-phone">
                <PhoneMockup src="/assets/screenshots/football-quiz-1.svg" title="Football Quiz" width={190} />
              </div>
              <div className="hero-laptop">
                <LaptopMockup src="/assets/screenshots/agribusiness-1.svg" title="Agribusiness Platform" width={360} />
              </div>
            </div>

            {totalProducts > 0 && (
              <div className="hero-stat-card">
                <span className="hero-stat-icon"><Layers size={18} /></span>
                <div>
                  <div className="hero-stat-value">{totalProducts} products</div>
                  <div className="hero-stat-label">across {categories.length} categories</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. FEATURED SPOTLIGHT */}
      <section className="section surface-band" style={{ borderTop: 'none' }}>
        <div className="container">
          {featured ? (
            <>
              <SectionHeader eyebrow="Featured spotlight" title="Featured Product" to="/explore" />

              <div className="featured-card r-grid r-collapse-lg" style={{ '--cols': '1fr 1.3fr', gap: '28px 40px', alignItems: 'center' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px', minWidth: 0 }}>
                    <img
                      src={featured.icon || FALLBACK_ICON}
                      alt={`${featured.name} icon`}
                      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_ICON; }}
                      style={{ width: '68px', height: '68px', flexShrink: 0, borderRadius: '18px', border: '1px solid rgba(15,23,42,0.06)', boxShadow: 'var(--shadow-md)', objectFit: 'cover' }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: 'clamp(20px, 4.5vw, 26px)', fontWeight: '800', letterSpacing: '-0.02em', overflowWrap: 'anywhere' }}>
                        {featured.name}
                      </h3>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px 8px', marginTop: '6px', flexWrap: 'wrap' }}>
                        <span className="rating-pill">
                          <Star size={13} fill="#F59E0B" color="#F59E0B" />
                          {Number(featured.rating || 5).toFixed(1)}
                          <span style={{ fontWeight: 500, color: '#B45309' }}>({featured.reviewCount || 0})</span>
                        </span>
                        <span className="badge badge-platform">{featured.platform}</span>
                        <span className="badge badge-gray">{featured.category}</span>
                      </div>
                    </div>
                  </div>

                  <p style={{ fontSize: '15px', color: '#475569', lineHeight: '1.65', marginBottom: '24px' }}>
                    {featured.shortDescription || (featured.description ? featured.description.slice(0, 160) + '…' : 'Available on TobiyaStudio.')}
                  </p>

                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <Link to={`/product/${featured.slug}`} className="btn btn-primary" id="featured-view-btn">
                      View Product <ArrowRight size={16} />
                    </Link>
                    {featured.apkUrl && (
                      <button
                        type="button"
                        onClick={() => requireAuth(() => setDownloadingProduct(featured), {
                          tab: 'register',
                          prompt: `Create an account or log in to download ${featured.name} APK.`
                        })}
                        className="btn btn-secondary"
                        id="featured-download-btn"
                      >
                        <Download size={15} /> Download APK ({featured.fileSize || 'Package'})
                      </button>
                    )}
                  </div>
                </div>

                <div className="featured-shots">
                  {(featured.screenshots && featured.screenshots.length > 0 ? featured.screenshots : [featured.coverImage || featured.icon]).slice(0, 3).map((sc, idx) => (
                    <PhoneMockup key={idx} src={sc} title={featured.name} width={idx === 1 ? 175 : 165} style={idx === 1 ? { transform: 'translateY(-10px)', zIndex: 2 } : {}} />
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="state-card" style={{ maxWidth: 'none', padding: 'clamp(32px, 6vw, 48px) clamp(20px, 5vw, 36px)' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '16px', backgroundColor: '#EFF6FF', color: '#2563EB', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
                <Sparkles size={28} />
              </div>
              <h3 style={{ fontSize: '24px', fontWeight: '800', marginBottom: '8px' }}>
                Launch Your App on TobiyaStudio
              </h3>
              <p style={{ fontSize: '15px', color: '#64748B', maxWidth: '540px', margin: '0 auto 24px', lineHeight: '1.6' }}>
                Publish your Android APKs, web apps, or games directly to users with secure download gating and instant developer insights.
              </p>
              <Link to="/developer" className="btn btn-primary btn-lg">
                Publish an App Now <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* 3. LATEST RELEASES */}
      <section className="section">
        <div className="container">
          <SectionHeader
            eyebrow="Fresh"
            title="Latest Releases"
            subtitle="Newly updated applications and tools available across platforms."
            to="/explore"
          />
          {latest.length > 0 ? (
            <div className="grid-4">
              {latest.slice(0, 4).map(product => <ProductCard key={product.id} product={product} />)}
            </div>
          ) : (
            <EmptyPublishState message="No releases published yet." cta="Publish an App" />
          )}
        </div>
      </section>

      {/* 4. POPULAR PRODUCTS */}
      <section className="section surface-band">
        <div className="container">
          <SectionHeader
            eyebrow="Trending"
            title="Popular Products"
            subtitle="Most downloaded and highest-rated tools in our community."
            to="/explore?sort=popular"
          />
          {popular.length > 0 ? (
            <div className="grid-4">
              {popular.slice(0, 4).map(product => <ProductCard key={product.id} product={product} />)}
            </div>
          ) : (
            <EmptyPublishState message="Be the first developer to publish an app on TobiyaStudio." cta="Deploy an App" />
          )}
        </div>
      </section>

      {/* 5. BROWSE BY CATEGORY */}
      {categories.length > 0 && (
        <section className="section">
          <div className="container">
            <SectionHeader
              eyebrow="Categories"
              title="Browse by Category"
              subtitle="Find software tailored to your workflows, hobbies, and business needs."
            />
            <div className="category-grid">
              {categories.map(cat => {
                const style = CATEGORY_STYLES[cat.slug] || { icon: Layers, color: '#2563EB' };
                const Icon = style.icon;
                return (
                  <Link
                    key={cat.id}
                    to={`/search?category=${encodeURIComponent(cat.name)}`}
                    className="category-tile"
                    style={{ '--tint': style.color }}
                  >
                    <span className="category-tile-icon"><Icon size={22} /></span>
                    <span style={{ minWidth: 0 }}>
                      <span className="category-tile-name" style={{ display: 'block' }}>{cat.name}</span>
                      <span className="category-tile-count">
                        {cat.appCount} {cat.appCount === 1 ? 'product' : 'products'}
                      </span>
                    </span>
                    <ChevronRight size={18} className="category-tile-arrow" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. CURATED STORE BANNER */}
      <section style={{ padding: '8px 0 56px' }}>
        <div className="container">
          <div className="cta-banner r-grid r-collapse-md" style={{
            '--cols': '1.2fr 0.8fr',
            backgroundColor: '#0F172A',
            borderRadius: '28px',
            alignItems: 'center',
            gap: '32px 40px',
            color: '#FFFFFF',
            border: '1px solid #1E293B',
            boxShadow: 'var(--shadow-xl)'
          }}>
            <div>
              <span className="badge badge-accent" style={{ marginBottom: '14px', backgroundColor: 'rgba(37, 99, 235, 0.2)', color: '#BFDBFE', borderColor: 'rgba(147, 197, 253, 0.35)' }}>
                Curated Software Store
              </span>
              <h2 style={{ fontSize: 'clamp(24px, 5.5vw, 34px)', fontWeight: '800', color: '#FFFFFF', marginBottom: '12px', letterSpacing: '-0.025em' }}>
                Explore Verified Apps &amp; Games
              </h2>
              <p style={{ fontSize: '16px', color: '#CBD5E1', lineHeight: '1.65', marginBottom: '28px', maxWidth: '480px' }}>
                Fast APK downloads, verified package integrity, and modern web applications, carefully curated for performance.
              </p>
              <Link to="/explore" className="btn btn-primary btn-lg" id="home-explore-curated-btn">
                Browse Full Catalog <ArrowRight size={16} />
              </Link>
            </div>

            <div aria-hidden="true" style={{
              backgroundColor: 'rgba(2, 6, 23, 0.75)',
              borderRadius: '16px',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              padding: '20px',
              fontFamily: 'var(--font-mono)',
              fontSize: '12.5px',
              color: '#38BDF8',
              boxShadow: 'var(--shadow-xl)',
              overflowX: 'auto',
              minWidth: 0
            }}>
              <div style={{ display: 'flex', gap: '6px', marginBottom: '14px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#EF4444' }} />
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#F59E0B' }} />
                <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#10B981' }} />
              </div>
              <div style={{ color: '#64748B' }}>// tobiyastudio.ecosystem.json</div>
              <div>{'{'}</div>
              <div style={{ paddingLeft: '16px', color: '#93C5FD' }}>"catalog": <span style={{ color: '#FCD34D' }}>"Verified Apps &amp; Games"</span>,</div>
              <div style={{ paddingLeft: '16px', color: '#93C5FD' }}>"downloads": <span style={{ color: '#4ADE80' }}>"Instant APK Stream"</span>,</div>
              <div style={{ paddingLeft: '16px', color: '#93C5FD' }}>"security": <span style={{ color: '#FCD34D' }}>"Policy Inspected"</span>,</div>
              <div style={{ paddingLeft: '16px', color: '#93C5FD' }}>"verified": <span style={{ color: '#38BDF8' }}>true</span></div>
              <div>{'}'}</div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FEATURED COLLECTIONS */}
      {collections.length > 0 && (
        <section className="section surface-band" style={{ borderBottom: 'none' }}>
          <div className="container">
            <SectionHeader
              eyebrow="Curated"
              title="Featured Collections"
              subtitle="Hand-picked roundups for productivity, gaming, and business tools."
              to="/collections"
            />
            <div className="grid-4">
              {collections.slice(0, 4).map(col => {
                const style = COLLECTION_STYLES[col.slug] || { icon: Layers, color: '#2563EB' };
                const Icon = style.icon;
                const count = col.products ? col.products.length : 0;
                return (
                  <Link key={col.id} to={`/collections/${col.slug}`} className="collection-card" style={{ '--tint': style.color }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '16px' }}>
                      <span className="collection-card-icon"><Icon size={22} /></span>
                      {col.badge && <span className="badge badge-gray">{col.badge}</span>}
                    </div>
                    <h3 style={{ fontSize: '16.5px', fontWeight: '700', marginBottom: '6px' }}>{col.name}</h3>
                    <p style={{ fontSize: '13.5px', color: '#64748B', lineHeight: '1.5', marginBottom: '18px', flex: 1 }}>
                      {col.description}
                    </p>
                    <span className="collection-card-link">
                      {count > 0 ? `${count} ${count === 1 ? 'product' : 'products'}` : 'Explore collection'} <ArrowRight size={14} />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {downloadingProduct && (
        <DownloadModal product={downloadingProduct} onClose={() => setDownloadingProduct(null)} />
      )}
    </div>
  );
}
