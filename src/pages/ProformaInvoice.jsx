import { useState, useEffect, useMemo } from 'react';
import { api } from '../lib/api';
import { v4 as uuidv4 } from 'uuid';
import { useAuth } from '../context/AuthContext';
import {
    Search, Plus, Trash2, Printer, MessageCircle, Save,
    CheckCircle2, AlertCircle, User, FileText, ChevronUp, X
} from 'lucide-react';
import TopTabHeader from '../components/TopTabHeader';
import A4PrintModal from '../components/A4PrintModal';
import {
    formatINR, normalizeIndianPhone, isValidIndianPhone,
    buildWhatsAppUrl, INDIAN_STATES, detectStateFromGstin
} from '../lib/formatters';

const DEFAULT_REPAIR_NOTE = '30 Days Service Warranty on repaired components. Quotation valid for 15 days.';
const DEFAULT_SALES_NOTE = 'Includes 1 to 3 Years Manufacturer Warranty on new components. Quotation valid for 15 days.';

const COMMON_SUGGESTIONS = [
    { name: 'Service & Repair Labor Charge', hsn: '998713', rate: 500, gst_rate: 18 },
    { name: 'Device Diagnostics & Inspection Fee', hsn: '998713', rate: 250, gst_rate: 18 },
    { name: 'Laptop LED / LCD Screen Replacement', hsn: '8473', rate: 4200, gst_rate: 18 },
    { name: 'OS Installation & Performance Tuning', hsn: '998713', rate: 450, gst_rate: 18 },
    { name: 'Chip-Level Motherboard Repair', hsn: '998713', rate: 1500, gst_rate: 18 },
    { name: 'Laptop Internal Keyboard Replacement', hsn: '8471', rate: 1250, gst_rate: 18 },
    { name: 'OEM Replacement Laptop Battery', hsn: '8507', rate: 2200, gst_rate: 18 },
    { name: 'Printer General Service & Roller Cleaning', hsn: '998713', rate: 450, gst_rate: 18 },
    { name: 'Thermal Overhaul & Cooling Fan Service', hsn: '998713', rate: 600, gst_rate: 18 },
    { name: 'Hinge & Body Fabrication Work', hsn: '998713', rate: 850, gst_rate: 18 },
    { name: 'Custom PC Assembly, Burn-In & Setup', hsn: '998713', rate: 1000, gst_rate: 18 }
];

function createEmptyRow(gstRate = 18) {
    return {
        rowId: uuidv4(),
        name: '',
        hsn: '8473',
        qty: 1,
        rate: '',
        gst_rate: gstRate,
        inventoryId: null
    };
}

