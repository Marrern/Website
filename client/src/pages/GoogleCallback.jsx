import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const GoogleCallback = () => {
  const { t } = useLanguage();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code');
  const exchangeStartedForCode = useRef(null);

  useEffect(() => {
    if (!code) {
      navigate('/login?oauthError=google_failed', { replace: true });
      return;
    }
    if (exchangeStartedForCode.current === code) return;
    exchangeStartedForCode.current = code;

    api.post('/auth/google/exchange', { code })
      .then((response) => {
        login(response.data.token, response.data.user);
        navigate('/', { replace: true });
      })
      .catch((error) => {
        const errorCode = error.response?.data?.code === 'ACCOUNT_SUSPENDED'
          ? 'account_suspended'
          : 'google_failed';
        navigate(`/login?oauthError=${errorCode}`, { replace: true });
      });
  }, [code, login, navigate]);

  return (
    <div className="flex min-h-[calc(100vh-160px)] items-center justify-center bg-warmwhite px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg">
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-b-2 border-maltablue" />
        <p className="text-sm font-medium text-gray-700">{t('auth.google_signing_in')}</p>
      </div>
    </div>
  );
};

export default GoogleCallback;
