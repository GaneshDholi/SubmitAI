import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { FileUp, LayoutGrid, LogIn, Menu, MessageSquareText, Sparkles, X } from 'lucide-react';
import { getCurrentUser } from '../services/api';

const Navbar = () => {
  const user = getCurrentUser();
  const [open, setOpen] = useState(false);

  const closeMenu = () => setOpen(false);

  return (
    <nav className={`nav unified-nav ${open ? 'menu-open' : ''}`}>
      <div className="nav-top-row">
        <Link className="brand" to="/" onClick={closeMenu}>
          <span className="brand-mark">
            <Sparkles size={20} />
          </span>
          <span>Lumina AI</span>
        </Link>

        <button
          className="nav-menu-toggle"
          type="button"
          aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>

      <div className="nav-links">
        <NavLink className="nav-link" to="/dashboard" onClick={closeMenu}><LayoutGrid size={16} /> Dashboard</NavLink>
        <NavLink className="nav-link" to="/upload" onClick={closeMenu}><FileUp size={16} /> Upload</NavLink>
        <NavLink className="nav-link" to="/chat" onClick={closeMenu}><MessageSquareText size={16} /> Chat</NavLink>
        <NavLink className="nav-link" to="/summaries" onClick={closeMenu}><Sparkles size={16} /> Summaries</NavLink>
        {user ? (
          <NavLink className="profile-nav" to="/settings" title="Account" onClick={closeMenu}>
            <span>{initials(user.name || user.email)}</span>
            <strong>{user.name || user.email}</strong>
          </NavLink>
        ) : (
          <NavLink className="btn primary small" to="/login" onClick={closeMenu}><LogIn size={16} /> Login</NavLink>
        )}
      </div>
    </nav>
  );
};

const initials = (value = '') => value
  .split(/[ @._-]+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0]?.toUpperCase())
  .join('') || 'U';

export default Navbar;
