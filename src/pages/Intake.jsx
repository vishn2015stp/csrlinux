import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { v4 as uuidv4 } from 'uuid';
import { useAuth } from '../context/AuthContext';
import {
    Printer, X, Laptop, Monitor, Printer as PrinterIcon, Cctv,
    CheckCircle2, MessageCircle, Plus, ChevronDown, ChevronUp,
    User, Wrench, ClipboardCheck, Phone, MapPin, Calendar, IndianRupee, ArrowLeft
} from 'lucide-react';
import { formatINR, normalizeIndianPhone, isValidIndianPhone, buildWhatsAppUrl } from '../lib/formatters';

function getDefaultDeliveryDate(daysAhead = 2) {
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split('T')[0];
}

const DEVICE_TYPES = [
    { id: 'Laptop', label: 'Laptop', Icon: Laptop },
    { id: 'Desktop PC', label: 'Desktop PC', Icon: Monitor },
    { id: 'Printer', label: 'Printer', Icon: PrinterIcon },
    { id: 'CCTV / Other', label: 'CCTV / Other', Icon: Cctv }
];

const QUICK_ISSUES = [
    'No Power / Dead',
    'Broken Screen',
    'Slow / OS Issue',
    'Battery / Charging',
    'Printer Jam / Service',
    'Hinge / Body Damage'
];

const ACCESSORY_OPTIONS = [
    'Charger / Adapter',
    'Laptop Bag',
    'Power Cable',
    'None'
];

