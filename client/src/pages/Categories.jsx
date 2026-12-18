import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { ChevronRight, ChevronDown } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { Helmet } from 'react-helmet-async';
import { CategoryGridSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';

const Categories = () => {
  const { t, categoryName, categoryDescription } = useLanguage();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [expandedCategories, setExpandedCategories] = useState({});

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    api.getCached('/categories')
      .then((response) => setCategories(response.data.categories || []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [retryVersion]);

  if (loadError) return <div className="mx-auto max-w-2xl py-10"><ErrorState title="Categories unavailable" description="We could not load marketplace categories. Please try again." onRetry={() => setRetryVersion((value) => value + 1)} /></div>;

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
    <>
      <Helmet>
        <title>Browse Marketplace Categories in Malta | SUQ Malta</title>
        <meta name="description" content="Explore property, vehicles, electronics, pets and accessories, jobs, home and garden, fashion and local services across Malta and Gozo." />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://suq-demo.onrender.com/categories" />
      </Helmet>
      <div className="min-h-screen bg-gray-50">
      <div className="container mx-auto px-4 py-12">
        <header className="mb-12 text-center">
          <h1 className="text-3xl font-bold text-gray-900 mb-4">{t('categories.title')}</h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">{t('categories.subtitle')}</p>
        </header>

        {categories.some((category) => Number(category.listing_count) > 0) && (
          <section className="mb-8 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5">
            <h2 className="text-lg font-bold text-gray-900">{t('categories.popular_title')}</h2>
            <p className="mt-1 text-sm text-gray-600">{t('categories.popular_hint')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {categories.filter((category) => Number(category.listing_count) > 0)
                .sort((a, b) => Number(b.listing_count) - Number(a.listing_count)).slice(0, 5)
                .map((category) => (
                  <Link key={category.id} to={`/category/${category.slug}`} className="inline-flex items-center gap-2 rounded-full border border-white bg-white px-4 py-2 text-sm font-semibold text-suqteal shadow-sm hover:border-suqteal">
                    <span>{category.icon}</span>{categoryName(category.slug, category.name)}
                    <span className="text-xs text-gray-500">{category.listing_count}</span>
                  </Link>
                ))}
            </div>
          </section>
        )}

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

              {(category.subcategories || []).length > 0 && (() => {
                const available = category.subcategories.filter((item) => Number(item.listing_count) > 0);
                const empty = category.subcategories.filter((item) => Number(item.listing_count) === 0);
                const expanded = Boolean(expandedCategories[category.id]);
                const hiddenEmpty = Math.max(0, empty.length - Math.max(0, 4 - available.length));
                const visible = expanded ? category.subcategories : [...available, ...empty.slice(0, Math.max(0, 4 - available.length))];
                return (
                  <>
                    <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {visible.map((subcategory) => (
                        <Link key={subcategory.id} to={`/category/${subcategory.slug}`}
                          className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-all hover:border-suqteal hover:bg-emerald-50 hover:shadow-md ${Number(subcategory.listing_count) === 0 ? 'border-dashed border-gray-200 bg-gray-50/70' : 'border-gray-200'}`}>
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xl text-emerald-700">{subcategory.icon || '📦'}</span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-gray-900">{categoryName(subcategory.slug, subcategory.name)}</p>
                              <p className="truncate text-sm text-gray-500">{Number(subcategory.listing_count) > 0 ? `${subcategory.listing_count} ${t('categories.listings')}` : t('categories.be_first_short')}</p>
                            </div>
                          </div>
                          <ChevronRight size={20} className="text-gray-400" />
                        </Link>
                      ))}
                    </div>
                    {hiddenEmpty > 0 && (
                      <button type="button" onClick={() => setExpandedCategories((current) => ({ ...current, [category.id]: !expanded }))}
                        className="mx-6 mb-5 inline-flex items-center gap-2 text-sm font-semibold text-suqteal hover:underline">
                        {expanded ? t('categories.show_less') : t('categories.show_more', { count: hiddenEmpty })}
                        <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
                      </button>
                    )}
                  </>
                );
              })()}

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
    </>
  );
};

export default Categories;