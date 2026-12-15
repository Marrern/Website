import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const FOOTER_CATEGORIES = [
  ['property', 'Property'],
  ['cars-vehicles', 'Cars & Vehicles'],
  ['electronics', 'Electronics'],
  ['home-garden', 'Home & Garden'],
  ['fashion', 'Fashion'],
  ['jobs', 'Jobs'],
];
const COMMUNITY_CATEGORIES = [
  ['services', 'Services'],
  ['hobbies-sports', 'Hobbies & Sports'],
];

const Footer = () => {
  const { t, categoryName } = useLanguage();

  return (
    <footer className="mt-auto bg-suqteal text-emerald-50">
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          <div>
            <div className="mb-4 flex items-center gap-2 text-xl font-bold text-white">
              <span className="flex items-center justify-center rounded-xl bg-suqgold p-2">
                <span className="font-black text-suqteal">S</span>
              </span>
              <span>Suq</span>
            </div>
            <p className="max-w-xs text-sm text-emerald-50/80">{t('footer.about')}</p>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-4">{t('footer.browse')}</h4>
            <ul className="space-y-2 text-sm">
              {FOOTER_CATEGORIES.map(([slug, name]) => (
                <li key={slug}><Link to={`/category/${slug}`} className="hover:text-white">{categoryName(slug, name)}</Link></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-4">{t('footer.community')}</h4>
            <ul className="space-y-2 text-sm">
              {COMMUNITY_CATEGORIES.map(([slug, name]) => (
                <li key={slug}><Link to={`/category/${slug}`} className="hover:text-white">{categoryName(slug, name)}</Link></li>
              ))}
              <li><Link to="/my-listings" className="hover:text-white">{t('nav.my_listings')}</Link></li>
              <li><Link to="/messages" className="hover:text-white">{t('nav.messages')}</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-white font-semibold mb-4">{t('footer.selling')}</h4>
            <p className="mb-4 max-w-xs text-sm">{t('footer.selling_text')}</p>
            <Link to="/create-listing" className="inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-suqgold">
              {t('footer.post_ad')} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <div className="border-t border-white/15 pt-8 text-xs text-emerald-50/65">
          <p className="text-center">© {new Date().getFullYear()} Suq Malta. {t('footer.rights')}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;