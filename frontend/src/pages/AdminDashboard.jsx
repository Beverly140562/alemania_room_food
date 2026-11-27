import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../api';
import { money } from '../money';

const STATUSES = ['Pending', 'Processing', 'Ready', 'Completed'];
const slug = s => String(s || '').toLowerCase();

// Local date (YYYY-MM-DD). toISOString() uses UTC and would show
// "yesterday" in the Philippines before 8:00 AM.
const localToday = () => new Date().toLocaleDateString('en-CA');

function AdminDashboard({ token, staff }) {
  const [report, setReport] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function load() {
  if (!token) {
    setError('Your session has expired. Please sign in again.');
    return;
  }

  setLoading(true);
  setError('');

  try {
    const reportData = await request(
      `/admin/reports/daily?date=${localToday()}`,
      {},
      token
    );

    setReport(reportData);
  } catch (e) {
    setError(`Daily report: ${e.message}`);
  }

  try {
    const orderData = await request(
      '/staff/orders',
      {},
      token
    );

    setOrders(orderData);
  } catch (e) {
    setError(previous =>
      previous
        ? `${previous} | Recent orders: ${e.message}`
        : `Recent orders: ${e.message}`
    );
  } finally {
    setLoading(false);
  }
}

  useEffect(() => {
  if (token) load();
}, [token]);

  const awaiting = orders.filter(o => o.payment_status === 'Unpaid').length;
  const stats = [
    { label: 'Orders today', value: report?.order_count ?? '—' },
    { label: 'Order value', value: report ? money(report.order_total) : '—' },
    { label: 'Cash collected', value: report ? money(report.paid_total) : '—', accent: true },
    { label: 'Awaiting payment', value: awaiting },
  ];

  return (
    <main className="container">
      <div className="section-head">
        <div>
          <h1>Dashboard</h1>
          <p>Welcome, {staff?.display_name}. Here’s today’s food-service activity.</p>
        </div>
        <button onClick={load} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>

      {error && <div className="notice">{error}</div>}

      <div className="stats-grid admin-stats">
        {stats.map(s => (
          <div className={`stat-card${s.accent ? ' accent' : ''}`} key={s.label}>
            <span>{s.label}</span>
            <strong>{s.value}</strong>
          </div>
        ))}
      </div>

      <div className="admin-grid">
        <section className="panel admin-panel">
          <div className="section-head">
            <h2>Order status</h2>
            <Link to="/staff">Open queue</Link>
          </div>
          {STATUSES.map(s => (
            <div className="report-row" key={s}>
              <span><i className={`dot s-${slug(s)}`} />{s}</span>
              <b>{report?.statuses?.[s] || 0}</b>
            </div>
          ))}
        </section>

        <section className="panel admin-panel">
          <h2>Management tools</h2>
          <div className="admin-links">
            {staff?.role === 'admin' && (
              <>
                <Link to="/admin/menu">
                  <em>🍽️</em>
                  <b>Manage menu</b>
                  <span>Add food, edit prices, set availability</span>
                </Link>
                <Link to="/admin/staff">
                  <em>👥</em>
                  <b>Manage staff</b>
                  <span>Create staff logins and assign roles</span>
                </Link>
              </>
            )}
            <Link to="/admin/reports">
              <em>📊</em>
              <b>Reports and audit</b>
              <span>Daily totals and recent activity</span>
            </Link>
          </div>
        </section>
      </div>

      <section className="panel admin-panel recent-panel">
        <div className="section-head">
          <h2>Recent orders</h2>
          <Link to="/staff">View all</Link>
        </div>
        {orders.slice(0, 6).map(o => (
          <div className="report-row" key={o.id}>
            <span className="order-line">
              <b>{o.order_reference}</b> · {o.guest_name}
              <small>
                <span className={`pill s-${slug(o.kitchen_status)}`}>{o.kitchen_status}</span>
                <span className={`pill p-${slug(o.payment_status)}`}>{o.payment_status}</span>
              </small>
            </span>
            <b>{money(o.total)}</b>
          </div>
        ))}
        {!orders.length && <p className="muted">No orders yet. New orders will appear here.</p>}
      </section>
    </main>
  );
}

export default AdminDashboard;