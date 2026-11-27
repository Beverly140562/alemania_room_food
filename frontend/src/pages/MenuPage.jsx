import React, { useEffect, useState } from 'react';
import { request } from '../api';
import { money } from '../money';

function MenuPage() {
  const [menu, setMenu] = useState({ categories: [], items: [] });
  const [cart, setCart] = useState({});
  const [category, setCategory] = useState('all');
  const [guest, setGuest] = useState({
    guest_name: '',
    room_number: '',
    delivery_location: '',
    special_instructions: '',
  });
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request('/menu').then(setMenu).catch(e => setMessage(e.message));
  }, []);

  const items = menu.items.filter(i => category === 'all' || i.category_id === category);
  const cartItems = Object.entries(cart).filter(([, q]) => q > 0);
  const total = cartItems.reduce(
    (sum, [id, q]) => sum + Number(menu.items.find(i => i.id === id)?.price || 0) * q,
    0
  );

  const change = (id, delta) =>
    setCart(c => ({ ...c, [id]: Math.max(0, Math.min(20, (c[id] || 0) + delta)) }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    setIsSuccess(false);
    try {
      const result = await request('/orders', {
        method: 'POST',
        body: JSON.stringify({
          ...guest,
          items: cartItems.map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
        }),
      });
      setMessage(
        `Order submitted! Reference: ${result.order.order_reference}. Total ${money(result.order.total)}. Payment: Cash.`
      );
      setIsSuccess(true);
      setCart({});
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
      // The message is at the top of the page; bring it into view
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <main className="container">
      {/* Hero */}
      <section className="hero">
        <div>
          <p className="eyebrow">ALEMANIA PLAZA HOTEL</p>
          <h1>Good food,<br />delivered to your room.</h1>
          <p>Browse the menu and order room service with ease.</p>
        </div>
        <div className="hero-art">🍽️</div>
      </section>

      {message && <div className={isSuccess ? 'success-notice' : 'notice'}>{message}</div>}

      <div className="layout">
        {/* Menu */}
        <section>
          <div className="section-head">
            <h2>Our menu</h2>
            <span>Freshly prepared</span>
          </div>

          <div className="filters">
            <button className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>All</button>
            {menu.categories.map(c => (
              <button key={c.id} className={category === c.id ? 'active' : ''} onClick={() => setCategory(c.id)}>
                {c.name}
              </button>
            ))}
          </div>

          <div className="menu-grid">
            {items.map(item => (
              <article className="food-card" key={item.id}>
                <div className="food-image">
                  {item.image_url ? <img src={item.image_url} alt={item.name} /> : <span>🍲</span>}
                </div>
                <div className="food-info">
                  <h3>{item.name}</h3>
                  <p>{item.description || 'Prepared fresh by our kitchen.'}</p>
                  <div className="food-bottom">
                    <strong>{money (item.price)}</strong>
                    <div className="qty">
                      <button aria-label={`Remove one ${item.name}`} onClick={() => change(item.id, -1)}>−</button>
                      <b>{cart[item.id] || 0}</b>
                      <button aria-label={`Add one ${item.name}`} onClick={() => change(item.id, 1)}>+</button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
            {!items.length && <p>No menu items available yet. Ask the administrator to add the approved menu.</p>}
          </div>
        </section>

        {/* Cart + checkout */}
        <aside className="checkout">
          <h2>Your order</h2>

          {cartItems.length ? (
            cartItems.map(([id, q]) => {
              const item = menu.items.find(i => i.id === id);
              return (
                <div className="cart-line" key={id}>
                  <span>{item?.name} × {q}</span>
                  <b>{money(Number(item?.price || 0) * q)}</b>
                </div>
              );
            })
          ) : (
            <p className="muted">Your cart is empty.</p>
          )}

          <div className="total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          <p className="cash-note">Cash payment only • Pay at the hotel collection point.</p>

          <form onSubmit={submit} className="form">
            <label>Guest name
              <input required value={guest.guest_name} onChange={e => setGuest({ ...guest, guest_name: e.target.value })} />
            </label>
            <label>Room number
              <input value={guest.room_number} placeholder="e.g. 204" onChange={e => setGuest({ ...guest, room_number: e.target.value })} />
            </label>
            <label>Other delivery location
              <input value={guest.delivery_location} placeholder="Hotel-approved location" onChange={e => setGuest({ ...guest, delivery_location: e.target.value })} />
            </label>
            <label>Special instructions
              <textarea value={guest.special_instructions} onChange={e => setGuest({ ...guest, special_instructions: e.target.value })} />
            </label>
            <button className="primary full" disabled={!cartItems.length || busy}>
              {busy ? 'Submitting…' : 'Place order'}
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
}

export default MenuPage;