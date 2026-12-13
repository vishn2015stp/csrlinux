import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
    Plus, Search, X, Printer, Edit3, MessageCircle,
    Trash2, ArrowRightCircle, FileText, CheckCircle2
} from 'lucide-react';
import A4PrintModal from '../components/A4PrintModal';
import JobDetailModal from '../components/JobDetailModal';
import { formatINR, buildWhatsAppUrl } from '../lib/formatters';

export default function ProformaDirectory() {
    const { user } = useAuth();
    const navigate = useNavigate();

    const [proformas, setProformas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [linkFilter, setLinkFilter] = useState('All'); // 'All' | 'Standalone' | 'Linked'
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [toastMsg, setToastMsg] = useState('');

    // Modals
    const [printTarget, setPrintTarget] = useState(null);
    const [viewingCsrId, setViewingCsrId] = useState(null);

    const [printConfig, setPrintConfig] = useState({
        shopName: 'Hypertech Digital',
        shopAddress: '',
        shopPhone: '',
        shopEmail: '',
        shopGstin: '',
        stateName: 'Kerala',
        stateCode: '32',
        defaultGstRate: 18,
        bankName: '',
        accountName: '',
        accountNo: '',
        ifsc: '',
        upiId: '',
        proformaTerms: '1. This is a Proforma Invoice / Quotation and not a final Tax Invoice.\n2. Quotation is valid for 15 days from date of issue.\n3. Repairs will commence upon customer approval.\n4. Spares subject to market availability.'
    });

    const loadData = async () => {
        setLoading(true);
        try {
            const [list, settings] = await Promise.all([
                api.getProformaInvoices(),
                api.getSettings().catch(() => ({}))
            ]);
            setProformas(Array.isArray(list) ? list : []);
            if (settings?.print_settings) {
                setPrintConfig(prev => ({ ...prev, ...JSON.parse(settings.print_settings) }));
            }
        } catch (err) {
            console.error('Failed to load proforma invoices:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const filtered = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return proformas.filter(pi => {
            const csrResolved = pi.csr_number_resolved || pi.linked_csr_number || '';
            const matchesSearch = !q ||
                (pi.pi_number || '').toLowerCase().includes(q) ||
                (pi.customer_name || '').toLowerCase().includes(q) ||
                (pi.customer_phone || '').toLowerCase().includes(q) ||
                (pi.subject_title || '').toLowerCase().includes(q) ||
                csrResolved.toLowerCase().includes(q);

            let matchesLink = true;
            if (linkFilter === 'Standalone') {
                matchesLink = !pi.linked_csr_id;
            } else if (linkFilter === 'Linked') {
                matchesLink = Boolean(pi.linked_csr_id);
            }

            let matchesDate = true;
            if (startDate || endDate) {
                const t = new Date(pi.created_at).getTime();
                if (startDate && t < new Date(`${startDate}T00:00:00`).getTime()) matchesDate = false;
                if (endDate && t > new Date(`${endDate}T23:59:59.999`).getTime()) matchesDate = false;
            }

            return matchesSearch && matchesLink && matchesDate;
        });
    }, [proformas, searchQuery, linkFilter, startDate, endDate]);

    const handlePrint = (pi) => {
        let parsedItems = [];
        try {
            parsedItems = typeof pi.items === 'string' ? JSON.parse(pi.items) : (pi.items || []);
        } catch {}

        const csrNum = pi.csr_number_resolved || pi.linked_csr_number || null;
        setPrintTarget({
            job: {
                id: pi.linked_csr_id || pi.id,
                csr_number: csrNum,
                isStandaloneProforma: !csrNum,
                item_name: pi.subject_title,
                issue: pi.warranty_notes,
                service_type: pi.quote_type === 'sales' ? 'Sales' : 'In-Shop',
                service_mode: pi.quote_type === 'sales' ? 'Direct Sale / Delivery' : 'On Center',
                is_device_intaken: pi.quote_type === 'sales' ? 0 : 1,
                created_by: pi.created_by,
                created_at: pi.created_at
            },
            customer: {
                id: pi.customer_id,
                name: pi.customer_name,
                phone: pi.customer_phone,
                address: pi.billing_address || '',
                gstin: pi.customer_gstin || ''
            },
            invoice: {
                pi_number: pi.pi_number,
                proforma_number: pi.pi_number,
                service_fees: 0,
                part_costs: pi.taxable_amount,
                taxable_amount: pi.taxable_amount,
                gst_type: pi.gst_type,
                gst_inclusive: pi.gst_inclusive,
                place_of_supply: pi.place_of_supply,
                cgst_amount: pi.cgst_amount,
                sgst_amount: pi.sgst_amount,
                igst_amount: pi.igst_amount,
                round_off: pi.round_off,
                grand_total: pi.grand_total,
                total: pi.grand_total,
                spares: JSON.stringify(parsedItems),
                customer_gstin: pi.customer_gstin,
                invoice_type: pi.quote_type === 'sales' ? 'SALES_PROFORMA' : 'PROFORMA',
                notes: pi.warranty_notes
            }
        });
    };

    const handleShareWhatsApp = (pi) => {
        let parsedItems = [];
        try {
            parsedItems = typeof pi.items === 'string' ? JSON.parse(pi.items) : (pi.items || []);
        } catch {}

        const shop = printConfig.shopName || 'Hypertech Digital';
        const linesText = parsedItems
            .map((l, idx) => `${idx + 1}. ${l.name} x${l.qty || 1} — ${formatINR(l.total ?? l.taxable ?? l.cost ?? 0)}`)
            .join('\n');

        const msg = [
            `*${shop} — Proforma Quotation*`,
            `Quotation #: *${pi.pi_number}*`,
            `Customer: ${pi.customer_name}`,
            `Subject: ${pi.subject_title}`,
            '',
            '*Items & Charges:*',
            linesText || 'See attached quote.',
            '',
            `Subtotal: ${formatINR(pi.taxable_amount)}`,
            pi.gst_type === 'IGST' && pi.igst_amount > 0 ? `IGST: ${formatINR(pi.igst_amount)}` : null,
            pi.gst_type === 'CGST_SGST' && (pi.cgst_amount + pi.sgst_amount) > 0
                ? `CGST + SGST: ${formatINR((parseFloat(pi.cgst_amount) || 0) + (parseFloat(pi.sgst_amount) || 0))}`
                : null,
            `*Grand Total: ${formatINR(pi.grand_total)}*`,
            pi.warranty_notes ? `\nNote: ${pi.warranty_notes}` : null
        ].filter(Boolean).join('\n');

        window.open(buildWhatsAppUrl(pi.customer_phone, msg), '_blank', 'noopener,noreferrer');
    };

    const handleConvertToCsr = async (pi) => {
        if (!window.confirm(`Convert quotation ${pi.pi_number} (${pi.customer_name}) into an active Service Request (CSR)?`)) {
            return;
        }
        try {
            const res = await api.convertProformaToCsr(pi.id, user?.username || 'admin');
            setToastMsg(`Converted ${pi.pi_number} to Service Request CSR #${res.serviceRequest.csr_number}`);
            loadData();
        } catch (err) {
            alert('Conversion failed: ' + err.message);
        }
    };

    const handleDelete = async (pi) => {
        if (!window.confirm(`Delete Proforma Invoice ${pi.pi_number} for ${pi.customer_name}?`)) {
            return;
        }
        try {
            await api.deleteProformaInvoice(pi.id);
            setToastMsg(`Deleted Proforma Invoice ${pi.pi_number}`);
            loadData();
        } catch (err) {
            alert('Delete failed: ' + err.message);
        }
    };

    return (
        <div className="container" style={{ maxWidth: '1280px' }}>
            <div className="non-print">
                {/* Page Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                    <div>
                        <h1 style={{ margin: 0, fontSize: '1.75rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FileText size={26} color="#0EA5E9" />
                            Proforma Invoices (GST)
                        </h1>
                        <p style={{ margin: '3px 0 0 0', fontSize: '0.9rem', color: '#64748b' }}>
                            Standalone sales quotations, custom PC builds, and repair estimates.
                        </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <div style={{ background: '#ffffff', padding: '0.55rem 1rem', borderRadius: '8px', fontSize: '0.9rem', border: '1px solid var(--border-color)' }}>
                            Total Quotations: <span style={{ color: '#0EA5E9', fontWeight: 'bold' }}>{filtered.length}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate('/proforma-invoices/new')}
                            className="btn-sky"
                        >
                            <Plus size={18} /> New Proforma Invoice
                        </button>
                    </div>
                </div>

                {toastMsg && (
                    <div style={{
                        background: '#ecfdf5',
                        border: '1px solid #a7f3d0',
                        color: '#047857',
                        padding: '0.8rem 1rem',
                        borderRadius: '10px',
                        marginBottom: '1.25rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontWeight: 600
                    }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <CheckCircle2 size={18} /> {toastMsg}
                        </span>
                        <button type="button" onClick={() => setToastMsg('')} style={{ background: 'transparent', border: 'none', color: '#047857', cursor: 'pointer', padding: 0, margin: 0 }}>
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* Search & Filter Card */}
                <div className="counter-card" style={{ padding: '1rem 1.25rem', display: 'flex', gap: '0.9rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ flex: '1 1 280px', position: 'relative' }}>
                        <Search size={17} color="#0EA5E9" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Search by PI #, Customer Name, Phone, or Subject..."
                            className="counter-input"
                            style={{ paddingLeft: '2.4rem', paddingRight: searchQuery ? '2.2rem' : '0.9rem' }}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '2px', margin: 0 }}
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>

                    <div style={{ flex: '0 1 180px' }}>
                        <select
                            value={linkFilter}
                            onChange={e => setLinkFilter(e.target.value)}
                            className="counter-input"
                        >
                            <option value="All">All Quotations</option>
                            <option value="Standalone">Standalone Quotes</option>
                            <option value="Linked">Linked to CSR</option>
                        </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 320px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flex: 1 }}>
                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>From:</span>
                            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="counter-input" style={{ padding: '0.55rem 0.7rem' }} />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flex: 1 }}>
                            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>To:</span>
                            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="counter-input" style={{ padding: '0.55rem 0.7rem' }} />
                        </div>
                        {(startDate || endDate) && (
                            <button
                                type="button"
                                onClick={() => { setStartDate(''); setEndDate(''); }}
                                style={{ background: 'transparent', border: 'none', color: '#0EA5E9', fontWeight: 700, cursor: 'pointer', padding: '0.3rem 0.5rem', margin: 0 }}
                            >
                                Clear
                            </button>
                        )}
                    </div>
                </div>

                {/* Proforma Table */}
                <div className="counter-card" style={{ padding: '1rem 1.25rem' }}>
                    <div className="table-responsive">
                        <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse', minWidth: '1020px' }}>
                            <thead>
                                <tr style={{ background: '#FAF7F2', textAlign: 'left', borderBottom: '1.5px solid #e2ddd0' }}>
                                    <th style={{ padding: '0.75rem 0.85rem', color: '#0284c7', fontWeight: 700 }}>PI #</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Customer Name</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Phone</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Quote Subject / Device</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Linked CSR #</th>
                                    <th style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>Total Amount (₹)</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Date</th>
                                    <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600 }}>Created By</th>
                                    <th style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 600 }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan="9" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                                            Loading Proforma Invoices...
                                        </td>
                                    </tr>
                                ) : filtered.length === 0 ? (
                                    <tr>
                                        <td colSpan="9" style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                                            No Proforma Invoices found. Click <b>+ New Proforma Invoice</b> to create one.
                                        </td>
                                    </tr>
                                ) : (
                                    filtered.map(pi => {
                                        const csrNum = pi.csr_number_resolved || pi.linked_csr_number;
                                        return (
                                            <tr key={pi.id} style={{ borderBottom: '1px solid #f1ede4' }}>
                                                <td style={{ padding: '0.85rem', fontWeight: 700, color: '#0284c7', fontFamily: 'monospace' }}>
                                                    {pi.pi_number}
                                                </td>
                                                <td style={{ padding: '0.85rem', fontWeight: 600, color: '#0f172a' }}>
                                                    {pi.customer_name}
                                                </td>
                                                <td style={{ padding: '0.85rem', color: '#334155' }}>
                                                    {pi.customer_phone}
                                                </td>
                                                <td style={{ padding: '0.85rem', color: '#0f172a' }}>
                                                    <div>{pi.subject_title}</div>
                                                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                                                        {pi.quote_type === 'sales' ? 'New PC / Product Sale' : 'Repair / Service Estimate'}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '0.85rem' }}>
                                                    {pi.linked_csr_id && csrNum ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewingCsrId(pi.linked_csr_id)}
                                                            style={{
                                                                background: '#e0f2fe',
                                                                color: '#0369a1',
                                                                border: '1px solid #bae6fd',
                                                                padding: '3px 9px',
                                                                borderRadius: '999px',
                                                                fontSize: '0.76rem',
                                                                fontWeight: 700,
                                                                cursor: 'pointer',
                                                                margin: 0
                                                            }}
                                                        >
                                                            CSR #{csrNum}
                                                        </button>
                                                    ) : (
                                                        <span style={{
                                                            background: '#f8fafc',
                                                            color: '#64748b',
                                                            border: '1px solid #e2e8f0',
                                                            padding: '3px 9px',
                                                            borderRadius: '999px',
                                                            fontSize: '0.75rem',
                                                            fontWeight: 600
                                                        }}>
                                                            Standalone
                                                        </span>
                                                    )}
                                                </td>
                                                <td style={{ padding: '0.85rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                                                    {formatINR(pi.grand_total)}
                                                </td>
                                                <td style={{ padding: '0.85rem', color: '#475569', fontSize: '0.84rem' }}>
                                                    {new Date(pi.created_at).toLocaleDateString('en-GB').replace(/\//g, '-')}
                                                </td>
                                                <td style={{ padding: '0.85rem', color: '#64748b', fontSize: '0.84rem', textTransform: 'capitalize' }}>
                                                    {pi.created_by || 'admin'}
                                                </td>
                                                <td style={{ padding: '0.85rem', textAlign: 'right' }}>
                                                    <div style={{ display: 'flex', gap: '5px', justifyContent: 'flex-end', alignItems: 'center' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handlePrint(pi)}
                                                            title="View / Print A4 PDF"
                                                            style={{ background: '#0EA5E9', color: '#fff', padding: '0.38rem 0.55rem', borderRadius: '6px', border: 'none', cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                                                        >
                                                            <Printer size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => navigate(`/proforma-invoices/new?editId=${pi.id}`)}
                                                            title="Edit Proforma Invoice"
                                                            style={{ background: '#334155', color: '#fff', padding: '0.38rem 0.55rem', borderRadius: '6px', border: 'none', cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                                                        >
                                                            <Edit3 size={15} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleShareWhatsApp(pi)}
                                                            title="Share on WhatsApp"
                                                            style={{ background: '#16a34a', color: '#fff', padding: '0.38rem 0.55rem', borderRadius: '6px', border: 'none', cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                                                        >
                                                            <MessageCircle size={15} />
                                                        </button>
                                                        {!pi.linked_csr_id && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleConvertToCsr(pi)}
                                                                title="Convert to Service Request (CSR)"
                                                                style={{ background: '#f59e0b', color: '#fff', padding: '0.38rem 0.6rem', borderRadius: '6px', border: 'none', cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', fontWeight: 700 }}
                                                            >
                                                                <ArrowRightCircle size={14} /> Convert to CSR
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDelete(pi)}
                                                            title="Delete Proforma Invoice"
                                                            style={{ background: '#fee2e2', color: '#dc2626', padding: '0.38rem 0.55rem', borderRadius: '6px', border: 'none', cursor: 'pointer', margin: 0, display: 'inline-flex', alignItems: 'center' }}
                                                        >
                                                            <Trash2 size={15} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {printTarget && (
                <A4PrintModal
                    isOpen={!!printTarget}
                    onClose={() => setPrintTarget(null)}
                    initialDocType="proforma"
                    job={printTarget.job}
                    customer={printTarget.customer}
                    invoice={printTarget.invoice}
                    config={printConfig}
                />
            )}

            {viewingCsrId && (
                <JobDetailModal
                    jobId={viewingCsrId}
                    onClose={() => { setViewingCsrId(null); loadData(); }}
                    onRefresh={loadData}
                />
            )}
        </div>
    );
}
