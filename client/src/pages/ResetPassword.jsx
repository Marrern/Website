import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';

const ResetPassword = () => {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password !== confirmPassword) {
      setError(t('passwordReset.password_mismatch'));
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/auth/reset-password', { token, password });
      setMessage(response.data.message || t('passwordReset.success'));
    } catch (requestError) {
      setError(requestError.response?.data?.message || t('passwordReset.reset_failed'));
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
          <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('passwordReset.reset_title')}</h1>
          <p className="text-gray-600">{t('passwordReset.password_help')}</p>
        </div>
        {message ? (
          <div role="status" className="space-y-5">
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</div>
            <Link to="/login" className="btn-primary block w-full py-3 text-center">{t('passwordReset.back_login')}</Link>
          </div>
        ) : !token ? (
          <div role="alert" className="space-y-5">
            <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{t('passwordReset.invalid_link')}</p>
            <Link to="/forgot-password" className="btn-primary block w-full py-3 text-center">{t('passwordReset.forgot_title')}</Link>
          </div>
        ) : (
          <>
            {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-1">{t('passwordReset.new_password')}</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <input id="new-password" type="password" required minLength={6} autoComplete="new-password"
                    className="input pl-10" value={password} onChange={(event) => setPassword(event.target.value)} />
                </div>
              </div>
              <div>
                <label htmlFor="confirm-new-password" className="block text-sm font-medium text-gray-700 mb-1">{t('passwordReset.confirm_password')}</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <input id="confirm-new-password" type="password" required minLength={6} autoComplete="new-password"
                    className="input pl-10" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                </div>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full py-3">
                {loading ? t('passwordReset.updating') : t('passwordReset.update_password')}
              </button>
            </form>
          </>
        )}
        <p className="mt-7 text-center text-sm">
          <Link to="/login" className="text-maltablue font-medium hover:underline">{t('passwordReset.back_login')}</Link>
        </p>
      </div>
    </div>
  );
};

export default ResetPassword;
