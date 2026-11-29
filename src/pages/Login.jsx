import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { 
    User, Lock, Eye, EyeOff, ShieldCheck, ArrowRight, 
    Wrench, Sparkles, AlertTriangle, FileText, Package, Terminal
} from 'lucide-react';

// ── FULL-PAGE FUTURISTIC INTERACTIVE CANVAS (DESKTOP ONLY) ──
function FuturisticCanvas() {
    const canvasRef = useRef(null);

    useEffect(() => {
        // Run only on desktop viewports
        if (window.innerWidth < 768) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let animationFrameId;
        let width = canvas.width = window.innerWidth;
        let height = canvas.height = window.innerHeight;

        const handleResize = () => {
            if (!canvas) return;
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
        };
        window.addEventListener('resize', handleResize);

        // Mouse attraction/dispersion tracker
        const mouse = { x: -1000, y: -1000, radius: 150 };
        const handleMouseMove = (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        };
        const handleMouseLeave = () => {
            mouse.x = -1000;
            mouse.y = -1000;
        };
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseleave', handleMouseLeave);

        // Luminous tech particles configuration
        const particleCount = Math.min(Math.floor((width * height) / 16000), 70);
        const particles = [];
        const colors = [
            '56, 189, 248',  // Cyan #38bdf8
            '14, 165, 233',  // Sky blue #0ea5e9
            '99, 102, 241',  // Indigo #6366f1
            '168, 85, 247'   // Neon violet #a855f7
        ];

        for (let i = 0; i < particleCount; i++) {
            particles.push({
                x: Math.random() * width,
                y: Math.random() * height,
                vx: (Math.random() - 0.5) * 0.65,
                vy: (Math.random() - 0.5) * 0.65,
                radius: Math.random() * 2.2 + 1.2,
                colorRgb: colors[Math.floor(Math.random() * colors.length)],
                alpha: Math.random() * 0.5 + 0.3,
                pulseOffset: Math.random() * Math.PI * 2,
                pulseSpeed: Math.random() * 0.02 + 0.015
            });
        }

        const render = () => {
            ctx.clearRect(0, 0, width, height);

            const now = Date.now() * 0.002;

            for (let i = 0; i < particles.length; i++) {
                const p = particles[i];
                p.x += p.vx;
                p.y += p.vy;

                // Bounce off edges gently
                if (p.x < 0 || p.x > width) p.vx *= -1;
                if (p.y < 0 || p.y > height) p.vy *= -1;

                // Pulsing glow
                const dynamicAlpha = Math.max(0.18, Math.min(0.85, p.alpha + Math.sin(now + p.pulseOffset) * 0.15));

                // Draw glowing node
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(${p.colorRgb}, ${dynamicAlpha})`;
                ctx.shadowBlur = 12;
                ctx.shadowColor = `rgba(${p.colorRgb}, 0.8)`;
                ctx.fill();
                ctx.shadowBlur = 0;

                // Connect to mouse cursor
                const dxm = mouse.x - p.x;
                const dym = mouse.y - p.y;
                const distMouse = Math.sqrt(dxm * dxm + dym * dym);
                if (distMouse < mouse.radius) {
                    ctx.beginPath();
                    ctx.moveTo(p.x, p.y);
                    ctx.lineTo(mouse.x, mouse.y);
                    ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 * (1 - distMouse / mouse.radius)})`;
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                }

                // Connect adjacent particles with neural lines
                for (let j = i + 1; j < particles.length; j++) {
                    const p2 = particles[j];
                    const dx = p.x - p2.x;
                    const dy = p.y - p2.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist < 135) {
                        ctx.beginPath();
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.strokeStyle = `rgba(56, 189, 248, ${0.25 * (1 - dist / 135)})`;
                        ctx.lineWidth = 0.8;
                        ctx.stroke();
                    }
                }
            }

            animationFrameId = requestAnimationFrame(render);
        };

        render();

        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseleave', handleMouseLeave);
            cancelAnimationFrame(animationFrameId);
        };
    }, []);

    return <canvas ref={canvasRef} className="futuristic-desktop-canvas" />;
}

