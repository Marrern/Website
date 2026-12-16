import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

const ForgotPassword = () => {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await api.post('/auth/forgot-password', { email });
      setMessage(response.data.message || t('passwordReset.email_sent'));
    } catch (requestError) {
      setError(requestError.response?.data?.message || t('passwordReset.request_failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center bg-warmwhite px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 text-xl font-bold text-maltablue mb-4">
            <span className="bg-maltagold rounded-lg p-2"><span className="font-black">S</span></span>
            <span>Suq</span>
          </Link>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('passwordReset.forgot_title')}</h1>
          <p className="text-gray-600">{t('passwordReset.forgot_subtitle')}</p>
        </div>
        {message && <div role="status" className="mb-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</div>}
        {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-gray-700 mb-1">{t('login.email')}</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input id="reset-email" type="email" required autoComplete="email" className="input pl-10"
                value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? t('passwordReset.sending') : t('passwordReset.send_link')}
          </button>
        </form>
        <p className="mt-7 text-center text-sm">
          <Link to="/login" className="text-maltablue font-medium hover:underline">{t('passwordReset.back_login')}</Link>
        </p>
      </div>
    </div>
  );
};

export default ForgotPassword;
