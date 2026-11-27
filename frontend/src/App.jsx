import React, { useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { request } from './api';
import { authClient } from './supabase';
import Header from './components/Header';
import MenuPage from './pages/MenuPage';
import TrackPage from './pages/TrackPage';
import StaffPage from './pages/StaffPage';
import AdminDashboard from './pages/AdminDashboard';
import AdminMenu from './pages/AdminMenu';
import AdminStaff from './pages/AdminStaff';
import AdminReports from './pages/AdminReports';

export default function App() {
  const [staff, setStaff] = useState(null);
  const [session, setSession] = useState(null);

  useEffect(() => {
    let alive = true;
    authClient.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) {
        request('/staff/me', {}, data.session.access_token)
          .then(x => { if (alive) setStaff(x.staff); })
          .catch(() => { if (alive) setStaff(null); });
      }
    });
    const { data: { subscription } } = authClient.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        request('/staff/me', {}, nextSession.access_token)
          .then(x => setStaff(x.staff))
          .catch(() => setStaff(null));
      } else setStaff(null);
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  async function logout() {
    await authClient.auth.signOut();
    setStaff(null);
    setSession(null);
  }

  const token = session?.access_token;
  const isAdmin = ['admin', 'manager'].includes(staff?.role);

  return <>
    <Header staff={staff} onLogout={logout} />
    <Routes>
      <Route path="/" element={<MenuPage />} />
      <Route path="/track" element={<TrackPage />} />
      <Route path="/staff" element={<StaffPage staff={staff} setStaff={setStaff} />} />
      <Route path="/admin" element={isAdmin ? <AdminDashboard token={token} staff={staff} /> : <StaffPage staff={staff} setStaff={setStaff} />} />
      <Route path="/admin/menu" element={staff?.role === 'admin' ? <AdminMenu token={token} /> : <StaffPage staff={staff} setStaff={setStaff} />} />
      <Route path="/admin/staff" element={staff?.role === 'admin' ? <AdminStaff token={token} /> : <StaffPage staff={staff} setStaff={setStaff} />} />
      <Route path="/admin/reports" element={isAdmin ? <AdminReports token={token} /> : <StaffPage staff={staff} setStaff={setStaff} />} />
    </Routes>
    <footer>Food Ordering &amp; Room Service · Cash payment · Alemania Plaza Hotel</footer>
  </>;
}