export default function Login() {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isCapsLock, setIsCapsLock] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString('en-US', { hour12: false }));
    const { login } = useAuth();
    const navigate = useNavigate();

    // Ticking digital clock for telemetry
    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date().toLocaleTimeString('en-US', { hour12: false }));
        }, 1000);
        return () => clearInterval(timer);
    }, []);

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
            {/* Interactive Futuristic Desktop Animation (Runs only on Desktop) */}
            <FuturisticCanvas />

            <div className="login-shell">
                
                {/* ── LEFT: INTERACTIVE LOGIN FORM ── */}
                <div className="login-form-side">
                    {/* Brand Header with Glowing Halo */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.75rem' }}>
                        <div style={{ position: 'relative' }}>
                            <img 
                                src="/logo.png" 
                                alt="Hyper-CSR Logo" 
                                style={{ 
                                    height: '48px', 
                                    width: '48px', 
                                    borderRadius: '12px', 
                                    boxShadow: '0 0 20px rgba(56, 189, 248, 0.45)',
                                    objectFit: 'cover',
                                    border: '1.5px solid rgba(56, 189, 248, 0.4)'
                                }} 
                            />
                        </div>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <h2 style={{ margin: 0, color: '#0284c7', fontSize: '1.5rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
                                    Hyper-CSR
                                </h2>
                                <span style={{ fontSize: '0.68rem', background: 'rgba(56, 189, 248, 0.15)', color: '#0284c7', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold', fontFamily: 'monospace' }}>
                                    SECURE
                                </span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: '500' }}>
                                Service Management & Billing
                            </p>
                        </div>
                    </div>

                    <div style={{ marginBottom: '1.5rem' }}>
                        <h3 style={{ margin: '0 0 4px 0', fontSize: '1.25rem', color: 'var(--text-primary)', fontWeight: '700' }}>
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
                            <Terminal size={15} />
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
                                    background: 'rgba(56, 189, 248, 0.08)',
                                    border: '1px solid rgba(56, 189, 248, 0.3)',
                                    color: '#0284c7',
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

                        {/* Futuristic Login Button */}
                        <button 
                            type="submit" 
                            disabled={loading}
                            style={{ 
                                width: '100%', 
                                padding: '0.85rem', 
                                borderRadius: '8px', 
                                background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 50%, #38bdf8 100%)', 
                                color: '#ffffff', 
                                border: 'none', 
                                fontWeight: 'bold', 
                                fontSize: '1rem', 
                                cursor: loading ? 'not-allowed' : 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px',
                                transition: 'all 0.25s ease',
                                boxShadow: '0 4px 18px rgba(14, 165, 233, 0.45)',
                                letterSpacing: '0.01em'
                            }}
                            onMouseEnter={e => { if (!loading) e.currentTarget.style.boxShadow = '0 6px 24px rgba(14, 165, 233, 0.65)'; }}
                            onMouseLeave={e => { if (!loading) e.currentTarget.style.boxShadow = '0 4px 18px rgba(14, 165, 233, 0.45)'; }}
                        >
                            {loading ? (
                                <>Authenticating...</>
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
                        <span>Protected by strict SSL/TLS session encryption</span>
                    </div>
                </div>

                {/* ── RIGHT: DESKTOP FUTURISTIC FEATURE SHOWCASE ── */}
                <div className="login-showcase-side">
                    <div>
                        {/* Futuristic Cyber Badge */}
                        <div style={{ 
                            display: 'inline-flex', 
                            alignItems: 'center', 
                            gap: '6px', 
                            background: 'rgba(56, 189, 248, 0.12)', 
                            border: '1px solid rgba(56, 189, 248, 0.35)', 
                            padding: '4px 11px', 
                            borderRadius: '20px', 
                            fontSize: '0.78rem', 
                            color: '#38bdf8', 
                            fontWeight: 'bold', 
                            marginBottom: '1.25rem',
                            letterSpacing: '0.04em',
                            fontFamily: 'monospace'
                        }}>
                            <Sparkles size={13} />
                            <span>◈ HYPER-CSR CYBER INTERFACE // v2.4</span>
                        </div>

                        <h2 style={{ margin: '0 0 0.75rem 0', color: '#ffffff', fontSize: '1.75rem', fontWeight: '800', lineHeight: 1.25, letterSpacing: '-0.02em' }}>
                            Streamlined Hardware Service & Invoicing
                        </h2>
                        <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '2rem' }}>
                            Engineered for high-throughput computer repair centers, hardware sales, and GST proforma quotations.
                        </p>

                        {/* Interactive Feature Cards */}
                        <div className="login-feature-card">
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                                <div style={{ background: 'rgba(56, 189, 248, 0.2)', padding: '8px', borderRadius: '8px', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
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
                                <div style={{ background: 'rgba(16, 185, 129, 0.2)', padding: '8px', borderRadius: '8px', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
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
                                <div style={{ background: 'rgba(245, 158, 11, 0.2)', padding: '8px', borderRadius: '8px', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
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

                    {/* Futuristic Telemetry Status Bar (Server/SQL completely removed) */}
                    <div style={{ 
                        background: 'rgba(0, 0, 0, 0.35)', 
                        border: '1px solid rgba(56, 189, 248, 0.25)', 
                        padding: '0.75rem 1.15rem', 
                        borderRadius: '8px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.78rem',
                        color: '#94a3b8',
                        marginTop: '1.5rem',
                        fontFamily: 'monospace',
                        letterSpacing: '0.04em'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span className="status-dot-pulse"></span>
                            <span style={{ color: '#38bdf8', fontWeight: 'bold' }}>SECURE ACCESS CHANNEL</span>
                        </div>
                        <div style={{ color: '#94a3b8' }}>
                            SYS TIME: <span style={{ color: '#e2e8f0', fontWeight: 'bold' }}>{currentTime}</span>
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
}
