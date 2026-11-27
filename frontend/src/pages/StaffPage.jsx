import React, { useEffect, useState } from 'react';
import { request } from '../api';
import { authClient } from '../supabase';
import { money } from '../money';

const STATUSES = ['Pending', 'Processing', 'Ready', 'Completed'];

function StaffPage({ staff, setStaff }) {
  const [session, setSession] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('All');
  

  useEffect(() => {
    authClient.auth.getSession().then(({ data }) => setSession(data.session));
  }, []);

  const token = session?.access_token;

  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setSession(data.session);
      const profile = await request('/staff/me', {}, data.session.access_token);
      setStaff(profile.staff);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function load() {
    try {
      const data = await request('/staff/orders', {}, token);
      setOrders(data);
      const profile = await request('/staff/me', {}, token);
      setStaff(profile.staff);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    if (token) load();
  }, [token]);

  async function action(path, method, body) {
    try {
        const options = { method };

        if (body !== undefined) {
        options.body = JSON.stringify(body);
        }

        await request(path, options, token);
        await load();
    } catch (e) {
        setError(e.message);
    }
    }

  // ---------- Sign-in screen ----------
  if (!token) {
    return (
      <main className="container narrow">
        <h1>Staff sign in</h1>
        <p>Authorized hotel staff only.</p>
        {error && <div className="notice">{error}</div>}
        <form className="panel form" onSubmit={login}>
          <label>Email
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label>
  Password

  <div className="password-field">
    <input
      type={showPassword ? 'text' : 'password'}
      required
      value={password}
      onChange={e => setPassword(e.target.value)}
      placeholder="Enter your password"
    />

    <button
      type="button"
      className="password-toggle"
      onClick={() => setShowPassword(prev => !prev)}
    >
      {showPassword ? 'Hide' : 'Show'}
    </button>
  </div>
</label>
          <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </main>
    );
  }

  // ---------- Order queue ----------
  const role = staff?.role;
  const counts = STATUSES.map(s => ({ s, n: orders.filter(o => o.kitchen_status === s).length }));
  const visible = orders.filter(o => filter === 'All' || o.kitchen_status === filter);

  return (
    <main className="container">
      <div className="section-head">
        <div>
          <h1>Staff order queue</h1>
          <h2>Signed in as {staff?.display_name} · {role}</h2>
        </div>
        <button onClick={load}>Refresh</button>
      </div>

      {error && <div className="notice">{error}</div>}

      <div className="stats-grid">
        {counts.map(x => (
          <div className="stat-card" key={x.s}>
            <span>{x.s}</span>
            <strong>{x.n}</strong>
          </div>
        ))}
      </div>

      <div className="filters queue-filters">
        {['All', ...STATUSES].map(s => (
          <button key={s} className={filter === s ? 'active' : ''} onClick={() => setFilter(s)}>{s}</button>
        ))}
      </div>

      <div className="orders">
        {visible.map(o => (
          <article className="panel order-card" key={o.id}>
            <div className="section-head">
              <h3>#{o.order_reference}</h3>
              <span className={`status s-${o.kitchen_status.toLowerCase()}`}>{o.kitchen_status}</span>
            </div>

            <p>
              <b>{o.guest_name}</b> · {o.room_number ? `Room ${o.room_number}` : o.delivery_location || '—'}
            </p>
            <div className="order-items">
  {(o.order_items || []).map(i => (
    <div className="order-item" key={i.id}>
      {(i.image_url_snapshot || i.image_url) ? (
  <img
    src={i.image_url_snapshot || i.image_url}
    alt={i.item_name_snapshot || 'Food item'}
    className="order-item-image"
    onError={(e) => {
      e.currentTarget.style.display = 'none';
    }}
  />
) : (
  <div className="order-item-placeholder">🍽️</div>
)}

      <div className="order-item-details">
        <strong>{i.item_name_snapshot}</strong>
        <span>Quantity: {i.quantity}</span>
      </div>
    </div>
  ))}
</div>
            {o.special_instructions && <p className="instructions">Note: {o.special_instructions}</p>}

            <div className="order-actions">
              <span>{money(o.total)} · {o.payment_status}</span>

              {(role === 'kitchen' || role === 'admin') && (
                <>
                  {o.kitchen_status === 'Pending' && (
                    <button onClick={() => 
                               action(`/staff/orders/${o.id}/kitchen-status`,  'PATCH', {
                                 from: 'Pending', 
                                 status: 'Processing' 
                                 })
                                }>
                      Start Preparing
                    </button>
                  )}
                  {o.kitchen_status === 'Processing' && (
                    <button onClick={() => action(`/staff/orders/${o.id}/kitchen-status`,  'PATCH', {
                                 from: 'Processing', 
                                 status: 'Ready' 
                                 })}>
                      Mark Ready
                    </button>
                  )}
                </>
              )}

              {(role === 'room_service' || role === 'admin') && o.kitchen_status === 'Ready' && (
                <button onClick={() => 
                          action(`/staff/orders/${o.id}/complete`, 'PATCH')}>
                            Complete Delivery
                </button>
              )}

              {(role === 'cashier' || role === 'admin') && o.payment_status === 'Unpaid' && (
                <button onClick={() => action(`/staff/orders/${o.id}/payments`, 'POST', { amount: Number(o.total) })}>
                  Record Cash Paid
                </button>
              )}
            </div>
          </article>
        ))}

        {!visible.length && (
          <div className="panel empty-state">No orders in this status yet. New guest orders will appear here.</div>
        )}
      </div>
    </main>
  );
}

export default StaffPage;