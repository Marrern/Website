import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle, Mail } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const VerifyEmail = () => {
  const { t } = useLanguage();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const lastVerifiedToken = useRef(null);
  const [email, setEmail] = useState(location.state?.email || '');
  const [status, setStatus] = useState(token ? 'checking' : 'pending');
  const [message, setMessage] = useState(location.state?.message || '');
  const [error, setError] = useState(location.state?.error || '');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!token || lastVerifiedToken.current === token) return;
    lastVerifiedToken.current = token;
    setStatus('checking');
    setError('');
    setMessage('');
    api.post('/auth/verify-email', { token })
      .then((response) => {
        setMessage(response.data.message);
        setStatus('verified');
      })
      .catch((requestError) => {
        setError(requestError.response?.data?.message || t('verify.invalid'));
        setStatus('invalid');
      });
  }, [token]);

  const resendVerification = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const response = await api.post('/auth/resend-verification', { email });
      setMessage(response.data.message);
      setStatus('pending');
    } catch (requestError) {
      setError(requestError.response?.data?.message || t('verify.send_failed'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center bg-warmwhite px-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg">
        <div className="mb-5 flex justify-center">
          {status === 'verified'
            ? <CheckCircle size={42} className="text-green-600" />
            : <Mail size={42} className="text-maltablue" />}
        </div>
        <h1 className="mb-2 text-2xl font-bold text-gray-900">
          {status === 'verified' ? t('verify.verified') : t('verify.title')}
        </h1>
        <p className="mb-6 text-sm text-gray-600">
          {status === 'checking'
            ? t('verify.checking')
            : status === 'verified'
              ? t('verify.ready')
              : t('verify.activate')}
        </p>

        {message && (
          <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {status === 'verified' ? (
          <Link to="/login" className="btn-primary w-full">
            {t('verify.continue')}
          </Link>
        ) : status !== 'checking' ? (
          <form onSubmit={resendVerification} className="space-y-3 text-left">
            <label htmlFor="verification-email" className="block text-sm font-medium text-gray-700">
              {t('verify.email')}
            </label>
            <input
              id="verification-email"
              type="email"
              required
              autoComplete="email"
              className="input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <button type="submit" disabled={sending} className="btn-primary w-full">
              {sending ? t('verify.sending') : t('verify.resend')}
            </button>
          </form>
        ) : null}
      </section>
    </div>
  );
};

export default VerifyEmail;
