import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Briefcase, Building2, CalendarDays, Clock3, ExternalLink, GraduationCap, Languages, MapPin, Euro } from 'lucide-react';
import api from '../services/api';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';

const formatDate = (value) => {
  if (!value) return 'Not specified by employer';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not specified by employer' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
};
const missing = (value) => value === undefined || value === null || value === '' ? 'Not specified by employer' : value;
const getExpiryLabel = (expiresAt) => {
  if (!expiresAt) return '';
  const remaining = new Date(expiresAt).getTime() - Date.now();
  const days = Math.max(0, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
  return days === 0 ? 'Expires today' : `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
};

const JobDetail = () => {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.get(`/jobs/${encodeURIComponent(id)}`)
      .then(({ data }) => { if (!cancelled) setJob(data.job); })
      .catch((requestError) => { if (!cancelled) setError(requestError.response?.status === 404 ? 'This vacancy is no longer available.' : 'We could not load this vacancy. Please try again.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  if (loading) return <div className="mx-auto max-w-4xl py-4"><PageCardSkeleton count={3} /></div>;
  if (!job) return <div className="mx-auto max-w-3xl py-12"><ErrorState title="Vacancy unavailable" description={error || 'This vacancy could not be found.'} onRetry={() => window.location.reload()} /><div className="mt-4 text-center"><Link to="/category/jobs" className="inline-flex items-center gap-2 text-suqteal hover:underline"><ArrowLeft size={17} /> Back to jobs</Link></div></div>;

  const details = [
    { label: 'Salary / pay', value: job.salary ? job.salary : 'Not disclosed by employer', icon: Euro },
    { label: 'Employment type', value: missing(job.employmentType), icon: Briefcase },
    { label: 'Work arrangement', value: missing(job.workplace), icon: Building2 },
    { label: 'Working hours', value: missing(job.workingHours), icon: Clock3 },
    { label: 'Experience', value: missing(job.experience), icon: Briefcase },
    { label: 'Education', value: missing(job.education), icon: GraduationCap },
    { label: 'Languages', value: missing(job.languages), icon: Languages },
    { label: 'Location', value: missing(job.location), icon: MapPin },
    { label: 'Date posted', value: formatDate(job.datePosted), icon: CalendarDays },
    { label: 'Application deadline', value: formatDate(job.closingDate), icon: CalendarDays },
    ...(job.isImported && job.expiresAt ? [{ label: 'SUQ listing expiry', value: getExpiryLabel(job.expiresAt), icon: CalendarDays }] : []),
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/category/jobs" className="inline-flex items-center gap-2 text-sm font-medium text-maltablue hover:underline"><ArrowLeft size={17} /> Back to job listings</Link>
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"><Briefcase size={14} /> External vacancy</span>
            <h1 className="mt-4 text-2xl font-bold leading-tight text-gray-900 sm:text-3xl">{job.title}</h1>
            <p className="mt-3 flex items-center gap-2 text-base font-medium text-gray-700"><Building2 size={18} /> {job.company}</p>
            <p className="mt-2 flex items-center gap-2 text-sm text-gray-500"><MapPin size={16} /> {missing(job.location)}</p>
          </div>
          <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-suqteal px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800">Go to employer website <ExternalLink size={16} /></a>
        </div>
        <div className="mt-7 border-t border-gray-100 pt-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Job details</h2>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {details.map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500"><Icon size={14} /> {label}</dt>
                <dd className="mt-2 text-sm font-semibold text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-7 border-t border-gray-100 pt-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">Description</h2>
          <p className="whitespace-pre-line text-sm leading-7 text-gray-700">{missing(job.description)}</p>
        </div>
        <div className="mt-7 border-t border-gray-100 pt-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">About the employer</h2>
          <p className="text-sm text-gray-700">{job.company}</p>
          <p className="mt-1 text-xs text-gray-500">Vacancy source: {missing(job.source)}</p>
          {job.sourceUrl && <a href={job.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-suqteal hover:underline">View employer careers page <ExternalLink size={14} /></a>}
        </div>
        <div className="mt-7 rounded-xl bg-emerald-50 p-5">
          <p className="text-sm leading-6 text-emerald-900">Some vacancy information may not be published by the employer. Where details are missing, SUQ displays that they have not been specified. Please confirm the latest requirements, pay and application deadline with the employer before applying.</p>
          <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-suqteal px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800">Apply on employer website <ExternalLink size={16} /></a>
        </div>
      </section>
    </div>
  );
};

export default JobDetail;
