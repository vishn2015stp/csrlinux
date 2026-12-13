// Indian currency & phone formatting utilities and GST state helpers

export function formatINR(amount, includeSymbol = true) {
    const num = parseFloat(amount) || 0;
    const formatted = new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(Math.abs(num));
    const sign = num < 0 ? '-' : '';
    return includeSymbol ? `${sign}₹${formatted}` : `${sign}${formatted}`;
}

export function normalizeIndianPhone(input) {
    if (!input) return '';
    let digits = String(input).replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
        digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith('0')) {
        digits = digits.slice(1);
    }
    return digits.slice(0, 10);
}

export function isValidIndianPhone(phone) {
    const clean = normalizeIndianPhone(phone);
    return /^[6-9]\d{9}$/.test(clean) || /^\d{10}$/.test(clean);
}

export function buildWhatsAppUrl(phone, message) {
    const digits = normalizeIndianPhone(phone);
    const target = digits.length === 10 ? `91${digits}` : String(phone || '').replace(/\D/g, '');
    const encoded = encodeURIComponent(message);
    return target ? `https://wa.me/${target}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export const INDIAN_STATES = [
    { code: '32', name: 'Kerala' },
    { code: '33', name: 'Tamil Nadu' },
    { code: '29', name: 'Karnataka' },
    { code: '36', name: 'Telangana' },
    { code: '37', name: 'Andhra Pradesh' },
    { code: '27', name: 'Maharashtra' },
    { code: '07', name: 'Delhi' },
    { code: '24', name: 'Gujarat' },
    { code: '09', name: 'Uttar Pradesh' },
    { code: '19', name: 'West Bengal' },
    { code: '08', name: 'Rajasthan' },
    { code: '06', name: 'Haryana' },
    { code: '03', name: 'Punjab' },
    { code: '23', name: 'Madhya Pradesh' },
    { code: '21', name: 'Odisha' },
    { code: '10', name: 'Bihar' },
    { code: '18', name: 'Assam' },
    { code: '30', name: 'Goa' },
    { code: '34', name: 'Puducherry' },
    { code: '04', name: 'Chandigarh' },
    { code: '02', name: 'Himachal Pradesh' },
    { code: '05', name: 'Uttarakhand' },
    { code: '20', name: 'Jharkhand' },
    { code: '22', name: 'Chhattisgarh' },
    { code: '01', name: 'Jammu & Kashmir' },
    { code: '12', name: 'Arunachal Pradesh' },
    { code: '14', name: 'Manipur' },
    { code: '17', name: 'Meghalaya' },
    { code: '15', name: 'Mizoram' },
    { code: '13', name: 'Nagaland' },
    { code: '11', name: 'Sikkim' },
    { code: '16', name: 'Tripura' }
];

export function detectStateFromGstin(gstin, fallbackState = 'Kerala') {
    const clean = (gstin || '').trim();
    if (clean.length >= 2) {
        const prefix = clean.slice(0, 2);
        const match = INDIAN_STATES.find(s => s.code === prefix);
        if (match) return match.name;
    }
    return fallbackState;
}
