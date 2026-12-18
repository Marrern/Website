import { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { ArrowRight, AtSign, Building2, CheckCircle2, ChevronDown, HelpCircle, Lightbulb, Mail, MessageCircle, ShieldAlert, Sparkles, Wrench } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const topics = [
  { id: 'general', icon: MessageCircle, en: 'General question', mt: 'Mistoqsija ġenerali', detail: 'Something you would like to know?', detailMt: 'Xi ħaġa li tixtieq tkun taf?' },
  { id: 'technical', icon: Wrench, en: 'Technical support', mt: 'Għajnuna teknika', detail: 'Something is not working as expected.', detailMt: 'Xi ħaġa mhix qed taħdem kif suppost.' },
  { id: 'business', icon: Building2, en: 'Business enquiries', mt: 'Mistoqsijiet kummerċjali', detail: 'Partnerships, press and collaboration.', detailMt: 'Sħubijiet, midja u kollaborazzjonijiet.' },
  { id: 'feedback', icon: Lightbulb, en: 'Feedback & ideas', mt: 'Suġġerimenti u ideat', detail: 'Help us make SUQ even better.', detailMt: 'Għinna ntejbu SUQ aktar.' },
  { id: 'safety', icon: ShieldAlert, en: 'Safety concern', mt: 'Kwistjoni ta’ sigurtà', detail: 'Report something that needs our attention.', detailMt: 'Irrapporta xi ħaġa li teħtieġ l-attenzjoni tagħna.' },
];

const copy = {
  en: {
    eyebrow: 'WE’RE HERE TO HELP', title: 'Let’s talk.', subtitle: 'A question, an idea, or something we should look into? Pick the topic that fits and send our team a message.',
    emailUs: 'Prefer email?', emailText: 'You can also reach us directly at', response: 'Your message goes straight to the SUQ support inbox.',
    choose: 'What can we help with?', chooseHint: 'Choose the option that best describes your message.',
    yourDetails: 'A little about you', name: 'Your name', email: 'Email address', message: 'Tell us a little more', messageHint: 'Share the details that will help us understand. Please do not include passwords or payment details.',
    placeholderName: 'e.g. Alex Borg', placeholderEmail: 'you@example.com', placeholderMessage: 'How can we help?',
    send: 'Send message', sending: 'Sending…', privacy: 'We’ll only use your details to respond to this enquiry.',
    successTitle: 'Message sent. Thank you!', successText: 'Your message has been delivered to the SUQ support inbox. We’ll be in touch.', another: 'Send another message',
    error: 'We couldn’t send your message. Please try again or email us directly at suqsupport@gmail.com.',
    faqTitle: 'A few quick answers', faqIntro: 'You might find what you need right here.',
    faq: [
      ['I need help with a listing or my account.', 'Choose Technical support and include the listing title or the email linked to your account. Never send us your password.'],
      ['I want to report a suspicious listing or user.', 'Choose Safety concern and include the listing link or profile name, plus a short explanation. You can also use the report option on the listing itself.'],
      ['I have an idea for SUQ.', 'Choose Feedback & ideas. We genuinely welcome suggestions that make buying and selling in Malta easier.'],
    ], back: 'Back to SUQ',
  },
  mt: {
    eyebrow: 'QEGĦDIN HAWN BIEX NGĦINUK', title: 'Ejja nitkellmu.', subtitle: 'Għandek mistoqsija, idea jew xi ħaġa li tixtieq niċċekkjaw? Agħżel is-suġġett u ibgħat messaġġ lit-tim tagħna.',
    emailUs: 'Tippreferi l-email?', emailText: 'Tista’ wkoll tikkuntattjana direttament fuq', response: 'Il-messaġġ tiegħek jasal direttament għand it-tim ta’ appoġġ ta’ SUQ.',
    choose: 'Kif nistgħu ngħinuk?', chooseHint: 'Agħżel l-għażla li tiddeskrivi l-aħjar il-messaġġ tiegħek.',
    yourDetails: 'Ftit informazzjoni dwarek', name: 'Ismek', email: 'Indirizz tal-email', message: 'Għidilna aktar', messageHint: 'Agħtina d-dettalji li jgħinuna nifhmu. Tibgħatx passwords jew dettalji tal-ħlas.',
    placeholderName: 'eż. Alex Borg', placeholderEmail: 'int@example.com', placeholderMessage: 'Kif nistgħu ngħinuk?',
    send: 'Ibgħat il-messaġġ', sending: 'Qed jintbagħat…', privacy: 'Se nużaw id-dettalji tiegħek biss biex inwieġbu għal din il-mistoqsija.',
    successTitle: 'Il-messaġġ intbagħat. Grazzi!', successText: 'Il-messaġġ tiegħek wasal għand it-tim ta’ appoġġ ta’ SUQ. Nikkuntattjawk.', another: 'Ibgħat messaġġ ieħor',
    error: 'Ma rnexxilniex nibagħtu l-messaġġ. Erġa’ pprova jew ibgħatilna email fuq suqsupport@gmail.com.',
    faqTitle: 'Ftit tweġibiet ta’ malajr', faqIntro: 'Forsi ssib it-tweġiba li qed tfittex hawn.',
    faq: [
      ['Għandi bżonn għajnuna b’reklam jew bil-kont tiegħi.', 'Agħżel Għajnuna teknika u inkludi t-titlu tar-reklam jew l-email marbuta mal-kont tiegħek. Qatt tibgħatilna l-password.'],
      ['Irrid nirrapporta reklam jew utent suspettuż.', 'Agħżel Kwistjoni ta’ sigurtà u inkludi l-link tar-reklam jew l-isem tal-profil, flimkien ma’ spjegazzjoni qasira. Tista’ tuża wkoll l-għażla tar-rapport fuq ir-reklam.'],
      ['Għandi idea għal SUQ.', 'Agħżel Suġġerimenti u ideat. Nilqgħu b’qalbna kollha ideat li jagħmlu x-xiri u l-bejgħ f’Malta aktar faċli.'],
    ], back: 'Lura għal SUQ',
  },
};

export default function Contact() {
  const { language } = useLanguage();
  const mt = language === 'mt';
  const c = copy[mt ? 'mt' : 'en'];
  const [topic, setTopic] = useState('general');
  const [form, setForm] = useState({ name: '', email: '', message: '', website: '' });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setStatus('sending');
    setError('');
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      message: form.message.trim(),
      website: '',
      topic: String(topic || 'general').trim().toLowerCase(),
    };

    if (!payload.name) {
      setStatus('error');
      setError(mt ? 'Jekk jogħġbok daħħal ismek.' : 'Please enter your name.');
      return;
    }
    if (!payload.email) {
      setStatus('error');
      setError(mt ? 'Jekk jogħġbok daħħal l-indirizz tal-email tiegħek.' : 'Please enter your email address.');
      return;
    }
    if (payload.message.length < 10) {
      setStatus('error');
      setError(mt ? 'Jekk jogħġbok ikteb messaġġ ta’ mill-inqas 10 karattri.' : 'Please write at least 10 characters in your message.');
      return;
    }

    try {
      await api.post('/contact', payload);
      setStatus('success');
      setForm({ name: '', email: '', message: '', website: '' });
      setTopic('general');
    } catch (requestError) {
      setStatus('error');
      setError(requestError.response?.data?.message || c.error);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl py-4 sm:py-8">
      <Helmet><title>{mt ? 'Ikkuntattjana | SUQ' : 'Contact SUQ | SUQ Malta'}</title><meta name="description" content={mt ? 'Ikkuntattja lit-tim ta’ SUQ għal għajnuna, mistoqsijiet jew suġġerimenti.' : 'Get in touch with the SUQ team for support, questions, business enquiries or feedback.'} /></Helmet>
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#073f39] via-[#07594d] to-[#0b7461] px-6 py-10 text-white shadow-xl sm:px-12 sm:py-14">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full border-[36px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-64 w-64 rounded-full bg-emerald-300/10 blur-2xl" />
        <div className="relative max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-[0.16em] text-emerald-50"><Sparkles size={14} /> {c.eyebrow}</div>
          <h1 className="text-4xl font-black tracking-tight sm:text-6xl">{c.title}</h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-emerald-50/85 sm:text-lg">{c.subtitle}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3 text-sm text-white/85">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2"><Mail size={16} /> {c.emailUs}</span>
            <a href="mailto:suqsupport@gmail.com" className="font-semibold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">suqsupport@gmail.com</a>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          {status === 'success' ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center px-4 text-center">
              <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-700"><CheckCircle2 size={42} /></div>
              <h2 className="text-2xl font-bold text-slate-900">{c.successTitle}</h2>
              <p className="mt-3 max-w-sm leading-7 text-slate-600">{c.successText}</p>
              <button onClick={() => setStatus('idle')} className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#07594d] px-5 py-3 font-semibold text-white transition hover:bg-[#06483f]">{c.another} <ArrowRight size={17} /></button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-7">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{c.choose}</h2><p className="mt-1 text-sm text-slate-500">{c.chooseHint}</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {topics.map(({ id, icon: Icon, en, mt: mtLabel, detail, detailMt }) => (
                    <button key={id} type="button" onClick={() => setTopic(id)} aria-pressed={topic === id} className={`group flex min-h-[104px] items-start gap-3 rounded-2xl border p-4 text-left transition ${topic === id ? 'border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/10' : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-slate-50'}`}>
                      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${topic === id ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600 group-hover:bg-emerald-50 group-hover:text-emerald-700'}`}><Icon size={20} /></span>
                      <span className="min-w-0"><span className="block font-semibold text-slate-900">{mt ? mtLabel : en}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{mt ? detailMt : detail}</span></span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-t border-slate-100 pt-6">
                <h2 className="text-xl font-bold text-slate-900">{c.yourDetails}</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700">{c.name}<input required minLength={1} maxLength={100} autoComplete="name" value={form.name} onChange={update('name')} placeholder={c.placeholderName} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10" /></label>
                  <label className="block text-sm font-medium text-slate-700">{c.email}<input required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={update('email')} placeholder={c.placeholderEmail} className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10" /></label>
                </div>
                <label className="mt-4 block text-sm font-medium text-slate-700">{c.message}<textarea required minLength={10} maxLength={5000} rows={5} value={form.message} onChange={update('message')} placeholder={c.placeholderMessage} className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-base outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10" /></label>
                <p className="mt-2 text-xs leading-5 text-slate-500">{c.messageHint}</p>
                <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={update('website')} className="absolute -left-[10000px] h-px w-px opacity-0" />
              </div>
              {status === 'error' && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700">{error || c.error}</div>}
              <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="max-w-xs text-xs leading-5 text-slate-500">{c.privacy}</p>
                <button type="submit" disabled={status === 'sending'} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#07594d] px-6 py-3 font-semibold text-white shadow-lg shadow-emerald-900/10 transition hover:-translate-y-0.5 hover:bg-[#06483f] disabled:cursor-not-allowed disabled:opacity-60">{status === 'sending' ? c.sending : c.send} <ArrowRight size={17} /></button>
              </div>
            </form>
          )}
        </section>

        <aside className="space-y-6">
          <div className="rounded-3xl bg-slate-50 p-6 sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-emerald-700 shadow-sm"><AtSign size={23} /></div>
            <h2 className="mt-5 text-xl font-bold text-slate-900">{c.emailUs}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{c.emailText}</p>
            <a href="mailto:suqsupport@gmail.com" className="mt-4 inline-flex items-center gap-2 break-all font-semibold text-emerald-800 hover:text-emerald-950">suqsupport@gmail.com <ArrowRight size={16} /></a>
            <p className="mt-4 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">{c.response}</p>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2"><HelpCircle className="text-emerald-700" size={21} /><h2 className="text-xl font-bold text-slate-900">{c.faqTitle}</h2></div>
            <p className="mt-2 text-sm text-slate-500">{c.faqIntro}</p>
            <div className="mt-5 divide-y divide-slate-100">
              {c.faq.map(([question, answer]) => <details key={question} className="group py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-800 marker:hidden">{question}<ChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" /></summary><p className="pt-3 text-sm leading-6 text-slate-600">{answer}</p></details>)}
            </div>
          </div>
          <Link to="/" className="inline-flex items-center gap-2 px-1 text-sm font-semibold text-emerald-800 hover:text-emerald-950"><ArrowRight className="rotate-180" size={16} /> {c.back}</Link>
        </aside>
      </div>
    </div>
  );
}
