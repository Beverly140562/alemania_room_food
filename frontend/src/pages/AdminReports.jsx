import React, { useEffect, useState } from 'react';
import { request } from '../api';
import { money } from '../money';

const STATUSES = ['Pending', 'Processing', 'Ready', 'Completed'];

// Local date (YYYY-MM-DD); toISOString() would use UTC and show "yesterday"
// in the Philippines before 8:00 AM.
const localToday = () => new Date().toLocaleDateString('en-CA');

function AdminReports({ token }) {
  const [date, setDate] = useState(localToday());
  const [report, setReport] = useState(null);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const [r, l] = await Promise.all([
        request(`/admin/reports/daily?date=${date}`, {}, token),
        request('/admin/audit-logs', {}, token),
      ]);
      setReport(r);
      setLogs(l);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => { load(); }, [token, date]);

  // Round to centavos so floating-point sums don't show ₱0.0000001
  const unpaid = report ? Math.round((report.order_total - report.paid_total) * 100) / 100 : null;

  const stats = [
    { label: 'Orders', value: report?.order_count ?? '—' },
    { label: 'Order total', value: report ? money(report.order_total) : '—' },
    { label: 'Paid cash', value: report ? money(report.paid_total) : '—', accent: true },
    { label: 'Not yet paid', value: report ? money(unpaid) : '—' },
  ];

  return (
    <main className="container">
      <div className="section-head">
        <div>
          <h1>Reports & audit logs</h1>
          <p>Daily order totals, cash receipts, and staff activity.</p>
        </div>
        <label className="date-control">
          Report date
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </label>
      </div>

      {error && <div className="notice">{error}</div>}

      <div className="stats-grid">
        {stats.map(s => (
          <div className={`stat-card${s.accent ? ' accent' : ''}`} key={s.label}>
            <span>{s.label}</span>
            <strong>{s.value}</strong>
          </div>
        ))}
      </div>

      <section className="panel admin-panel">
        <h2>Orders by kitchen status</h2>
        {STATUSES.map(s => (
          <div className="report-row" key={s}>
            <span><i className={`dot s-${s.toLowerCase()}`} />{s}</span>
            <b>{report?.statuses?.[s] || 0}</b>
          </div>
        ))}
      </section>

      <section className="panel admin-panel recent-panel">
        <h2>Recent audit events</h2>
        <div className="table-wrap">
          <div className="audit-table-scroll">
  <table className="audit-table">
    <thead>
      <tr>
        <th>Date</th>
        <th>Action</th>
        <th>Entity</th>
        <th>Entity ID</th>
      </tr>
    </thead>

    <tbody>
      {logs.slice(0, 100).map(l => (
        <tr key={l.id}>
          <td>{new Date(l.created_at).toLocaleString()}</td>
          <td>{l.action}</td>
          <td>{l.entity_type}</td>
          <td className="mono">{l.entity_id || '—'}</td>
        </tr>
      ))}
    </tbody>
  </table>
</div>
          {!logs.length && <p className="muted">No audit events recorded yet.</p>}
        </div>
      </section>
    </main>
  );
}

export default AdminReports;