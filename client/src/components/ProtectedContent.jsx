import { Link } from 'react-router-dom';
import { Lock, ArrowRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const ProtectedContent = ({ message }) => {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-6">
        <Lock size={32} className="text-gray-500" />
      </div>
      <h2 className="text-xl font-semibold text-gray-900 mb-2">{t('protected.title')}</h2>
      <p className="text-gray-600 mb-8 max-w-sm">{message || t('protected.default_message')}</p>
      <Link to="/login" className="btn-primary flex items-center gap-2">
        <ArrowRight size={18} />
        {t('protected.login')}
      </Link>
    </div>
  );
};

export default ProtectedContent;