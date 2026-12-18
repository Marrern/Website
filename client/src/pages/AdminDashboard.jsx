import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Check, MessageCircle, RotateCcw, Search, ShieldCheck, Trash2, UserRoundX } from 'lucide-react';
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
  const [listings, setListings] = useState([]);
  const [users, setUsers] = useState([]);
  const [overview, setOverview] = useState({ pendingReports: 0, activeListings: 0, suspendedUsers: 0 });
  const [listingStatus, setListingStatus] = useState('active');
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
        ? api.get('/admin/audit-log')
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

  const moderateListing = async (listing) => {
    if (reason.trim().length < 3) {
      toast.error(t('admin.reason_required'));
      return;
    }
    const status = listing.status === 'removed' ? 'active' : 'removed';
    try {
      await api.patch(`/admin/listings/${encodeURIComponent(listing.id)}`, { status, reason: reason.trim() });
      setListings((current) => current.filter((item) => item.id !== listing.id));
      setReason('');
      toast.success(t('admin.moderation_saved'));
      refresh();
    } catch (error) {
      toast.error(error.response?.data?.message || t('admin.moderation_failed'));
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

      {(tab === 'listings' || tab === 'users') && (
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
        <div>
          <label htmlFor="admin-listing-status" className="mb-1 block text-sm font-medium text-gray-700">{t('admin.listing_status')}</label>
          <select
            id="admin-listing-status"
            className="input"
            value={listingStatus}
            onChange={(event) => setListingStatus(event.target.value)}
          >
            <option value="active">{t('admin.active')}</option>
            <option value="removed">{t('admin.removed')}</option>
            <option value="sold">{t('admin.sold')}</option>
            <option value="unavailable">{t('admin.unavailable')}</option>
            <option value="expired">{t('admin.expired')}</option>
          </select>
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
        auditEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">{t('admin.no_audit')}</div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {auditEntries.map((entry) => {
              let details = null;
              try {
                details = entry.details ? JSON.parse(entry.details) : null;
              } catch (e) {
                details = null;
              }
              const changes = details?.changes;
              return (
                <article key={entry.id} className="border-b border-gray-100 p-4 last:border-b-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900">{entry.summary}</p>
                      <p className="mt-1 text-sm text-gray-600">
                        {entry.actor_name || t('admin.system_actor')}
                        {entry.actor_email ? ` · ${entry.actor_email}` : ''}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {entry.target_type ? `${entry.target_type}${entry.target_id ? ` · ${entry.target_id}` : ''}` : t('admin.no_target')}
                        {' · '}{entry.action}
                      </p>
                      {changes && Object.keys(changes).length > 0 && (
                        <div className="mt-3 ml-2 border-l-2 border-suqteal/30 pl-3">
                          <p className="text-xs font-medium text-suqteal mb-1">Changes:</p>
                          <ul className="space-y-1">
                            {Object.entries(changes).map(([field, change]) => (
                              <li key={field} className="text-xs text-gray-600">
                                <span className="font-mono text-suqteal">{field}</span>:
                                {' '}
                                {change.from !== null && change.from !== undefined ? (
                                  <>
                                    <span className="line-through text-red-600">{String(change.from)}</span>
                                    {' → '}
                                    <span className="text-emerald-600">{String(change.to)}</span>
                                  </>
                                ) : (
                                  <span className="text-emerald-600">{String(change.to)}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    <time className="text-xs text-gray-500 whitespace-nowrap">{formatDate(new Date(entry.created_at))}</time>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : tab === 'listings' ? (
        listings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-gray-500">{t('admin.no_listings')}</div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {listings.map((listing) => (
              <article key={listing.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 p-4 last:border-b-0">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{listing.title}</p>
                  <p className="mt-1 text-sm text-gray-500">
                    {listing.seller_name} · {listing.seller_email} · {t(`admin.${listing.status}`)}
                  </p>
                  {listing.seller_suspended ? <span className="text-xs font-semibold text-red-700">{t('admin.seller_suspended')}</span> : null}
                </div>
                {['active', 'removed'].includes(listing.status) && (
                  <button
                    type="button"
                    onClick={() => moderateListing(listing)}
                    disabled={reason.trim().length < 3}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      listing.status === 'removed'
                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:bg-emerald-100 disabled:text-emerald-300'
                        : 'bg-red-50 text-red-700 hover:bg-red-100 disabled:bg-red-100 disabled:text-red-300'
                    }`}
                  >
                    {listing.status === 'removed'
                      ? <><RotateCcw size={15} className="mr-1 inline" /> {t('admin.restore_listing')}</>
                      : <><Trash2 size={15} className="mr-1 inline" /> {t('admin.remove_listing')}</>}
                  </button>
                )}
              </article>
            ))}
          </div>
        )
      ) : users.length === 0 ? (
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
    </div>
  );
};

export default AdminDashboard;
