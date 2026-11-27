import React, { useEffect, useState } from 'react';
import { request } from '../api';

const ROLES = ['kitchen', 'room_service', 'cashier', 'manager', 'admin'];
const roleLabel = r => r.replace('_', ' ');

function AdminStaff({ token }) {
  const blank = { display_name: '', email: '', password: '', role: 'kitchen' };

  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setUsers(await request('/admin/staff', {}, token));
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => { load(); }, [token]);

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('/admin/staff', { method: 'POST', body: JSON.stringify(form) }, token);
      setForm(blank);
      setMessage('Staff account created. The staff member can now sign in using the email and temporary password.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function update(user, changes) {
    setError('');
    setMessage('');
    try {
      await request(`/admin/staff/${user.id}`, { method: 'PATCH', body: JSON.stringify(changes) }, token);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <main className="container">
      <div className="section-head">
        <div>
          <p className="eyebrow muted">ADMINISTRATION</p>
          <h1>Manage staff accounts</h1>
        </div>
        <button onClick={load}>Refresh</button>
      </div>

      {error && <div className="notice">{error}</div>}
      {message && <div className="success-notice">{message}</div>}

      <div className="admin-grid staff-admin-grid">
        {/* 1. Create account */}
        <section className="panel admin-panel">
          <h2>Create staff account</h2>
          <form className="form" onSubmit={create}>
            <label>Staff display name
              <input required value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })} />
            </label>
            <label>Email address
              <input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
            </label>
            <label>Password
              <input type="password" minLength={8} required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
            </label>
            <label>Role
              <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                {ROLES.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </select>
            </label>
            <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
          </form>
        </section>

        {/* 2. Directory */}
        <section className="panel admin-panel">
          <h2>Staff directory ({users.length})</h2>
          <div className="staff-list">
            {users.map(u => (
              <article className="staff-row" key={u.id}>
                <div className="staff-info">
                  <b>Name: {u.display_name}</b> <br></br>
                  <small>Email: {u.email || u.auth_user_id}</small> <br></br>
                  <span className={`active-tag ${u.is_active ? 'yes' : 'no'}`}>{u.is_active ? 'Active' : 'Disabled'}</span> <br></br>
                </div>
                <div className="staff-controls">
                  <select value={u.role} onChange={e => update(u, { role: e.target.value })}>
                    {ROLES.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select> 
                  <button onClick={() => update(u, { is_active: !u.is_active })}>
                    {u.is_active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </article>
            ))}
            {!users.length && <p className="muted">No staff profiles found.</p>}
          </div>
        </section>
      </div>
    </main>
  );
}

export default AdminStaff;