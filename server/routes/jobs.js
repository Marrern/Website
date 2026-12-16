const express = require('express');
const router = express.Router();

const API_URL = 'https://daily-international-job-postings.p.rapidapi.com/api/v2/jobs/search';
const API_HOST = 'daily-international-job-postings.p.rapidapi.com';
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

function safeUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeJob(job) {
  const structured = job.jsonLD || {};
  const applyUrl = safeUrl(structured.sameAs) || safeUrl(structured.url) || null;
  const sourceUrl = safeUrl(structured.url) || applyUrl;
  const description = typeof structured.description === 'string'
    ? structured.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    : '';

  return {
    id: structured.identifier || [job.company, job.title, job.dateCreated].filter(Boolean).join('-'),
    title: job.title || structured.title || 'Untitled vacancy',
    company: job.company || structured.hiringOrganization?.name || 'Company not specified',
    location: job.city || structured.jobLocation?.name || structured.jobLocation?.address?.addressLocality || 'Malta',
    employmentType: structured.employmentType || (Array.isArray(job.workType) ? job.workType.join(', ') : job.workType) || '',
    workplace: Array.isArray(job.workPlace) ? job.workPlace.join(', ') : (job.workPlace || ''),
    datePosted: structured.datePosted || job.dateCreated || null,
    description,
    applyUrl,
    sourceUrl,
    source: job.portal || job.source || 'JobDataFeeds',
  };
}

router.get('/', async (req, res) => {
  const apiKey = process.env.TECHMAP_RAPIDAPI_KEY;
  if (!apiKey) {
    return res.status(503).json({
      message: 'The Malta jobs feed is not configured yet.',
      code: 'JOBS_FEED_NOT_CONFIGURED',
    });
  }

  const page = Math.min(100, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const search = String(req.query.search || '').trim().slice(0, 100);
  const cacheKey = `${page}:${search.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.data);
  }

  try {
    const params = new URLSearchParams({
      countryCode: 'mt',
      isActive: 'true',
      isDuplicate: 'false',
      sort: 'newest',
      page: String(page),
    });
    if (search) params.set('title', search);

    const response = await fetch(`${API_URL}?${params.toString()}`, {
      headers: {
        'X-RapidAPI-Key': apiKey,
        'X-RapidAPI-Host': API_HOST,
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const providerError = await response.json().catch(() => ({}));
      console.error('Techmap jobs API error:', response.status, providerError.message || 'Unknown error');
      return res.status(response.status === 429 ? 503 : 502).json({
        message: 'Job listings are temporarily unavailable. Please try again shortly.',
        code: 'JOBS_PROVIDER_ERROR',
      });
    }

    const payload = await response.json();
    const jobs = (Array.isArray(payload.result) ? payload.result : [])
      .map(normalizeJob)
      .filter((job) => job.title && job.applyUrl);

    const data = {
      jobs,
      total: Number(payload.totalCount) || jobs.length,
      page,
      pageSize: Number(payload.pageSize) || 10,
      pages: Math.max(1, Math.ceil((Number(payload.totalCount) || jobs.length) / (Number(payload.pageSize) || 10))),
      attribution: 'Job data provided by Techmap',
    };

    cache.set(cacheKey, { data, expiresAt: Date.now() + CACHE_TTL_MS });
    return res.json(data);
  } catch (error) {
    console.error('Failed to retrieve Malta job listings:', error.message);
    return res.status(502).json({
      message: 'Job listings are temporarily unavailable. Please try again shortly.',
      code: 'JOBS_PROVIDER_ERROR',
    });
  }
});

module.exports = router;
