import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { ChevronRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { CategoryGridSkeleton } from '../components/LoadingSkeletons';

const Categories = () => {
  const { t, categoryName, categoryDescription } = useLanguage();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getCached('/categories')
      .then((response) => setCategories(response.data.categories || []))
      .catch(() => setCategories([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="container mx-auto space-y-8 px-4 py-12">
          <header className="mb-12 space-y-3 text-center">
            <div className="mx-auto h-8 w-56 animate-pulse rounded-lg bg-gray-200" />
            <div className="mx-auto h-4 w-4/5 max-w-xl animate-pulse rounded bg-gray-200" />
          </header>
          <div className="space-y-8">
            {[1, 2, 3].map((item) => (
              <section key={item} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
                <div className="space-y-3 border-b border-gray-200 bg-gray-50 px-6 py-5">
                  <div className="h-6 w-2/5 animate-pulse rounded bg-gray-200" />
                  <div className="h-4 w-3/5 animate-pulse rounded bg-gray-200" />
                </div>
                <div className="p-6"><CategoryGridSkeleton count={4} /></div>
              </section>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-12">
        <header className="mb-12 text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">{t('categories.title')}</h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">{t('categories.subtitle')}</p>
        </header>

        <div className="space-y-8">
          {categories.map((category) => (
            <section key={category.id} className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">
              <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
                <h2 className="flex items-center gap-3 text-xl font-bold text-gray-900">
                  <span className="text-2xl">{category.icon}</span>
                  <Link to={`/category/${category.slug}`} className="hover:text-suqteal transition-colors">
                    {categoryName(category.slug, category.name)}
                  </Link>
                  <span className="ml-auto text-sm text-gray-500">{category.listing_count} {t('categories.listings')}</span>
                </h2>
                <p className="mt-1 text-gray-600">{categoryDescription(category.slug, category.description)}</p>
              </div>

              {(category.subcategories || []).length > 0 && (
                <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {(category.subcategories || []).map((subcategory) => (
                    <Link
                      key={subcategory.id}
                      to={`/category/${subcategory.slug}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-4 transition-all hover:border-suqteal hover:bg-emerald-50 hover:shadow-md"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 text-xl">
                          {subcategory.icon || '📦'}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 truncate">
                            {categoryName(subcategory.slug, subcategory.name)}
                          </p>
                          <p className="text-sm text-gray-500 truncate">
                            {subcategory.listing_count} {t('categories.listings')}
                          </p>
                        </div>
                      </div>
                      <ChevronRight size={20} className="text-gray-400" />
                    </Link>
                  ))}
                </div>
              )}

              {(category.subcategories || []).length === 0 && (
                <div className="px-6 py-6 text-center">
                  <Link
                    to={`/category/${category.slug}`}
                    className="inline-flex items-center gap-2 text-suqteal font-medium hover:underline"
                  >
                    {t('categories.view_all')} <ChevronRight size={16} />
                  </Link>
                </div>
              )}
            </section>
          ))}

          {categories.length === 0 && (
            <div className="text-center py-16">
              <p className="text-gray-500">{t('categories.empty')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Categories;