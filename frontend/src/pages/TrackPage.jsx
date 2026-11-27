
import React, { useState } from 'react';
import { request } from '../api';
import { money } from '../money';

function TrackPage() {
  const [roomNumber, setRoomNumber] = useState('');
  const [name, setName] = useState('');
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');

  async function lookup(e) {
    e.preventDefault();
    setError('');
    setOrder(null);

    try {
      const result = await request(
        `/orders/track?room_number=${encodeURIComponent(roomNumber)}&guest_name=${encodeURIComponent(name)}`
      );

      setOrder(result);
    } catch (e) {
      setError(e.message || 'Unable to find order.');
    }
  }

  return (
    <main className="container narrow">
      <h1>Track your order</h1>
      <p>Enter your room number and the guest name used when ordering.</p>

      <form className="panel form" onSubmit={lookup}>
        <label>
          Room Number
          <input
            required
            value={roomNumber}
            onChange={e => setRoomNumber(e.target.value)}
            placeholder="Enter room number"
          />
        </label>

        <label>
          Guest Name
          <input
            required
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Enter guest name"
          />
        </label>

        <button className="primary" type="submit">
          Find Order
        </button>
      </form>

      {error && <div className="notice">{error}</div>}

      {order && (
        <div className="panel order-result">
          <h2>Room {order.room_number}</h2>
          <p>Order Reference: <b>{order.order_reference}</b></p>
          <p>Kitchen: <b>{order.kitchen_status}</b></p>
          <p>Payment: <b>{order.payment_status}</b></p>
          <p>Total: <b>{money(order.total)}</b></p>
        </div>
      )}
    </main>
  );
}

export default TrackPage;
