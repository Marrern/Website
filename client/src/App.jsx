import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import MobileBottomNav from './components/MobileBottomNav';
import { PageCardSkeleton } from './components/LoadingSkeletons';
import AppErrorBoundary from './components/AppErrorBoundary';
import Footer from './components/Footer';
import Home from './pages/Home';
import About from './pages/About';
import LegalPage from './pages/LegalPage';
import Contact from './pages/Contact';
import ListingDetail from './pages/ListingDetail';
import JobDetail from './pages/JobDetail';
import CreateListing from './pages/CreateListing';
import MyListings from './pages/MyListings';
import Login from './pages/Login';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Register from './pages/Register';
import VerifyEmail from './pages/VerifyEmail';
import GoogleCallback from './pages/GoogleCallback';
import Profile from './pages/Profile';
import Messages from './pages/Messages';
import CategoryListings from './pages/CategoryListings';
import Categories from './pages/Categories';
import SearchPage from './pages/SearchPage';
import PublicProfile from './pages/PublicProfile';
import Favorites from './pages/Favorites';
import AdminDashboard from './pages/AdminDashboard';
import Notifications from './pages/Notifications';
import Settings from './pages/Settings';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-white px-4 py-8"><div className="mx-auto max-w-5xl space-y-6" role="status" aria-label="Loading SUQ"><div className="h-14 animate-pulse rounded-2xl bg-gray-100" /><PageCardSkeleton count={3} /></div></div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
};

const AdminRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-white px-4 py-8"><div className="mx-auto max-w-5xl space-y-6" role="status" aria-label="Loading SUQ"><div className="h-14 animate-pulse rounded-2xl bg-gray-100" /><PageCardSkeleton count={3} /></div></div>;
  if (!user?.is_admin && !user?.is_owner) return <Navigate to="/profile" replace />;
  return children;
};

function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isMessagesPage = location.pathname === '/messages';

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [location.pathname]);

  if (loading) return <div className="min-h-screen bg-white px-4 py-8"><div className="mx-auto max-w-5xl space-y-6" role="status" aria-label="Loading SUQ"><div className="h-14 animate-pulse rounded-2xl bg-gray-100" /><PageCardSkeleton count={3} /></div></div>;

  return (
    <div className={isMessagesPage ? "messages-app-shell fixed inset-0 flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden overscroll-none" : "min-h-screen flex flex-col"}>
      <Navbar user={user} />
      <main className={isMessagesPage ? 'messages-layout min-h-0 w-full flex-1 overflow-hidden' : 'flex-1 container mx-auto px-4 py-6 pb-24 md:pb-6'}>
        <AppErrorBoundary><Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/:type(terms|privacy|safety)" element={<LegalPage />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/listings/:id" element={<ListingDetail />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/create-listing" element={<ProtectedRoute><CreateListing /></ProtectedRoute>} />
          <Route path="/edit-listing/:id" element={<ProtectedRoute><CreateListing /></ProtectedRoute>} />
          <Route path="/my-listings" element={<ProtectedRoute><MyListings /></ProtectedRoute>} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/favorites" element={<ProtectedRoute><Favorites /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="/admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="/users/:id" element={<PublicProfile />} />
          <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/category/:slug" element={<CategoryListings />} />
          <Route path="/search" element={<SearchPage />} />
        </Routes></AppErrorBoundary>
      </main>
      {!isMessagesPage && <Footer />}
      <MobileBottomNav />
    </div>
  );
}

export default App;