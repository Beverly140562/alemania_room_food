import React from 'react';
import { Link } from 'react-router-dom';

function Header({ staff, onLogout }) {
  const isAdmin = staff?.role === 'admin';
  const canReports = ['admin', 'manager'].includes(staff?.role);
  return <header className="header"><Link className="brand" to="/">ALEMANIA <span>PLAZA HOTEL</span></Link>
    <nav><Link to="/">Food Menu</Link><Link to="/track">Track Order</Link><Link to="/staff">Staff Queue</Link>
      {canReports && <><Link to="/admin">Dashboard</Link>{isAdmin&&<><Link to="/admin/menu">Menu</Link><Link to="/admin/staff">Manage Staff</Link></>}<Link to="/admin/reports">Reports</Link></>}
      {staff && <button className="small" onClick={onLogout}>Sign out</button>}</nav></header>;
}
export default Header;
