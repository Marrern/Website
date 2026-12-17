import { useEffect, useState } from 'react';
import { Briefcase, Building2, CalendarDays, ExternalLink, MapPin, Search } from 'lucide-react';
import api from '../services/api';
import { Link } from 'react-router-dom';

const getExpiryLabel = (expiresAt) => {
  if (!expiresAt) return '';
  const remaining = new Date(expiresAt).getTime() - Date.now();
  const days = Math.max(0, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
  return days === 0 ? 'Expires today' : `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
};

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const JobFeedSection = ({ categorySlug = 'jobs' }) => {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ jobs: [], total: 0, pages: 1, checkedAt: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api.get('/jobs', { params: { page, search: search || undefined, category: categorySlug } })
      .then((response) => {
        if (!cancelled) setData(response.data);
      })
      .catch((requestError) => {
        if (cancelled) return;
        const code = requestError.response?.data?.code;
        setError(code === 'JOBS_FEED_NOT_CONFIGURED'
          ? 'The Malta jobs feed is being connected. Please check back soon.'
          : 'We could not load vacancies right now. Please try again later.');
        setData({ jobs: [], total: 0, pages: 1 });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [page, search, categorySlug]);

  const submitSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <section className="space-y-5" aria-labelledby="malta-jobs-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-suqteal">
            <Briefcase size={17} /> Malta vacancies
          </div>
          <h2 id="malta-jobs-heading" className="text-xl font-bold text-gray-900">Jobs in Malta</h2>
          <p className="mt-1 text-sm text-gray-600">Browse verified vacancies published directly by Maltese employers.</p>
        </div>
        <form onSubmit={submitSearch} className="flex w-full gap-2 sm:max-w-sm">
          <label htmlFor="malta-job-search" className="sr-only">Search job titles</label>
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              id="malta-job-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search job titles"
              className="input w-full pl-9"
            />
          </div>
          <button type="submit" className="rounded-lg bg-suqteal px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Search</button>
        </form>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 4, 5].map((item) => <div key={item} className="h-44 animate-pulse rounded-xl border border-gray-200 bg-gray-100" />)}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-5 py-8 text-center text-sm text-gray-600">{error}</div>
      ) : data.jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-5 py-8 text-center text-sm text-gray-600">No matching Malta vacancies found. Try a different search.</div>
      ) : (
        <>
          <p className="text-sm text-gray-500">{data.total.toLocaleString()} matching vacancies</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.jobs.map((job) => (
              <article key={job.id} className="flex h-full flex-col rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition hover:border-emerald-200 hover:shadow-md">
                <Link to={`/jobs/${encodeURIComponent(job.id)}`} className="group flex-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-suqteal focus-visible:ring-offset-2" aria-label={`View details for ${job.title} at ${job.company}`}>
                  <h3 className="text-lg font-semibold leading-snug text-gray-900 group-hover:text-suqteal">{job.title}</h3>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-gray-600">
                    <span className="inline-flex items-center gap-1.5"><Building2 size={15} />{job.company}</span>
                    <span className="inline-flex items-center gap-1.5"><MapPin size={15} />{job.location}</span>
                  </div>
                  {(job.employmentType || job.workplace || job.datePosted) && (
                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
                      {job.employmentType && <span className="rounded-full bg-gray-100 px-2.5 py-1">{job.employmentType}</span>}
                      {job.workplace && <span className="rounded-full bg-gray-100 px-2.5 py-1">{job.workplace}</span>}
                      {job.datePosted && <span className="inline-flex items-center gap-1 px-1 py-1"><CalendarDays size={13} />Posted {formatDate(job.datePosted)}</span>}
                      {job.closingDate && <span className="inline-flex items-center gap-1 px-1 py-1"><CalendarDays size={13} />Closes {formatDate(job.closingDate)}</span>}
                      {job.isImported && job.expiresAt && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800"><CalendarDays size={13} />{getExpiryLabel(job.expiresAt)}</span>}
                    </div>
                  )}
                  {job.description && <p className="mt-4 line-clamp-4 whitespace-pre-line text-sm leading-6 text-gray-600">{job.description}</p>}
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-suqteal">View full job details <span aria-hidden="true">→</span></span>
                </Link>
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-gray-100 pt-4">
                  <span className="text-xs text-gray-400">Employer: {job.source}</span>
                  <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-suqteal px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800">
                    Apply now <ExternalLink size={15} />
                  </a>
                </div>
              </article>
            ))}
          </div>
          {data.pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >Previous</button>
              <span className="text-sm text-gray-600">Page {page} of {data.pages}</span>
              <button
                type="button"
                disabled={page >= data.pages}
                onClick={() => setPage((current) => current + 1)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >Next</button>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-gray-400">Listings are collected from employers’ official career pages. Always check the employer page for the latest details and closing dates. Applications are handled directly by the employer.</p>
    </section>
  );
};

export default JobFeedSection;