export default function ProformaInvoice() {
    const { user } = useAuth();

    // Step 1: Quick Auto-fill Search & Quote Type
    const [quickSearch, setQuickSearch] = useState('');
    const [showQuickResults, setShowQuickResults] = useState(false);
    const [linkedJob, setLinkedJob] = useState(null);
    const [quoteType, setQuoteType] = useState('service'); // 'service' | 'sales'

    // Step 2: Customer & Subject
    const [phone, setPhone] = useState('');
    const [customerName, setCustomerName] = useState('');
    const [showGstinAddress, setShowGstinAddress] = useState(false);
    const [customerGstin, setCustomerGstin] = useState('');
    const [billingAddress, setBillingAddress] = useState('');
    const [placeOfSupply, setPlaceOfSupply] = useState('Kerala');
    const [matchedCustomers, setMatchedCustomers] = useState([]);

    const [quoteTitle, setQuoteTitle] = useState('');
    const [warrantyNotes, setWarrantyNotes] = useState(DEFAULT_REPAIR_NOTE);
    const [notesEditedManually, setNotesEditedManually] = useState(false);

    // Step 3: Line-Item Builder
    const [items, setItems] = useState([createEmptyRow(18)]);
    const [pricesIncludeGst, setPricesIncludeGst] = useState(false);
    const [showHsnCol, setShowHsnCol] = useState(false);
    const [activeSuggestRow, setActiveSuggestRow] = useState(null);

    // Loaded Catalog Data
    const [allJobs, setAllJobs] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [inventory, setInventory] = useState([]);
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

    // Save / Print / Feedback state
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [draftToast, setDraftToast] = useState('');
    const [savedPackage, setSavedPackage] = useState(null);
    const [showPrintModal, setShowPrintModal] = useState(false);

    const loadInitialData = async () => {
        try {
            const settings = await api.getSettings();
            if (settings.print_settings) {
                const parsed = JSON.parse(settings.print_settings);
                setPrintConfig(prev => ({ ...prev, ...parsed }));
                if (parsed.stateName) setPlaceOfSupply(parsed.stateName);
                if (parsed.defaultGstRate !== undefined) {
                    const defRate = parseFloat(parsed.defaultGstRate) || 18;
                    setItems(prev => prev.map((r, i) => i === 0 && !r.name ? { ...r, gst_rate: defRate } : r));
                }
            }
        } catch (e) {}

        try {
            const res = await fetch('/api/customers');
            const custs = await res.json();
            setCustomers(Array.isArray(custs) ? custs : []);
        } catch (e) {}

        try {
            const inv = await api.getInventory();
            setInventory(Array.isArray(inv) ? inv : []);
        } catch (e) {}

        try {
            const jobs = await api.getComplaints(true);
            setAllJobs(Array.isArray(jobs) ? jobs : []);

            const params = new URLSearchParams(window.location.search);
            const jobId = params.get('jobId');
            if (jobId && Array.isArray(jobs)) {
                const found = jobs.find(j => j.id === jobId);
                if (found) handleSelectJob(found);
            }
        } catch (e) {}
    };

    useEffect(() => {
        loadInitialData();
    }, []);

    // Switch default quote notes automatically unless manually edited
    const handleQuoteTypeChange = (type) => {
        setQuoteType(type);
        if (type === 'sales') {
            setLinkedJob(null);
            if (!quoteTitle.trim() || quoteTitle.endsWith('Repair')) {
                setQuoteTitle('Custom Desktop PC Build');
            }
            if (!notesEditedManually) setWarrantyNotes(DEFAULT_SALES_NOTE);
        } else {
            if (quoteTitle === 'Custom Desktop PC Build') setQuoteTitle('');
            if (!notesEditedManually) setWarrantyNotes(DEFAULT_REPAIR_NOTE);
        }
    };

    // Quick search matching (CSR jobs + existing customers)
    const quickSearchMatches = useMemo(() => {
        const q = quickSearch.trim().toLowerCase();
        const activeJobs = allJobs.filter(j => {
            const s = (j.status || '').trim().toLowerCase();
            if (!q) return s !== 'delivered' && s !== 'completed' && s !== 'cancelled';
            return (
                (j.csr_number || '').toLowerCase().includes(q) ||
                (j.customerName || '').toLowerCase().includes(q) ||
                (j.customerPhone || '').toLowerCase().includes(q) ||
                (j.item_name || '').toLowerCase().includes(q)
            );
        }).slice(0, 7);

        const custMatches = q.length >= 2 ? customers.filter(c =>
            (c.name || '').toLowerCase().includes(q) ||
            (c.phone || '').toLowerCase().includes(q)
        ).slice(0, 4) : [];

        return { jobs: activeJobs, customers: custMatches };
    }, [allJobs, customers, quickSearch]);

    const handleSelectJob = async (job) => {
        if (!job) return;
        setLinkedJob(job);
        setQuoteType('service');
        setQuickSearch('');
        setShowQuickResults(false);

        const cleanTitle = job.item_name
            ? (job.item_name.toLowerCase().includes('repair') ? job.item_name : `${job.item_name} Repair`)
            : 'Device Service & Repair';
        setQuoteTitle(cleanTitle);

        let cust = customers.find(c => c.id === job.customer_id);
        if (!cust && job.customer_id) {
            try { cust = await api.getCustomer(job.customer_id); } catch (e) {}
        }

        setPhone(normalizeIndianPhone(cust?.phone || job.customerPhone || ''));
        setCustomerName(cust?.name || job.customerName || '');
        if (cust?.address) {
            setBillingAddress(cust.address);
            setShowGstinAddress(true);
        }

        // Load existing invoice lines if any
        try {
            const invs = await api.getInvoices(job.id);
            if (invs && invs.length > 0) {
                const inv = invs[0];
                if (inv.customer_gstin) {
                    setCustomerGstin(inv.customer_gstin);
                    setShowGstinAddress(true);
                    setPlaceOfSupply(detectStateFromGstin(inv.customer_gstin, printConfig.stateName || 'Kerala'));
                }
                if (inv.place_of_supply) setPlaceOfSupply(inv.place_of_supply);
                if (inv.gst_inclusive !== undefined) setPricesIncludeGst(Boolean(inv.gst_inclusive));
                if (inv.notes) {
                    setWarrantyNotes(inv.notes);
                    setNotesEditedManually(true);
                }

                const loadedRows = [];
                if (parseFloat(inv.service_fees) > 0) {
                    loadedRows.push({
                        rowId: uuidv4(),
                        name: 'Service & Repair Labor Charge',
                        hsn: '998713',
                        qty: 1,
                        rate: String(inv.service_fees),
                        gst_rate: parseFloat(inv.gst_rate) ?? 18
                    });
                }
                if (inv.spares) {
                    try {
                        const parsed = typeof inv.spares === 'string' ? JSON.parse(inv.spares) : inv.spares;
                        if (Array.isArray(parsed)) {
                            parsed.forEach(s => {
                                loadedRows.push({
                                    rowId: uuidv4(),
                                    name: s.name || '',
                                    hsn: s.hsn || s.hsn_code || '8473',
                                    qty: parseFloat(s.qty) || 1,
                                    rate: String(s.unit_price !== undefined ? s.unit_price : (s.cost ?? '')),
                                    gst_rate: s.gst_rate !== undefined ? parseFloat(s.gst_rate) : (parseFloat(inv.gst_rate) ?? 18),
                                    inventoryId: s.id || null
                                });
                            });
                        }
                    } catch (e) {}
                }
                if (loadedRows.length > 0) setItems(loadedRows);
            }
        } catch (e) {}
    };

    const handleSelectCustomerOnly = (cust) => {
        if (!cust) return;
        setPhone(normalizeIndianPhone(cust.phone) || cust.phone || '');
        setCustomerName(cust.name || '');
        if (cust.address) {
            setBillingAddress(cust.address);
            setShowGstinAddress(true);
        }
        setShowQuickResults(false);
        setMatchedCustomers([]);
        setQuickSearch('');
    };

    const handlePhoneChange = (rawVal) => {
        const cleaned = normalizeIndianPhone(rawVal);
        setPhone(cleaned);
        if (cleaned.length >= 4) {
            const matches = customers.filter(c => normalizeIndianPhone(c.phone).includes(cleaned));
            setMatchedCustomers(matches);
            if (cleaned.length === 10) {
                const exact = customers.filter(c => normalizeIndianPhone(c.phone) === cleaned);
                if (exact.length === 1) {
                    setCustomerName(exact[0].name || '');
                    if (exact[0].address) setBillingAddress(exact[0].address);
                    setMatchedCustomers([]);
                }
            }
        } else {
            setMatchedCustomers([]);
        }
    };

    const handleGstinChange = (val) => {
        const upper = val.toUpperCase();
        setCustomerGstin(upper);
        if (upper.length >= 2) {
            setPlaceOfSupply(detectStateFromGstin(upper, printConfig.stateName || 'Kerala'));
        }
    };

    // Catalog + common presets merged for smart row autocomplete
    const suggestionPool = useMemo(() => {
        const invItems = inventory.map(item => ({
            id: item.id,
            name: item.name,
            hsn: item.hsn_code || '8473',
            rate: parseFloat(item.unit_price) || 0,
            gst_rate: item.gst_rate !== undefined ? parseFloat(item.gst_rate) : 18,
            stock: item.quantity,
            source: 'Stock'
        }));
        const common = COMMON_SUGGESTIONS.map(c => ({ ...c, source: 'Common' }));
        return [...invItems, ...common];
    }, [inventory]);

    const getRowSuggestions = (query) => {
        const q = (query || '').trim().toLowerCase();
        if (!q) return suggestionPool.slice(0, 8);
        return suggestionPool.filter(s => s.name.toLowerCase().includes(q)).slice(0, 8);
    };

    // Line-item handlers
    const updateRow = (rowId, patch) => {
        setItems(prev => prev.map(r => r.rowId === rowId ? { ...r, ...patch } : r));
    };

    const applySuggestionToRow = (rowId, suggestion) => {
        updateRow(rowId, {
            name: suggestion.name,
            hsn: suggestion.hsn || '8473',
            rate: String(suggestion.rate),
            gst_rate: suggestion.gst_rate ?? 18,
            inventoryId: suggestion.id || null
        });
        setActiveSuggestRow(null);
    };

    const addEmptyRow = () => {
        const defRate = parseFloat(printConfig.defaultGstRate) || 18;
        setItems(prev => [...prev, createEmptyRow(defRate)]);
    };

    const addQuickLine = (presetName, defaultHsn, defaultRate, defaultGst = 18) => {
        setItems(prev => {
            // If only 1 empty blank row exists, replace it so user doesn't have an awkward blank top row
            if (prev.length === 1 && !prev[0].name.trim() && !prev[0].rate) {
                return [{
                    rowId: prev[0].rowId,
                    name: presetName,
                    hsn: defaultHsn,
                    qty: 1,
                    rate: String(defaultRate),
                    gst_rate: defaultGst,
                    inventoryId: null
                }];
            }
            return [...prev, {
                rowId: uuidv4(),
                name: presetName,
                hsn: defaultHsn,
                qty: 1,
                rate: String(defaultRate),
                gst_rate: defaultGst,
                inventoryId: null
            }];
        });
    };

    const removeRow = (rowId) => {
        setItems(prev => {
            if (prev.length <= 1) return [createEmptyRow(parseFloat(printConfig.defaultGstRate) || 18)];
            return prev.filter(r => r.rowId !== rowId);
        });
    };

    // ── LIVE GST & TOTAL CALCULATIONS ──
    const shopState = (printConfig.stateName || 'Kerala').trim().toLowerCase();
    const isInterState = placeOfSupply.trim().toLowerCase() !== shopState;

    const computedLines = useMemo(() => {
        return items.map(row => {
            const qty = Math.max(1, parseFloat(row.qty) || 1);
            const rate = parseFloat(row.rate) || 0;
            const gstPct = parseFloat(row.gst_rate) || 0;
            const gross = qty * rate;

            let taxable = 0;
            let tax = 0;
            let total = 0;

            if (pricesIncludeGst && gstPct > 0) {
                total = gross;
                taxable = gross / (1 + gstPct / 100);
                tax = total - taxable;
            } else {
                taxable = gross;
                tax = taxable * (gstPct / 100);
                total = taxable + tax;
            }

            return {
                ...row,
                qty,
                rate,
                gstPct,
                taxable: Math.round(taxable * 100) / 100,
                tax: Math.round(tax * 100) / 100,
                total: Math.round(total * 100) / 100
            };
        });
    }, [items, pricesIncludeGst]);

    const summary = useMemo(() => {
        const subtotal = computedLines.reduce((acc, l) => acc + l.taxable, 0);
        const totalTax = computedLines.reduce((acc, l) => acc + l.tax, 0);
        const cgst = isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
        const sgst = isInterState ? 0 : Math.round((totalTax - cgst) * 100) / 100;
        const igst = isInterState ? Math.round(totalTax * 100) / 100 : 0;

        const rawGrand = subtotal + cgst + sgst + igst;
        const roundedGrand = Math.round(rawGrand);
        const roundOff = Math.round((roundedGrand - rawGrand) * 100) / 100;

        return {
            subtotal: Math.round(subtotal * 100) / 100,
            totalTax: Math.round(totalTax * 100) / 100,
            cgst,
            sgst,
            igst,
            roundOff,
            grandTotal: roundedGrand
        };
    }, [computedLines, isInterState]);

    // Save Quotation helper (used by Preview & Print, Share WhatsApp, and Save Draft)
    const persistQuotation = async (mode = 'print') => {
        setError(null);
        setDraftToast('');

        const cleanPhone = normalizeIndianPhone(phone);
        if (!isValidIndianPhone(cleanPhone)) {
            setError('Please enter a valid 10-digit customer phone number.');
            return null;
        }
        if (!customerName.trim()) {
            setError('Please enter Customer / Company Name.');
            return null;
        }

        const validLines = computedLines.filter(l => l.name.trim() !== '');
        if (validLines.length === 0) {
            setError('Please add at least one item or service charge to the quotation.');
            return null;
        }

        setSaving(true);
        try {
            const now = new Date().toISOString();
            const year = new Date().getFullYear();
            const isSales = quoteType === 'sales';

            let customerId;
            let complaintId;
            let jobRecord;
            let csrCode;

            if (linkedJob && !isSales) {
                complaintId = linkedJob.id;
                customerId = linkedJob.customer_id;
                csrCode = linkedJob.csr_number ? linkedJob.csr_number.replace('#', '') : Math.floor(1000 + Math.random() * 9000);

                if (customerId) {
                    await api.updateCustomer({
                        id: customerId,
                        name: customerName.trim(),
                        phone: cleanPhone,
                        address: billingAddress.trim()
                    }).catch(() => {});
                }
                jobRecord = {
                    ...linkedJob,
                    item_name: quoteTitle.trim() || linkedJob.item_name,
                    issue: warrantyNotes.trim() || linkedJob.issue
                };
            } else {
                const existingCust = customers.find(c =>
                    normalizeIndianPhone(c.phone) === cleanPhone &&
                    c.name && c.name.trim().toLowerCase() === customerName.trim().toLowerCase()
                );

                if (existingCust) {
                    customerId = existingCust.id;
                    await api.updateCustomer({
                        id: customerId,
                        name: customerName.trim(),
                        phone: cleanPhone,
                        address: billingAddress.trim() || existingCust.address || ''
                    });
                } else {
                    customerId = uuidv4();
                    await api.createCustomer({
                        id: customerId,
                        name: customerName.trim(),
                        phone: cleanPhone,
                        address: billingAddress.trim(),
                        created_at: now
                    });
                }

                complaintId = uuidv4();
                const complaintPayload = {
                    id: complaintId,
                    customer_id: customerId,
                    item_name: quoteTitle.trim() || (isSales ? 'Custom Desktop PC Build' : 'Device Repair Estimate'),
                    serial_no: '—',
                    issue: warrantyNotes.trim() || (isSales ? DEFAULT_SALES_NOTE : DEFAULT_REPAIR_NOTE),
                    status: isSales ? 'Quotation' : 'Pending',
                    service_type: isSales ? 'Sales' : 'In-Shop',
                    service_mode: isSales ? 'Direct Sale / Delivery' : 'On Center',
                    is_device_intaken: isSales ? 0 : 1,
                    created_at: now,
                    created_by: user?.username || 'admin'
                };
                jobRecord = await api.createComplaint(complaintPayload);
                csrCode = jobRecord.csr_number ? jobRecord.csr_number.replace('#', '') : Math.floor(1000 + Math.random() * 9000);
            }

            const proformaNo = `PI-${year}-${csrCode}`;
            const serializedLines = validLines.map(l => ({
                id: l.inventoryId || undefined,
                name: l.name.trim(),
                hsn: l.hsn || '8473',
                qty: l.qty,
                unit_price: l.rate,
                gst_rate: l.gstPct,
                taxable: l.taxable,
                tax: l.tax,
                cost: l.taxable,
                total: l.total
            }));

            const invoicePayload = {
                id: uuidv4(),
                complaint_id: complaintId,
                receipt_number: `INV-${csrCode}`,
                proforma_number: proformaNo,
                service_fees: 0,
                part_costs: summary.subtotal,
                taxable_amount: summary.subtotal,
                gst_rate: validLines[0]?.gstPct ?? 18,
                gst_type: summary.totalTax === 0 ? 'NONE' : (isInterState ? 'IGST' : 'CGST_SGST'),
                cgst_amount: summary.cgst,
                sgst_amount: summary.sgst,
                igst_amount: summary.igst,
                round_off: summary.roundOff,
                gst_inclusive: pricesIncludeGst,
                place_of_supply: placeOfSupply,
                notes: warrantyNotes.trim(),
                grand_total: summary.grandTotal,
                total: summary.grandTotal,
                spares: JSON.stringify(serializedLines),
                customer_gstin: customerGstin.trim() || null,
                invoice_type: isSales ? 'SALES_PROFORMA' : 'PROFORMA',
                warranty: warrantyNotes.trim(),
                created_at: now
            };

            await api.createInvoice(invoicePayload);

            const pkg = {
                job: {
                    ...jobRecord,
                    service_type: isSales ? 'Sales' : 'In-Shop',
                    is_device_intaken: isSales ? 0 : 1,
                    created_at: jobRecord.created_at || now
                },
                customer: {
                    id: customerId,
                    name: customerName.trim(),
                    phone: cleanPhone,
                    address: billingAddress.trim(),
                    gstin: customerGstin.trim()
                },
                invoice: invoicePayload,
                lines: serializedLines
            };

            setSavedPackage(pkg);
            if (mode === 'draft') {
                setDraftToast(`Draft saved successfully (${proformaNo} • ${formatINR(summary.grandTotal)})`);
            }
            return pkg;
        } catch (err) {
            console.error(err);
            setError('Could not save quotation: ' + err.message);
            return null;
        } finally {
            setSaving(false);
        }
    };

    const handlePreviewAndPrint = async () => {
        const pkg = await persistQuotation('print');
        if (pkg) setShowPrintModal(true);
    };

    const handleWhatsApp = async () => {
        const pkg = await persistQuotation('whatsapp');
        if (!pkg) return;

        const shop = printConfig.shopName || 'Hypertech Digital';
        const itemsText = pkg.lines
            .map((l, idx) => `${idx + 1}. ${l.name} x${l.qty} — ${formatINR(l.total)}`)
            .join('\n');

        const msg = [
            `*${shop} — Proforma Quotation*`,
            `Quotation #: *${pkg.invoice.proforma_number}*`,
            `Customer: ${pkg.customer.name}`,
            `For: ${quoteTitle.trim() || 'Hardware / Service Estimate'}`,
            ``,
            `*Items & Charges:*`,
            itemsText,
            ``,
            `Subtotal: ${formatINR(summary.subtotal)}`,
            summary.totalTax > 0
                ? (isInterState
                    ? `IGST: ${formatINR(summary.igst)}`
                    : `CGST + SGST: ${formatINR(summary.cgst + summary.sgst)}`)
                : null,
            `*Grand Total: ${formatINR(summary.grandTotal)}*`,
            ``,
            warrantyNotes.trim() ? `Note: ${warrantyNotes.trim()}` : null
        ].filter(Boolean).join('\n');

        window.open(buildWhatsAppUrl(pkg.customer.phone, msg), '_blank', 'noopener,noreferrer');
    };

    const handleSaveDraft = async () => {
        await persistQuotation('draft');
    };

    const phoneValid = phone.length === 10 && isValidIndianPhone(phone);

    return (
        <div className="counter-page">
            <TopTabHeader
                activeTab="proforma"
                title="New Proforma Invoice (GST)"
                subtitle="Create a clean GST quotation for repair estimates or custom PC / hardware sales."
            />

            {error && (
                <div className="non-print" style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#b91c1c',
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontWeight: 600,
                    fontSize: '0.92rem'
                }}>
                    <AlertCircle size={18} />
                    <span>{error}</span>
                </div>
            )}

            {draftToast && (
                <div className="non-print" style={{
                    background: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#047857',
                    padding: '0.85rem 1rem',
                    borderRadius: '10px',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    fontWeight: 600,
                    fontSize: '0.92rem'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <CheckCircle2 size={18} />
                        <span>{draftToast}</span>
                    </div>
                    <button
                        type="button"
                        className="btn-sky"
                        style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }}
                        onClick={() => setShowPrintModal(true)}
                    >
                        <Printer size={14} /> Open A4 Print
                    </button>
                </div>
            )}

            {/* ── STEP 1: QUICK AUTO-FILL BAR (SINGLE COMPACT STRIP) ── */}
            <div className="counter-card non-print" style={{ padding: '1rem 1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                    {/* Unified Search Input */}
                    <div style={{ flex: '1 1 380px', position: 'relative' }}>
                        <Search size={17} color="#0EA5E9" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                        <input
                            type="text"
                            value={quickSearch}
                            onFocus={() => setShowQuickResults(true)}
                            onChange={e => { setQuickSearch(e.target.value); setShowQuickResults(true); }}
                            placeholder="🔍 Search existing CSR #, Customer Phone, or Name to auto-fill (or leave blank for a new quote)"
                            className="counter-input"
                            style={{ paddingLeft: '2.45rem', paddingRight: linkedJob ? '9rem' : '0.9rem' }}
                        />
                        {linkedJob && (
                            <span style={{
                                position: 'absolute',
                                right: '8px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: '#e0f2fe',
                                color: '#0369a1',
                                border: '1px solid #bae6fd',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px'
                            }}>
                                CSR #{linkedJob.csr_number}
                                <X size={13} style={{ cursor: 'pointer' }} onClick={() => setLinkedJob(null)} />
                            </span>
                        )}

                        {showQuickResults && (
                            <div className="counter-dropdown">
                                <div style={{ padding: '6px 12px', fontSize: '0.75rem', fontWeight: 700, color: '#0284c7', background: '#f0f9ff', borderBottom: '1px solid #e0f2fe', display: 'flex', justifyContent: 'space-between' }}>
                                    <span>Select an active CSR ticket or customer to auto-fill</span>
                                    <span style={{ cursor: 'pointer', color: '#64748b' }} onClick={() => setShowQuickResults(false)}>Close ✕</span>
                                </div>
                                {quickSearchMatches.jobs.length === 0 && quickSearchMatches.customers.length === 0 ? (
                                    <div style={{ padding: '12px', fontSize: '0.84rem', color: '#64748b', textAlign: 'center' }}>
                                        No matching records found — just enter Customer details below.
                                    </div>
                                ) : (
                                    <>
                                        {quickSearchMatches.jobs.map(j => (
                                            <div key={j.id} className="counter-dropdown-item" onClick={() => handleSelectJob(j)}>
                                                <div>
                                                    <div style={{ fontWeight: 700, color: '#0f172a' }}>
                                                        <span style={{ color: '#0EA5E9', fontFamily: 'monospace', marginRight: '6px' }}>#{j.csr_number || 'CSR'}</span>
                                                        {j.item_name}
                                                    </div>
                                                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                                                        {j.customerName || 'Customer'} &bull; {j.customerPhone || '—'}
                                                    </div>
                                                </div>
                                                <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#334155', fontWeight: 600 }}>
                                                    {j.status || 'Pending'}
                                                </span>
                                            </div>
                                        ))}
                                        {quickSearchMatches.customers.map(c => (
                                            <div key={c.id} className="counter-dropdown-item" onClick={() => handleSelectCustomerOnly(c)}>
                                                <div>
                                                    <div style={{ fontWeight: 700, color: '#0f172a' }}>{c.name}</div>
                                                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Customer &bull; {c.phone}</div>
                                                </div>
                                                <span style={{ color: '#0EA5E9', fontWeight: 700, fontSize: '0.78rem' }}>Use Customer</span>
                                            </div>
                                        ))}
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Subtle Quote Type Selector */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#64748b' }}>Quote Type:</span>
                        <div className="counter-segmented">
                            <button
                                type="button"
                                onClick={() => handleQuoteTypeChange('service')}
                                className={`counter-segmented-btn ${quoteType === 'service' ? 'active' : ''}`}
                            >
                                Repair / Service
                            </button>
                            <button
                                type="button"
                                onClick={() => handleQuoteTypeChange('sales')}
                                className={`counter-segmented-btn ${quoteType === 'sales' ? 'active' : ''}`}
                            >
                                New PC / Product Sale
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── STEP 2: CLEAN 2-COLUMN CUSTOMER & SUBJECT CARD ── */}
            <div className="counter-card non-print">
                <div className="counter-grid-2">
                    {/* Left: Customer */}
                    <div>
                        <div className="counter-card-header" style={{ marginBottom: '0.9rem', paddingBottom: '0.6rem' }}>
                            <h2 className="counter-card-title">
                                <User size={18} color="#0EA5E9" />
                                Customer
                            </h2>
                        </div>

                        <div className="counter-field">
                            <label className="counter-label">
                                <span>Customer Phone *</span>
                                {phone.length > 0 && (
                                    <span style={{ fontSize: '0.75rem', color: phoneValid ? '#059669' : '#d97706' }}>
                                        {phoneValid ? '✓ 10 digits' : `${phone.length}/10 digits`}
                                    </span>
                                )}
                            </label>
                            <input
                                type="tel"
                                inputMode="numeric"
                                required
                                value={phone}
                                onChange={e => handlePhoneChange(e.target.value)}
                                placeholder="10-digit mobile number"
                                className="counter-input"
                                style={{ fontWeight: 600 }}
                            />
                            {matchedCustomers.length > 0 && (
                                <div className="counter-dropdown">
                                    {matchedCustomers.map(c => (
                                        <div key={c.id} className="counter-dropdown-item" onClick={() => handleSelectCustomerOnly(c)}>
                                            <div>
                                                <div style={{ fontWeight: 700 }}>{c.name}</div>
                                                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.phone}</div>
                                            </div>
                                            <span style={{ color: '#0EA5E9', fontWeight: 700, fontSize: '0.78rem' }}>Fill</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="counter-field">
                            <label className="counter-label">Customer / Company Name *</label>
                            <input
                                type="text"
                                required
                                value={customerName}
                                onChange={e => setCustomerName(e.target.value)}
                                placeholder="e.g. Sethu Prakash / Apex Corp"
                                className="counter-input"
                            />
                        </div>

                        {/* Progressive Disclosure for GSTIN & Billing Address */}
                        <div>
                            <button
                                type="button"
                                className="counter-toggle-link"
                                onClick={() => setShowGstinAddress(!showGstinAddress)}
                            >
                                {showGstinAddress ? <ChevronUp size={15} /> : <Plus size={15} />}
                                {showGstinAddress ? 'Hide GSTIN & Billing Address' : 'Add GSTIN / Billing Address'}
                            </button>

                            {showGstinAddress && (
                                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px dashed #e2ddd0' }}>
                                    <div className="counter-grid-2" style={{ gap: '0.75rem', marginBottom: '0.75rem' }}>
                                        <div className="counter-field">
                                            <label className="counter-label">Customer GSTIN</label>
                                            <input
                                                type="text"
                                                value={customerGstin}
                                                onChange={e => handleGstinChange(e.target.value)}
                                                placeholder="32AAAAA0000A1Z5"
                                                className="counter-input"
                                                style={{ fontFamily: 'monospace' }}
                                            />
                                        </div>
                                        <div className="counter-field">
                                            <label className="counter-label">Place of Supply (State)</label>
                                            <select
                                                value={placeOfSupply}
                                                onChange={e => setPlaceOfSupply(e.target.value)}
                                                className="counter-input"
                                            >
                                                {INDIAN_STATES.map(st => (
                                                    <option key={st.code} value={st.name}>
                                                        {st.name} ({st.code})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                    <div className="counter-field">
                                        <label className="counter-label">Billing Address</label>
                                        <textarea
                                            rows={2}
                                            value={billingAddress}
                                            onChange={e => setBillingAddress(e.target.value)}
                                            placeholder="Street address, city, pincode..."
                                            className="counter-input"
                                            style={{ resize: 'vertical' }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Device / Quote Title */}
                    <div>
                        <div className="counter-card-header" style={{ marginBottom: '0.9rem', paddingBottom: '0.6rem' }}>
                            <h2 className="counter-card-title">
                                <FileText size={18} color="#0EA5E9" />
                                {quoteType === 'sales' ? 'Quotation Subject' : 'Device / Repair Subject'}
                            </h2>
                        </div>

                        <div className="counter-field">
                            <label className="counter-label">Device / Quotation Title *</label>
                            <input
                                type="text"
                                value={quoteTitle}
                                onChange={e => setQuoteTitle(e.target.value)}
                                placeholder={quoteType === 'sales' ? 'e.g. Custom Desktop PC Build' : 'e.g. Dell Inspiron 15 Repair'}
                                className="counter-input"
                                style={{ fontWeight: 600 }}
                            />
                        </div>

                        <div className="counter-field">
                            <label className="counter-label">Warranty / Notes</label>
                            <textarea
                                rows={3}
                                value={warrantyNotes}
                                onChange={e => { setWarrantyNotes(e.target.value); setNotesEditedManually(true); }}
                                placeholder="Warranty period, validity, or estimate notes..."
                                className="counter-input"
                                style={{ resize: 'vertical' }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* ── STEP 3: SIMPLE LINE-ITEM BUILDER ── */}
            <div className="counter-card non-print">
                <div className="counter-card-header">
                    <h2 className="counter-card-title">
                        Items &amp; Charges
                    </h2>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        {/* Show / Hide HSN Codes Toggle */}
                        <button
                            type="button"
                            className="counter-toggle-link"
                            onClick={() => setShowHsnCol(!showHsnCol)}
                        >
                            {showHsnCol ? 'Hide HSN/SAC' : '+ Show HSN/SAC'}
                        </button>

                        {/* Prices Include GST vs Add GST Extra */}
                        <div className="counter-segmented">
                            <button
                                type="button"
                                onClick={() => setPricesIncludeGst(false)}
                                className={`counter-segmented-btn ${!pricesIncludeGst ? 'active' : ''}`}
                            >
                                Add GST Extra
                            </button>
                            <button
                                type="button"
                                onClick={() => setPricesIncludeGst(true)}
                                className={`counter-segmented-btn ${pricesIncludeGst ? 'active' : ''}`}
                            >
                                Prices Include GST
                            </button>
                        </div>
                    </div>
                </div>

                {/* Spreadsheet Table */}
                <div className="table-responsive" style={{ overflow: 'visible' }}>
                    <table className="line-items-table">
                        <thead>
                            <tr>
                                <th style={{ width: '32px', textAlign: 'center' }}>#</th>
                                <th>Item / Service Description</th>
                                {showHsnCol && <th style={{ width: '95px' }}>HSN/SAC</th>}
                                <th style={{ width: '74px', textAlign: 'center' }}>Qty</th>
                                <th style={{ width: '120px', textAlign: 'right' }}>Rate (₹)</th>
                                <th style={{ width: '96px', textAlign: 'center' }}>GST %</th>
                                <th style={{ width: '125px', textAlign: 'right' }}>Amount (₹)</th>
                                <th style={{ width: '42px' }}></th>
                            </tr>
                        </thead>
                        <tbody>
                            {computedLines.map((row, idx) => {
                                const suggestions = activeSuggestRow === row.rowId ? getRowSuggestions(row.name) : [];
                                return (
                                    <tr key={row.rowId}>
                                        <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>{idx + 1}</td>
                                        <td style={{ position: 'relative' }}>
                                            <input
                                                type="text"
                                                value={row.name}
                                                onFocus={() => setActiveSuggestRow(row.rowId)}
                                                onBlur={() => setTimeout(() => setActiveSuggestRow(cur => cur === row.rowId ? null : cur), 180)}
                                                onChange={e => { updateRow(row.rowId, { name: e.target.value }); setActiveSuggestRow(row.rowId); }}
                                                placeholder="Type item, spare part, or service (autocomplete)..."
                                            />
                                            {activeSuggestRow === row.rowId && suggestions.length > 0 && (
                                                <div className="counter-dropdown" style={{ top: 'calc(100% + 2px)' }}>
                                                    {suggestions.map((sug, sIdx) => (
                                                        <div
                                                            key={sIdx}
                                                            className="counter-dropdown-item"
                                                            onMouseDown={() => applySuggestionToRow(row.rowId, sug)}
                                                        >
                                                            <div>
                                                                <div style={{ fontWeight: 600, color: '#0f172a' }}>{sug.name}</div>
                                                                <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                                                                    {sug.source}{sug.stock !== undefined ? ` • Stock: ${sug.stock}` : ''} • GST {sug.gst_rate}%
                                                                </div>
                                                            </div>
                                                            <div style={{ fontWeight: 700, color: '#0284c7', whiteSpace: 'nowrap' }}>
                                                                {formatINR(sug.rate)}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </td>

                                        {showHsnCol && (
                                            <td>
                                                <input
                                                    type="text"
                                                    value={row.hsn}
                                                    onChange={e => updateRow(row.rowId, { hsn: e.target.value })}
                                                    placeholder="8473"
                                                    style={{ fontFamily: 'monospace' }}
                                                />
                                            </td>
                                        )}

                                        <td>
                                            <input
                                                type="number"
                                                min="1"
                                                step="1"
                                                value={row.qty}
                                                onChange={e => updateRow(row.rowId, { qty: e.target.value })}
                                                style={{ textAlign: 'center' }}
                                            />
                                        </td>

                                        <td>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={row.rate}
                                                onChange={e => updateRow(row.rowId, { rate: e.target.value })}
                                                placeholder="0.00"
                                                style={{ textAlign: 'right', fontWeight: 600 }}
                                            />
                                        </td>

                                        <td>
                                            <select
                                                value={row.gst_rate}
                                                onChange={e => updateRow(row.rowId, { gst_rate: parseFloat(e.target.value) })}
                                            >
                                                <option value={0}>0%</option>
                                                <option value={5}>5%</option>
                                                <option value={12}>12%</option>
                                                <option value={18}>18%</option>
                                                <option value={28}>28%</option>
                                            </select>
                                        </td>

                                        <td style={{ textAlign: 'right', fontWeight: 700, color: row.total < 0 ? '#16a34a' : '#0f172a', fontSize: '0.92rem' }}>
                                            {formatINR(row.total)}
                                        </td>

                                        <td style={{ textAlign: 'center' }}>
                                            <button
                                                type="button"
                                                onClick={() => removeRow(row.rowId)}
                                                title="Remove item"
                                                style={{ background: 'transparent', border: 'none', color: '#94a3b8', padding: '4px', cursor: 'pointer', margin: 0 }}
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Quick Row Add Buttons Below Table */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.9rem', flexWrap: 'wrap', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={addEmptyRow} className="counter-chip" style={{ background: '#e0f2fe', borderColor: '#7dd3fc', color: '#0369a1' }}>
                            <Plus size={14} /> Add Line Item
                        </button>
                        <button type="button" onClick={() => addQuickLine('Service & Repair Labor Charge', '998713', 500, 18)} className="counter-chip">
                            + Labor Charge
                        </button>
                        <button type="button" onClick={() => addQuickLine('Diagnostics & Inspection Fee', '998713', 250, 18)} className="counter-chip">
                            + Diagnostics Fee
                        </button>
                        <button type="button" onClick={() => addQuickLine('Discount', '998713', -100, 0)} className="counter-chip">
                            + Discount
                        </button>
                    </div>
                </div>

                {/* ── STEP 4: RIGHT-ALIGNED SUMMARY BOX ── */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid #f1ede4' }}>
                    <div style={{
                        width: '100%',
                        maxWidth: '380px',
                        background: '#FAF7F2',
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '1rem 1.25rem'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.92rem', color: '#475569' }}>
                            <span>Subtotal (Taxable)</span>
                            <span style={{ fontWeight: 600, color: '#0f172a' }}>{formatINR(summary.subtotal)}</span>
                        </div>

                        {!isInterState ? (
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.9rem', color: '#475569' }}>
                                <span>CGST + SGST</span>
                                <span>{formatINR(summary.cgst)} + {formatINR(summary.sgst)}</span>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.9rem', color: '#475569' }}>
                                <span>IGST ({placeOfSupply})</span>
                                <span>{formatINR(summary.igst)}</span>
                            </div>
                        )}

                        {summary.roundOff !== 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem', fontSize: '0.88rem', color: '#64748b' }}>
                                <span>Round Off</span>
                                <span>{summary.roundOff > 0 ? `+ ${formatINR(summary.roundOff)}` : formatINR(summary.roundOff)}</span>
                            </div>
                        )}

                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginTop: '0.65rem',
                            paddingTop: '0.75rem',
                            borderTop: '2px solid #e2ddd0',
                            fontSize: '1.2rem',
                            fontWeight: 800,
                            color: '#0284c7'
                        }}>
                            <span>Grand Total</span>
                            <span>{formatINR(summary.grandTotal)}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── PROMINENT BOTTOM ACTION BAR ── */}
            <div className="counter-action-bar non-print">
                <div style={{ fontSize: '0.9rem', color: '#475569' }}>
                    Total Payable: <b style={{ fontSize: '1.15rem', color: '#0f172a', marginLeft: '4px' }}>{formatINR(summary.grandTotal)}</b>
                </div>
                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <button type="button" onClick={handleSaveDraft} disabled={saving} className="btn-soft">
                        <Save size={17} /> Save Draft
                    </button>
                    <button type="button" onClick={handleWhatsApp} disabled={saving} className="btn-whatsapp">
                        <MessageCircle size={17} /> Share on WhatsApp
                    </button>
                    <button type="button" onClick={handlePreviewAndPrint} disabled={saving} className="btn-sky">
                        <Printer size={17} /> {saving ? 'Saving...' : 'Preview & Print A4 PDF'}
                    </button>
                </div>
            </div>

            {/* A4 Print Modal */}
            {savedPackage && (
                <A4PrintModal
                    isOpen={showPrintModal}
                    onClose={() => setShowPrintModal(false)}
                    initialDocType="proforma"
                    job={savedPackage.job}
                    customer={savedPackage.customer}
                    invoice={savedPackage.invoice}
                    config={printConfig}
                />
            )}
        </div>
    );
}
