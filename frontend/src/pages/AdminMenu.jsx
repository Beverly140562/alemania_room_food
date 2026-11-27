import React, { useEffect, useState } from 'react';
import { request } from '../api';
import { money } from '../money';

function AdminMenu({ token }) {
  const blank = {
    name: '',
    description: '',
    category_id: '',
    price: '',
    image_url: '',
    is_available: true,
    is_active: true,
  };

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [catName, setCatName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');

  async function load() {
    try {
      const [c, i] = await Promise.all([
        request('/admin/categories', {}, token),
        request('/admin/menu-items', {}, token),
      ]);
      setCategories(c);
      setItems(i);
      if (!form.category_id && c.length) setForm(f => ({ ...f, category_id: c[0].id }));
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, [token]);

  async function save(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const payload = { ...form, price: Number(form.price) };
      await request(
        editing ? `/admin/menu-items/${editing}` : '/admin/menu-items',
        { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) },
        token
      );
      setMessage(editing ? 'Menu item updated.' : 'Menu item added.');
      setForm({ ...blank, category_id: categories[0]?.id || '' });
      setEditing(null);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  function edit(item) {
    setEditing(item.id);
    setMessage('');
    setForm({
      name: item.name,
      description: item.description || '',
      category_id: item.category_id,
      price: String(item.price),
      image_url: item.image_url || '',
      is_available: item.is_available,
      is_active: item.is_active,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function toggle(item, field) {
    try {
      await request(
        `/admin/menu-items/${item.id}`,
        { method: 'PATCH', body: JSON.stringify({ [field]: !item[field] }) },
        token
      );
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function addCategory(e) {
  e.preventDefault();

  const name = catName.trim();

  if (!name) {
    setError('Please enter a category name.');
    return;
  }

  setError('');
  setMessage('');

  try {
    const created = await request(
      '/admin/categories',
      {
        method: 'POST',
        body: JSON.stringify({
          name,
          sort_order: categories.length,
        }),
      },
      token
    );

    setCatName('');

    await load();

    setForm(f => ({
      ...f,
      category_id: created.id,
    }));

    setMessage(`Category "${name}" created successfully.`);
  } catch (e) {
    setError(e.message || 'Failed to create category.');
  }

}

const filteredItems = items.filter(item =>
  filterCategory === 'all' || item.category_id === filterCategory
);

  return (
    <main className="container">
      <div className="section-head">
        <div>
          <p className="eyebrow muted">ADMINISTRATION</p>
          <h1>Manage food menu</h1>
          <p>Add menu items, update prices, and control availability.</p>
        </div>
        <button onClick={load}>Refresh</button>
      </div>

      {error && <div className="notice">{error}</div>}
      {message && <div className="success-notice">{message}</div>}

      <div className="admin-grid menu-admin-grid">
        {/* 1. Add / edit form + categories */}
        <section className="panel admin-panel">
          <h2>{editing ? 'Edit menu item' : 'Add menu item'}</h2>
          <form className="form" onSubmit={save}>
            <label>Food name
              <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>Category
              <select required value={form.category_id} onChange={e => setForm({ ...form, category_id: e.target.value })}>
                <option value="">Select category</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>Description
              <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
            </label>
            <label>Price (PHP)
              <input type="number" min="0" step="0.01" required value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} />
            </label>
            <label>Image URL (optional)
              <input type="url" value={form.image_url} onChange={e => setForm({ ...form, image_url: e.target.value })} />
            </label>
            <label className="check-label">
              <input type="checkbox" checked={form.is_available} onChange={e => setForm({ ...form, is_available: e.target.checked })} />
              Available to guests
            </label>
            <button className="primary">{editing ? 'Save changes' : 'Add menu item'}</button>
            {editing && (
              <button type="button" onClick={() => { setEditing(null); setForm({ ...blank, category_id: categories[0]?.id || '' }); }}>
                Cancel edit
              </button>
            )}
          </form>

          <hr />

          <h3>Add category</h3>
          <form className="inline-form" onSubmit={addCategory}>
            <input required placeholder="e.g. Drinks" value={catName} onChange={e => setCatName(e.target.value)} />
            <button>Add</button>
          </form>
          <div className="category-chips">
            {categories.map(c => <span key={c.id}>{c.name}</span>)}
          </div>
        </section>

        {/* 2. Items table */}
        <section className="panel admin-panel">
  <div className="section-head">
    <h2>Menu items ({filteredItems.length})</h2>

    <select
      className="menu-category-filter"
      value={filterCategory}
      onChange={e => setFilterCategory(e.target.value)}
    >
      <option value="all">All Categories</option>

      {categories.map(c => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  </div>
          <div className="table-wrap menu-table-scroll">
            <table>
                <thead>
                    <tr>
                        <th>Image</th>
                        <th>Item</th>
                        <th>Price</th>
                        <th>Guest menu</th>
                        <th>Actions</th>
                    </tr>
                </thead>
              <tbody>
                {filteredItems.map(i => (
                  <tr key={i.id}>
                    <td>
                      <img src={i.image_url} alt={i.name} className="admin-menu-image" />
                    </td>
                    <td>
                      <b>{i.name}</b>
                      <small>{categories.find(c => c.id === i.category_id)?.name || 'Category'}</small>
                    </td>
                    <td>{money(i.price)}</td>
                    <td>
                      <span className={`chip${i.is_active && i.is_available ? ' on' : ''}`}>
                        {i.is_active && i.is_available ? 'Available' : 'Hidden'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button onClick={() => edit(i)}>Edit</button>
                        <button onClick={() => toggle(i, 'is_available')}>{i.is_available ? 'Mark unavailable' : 'Make available'}</button>
                        <button onClick={() => toggle(i, 'is_active')}>{i.is_active ? 'Hide' : 'Activate'}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredItems.length && (
  <p className="muted">
    No menu items found in this category.
  </p>
)}
          </div>
        </section>
      </div>
    </main>
  );
}

export default AdminMenu;