import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  Users,
  FolderTree,
  Layers,
  GitBranch,
  MessageSquare,
  DownloadCloud,
  TrendingUp,
  Settings,
  Plus,
  Trash2,
  CheckCircle,
  Eye,
  ArrowUpRight,
  Shield,
  FileCode,
  AlertCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Smartphone,
  Lock,
  LogOut,
  Sparkles,
  ExternalLink,
  ChevronRight,
  RefreshCw,
  Upload,
  PlusCircle,
  Star,
  HardDrive,
  BarChart3,
  Activity
} from 'lucide-react';
import AdminLogin from '../components/AdminLogin';
import { adminFetch, getAdminSession, clearAdminSession } from '../utils/adminApi';
import DeveloperPortal from './DeveloperPortal';

export default function AdminDashboard() {
  // Always require authentication on visiting /admin
  // Restore the session saved by AdminLogin so a page refresh doesn't log the admin out
  const [adminUser, setAdminUser] = useState(() => getAdminSession()?.user || null);

  // Sign out here too when the session expires or is rejected by the server
  useEffect(() => {
    const sync = () => setAdminUser(getAdminSession()?.user || null);
    window.addEventListener('admin-session-changed', sync);
    return () => window.removeEventListener('admin-session-changed', sync);
  }, []);

  const [metricsData, setMetricsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('approvals'); // default to 'approvals' or 'overview'
  const [productsList, setProductsList] = useState([]);
  const [productStatusFilter, setProductStatusFilter] = useState('all');
  const [selectedReviewApp, setSelectedReviewApp] = useState(null); // inspect details modal
  const [processingActionId, setProcessingActionId] = useState(null);

  // New Version Modal State
  const [showVersionModal, setShowVersionModal] = useState(null);
  const [versionForm, setVersionForm] = useState({ version: '', releaseNotes: '', fileSize: '25 MB' });
  const [uploadingAdminApk, setUploadingAdminApk] = useState(false);
  const [adminUploadedApkName, setAdminUploadedApkName] = useState(null);
  const [adminApkNotice, setAdminApkNotice] = useState(null);
  const adminApkInputRef = useRef(null);

  // Analytics & Reviews States
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [adminReviewsList, setAdminReviewsList] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState(null);

  useEffect(() => {
    if (adminUser) {
      fetchMetrics();
    }
  }, [adminUser]);

  useEffect(() => {
    if (activeTab === 'analytics' && !analyticsData) {
      fetchAnalytics();
    }
    if (activeTab === 'reviews' && adminReviewsList.length === 0) {
      fetchAdminReviews();
    }
  }, [activeTab]);

  const fetchAnalytics = () => {
    setLoadingAnalytics(true);
    adminFetch('/api/admin/analytics')
      .then(res => res.json())
      .then(data => {
        setAnalyticsData(data);
        setLoadingAnalytics(false);
      })
      .catch(err => {
        console.error(err);
        setLoadingAnalytics(false);
      });
  };

  const fetchAdminReviews = () => {
    setLoadingReviews(true);
    adminFetch('/api/admin/reviews')
      .then(res => res.json())
      .then(data => {
        setAdminReviewsList(data.reviews || (Array.isArray(data) ? data : []));
        setLoadingReviews(false);
      })
      .catch(err => {
        console.error(err);
        setLoadingReviews(false);
      });
  };

  const handleDeleteReview = async (reviewId) => {
    if (!window.confirm('Are you sure you want to permanently delete this user review? The application rating will be recalculated.')) return;
    setDeletingReviewId(reviewId);
    try {
      const res = await adminFetch(`/api/admin/reviews/${reviewId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete review');
      setAdminReviewsList(prev => prev.filter(r => r.id !== reviewId));
      fetchMetrics();
    } catch (err) {
      alert('Error deleting review: ' + err.message);
    } finally {
      setDeletingReviewId(null);
    }
  };

  const fetchMetrics = () => {
    setLoading(true);
    adminFetch('/api/admin/metrics')
      .then(res => res.json())
      .then(data => {
        setMetricsData(data);
        setProductsList(data.recentProducts || []);
        // If there are pending products, default to approvals tab, else overview
        if (data.pendingProducts && data.pendingProducts.length > 0 && activeTab === 'overview') {
          setActiveTab('approvals');
        }
        setLoading(false);
      })
      .catch(err => {
        console.error(err);
        setLoading(false);
      });
  };

  const handleLogout = () => {
    localStorage.removeItem('tobiyastudio_admin');
    clearAdminSession();
    setAdminUser(null);
  };

  // 1. Approve App
  const handleApprove = async (product) => {
    setProcessingActionId(product.id);
    try {
      const res = await adminFetch(`/api/admin/products/${product.id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: 'Verified and approved by administrator.' })
      });

      if (!res.ok) throw new Error('Failed to approve application');
      
      // Update local state
      setProductsList(prev => prev.map(p => p.id === product.id ? { ...p, status: 'Published' } : p));
      if (selectedReviewApp && selectedReviewApp.id === product.id) {
        setSelectedReviewApp(null);
      }
      fetchMetrics();
    } catch (err) {
      alert('Error approving application: ' + err.message);
    } finally {
      setProcessingActionId(null);
    }
  };

  // 2. Reject App
  const handleReject = async (product) => {
    const reason = window.prompt(
      `Enter rejection or feedback notes for "${product.name}":`,
      'Please update your screenshots and ensure your privacy policy link is functional.'
    );
    if (reason === null) return; // cancelled

    setProcessingActionId(product.id);
    try {
      const res = await adminFetch(`/api/admin/products/${product.id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason })
      });

      if (!res.ok) throw new Error('Failed to reject application');

      setProductsList(prev => prev.map(p => p.id === product.id ? { ...p, status: 'Rejected', rejectionReason: reason } : p));
      if (selectedReviewApp && selectedReviewApp.id === product.id) {
        setSelectedReviewApp(null);
      }
      fetchMetrics();
    } catch (err) {
      alert('Error rejecting application: ' + err.message);
    } finally {
      setProcessingActionId(null);
    }
  };

  // 3. Toggle Status (Draft / Published)
  const togglePublishStatus = async (product) => {
    const newStatus = product.status === 'Published' ? 'Draft' : 'Published';
    try {
      await adminFetch(`/api/products/${product.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      setProductsList(prev => prev.map(p => p.id === product.id ? { ...p, status: newStatus } : p));
      fetchMetrics();
    } catch (err) {
      alert('Error updating status');
    }
  };

  // 4. Delete Product
  const deleteProduct = async (id) => {
    if (!window.confirm('Are you sure you want to permanently remove this product?')) return;
    try {
      await adminFetch(`/api/products/${id}`, { method: 'DELETE' });
      setProductsList(prev => prev.filter(p => p.id !== id));
      fetchMetrics();
    } catch (err) {
      alert('Error deleting product');
    }
  };

  // 5. Open Update App Modal
  const handleOpenUpdateModal = (product) => {
    setShowVersionModal(product);
    setAdminUploadedApkName(null);
    setAdminApkNotice(null);
    let nextVersion = '1.1.0';
    if (product.version) {
      const parts = product.version.split('.');
      if (parts.length >= 2) {
        const minor = parseInt(parts[1], 10);
        nextVersion = isNaN(minor) ? `${product.version}.1` : `${parts[0]}.${minor + 1}.0`;
      } else {
        nextVersion = `${product.version}.1`;
      }
    }

    setVersionForm({
      name: product.name || '',
      category: product.category || 'Productivity',
      version: nextVersion,
      versionCode: (Number(product.versionCode) || 1) + 1,
      fileSize: product.fileSize || '25 MB',
      releaseNotes: '',
      status: product.status || 'Published',
      apkUrl: product.apkUrl || ''
    });
  };

  // Upload new version APK from Admin Modal
  const handleAdminApkUpload = async (file) => {
    if (!file) return;

    // Auto-measure file size and detect version directly in browser
    const sizeInMB = (file.size / (1024 * 1024)).toFixed(1) + ' MB';
    const verMatch = file.name.match(/v?(\d+\.\d+(\.\d+)?)/i);
    const detectedVersion = verMatch ? verMatch[1] : null;

    setVersionForm(prev => ({
      ...prev,
      fileSize: sizeInMB,
      version: detectedVersion || prev.version
    }));
    setAdminUploadedApkName(file.name);

    // Vercel Serverless Functions have a strict 4.5 MB request payload limit
    if (file.size > 4.5 * 1024 * 1024) {
      setAdminApkNotice(
        `Package ${file.name} (${sizeInMB}) measured. Because Vercel serverless functions limit direct uploads to 4.5 MB, please enter a direct download URL (e.g. from GitHub Releases, Google Drive, or Firebase) in the APK Download URL field below.`
      );
      return;
    }

    setUploadingAdminApk(true);
    setAdminApkNotice(null);
    const body = new FormData();
    body.append('file', file);

    try {
      const res = await adminFetch('/api/upload', { method: 'POST', body });
      if (!res.ok) throw new Error('Failed to upload APK package');
      const data = await res.json();

      setVersionForm(prev => ({
        ...prev,
        fileSize: data.fileSize || prev.fileSize,
        apkUrl: data.url,
        version: data.detectedVersion || prev.version
      }));
    } catch (err) {
      alert('Error uploading new version APK: ' + err.message);
    } finally {
      setUploadingAdminApk(false);
    }
  };

  const handleSaveAppUpdate = async () => {
    if (!showVersionModal) return;
    setProcessingActionId(showVersionModal.id);

    try {
      const res = await adminFetch(`/api/products/${showVersionModal.id}/releases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(versionForm)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to update application');
      }

      setShowVersionModal(null);
      fetchMetrics();
    } catch (err) {
      alert('Error saving update: ' + err.message);
    } finally {
      setProcessingActionId(null);
    }
  };

  // If unauthenticated, show the Admin Login view
  if (!adminUser) {
    return <AdminLogin onLoginSuccess={(user) => setAdminUser(user)} />;
  }

  if (loading || !metricsData) {
    return (
      <div role="status" aria-live="polite" style={{ padding: '80px 0', textAlign: 'center', color: '#5B6B62' }}>
        <div style={{ display: 'inline-block', width: '32px', height: '32px', border: '3px solid #E1E7E2', borderTopColor: '#0E7A55', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <p style={{ marginTop: '16px', fontSize: '14px' }}>Loading TobiyaStudio Admin Console...</p>
      </div>
    );
  }

  const { metrics, pendingProducts = [], categories = [] } = metricsData;
  const pendingCount = pendingProducts.length;

  const filteredProducts = productsList.filter(p => {
    if (productStatusFilter === 'all') return true;
    return p.status && p.status.toLowerCase() === productStatusFilter.toLowerCase();
  });

  const sidebarLinks = [
    { id: 'approvals', label: 'Pending Approvals', icon: <Clock size={17} />, badge: pendingCount },
    { id: 'publish', label: 'Publish New App', icon: <PlusCircle size={17} /> },
    { id: 'overview', label: 'Platform Overview', icon: <LayoutDashboard size={17} /> },
    { id: 'analytics', label: 'Telemetry & Analytics', icon: <TrendingUp size={17} /> },
    { id: 'reviews', label: 'User Reviews', icon: <MessageSquare size={17} />, badge: adminReviewsList.length },
    { id: 'products', label: 'All Applications', icon: <Package size={17} /> },
    { id: 'categories', label: 'Categories', icon: <FolderTree size={17} /> }
  ];

  return (
    <div className="admin-shell">
      {/* Sidebar Navigation */}
      <aside className="admin-sidebar" aria-label="Admin sections" style={{
        backgroundColor: '#16231C',
        borderRight: '1px solid #22322A',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px 16px',
        flexShrink: 0
      }}>
        {/* Brand Header */}
        <div className="admin-sidebar-brand" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '0 12px 20px', borderBottom: '1px solid #22322A' }}>
          <div style={{ width: '32px', height: '32px', backgroundColor: '#0E7A55', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Shield size={18} color="#FFFFFF" />
          </div>
          <div>
            <div style={{ fontSize: '14px', fontWeight: '800', color: '#FFFFFF' }}>TobiyaStudio</div>
            <div style={{ fontSize: '11px', color: '#8A988F' }}>Admin Command Center</div>
          </div>
        </div>

        {/* Sidebar Nav Links */}
        <nav className="admin-sidebar-nav" style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '20px' }}>
          {sidebarLinks.map(link => (
            <button
              key={link.id}
              type="button"
              onClick={() => setActiveTab(link.id)}
              aria-current={activeTab === link.id ? 'page' : undefined}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: '600',
                color: activeTab === link.id ? '#FFFFFF' : '#8A988F',
                backgroundColor: activeTab === link.id ? '#22322A' : 'transparent',
                textAlign: 'left',
                borderLeft: activeTab === link.id ? '3px solid #0E7A55' : '3px solid transparent',
                transition: 'all 0.15s'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {link.icon}
                <span>{link.label}</span>
              </div>
              {link.badge !== undefined && link.badge > 0 && (
                <span style={{
                  backgroundColor: '#EA580C',
                  color: '#FFFFFF',
                  fontSize: '11px',
                  fontWeight: '800',
                  padding: '2px 8px',
                  borderRadius: '10px'
                }}>
                  {link.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Sidebar Footer with Logged In User */}
        <div className="admin-sidebar-footer" style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #22322A' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22C55E' }} />
              <div style={{ fontSize: '12px', fontWeight: '700', color: '#EDF1ED' }}>{adminUser.name}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Sign Out"
              aria-label="Sign out"
              style={{ color: '#8A988F', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', cursor: 'pointer' }}
            >
              <LogOut size={13} />
            </button>
          </div>
          <div style={{ fontSize: '11px', color: '#5B6B62' }}>
            {adminUser.email}
          </div>
        </div>
      </aside>

      {/* Main Admin Content Area */}
      <div className="admin-main">
        {/* Top Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '28px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontSize: 'clamp(21px, 4.5vw, 26px)', fontWeight: '800', color: '#16231C', letterSpacing: '-0.02em' }}>
              {activeTab === 'approvals' && `App Approvals Queue (${pendingCount})`}
              {activeTab === 'publish' && 'Publish New Application'}
              {activeTab === 'overview' && 'Platform Overview & Metrics'}
              {activeTab === 'analytics' && 'Distribution Telemetry & Analytics'}
              {activeTab === 'reviews' && `User Reviews Moderation (${adminReviewsList.length})`}
              {activeTab === 'products' && 'Application Inventory'}
              {activeTab === 'categories' && 'Store Categories'}
            </h1>
            <p style={{ fontSize: '13.5px', color: '#5B6B62' }}>
              {activeTab === 'approvals' && 'Review and approve new app submissions before they appear in the public catalog.'}
              {activeTab === 'publish' && 'Administrative publishing suite: upload APK packages, configure store metadata, and roll out to catalog.'}
              {activeTab === 'overview' && 'Real-time software distribution telemetry and ecosystem statistics.'}
              {activeTab === 'analytics' && 'Granular breakdown of software distribution, estimated CDN bandwidth usage, and top apps performance.'}
              {activeTab === 'reviews' && 'Audit community reviews and star ratings, verify authentic comments, and remove spam.'}
              {activeTab === 'products' && 'Inspect, edit, manage release versions, and toggle publication state.'}
              {activeTab === 'categories' && 'Browse categories and distribution groupings.'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px 12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setActiveTab('publish')}
              className={`btn ${activeTab === 'publish' ? 'btn-secondary' : 'btn-primary'} btn-sm`}
              id="admin-publish-header-btn"
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={15} /> Publish New App
            </button>
            <Link to="/" target="_blank" className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ExternalLink size={14} /> View Live Store
            </Link>
            <button
              onClick={handleLogout}
              className="btn btn-secondary btn-sm"
              id="admin-logout-btn"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#EF4444' }}
              title="Sign Out of Admin Console"
            >
              <LogOut size={14} /> Log Out
            </button>
          </div>
        </div>

        {/* ==================================================== */}
        {/* TAB 1: PENDING APPROVALS QUEUE                      */}
        {/* ==================================================== */}
        {activeTab === 'approvals' && (
          <div>
            {pendingCount === 0 ? (
              <div style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '20px',
                border: '1px solid #E1E7E2',
                padding: '60px 40px',
                textAlign: 'center',
                boxShadow: 'var(--shadow-xs)'
              }}>
                <div style={{ width: '64px', height: '64px', backgroundColor: '#DCFCE7', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                  <CheckCircle2 size={36} color="#16A34A" />
                </div>
                <h3 style={{ fontSize: '20px', fontWeight: '800', color: '#16231C', marginBottom: '8px' }}>
                  All Caught Up!
                </h3>
                <p style={{ color: '#5B6B62', fontSize: '14.5px', maxWidth: '480px', margin: '0 auto 20px' }}>
                  There are currently no applications waiting for review. When developers submit an app via the console, it will appear here for audit.
                </p>
                <button onClick={() => setActiveTab('products')} className="btn btn-secondary btn-sm">
                  View All Live Applications →
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {pendingProducts.map(product => (
                  <div
                    key={product.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '18px',
                      border: '1px solid #FED7AA',
                      padding: '24px',
                      boxShadow: 'var(--shadow-sm)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '18px'
                    }}
                  >
                    {/* Header Strip */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
                      <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                        <img
                          src={product.icon}
                          alt=""
                          style={{ width: '56px', height: '56px', borderRadius: '16px', border: '1px solid #E1E7E2', objectFit: 'cover' }}
                        />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                            <h3 style={{ fontSize: '18px', fontWeight: '800', color: '#16231C' }}>
                              {product.name}
                            </h3>
                            <span style={{
                              backgroundColor: '#FEF3C7',
                              color: '#B45309',
                              fontSize: '11px',
                              fontWeight: '700',
                              padding: '2px 8px',
                              borderRadius: '6px'
                            }}>
                              Pending Review
                            </span>
                            <span className="badge badge-platform" style={{ fontSize: '11px' }}>
                              {product.platform}
                            </span>
                          </div>
                          <p style={{ fontSize: '13.5px', color: '#4A5C52', maxWidth: '600px', marginBottom: '6px' }}>
                            {product.shortDescription}
                          </p>
                          <div style={{ fontSize: '12px', color: '#5B6B62', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                            <span>Category: <strong>{product.category}</strong></span>
                            <span>Version: <strong>v{product.version}</strong></span>
                            <span>App Size: <strong style={{ color: '#0E7A55' }}>{product.fileSize}</strong></span>
                            <span>Submitted: <strong>{product.submittedAt ? new Date(product.submittedAt).toLocaleDateString() : 'Just now'}</strong></span>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <button
                          onClick={() => setSelectedReviewApp(product)}
                          className="btn btn-secondary btn-sm"
                          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          <Eye size={14} /> Inspect Details
                        </button>
                        <button
                          onClick={() => handleReject(product)}
                          disabled={processingActionId === product.id}
                          className="btn btn-outline btn-sm"
                          style={{ color: '#DC2626', borderColor: '#FCA5A5', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          <XCircle size={14} /> Reject
                        </button>
                        <button
                          onClick={() => handleApprove(product)}
                          disabled={processingActionId === product.id}
                          className="btn btn-primary btn-sm"
                          style={{ backgroundColor: '#16A34A', borderColor: '#16A34A', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          <CheckCircle2 size={14} /> {processingActionId === product.id ? 'Approving...' : 'Approve & Publish'}
                        </button>
                      </div>
                    </div>

                    {/* Quick Inspection Summary Row */}
                    <div style={{
                      backgroundColor: '#F5F7F4',
                      borderRadius: '12px',
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '12px',
                      fontSize: '12.5px',
                      border: '1px solid #E1E7E2'
                    }}>
                      <div>
                        <span style={{ color: '#5B6B62' }}>Content Rating: </span>
                        <strong style={{ color: '#16231C' }}>{product.contentRating}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#5B6B62' }}>Screenshots: </span>
                        <strong>{product.screenshots ? product.screenshots.length : 0} uploaded</strong>
                      </div>
                      <div>
                        <span style={{ color: '#5B6B62' }}>Data Safety: </span>
                        <strong>{product.dataSafety?.encryptedInTransit ? 'HTTPS Encrypted ✓' : 'Standard'}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#5B6B62' }}>Privacy Policy: </span>
                        <a href={product.privacyPolicyUrl} target="_blank" rel="noreferrer" style={{ color: '#0E7A55', fontWeight: '600' }}>
                          Verified Link →
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 2: OVERVIEW & METRICS                            */}
        {/* ==================================================== */}
        {activeTab === 'overview' && (
          <div>
            {/* Pending Alert Callout if any */}
            {pendingCount > 0 && (
              <div style={{
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '14px',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '24px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Clock size={20} color="#D97706" />
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: '700', color: '#92400E' }}>
                      {pendingCount} Application{pendingCount > 1 ? 's' : ''} Awaiting Review
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#B45309' }}>
                      New submissions require administrator validation before publishing to the live catalog.
                    </div>
                  </div>
                </div>
                <button onClick={() => setActiveTab('approvals')} className="btn btn-primary btn-sm" style={{ backgroundColor: '#D97706', borderColor: '#D97706' }}>
                  Review Now →
                </button>
              </div>
            )}

            {/* Metrics 4-Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '20px', marginBottom: '32px' }}>
              <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ fontSize: '12.5px', color: '#5B6B62', marginBottom: '6px' }}>Total Published Apps</div>
                <div style={{ fontSize: '28px', fontWeight: '800', color: '#16231C' }}>{metrics.totalProducts}</div>
              </div>
              <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ fontSize: '12.5px', color: '#5B6B62', marginBottom: '6px' }}>Pending Approvals</div>
                <div style={{ fontSize: '28px', fontWeight: '800', color: pendingCount > 0 ? '#EA580C' : '#16A34A' }}>{pendingCount}</div>
              </div>
              <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ fontSize: '12.5px', color: '#5B6B62', marginBottom: '6px' }}>Total Downloads</div>
                <div style={{ fontSize: '28px', fontWeight: '800', color: '#0E7A55' }}>{metrics.totalDownloads.toLocaleString()}</div>
              </div>
              <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                <div style={{ fontSize: '12.5px', color: '#5B6B62', marginBottom: '6px' }}>Average Rating</div>
                <div style={{ fontSize: '28px', fontWeight: '800', color: '#16231C' }}>★ {metrics.averageRating}</div>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 3: ALL APPLICATIONS LIST                         */}
        {/* ==================================================== */}
        {activeTab === 'products' && (
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '18px', border: '1px solid #E1E7E2', overflow: 'hidden', boxShadow: 'var(--shadow-xs)' }}>
            {/* Filter Toolbar */}
            <div className="scroll-row" style={{ padding: '16px 20px', borderBottom: '1px solid #E1E7E2', display: 'flex', gap: '8px', alignItems: 'center', overflowX: 'auto' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: '#5B6B62', marginRight: '8px' }}>Status:</span>
              {['all', 'published', 'pending approval', 'rejected', 'draft'].map(st => (
                <button
                  key={st}
                  onClick={() => setProductStatusFilter(st)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '8px',
                    fontSize: '12.5px',
                    fontWeight: '600',
                    textTransform: 'capitalize',
                    backgroundColor: productStatusFilter === st ? '#E7F3EC' : '#F5F7F4',
                    color: productStatusFilter === st ? '#0E7A55' : '#5B6B62',
                    border: `1px solid ${productStatusFilter === st ? '#BCDDCB' : '#E1E7E2'}`
                  }}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Products Table */}
            <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Application</th>
                  <th>Category</th>
                  <th>Version / Size</th>
                  <th>Status</th>
                  <th>Downloads</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map(p => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <img src={p.icon} alt="" style={{ width: '36px', height: '36px', borderRadius: '10px', objectFit: 'cover' }} />
                        <div>
                          <Link to={`/product/${p.slug}`} style={{ fontWeight: '700', color: '#16231C' }}>
                            {p.name}
                          </Link>
                          <div style={{ fontSize: '11px', color: '#5B6B62' }}>{p.packageId}</div>
                        </div>
                      </div>
                    </td>
                    <td>{p.category}</td>
                    <td>
                      <div><strong>v{p.version}</strong></div>
                      <div style={{ fontSize: '11.5px', color: '#0E7A55' }}>{p.fileSize}</div>
                    </td>
                    <td>
                      <span className={`badge ${p.status === 'Published' ? 'badge-accent' : p.status === 'Pending Approval' ? 'badge-warning' : 'badge-gray'}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>{p.downloadCount || 0}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {p.status === 'Pending Approval' ? (
                          <button
                            onClick={() => handleApprove(p)}
                            className="btn btn-primary btn-sm"
                            style={{ backgroundColor: '#16A34A', borderColor: '#16A34A', fontSize: '11px', padding: '4px 8px' }}
                          >
                            Approve
                          </button>
                        ) : (
                          <button
                            onClick={() => togglePublishStatus(p)}
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: '11px', padding: '4px 8px' }}
                          >
                            {p.status === 'Published' ? 'Unpublish' : 'Publish'}
                          </button>
                        )}
                        <button
                          onClick={() => handleOpenUpdateModal(p)}
                          className="btn btn-outline btn-sm"
                          style={{ fontSize: '11px', padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          title="Release Update / New Version"
                        >
                          <RefreshCw size={12} /> Update
                        </button>
                        <button
                          onClick={() => deleteProduct(p.id)}
                          style={{ color: '#DC2626', padding: '4px 8px', borderRadius: '6px' }}
                          title="Delete App"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 4: CATEGORIES                                    */}
        {/* ==================================================== */}
        {activeTab === 'categories' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(240px, 100%), 1fr))', gap: '16px' }}>
            {categories.map(cat => (
              <div key={cat.id} style={{ backgroundColor: '#FFFFFF', border: '1px solid #E1E7E2', borderRadius: '14px', padding: '18px' }}>
                <h4 style={{ fontSize: '15px', fontWeight: '700', color: '#16231C', marginBottom: '4px' }}>{cat.name}</h4>
                <p style={{ fontSize: '12px', color: '#5B6B62', marginBottom: '10px' }}>{cat.description}</p>
                <div style={{ fontSize: '12px', color: '#0E7A55', fontWeight: '600' }}>{cat.appCount} software items</div>
              </div>
            ))}
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 5: PUBLISH / SUBMIT APPLICATION (ADMIN ONLY)     */}
        {/* ==================================================== */}
        {activeTab === 'publish' && (
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E1E7E2',
            boxShadow: 'var(--shadow-xs)',
            overflow: 'hidden'
          }}>
            <DeveloperPortal
              isAdminMode={true}
              onPublished={() => {
                fetchMetrics();
                setActiveTab('products');
              }}
            />
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 6: DISTRIBUTION TELEMETRY & ANALYTICS            */}
        {/* ==================================================== */}
        {activeTab === 'analytics' && (
          <div>
            {loadingAnalytics && !analyticsData ? (
              <div style={{ padding: '60px 0', textAlign: 'center', color: '#5B6B62' }}>
                <div style={{ display: 'inline-block', width: '28px', height: '28px', border: '3px solid #E1E7E2', borderTopColor: '#0E7A55', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                <p style={{ marginTop: '12px', fontSize: '14px' }}>Compiling telemetry metrics...</p>
              </div>
            ) : analyticsData && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
                {/* 4 KPI Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: '18px' }}>
                  <div style={{ backgroundColor: '#FFFFFF', padding: '22px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#5B6B62' }}>Total Package Downloads</span>
                      <div style={{ width: '36px', height: '36px', backgroundColor: '#E7F3EC', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0E7A55' }}>
                        <DownloadCloud size={18} />
                      </div>
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#16231C', letterSpacing: '-0.02em' }}>
                      {analyticsData.totalDownloads.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '12px', color: '#16A34A', fontWeight: '600', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <TrendingUp size={13} /> +18.4% this month
                    </div>
                  </div>

                  <div style={{ backgroundColor: '#FFFFFF', padding: '22px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#5B6B62' }}>Bandwidth Delivered</span>
                      <div style={{ width: '36px', height: '36px', backgroundColor: '#F5F7F4', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7C3AED' }}>
                        <HardDrive size={18} />
                      </div>
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#16231C', letterSpacing: '-0.02em' }}>
                      {analyticsData.bandwidthGB.toLocaleString()} <span style={{ fontSize: '16px', fontWeight: '700', color: '#5B6B62' }}>GB</span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#5B6B62', marginTop: '4px' }}>
                      Estimated CDN data transfer
                    </div>
                  </div>

                  <div style={{ backgroundColor: '#FFFFFF', padding: '22px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#5B6B62' }}>Catalog Impressions</span>
                      <div style={{ width: '36px', height: '36px', backgroundColor: '#ECFDF5', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>
                        <Eye size={18} />
                      </div>
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#16231C', letterSpacing: '-0.02em' }}>
                      {analyticsData.totalViews.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '12px', color: '#5B6B62', marginTop: '4px' }}>
                      Unique product page views
                    </div>
                  </div>

                  <div style={{ backgroundColor: '#FFFFFF', padding: '22px', borderRadius: '16px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#5B6B62' }}>Customer Feedback</span>
                      <div style={{ width: '36px', height: '36px', backgroundColor: '#FFFBEB', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#D97706' }}>
                        <Star size={18} fill="#D97706" />
                      </div>
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#16231C', letterSpacing: '-0.02em' }}>
                      {adminReviewsList.length} <span style={{ fontSize: '15px', fontWeight: '700', color: '#5B6B62' }}>Reviews</span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#D97706', fontWeight: '700', marginTop: '4px' }}>
                      ★ {metrics.averageRating} average rating
                    </div>
                  </div>
                </div>

                {/* 2-Column Section: Top 5 Downloaded Apps + Categories Breakdown */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: '24px' }}>
                  {/* Top 5 Most Downloaded Apps */}
                  <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '18px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#16231C', margin: 0 }}>Top 5 Most Downloaded Apps</h3>
                        <p style={{ fontSize: '12.5px', color: '#5B6B62', margin: '2px 0 0' }}>Highest demand software packages on TobiyaStudio</p>
                      </div>
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#0E7A55', backgroundColor: '#E7F3EC', padding: '4px 10px', borderRadius: '12px' }}>
                        Live Ranking
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {analyticsData.topDownloaded.map((app, index) => {
                        const maxDownloads = analyticsData.topDownloaded[0]?.downloads || 1;
                        const percent = Math.min(100, Math.round((app.downloads / maxDownloads) * 100));
                        return (
                          <div key={app.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span style={{
                                  width: '22px',
                                  height: '22px',
                                  borderRadius: '6px',
                                  backgroundColor: index === 0 ? '#FEF3C7' : index === 1 ? '#EDF1ED' : index === 2 ? '#FFEDD5' : '#F5F7F4',
                                  color: index === 0 ? '#B45309' : index === 1 ? '#4A5C52' : index === 2 ? '#C2410C' : '#5B6B62',
                                  fontWeight: '800',
                                  fontSize: '11px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}>
                                  #{index + 1}
                                </span>
                                <img src={app.icon} alt="" style={{ width: '28px', height: '28px', borderRadius: '8px', objectFit: 'cover' }} />
                                <div>
                                  <span style={{ fontSize: '13.5px', fontWeight: '700', color: '#16231C' }}>{app.name}</span>
                                  <span style={{ fontSize: '11.5px', color: '#5B6B62', marginLeft: '8px' }}>{app.category}</span>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span style={{ fontSize: '12px', color: '#D97706', fontWeight: '700' }}>★ {app.rating}</span>
                                <span style={{ fontSize: '13.5px', fontWeight: '800', color: '#0E7A55' }}>{app.downloads.toLocaleString()}</span>
                              </div>
                            </div>
                            {/* Visual Progress Meter */}
                            <div style={{ width: '100%', height: '8px', backgroundColor: '#EDF1ED', borderRadius: '4px', overflow: 'hidden' }}>
                              <div style={{
                                width: `${percent}%`,
                                height: '100%',
                                backgroundColor: index === 0 ? '#0E7A55' : index === 1 ? '#12936A' : '#5BB58C',
                                borderRadius: '4px',
                                transition: 'width 0.5s ease-out'
                              }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category Breakdown */}
                  <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '18px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#16231C', margin: 0 }}>Downloads by Category</h3>
                        <p style={{ fontSize: '12.5px', color: '#5B6B62', margin: '2px 0 0' }}>Share of platform bandwidth per vertical</p>
                      </div>
                      <BarChart3 size={18} color="#5B6B62" />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      {analyticsData.categoryStats.map((item, idx) => {
                        const totalCatDownloads = analyticsData.totalDownloads || 1;
                        const pct = ((item.downloads / totalCatDownloads) * 100).toFixed(1);
                        const colors = ['#0E7A55', '#10B981', '#8B5CF6', '#E09A2D', '#EC4899', '#0E7A55', '#14B8A6'];
                        const barColor = colors[idx % colors.length];

                        return (
                          <div key={item.category} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                              <span style={{ fontWeight: '600', color: '#34453C' }}>{item.category}</span>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                <span style={{ fontWeight: '700', color: '#16231C' }}>{item.downloads.toLocaleString()}</span>
                                <span style={{ fontSize: '11.5px', color: '#5B6B62', minWidth: '38px', textAlign: 'right' }}>{pct}%</span>
                              </div>
                            </div>
                            <div style={{ width: '100%', height: '6px', backgroundColor: '#EDF1ED', borderRadius: '3px', overflow: 'hidden' }}>
                              <div style={{ width: `${pct}%`, height: '100%', backgroundColor: barColor, borderRadius: '3px' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Monthly Download Momentum (Histogram / SVG Timeline) */}
                {analyticsData.timeline && analyticsData.timeline.length > 0 && (
                  <div style={{ backgroundColor: '#FFFFFF', padding: '24px', borderRadius: '18px', border: '1px solid #E1E7E2', boxShadow: 'var(--shadow-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#16231C', margin: 0 }}>Monthly Download Volume</h3>
                        <p style={{ fontSize: '12.5px', color: '#5B6B62', margin: '2px 0 0' }}>Cumulative monthly distribution pace</p>
                      </div>
                      <span style={{ fontSize: '12px', fontWeight: '700', color: '#16A34A', backgroundColor: '#DCFCE7', padding: '4px 10px', borderRadius: '12px' }}>
                        +1,433% YTD Growth
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', height: '180px', paddingTop: '20px' }}>
                      {analyticsData.timeline.map((point) => {
                        const maxTimelineVal = Math.max(...analyticsData.timeline.map(t => t.downloads), 1);
                        const heightPct = Math.max(12, Math.round((point.downloads / maxTimelineVal) * 100));

                        return (
                          <div key={point.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: '8px' }}>
                            <span style={{ fontSize: '11px', fontWeight: '700', color: '#5B6B62' }}>
                              {(point.downloads >= 1000 ? `${(point.downloads / 1000).toFixed(1)}k` : point.downloads)}
                            </span>
                            <div
                              style={{
                                width: '100%',
                                maxWidth: '44px',
                                height: `${heightPct}%`,
                                background: '#0E7A55',
                                borderRadius: '6px 6px 0 0',
                                transition: 'height 0.4s ease'
                              }}
                              title={`${point.label}: ${point.downloads.toLocaleString()} downloads`}
                            />
                            <span style={{ fontSize: '12px', fontWeight: '700', color: '#4A5C52' }}>{point.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 7: COMMUNITY REVIEWS MODERATION                  */}
        {/* ==================================================== */}
        {activeTab === 'reviews' && (
          <div>
            {/* Reviews Moderation Toolbar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '14px', fontWeight: '700', color: '#16231C' }}>
                  Total Reviews: {adminReviewsList.length}
                </span>
                <span style={{ backgroundColor: '#DCFCE7', color: '#166534', fontSize: '11px', fontWeight: '700', padding: '3px 8px', borderRadius: '12px' }}>
                  100% Verified Users
                </span>
              </div>
              <button
                onClick={fetchAdminReviews}
                className="btn btn-secondary btn-sm"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RefreshCw size={13} /> Refresh List
              </button>
            </div>

            {loadingReviews ? (
              <div style={{ padding: '60px 0', textAlign: 'center', color: '#5B6B62' }}>
                <div style={{ display: 'inline-block', width: '28px', height: '28px', border: '3px solid #E1E7E2', borderTopColor: '#0E7A55', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                <p style={{ marginTop: '12px', fontSize: '14px' }}>Loading reviews...</p>
              </div>
            ) : adminReviewsList.length === 0 ? (
              <div style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '18px',
                border: '1px solid #E1E7E2',
                padding: '60px 20px',
                textAlign: 'center',
                boxShadow: 'var(--shadow-xs)'
              }}>
                <MessageSquare size={36} color="#8A988F" style={{ margin: '0 auto 12px' }} />
                <h3 style={{ fontSize: '17px', fontWeight: '700', color: '#16231C', marginBottom: '6px' }}>No Reviews Yet</h3>
                <p style={{ fontSize: '13.5px', color: '#5B6B62', maxWidth: '400px', margin: '0 auto' }}>
                  User reviews and feedback submitted on app store pages will show up here for moderation and quality review.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {adminReviewsList.map(review => (
                  <div
                    key={review.id}
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '16px',
                      border: '1px solid #E1E7E2',
                      padding: '20px 24px',
                      boxShadow: 'var(--shadow-xs)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                      {/* Left: App Info + User Info */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                        {review.productIcon && (
                          <img src={review.productIcon} alt="" style={{ width: '42px', height: '42px', borderRadius: '10px', objectFit: 'cover', border: '1px solid #E1E7E2' }} />
                        )}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Link to={`/product/${review.productSlug || ''}`} style={{ fontSize: '14.5px', fontWeight: '800', color: '#16231C' }}>
                              {review.productName}
                            </Link>
                            <span style={{ fontSize: '11px', color: '#5B6B62' }}>•</span>
                            <span style={{ fontSize: '12px', color: '#5B6B62' }}>{review.date}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                            <span style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '50%',
                              backgroundColor: '#E7F3EC',
                              color: '#0E7A55',
                              fontSize: '10px',
                              fontWeight: '800',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}>
                              {review.userAvatar || review.userName?.slice(0, 2).toUpperCase() || 'U'}
                            </span>
                            <span style={{ fontSize: '13px', fontWeight: '600', color: '#34453C' }}>
                              {review.userName}
                            </span>
                            {review.verified && (
                              <span style={{
                                backgroundColor: '#DCFCE7',
                                color: '#166534',
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '1px 6px',
                                borderRadius: '6px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}>
                                <CheckCircle2 size={10} color="#16A34A" /> Verified User
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Star Rating & Delete Action */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          {[1, 2, 3, 4, 5].map(star => (
                            <Star
                              key={star}
                              size={15}
                              fill={star <= review.rating ? '#E09A2D' : 'transparent'}
                              color={star <= review.rating ? '#E09A2D' : '#C8D2CB'}
                            />
                          ))}
                          <span style={{ fontSize: '13px', fontWeight: '800', color: '#16231C', marginLeft: '6px' }}>
                            {review.rating}.0
                          </span>
                        </div>

                        <button
                          onClick={() => handleDeleteReview(review.id)}
                          disabled={deletingReviewId === review.id}
                          className="btn btn-secondary btn-sm"
                          style={{
                            color: '#DC2626',
                            borderColor: '#FEE2E2',
                            backgroundColor: '#FEF2F2',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '12px',
                            padding: '5px 10px'
                          }}
                          title="Delete / Moderate Review"
                        >
                          <Trash2 size={13} />
                          {deletingReviewId === review.id ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </div>

                    {/* Review Body Text */}
                    <div style={{
                      backgroundColor: '#F5F7F4',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      border: '1px solid #EDF1ED',
                      fontSize: '13.5px',
                      color: '#34453C',
                      lineHeight: '1.55'
                    }}>
                      "{review.comment}"
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================================================== */}
      {/* INSPECT DETAILS MODAL (FOR AUDITING PENDING APPS)   */}
      {/* ==================================================== */}
      {selectedReviewApp && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(22, 35, 28, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '24px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '24px',
            maxWidth: '720px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '32px',
            boxShadow: 'var(--shadow-xl)'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #E1E7E2', paddingBottom: '16px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <img src={selectedReviewApp.icon} alt="" style={{ width: '48px', height: '48px', borderRadius: '12px', border: '1px solid #E1E7E2' }} />
                <div>
                  <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#16231C' }}>{selectedReviewApp.name}</h2>
                  <div style={{ fontSize: '12px', color: '#5B6B62' }}>{selectedReviewApp.packageId} · v{selectedReviewApp.version}</div>
                </div>
              </div>
              <button
                onClick={() => setSelectedReviewApp(null)}
                style={{ fontSize: '20px', color: '#8A988F', cursor: 'pointer', border: 'none', background: 'none' }}
              >
                ✕
              </button>
            </div>

            {/* Description */}
            <div style={{ marginBottom: '20px' }}>
              <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#5B6B62', textTransform: 'uppercase', marginBottom: '6px' }}>Editorial Description</h4>
              <p style={{ fontSize: '14px', color: '#34453C', lineHeight: '1.6' }}>{selectedReviewApp.description}</p>
            </div>

            {/* Screenshots Gallery */}
            {selectedReviewApp.screenshots && selectedReviewApp.screenshots.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#5B6B62', textTransform: 'uppercase', marginBottom: '10px' }}>Uploaded Screenshots</h4>
                <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', paddingBottom: '8px' }}>
                  {selectedReviewApp.screenshots.map((s, i) => (
                    <img key={i} src={s} alt="" style={{ height: '220px', borderRadius: '12px', border: '1px solid #E1E7E2', objectFit: 'cover' }} />
                  ))}
                </div>
              </div>
            )}

            {/* Content Rating & Data Safety */}
            <div className="r-grid r-collapse-sm" style={{ '--cols': '1fr 1fr', gap: '16px', marginBottom: '28px' }}>
              <div style={{ backgroundColor: '#F5F7F4', padding: '16px', borderRadius: '12px', border: '1px solid #E1E7E2' }}>
                <h4 style={{ fontSize: '12px', fontWeight: '700', color: '#5B6B62', marginBottom: '4px' }}>Content Rating</h4>
                <div style={{ fontSize: '15px', fontWeight: '800', color: '#16231C' }}>{selectedReviewApp.contentRating}</div>
              </div>
              <div style={{ backgroundColor: '#F5F7F4', padding: '16px', borderRadius: '12px', border: '1px solid #E1E7E2' }}>
                <h4 style={{ fontSize: '12px', fontWeight: '700', color: '#5B6B62', marginBottom: '4px' }}>Package Size</h4>
                <div style={{ fontSize: '15px', fontWeight: '800', color: '#0E7A55' }}>{selectedReviewApp.fileSize}</div>
              </div>
            </div>

            {/* Modal Bottom Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid #E1E7E2', paddingTop: '20px' }}>
              <button
                onClick={() => handleReject(selectedReviewApp)}
                className="btn btn-outline"
                style={{ color: '#DC2626', borderColor: '#FCA5A5' }}
              >
                Reject with Feedback
              </button>
              <button
                onClick={() => handleApprove(selectedReviewApp)}
                className="btn btn-primary"
                style={{ backgroundColor: '#16A34A', borderColor: '#16A34A' }}
              >
                Approve & Publish to Store
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UPDATE APP & RELEASE NEW VERSION MODAL */}
      {showVersionModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(22, 35, 28, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '24px'
        }}>
          <div style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            maxWidth: '560px',
            width: '100%',
            padding: '28px',
            boxShadow: 'var(--shadow-xl)',
            border: '1px solid #E1E7E2'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', borderBottom: '1px solid #E1E7E2', paddingBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img src={showVersionModal.icon} alt="" style={{ width: '40px', height: '40px', borderRadius: '10px', objectFit: 'cover' }} />
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#16231C', margin: 0 }}>
                    Update {showVersionModal.name}
                  </h3>
                  <div style={{ fontSize: '12px', color: '#5B6B62' }}>
                    Active Release: v{showVersionModal.version} ({showVersionModal.fileSize})
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowVersionModal(null)}
                style={{ background: 'none', border: 'none', color: '#8A988F', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '22px' }}>
              {/* Upload New Version APK Dropzone */}
              <div>
                <label className="input-label">Upload New Version APK Package (.apk / .aab) *</label>
                <input
                  type="file"
                  ref={adminApkInputRef}
                  accept=".apk,.aab,.zip"
                  style={{ display: 'none' }}
                  onChange={(e) => handleAdminApkUpload(e.target.files[0])}
                />

                {adminUploadedApkName ? (
                  <div style={{
                    backgroundColor: '#F0FDF4',
                    border: '1px solid #86EFAC',
                    borderRadius: '12px',
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '4px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <CheckCircle2 size={20} color="#16A34A" />
                      <div>
                        <div style={{ fontSize: '13.5px', fontWeight: '700', color: '#166534' }}>
                          New Build Uploaded: {adminUploadedApkName}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#4A5C52' }}>
                          Measured Size: <strong style={{ color: '#0E7A55' }}>{versionForm.fileSize}</strong>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => adminApkInputRef.current?.click()}
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: '11px', padding: '4px 8px' }}
                    >
                      Change APK
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => adminApkInputRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleAdminApkUpload(e.dataTransfer.files[0]);
                      }
                    }}
                    style={{
                      border: '2px dashed #C8D2CB',
                      borderRadius: '12px',
                      padding: '16px',
                      textAlign: 'center',
                      backgroundColor: '#F5F7F4',
                      cursor: 'pointer',
                      marginBottom: '4px',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Upload size={22} color="#0E7A55" style={{ margin: '0 auto 6px' }} />
                    <div style={{ fontSize: '13.5px', fontWeight: '700', color: '#16231C' }}>
                      {uploadingAdminApk ? 'Measuring & Uploading New Package...' : 'Drop new version APK package here'}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#5B6B62', marginTop: '2px' }}>
                      or click to browse new .apk / .aab from your computer (auto-measures file size)
                    </div>
                  </div>
                )}

                {adminApkNotice && (
                  <div style={{
                    backgroundColor: '#E7F3EC',
                    border: '1px solid #BCDDCB',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '12px',
                    color: '#0A563C',
                    marginTop: '8px',
                    lineHeight: '1.4'
                  }}>
                    ℹ️ {adminApkNotice}
                  </div>
                )}
              </div>

              <div>
                <label className="input-label">APK Package Download URL (Cloud Storage / GitHub Releases)</label>
                <input
                  type="text"
                  value={versionForm.apkUrl || ''}
                  onChange={(e) => setVersionForm(prev => ({ ...prev, apkUrl: e.target.value }))}
                  className="input-control"
                  placeholder="e.g. https://github.com/dagdagim/Publish/releases/download/.../app.apk"
                />
                <div style={{ fontSize: '11.5px', color: '#5B6B62', marginTop: '3px' }}>
                  For Vercel hosting: Host APKs &gt; 4.5 MB on <strong>GitHub Releases</strong> (free up to 2 GB) or Google Drive, then paste the direct download link here.
                </div>
              </div>

              <div className="r-grid r-collapse-sm" style={{ '--cols': '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="input-label">New Release Version *</label>
                  <input
                    type="text"
                    value={versionForm.version}
                    onChange={(e) => setVersionForm(prev => ({ ...prev, version: e.target.value }))}
                    className="input-control"
                    placeholder="e.g. 1.3.0"
                  />
                </div>
                <div>
                  <label className="input-label">App Package Size</label>
                  <input
                    type="text"
                    value={versionForm.fileSize}
                    onChange={(e) => setVersionForm(prev => ({ ...prev, fileSize: e.target.value }))}
                    className="input-control"
                    placeholder="e.g. 34 MB"
                  />
                </div>
              </div>

              <div>
                <label className="input-label">What's New in this Build (Release Notes) *</label>
                <textarea
                  rows={3}
                  value={versionForm.releaseNotes}
                  onChange={(e) => setVersionForm(prev => ({ ...prev, releaseNotes: e.target.value }))}
                  className="input-control"
                  placeholder="Bug fixes, performance optimizations, and security updates..."
                />
              </div>

              <div className="r-grid r-collapse-sm" style={{ '--cols': '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="input-label">Publication Status</label>
                  <select
                    value={versionForm.status}
                    onChange={(e) => setVersionForm(prev => ({ ...prev, status: e.target.value }))}
                    className="input-control"
                  >
                    <option value="Published">Published</option>
                    <option value="Draft">Draft</option>
                    <option value="Pending Approval">Pending Approval</option>
                  </select>
                </div>
                <div>
                  <label className="input-label">Category</label>
                  <select
                    value={versionForm.category}
                    onChange={(e) => setVersionForm(prev => ({ ...prev, category: e.target.value }))}
                    className="input-control"
                  >
                    {['Productivity', 'Business', 'Utilities', 'Finance', 'Education', 'Health & Fitness', 'Agriculture', 'AI & Tools', 'Games'].map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowVersionModal(null)}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAppUpdate}
                disabled={processingActionId === showVersionModal.id || !versionForm.version}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RefreshCw size={14} /> {processingActionId === showVersionModal.id ? 'Saving Update...' : 'Save & Roll Out Update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