export default function Intake() {
    const { user } = useAuth();
    const navigate = useNavigate();

    // Essential 3-Step Form State
    const [phone, setPhone] = useState('');
    const [name, setName] = useState('');
    const [locationCity, setLocationCity] = useState('');

    // Optional / Progressive Disclosure Customer & Service Fields
    const [showMoreCustomer, setShowMoreCustomer] = useState(false);
    const [email, setEmail] = useState('');
    const [address, setAddress] = useState('');
    const [serviceMode, setServiceMode] = useState('On Center');
    const [isWarranty, setIsWarranty] = useState(false);
    const [warrantyDetails, setWarrantyDetails] = useState('');
    const [customCsr, setCustomCsr] = useState('');

    // Card 2: Device & Problem
    const [deviceType, setDeviceType] = useState('Laptop');
    const [brandModel, setBrandModel] = useState('');
    const [issueText, setIssueText] = useState('');
    const [showSerialField, setShowSerialField] = useState(false);
    const [serialNo, setSerialNo] = useState('');
    const [devicePin, setDevicePin] = useState('');

    // Card 3: Intake Checklist
    const [accessories, setAccessories] = useState(['Charger / Adapter']);
    const [estimatedDelivery, setEstimatedDelivery] = useState(() => getDefaultDeliveryDate(2));
    const [advancePaid, setAdvancePaid] = useState('');

    // Auto-lookup & UI State
    const [customers, setCustomers] = useState([]);
    const [matchedCustomers, setMatchedCustomers] = useState([]);
    const [autoFilledNotice, setAutoFilledNotice] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [successData, setSuccessData] = useState(null);
    const [showReceiptModal, setShowReceiptModal] = useState(false);

    const [printConfig, setPrintConfig] = useState({
        shopName: 'Hypertech Digital',
        shopAddress: '',
        shopPhone: '',
        shopEmail: '',
        showCustomerPhone: true,
        showCustomerEmail: false,
        showSerialNo: true,
        showTechnician: true,
        intakeTerms: 'By leaving your device, you agree to our standard terms of service.\nNot responsible for data loss.'
    });

    const loadInitial = async () => {
        try {
            const settings = await api.getSettings();
            if (settings.print_settings) {
                setPrintConfig(prev => ({ ...prev, ...JSON.parse(settings.print_settings) }));
            }
        } catch (e) {}
        try {
            const res = await fetch('/api/customers');
            const custs = await res.json();
            setCustomers(Array.isArray(custs) ? custs : []);
        } catch (e) {}
    };

    useEffect(() => {
        loadInitial();
    }, []);

    useEffect(() => {
        if (showReceiptModal) {
            document.body.classList.add('has-print-portal');
        } else {
            document.body.classList.remove('has-print-portal');
        }
        return () => document.body.classList.remove('has-print-portal');
    }, [showReceiptModal]);

    // Mobile input + auto-lookup
    const handlePhoneChange = (rawVal) => {
        const cleaned = normalizeIndianPhone(rawVal);
        setPhone(cleaned);
        setAutoFilledNotice('');

        if (cleaned.length >= 4) {
            const matches = customers.filter(c => normalizeIndianPhone(c.phone).includes(cleaned));
            setMatchedCustomers(matches);

            // Exact 10-digit single match auto-fills immediately if name isn't already typed
            if (cleaned.length === 10) {
                const exact = customers.filter(c => normalizeIndianPhone(c.phone) === cleaned);
                if (exact.length === 1) {
                    const cust = exact[0];
                    setName(cust.name || '');
                    setLocationCity(cust.location || '');
                    setEmail(cust.email || '');
                    setAddress(cust.address || '');
                    setMatchedCustomers([]);
                    setAutoFilledNotice(`Existing customer found: ${cust.name}`);
                }
            }
        } else {
            setMatchedCustomers([]);
        }
    };

    const handleSelectCustomer = (cust) => {
        if (!cust) return;
        setPhone(normalizeIndianPhone(cust.phone) || cust.phone || '');
        setName(cust.name || '');
        setLocationCity(cust.location || '');
        setEmail(cust.email || '');
        setAddress(cust.address || '');
        setMatchedCustomers([]);
        setAutoFilledNotice(`Loaded existing customer: ${cust.name}`);
    };

    // Quick issue chip append / toggle
    const handleIssueChipClick = (chip) => {
        setIssueText(prev => {
            const trimmed = prev.trim();
            const parts = trimmed ? trimmed.split(',').map(p => p.trim()).filter(Boolean) : [];
            if (parts.includes(chip)) {
                return parts.filter(p => p !== chip).join(', ');
            }
            return [...parts, chip].join(', ');
        });
    };

    const isChipSelected = (chip) => {
        return issueText.toLowerCase().includes(chip.toLowerCase());
    };

    // Accessories toggle
    const handleAccessoryToggle = (acc) => {
        if (acc === 'None') {
            setAccessories(['None']);
            return;
        }
        setAccessories(prev => {
            const withoutNone = prev.filter(a => a !== 'None');
            if (withoutNone.includes(acc)) {
                const next = withoutNone.filter(a => a !== acc);
                return next.length > 0 ? next : ['None'];
            }
            return [...withoutNone, acc];
        });
    };

    const resetForm = () => {
        setPhone('');
        setName('');
        setLocationCity('');
        setEmail('');
        setAddress('');
        setServiceMode('On Center');
        setIsWarranty(false);
        setWarrantyDetails('');
        setCustomCsr('');
        setDeviceType('Laptop');
        setBrandModel('');
        setIssueText('');
        setSerialNo('');
        setDevicePin('');
        setAccessories(['Charger / Adapter']);
        setEstimatedDelivery(getDefaultDeliveryDate(2));
        setAdvancePaid('');
        setMatchedCustomers([]);
        setAutoFilledNotice('');
        setError(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);

        const cleanPhone = normalizeIndianPhone(phone);
        if (!isValidIndianPhone(cleanPhone)) {
            setError('Please enter a valid 10-digit mobile number.');
            return;
        }
        if (!name.trim()) {
            setError('Please enter Customer / Company Name.');
            return;
        }
        if (!brandModel.trim()) {
            setError('Please enter the Device Brand & Model (e.g., Dell Inspiron 15).');
            return;
        }
        if (!issueText.trim()) {
            setError('Please select or enter what the issue is.');
            return;
        }

        setLoading(true);
        try {
            // Find or create customer
            let customerId;
            const existingCust = customers.find(c =>
                normalizeIndianPhone(c.phone) === cleanPhone &&
                c.name && c.name.trim().toLowerCase() === name.trim().toLowerCase()
            );

            if (existingCust) {
                customerId = existingCust.id;
                await api.updateCustomer({
                    id: customerId,
                    name: name.trim(),
                    phone: cleanPhone,
                    email: email.trim(),
                    address: address.trim(),
                    location: locationCity.trim() || existingCust.location || ''
                });
            } else {
                customerId = uuidv4();
                await api.createCustomer({
                    id: customerId,
                    name: name.trim(),
                    phone: cleanPhone,
                    email: email.trim(),
                    address: address.trim(),
                    location: locationCity.trim(),
                    created_at: new Date().toISOString()
                });
            }

            const complaintId = uuidv4();
            const now = new Date().toISOString();
            const isIntaken = serviceMode === 'Onsite' ? 0 : 1;
            const accessoriesText = accessories.includes('None') ? 'None' : accessories.join(', ');
            const advNum = parseFloat(advancePaid) || 0;

            const created = await api.createComplaint({
                id: complaintId,
                csr_number: customCsr.trim() || null,
                customer_id: customerId,
                device_type: deviceType,
                item_name: `${brandModel.trim()} (${deviceType})`,
                brand: deviceType,
                model: brandModel.trim(),
                serial_no: serialNo.trim() || '—',
                password: devicePin.trim() || null,
                accessories: accessoriesText,
                issue: issueText.trim(),
                status: isWarranty ? 'Warranty' : 'Pending',
                service_type: serviceMode === 'Onsite' ? 'On-Site' : 'In-Shop',
                service_mode: serviceMode,
                is_device_intaken: isIntaken,
                estimated_delivery: estimatedDelivery || null,
                advance_paid: advNum,
                created_at: now,
                created_by: user?.username || 'admin',
                warranty_details: isWarranty ? warrantyDetails.trim() : '',
                warranty_status: isWarranty ? 'Packed' : null
            });

            const receiptObj = {
                id: complaintId,
                date: new Date(now).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\//g, '-'),
                csrNumber: created.csr_number || 'PENDING',
                customerName: name.trim(),
                customerPhone: cleanPhone,
                customerCity: locationCity.trim(),
                customerEmail: email.trim(),
                deviceType,
                brandModel: brandModel.trim(),
                itemName: `${brandModel.trim()} (${deviceType})`,
                serialNo: serialNo.trim() || '—',
                accessories: accessoriesText,
                issue: issueText.trim(),
                serviceMode,
                isDeviceIntaken: isIntaken === 1,
                estimatedDelivery: estimatedDelivery ? new Date(estimatedDelivery).toLocaleDateString('en-GB').replace(/\//g, '-') : '—',
                advancePaid: advNum
            };

            setSuccessData(receiptObj);
            setShowReceiptModal(true);
            resetForm();
            loadInitial();
        } catch (err) {
            console.error(err);
            setError('Failed to save request: ' + err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleWhatsAppShare = (data) => {
        if (!data) return;
        const shop = printConfig.shopName || 'Hypertech Digital';
        const lines = [
            `*${shop} - Service Receipt*`,
            `CSR #: *#${data.csrNumber}*`,
            `Customer: ${data.customerName}`,
            `Device: ${data.brandModel} (${data.deviceType})`,
            `Issue: ${data.issue}`,
            `Accessories: ${data.accessories}`,
            data.estimatedDelivery !== '—' ? `Est. Ready Date: ${data.estimatedDelivery}` : null,
            data.advancePaid > 0 ? `Advance Paid: ${formatINR(data.advancePaid)}` : null,
            `Thank you for trusting us!`
        ].filter(Boolean).join('\n');

        window.open(buildWhatsAppUrl(data.customerPhone, lines), '_blank', 'noopener,noreferrer');
    };

    const phoneValid = phone.length === 10 && isValidIndianPhone(phone);

    return (
        <div className="counter-page">
            <div className="counter-page-header non-print" style={{ marginBottom: '1.35rem' }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.02em' }}>
                        New Service Request
                    </h1>
                    <p style={{ margin: '3px 0 0 0', color: '#64748b', fontSize: '0.9rem' }}>
                        Log a customer device intake and print the CSR receipt.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => navigate('/service-requests')}
                    className="counter-back-btn"
                >
                    <ArrowLeft size={16} />
                    <span>Back to Service Requests</span>
                </button>
            </div>

            {error && (
                <div className="non-print" style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    marginBottom: '1.25rem',
                    fontWeight: 600,
                    fontSize: '0.92rem'
                }}>
                    {error}
                </div>
            )}

            {!successData ? (
                <form onSubmit={handleSubmit} className="non-print">
                    {/* ── CARD 1: CUSTOMER DETAILS ── */}
                    <div className="counter-card">
                        <div className="counter-card-header">
                            <h2 className="counter-card-title">
                                <span className="counter-step-badge">1</span>
                                <User size={18} color="#0EA5E9" />
                                Customer Details
                            </h2>
                            {autoFilledNotice && (
                                <span style={{
                                    background: '#ecfdf5',
                                    color: '#047857',
                                    border: '1px solid #a7f3d0',
                                    padding: '3px 10px',
                                    borderRadius: '999px',
                                    fontSize: '0.78rem',
                                    fontWeight: 700
                                }}>
                                    ✓ {autoFilledNotice}
                                </span>
                            )}
                        </div>

                        <div className="counter-grid-3">
                            {/* Mobile Number */}
                            <div className="counter-field">
                                <label className="counter-label">
                                    <span>Customer Phone *</span>
                                    {phone.length > 0 && (
                                        <span style={{
                                            fontSize: '0.75rem',
                                            color: phoneValid ? '#059669' : '#d97706',
                                            fontWeight: 600
                                        }}>
                                            {phoneValid ? '✓ 10 digits' : `${phone.length}/10 digits`}
                                        </span>
                                    )}
                                </label>
                                <div style={{ position: 'relative' }}>
                                    <Phone size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                                    <input
                                        type="tel"
                                        inputMode="numeric"
                                        required
                                        value={phone}
                                        onChange={e => handlePhoneChange(e.target.value)}
                                        placeholder="10-digit mobile number"
                                        className="counter-input"
                                        style={{ paddingLeft: '2.35rem', fontWeight: 600 }}
                                    />
                                </div>

                                {matchedCustomers.length > 0 && (
                                    <div className="counter-dropdown">
                                        <div style={{ padding: '6px 12px', fontSize: '0.75rem', fontWeight: 700, color: '#0284c7', background: '#f0f9ff', borderBottom: '1px solid #e0f2fe', display: 'flex', justifyContent: 'space-between' }}>
                                            <span>Existing Customers (Tap to Fill)</span>
                                            <span style={{ cursor: 'pointer', color: '#64748b' }} onClick={() => setMatchedCustomers([])}>Close</span>
                                        </div>
                                        {matchedCustomers.map((c, idx) => (
                                            <div key={c.id || idx} className="counter-dropdown-item" onClick={() => handleSelectCustomer(c)}>
                                                <div>
                                                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{c.name}</div>
                                                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                                                        {c.phone} {c.location ? `• ${c.location}` : ''}
                                                    </div>
                                                </div>
                                                <span style={{ color: '#0EA5E9', fontWeight: 700, fontSize: '0.78rem' }}>Fill</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Customer Name */}
                            <div className="counter-field">
                                <label className="counter-label">Customer / Company Name *</label>
                                <input
                                    type="text"
                                    required
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    placeholder="e.g. Rahul Kumar / Apex Corp"
                                    className="counter-input"
                                />
                            </div>

                            {/* Location / City */}
                            <div className="counter-field">
                                <label className="counter-label">Location / City (Optional)</label>
                                <div style={{ position: 'relative' }}>
                                    <MapPin size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                                    <input
                                        type="text"
                                        value={locationCity}
                                        onChange={e => setLocationCity(e.target.value)}
                                        placeholder="e.g. Kollam"
                                        className="counter-input"
                                        style={{ paddingLeft: '2.35rem' }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Progressive Disclosure: Optional Customer / Service Options */}
                        <div style={{ marginTop: '0.5rem' }}>
                            <button
                                type="button"
                                className="counter-toggle-link"
                                onClick={() => setShowMoreCustomer(!showMoreCustomer)}
                            >
                                {showMoreCustomer ? <ChevronUp size={15} /> : <Plus size={15} />}
                                {showMoreCustomer ? 'Hide extra customer & service options' : 'Add Email, Address, Onsite Service or Warranty'}
                            </button>

                            {showMoreCustomer && (
                                <div style={{ marginTop: '0.85rem', paddingTop: '0.85rem', borderTop: '1px dashed #e2ddd0' }}>
                                    <div className="counter-grid-3" style={{ marginBottom: '0.85rem' }}>
                                        <div className="counter-field">
                                            <label className="counter-label">Email</label>
                                            <input
                                                type="email"
                                                value={email}
                                                onChange={e => setEmail(e.target.value)}
                                                placeholder="customer@email.com"
                                                className="counter-input"
                                            />
                                        </div>
                                        <div className="counter-field">
                                            <label className="counter-label">Service Type</label>
                                            <div className="counter-segmented" style={{ width: '100%' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => setServiceMode('On Center')}
                                                    className={`counter-segmented-btn ${serviceMode === 'On Center' ? 'active' : ''}`}
                                                    style={{ flex: 1 }}
                                                >
                                                    In-Shop Center
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setServiceMode('Onsite')}
                                                    className={`counter-segmented-btn ${serviceMode === 'Onsite' ? 'active' : ''}`}
                                                    style={{ flex: 1 }}
                                                >
                                                    Onsite Visit
                                                </button>
                                            </div>
                                        </div>
                                        <div className="counter-field">
                                            <label className="counter-label">Custom CSR # (Optional)</label>
                                            <input
                                                type="text"
                                                value={customCsr}
                                                onChange={e => setCustomCsr(e.target.value)}
                                                placeholder="Auto-generated if blank"
                                                className="counter-input"
                                            />
                                        </div>
                                    </div>
                                    <div className="counter-grid-2">
                                        <div className="counter-field">
                                            <label className="counter-label">Address {serviceMode === 'Onsite' ? '*' : ''}</label>
                                            <input
                                                type="text"
                                                required={serviceMode === 'Onsite'}
                                                value={address}
                                                onChange={e => setAddress(e.target.value)}
                                                placeholder="Full street address / landmark"
                                                className="counter-input"
                                            />
                                        </div>
                                        <div className="counter-field" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem', color: '#334155', marginBottom: isWarranty ? '0.4rem' : 0 }}>
                                                <input
                                                    type="checkbox"
                                                    checked={isWarranty}
                                                    onChange={e => setIsWarranty(e.target.checked)}
                                                    style={{ width: 'auto', margin: 0 }}
                                                />
                                                Device Under Warranty Claim
                                            </label>
                                            {isWarranty && (
                                                <input
                                                    type="text"
                                                    value={warrantyDetails}
                                                    onChange={e => setWarrantyDetails(e.target.value)}
                                                    placeholder="Brand warranty / invoice reference..."
                                                    className="counter-input"
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* ── CARD 2: DEVICE & PROBLEM ── */}
                    <div className="counter-card">
                        <div className="counter-card-header">
                            <h2 className="counter-card-title">
                                <span className="counter-step-badge">2</span>
                                <Wrench size={18} color="#0EA5E9" />
                                Device &amp; Problem
                            </h2>
                        </div>

                        {/* Device Type Pills */}
                        <div className="counter-field">
                            <label className="counter-label">Device Type *</label>
                            <div className="counter-device-pills">
                                {DEVICE_TYPES.map(({ id, label, Icon }) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setDeviceType(id)}
                                        className={`counter-device-pill ${deviceType === id ? 'active' : ''}`}
                                    >
                                        <Icon size={22} />
                                        <span>{label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Brand & Model */}
                        <div className="counter-field" style={{ marginTop: '1rem' }}>
                            <label className="counter-label">
                                <span>Brand &amp; Model *</span>
                                <button
                                    type="button"
                                    className="counter-toggle-link"
                                    onClick={() => setShowSerialField(!showSerialField)}
                                >
                                    {showSerialField ? <ChevronUp size={14} /> : <Plus size={14} />}
                                    {showSerialField ? 'Hide Serial No / PIN' : 'Add Serial No / Device PIN'}
                                </button>
                            </label>
                            <input
                                type="text"
                                required
                                value={brandModel}
                                onChange={e => setBrandModel(e.target.value)}
                                placeholder="e.g. Dell Inspiron 15 / Canon LBP 2900 / HP Pavilion"
                                className="counter-input"
                                style={{ fontWeight: 600 }}
                            />
                        </div>

                        {/* Progressive Disclosure: Serial Number & Password */}
                        {showSerialField && (
                            <div className="counter-grid-2" style={{ marginTop: '0.75rem', marginBottom: '0.75rem' }}>
                                <div className="counter-field">
                                    <label className="counter-label">Serial Number (Optional)</label>
                                    <input
                                        type="text"
                                        value={serialNo}
                                        onChange={e => setSerialNo(e.target.value.toUpperCase())}
                                        placeholder="e.g. 5CD1234XYZ"
                                        className="counter-input"
                                        style={{ fontFamily: 'monospace' }}
                                    />
                                </div>
                                <div className="counter-field">
                                    <label className="counter-label">Device Password / PIN (Optional)</label>
                                    <input
                                        type="text"
                                        value={devicePin}
                                        onChange={e => setDevicePin(e.target.value)}
                                        placeholder="Screen lock PIN if needed for testing"
                                        className="counter-input"
                                    />
                                </div>
                            </div>
                        )}

                        {/* Quick Issue Chips */}
                        <div className="counter-field" style={{ marginTop: '1rem' }}>
                            <label className="counter-label">Quick Issue Chips (Tap to add)</label>
                            <div className="counter-chip-group">
                                {QUICK_ISSUES.map(chip => (
                                    <button
                                        key={chip}
                                        type="button"
                                        onClick={() => handleIssueChipClick(chip)}
                                        className={`counter-chip ${isChipSelected(chip) ? 'active' : ''}`}
                                    >
                                        <span>{isChipSelected(chip) ? '✓' : '+'}</span>
                                        <span>{chip}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* What's the issue? */}
                        <div className="counter-field" style={{ marginTop: '1rem' }}>
                            <label className="counter-label">What&apos;s the issue? (Problem &amp; Notes) *</label>
                            <textarea
                                rows={3}
                                required
                                value={issueText}
                                onChange={e => setIssueText(e.target.value)}
                                placeholder="Describe the problem or tap the quick issue chips above..."
                                className="counter-input"
                                style={{ resize: 'vertical' }}
                            />
                        </div>
                    </div>

                    {/* ── CARD 3: INTAKE CHECKLIST & SUBMIT ── */}
                    <div className="counter-card">
                        <div className="counter-card-header">
                            <h2 className="counter-card-title">
                                <span className="counter-step-badge">3</span>
                                <ClipboardCheck size={18} color="#0EA5E9" />
                                Intake Checklist &amp; Submit
                            </h2>
                        </div>

                        {/* Accessories Toggle Pills */}
                        <div className="counter-field">
                            <label className="counter-label">Accessories Received with Device</label>
                            <div className="counter-chip-group">
                                {ACCESSORY_OPTIONS.map(acc => {
                                    const active = accessories.includes(acc);
                                    return (
                                        <button
                                            key={acc}
                                            type="button"
                                            onClick={() => handleAccessoryToggle(acc)}
                                            className={`counter-chip ${active ? 'active' : ''}`}
                                            style={{ padding: '0.6rem 1.05rem', fontSize: '0.88rem' }}
                                        >
                                            <span>{active ? '✓' : '+'}</span>
                                            <span>{acc}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Delivery Date & Advance Paid */}
                        <div className="counter-grid-2" style={{ marginTop: '1.1rem' }}>
                            <div className="counter-field">
                                <label className="counter-label">
                                    <span>Estimated Delivery Date</span>
                                    <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>Default: +2 days</span>
                                </label>
                                <div style={{ position: 'relative' }}>
                                    <Calendar size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                                    <input
                                        type="date"
                                        value={estimatedDelivery}
                                        onChange={e => setEstimatedDelivery(e.target.value)}
                                        className="counter-input"
                                        style={{ paddingLeft: '2.35rem' }}
                                    />
                                </div>
                            </div>

                            <div className="counter-field">
                                <label className="counter-label">Advance Paid (₹, Optional)</label>
                                <div style={{ position: 'relative' }}>
                                    <IndianRupee size={16} color="#94a3b8" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                                    <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={advancePaid}
                                        onChange={e => setAdvancePaid(e.target.value)}
                                        placeholder="0"
                                        className="counter-input"
                                        style={{ paddingLeft: '2.35rem', fontWeight: 600 }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Primary Action Button */}
                        <div style={{ marginTop: '1.5rem' }}>
                            <button
                                type="submit"
                                disabled={loading}
                                className="btn-sky"
                                style={{ width: '100%', padding: '1rem 1.5rem', fontSize: '1.05rem' }}
                            >
                                <Printer size={20} />
                                {loading ? 'Saving Service Request...' : 'Save & Print Service Receipt (CSR)'}
                            </button>
                        </div>
                    </div>
                </form>
            ) : (
                /* ── SUCCESS BANNER ── */
                <div className="counter-card non-print" style={{ borderColor: '#0EA5E9', background: '#ffffff' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '0.75rem' }}>
                        <div style={{ background: '#e0f2fe', color: '#0284c7', padding: '10px', borderRadius: '999px' }}>
                            <CheckCircle2 size={28} />
                        </div>
                        <div>
                            <h2 style={{ margin: 0, color: '#0f172a', fontSize: '1.3rem' }}>
                                Service Request Saved — CSR #{successData.csrNumber}
                            </h2>
                            <p style={{ margin: '2px 0 0 0', color: '#64748b', fontSize: '0.92rem' }}>
                                Logged for <b>{successData.customerName}</b> ({successData.customerPhone}) &bull; {successData.brandModel}
                            </p>
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1.25rem' }}>
                        <button type="button" className="btn-sky" onClick={() => setShowReceiptModal(true)}>
                            <Printer size={18} /> Print Service Receipt (CSR)
                        </button>
                        <button type="button" className="btn-whatsapp" onClick={() => handleWhatsAppShare(successData)}>
                            <MessageCircle size={18} /> Share on WhatsApp
                        </button>
                        <button
                            type="button"
                            className="btn-soft"
                            onClick={() => { setSuccessData(null); setShowReceiptModal(false); }}
                        >
                            + Create Another Request
                        </button>
                    </div>
                </div>
            )}

            {/* ── PRINTABLE RECEIPT PORTAL MODAL ── */}
            {successData && showReceiptModal && createPortal(
                <div className="a4-modal-overlay">
                    <div className="a4-modal-toolbar non-print">
                        <span style={{ color: '#e2e8f0', fontSize: '0.9rem', fontWeight: 'bold' }}>
                            SERVICE RECEIPT (CSR #{successData.csrNumber})
                        </span>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                onClick={() => handleWhatsAppShare(successData)}
                                style={{
                                    background: '#16a34a',
                                    color: '#fff',
                                    border: 'none',
                                    padding: '7px 14px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    margin: 0
                                }}
                            >
                                <MessageCircle size={16} /> Share on WhatsApp
                            </button>
                            <button
                                type="button"
                                onClick={() => window.print()}
                                style={{
                                    background: '#0EA5E9',
                                    color: '#fff',
                                    border: 'none',
                                    padding: '7px 16px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    margin: 0
                                }}
                            >
                                <Printer size={16} /> Print (A4)
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowReceiptModal(false)}
                                style={{
                                    background: '#ef4444',
                                    color: '#fff',
                                    border: 'none',
                                    padding: '7px 14px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    margin: 0
                                }}
                            >
                                <X size={16} /> Close
                            </button>
                        </div>
                    </div>

                    <div className="a4-print-sheet" style={{ maxWidth: '210mm' }}>
                        {/* Shop Header */}
                        <div style={{ borderBottom: '2px solid #0f172a', paddingBottom: '10px', marginBottom: '14px', textAlign: 'center' }}>
                            <h1 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase' }}>
                                {printConfig.shopName || 'Hypertech Digital'}
                            </h1>
                            {printConfig.shopAddress && (
                                <div style={{ fontSize: '11px', color: '#334155', marginTop: '3px', whiteSpace: 'pre-line' }}>
                                    {printConfig.shopAddress}
                                </div>
                            )}
                            <div style={{ fontSize: '11px', color: '#334155', marginTop: '3px' }}>
                                {printConfig.shopPhone && <span><b>Phone:</b> {printConfig.shopPhone} &nbsp;|&nbsp; </span>}
                                {printConfig.shopEmail && <span><b>Email:</b> {printConfig.shopEmail}</span>}
                            </div>
                            <div style={{ marginTop: '10px', display: 'inline-block', background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '4px 14px', borderRadius: '4px', fontWeight: 'bold', fontSize: '13px', letterSpacing: '0.8px' }}>
                                CUSTOMER SERVICE RECEIPT (CSR)
                            </div>
                        </div>

                        {/* Metadata Box */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '10px', marginBottom: '12px', fontSize: '12px' }}>
                            <div>
                                <div><b>CSR Number:</b> #{successData.csrNumber}</div>
                                <div><b>Received Date:</b> {successData.date}</div>
                                <div><b>Est. Delivery Date:</b> {successData.estimatedDelivery}</div>
                            </div>
                            <div>
                                <div><b>Service Type:</b> {successData.serviceMode}</div>
                                <div><b>Device Intaken:</b> {successData.isDeviceIntaken ? 'Yes (In-Shop)' : 'No (Onsite)'}</div>
                                <div><b>Advance Paid:</b> {successData.advancePaid > 0 ? formatINR(successData.advancePaid) : '₹0.00'}</div>
                            </div>
                        </div>

                        {/* Customer & Device Box */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px', fontSize: '12px' }}>
                                <div style={{ fontWeight: 'bold', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '6px' }}>CUSTOMER DETAILS</div>
                                <div><b>Name:</b> {successData.customerName}</div>
                                {printConfig.showCustomerPhone && <div><b>Phone:</b> {successData.customerPhone}</div>}
                                {successData.customerCity && <div><b>City:</b> {successData.customerCity}</div>}
                                {printConfig.showCustomerEmail && successData.customerEmail && <div><b>Email:</b> {successData.customerEmail}</div>}
                            </div>

                            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px', fontSize: '12px' }}>
                                <div style={{ fontWeight: 'bold', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '6px' }}>DEVICE DETAILS</div>
                                <div><b>Type:</b> {successData.deviceType}</div>
                                <div><b>Brand &amp; Model:</b> {successData.brandModel}</div>
                                {printConfig.showSerialNo && <div><b>Serial No:</b> {successData.serialNo}</div>}
                                <div><b>Accessories:</b> {successData.accessories}</div>
                            </div>
                        </div>

                        {/* Issue Summary */}
                        <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '10px', marginBottom: '14px', fontSize: '12px' }}>
                            <div style={{ fontWeight: 'bold', marginBottom: '3px' }}>REPORTED ISSUE / NOTES:</div>
                            <div style={{ color: '#334155' }}>{successData.issue}</div>
                        </div>

                        {/* Terms */}
                        <div style={{ borderTop: '1px dashed #94a3b8', paddingTop: '10px', marginBottom: '24px', fontSize: '10.5px', color: '#475569', whiteSpace: 'pre-line', lineHeight: '1.4' }}>
                            <div style={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '4px' }}>TERMS &amp; CONDITIONS:</div>
                            {printConfig.intakeTerms || 'By leaving your device, you agree to our standard terms of service.\nNot responsible for data loss.'}
                        </div>

                        {/* Signatures */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '30px' }}>
                            <div style={{ textAlign: 'center', width: '180px' }}>
                                <div style={{ borderBottom: '1px solid #334155', height: '35px', marginBottom: '4px' }}></div>
                                <div style={{ fontSize: '11px', fontWeight: '600' }}>Customer Signature</div>
                            </div>
                            <div style={{ textAlign: 'center', width: '220px' }}>
                                <div style={{ fontSize: '11px', fontWeight: 'bold', marginBottom: '4px' }}>For {printConfig.shopName || 'Hypertech Digital'}</div>
                                <div style={{ borderBottom: '1px solid #334155', height: '25px', marginBottom: '4px' }}></div>
                                <div style={{ fontSize: '11px', fontWeight: '600' }}>Received By / Staff Signature</div>
                            </div>
                        </div>
                    </div>
                </div>,
                document.getElementById('print-root') || document.body
            )}
        </div>
    );
}
