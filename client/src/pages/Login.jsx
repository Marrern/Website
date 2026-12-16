import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Mail, Lock } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import GoogleSignInButton from '../components/GoogleSignInButton';

const OAUTH_ERROR_KEYS = {
  google_not_configured: 'auth.google_not_configured',
  google_cancelled: 'auth.google_cancelled',
  google_state_invalid: 'auth.google_failed',
  google_email_unverified: 'auth.google_email_unverified',
  google_account_mismatch: 'auth.google_account_mismatch',
  account_suspended: 'login.account_suspended',
  google_failed: 'auth.google_failed',
};

const Login = () => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login } = useAuth();
  const oauthError = searchParams.get('oauthError');

  useEffect(() => {
    if (!oauthError) return;
    const key = OAUTH_ERROR_KEYS[oauthError] || 'auth.google_failed';
    setError(t(key));
  }, [oauthError, t]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post('/auth/login', formData);
      login(res.data.token, res.data.user);
      navigate('/');
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_NOT_VERIFIED') {
        navigate('/verify-email', {
          state: { email: formData.email, message: err.response.data.message },
        });
        return;
      }
      setError(err.response?.data?.code === 'ACCOUNT_SUSPENDED'
        ? t('login.account_suspended')
        : err.response?.data?.message || t('login.failed'));
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center bg-warmwhite px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8">
        <div className="text-center mb-8">
          <Link to="/" className="flex items-center justify-center gap-2 text-xl font-bold text-maltablue mb-4">
            <span className="bg-maltagold rounded-lg p-2 flex items-center justify-center">
              <span className="text-maltablue font-black">S</span>
            </span>
            <span>Suq</span>
          </Link>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">{t('login.welcome')}</h2>
          <p className="text-gray-600">{t('login.subtitle')}</p>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-gray-700 mb-1">{t('login.email')}</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="login-email"
                name="email"
                type="email"
                required
                className="input pl-10"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
              />
            </div>
          </div>
          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">{t('login.password')}</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="login-password"
                name="password"
                type="password"
                required
                className="input pl-10"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
              />
            </div>
          </div>
          <div className="-mt-2 text-right">
            <Link to="/forgot-password" className="text-sm font-medium text-maltablue hover:underline">{t('login.forgot_password')}</Link>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3"
          >
            {loading ? t('login.signing_in') : t('login.sign_in')}
          </button>
        </form>

        <div className="mt-5">
          <GoogleSignInButton onError={setError} />
        </div>

        <p className="mt-8 text-center text-sm text-gray-600">
          {t('login.no_account')}{' '}
          <Link to="/register" className="text-maltablue font-medium hover:underline">
            {t('login.join_free')}
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;