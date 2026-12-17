import { useLanguage } from '../context/LanguageContext';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, MailCheck, ShoppingBag, Building2, Car, Briefcase, Home, Laptop, Wrench, Dumbbell,
  ShieldCheck, MapPin, Zap, Star, Users, Lock, MessageCircle, CheckCircle,
  TrendingUp, Globe, Smartphone, Layers, Tag, BarChart2, Heart, Clock
} from 'lucide-react';
import { useEffect, useState } from 'react';

// Floating animation keyframes injected via style
const floatStyles = `
  @keyframes float-gentle {
    0%, 100% { transform: translateY(0px) rotate(0deg); }
    25% { transform: translateY(-4px) rotate(1deg); }
    50% { transform: translateY(0px) rotate(0deg); }
    75% { transform: translateY(3px) rotate(-1deg); }
  }
  @keyframes float-slow {
    0%, 100% { transform: translateY(0px) translateX(0px); }
    33% { transform: translateY(-3px) translateX(2px); }
    66% { transform: translateY(2px) translateX(-1px); }
  }
  @keyframes pulse-glow {
    0%, 100% { box-shadow: 0 0 0 0 rgba(59, 130, 246, 0.4); }
    50% { box-shadow: 0 0 20px 5px rgba(59, 130, 246, 0.2); }
  }
  @keyframes fade-in-up {
    from { opacity: 0; transform: translateY(20px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .animate-float-gentle { animation: float-gentle 6s ease-in-out infinite; }
  .animate-float-slow { animation: float-slow 8s ease-in-out infinite; }
  .animate-pulse-glow { animation: pulse-glow 3s ease-in-out infinite; }
  .animate-fade-in-up { animation: fade-in-up 0.6s ease-out forwards; }
`;

