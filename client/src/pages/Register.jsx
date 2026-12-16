import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { Mail, Lock, Phone, MapPin } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import GoogleSignInButton from '../components/GoogleSignInButton';

const Register = () => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    name: '', email: '', password: '', confirmPassword: '', phone: '', location: ''
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData.password !== formData.confirmPassword) {
      setError(t('register.password_mismatch'));
      return;
    }
    setLoading(true);
    try {
      const { confirmPassword, ...registrationData } = formData;
      const res = await api.post('/auth/register', registrationData);
      navigate('/verify-email', {
        state: {
          email: res.data.email,
          message: res.data.message,
        },
      });
    } catch (err) {
      const response = err.response?.data;
      if (response?.accountCreated) {
        navigate('/verify-email', {
          state: { email: response.email, error: response.message },
        });
        setLoading(false);
        return;
      }
      setError(response?.message || response?.errors?.[0]?.msg || t('register.failed'));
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
          <h2 className="text-2xl font-bold text-gray-900 mb-2">{t('register.title')}</h2>
          <p className="text-gray-600">{t('register.subtitle')}</p>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="register-name" className="block text-sm font-medium text-gray-700 mb-1">{t('register.name')}</label>
            <input
              id="register-name"
              name="name"
              type="text"
              required
              className="input"
              value={formData.name}
              onChange={handleChange}
              placeholder="John Borg"
            />
          </div>
          <div>
            <label htmlFor="register-email" className="block text-sm font-medium text-gray-700 mb-1">{t('register.email')}</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="register-email"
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
            <label htmlFor="register-password" className="block text-sm font-medium text-gray-700 mb-1">{t('register.password')}</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="register-password"
                name="password"
                type="password"
                required
                minLength={6}
                className="input pl-10"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1">{t('register.password_help')}</p>
          </div>
          <div>
            <label htmlFor="register-confirm-password" className="block text-sm font-medium text-gray-700 mb-1">{t('register.confirm_password')}</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="register-confirm-password"
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                className="input pl-10"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="••••••••"
              />
            </div>
          </div>
          <div>
            <label htmlFor="register-phone" className="block text-sm font-medium text-gray-700 mb-1">{t('register.phone')}</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="register-phone"
                name="phone"
                type="tel"
                className="input pl-10"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+356 7xxx xxxx"
              />
            </div>
          </div>
          <div>
            <label htmlFor="register-location" className="block text-sm font-medium text-gray-700 mb-1">{t('register.location')}</label>
            <div className="relative">
              <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                id="register-location"
                name="location"
                type="text"
                className="input pl-10"
                value={formData.location}
                onChange={handleChange}
                placeholder="Sliema, Malta"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-3"
          >
            {loading ? t('register.creating') : t('register.create')}
          </button>
        </form>

        <div className="mt-5">
          <GoogleSignInButton onError={setError} />
        </div>

        <p className="mt-8 text-center text-sm text-gray-600">
          {t('register.have_account')}{' '}
          <Link to="/login" className="text-maltablue font-medium hover:underline">
            {t('register.sign_in')}
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Register;