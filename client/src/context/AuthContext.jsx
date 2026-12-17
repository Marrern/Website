import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import api from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [favoritesError, setFavoritesError] = useState(false);
  const favoritesRequestVersion = useRef(0);

  const loadFavorites = useCallback(async () => {
    const requestVersion = ++favoritesRequestVersion.current;
    if (!user?.id) {
      setFavorites([]);
      setFavoritesError(false);
      setFavoritesLoading(false);
      return;
    }

    setFavoritesLoading(true);
    setFavoritesError(false);
    try {
      const response = await api.get('/users/favorites');
      if (requestVersion === favoritesRequestVersion.current) {
        setFavorites(response.data.favorites || []);
      }
    } catch (error) {
      if (requestVersion === favoritesRequestVersion.current) {
        console.error('Failed to load favorites', error);
        setFavoritesError(true);
      }
    } finally {
      if (requestVersion === favoritesRequestVersion.current) {
        setFavoritesLoading(false);
      }
    }
  }, [user?.id]);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  // Keep the user's marketplace presence fresh while they are signed in.
  useEffect(() => {
    if (!user?.id) return undefined;
    const heartbeat = () => {
      if (document.visibilityState === 'visible') {
        api.post('/messages/presence').catch(() => {});
      }
    };
    heartbeat();
    const intervalId = window.setInterval(heartbeat, 30000);
    document.addEventListener('visibilitychange', heartbeat);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', heartbeat);
    };
  }, [user?.id]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      // Verify token with server
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(data => setUser(data.user))
        .catch(() => {
          localStorage.removeItem('token');
          delete axios.defaults.headers.common['Authorization'];
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = (token, userData) => {
    localStorage.setItem('token', token);
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    favoritesRequestVersion.current += 1;
    setFavorites([]);
    setFavoritesLoading(false);
    setFavoritesError(false);
    setUser(userData);
  };

  const logout = () => {
    localStorage.removeItem('token');
    delete axios.defaults.headers.common['Authorization'];
    favoritesRequestVersion.current += 1;
    setFavorites([]);
    setFavoritesLoading(false);
    setFavoritesError(false);
    setUser(null);
  };

  const updateUser = (userData) => {
    setUser((currentUser) => ({ ...currentUser, ...userData }));
  };

  const toggleFavorite = async (listing) => {
    if (!user) throw new Error('Authentication required');

    const requestVersion = favoritesRequestVersion.current;
    const alreadyFavorite = favorites.some((favorite) => favorite.id === listing.id);
    if (alreadyFavorite) {
      await api.delete(`/users/favorites/${encodeURIComponent(listing.id)}`);
      if (requestVersion === favoritesRequestVersion.current) {
        setFavorites((currentFavorites) => currentFavorites.filter((favorite) => favorite.id !== listing.id));
        setFavoritesError(false);
      }
      return false;
    }

    await api.post(`/users/favorites/${encodeURIComponent(listing.id)}`);
    if (requestVersion === favoritesRequestVersion.current) {
      setFavorites((currentFavorites) => (
        currentFavorites.some((favorite) => favorite.id === listing.id)
          ? currentFavorites
          : [listing, ...currentFavorites]
      ));
      setFavoritesError(false);
    }
    return true;
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      favorites,
      favoritesLoading,
      favoritesError,
      loadFavorites,
      toggleFavorite,
      login,
      logout,
      updateUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);