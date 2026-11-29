import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { 
    User, Lock, Eye, EyeOff, ShieldCheck, CheckCircle2, ArrowRight, 
    Wrench, Sparkles, Server, HardDrive, KeyRound, AlertTriangle, FileText, Package
} from 'lucide-react';

export default function Login() {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isCapsLock, setIsCapsLock] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const { login } = useAuth();
    const navigate = useNavigate();

    const handleKeyActivity = (e) => {
        if (e.getModifierState) {
            setIsCapsLock(e.getModifierState('CapsLock'));
        }
    };

    const handleQuickFill = (u, p) => {
        setUsername(u);
        setPassword(p);
        setError('');
    };

    const handleSubmit = async (e, force = false) => {
        if (e) e.preventDefault();
        if (!username || !password) {
            setError('Please enter both username and password.');
            return;
        }

        setError('');
        setLoading(true);

        try {
            const res = await login(username, password, force);
            if (res.success) {
                navigate('/');
            } else if (res.alreadyLoggedIn) {
                const confirmLogout = window.confirm(
                    "You are currently logged in on another device or tab. Do you want to terminate that session and log in here?"
                );
                if (confirmLogout) {
                    await handleSubmit(null, true);
                }
            } else {
                setError(res.error || 'Invalid username or password');
            }
        } catch (err) {
            setError(err.message || 'Server connection error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-container">
            <div className="login-shell">
                
                {/* ── LEFT: INTERACTIVE LOGIN FORM ── */}
                <div className="login-form-side">
                    {/* Brand Header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.75rem' }}>
                        <img 
                            src="/logo.png" 
                            alt="Hypertech Digital Logo" 
                            style={{ 
                                height: '48px', 
                                width: '48px', 
                                borderRadius: '12px', 
                                boxShadow: '0 4px 14px rgba(53, 167, 230, 0.25)',
                                objectFit: 'cover'
                            }} 
                        />
                        <div>
                            <h2 style={{ margin: 0, color: 'var(--accent)', fontSize: '1.45rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
                                Hyper-CSR
                            </h2>
                            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: '500' }}>
                                Service Management & Billing
                            </p>
                        </div>
                    </div>

                    <div style={{ marginBottom: '1.5rem' }}>
                        <h3 style={{ margin: '0 0 4px 0', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                            Welcome back
                        </h3>
                        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.86rem' }}>
                            Sign in to access repair requests, inventory & proforma invoices.
                        </p>
                    </div>

                    {/* Error Banner */}
                    {error && (
                        <div style={{ 
                            color: '#cf6679', 
                            background: 'rgba(207, 102, 121, 0.12)', 
                            border: '1px solid rgba(207, 102, 121, 0.3)',
                            padding: '0.65rem 0.85rem', 
                            borderRadius: '8px', 
                            fontSize: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            marginBottom: '1.25rem' 
                        }}>
                            <AlertTriangle size={16} />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Caps Lock Alert */}
                    {isCapsLock && (
                        <div style={{ 
                            color: '#d97706', 
                            background: 'rgba(245, 158, 11, 0.12)', 
                            border: '1px solid rgba(245, 158, 11, 0.3)',
                            padding: '0.5rem 0.75rem', 
                            borderRadius: '6px', 
                            fontSize: '0.8rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            marginBottom: '1rem' 
                        }}>
                            <KeyRound size={15} />
                            <span>Caps Lock is ON</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>
                        {/* Username Input */}
                        <div style={{ marginBottom: '1.25rem' }}>
                            <label style={{ display: 'block', marginBottom: '0.45rem', fontSize: '0.83rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                                Username
                            </label>
                            <div className="login-input-group">
                                <span className="login-input-icon">
                                    <User size={18} />
                                </span>
                                <input 
                                    type="text" 
                                    value={username} 
                                    onChange={e => setUsername(e.target.value)} 
                                    onKeyDown={handleKeyActivity}
                                    onKeyUp={handleKeyActivity}
                                    placeholder="Enter your username" 
                                    required 
                                    autoComplete="username"
                                />
                            </div>
                        </div>

                        {/* Password Input */}
                        <div style={{ marginBottom: '1.25rem' }}>
                            <label style={{ display: 'block', marginBottom: '0.45rem', fontSize: '0.83rem', fontWeight: '600', color: 'var(--text-primary)' }}>
                                Password
                            </label>
                            <div className="login-input-group">
                                <span className="login-input-icon">
                                    <Lock size={18} />
                                </span>
                                <input 
                                    type={showPassword ? 'text' : 'password'} 
                                    value={password} 
                                    onChange={e => setPassword(e.target.value)} 
                                    onKeyDown={handleKeyActivity}
                                    onKeyUp={handleKeyActivity}
                                    placeholder="Enter your password" 
                                    required 
                                    autoComplete="current-password"
                                />
                                <button
                                    type="button"
                                    className="login-password-toggle"
                                    onClick={() => setShowPassword(!showPassword)}
                                    title={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>
                        </div>

                        {/* Quick Demo Fill Helper */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '8px' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                                Quick sign-in:
                            </span>
                            <button
                                type="button"
                                onClick={() => handleQuickFill('admin', 'password123')}
                                style={{
                                    background: 'rgba(53, 167, 230, 0.08)',
                                    border: '1px solid rgba(53, 167, 230, 0.3)',
                                    color: 'var(--accent)',
                                    padding: '3px 8px',
                                    borderRadius: '5px',
                                    fontSize: '0.75rem',
                                    fontWeight: '600',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    transition: 'all 0.15s ease'
                                }}
                            >
                                <Sparkles size={12} /> Fill Admin Credentials
                            </button>
                        </div>

                        {/* Login Button */}
                        <button 
                            type="submit" 
                            disabled={loading}
                            style={{ 
                                width: '100%', 
                                padding: '0.85rem', 
                                borderRadius: '8px', 
                                background: 'var(--accent)', 
                                color: '#000', 
                                border: 'none', 
                                fontWeight: 'bold', 
                                fontSize: '1rem', 
                                cursor: loading ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px',
                                transition: 'all 0.2s ease',
                                boxShadow: '0 4px 14px rgba(53, 167, 230, 0.3)'
                            }}
                            onMouseEnter={e => { if (!loading) e.currentTarget.style.background = '#2893ce'; }}
                            onMouseLeave={e => { if (!loading) e.currentTarget.style.background = 'var(--accent)'; }}
                        >
                            {loading ? (
                                <>Signing in...</>
                            ) : (
                                <>
                                    Sign In <ArrowRight size={18} />
                                </>
                            )}
                        </button>
                    </form>

                    {/* Footer Info */}
                    <div style={{ marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                        <ShieldCheck size={14} color="#10b981" />
                        <span>Protected by strict SSL/TLS encryption</span>
                    </div>
                </div>

                {/* ── RIGHT: DESKTOP FEATURE & STATUS SHOWCASE ── */}
                <div className="login-showcase-side">
                    {/* Top Tag & Header */}
                    <div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(53, 167, 230, 0.15)', border: '1px solid rgba(53, 167, 230, 0.3)', padding: '4px 10px', borderRadius: '20px', fontSize: '0.78rem', color: '#7dd3fc', fontWeight: 'bold', marginBottom: '1.25rem' }}>
                            <Sparkles size={13} />
                            <span>Hyper-CSR Production Suite v2.0</span>
                        </div>

                        <h2 style={{ margin: '0 0 0.75rem 0', color: '#ffffff', fontSize: '1.75rem', fontWeight: '800', lineHeight: 1.25 }}>
                            Streamlined Hardware Service & Invoicing
                        </h2>
                        <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '2rem' }}>
                            Engineered for high-throughput computer repair centers, hardware sales, and GST proforma quotations.
                        </p>

                        {/* Interactive Feature Cards */}
                        <div className="login-feature-card">
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                                <div style={{ background: 'rgba(53, 167, 230, 0.2)', padding: '8px', borderRadius: '8px', color: '#38bdf8' }}>
                                    <Wrench size={20} />
                                </div>
                                <div>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#f1f5f9' }}>
                                        CSR Service Queue & Diagnostics
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4 }}>
                                        Real-time intake tracking, diagnostic history, technician assignment & customer notification workflows.
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="login-feature-card">
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                                <div style={{ background: 'rgba(16, 185, 129, 0.2)', padding: '8px', borderRadius: '8px', color: '#34d399' }}>
                                    <FileText size={20} />
                                </div>
                                <div>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#f1f5f9' }}>
                                        GST Proforma Invoicing & A4 Reports
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4 }}>
                                        One-click estimates for in-shop devices, custom PC builds, live GST calculations & bank QR codes.
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="login-feature-card">
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                                <div style={{ background: 'rgba(245, 158, 11, 0.2)', padding: '8px', borderRadius: '8px', color: '#fbbf24' }}>
                                    <Package size={20} />
                                </div>
                                <div>
                                    <div style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#f1f5f9' }}>
                                        Inventory & Stock Control
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4 }}>
                                        Integrated catalog of replacement spares, components, HSN codes, cost margins & stock tracking.
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Bottom Live System Health Pill */}
                    <div style={{ 
                        background: 'rgba(0, 0, 0, 0.25)', 
                        border: '1px solid rgba(255, 255, 255, 0.08)', 
                        padding: '0.75rem 1rem', 
                        borderRadius: '8px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.78rem',
                        color: '#94a3b8',
                        marginTop: '1.5rem'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="status-dot-pulse"></span>
                            <span style={{ color: '#e2e8f0', fontWeight: '600' }}>Server: Debian Linux (Online)</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Server size={14} color="#38bdf8" />
                            <span>PostgreSQL Connected</span>
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
}
