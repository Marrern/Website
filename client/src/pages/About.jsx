import { useLanguage } from '../context/LanguageContext';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, MailCheck, ShoppingBag, Building2, Car, Briefcase, Home, Laptop, Wrench, Dumbbell,
  ShieldCheck, MapPin, Zap, Star, Users, Lock, MessageCircle, CheckCircle,
  TrendingUp, Globe, Smartphone, Layers, Tag, BarChart2, Heart, Clock, PawPrint, Baby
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
  const aboutMt = {
    'Categories':'Kategoriji','Subcategories':'Subkategoriji','Structured Attributes':'Karatteristiċi Strutturati','Languages':'Lingwi',
    'Verified Sellers':'Bejjiegħa Verifikati','Real accountability':'Responsabbiltà reali','Seller Ratings':'Klassifikazzjonijiet tal-Bejjiegħa','Rate & review after every deal':'Agħti klassifikazzjoni u reviżjoni wara kull tranżazzjoni','Sales History':'Storja tal-Bejgħ','Transparent completed deals':'Tranżazzjonijiet kompluti b’mod trasparenti',
    'Hyper-Local Search':'Tfittxija Lokali Preċiża','Village-level precision':'Preċiżjoni sal-lokalità','Distance Filter':'Filtru tad-Distanza','Show listings within 5km of you':'Uri reklami sa 5 km ’il bogħod minnek',
    'Smart Structured Listings':'Reklami Intelliġenti u Strutturati','500+ attributes, zero guessing':'Aktar minn 500 karatteristika, mingħajr suppożizzjonijiet',
    'Property':'Proprjetà','Cars':'Karozzi','Cars & Vehicles':'Karozzi u vetturi','Jobs':'Impjiegi','Electronics':'Tagħmir elettroniku',
    'Pets & Accessories':'Annimali domestiċi u aċċessorji','Baby & Kids':'Trabi u tfal',
    'Rent & Buy • Commercial • Land':'Kiri u bejgħ • Proprjetà kummerċjali • Art',
    'Cars • Motorcycles • Parts':'Karozzi • Muturi • Partijiet u aċċessorji',
    'Phones • Laptops • Gaming':'Telefowns • Kompjuters portabbli • Logħob elettroniku',
    'Furniture • Appliances • Decor':'Għamara • Apparat tad-dar • Dekorazzjoni',
    'Clothing • Shoes • Watches':'Ħwejjeġ • Żraben • Arloġġi',
    'iGaming • Tech • Hospitality':'Logħob online • Teknoloġija • Ospitalità',
    'Trades • Tutoring • Freelance':'Snajja’ • Tagħlim privat • Xogħol indipendenti',
    'Adoption • Food • Accessories':'Adozzjoni • Ikel • Aċċessorji',
    'Equipment • Toys • Clothing':'Tagħmir • Ġugarelli • Ħwejjeġ',
    'Fitness • Outdoor • Collecting':'Fitness • Attivitajiet fil-beraħ • Kollezzjonijiet',
    'Mobile-First PWA':'PWA adattata l-ewwel għall-mowbajl','Installable, works offline, push notifications for saved searches.':'Tista’ tinstallaha, taħdem offline u tibgħat notifiki għal tfittxijiet salvati.','PWA ready':'Lesta għall-PWA',
    'Built-In Negotiation':'Negozjar Inkorporat','Make offers, counter-offer, accept   all on-platform with history.':'Agħmel offerti, wieġeb b’kontrofferti u aċċetta   kollox fuq il-pjattaforma bl-istorja.','On-platform':'Fuq il-pjattaforma',
    'Privacy by Default':'Privatezza Bħala Standard','Granular contact visibility. GDPR export/delete. Zero third-party trackers.':'Kontroll dettaljat fuq min jara d-dettalji ta’ kuntatt. Esportazzjoni/tħassir skont il-GDPR. Ebda trackers ta’ partijiet terzi.','0 trackers':'0 trackers',
    'Price Intelligence':'Informazzjoni dwar il-Prezzijiet','Price drop tracking, view counts, saved search alerts, market trends.':'Segwi tnaqqis fil-prezzijiet, għadd ta’ fehmiet, twissijiet għal tfittxijiet salvati u x-xejriet tas-suq.','Price history':'Storja tal-prezzijiet',
    'Free Forever':'B’Xejn Għal Dejjem','Unlimited listings, no featured paywalls, optional low-cost boosts only.':'Reklami bla limitu, ebda ħlas obbligatorju għal reklami prominenti; biss promozzjonijiet fakultattivi bi prezz baxx.','€0 to list':'€0 biex tippubblika',
    'Full Bilingual':'Kompletament Bilingwi','English & Maltese   not auto-translated. Proper RTL-ready architecture.':'Ingliż u Malti   mhux traduzzjoni awtomatika. Arkitettura ppreparata għal RTL.','2 languages':'2 lingwi',
    'Rent & Buy • Commercial • Land':'Kiri u Bejgħ • Kummerċjali • Art','Cars • Motorcycles • Parts':'Karozzi • Muturi • Spare parts','Phones • Laptops • Gaming':'Telefowns • Laptops • Gaming','Home & Garden':'Dar u Ġnien','Furniture • Appliances • Decor':'Għamara • Appliances • Dekorazzjoni','Fashion':'Moda','Clothing • Shoes • Watches':'Ħwejjeġ • Żraben • Arloġġi','iGaming • Tech • Hospitality':'iGaming • Teknoloġija • Ospitalità','Services':'Servizzi','Trades • Tutoring • Freelance':'Snajja’ • Tagħlim • Freelance','Hobbies & Sports':'Passatempi u Sports','Fitness • Outdoor • Gaming':'Fitness • Attivitajiet fil-beraħ • Gaming',
    'Village-Level Search (68 localities)':'Tfittxija fil-lokalitajiet (68 lokalità)','500+ Structured Attributes':'Aktar minn 500 karatteristika strutturata','Rent vs Buy Split for Property':'Għażla separata għall-kiri u x-xiri ta’ proprjetà','iGaming Job Fields (Stack, Visa, Remote)':'Oqsma tax-xogħol fl-iGaming (Stack, Visa, Remote)','Price Drop History & Alerts':'Storja u twissijiet dwar tnaqqis fil-prezz','Built-In Offer Negotiation':'Negozjar tal-offerti inkorporat','Seller Ratings & Sales History':'Klassifikazzjonijiet tal-bejjiegħa u storja tal-bejgħ','Granular Privacy Controls':'Kontrolli dettaljati tal-privatezza','Free Unlimited Listings':'Reklami bla limitu u b’xejn','Zero Third-Party Trackers':'Ebda trackers ta’ partijiet terzi','Native Maltese Language':'Appoġġ nattiv għall-Malti','PWA / Offline / Installable':'PWA / Offline / Installabbli','Google OAuth + Email Auth':'Google OAuth + awtentikazzjoni bl-email','Transparent Admin Audit Logs':'Reġistri trasparenti tal-attività tal-amministraturi',
    'The Marketplace':'Is-Suq','Malta Deserves':'li Jixirqilha Malta','Verified sellers. Hyper-local search. Smart structured listings. Zero trackers. Free forever.':'Bejjiegħa verifikati. Tfittxija lokali preċiża. Reklami strutturati. Ebda trackers. B’xejn għal dejjem.',
    'Post Free Ad':'Ippubblika Reklam B’Xejn','Browse Categories':'Fittex fil-Kategoriji','Free listings   no hidden fees':'Reklami b’xejn   ebda spejjeż moħbija','Full Maltese language support':'Appoġġ sħiħ bil-Malti',
    'Why Suq Beats Every Alternative':'Għaliex Suq Huwa Aħjar mill-Alternattivi','We studied how Maltese people actually trade   then built for that reality.':'Studjajna kif in-nies f’Malta jixtru u jbigħu   u bnejna pjattaforma għal dan.',
    'The Suq Trust System':'Is-Sistema ta’ Fiduċja ta’ Suq','Two badges. Two different meanings.':'Żewġ badges. Żewġ tifsiriet differenti.','Email Verified':'Email Verifikata','Trusted Seller':'Bejjiegħ Fdat','How to get it':'Kif tiksebha',
    'A basic account security check. The member has confirmed they can access the email address linked to their Suq account.':'Verifika bażika tas-sigurtà tal-kont. Il-membru kkonferma li jista’ jaċċessa l-indirizz tal-email marbut mal-kont tiegħu ta’ Suq.',
    'Open the verification email from Suq and follow the confirmation link. Google sign-ins with a verified email are recognised too.':'Iftaħ l-email ta’ verifika mingħand Suq u segwi l-link ta’ konferma. Aċċess permezz ta’ Google b’email verifikata jiġi rikonoxxut ukoll.',
    'This badge does not mean Suq has checked a seller\'s identity, products or transaction history.':'Din il-badge ma tfissirx li Suq ivverifika l-identità, il-prodotti jew l-istorja tat-tranżazzjonijiet tal-bejjiegħ.',
    'An earned recognition automatically awarded when a seller demonstrates a consistent record of successful transactions.':'Rikonoxximent miksub li jingħata awtomatikament meta bejjiegħ juri rekord konsistenti ta’ tranżazzjonijiet ta’ suċċess.',
    'At least 5 completed sales on Suq':'Mill-inqas 5 bejgħiet kompluti fuq Suq','At least 5 buyer reviews, averaging 4.8/5 or higher':'Mill-inqas 5 reviżjonijiet mingħand xerrejja, b’medja ta’ 4.8/5 jew aktar','Account has been active for at least 30 days':'Il-kont ilu attiv għal mill-inqas 30 jum','Account is in good standing and not suspended':'Il-kont jinsab f’qagħda tajba u mhux sospiż',
    'Suq checks these conditions automatically. The badge can be removed if the account no longer meets the standards.':'Suq jiċċekkja dawn il-kundizzjonijiet awtomatikament. Il-badge tista’ titneħħa jekk il-kont ma jibqax jissodisfa dawn l-istandards.',
    'The journey to becoming a Trusted Seller':'Il-vjaġġ biex issir Bejjiegħ Fdat','Verify email':'Ivverifika l-email','Secure your account':'Żgura l-kont tiegħek','Complete sales':'Imla bejgħiet','Build a proven history':'Ibni storja ta’ tranżazzjonijiet affidabbli','Earn Trusted Seller':'Aqla’ l-badge Bejjiegħ Fdat','Meet every requirement':'Issodisfa kull rekwiżit',
    'Badges are signals of account and marketplace activity, not a guarantee of any transaction.':'Il-badges juru l-attività tal-kont u tas-suq, iżda mhumiex garanzija għal xi tranżazzjoni.',
    'Features That Matter':'Karatteristiċi li Jgħoddu','Every feature exists because users needed it.':'Kull karatteristika teżisti għax l-utenti kellhom bżonnha.',
    'Suq vs. The Rest':'Suq kontra l-Oħrajn','Feature':'Karatteristika','Others':'Oħrajn','Feature-by-feature against generic classifieds in Malta.':'Tqabbil tal-karatteristiċi ma’ siti ta’ reklami ġeneriċi f’Malta.',
    '10 Categories, 100+ Subcategories':'10 kategoriji, aktar minn 100 subkategorija','Purpose-built fields for every category   no generic descriptions.':'Oqsma mfassla għal kull kategorija   mhux deskrizzjonijiet ġeneriċi.',
    'Built for Malta, by people who know Malta':'Mibni għal Malta minn nies li jafu lil Malta','Ready to Trade the Smart Way?':'Lest/a biex tinnegozja b’mod aktar intelliġenti?','Free to list. Free to browse. Built for Malta. No catch.':'Tista’ tippubblika u tfittex b’xejn. Mibni għal Malta. Bla kundizzjonijiet.','Post Your First Ad Free':'Ippubblika l-Ewwel Reklam Tiegħek B’xejn','Explore Categories':'Esplora l-Kategoriji','Questions?':'Għandek mistoqsijiet?','Contact us':'Ikkuntattjana','real humans reply within hours.':'nwieġbu fi ftit sigħat.','From Valletta to Victoria   designed for how people actually buy and sell here.':'Mill-Belt Valletta sal-Belt Victoria   iddisinjat għall-mod kif in-nies jixtru u jbigħu hawn.','Terms':'Termini','Privacy':'Privatezza','Safety':'Sigurtà','Contact':'Kuntatt','© 2024 Suq. All rights reserved.':'© 2024 Suq. Id-drittijiet kollha riżervati.'
  };
  Object.assign(aboutMt, {
    "The Marketplace": "Is-Suq",
    "Verified sellers. Hyper-local search. Smart structured listings. Zero trackers. Free forever.": "Bejjiegħa verifikati. Tfittxija lokali preċiża. Reklami strutturati. Ebda trackers. B’xejn għal dejjem.",
    "Post Free Ad": "Ippubblika Reklam B’Xejn",
    "Level 1": "Livell 1",
    "Level 2": "Livell 2",
    "A basic account security check. The member has confirmed they can access the email address linked to their Suq account.": "Verifika bażika tas-sigurtà tal-kont. Il-membru kkonferma li jista’ jaċċessa l-indirizz tal-email marbut mal-kont tiegħu ta’ Suq.",
    "Open the verification email from Suq and follow the confirmation link. Google sign-ins with a verified email are recognised too.": "Iftaħ l-email ta’ verifika mingħand Suq u segwi l-link ta’ konferma. Aċċess permezz ta’ Google b’email verifikata jiġi rikonoxxut ukoll.",
    "This badge does not mean Suq has checked a seller's identity, products or transaction history.": "Din il-badge ma tfissirx li Suq ivverifika l-identità, il-prodotti jew l-istorja tat-tranżazzjonijiet tal-bejjiegħ.",
    "An earned recognition automatically awarded when a seller demonstrates a consistent record of successful transactions.": "Rikonoxximent miksub li jingħata awtomatikament meta bejjiegħ juri rekord konsistenti ta’ tranżazzjonijiet ta’ suċċess.",
    "At least 5 completed sales on Suq": "Mill-inqas 5 bejgħiet kompluti fuq Suq",
    "At least 5 buyer reviews, averaging 4.8/5 or higher": "Mill-inqas 5 reviżjonijiet mingħand xerrejja, b’medja ta’ 4.8/5 jew aktar",
    "Account has been active for at least 30 days": "Il-kont ilu attiv għal mill-inqas 30 jum",
    "Account is in good standing and not suspended": "Il-kont jinsab f’qagħda tajba u mhux sospiż",
    "Suq checks these conditions automatically. The badge can be removed if the account no longer meets the standards.": "Suq jiċċekkja dawn il-kundizzjonijiet awtomatikament. Il-badge tista’ titneħħa jekk il-kont ma jibqax jissodisfa dawn l-istandards.",
    "The journey to becoming a Trusted Seller": "Il-vjaġġ biex issir Bejjiegħ Fdat",
    "Verify email": "Ivverifika l-email",
    "Secure your account": "Żgura l-kont tiegħek",
    "Complete sales": "Imla bejgħiet",
    "Build a proven history": "Ibni storja ta’ tranżazzjonijiet affidabbli",
    "Earn Trusted Seller": "Aqla’ l-badge Bejjiegħ Fdat",
    "Meet every requirement": "Issodisfa kull rekwiżit",
    "Badges are signals of account and marketplace activity, not a guarantee of any transaction.": "Il-badges juru l-attività tal-kont u tas-suq, iżda mhumiex garanzija għal xi tranżazzjoni.",
    "Built for Malta, by people who know Malta": "Mibni għal Malta minn nies li jafu lil Malta",
    "Post Your First Ad Free": "Ippubblika l-ewwel reklam tiegħek b’xejn",
    "Explore Categories": "Esplora l-kategoriji",
    "real humans reply within hours.": "nwieġbu fi ftit sigħat.",
    "Built for Malta, by people who know Malta. From Valletta to Victoria   designed for how people actually buy and sell here.": "Mibni għal Malta minn nies li jafu lil Malta. Mill-Belt Valletta sal-Belt Victoria   iddisinjat għall-mod kif in-nies jixtru u jbigħu hawn.",
    "© 2024 Suq. All rights reserved.": "© 2024 Suq. Id-drittijiet kollha riżervati.",
    "Property": "Proprjetà",
    "Cars": "Karozzi",
    "Jobs": "Impjiegi",
    "Electronics": "Elettronika",
    "Bedrooms, Bathrooms, Energy Rating, Rent/Buy, Deposit, Parking, Pets, Furnished": "Kmamar tas-sodda, kmamar tal-banju, klassifikazzjoni tal-enerġija, kiri/xiri, depożitu, parkeġġ, annimali domestiċi, mgħammar",
    "Mileage, Fuel, Transmission, Year, Service History, Owners, CO2, Euro Standard": "Kilometraġġ, fjuwil, trasmissjoni, sena, storja tas-servizz, sidien, CO2, standard Euro",
    "Salary, Contract, Remote, Tech Stack, Visa, Shift, Experience, Languages": "Salarju, kuntratt, xogħol remot, teknoloġiji, viża, xift, esperjenza, lingwi",
    "Brand, Model, Condition, Storage, RAM, Color, Warranty, Accessories": "Marka, mudell, kundizzjoni, ħażna, RAM, kulur, garanzija, aċċessorji",
    "Distance Filter": "Filtru tad-distanza",
    "Show listings within 5km of you": "Uri reklami sa 5 km ’il bogħod minnek",
    "Seller Ratings": "Klassifikazzjonijiet tal-bejjiegħa",
    "Rate & review after every deal": "Agħti klassifikazzjoni u reviżjoni wara kull tranżazzjoni",
    "Sales History": "Storja tal-bejgħ",
    "Transparent completed deals": "Tranżazzjonijiet kompluti b’mod trasparenti",
  });
  const tr = (english, maltese) => language === 'mt' ? (maltese || aboutMt[english] || english) : english;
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
    { value: '10', label: 'Categories', icon: Layers, color: 'text-maltablue', delay: 0 },
    { value: '75+', label: 'Subcategories', icon: Tag, color: 'text-suqemerald', delay: 100 },
    { value: '500+', label: 'Structured Attributes', icon: Smartphone, color: 'text-amber-500', delay: 200 },
    { value: '2', label: 'Languages', icon: Globe, color: 'text-rose-500', delay: 300 },
  ];

  const whySuq = [
    {
      icon: ShieldCheck,
      title: 'Verified Sellers',
      subtitle: 'Real accountability',
      visual: (
        <div className="space-y-3">
          <div className="flex items-center gap-3 px-4 py-3 bg-blue-50 rounded-xl border border-blue-100">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center">
              <Star size={16} className="text-white" />
            </div>
            <div>
              <p className="font-medium text-gray-900 text-sm">{tr("Seller Ratings")}</p>
              <p className="text-xs text-gray-500">{tr("Rate & review after every deal")}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3 bg-amber-50 rounded-xl border border-amber-100">
            <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center">
              <Award size={16} className="text-white" />
            </div>
            <div>
              <p className="font-medium text-gray-900 text-sm">{tr("Sales History")}</p>
              <p className="text-xs text-gray-500">{tr("Transparent completed deals")}</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      icon: MapPin,
      title: 'Hyper-Local Search',
      subtitle: 'Village-level precision',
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
              <p className="font-medium text-gray-900 text-sm">{tr("Distance Filter")}</p>
              <p className="text-xs text-gray-500">{tr("Show listings within 5km of you")}</p>
            </div>
          </div>
        </div>
      ),
    },
    {
      icon: Zap,
      title: 'Smart Structured Listings',
      subtitle: '500+ attributes, zero guessing',
      visual: (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {[
              { cat: 'Property', attrs: 'Bedrooms, Bathrooms, Energy Rating, Rent/Buy, Deposit, Parking, Pets, Furnished' },
              { cat: 'Cars', attrs: 'Mileage, Fuel, Transmission, Year, Service History, Owners, CO2, Euro Standard' },
              { cat: 'Jobs', attrs: 'Salary, Contract, Remote, Tech Stack, Visa, Shift, Experience, Languages' },
              { cat: 'Electronics', attrs: 'Brand, Model, Condition, Storage, RAM, Color, Warranty, Accessories' },
            ].map((item) => (
              <div key={item.cat} className="px-4 py-3 bg-gray-50 rounded-xl border border-gray-100">
                <p className="font-semibold text-gray-900 text-sm">{tr(item.cat)}</p>
                <p className="text-xs text-gray-500 mt-1 line-clamp-2">{tr(item.attrs)}</p>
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
      desc: 'Make offers, counter-offer, accept   all on-platform with history.',
      metric: 'On-platform',
      visual: <div className="w-full h-16 bg-gradient-to-r from-blue-100 to-blue-50 rounded-xl flex items-center justify-center"><MessageCircle size={32} className="text-blue-500" /></div>,
    },
    {
      icon: Lock,
      title: 'Privacy by Default',
      desc: 'Granular contact visibility. GDPR export/delete. Zero third-party trackers.',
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
      desc: 'English & Maltese   not auto-translated. Proper RTL-ready architecture.',
      metric: '2 languages',
      visual: <div className="w-full h-16 bg-gradient-to-r from-violet-100 to-violet-50 rounded-xl flex items-center justify-center"><Globe size={32} className="text-violet-500" /></div>,
    },
  ];

  const categories = [
    { slug: 'property', name: 'Property', icon: Building2, sub: 'Rent & Buy • Commercial • Land', color: 'bg-blue-100 text-blue-600' },
    { slug: 'cars-vehicles', name: 'Cars & Vehicles', icon: Car, sub: 'Cars • Motorcycles • Parts', color: 'bg-emerald-100 text-emerald-600' },
    { slug: 'electronics', name: 'Electronics', icon: Laptop, sub: 'Phones • Laptops • Gaming', color: 'bg-violet-100 text-violet-600' },
    { slug: 'home-garden', name: 'Home & Garden', icon: Home, sub: 'Furniture • Appliances • Decor', color: 'bg-amber-100 text-amber-600' },
    { slug: 'fashion', name: 'Fashion', icon: Heart, sub: 'Clothing • Shoes • Watches', color: 'bg-rose-100 text-rose-600' },
    { slug: 'jobs', name: 'Jobs', icon: Briefcase, sub: 'iGaming • Tech • Hospitality', color: 'bg-indigo-100 text-indigo-600' },
    { slug: 'services', name: 'Services', icon: Wrench, sub: 'Trades • Tutoring • Freelance', color: 'bg-orange-100 text-orange-600' },
    { slug: 'pets-accessories', name: 'Pets & Accessories', icon: PawPrint, sub: 'Adoption • Food • Accessories', color: 'bg-pink-100 text-pink-600' },
    { slug: 'baby-kids', name: 'Baby & Kids', icon: Baby, sub: 'Equipment • Toys • Clothing', color: 'bg-cyan-100 text-cyan-600' },
    { slug: 'hobbies-sports', name: 'Hobbies & Sports', icon: Dumbbell, sub: 'Fitness • Outdoor • Collecting', color: 'bg-teal-100 text-teal-600' },
  ];

  const comparison = [
    { feature: 'Village-Level Search (68 localities)', suq: true, others: false },
    { feature: '500+ Structured Attributes', suq: true, others: false },
    { feature: 'Rent vs Buy Split for Property', suq: true, others: false },
    { feature: 'iGaming Job Fields (Stack, Visa, Remote)', suq: true, others: false },
    { feature: 'Price Drop History & Alerts', suq: true, others: false },
    { feature: 'Built-In Offer Negotiation', suq: true, others: false },
    { feature: 'Seller Ratings & Sales History', suq: true, others: false },
    { feature: 'Granular Privacy Controls', suq: true, others: false },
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
                <Award size={16} /> {tr('Malta\'s #1 Local Marketplace   Built Different','L-Aqwa Suq Lokali ta’ Malta   Differenti differenti')}
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-white mb-6 tracking-tight leading-tight animate-fade-in-up" style={{ animationDelay: '100ms' }}>{tr("The Marketplace")}<br />
                <span className="text-white/90">{tr('Malta Deserves','li Jixirqilha Malta')}</span>
              </h1>
              <p className="text-xl sm:text-2xl text-white/80 max-w-3xl mx-auto leading-relaxed mb-10 animate-fade-in-up" style={{ animationDelay: '200ms' }}>{tr("Verified sellers. Hyper-local search. Smart structured listings. Zero trackers. Free forever.")}</p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
                <Link to="/create-listing" className="inline-flex items-center gap-2 bg-white text-maltablue font-semibold px-8 py-4 rounded-xl hover:bg-gray-100 transition-all hover:scale-105 shadow-lg animate-fade-in-up" style={{ animationDelay: '300ms' }}>{tr("Post Free Ad")}<ArrowRight size={20} />
                </Link>
                <Link to="/categories" className="inline-flex items-center gap-2 border-2 border-white/30 text-white font-semibold px-8 py-4 rounded-xl hover:bg-white/10 transition-all hover:scale-105 animate-fade-in-up" style={{ animationDelay: '400ms' }}>
                  {tr('Browse Categories','Fittex fil-Kategoriji')}
                </Link>
              </div>
              {/* Trust badges */}
              <div className="flex flex-wrap items-center justify-center gap-6 text-white/80 text-sm">
                <div className="flex items-center gap-2 animate-fade-in-up animate-float-slow" style={{ animationDelay: '500ms' }}><CheckCircle size={16} className="text-emerald-300" /><span>{tr('Free listings   no hidden fees','Reklami b’xejn   ebda spejjeż moħbija')}</span></div>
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
                  <div className="text-sm text-gray-500 mt-1">{tr(stat.label)}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Categories - Visual Grid */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-gray-50">
          <div className="mx-auto max-w-6xl">
            <header className="text-center max-w-3xl mx-auto mb-12">
              <h2 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-6">{tr('10 Categories, 75+ Subcategories','10 kategoriji, aktar minn 75 subkategorija')}</h2>
              <p className="text-lg text-gray-600 leading-relaxed">{tr('Purpose-built fields for every category   no generic descriptions.','Oqsma mfassla għal kull kategorija   mhux deskrizzjonijiet ġeneriċi.')}</p>
            </header>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {categories.map((cat, idx) => (
                <Link key={cat.slug} to={`/category/${cat.slug}`} className="group bg-white rounded-2xl p-5 border border-gray-100 hover:border-transparent hover:shadow-xl transition-all duration-300 text-center animate-fade-in-up" style={{ animationDelay: `${idx * 50}ms` }}>
                  <div className={`w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-3 transition-colors ${cat.color} animate-float-slow`}>
                    <cat.icon size={28} />
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-maltablue transition-colors">{tr(cat.name)}</h3>
                  <p className="text-xs text-gray-500">{tr(cat.sub)}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Why Suq */}
        <section className="bg-white px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="mx-auto max-w-6xl">
            <header className="mx-auto mb-10 max-w-3xl text-center">
              <h2 className="mb-4 text-3xl font-bold text-gray-900 lg:text-4xl">{tr('Why Suq Beats Every Alternative','Għaliex Suq Huwa Aħjar mill-Alternattivi')}</h2>
              <p className="text-lg leading-relaxed text-gray-600">{tr('We studied how Maltese people actually trade   then built for that reality.','Studjajna kif in-nies f’Malta jixtru u jbigħu   u bnejna pjattaforma għal dan.')}</p>
            </header>
            <div className="grid gap-6 md:grid-cols-3">
              {whySuq.map((item, idx) => (
                <article key={idx} className="flex flex-col rounded-2xl border border-gray-100 bg-gray-50 p-6 shadow-sm animate-fade-in-up" style={{ animationDelay: `${idx * 100}ms` }}>
                  <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-maltablue/10">
                    <item.icon size={25} className="text-maltablue" />
                  </div>
                  <h3 className="mb-1 text-xl font-bold text-gray-900">{tr(item.title)}</h3>
                  <p className="mb-5 text-sm font-medium text-maltablue">{tr(item.subtitle)}</p>
                  <div className="mt-auto">{item.visual}</div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Seller verification levels */}
        <section className="py-20 lg:py-24 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-white to-emerald-50/50">
          <div className="mx-auto max-w-6xl">
            <header className="mx-auto mb-12 max-w-3xl text-center">
              <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-maltablue/10 px-4 py-2 text-sm font-semibold text-maltablue"><ShieldCheck size={16} /> {tr("The Suq Trust System","Is-Sistema ta’ Fiduċja ta’ Suq")}</span>
              <h2 className="mb-4 text-3xl font-bold text-gray-900 lg:text-4xl">{tr('Two badges. Two different meanings.','Żewġ badges. Żewġ tifsiriet differenti.')}</h2>
              <p className="text-lg leading-relaxed text-gray-600">{tr('Email verification confirms account ownership. Trusted Seller recognises people who consistently complete great transactions on Suq.','Il-verifika tal-email tikkonferma l-aċċess għall-kont. Il-badge Bejjiegħ Fdat tirrikonoxxi lil min iwettaq tranżazzjonijiet tajbin b’mod konsistenti fuq Suq.')}</p>
            </header>

            <div className="grid gap-6 lg:grid-cols-2">
              <article className="rounded-3xl border border-blue-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700"><CheckCircle size={30} /></div>
                  <div><p className="text-xs font-bold uppercase tracking-wider text-blue-700">{tr("Level 1")}</p><h3 className="text-2xl font-bold text-gray-900">{tr('Email Verified','Email Verifikata')}</h3></div>
                </div>
                <p className="mb-5 text-gray-600">{tr("A basic account security check. The member has confirmed they can access the email address linked to their Suq account.")}</p>
                <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950"><strong>{tr('How to get it','Kif tiksebha')}</strong><p className="mt-1">{tr("Open the verification email from Suq and follow the confirmation link. Google sign-ins with a verified email are recognised too.")}</p></div>
                <p className="mt-4 text-xs text-gray-500">{tr("This badge does not mean Suq has checked a seller's identity, products or transaction history.")}</p>
              </article>

              <article className="rounded-3xl border border-emerald-200 bg-white p-7 shadow-sm">
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700"><Award size={30} /></div>
                  <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{tr("Level 2")}</p><h3 className="text-2xl font-bold text-gray-900">{tr('Trusted Seller','Bejjiegħ Fdat')}</h3></div>
                </div>
                <p className="mb-5 text-gray-600">{tr("An earned recognition automatically awarded when a seller demonstrates a consistent record of successful transactions.")}</p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><CheckCircle size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">{tr("At least 5 completed sales on Suq")}</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><Star size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">{tr("At least 5 buyer reviews, averaging 4.8/5 or higher")}</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><Clock size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">{tr("Account has been active for at least 30 days")}</span></div>
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3"><ShieldCheck size={19} className="shrink-0 text-emerald-600" /><span className="text-sm font-medium text-gray-800">{tr("Account is in good standing and not suspended")}</span></div>
                </div>
                <p className="mt-4 text-xs text-gray-500">{tr("Suq checks these conditions automatically. The badge can be removed if the account no longer meets the standards.")}</p>
              </article>
            </div>

            <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-6 text-center">
              <p className="font-semibold text-gray-900">{tr("The journey to becoming a Trusted Seller")}</p>
              <div className="mt-5 grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
                <div className="rounded-xl bg-gray-50 p-4"><MailCheck size={25} className="mx-auto mb-2 text-blue-600" /><p className="text-sm font-semibold text-gray-900">{tr("Verify email")}</p><p className="mt-1 text-xs text-gray-500">{tr("Secure your account")}</p></div>
                <ArrowRight className="mx-auto hidden text-gray-300 sm:block" />
                <div className="rounded-xl bg-gray-50 p-4"><ShoppingBag size={25} className="mx-auto mb-2 text-maltablue" /><p className="text-sm font-semibold text-gray-900">{tr("Complete sales")}</p><p className="mt-1 text-xs text-gray-500">{tr("Build a proven history")}</p></div>
                <ArrowRight className="mx-auto hidden text-gray-300 sm:block" />
                <div className="rounded-xl bg-emerald-50 p-4"><Award size={25} className="mx-auto mb-2 text-emerald-600" /><p className="text-sm font-semibold text-emerald-900">{tr("Earn Trusted Seller")}</p><p className="mt-1 text-xs text-emerald-700">{tr("Meet every requirement")}</p></div>
              </div>
              <p className="mt-4 text-xs text-gray-500">{tr("Badges are signals of account and marketplace activity, not a guarantee of any transaction.")}</p>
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
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{tr(feature.title)}</h3>
                    <p className="text-gray-600 text-sm leading-relaxed mb-3">{tr(feature.desc)}</p>
                    <div className="flex items-center gap-2 text-xs font-medium text-maltablue bg-maltablue/5 px-3 py-1.5 rounded-full inline-block group-hover:bg-maltablue/10 transition-colors">
                      {tr(feature.metric)}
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
              <p className="text-lg text-gray-600 leading-relaxed">{tr('Feature-by-feature against generic classifieds in Malta.','Tqabbil tal-karatteristiċi ma’ siti ta’ reklami ġeneriċi f’Malta.')}</p>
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
                      <td className="px-4 py-3 text-gray-700 font-medium">{tr(row.feature)}</td>
                      <td className="px-4 py-3 text-center"><CheckCircle size={20} className="text-suqemerald mx-auto animate-pulse-glow" /></td>
                      <td className="px-4 py-3 text-center"><svg className="w-5 h-5 text-gray-300 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-20 lg:py-28 px-4 sm:px-6 lg:px-8 bg-maltablue animate-fade-in-up">
          <div className="mx-auto max-w-4xl text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm text-white/90 text-sm font-medium mb-6 animate-float-gentle">
              <ArrowRight size={14} />{tr("Built for Malta, by people who know Malta")}</div>
            <h2 className="text-3xl lg:text-4xl font-bold text-white mb-6">{tr('Ready to Trade the Smart Way?','Lest/a biex tinnegozja b’mod aktar intelliġenti?')}</h2>
            <p className="text-lg text-white/80 mb-10 max-w-2xl mx-auto">{tr('Free to list. Free to browse. Built for Malta. No catch.','Tista’ tippubblika u tfittex b’xejn. Mibni għal Malta. Bla kundizzjonijiet.')}</p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link to="/create-listing" className="inline-flex items-center gap-2 bg-white text-maltablue font-semibold px-8 py-4 rounded-xl hover:bg-gray-100 transition-colors shadow-lg hover:scale-105 animate-float-gentle">{tr("Post Your First Ad Free")}<ArrowRight size={20} />
              </Link>
              <Link to="/categories" className="inline-flex items-center gap-2 border-2 border-white/30 text-white font-semibold px-8 py-4 rounded-xl hover:bg-white/10 transition-all hover:scale-105">{tr("Explore Categories")}</Link>
            </div>
            <p className="mt-6 text-sm text-white/60">Questions? <a href="/contact" className="text-white hover:underline font-medium">{tr('Contact us','Ikkuntattjana')}</a>   real humans reply within hours.</p>
          </div>
        </section>

        {/* Footer */}
        <section className="bg-gray-900 text-white py-16 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl text-center">
            <p className="text-gray-300 text-lg max-w-2xl mx-auto mb-8">{tr("Built for Malta, by people who know Malta. From Valletta to Victoria   designed for how people actually buy and sell here.")}</p>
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