const About = () => {
  const { t, language } = useLanguage();
  const tr = (english, maltese) => language === 'mt' ? maltese : english;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Inject floating styles
    const styleSheet = document.createElement('style');
    styleSheet.textContent = floatStyles;
    document.head.appendChild(styleSheet);
    return () => document.head.removeChild(styleSheet);
  }, []);

  const pageTitle = 'About Suq | Malta\'s Trusted Classifieds Marketplace';
  const pageDescription = 'Discover why Suq is Malta\'s #1 local marketplace. Email-verified accounts, smart listings, local-first design.';

  const stats = [
    { value: '8', label: '{tr('Categories','Kategoriji')}', icon: Layers, color: 'text-maltablue', delay: 0 },
    { value: '75+', label: '{tr('Subcategories','Subkategoriji')}', icon: Tag, color: 'text-suqemerald', delay: 100 },
    { value: '500+', label: '{tr('Structured Attributes','Karatteristiċi Strutturati')}', icon: Smartphone, color: 'text-amber-500', delay: 200 },
    { value: '2', label: '{tr('Languages','Lingwi')}', icon: Globe, color: 'text-rose-500', delay: 300 },
  ];

  const whySuq = [
    {
      icon: ShieldCheck,
      title: '{tr('Verified Sellers','Bejjiegħa Verifikati')}',
      subtitle: '{tr('Real accountability','Responsabbiltà reali')}',
      visual: (
        <div className="space-y-3">
          <div className="flex items-center gap-3 px-4 py-3 bg-blue-50 rounded-xl border border-blue-100">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
              <Star size={16} className="text-white" />
            </div>
            <div>
              <p className="font-medium text-gray-900 text-sm">{tr('Seller Ratings','Klassifikazzjonijiet tal-Bejjiegħa')}</p>
              <p className="text-xs text-gray-500">{tr('Rate & review after every deal','Agħti klassifikazzjoni u reviżjoni wara kull tranżazzjoni')}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 rounded-xl border border-amber-100">
            <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center">
              <Award size={16} className="text-white" />
            </div>
            <div>
              <p className="font-medium text-gray-900 text-sm">{tr('Sales History','Storja tal-Bejgħ')}</p>
              <p className="text-xs text-gray-500">{tr('Transparent completed deals','Tranżazzjonijiet kompluti b’mod trasparenti')}</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      icon: MapPin,
      title: '{tr('Hyper-Local Search','Tfittxija Iperl lokali')}',
      subtitle: '{tr('Village-level precision','Preċiżjoni sal-lokalità')}',
      visual: (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {['Valletta', 'Sliema', 'St. Julian\'s', 'Mosta', 'Rabat', 'Victoria', 'Marsaxlokk', 'Mellieħa'].map((town) => (
              <div key={town} className="px-3 py-2 bg-gray-50 rounded-lg text-sm font-medium text-gray-700 text-center border border-gray-100">
                {town}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 px-4 py-3 bg-maltablue/10 rounded-xl border border-maltablue/20">
            <MapPin size={20} className="text-maltablue" />
            <div>
              <p className="font-medium text-gray-900 text-sm">{tr('Distance Filter','Filtru tad-Distanza')}</p>
              <p className="text-xs text-gray-500">{tr('Show listings within 5km of you','Uri reklami sa 5 km ’il bogħod minnek')}</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      icon: Zap,
      title: '{tr('Smart Structured Listings','Reklami Intelliġenti u Strutturati')}',
      subtitle: '{tr('500+ attributes, zero guessing','Aktar minn 500 karatteristika, mingħajr suppożizzjonijiet')}',
      visual: (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {[
              { cat: '{tr('Property','Proprjetà')}', attrs: 'Bedrooms, Bathrooms, Energy Rating, Rent/Buy, Deposit, Parking, Pets, Furnished' },
              { cat: '{tr('Cars','Karozzi')}', attrs: 'Mileage, Fuel, Transmission, Year, Service History, Owners, CO2, Euro Standard' },
              { cat: '{tr('Jobs','Impjiegi')}', attrs: 'Salary, Contract, Remote, Tech Stack, Visa, Shift, Experience, {tr('Languages','Lingwi')}' },
              { cat: '{tr('Electronics','Elettronika')}', attrs: 'Brand, Model, Condition, Storage, RAM, Color, Warranty, Accessories' },
            ].map((item) => (
              <div key={item.cat} className="px-4 py-3 bg-gray-50 rounded-xl border border-gray-100">
                <p className="font-semibold text-gray-900 text-sm">{item.cat}</p>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.attrs}</p>
              </div>
            ))}
          </div>
        </div>
      ),
    },
  ];

  const features = [
    {
      icon: Smartphone,
      title: 'Mobile-First PWA',
      desc: 'Installable, works offline, push notifications for saved searches.',
      metric: 'PWA ready',
      visual: <div className="w-full h-16 bg-gradient-to-r from-maltablue/20 to-suqemerald/20 rounded-xl flex items-center justify-center"><Smartphone size={32} className="text-maltablue" /></div>,
    },
    {
      icon: MessageCircle,
      title: 'Built-In Negotiation',
      desc: 'Make offers, counter-offer, accept — all on-platform with history.',
      metric: 'On-platform',
      visual: <div className="w-full h-16 bg-gradient-to-r from-blue-100 to-blue-50 rounded-xl flex items-center justify-center"><MessageCircle size={32} className="text-blue-500" /></div>,
    },
    {
      icon: Lock,
      title: '{tr('Privacy','Privatezza')} by Default',
      desc: 'Granular contact visibility. GDPR export/delete. {tr('Zero third-party trackers','Ebda trackers ta’ partijiet terzi')}.',
      metric: '0 trackers',
      visual: <div className="w-full h-16 bg-gradient-to-r from-emerald-100 to-emerald-50 rounded-xl flex items-center justify-center"><Lock size={32} className="text-emerald-500" /></div>,
    },
    {
      icon: BarChart2,
      title: 'Price Intelligence',
      desc: 'Price drop tracking, view counts, saved search alerts, market trends.',
      metric: 'Price history',
      visual: <div className="w-full h-16 bg-gradient-to-r from-amber-100 to-amber-50 rounded-xl flex items-center justify-center"><BarChart2 size={32} className="text-amber-500" /></div>,
    },
    {
      icon: Tag,
      title: 'Free Forever',
      desc: 'Unlimited listings, no featured paywalls, optional low-cost boosts only.',
      metric: '€0 to list',
      visual: <div className="w-full h-16 bg-gradient-to-r from-rose-100 to-rose-50 rounded-xl flex items-center justify-center"><Tag size={32} className="text-rose-500" /></div>,
    },
    {
      icon: Globe,
      title: 'Full Bilingual',
      desc: 'English & Maltese — not auto-translated. Proper RTL-ready architecture.',
      metric: '2 languages',
      visual: <div className="w-full h-16 bg-gradient-to-r from-violet-100 to-violet-50 rounded-xl flex items-center justify-center"><Globe size={32} className="text-violet-500" /></div>,
    },
  ];

  const categories = [
    { slug: 'property', name: '{tr('Property','Proprjetà')}', icon: Building2, sub: 'Rent & Buy • Commercial • Land', color: 'bg-blue-100 text-blue-600' },
    { slug: 'cars-vehicles', name: '{tr('Cars','Karozzi')} & Vehicles', icon: Car, sub: '{tr('Cars','Karozzi')} • Motorcycles • Parts', color: 'bg-emerald-100 text-emerald-600' },
    { slug: 'electronics', name: '{tr('Electronics','Elettronika')}', icon: Laptop, sub: 'Phones • Laptops • Gaming', color: 'bg-violet-100 text-violet-600' },
    { slug: 'home-garden', name: 'Home & Garden', icon: Home, sub: 'Furniture • Appliances • Decor', color: 'bg-amber-100 text-amber-600' },
    { slug: 'fashion', name: 'Fashion', icon: Heart, sub: 'Clothing • Shoes • Watches', color: 'bg-rose-100 text-rose-600' },
    { slug: 'jobs', name: '{tr('Jobs','Impjiegi')}', icon: Briefcase, sub: 'iGaming • Tech • Hospitality', color: 'bg-indigo-100 text-indigo-600' },
    { slug: 'services', name: 'Services', icon: Wrench, sub: 'Trades • Tutoring • Freelance', color: 'bg-orange-100 text-orange-600' },
    { slug: 'hobbies-sports', name: 'Hobbies & Sports', icon: Dumbbell, sub: 'Fitness • Outdoor • Gaming', color: 'bg-teal-100 text-teal-600' },
  ];

  const comparison = [
    { feature: 'Village-Level Search (68 localities)', suq: true, others: false },
    { feature: '500+ {tr('Structured Attributes','Karatteristiċi Strutturati')}', suq: true, others: false },
    { feature: 'Rent vs Buy Split for {tr('Property','Proprjetà')}', suq: true, others: false },
    { feature: 'iGaming Job Fields (Stack, Visa, Remote)', suq: true, others: false },
    { feature: 'Price Drop History & Alerts', suq: true, others: false },
    { feature: 'Built-In Offer Negotiation', suq: true, others: false },
    { feature: '{tr('Seller Ratings','Klassifikazzjonijiet tal-Bejjiegħa')} & {tr('Sales History','Storja tal-Bejgħ')}', suq: true, others: false },
    { feature: 'Granular {tr('Privacy','Privatezza')} Controls', suq: true, others: false },
    { feature: 'Free Unlimited Listings', suq: true, others: false },
    { feature: 'Zero Third-Party Trackers', suq: true, others: false },
    { feature: 'Native Maltese Language', suq: true, others: false },
    { feature: 'PWA / Offline / Installable', suq: true, others: false },
    { feature: 'Google OAuth + Email Auth', suq: true, others: false },
    { feature: 'Transparent Admin Audit Logs', suq: true, others: false },
  ];

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDescription} />
        <meta name="robots" content="index,follow" />
        <link rel="canonical" href="https://suq-demo.onrender.com/about" />
        <meta property="og:locale" content="en_MT" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
        <meta property="og:type" content="website" />
      </Helmet>

      <div className="min-h-screen bg-white">
        {/* Hero */}
        <section className="relative bg-gradient-to-br from-maltablue/95 via-maltablue to-maltadarkblue py-20 lg:py-32 overflow-hidden">
          <div className="absolute inset-0 bg-[url('/images/pattern.svg')] opacity-5" />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-4xl mx-auto">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm text-white/90 text-sm font-medium mb-6 animate-fade-in-up animate-float-gentle">
                <Award size={16} /> {tr('Malta\'s #1 Local Marketplace — Built Different','L-Aqwa Suq Lokali ta’ Malta — Differenti differenti')}
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-white mb-6 tracking-tight leading-tight animate-fade-in-up" style={{ animationDelay: '100ms' }}>
                {tr('The Marketplace','Is-Suq')}
                <br />
                <span className="text-white/90">{tr('Malta Deserves','li Jixirqilha Malta')}</span>
              </h1>
              <p className="text-xl sm:text-2xl text-white/80 max-w-3xl mx-auto leading-relaxed mb-10 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                {tr('Verified sellers. Hyper-local search. Smart structured listings. Zero trackers. Free forever.','Bejjiegħa b’email verifikata. Tfittxija lokali preċiża. Reklami strutturati. Ebda trackers. B’xejn għal dejjem.')}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
                <Link to="/create-listing" className="inline-flex items-center gap-2 bg-white text-maltablue font-semibold px-8 py-4 rounded-xl hover:bg-gray-100 transition-all hover:scale-105 shadow-lg animate-fade-in-up" style={{ animationDelay: '300ms' }}>
                  {tr('Post Free Ad','Poġġi Reklam B’Xejn')} <ArrowRight size={20} />
                </Link>
                <Link to="/categories" className="inline-flex items-center gap-2 border-2 border-white/30 text-white font-semibold px-8 py-4 rounded-xl hover:bg-white/10 transition-all hover:scale-105 animate-fade-in-up" style={{ animationDelay: '400ms' }}>
                  {tr('Browse {tr('Categories','Kategoriji')}','Fittex fil-Kategoriji')}
                </Link>
              </div>
              {/* Trust badges */}
              <div className="flex flex-wrap items-center justify-center gap-6 text-white/80 text-sm">
                <div className="flex items-center gap-2 animate-fade-in-up animate-float-slow" style={{ animationDelay: '500ms' }}><CheckCircle size={16} className="text-emerald-300" /><span>{tr('Free listings — no hidden fees','Reklami b’xejn — ebda spejjeż moħbija')}</span></div>
                <div className="flex items-center gap-2 animate-fade-in-up animate-float-slow" style={{ animationDelay: '600ms' }}><CheckCircle size={16} className="text-emerald-300" /><span>{tr('Full Maltese language support','Appoġġ sħiħ bil-Malti')}</span></div>
                <div className="flex items-center gap-2 animate-fade-in-up animate-float-slow" style={{ animationDelay: '650ms' }}><CheckCircle size={16} className="text-emerald-300" /><span>{tr('Zero third-party trackers','Ebda trackers ta’ partijiet terzi')}</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* Stats Bar */}
        <section className="py-12 bg-gray-50 border-y border-gray-100">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
              {stats.map((stat, i) => (
                <div key={i} className="text-center group animate-fade-in-up" style={{ animationDelay: `${stat.delay}ms` }}>
                  <div className="w-14 h-14 rounded-xl bg-white mx-auto mb-3 flex items-center justify-center shadow-sm border border-gray-100 group-hover:shadow-md transition-shadow animate-float-slow">
                    <stat.icon size={28} className={stat.color} />
                  </div>
                  <div className="text-3xl lg:text-4xl font-bold text-gray-900">{stat.value}</div>
                  <div className="text-sm text-gray-500 mt-1">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why Suq - Visual Deep Dive */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-white">
          <div className="mx-auto max-w-6xl">
            <header className="text-center max-w-3xl mx-auto mb-16">
              <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-6">{tr('Why Suq Beats Every Alternative','Għaliex Suq Huwa Aħjar mill-Alternattivi')}</h2>
              <p className="text-lg text-gray-600 leading-relaxed">{tr('We studied how Maltese people actually trade — then built for that reality.','Studjajna kif in-nies f’Malta jixtru u jbigħu — u bnejna pjattaforma għal dan.')}</p>
            </header>

            <div className="space-y-12">
              {whySuq.map((item, idx) => (
                <article key={idx} className="bg-gray-50 rounded-3xl p-8 lg:p-12 border border-gray-100 animate-fade-in-up" style={{ animationDelay: `${idx * 150}ms` }}>
                  <div className="grid lg:grid-cols-[1fr_2fr] gap-8 lg:gap-12 items-center">
                    <div className="text-center lg:text-left">
                      <div className="w-16 h-16 rounded-2xl bg-maltablue/10 flex items-center justify-center mx-auto lg:mx-0 mb-6 animate-float-gentle">
                        <item.icon size={32} className="text-maltablue" />
                      </div>
                      <h3 className="text-2xl lg:text-3xl font-bold text-gray-900 mb-2">{item.title}</h3>
                      <p className="text-lg text-maltablue font-medium">{item.subtitle}</p>
                    </div>
                    <div>{item.visual}</div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Seller verification levels */}
        <section className="py-20 lg:py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-white to-emerald-50/50">
          <div className="mx-auto max-w-6xl">
            <header className="mx-auto mb-12 max-w-3xl text-center">
              <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-maltablue/10 px-4 py-2 text-sm font-semibold text-maltablue"><ShieldCheck size={16} /> {tr('The Suq Trust System','Is-Sistema ta’ Fiduċja ta’ Suq')}</span>
              <h2 className="mb-4 text-3xl font-bold text-gray-900 lg:text-4xl">{tr('Two badges. Two different meanings.','Żewġ badges. Żewġ tifsiriet differenti.')}</h2>
              <p className="text-lg leading-relaxed text-gray-600">{tr('Email verification confirms account ownership. {tr('Trusted Seller','Bejjiegħ Fdat')} recognises people who consistently complete great transactions on Suq.','Il-verifika tal-email tikkonferma l-aċċess għall-kont. Il-badge Bejjiegħ Fdat tirrikonoxxi lil min iwettaq tranżazzjonijiet tajbin b’mod konsistenti fuq Suq.')}</p>
            </header>

            <div className="grid gap-6 lg:grid-cols-2">
              <article className="rounded-3xl border border-blue-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700"><CheckCircle size={30} /></div>
                  <div><p className="text-xs font-bold uppercase tracking-wider text-blue-700">Level 1</p><h3 className="text-2xl font-bold text-gray-900">{tr('Email Verified','Email Verifikata')}</h3></div>
                </div>
                <p className="mb-5 text-gray-600">A basic account security check. The member has confirmed they can access the email address linked to their Suq account.</p>
                <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950"><strong>{tr('How to get it','Kif tiksebha')}</strong><p className="mt-1">Open the verification email from Suq and follow the confirmation link. Google sign-ins with a verified email are recognised too.</p></div>
                <p className="mt-4 text-xs text-gray-500">This badge does not mean Suq has checked a seller's identity, products or transaction history.</p>
              </article>

              <article className="rounded-3xl border border-emerald-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Award size={30} /></div>
                  <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Level 2</p><h3 className="text-2xl font-bold text-gray-900">{tr('Trusted Seller','Bejjiegħ Fdat')}</h3></div>
                </div>
                <p className="mb-5 text-gray-600">An earned recognition automatically awarded when a seller demonstrates a consistent record of successful transactions.</p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><CheckCircle size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">At least 5 completed sales on Suq</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><Star size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">At least 5 buyer reviews, averaging 4.8/5 or higher</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><Clock size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">Account has been active for at least 30 days</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><ShieldCheck size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">Account is in good standing and not suspended</span></div>
                </div>
                <p className="mt-4 text-xs text-gray-500">Suq checks these conditions automatically. The badge can be removed if the account no longer meets the standards.</p>
              </article>
            </div>

            <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-6 text-center">
              <p className="font-semibold text-gray-900">The journey to becoming a {tr('Trusted Seller','Bejjiegħ Fdat')}</p>
              <div className="mt-5 grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
                <div className="rounded-xl bg-gray-50 p-4"><MailCheck size={25} className="mx-auto mb-2 text-blue-600" /><p className="text-sm font-semibold text-gray-900">Verify email</p><p className="mt-1 text-xs text-gray-500">Secure your account</p></div>
                <ArrowRight className="mx-auto hidden text-gray-300 sm:block" />
                <div className="rounded-xl bg-gray-50 p-4"><ShoppingBag size={25} className="mx-auto mb-2 text-maltablue" /><p className="text-sm font-semibold text-gray-900">Complete sales</p><p className="mt-1 text-xs text-gray-500">Build a proven history</p></div>
                <ArrowRight className="mx-auto hidden text-gray-300 sm:block" />
                <div className="rounded-xl bg-emerald-50 p-4"><Award size={25} className="mx-auto mb-2 text-emerald-600" /><p className="text-sm font-semibold text-emerald-900">Earn {tr('Trusted Seller','Bejjiegħ Fdat')}</p><p className="mt-1 text-xs text-emerald-700">Meet every requirement</p></div>
              </div>
              <p className="mt-4 text-xs text-gray-500">Badges are signals of account and marketplace activity, not a guarantee of any transaction.</p>
            </div>
          </div>
        </section>

        {/* Features Grid - Visual Cards */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-gray-50">
          <div className="mx-auto max-w-6xl">
            <header className="text-center max-w-3xl mx-auto mb-16">
              <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-6">{tr('Features That Matter','Karatteristiċi li Jgħoddu')}</h2>
              <p className="text-lg text-gray-600 leading-relaxed">{tr('Every feature exists because users needed it.','Kull karatteristika teżisti għax l-utenti kellhom bżonnha.')}</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {features.map((feature, idx) => (
                <article key={idx} className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 hover:shadow-lg hover:border-maltablue/50 transition-all duration-300 group animate-fade-in-up" style={{ animationDelay: `${idx * 100}ms` }}>
                  <div className="relative animate-float-gentle">
                    {feature.visual}
                  </div>
                  <div className="mt-5">
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{feature.title}</h3>
                    <p className="text-gray-600 text-sm leading-relaxed mb-3">{feature.desc}</p>
                    <div className="flex items-center gap-2 text-xs font-medium text-maltablue bg-maltablue/5 px-3 py-1.5 rounded-full inline-block group-hover:bg-maltablue/10 transition-colors">
                      {feature.metric}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Competitive Comparison - Visual Table */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-white">
          <div className="mx-auto max-w-7xl">
            <header className="text-center max-w-3xl mx-auto mb-12">
              <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-6">{tr('Suq vs. The Rest','Suq kontra l-Oħrajn')}</h2>
              <p className="text-lg text-gray-600 leading-relaxed">{tr('{tr('Feature','Karatteristika')}-by-feature against generic classifieds in Malta.','Tqabbil tal-karatteristiċi ma’ siti ta’ reklami ġeneriċi f’Malta.')}</p>
            </header>

            <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="px-4 py-3 text-left font-semibold text-gray-900 sticky left-0 bg-gray-50 z-10 w-3/4">{tr('Feature','Karatteristika')}</th>
                    <th className="px-4 py-3 text-center font-semibold text-suqemerald w-1/8">Suq</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-400 w-1/8">{tr('Others','Oħrajn')}</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((row, idx) => (
                    <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50/50 animate-fade-in-up" style={{ animationDelay: `${idx * 30}ms` }}>
                      <td className="px-4 py-3 text-gray-700 font-medium">{row.feature}</td>
                      <td className="px-4 py-3 text-center"><CheckCircle size={20} className="text-suqemerald mx-auto animate-pulse-glow" /></td>
                      <td className="px-4 py-3 text-center"><svg className="w-5 h-5 text-gray-300 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* {tr('Categories','Kategoriji')} - Visual Grid */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-gray-50">
          <div className="mx-auto max-w-6xl">
            <header className="text-center max-w-3xl mx-auto mb-12">
              <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-6">8 {tr('Categories','Kategoriji')}, 75+ {tr('Subcategories','Subkategoriji')}</h2>
              <p className="text-lg text-gray-600 leading-relaxed">Purpose-built fields for every category — no generic descriptions.</p>
            </header>

            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
              {categories.map((cat, idx) => (
                <Link key={cat.slug} to={`/category/${cat.slug}`} className="group bg-white rounded-2xl p-5 border border-gray-100 hover:border-transparent hover:shadow-xl transition-all duration-300 text-center animate-fade-in-up" style={{ animationDelay: `${idx * 50}ms` }}>
                  <div className={`w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-3 transition-colors ${cat.color} animate-float-slow`}>
                    <cat.icon size={28} />
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-maltablue transition-colors">{cat.name}</h3>
                  <p className="text-xs text-gray-500">{cat.sub}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-maltablue animate-fade-in-up">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm text-white/90 text-sm font-medium mb-6 animate-float-gentle">
              <ArrowRight size={14} /> {tr('Built for Malta, by people who know Malta','Mibni għal Malta minn nies li jafu lil Malta')}
            </div>
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-6">{tr('Ready to Trade the Smart Way?','Lest/a biex tinnegozja b’mod aktar intelliġenti?')}</h2>
            <p className="text-lg text-white/80 mb-10 max-w-2xl mx-auto">{tr('Free to list. Free to browse. Built for Malta. No catch.','Tista’ tippubblika u tfittex b’xejn. Mibni għal Malta. Bla kundizzjonijiet.')}</p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link to="/create-listing" className="inline-flex items-center gap-2 bg-white text-maltablue font-semibold px-8 py-4 rounded-xl hover:bg-gray-100 transition-colors shadow-lg hover:scale-105 animate-float-gentle">
                {tr('Post Your First Ad Free','Ippubblika l-Ewwel Reklam Tiegħek B’xejn')} <ArrowRight size={20} />
              </Link>
              <Link to="/categories" className="inline-flex items-center gap-2 border-2 border-white/30 text-white font-semibold px-8 py-4 rounded-xl hover:bg-white/10 transition-all hover:scale-105">
                Explore {tr('Categories','Kategoriji')}
              </Link>
            </div>
            <p className="mt-6 text-sm text-white/60">{tr('Questions?','Għandek mistoqsijiet?')} <a href="/contact" className="text-white hover:underline font-medium">{tr('{tr('Contact','Kuntatt')} us','Ikkuntattjana')}</a> — real humans reply within hours.</p>
          </div>
        </section>

        {/* Footer */}
        <section className="bg-gray-900 text-white py-16 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl text-center">
            <p className="text-gray-300 text-lg max-w-2xl mx-auto mb-8">{tr('Built for Malta, by people who know Malta','Mibni għal Malta minn nies li jafu lil Malta')}. From Valletta to Victoria — designed for how people actually buy and sell here.</p>
            <div className="flex flex-wrap justify-center gap-4 mb-8">
              <a href="/terms" className="text-gray-400 hover:text-white transition-colors text-sm">{tr('Terms','Termini')}</a>
              <span className="text-gray-700">·</span>
              <a href="/privacy" className="text-gray-400 hover:text-white transition-colors text-sm">{tr('Privacy','Privatezza')}</a>
              <span className="text-gray-700">·</span>
              <a href="/safety" className="text-gray-400 hover:text-white transition-colors text-sm">{tr('Safety','Sigurtà')}</a>
              <span className="text-gray-700">·</span>
              <a href="/contact" className="text-gray-400 hover:text-white transition-colors text-sm">{tr('Contact','Kuntatt')}</a>
            </div>
            <p className="text-gray-500 text-sm">&copy; 2024 Suq. All rights reserved.</p>
          </div>
        </section>
      </div>
    </>
  );
};

export default About;