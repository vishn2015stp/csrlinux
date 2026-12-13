import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function TopTabHeader({ activeTab, title, subtitle }) {
    const navigate = useNavigate();

    return (
        <div className="non-print" style={{ marginBottom: '1.25rem' }}>
            {/* Single Clean Top Tab Bar */}
            <div className="counter-tab-bar">
                <button
                    type="button"
                    onClick={() => navigate('/intake')}
                    className={`counter-tab-btn ${activeTab === 'intake' ? 'active' : ''}`}
                >
                    <span className="counter-tab-emoji">📋</span>
                    <span>New Service Request (Intake)</span>
                </button>
                <button
                    type="button"
                    onClick={() => navigate('/proforma')}
                    className={`counter-tab-btn ${activeTab === 'proforma' ? 'active' : ''}`}
                >
                    <span className="counter-tab-emoji">🧾</span>
                    <span>New Proforma Invoice (GST)</span>
                </button>
            </div>

            {/* Clean Single Page Title + Back Button */}
            <div className="counter-page-header">
                <div>
                    <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.02em' }}>
                        {title}
                    </h1>
                    {subtitle && (
                        <p style={{ margin: '3px 0 0 0', color: '#64748b', fontSize: '0.9rem' }}>
                            {subtitle}
                        </p>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="counter-back-btn"
                >
                    <ArrowLeft size={16} />
                    <span>Back to Dashboard</span>
                </button>
            </div>
        </div>
    );
}
