import { NavLink, useNavigate } from 'react-router-dom'
import { LayoutDashboard, Wrench, PlusCircle, FileText, FilePlus, Sliders, LogOut, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function Sidebar({ isOpen, closeSidebar }) {
    const { logout } = useAuth();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate('/login');
    }

    const handleNavClick = () => {
        closeSidebar();
    };

    return (
        <aside className={`sidebar ${isOpen ? 'open' : 'closed'}`} style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="sidebar-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <img src="/logo.png" alt="Logo" style={{ height: '32px', width: '32px', borderRadius: '6px', objectFit: 'cover' }} />
                    Hyper-CSR
                </div>
                <button className="mobile-close-btn" onClick={closeSidebar} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', padding: 0, cursor: 'pointer' }}>
                    <X size={24} />
                </button>
            </div>
            <nav className="nav-links" style={{ flexGrow: 1, overflowY: 'auto' }}>
                <NavLink to="/" end onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <LayoutDashboard size={20} />
                    Dashboard
                </NavLink>

                <div style={{ padding: '0.75rem 1.5rem 0.25rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8' }}>
                    Service Requests (CSR)
                </div>
                <NavLink to="/service-requests" end onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <Wrench size={20} />
                    Service Request Directory
                </NavLink>
                <NavLink to="/service-requests/new" onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <PlusCircle size={20} />
                    New Service Request
                </NavLink>

                <div style={{ padding: '0.75rem 1.5rem 0.25rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94a3b8' }}>
                    Proforma Invoices (GST)
                </div>
                <NavLink to="/proforma-invoices" end onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <FileText size={20} />
                    Proforma Directory
                </NavLink>
                <NavLink to="/proforma-invoices/new" onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                    <FilePlus size={20} />
                    New Proforma Invoice
                </NavLink>

                <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
                    <NavLink to="/settings" onClick={handleNavClick} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}>
                        <Sliders size={20} />
                        Settings
                    </NavLink>
                </div>
            </nav>
            <div style={{ padding: '0.5rem 1rem', borderTop: '1px solid var(--border-color)' }}>
                <button onClick={handleLogout} className="nav-item" style={{ background: 'transparent', border: 'none', color: '#c53030', width: '100%', cursor: 'pointer', textAlign: 'left', fontWeight: 'bold' }}>
                    <LogOut size={20} style={{ marginRight: '10px', verticalAlign: 'middle' }} />
                    <span style={{ verticalAlign: 'middle' }}>Logout</span>
                </button>
            </div>
        </aside>
    )
}
