import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error, info) { console.error('SUQ page render failed:', error, info); }
  render() {
    if (this.state.hasError) return (
      <main className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700"><AlertTriangle size={26} /></span>
        <h1 className="text-xl font-semibold text-gray-900">Something went wrong</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">This page ran into an unexpected problem. You can safely try loading it again.</p>
        <button type="button" onClick={() => window.location.reload()} className="btn-primary mt-5"><RefreshCw size={16} className="mr-2" /> Reload page</button>
      </main>
    );
    return this.props.children;
  }
}
