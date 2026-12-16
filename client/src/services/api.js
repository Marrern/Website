import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const getCache = new Map();
const pendingGets = new Map();
const GET_CACHE_TTL = 60 * 1000;

// Reuse short-lived public GET responses and coalesce concurrent requests.
// This is intended for shared, slow-changing navigation data such as categories.
api.getCached = (url, config = {}, ttl = GET_CACHE_TTL) => {
  const paramsKey = JSON.stringify(config.params || {});
  const key = `${url}::${paramsKey}`;
  const cached = getCache.get(key);

  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.response);
  }

  if (pendingGets.has(key)) {
    return pendingGets.get(key);
  }

  const request = api.get(url, config)
    .then((response) => {
      getCache.set(key, { response, expiresAt: Date.now() + ttl });
      return response;
    })
    .finally(() => {
      pendingGets.delete(key);
    });

  pendingGets.set(key, request);
  return request;
};

api.clearGetCache = (url) => {
  if (!url) {
    getCache.clear();
    return;
  }
  for (const key of getCache.keys()) {
    if (key.startsWith(`${url}::`)) getCache.delete(key);
  }
};

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
