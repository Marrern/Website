import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Check, CheckCircle2, ChevronDown, Clock3, MessageCircle, RotateCcw, Search, ShieldAlert, ShieldCheck, Trash2, UserRoundX } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';

const TABS = ['reports', 'audit', 'listings', 'users'];

const isTrustedSeller = (value) => (
  value === true || value === 1
  || ['1', 'true', 't', 'yes'].includes(String(value ?? '').toLowerCase())
);

const AdminDashboard = () => {
  const { t, formatDate } = useLanguage();
  const { user: currentUser, updateUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const [tab, setTab] = useState(() => TABS.includes(queryTab) ? queryTab : 'reports');
  const [reportStatus, setReportStatus] = useState('pending');
  const [reports, setReports] = useState([]);
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditSeverity, setAuditSeverity] = useState('all');
  const [auditCategory, setAuditCategory] = useState('all');
  const [auditPeriod, setAuditPeriod] = useState('7');
  const [auditSearch, setAuditSearch] = useState('');
  const [expandedAuditId, setExpandedAuditId] = useState(null);
  const [auditReviewNotes, setAuditReviewNotes] = useState({});
  const [savingAuditReview, setSavingAuditReview] = useState(null);
  const [auditQueueView, setAuditQueueView] = useState('queue');
  const [listings, setListings] = useState([]);
  const [users, setUsers] = useState([]);
  const [overview, setOverview] = useState({ pendingReports: 0, activeListings: 0, suspendedUsers: 0, totalListings: 0, removedListings: 0, reviewListings: 0 });
  const [listingStatus, setListingStatus] = useState('active');
  const [selectedListing, setSelectedListing] = useState(null);
  const [listingDetails, setListingDetails] = useState(null);
  const [listingDetailsLoading, setListingDetailsLoading] = useState(false);
  const [moderationTarget, setModerationTarget] = useState(null);
  const [moderationReason, setModerationReason] = useState('');
  const [savingListingAction, setSavingListingAction] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);

  useEffect(() => {
    if (TABS.includes(queryTab) && queryTab !== tab) setTab(queryTab);
  }, [queryTab, tab]);

  useEffect(() => {
    api.get('/admin/overview')
      .then((response) => setOverview(response.data))
      .catch((error) => {
        console.error('Failed to load moderation overview', error);
        toast.error(t('admin.load_failed'));
      });
  }, [refreshVersion, t]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    const request = tab === 'reports'
      ? api.get('/admin/reports', { params: { status: reportStatus } })
      : tab === 'audit'
        ? api.get('/admin/audit-log', { params: { limit: 200, _ts: Date.now() }, headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } })
      : tab === 'listings'
        ? api.get('/admin/listings', { params: { status: listingStatus, search } })
        : api.get('/admin/users', { params: { search } });

    request
      .then((response) => {
        if (!active) return;
        if (tab === 'reports') setReports(response.data.reports || []);
        if (tab === 'audit') setAuditEntries(response.data.entries || []);
        if (tab === 'listings') setListings(response.data.listings || []);
        if (tab === 'users') {
          setUsers((response.data.users || []).map((user) => ({
            ...user,
            trusted_seller: isTrustedSeller(user.trusted_seller),
          })));
        }
      })
      .catch((error) => {
        if (!active) return;
        console.error(`Failed to load moderation ${tab}`, error);
        setLoadError(true);
        toast.error(error.response?.data?.message || t('admin.load_failed'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [tab, reportStatus, search, listingStatus, refreshVersion, t]);

  const selectTab = (nextTab) => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const actOnReport = async (report, action) => {
    try {
      const endpoint = report.report_type === 'auto_listing_risk'
        ? `/admin/listing-risk-flags/${encodeURIComponent(report.id)}`
        : report.report_type === 'listing'
          ? `/admin/reports/${encodeURIComponent(report.id)}`
          : `/admin/moderation-reports/${encodeURIComponent(report.id)}`;
      await api.patch(endpoint, { action, note: reason.trim() });
      setReports((current) => current.filter((item) => item.id !== report.id));
      setReason('');
      toast.success(t('admin.moderation_saved'));
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
    }
  };

  const moderateListing = async () => {
    if (!moderationTarget || moderationReason.trim().length < 3) {
      toast.error(t('admin.reason_required'));
      return;
    }
    const { listing, status } = moderationTarget;
    setSavingListingAction(true);
    try {
      const response = await api.patch(`/admin/listings/${encodeURIComponent(listing.id)}`, { status, reason: moderationReason.trim() });
      setListings((current) => current.map((item) => item.id === listing.id ? { ...item, ...response.data.listing } : item).filter((item) => item.status === listingStatus || listingStatus === 'all'));
      setModerationTarget(null);
      setModerationReason('');
      toast.success(t('admin.moderation_saved'));
      if (selectedListing?.id === listing.id) {
        const details = await api.get(`/admin/listings/${encodeURIComponent(listing.id)}/details`);
        setListingDetails(details.data);
      }
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
    } finally {
      setSavingListingAction(false);
    }
  };

  const openListingDetails = async (listing) => {
    setSelectedListing(listing);
    setListingDetails(null);
    setListingDetailsLoading(true);
    try {
      const response = await api.get(`/admin/listings/${encodeURIComponent(listing.id)}/details`);
      setListingDetails(response.data);
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.load_failed'));
    } finally {
      setListingDetailsLoading(false);
    }
  };

  const moderateUser = async (user) => {
    if (reason.trim().length < 3) {
      toast.error(t('admin.reason_required'));
      return;
    }
    const suspended = !user.is_suspended;
    try {
      await api.patch(`/admin/users/${encodeURIComponent(user.id)}`, { suspended, reason: reason.trim() });
      setUsers((current) => current.map((item) => (
        item.id === user.id
          ? { ...item, is_suspended: suspended, suspension_reason: suspended ? reason.trim() : null }
          : item
      )));
      setReason('');
      toast.success(t('admin.moderation_saved'));
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
    }
  };

  const messageUser = async (target) => {
    try {
      const response = await api.post(`/messages/admin-conversations/${encodeURIComponent(target.id)}`);
      navigate('/messages', { state: { conversation: response.data.conversation } });
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.message_failed'));
    }
  };

  const updateAdminRole = async (target) => {
    if (reason.trim().length < 3) {
      toast.error(t('admin.reason_required'));
      return;
    }
    const isAdmin = !target.is_admin;
    try {
      await api.patch(`/admin/users/${encodeURIComponent(target.id)}/role`, {
        is_admin: isAdmin,
        reason: reason.trim(),
      });
      setUsers((current) => current.map((item) => (
        item.id === target.id ? { ...item, is_admin: isAdmin } : item
      )));
      setReason('');
      toast.success(t('admin.moderation_saved'));
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
    }
  };

  const updateTrustedSeller = async (target) => {
    if (reason.trim().length < 3) {
      toast.error(t('admin.reason_required'));
      return;
    }
    const trusted = !Boolean(target.trusted_seller);
    try {
      const response = await api.patch(`/admin/users/${encodeURIComponent(target.id)}/trusted-seller`, {
        trusted,
        reason: reason.trim(),
      });
      const savedTrustedStatus = response.data?.user?.trusted_seller;
      const nextTrustedStatus = savedTrustedStatus === undefined
        ? trusted
        : isTrustedSeller(savedTrustedStatus);
      setUsers((current) => current.map((item) => (
        item.id === target.id ? { ...item, trusted_seller: nextTrustedStatus } : item
      )));
      if (currentUser?.id === target.id) {
        updateUser({ trusted_seller: nextTrustedStatus });
      }
      setReason('');
      toast.success(t('admin.moderation_saved'));
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
    }
  };


  const updateAuditReview = async (entry, status) => {
    if (!['open', 'in_review', 'resolved'].includes(status) || savingAuditReview) return;
    const notes = String(auditReviewNotes[entry.id] ?? entry.review_notes ?? '').trim();
    setSavingAuditReview(entry.id);
    try {
      const response = await api.patch(
        `/admin/audit-log/${encodeURIComponent(entry.id)}/review`,
        { status, notes },
      );
      const savedReview = response.data?.review;
      if (!savedReview) throw new Error('The review update was not confirmed by the server.');

      setAuditEntries((current) => current.map((item) => (
        item.id === entry.id
          ? { ...item, ...savedReview, review_status: savedReview.review_status || status, review_notes: savedReview.review_notes ?? notes }
          : item
      )));
      setAuditReviewNotes((current) => ({ ...current, [entry.id]: savedReview.review_notes ?? notes }));
      toast.success(t('admin.audit_review_saved'));
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || t('admin.moderation_failed'));
    } finally {
      setSavingAuditReview(null);
    }
  };
  const getAuditSeverity = (entry) => {
    const action = String(entry.action || '').toLowerCase();
    if (/(role_changed|grant_admin|revoke_admin|permission|security|account_takeover)/.test(action)) return 'critical';
    if (/(suspend|remove_listing|delete|ban|revoke_trusted|report_actioned|admin\.user_updated|admin\.listing_status_changed)/.test(action)) return 'high';
    if (/(report|listing\.|profile\.|admin\.|offer\.|sale\.|conversation\.)/.test(action)) return 'medium';
    return 'low';
  };
  const getAuditCategory = (entry) => {
    const action = String(entry.action || '').toLowerCase();
    if (/(security|role_changed|grant_admin|revoke_admin|permission)/.test(action)) return 'security';
    if (/(report|moderation|suspend|remove_listing|restore_listing)/.test(action)) return 'moderation';
    if (entry.target_type === 'user' || action.includes('profile')) return 'users';
    if (entry.target_type === 'listing' || action.includes('listing')) return 'listings';
    return 'marketplace';
  };
  const auditFilteredEntries = auditEntries.filter((entry) => {
    const age = Date.now() - new Date(entry.created_at).getTime();
    const inPeriod = auditPeriod === 'all' || age <= Number(auditPeriod) * 86400000;
    const searchable = [entry.summary, entry.action, entry.actor_name, entry.actor_email, entry.target_id, entry.target_type].filter(Boolean).join(' ').toLowerCase();
    return (auditSeverity === 'all' || getAuditSeverity(entry) === auditSeverity)
      && (auditCategory === 'all' || getAuditCategory(entry) === auditCategory)
      && inPeriod && searchable.includes(auditSearch.trim().toLowerCase());
  });
  const auditQueueEntries = auditFilteredEntries.filter((entry) => entry.review_status !== 'resolved');
  const auditDoneEntries = auditFilteredEntries.filter((entry) => entry.review_status === 'resolved');
  const auditVisibleEntries = auditQueueView === 'done' ? auditDoneEntries : auditQueueEntries;
  const auditRecentEntries = auditEntries.filter((entry) => Date.now() - new Date(entry.created_at).getTime() <= 7 * 86400000);
  const exportAuditCsv = () => {
    const headers = ['Date', 'Severity', 'Category', 'Event', 'Actor', 'Email', 'Action', 'Target type', 'Target ID', 'Review status', 'Review notes'];
    const rows = auditVisibleEntries.map((entry) => [
      entry.created_at, getAuditSeverity(entry), getAuditCategory(entry), entry.summary,
      entry.actor_name, entry.actor_email, entry.action, entry.target_type, entry.target_id,
      entry.review_status || 'open', entry.review_notes || '',
    ]);
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `suq-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };


  const searchUsersOrListings = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/profile" className="text-sm font-medium text-maltablue hover:underline">{t('form.back')}</Link>
          <h1 className="mt-2 flex items-center gap-2 text-3xl font-bold text-gray-900">
            <ShieldCheck className="text-amber-600" /> {t('admin.title')}
          </h1>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-red-50 px-3 py-2">
            <strong className="block text-lg text-red-800">{overview.pendingReports}</strong>
            <span className="text-xs text-red-700">{t('admin.pending_reports')}</span>
          </div>
          <div className="rounded-xl bg-emerald-50 px-3 py-2">
            <strong className="block text-lg text-emerald-800">{overview.activeListings}</strong>
            <span className="text-xs text-emerald-700">{t('admin.active_listings')}</span>
          </div>
          <div className="rounded-xl bg-amber-50 px-3 py-2">
            <strong className="block text-lg text-amber-800">{overview.suspendedUsers}</strong>
            <span className="text-xs text-amber-700">{t('admin.suspended_users')}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-200">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => selectTab(item)}
            className={`border-b-2 px-4 py-3 text-sm font-semibold capitalize ${
              tab === item ? 'border-suqteal text-suqteal' : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            {t(`admin.${item}`)}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <form onSubmit={searchUsersOrListings} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              maxLength={100}
              className="input pl-10"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={t('admin.search_placeholder')}
              aria-label={t('admin.search')}
            />
          </div>
          <button type="submit" className="btn-primary px-4">{t('admin.search')}</button>
        </form>
      )}
      {tab === 'listings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { key: 'all', label: 'All listings', count: overview.totalListings, style: 'bg-slate-50 text-slate-800 border-slate-200' },
              { key: 'active', label: 'Active', count: overview.activeListings, style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
              { key: 'removed', label: 'Removed', count: overview.removedListings, style: 'bg-rose-50 text-rose-800 border-rose-200' },
              { key: 'review', label: 'Under review', count: overview.reviewListings, style: 'bg-amber-50 text-amber-900 border-amber-200' },
            ].map((item) => (
              <button key={item.key} type="button" onClick={() => setListingStatus(item.key)} className={`rounded-xl border p-3 text-left transition ${item.style} ${listingStatus === item.key ? 'ring-2 ring-current ring-offset-1' : ''}`}>
                <span className="block text-xs font-semibold">{item.label}</span>
                <strong className="mt-1 block text-2xl tabular-nums">{item.count}</strong>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ['active', 'Active'], ['removed', 'Removed'], ['sold', 'Sold'],
              ['unavailable', 'Unavailable'], ['expired', 'Expired'], ['all', 'All'],
            ].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setListingStatus(value)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${listingStatus === value ? 'border-suqteal bg-suqteal text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {tab === 'reports' && (
        <div>
          <label htmlFor="admin-report-status" className="mb-1 block text-sm font-medium text-gray-700">{t('admin.report_status')}</label>
          <select
            id="admin-report-status"
            className="input"
            value={reportStatus}
            onChange={(event) => setReportStatus(event.target.value)}
          >
            {['pending', 'actioned', 'dismissed'].map((status) => (
              <option key={status} value={status}>{t(`admin.${status}`)}</option>
            ))}
          </select>
        </div>
      )}

      {(tab === 'listings' || tab === 'users') && (
        <div>
          <label htmlFor="admin-reason" className="mb-1 block text-sm font-medium text-gray-700">{t('admin.reason')}</label>
          <input
            id="admin-reason"
            type="text"
            maxLength={500}
            className="input"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('admin.reason_placeholder')}
          />
          <p className="mt-1 text-xs text-gray-500">{t('admin.reason_hint')}</p>
        </div>
      )}
      {tab === 'reports' && reportStatus === 'pending' && (
        <div>
          <label htmlFor="admin-report-note" className="mb-1 block text-sm font-medium text-gray-700">{t('admin.report_note')}</label>
          <input
            id="admin-report-note"
            type="text"
            maxLength={500}
            className="input"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('admin.report_note_placeholder')}
          />
        </div>
      )}

      {loading ? (
        <PageCardSkeleton count={4} />
      ) : loadError ? (<ErrorState title="Moderation data unavailable" description={t('admin.load_failed')} onRetry={refresh} />) : tab === 'reports' ? (
        reports.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">
            <Check className="mx-auto mb-2 text-emerald-600" /> {t('admin.no_reports')}
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <article key={report.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {report.report_type === 'listing' || report.report_type === 'auto_listing_risk' ? (
                      <Link to={`/listings/${report.listing_id}`} className="font-bold text-maltablue hover:underline">
                        {report.listing_title || t('admin.missing_listing')}
                      </Link>
                    ) : report.report_type === 'profile' ? (
                      <Link to={`/users/${report.target_user_id}`} className="font-bold text-maltablue hover:underline">
                        Reported profile: {report.target_user_name || t('admin.unknown_user')}
                      </Link>
                    ) : (
                      <div>
                        <p className="font-bold text-gray-900">Reported chat message</p>
                        {report.listing_title && <p className="text-xs text-gray-500">Listing: {report.listing_title}</p>}
                        <blockquote className="mt-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{report.message_content || 'Message no longer available'}</blockquote>
                        <p className="mt-1 text-sm text-gray-600">From: {report.target_user_name || t('admin.unknown_user')}</p>
                      </div>
                    )}
                    <p className="mt-1 text-sm text-gray-600">{t('report.reported_by', { name: report.reporter_name })}</p>
                    <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-amber-800">
                      <AlertTriangle size={15} /> {report.report_type === 'auto_listing_risk'
                        ? (report.risk_type === 'duplicate' ? 'Automatically detected possible duplicate' : 'Automatically detected suspicious content')
                        : report.report_type === 'listing' ? t(`report.${report.reason}`) : t(`report.reason_${report.reason}`)}
                    </p>
                    {report.report_type === 'auto_listing_risk' && <p className="mt-1 text-xs font-semibold text-amber-700">Risk score: {report.risk_score}/100</p>}
                    {report.details && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{typeof report.details === 'string' ? report.details : JSON.stringify(report.details, null, 2)}</p>}
                    <p className="mt-2 text-xs text-gray-500">{formatDate(new Date(report.created_at))}</p>
                    {report.status !== 'pending' && (
                      <div className="mt-2 space-y-1 text-sm text-gray-600">
                        <p>{t('admin.status')}: {t(`admin.${report.status}`)}</p>
                        <p>{t('admin.moderator')}: {report.moderator_name || t('admin.unknown_user')}</p>
                        {report.moderator_note && <p>{t('admin.report_note')}: {report.moderator_note}</p>}
                        <p>{t('admin.resolved')}: {formatDate(new Date(report.updated_at))}</p>
                      </div>
                    )}
                  </div>
                  {(report.report_type === 'listing' || report.report_type === 'auto_listing_risk') && <p className="text-sm text-gray-600">{t('admin.seller')}: {report.seller_name || t('admin.unknown_user')}</p>}
                </div>
                {reportStatus === 'pending' && <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-4">
                  <button type="button" onClick={() => actOnReport(report, 'dismiss')} className="btn-secondary px-3 py-2 text-sm">
                    <Check size={15} className="mr-1 inline" /> {t('admin.dismiss_report')}
                  </button>
                  {report.report_type === 'listing' || report.report_type === 'auto_listing_risk' ? (
                    <>
                      <button type="button" onClick={() => actOnReport(report, 'remove_listing')} className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100">
                        <Trash2 size={15} className="mr-1 inline" /> {t('admin.remove_listing')}
                      </button>
                      <button type="button" onClick={() => actOnReport(report, 'suspend_seller')} className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100">
                        <UserRoundX size={15} className="mr-1 inline" /> {t('admin.suspend_seller')}
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => actOnReport(report, 'suspend_user')} className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100">
                      <UserRoundX size={15} className="mr-1 inline" /> {t('admin.suspend_reported_user')}
                    </button>
                  )}
                </div>}
              </article>
            ))}
          </div>
        )
      ) : tab === 'audit' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {['critical', 'high', 'total', 'unreviewed'].map((level) => {
              const count = level === 'total'
                ? auditRecentEntries.length
                : level === 'unreviewed'
                  ? auditRecentEntries.filter((entry) => getAuditSeverity(entry) === 'critical' && entry.review_status !== 'resolved').length
                  : auditRecentEntries.filter((entry) => getAuditSeverity(entry) === level).length;
              const styles = { critical: 'border-red-100 bg-red-50 text-red-800', high: 'border-amber-100 bg-amber-50 text-amber-900', total: 'border-gray-200 bg-gray-50 text-gray-800', unreviewed: 'border-red-200 bg-white text-red-800' };
              const label = level === 'total' ? t('admin.audit_total') : level === 'unreviewed' ? t('admin.audit_unreviewed') : t(`admin.audit_${level}`);
              return <button key={level} type="button" disabled={level === 'total' || level === 'unreviewed'} onClick={() => setAuditSeverity(auditSeverity === level ? 'all' : level)} className={`rounded-xl border p-3 text-left transition ${styles[level]} ${auditSeverity === level ? 'ring-2 ring-offset-1 ring-current' : ''}`}><span className="block text-xs font-bold uppercase">{label}</span><strong className="mt-1 block text-2xl">{count}</strong><span className="text-xs">{t('admin.audit_last_7_days')}</span></button>;
            })}
          </div>
          <div className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-3 sm:grid-cols-4">
            <input className="input sm:col-span-1" value={auditSearch} onChange={(event) => setAuditSearch(event.target.value)} placeholder={t('admin.audit_search')} />
            <select className="input" value={auditSeverity} onChange={(event) => setAuditSeverity(event.target.value)}><option value="all">{t('admin.audit_all_severities')}</option>{['critical','high','medium','low'].map((level) => <option key={level} value={level}>{t(`admin.audit_${level}`)}</option>)}</select>
            <select className="input" value={auditCategory} onChange={(event) => setAuditCategory(event.target.value)}><option value="all">{t('admin.audit_all_categories')}</option>{['security','moderation','users','listings','marketplace'].map((category) => <option key={category} value={category}>{t(`admin.audit_${category}`)}</option>)}</select>
            <select className="input" value={auditPeriod} onChange={(event) => setAuditPeriod(event.target.value)}><option value="1">{t('admin.audit_today')}</option><option value="7">{t('admin.audit_7_days')}</option><option value="30">{t('admin.audit_30_days')}</option><option value="all">{t('admin.audit_all_time')}</option></select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-gray-500">{t('admin.audit_showing', { count: auditVisibleEntries.length })}</p><button type="button" onClick={exportAuditCsv} disabled={auditVisibleEntries.length === 0} className="btn-secondary px-3 py-2 text-sm disabled:opacity-50">{t('admin.audit_export_csv')}</button></div>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1">
            <button type="button" onClick={() => setAuditQueueView('queue')} aria-pressed={auditQueueView === 'queue'} className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${auditQueueView === 'queue' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>Review queue <span className="ml-1 rounded-full bg-gray-200 px-2 py-0.5 text-xs">{auditQueueEntries.length}</span></button>
            <button type="button" onClick={() => setAuditQueueView('done')} aria-pressed={auditQueueView === 'done'} className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${auditQueueView === 'done' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>Done reviews <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{auditDoneEntries.length}</span></button>
          </div>
          {auditVisibleEntries.length === 0 ? <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">{auditQueueView === 'done' ? 'No completed reviews yet.' : (auditEntries.length ? t('admin.audit_no_matches') : t('admin.no_audit'))}</div> :
            <div className="space-y-3">
              {auditVisibleEntries.map((entry) => {
                let details = null; try { details = entry.details ? JSON.parse(entry.details) : null; } catch { details = null; }
                const level = getAuditSeverity(entry); const category = getAuditCategory(entry); const expanded = expandedAuditId === entry.id;
                const card = { critical: 'border-l-red-600 bg-red-50/40', high: 'border-l-amber-500 bg-amber-50/30', medium: 'border-l-blue-500 bg-white', low: 'border-l-gray-300 bg-white' };
                const badge = { critical: 'bg-red-100 text-red-800', high: 'bg-amber-100 text-amber-900', medium: 'bg-blue-100 text-blue-800', low: 'bg-gray-100 text-gray-700' };
                return <article key={entry.id} className={`overflow-hidden rounded-2xl border border-gray-200 border-l-4 shadow-sm ${card[level]}`}>
                  <button type="button" onClick={() => setExpandedAuditId(expanded ? null : entry.id)} className="flex w-full flex-col gap-3 p-4 text-left sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${badge[level]}`}>{t(`admin.audit_${level}`)}</span><span className="text-xs text-gray-500">{t(`admin.audit_${category}`)}</span>{level === 'critical' && <span className={`inline-flex items-center gap-1 text-xs font-semibold ${entry.review_status === 'resolved' ? 'text-emerald-700' : 'text-red-700'}`}>{entry.review_status === 'resolved' ? <CheckCircle2 size={13}/> : <ShieldAlert size={13}/ >}{entry.review_status === 'resolved' ? t('admin.audit_reviewed') : t('admin.audit_needs_review')}</span>}</div><time className="whitespace-nowrap text-xs text-gray-500">{formatDate(new Date(entry.created_at))}</time></div>
                    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold leading-snug text-gray-900">{entry.summary}</p><p className="mt-1 text-sm text-gray-600">{entry.actor_name || t('admin.system_actor')}{entry.actor_email ? ` · ${entry.actor_email}` : ''}</p><p className="mt-1 break-all text-xs text-gray-500">{entry.target_type ? `${entry.target_type} · ${String(entry.target_id || '').slice(0, 12)}${entry.target_id ? '…' : ''}` : t('admin.no_target')}</p></div><ChevronDown size={18} className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}/></div>
                  </button>
                  {expanded && <div className="space-y-3 border-t border-gray-200 bg-white p-4 sm:p-5"><div className="grid gap-3 text-sm sm:grid-cols-2"><div><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_event_type')}</p><p className="break-all font-mono text-xs">{entry.action}</p></div><div><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_target_id')}</p><p className="break-all font-mono text-xs">{entry.target_id || '—'}</p></div><div><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_actor')}</p><p>{entry.actor_name || t('admin.system_actor')} · {entry.actor_email || '—'}</p></div><div><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_timestamp')}</p><p>{new Date(entry.created_at).toLocaleString()}</p></div>{details?.requestContext?.ip && <div><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_ip_address')}</p><p className="break-all font-mono text-xs">{details.requestContext.ip}</p></div>}{details?.requestContext?.userAgent && <div className="sm:col-span-2"><p className="text-xs font-semibold uppercase text-gray-500">{t('admin.audit_device')}</p><p className="break-words text-xs">{details.requestContext.userAgent}</p></div>}</div>
                    {details?.changes && <div className="rounded-xl bg-gray-50 p-3"><p className="mb-2 text-sm font-semibold">{t('admin.audit_changes')}</p>{Object.entries(details.changes).map(([field, change]) => <p key={field} className="mb-1 break-words text-xs"><strong className="font-mono">{field}</strong>: {change.from == null ? '' : `${String(change.from)} → `}<span className="font-semibold text-emerald-700">{String(change.to)}</span></p>)}</div>}
                    {entry.details_redacted && <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">{t('admin.audit_large_details_omitted')}</p>}
                    {details?.requestBody && <div><p className="mb-1 text-sm font-semibold">{t('admin.audit_event_details')}</p><pre className="max-h-64 overflow-auto rounded-xl bg-gray-950 p-3 text-xs text-gray-100">{JSON.stringify(details.requestBody, null, 2)}</pre></div>}
                    <div className="rounded-xl border border-gray-200 p-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-gray-900">{t('admin.audit_review_workflow')}</p>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${entry.review_status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : entry.review_status === 'in_review' ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-700'}`}>{entry.review_status === 'resolved' ? t('admin.audit_reviewed') : entry.review_status === 'in_review' ? t('admin.audit_in_review') : t('admin.audit_unreviewed_status')}</span>
                      </div>
                      {entry.reviewed_by_name && <p className="mb-2 text-xs text-gray-500">{t('admin.audit_reviewed_by')}: {entry.reviewed_by_name}{entry.reviewed_at ? ` · ${formatDate(new Date(entry.reviewed_at))}` : ''}</p>}
                      <textarea rows={3} maxLength={2000} className="input min-h-20" value={auditReviewNotes[entry.id] ?? entry.review_notes ?? ''} onChange={(event) => setAuditReviewNotes((current) => ({ ...current, [entry.id]: event.target.value }))} placeholder={t('admin.audit_notes_placeholder')} />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" disabled={savingAuditReview !== null} onClick={() => updateAuditReview(entry, 'in_review')} className="btn-secondary px-3 py-2 text-sm disabled:opacity-50"><Clock3 size={14} className="mr-1 inline" />{t('admin.audit_mark_reviewing')}</button>
                        <button type="button" disabled={savingAuditReview !== null} onClick={() => updateAuditReview(entry, 'resolved')} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 size={14} className="mr-1 inline" />{t('admin.audit_resolve')}</button>
                        {entry.review_status !== 'open' && <button type="button" disabled={savingAuditReview !== null} onClick={() => updateAuditReview(entry, 'open')} className="btn-secondary px-3 py-2 text-sm disabled:opacity-50">{t('admin.audit_reopen')}</button>}
                      </div>
                    </div>
                  </div>}
                </article>;
              })}
            </div>
          }
        </div>
      ) : tab === 'listings' ?
        listings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">
            <Search className="mx-auto mb-2 text-gray-400" />{t('admin.no_listings')}
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {listings.map((listing) => {
              const image = Array.isArray(listing.images) ? listing.images[0] : null;
              const imageUrl = typeof image === 'string' ? image : image?.url || image?.src || null;
              const statusStyle = {
                active: 'bg-emerald-100 text-emerald-800',
                removed: 'bg-rose-100 text-rose-800',
                sold: 'bg-blue-100 text-blue-800',
                unavailable: 'bg-gray-100 text-gray-700',
                expired: 'bg-amber-100 text-amber-900',
              }[listing.status] || 'bg-gray-100 text-gray-700';
              return (
                <article key={listing.id} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                  <button type="button" onClick={() => openListingDetails(listing)} className="flex w-full items-start gap-3 p-4 text-left hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-suqteal">
                    {imageUrl ? <img src={imageUrl} alt="" className="h-24 w-24 shrink-0 rounded-xl bg-gray-100 object-cover" loading="lazy" /> : <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-400"><ShieldCheck size={25}/></div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-gray-900">{listing.title}</p>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusStyle}`}>{t(`admin.${listing.status}`)}</span>
                      </div>
                      <p className="mt-1 text-lg font-bold text-gray-900">{listing.price == null ? '—' : new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(Number(listing.price))}</p>
                      <p className="text-sm text-gray-500">{listing.category_name || 'Uncategorised'} · {listing.location || 'Malta'}</p>
                      <p className="mt-1 break-words text-xs text-gray-500">{listing.seller_name} · {listing.seller_email}</p>
                    </div>
                  </button>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-3">
                    <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                      <span className="inline-flex items-center gap-1"><Search size={13}/>{Number(listing.views || 0)} views</span>
                      <span>{formatDate(new Date(listing.created_at))}</span>
                      {listing.seller_verified ? <span className="font-semibold text-emerald-700">Trusted seller</span> : null}
                      {listing.seller_suspended ? <span className="font-semibold text-rose-700">Seller suspended</span> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => openListingDetails(listing)} className="btn-secondary px-3 py-2 text-xs font-semibold">Investigate</button>
                      {['active', 'removed'].includes(listing.status) && (
                        <button type="button" onClick={() => { setModerationTarget({ listing, status: listing.status === 'removed' ? 'active' : 'removed' }); setModerationReason(''); }} className={`rounded-lg px-3 py-2 text-xs font-semibold ${listing.status === 'removed' ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'}`}>
                          {listing.status === 'removed' ? <><RotateCcw size={14} className="mr-1 inline"/>Restore</> : <><Trash2 size={14} className="mr-1 inline"/>Remove</>}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      : users.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">{t('admin.no_users')}</div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {users.map((user) => (
            <article key={user.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 p-4 last:border-b-0">
              <Link
                to={`/users/${user.id}`}
                className="min-w-0 flex-1 rounded-lg outline-none transition-colors hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-emerald-600"
                aria-label={`View ${user.name}'s profile`}
              >
                <p className="truncate font-semibold text-gray-900 hover:text-emerald-800">{user.name}</p>
                <p className="mt-1 text-sm text-gray-500">{user.email}</p>
                {isTrustedSeller(user.trusted_seller) && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><BadgeCheck size={13} /> Trusted Seller</span>}
                {user.is_owner ? (
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-purple-700"><ShieldCheck size={13} /> {t('admin.owner')}</span>
                ) : user.is_admin ? (
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><ShieldCheck size={13} /> {t('admin.administrator')}</span>
                ) : user.is_suspended ? (
                  <p className="mt-1 text-xs text-red-700">{t('admin.suspended')}: {user.suspension_reason}</p>
                ) : null}
              </Link>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => updateTrustedSeller(user)}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold ${
                    isTrustedSeller(user.trusted_seller) ? 'bg-gray-100 text-gray-700 hover:bg-gray-200' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <BadgeCheck size={15} />
                  {isTrustedSeller(user.trusted_seller) ? 'Remove Trusted Seller' : 'Make Trusted Seller'}
                </button>
                {currentUser?.is_owner && !user.is_owner && user.id !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => updateAdminRole(user)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <ShieldCheck size={15} />
                    {user.is_admin ? 'Remove Admin' : 'Make Admin'}
                  </button>
                )}
                {!user.is_admin && !user.is_owner && (
                  <>
                    <button
                      type="button"
                      onClick={() => messageUser(user)}
                      className="inline-flex items-center gap-1 rounded-lg bg-maltablue/10 px-3 py-2 text-sm font-semibold text-maltablue transition-colors hover:bg-maltablue/15"
                    >
                      <MessageCircle size={15} />
                      {t('admin.message_user')}
                    </button>
                    <button
                      type="button"
                      onClick={() => moderateUser(user)}
                      disabled={reason.trim().length < 3}
                      className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                        user.is_suspended
                          ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:bg-emerald-100 disabled:text-emerald-300'
                          : 'bg-red-50 text-red-700 hover:bg-red-100 disabled:bg-red-100 disabled:text-red-300'
                      }`}
                    >
                      {user.is_suspended ? <RotateCcw size={15} /> : <UserRoundX size={15} />}
                      {user.is_suspended ? t('admin.restore_user') : t('admin.suspend_user')}
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {moderationTarget && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-gray-950/50 p-0 sm:items-center sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingListingAction) setModerationTarget(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="listing-moderation-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <h2 id="listing-moderation-title" className="text-xl font-bold text-gray-900">{moderationTarget.status === 'removed' ? 'Remove listing' : 'Restore listing'}</h2>
            <p className="mt-1 text-sm text-gray-600">{moderationTarget.listing.title}</p>
            <label htmlFor="listing-moderation-reason" className="mt-4 mb-1 block text-sm font-semibold text-gray-700">Reason for this action</label>
            <textarea id="listing-moderation-reason" rows={3} maxLength={500} autoFocus value={moderationReason} onChange={(event) => setModerationReason(event.target.value)} className="input" placeholder="Explain why this moderation action is necessary (minimum 3 characters)." />
            <p className="mt-1 text-xs text-gray-500">{moderationReason.trim().length}/500 characters · Minimum 3 required</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" disabled={savingListingAction} onClick={() => setModerationTarget(null)} className="btn-secondary px-4 py-2">Cancel</button>
              <button type="button" disabled={savingListingAction || moderationReason.trim().length < 3} onClick={moderateListing} className="btn-primary px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50">{savingListingAction ? 'Saving…' : 'Confirm action'}</button>
            </div>
          </section>
        </div>
      )}
      {selectedListing && (
        <div className="fixed inset-0 z-[75] flex justify-end bg-gray-950/50" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setSelectedListing(null); setListingDetails(null); } }}>
          <section role="dialog" aria-modal="true" aria-labelledby="listing-detail-title" className="flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 border-b border-gray-200 p-4 sm:p-5">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Listing investigation</p><h2 id="listing-detail-title" className="mt-1 text-xl font-bold text-gray-900">{listingDetails?.listing?.title || selectedListing.title}</h2></div>
              <button type="button" onClick={() => { setSelectedListing(null); setListingDetails(null); }} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Close details">✕</button>
            </header>
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
              {listingDetailsLoading ? <PageCardSkeleton count={3}/> : listingDetails ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(listingDetails.listing.images || []).map((image, index) => {
                      const src = typeof image === 'string' ? image : image?.url || image?.src;
                      return src ? <img key={src + index} src={src} alt={`${listingDetails.listing.title} photo ${index + 1}`} className="aspect-square w-full rounded-xl bg-gray-100 object-cover"/> : null;
                    })}
                  </div>
                  <div className="rounded-xl border border-gray-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold text-gray-900">Listing information</h3><p className="mt-1 text-2xl font-bold">{listingDetails.listing.price == null ? 'Price not set' : new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' }).format(Number(listingDetails.listing.price))}</p></div><span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-semibold">{listingDetails.listing.status}</span></div>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{listingDetails.listing.description || 'No description provided.'}</p>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><span className="text-gray-500">Category</span><p className="font-medium">{listingDetails.listing.category_name || '—'}</p></div><div><span className="text-gray-500">Location</span><p className="font-medium">{listingDetails.listing.location || '—'}</p></div><div><span className="text-gray-500">Views</span><p className="font-medium">{listingDetails.listing.views || 0}</p></div><div><span className="text-gray-500">Published</span><p className="font-medium">{formatDate(new Date(listingDetails.listing.created_at))}</p></div></div>
                  </div>
                  <div className="rounded-xl border border-gray-200 p-4">
                    <h3 className="font-semibold text-gray-900">Seller</h3>
                    <div className="mt-3 flex items-center gap-3">{listingDetails.listing.seller_avatar ? <img src={listingDetails.listing.seller_avatar} alt="" className="h-11 w-11 rounded-full object-cover"/> : <div className="h-11 w-11 rounded-full bg-gray-100"/>}<div className="min-w-0 flex-1"><p className="font-semibold">{listingDetails.listing.seller_name}</p><p className="break-all text-sm text-gray-500">{listingDetails.listing.seller_email}</p><p className="text-xs text-gray-500">{listingDetails.listing.seller_verified ? 'Trusted seller' : 'Not trusted seller'}{listingDetails.listing.seller_suspended ? ' · Account suspended' : ''}</p></div><Link to={`/users/${listingDetails.listing.seller_id}`} onClick={() => setSelectedListing(null)} className="text-sm font-semibold text-suqteal hover:underline">View seller</Link></div>
                  </div>
                  <div className="rounded-xl border border-gray-200 p-4">
                    <h3 className="font-semibold text-gray-900">Reports ({listingDetails.reports?.length || 0})</h3>
                    {listingDetails.reports?.length ? <div className="mt-3 space-y-3">{listingDetails.reports.map((item) => <div key={item.id} className="border-t border-gray-100 pt-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{item.reason}</strong><span className="text-xs text-gray-500">{item.status} · {formatDate(new Date(item.created_at))}</span></div><p className="mt-1 text-gray-600">{item.details || 'No additional details'}</p><p className="mt-1 text-xs text-gray-500">Reported by {item.reporter_name || 'Unknown'}{item.moderator_name ? ` · Reviewed by ${item.moderator_name}` : ''}</p>{item.moderator_note && <p className="mt-1 text-xs text-gray-600">Moderator note: {item.moderator_note}</p>}</div>)}</div> : <p className="mt-2 text-sm text-gray-500">No reports for this listing.</p>}
                  </div>
                  <div className="rounded-xl border border-gray-200 p-4">
                    <h3 className="font-semibold text-gray-900">Moderation history ({listingDetails.moderationHistory?.length || 0})</h3>
                    {listingDetails.moderationHistory?.length ? <div className="mt-3 space-y-3">{listingDetails.moderationHistory.map((item) => <div key={item.id} className="border-t border-gray-100 pt-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{item.action.replace(/_/g, ' ')}</strong><span className="text-xs text-gray-500">{formatDate(new Date(item.created_at))}</span></div><p className="mt-1 text-gray-600">{item.reason || 'No reason recorded'}</p><p className="text-xs text-gray-500">{item.admin_name || 'Unknown moderator'}{item.admin_email ? ` · ${item.admin_email}` : ''}</p></div>)}</div> : <p className="mt-2 text-sm text-gray-500">No previous moderation actions.</p>}
                  </div>
                </>
              ) : <p className="text-sm text-gray-500">Unable to load listing details.</p>}
            </div>
            <footer className="flex flex-wrap justify-end gap-2 border-t border-gray-200 p-4">
              <Link to={`/listings/${selectedListing.id}`} onClick={() => setSelectedListing(null)} className="btn-secondary px-3 py-2 text-sm">Open public listing</Link>
              {['active', 'removed'].includes((listingDetails?.listing || selectedListing).status) && <button type="button" onClick={() => { const target = listingDetails?.listing || selectedListing; setModerationTarget({ listing: target, status: target.status === 'removed' ? 'active' : 'removed' }); setModerationReason(''); }} className="btn-primary px-3 py-2 text-sm">{(listingDetails?.listing || selectedListing).status === 'removed' ? 'Restore listing' : 'Remove listing'}</button>}
            </footer>
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
