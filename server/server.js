require('dotenv').config({ path: require('path').resolve(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');
const db = require('./db.js');
const { randomUUID: uuidv4 } = require('crypto');
const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');
const { generatePendingBookPdf } = require('./pdfGenerator.js');

const envPath = path.resolve(__dirname, '..', '.env');

function updateEnvDatabaseUrl(newDatabaseUrl, dbSsl) {
    let content = '';
    if (fs.existsSync(envPath)) {
        content = fs.readFileSync(envPath, 'utf8');
    }
    // Update or append DATABASE_URL
    if (/^DATABASE_URL=/m.test(content)) {
        content = content.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${newDatabaseUrl}`);
    } else {
        content = (content ? content.trim() + '\n' : '') + `DATABASE_URL=${newDatabaseUrl}\n`;
    }
    // Update or append DB_SSL
    const sslVal = (dbSsl === '1' || dbSsl === true || dbSsl === 'true') ? '1' : '0';
    if (/^DB_SSL=/m.test(content)) {
        content = content.replace(/^DB_SSL=.*$/m, `DB_SSL=${sslVal}`);
    } else {
        content = (content ? content.trim() + '\n' : '') + `DB_SSL=${sslVal}\n`;
    }
    fs.writeFileSync(envPath, content.trim() + '\n', { encoding: 'utf8' });
}

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);

// Trust proxy headers (X-Forwarded-Proto, X-Forwarded-For)
app.set('trust proxy', 1);

// Force HTTPS redirect middleware
app.use((req, res, next) => {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
    const isLocalhost = req.hostname === 'localhost' || req.hostname === '127.0.0.1' || req.ip === '127.0.0.1' || req.ip === '::1';

    // If HTTPS is forced and request arrives over plain HTTP from a non-localhost client, redirect to HTTPS
    if (!isHttps && !isLocalhost && (process.env.FORCE_HTTPS === '1' || process.env.USE_HTTPS === '1' || process.env.NODE_ENV === 'production')) {
        const hostHeader = req.headers.host || '';
        const hostWithoutPort = hostHeader.split(':')[0];
        const httpsPort = process.env.HTTPS_PORT || (process.env.USE_HTTPS === '1' && PORT !== 80 ? PORT : '');
        const portSuffix = (httpsPort && String(httpsPort) !== '443') ? `:${httpsPort}` : '';
        return res.redirect(301, `https://${hostWithoutPort}${portSuffix}${req.originalUrl || req.url}`);
    }
    next();
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));

// =============== NOTIFICATION HELPER ===============
async function createNotification({ message, complaint_id, csr_number, created_by }) {
    try {
        const id = uuidv4();
        if (!csr_number && complaint_id) {
            const result = await db.query('SELECT csr_number FROM complaints WHERE id = $1', [complaint_id]);
            csr_number = result.rows[0]?.csr_number || '';
        }
        await db.query(
            'INSERT INTO notifications (id, message, complaint_id, csr_number, created_by) VALUES ($1, $2, $3, $4, $5)',
            [id, message, complaint_id, csr_number || null, created_by || 'System']
        );
    } catch (err) {
        console.error('Failed to create notification:', err.message);
    }
}

// Serve static frontend files from 'dist' (used for local runs)
app.use(express.static(path.join(__dirname, '../dist')));

// Middleware: detect app WebView by User-Agent
app.use((req, res, next) => {
    if ((req.headers['user-agent'] || '').includes('Hyper-CSR-App')) {
        req.isApp = true;
    }
    next();
});

// Middleware to ensure database connection and schemas are initialized before query processing
app.use(async (req, res, next) => {
    try {
        const initResult = await db.ensureInitialized();
        if (initResult && !initResult.success) {
            return res.status(500).json({ error: 'Database initialization failed: ' + initResult.error });
        }
        next();
    } catch (err) {
        res.status(500).json({ error: 'Database initialization middleware error: ' + err.message });
    }
});

// =============== USERS ===============
app.post('/api/users/login', async (req, res) => {
    const { username, password, force, platform: bodyPlatform } = req.body;
    const platform = bodyPlatform || (req.isApp ? 'app' : 'browser');
    try {
        const result = await db.query('SELECT * FROM users WHERE username = $1', [username]);
        const user = result.rows[0];
        if (!user) {
            return res.status(401).json({ success: false, message: `User "${username}" not found in database` });
        }
        if (user.password !== password) {
            return res.status(401).json({ success: false, message: 'Password incorrect' });
        }

        // Check if user is active
        if (user.is_active === false || user.is_active === 0 || user.is_active === '0') {
            return res.status(403).json({ success: false, message: 'This account has been deactivated. Please contact your administrator.' });
        }

        // If user already has a session and login is not forced, alert client
        const existingSession = platform === 'app' ? user.app_session_id : user.session_id;
        if (existingSession && !force) {
            return res.json({ 
                success: false, 
                alreadyLoggedIn: true, 
                message: `This user is already logged in on another ${platform === 'app' ? 'device (App)' : 'computer (Browser)'}. Do you want to log out the other device and continue here?` 
            });
        }

        // Generate a new unique session ID
        const newSessionId = uuidv4();
        if (platform === 'app') {
            await db.query('UPDATE users SET app_session_id = $1 WHERE id = $2', [newSessionId, user.id]);
        } else {
            await db.query('UPDATE users SET session_id = $1 WHERE id = $2', [newSessionId, user.id]);
        }

        const userObj = { ...user, password: undefined, session_id: platform === 'browser' ? newSessionId : user.session_id, app_session_id: platform === 'app' ? newSessionId : user.app_session_id };
        res.json({ success: true, user: userObj, sessionId: newSessionId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users/logout', async (req, res) => {
    const { userId, platform: bodyPlatform } = req.body;
    const platform = bodyPlatform || (req.isApp ? 'app' : 'browser');
    try {
        if (userId) {
            if (platform === 'app') {
                await db.query('UPDATE users SET app_session_id = NULL WHERE id = $1', [userId]);
            } else {
                await db.query('UPDATE users SET session_id = NULL WHERE id = $1', [userId]);
            }
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users/change-password', async (req, res) => {
    const { userId, currentPassword, newPassword } = req.body;
    try {
        const result = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
        const user = result.rows[0];
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        if (user.password !== currentPassword) {
            return res.status(400).json({ error: 'Current password incorrect' });
        }
        await db.query('UPDATE users SET password = $1 WHERE id = $2', [newPassword, userId]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/users/:id', async (req, res) => {
    const { sessionId, platform: queryPlatform } = req.query;
    const platform = queryPlatform || (req.isApp ? 'app' : 'browser');
    try {
        const result = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id]);
        const user = result.rows[0];
        if (user) {
            if (sessionId) {
                const currentSession = platform === 'app' ? user.app_session_id : user.session_id;
                if (currentSession !== sessionId) {
                    return res.status(401).json({ error: 'Session terminated. Access denied.' });
                }
            }
            res.json(user);
        } else {
            res.status(404).json({ error: 'User not found' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/:id', async (req, res) => {
    const { id } = req.params;
    const { password, role, is_active } = req.body;
    try {
        if (password) {
            await db.query(
                'UPDATE users SET password = $1, role = $2, is_active = $3 WHERE id = $4',
                [password, role, is_active, id]
            );
        } else {
            await db.query(
                'UPDATE users SET role = $1, is_active = $2 WHERE id = $3',
                [role, is_active, id]
            );
        }

        // Security override: if deactivated, terminate session
        if (is_active === false) {
            await db.query('UPDATE users SET session_id = NULL, app_session_id = NULL WHERE id = $1', [id]);
        }

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/users', async (req, res) => {
    try {
        const result = await db.query('SELECT id, username, role, is_active FROM users');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users', async (req, res) => {
    const { username, password, role } = req.body;
    if (!username || !password || !role) {
        return res.status(400).json({ error: 'Missing required fields' });
    }
    try {
        const id = uuidv4();
        await db.query(
            'INSERT INTO users (id, username, password, role, is_active) VALUES ($1, $2, $3, $4, true)',
            [id, username, password, role]
        );
        res.status(201).json({ id, username, role, is_active: true });
    } catch (err) {
        if (err.message.includes('UNIQUE') || err.code === '23505') {
            res.status(400).json({ error: 'Username already exists' });
        } else {
            res.status(500).json({ error: err.message });
        }
    }
});

app.delete('/api/users/:id', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id]);
        const user = result.rows[0];
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        if (user.username === 'admin') {
            return res.status(400).json({ error: 'Cannot delete default admin user' });
        }

        const username = user.username;

        // Count actions in status logs
        const statusLogsRes = await db.query('SELECT COUNT(*) FROM status_logs WHERE technician = $1', [username]);
        const statusLogsCount = parseInt(statusLogsRes.rows[0].count || statusLogsRes.rows[0].count_all || 0);

        // Count actions in service records
        const serviceRecordsRes = await db.query('SELECT COUNT(*) FROM service_records WHERE technician = $1', [username]);
        const serviceRecordsCount = parseInt(serviceRecordsRes.rows[0].count || serviceRecordsRes.rows[0].count_all || 0);

        // Count complaints created_by logs
        const createdCountRes = await db.query(
            "SELECT COUNT(*) FROM status_logs WHERE technician = $1 AND status LIKE '%Request Created%'",
            [username]
        );
        const createdCount = parseInt(createdCountRes.rows[0].count || createdCountRes.rows[0].count_all || 0);

        if (statusLogsCount > 0 || serviceRecordsCount > 0 || createdCount > 0) {
            return res.status(400).json({ 
                error: 'Cannot delete this user because they have active logs or requests associated with their account. You can deactivate their account instead.' 
            });
        }

        await db.query('DELETE FROM users WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== CUSTOMERS ===============
app.post('/api/customers', async (req, res) => {
    const id = req.body.id || uuidv4();
    const { name, phone, email, address, location, serial_no, delivery_date } = req.body;
    try {
        await db.query(
            'INSERT INTO customers (id, name, phone, email, address, location, serial_no, delivery_date) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
            [id, name, phone, email, address, location || '', serial_no, delivery_date]
        );
        const result = await db.query('SELECT * FROM customers WHERE id = $1', [id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/customers', async (req, res) => {
    const { id, name, phone, email, address, location, serial_no, delivery_date } = req.body;
    try {
        const resExist = await db.query('SELECT * FROM customers WHERE id = $1', [id]);
        const existing = resExist.rows[0];
        if (existing) {
            await db.query(
                'UPDATE customers SET name = $1, phone = $2, email = $3, address = $4, location = $5, serial_no = $6, delivery_date = $7 WHERE id = $8',
                [name, phone, email, address, location || '', serial_no, delivery_date, id]
            );
        } else {
            await db.query(
                'INSERT INTO customers (id, name, phone, email, address, location, serial_no, delivery_date) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
                [id, name, phone, email, address, location || '', serial_no, delivery_date]
            );
        }
        const result = await db.query('SELECT * FROM customers WHERE id = $1', [id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/customers', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM customers');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/customers/:id', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM customers WHERE id = $1', [req.params.id]);
        res.json(result.rows[0] || null);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== COMPLAINTS ===============
app.post('/api/complaints', async (req, res) => {
    const id = req.body.id || uuidv4();
    const {
        customer_id, item_name, serial_no, brand, model, password, accessories, issue, status, csr_number, flag_ok, flag_r, flag_w, flag_p, created_at, service_type, service_mode, is_device_intaken, warranty_details, warranty_status, created_by,
        device_type, estimated_delivery, advance_paid
    } = req.body;
    const ts = created_at || new Date().toISOString();
    const finalServiceType = service_type || 'In-Shop';
    const finalServiceMode = service_mode || 'On Center';
    let finalIsDeviceIntaken = 1;
    if (is_device_intaken !== undefined && is_device_intaken !== null) {
        finalIsDeviceIntaken = (is_device_intaken === 1 || is_device_intaken === true || is_device_intaken === '1') ? 1 : 0;
    } else {
        finalIsDeviceIntaken = finalServiceMode === 'Onsite' ? 0 : 1;
    }

    let finalCsrNumber = csr_number;
    let isAutoGenerated = false;
    if (!finalCsrNumber || !finalCsrNumber.trim()) {
        isAutoGenerated = true;
        try {
            const maxCsrRes = await db.query(`
                SELECT csr_number 
                FROM complaints 
                WHERE csr_number ~ '^[0-9]+$' 
                ORDER BY CAST(csr_number AS INTEGER) DESC 
                LIMIT 1
            `);
            let nextCsr = 100001; // default starting point
            if (maxCsrRes.rows.length > 0) {
                const maxVal = parseInt(maxCsrRes.rows[0].csr_number, 10);
                nextCsr = maxVal + 1;
            }
            finalCsrNumber = nextCsr.toString();
        } catch (err) {
            console.error("Error generating sequential CSR number:", err.message);
            finalCsrNumber = Math.floor(100000 + Math.random() * 900000).toString(); // fallback
        }
    }

    let inserted = false;
    let attempts = 0;
    while (!inserted && attempts < 5) {
        try {
            await db.query(`
                INSERT INTO complaints 
                (id, customer_id, item_name, serial_no, brand, model, password, accessories, issue, status, csr_number, flag_ok, flag_r, flag_w, flag_p, created_at, service_type, service_mode, is_device_intaken, warranty_details, warranty_status, created_by, device_type, estimated_delivery, advance_paid)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
            `, [
                id, customer_id, item_name, serial_no, brand || null, model || null, password || null, accessories || null, issue, status || 'Pending', finalCsrNumber, 
                !!flag_ok, !!flag_r, !!flag_w, !!flag_p, ts, finalServiceType, finalServiceMode, finalIsDeviceIntaken,
                warranty_details || null, warranty_status || null, created_by || 'admin',
                device_type || null, estimated_delivery || null, parseFloat(advance_paid) || 0
            ]);
            inserted = true;
        } catch (err) {
            if ((err.code === '23505' || err.message.includes('UNIQUE')) && (err.constraint === 'complaints_csr_number_key' || err.message.includes('csr_number'))) {
                if (isAutoGenerated) {
                    const nextCsr = parseInt(finalCsrNumber, 10) + 1 + Math.floor(Math.random() * 100);
                    finalCsrNumber = nextCsr.toString();
                    attempts++;
                } else {
                    return res.status(400).json({ error: 'This CSR number is already in use. Please enter a different one.' });
                }
            } else {
                return res.status(500).json({ error: err.message });
            }
        }
    }

    if (!inserted) {
        return res.status(500).json({ error: 'Failed to generate unique CSR number. Please try again.' });
    }

    try {


        // Audit Log: Record request creation event and user in status_logs
        if (req.body.created_by) {
            const logId = uuidv4();
            await db.query(`
                INSERT INTO status_logs (id, complaint_id, status, technician, created_at)
                VALUES ($1, $2, $3, $4, $5)
            `, [logId, id, 'Pending (Request Created)', req.body.created_by, ts]);
        }

        // Notification: new service request created
        createNotification({
            message: `New service request #${finalCsrNumber} (${item_name}) created by ${req.body.created_by || 'admin'}`,
            complaint_id: id,
            csr_number: finalCsrNumber,
            created_by: req.body.created_by
        });

        const result = await db.query('SELECT * FROM complaints WHERE id = $1', [id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/complaints', async (req, res) => {
    const { orderDesc } = req.query;
    let query = `
        SELECT c.*, cust.name as "customerName", cust.phone as "customerPhone" 
        FROM complaints c 
        LEFT JOIN customers cust ON c.customer_id = cust.id
    `;
    if (orderDesc === 'true') {
        query += ' ORDER BY c.created_at DESC';
    }
    try {
        const result = await db.query(query);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/complaints/:id', async (req, res) => {
    try {
        const result = await db.query(`
            SELECT c.*, cust.name as "customerName", cust.phone as "customerPhone", cust.address as "customerAddress", cust.email as "customerEmail"
            FROM complaints c
            LEFT JOIN customers cust ON c.customer_id = cust.id
            WHERE c.id = $1
        `, [req.params.id]);
        res.json(result.rows[0] || null);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/complaints/:id', async (req, res) => {
    try {
        const keys = Object.keys(req.body);
        const values = Object.values(req.body);
        if (keys.length === 0) return res.json({});

        // Block editing if already delivered or completed, and prevent reverting intaken status
        const currentComplaint = await db.query('SELECT status, is_device_intaken FROM complaints WHERE id = $1', [req.params.id]);
        if (currentComplaint.rows[0]) {
            const statusLower = currentComplaint.rows[0].status.trim().toLowerCase();
            if (statusLower === 'delivered' || statusLower === 'completed') {
                return res.status(400).json({ error: 'This service request is completed/delivered and is locked for editing.' });
            }
            if (currentComplaint.rows[0].is_device_intaken === 1 && req.body.is_device_intaken === 0) {
                return res.status(400).json({ error: 'Once a device is intaken for service, it cannot be changed back to not taken.' });
            }
        }
        
        const mappedValues = values.map((val, idx) => {
            const key = keys[idx];
            if (['flag_ok', 'flag_r', 'flag_w', 'flag_p'].includes(key)) {
                return !!val;
            }
            return val;
        });
        const setClause = keys.map((k, index) => `${k} = $${index + 1}`).join(', ');
        mappedValues.push(req.params.id);
        
        await db.query(`UPDATE complaints SET ${setClause} WHERE id = $${keys.length + 1}`, mappedValues);
        const result = await db.query('SELECT * FROM complaints WHERE id = $1', [req.params.id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== SERVICE RECORDS ===============
app.post('/api/service_records', async (req, res) => {
    const id = req.body.id || uuidv4();
    const { complaint_id, technician, issues, resolution_status, created_at } = req.body;
    const ts = created_at || new Date().toISOString();
    try {
        await db.query(
            'INSERT INTO service_records (id, complaint_id, technician, issues, resolution_status, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
            [id, complaint_id, technician, issues, resolution_status, ts]
        );

        // Notification: service record added
        if (issues || resolution_status) {
            const csrRes = await db.query('SELECT csr_number FROM complaints WHERE id = $1', [complaint_id]);
            const csrNum = csrRes.rows[0]?.csr_number || '';
            createNotification({
                message: `Service record added for #${csrNum} by ${technician || 'System'}`,
                complaint_id,
                csr_number: csrNum,
                created_by: technician
            });
        }

        res.json({ id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/service_records', async (req, res) => {
    const { complaint_id } = req.query;
    try {
        if (complaint_id) {
            const result = await db.query('SELECT * FROM service_records WHERE complaint_id = $1 ORDER BY created_at DESC', [complaint_id]);
            res.json(result.rows);
        } else {
            const result = await db.query('SELECT * FROM service_records');
            res.json(result.rows);
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== STATUS LOGS ===============
app.post('/api/status_logs', async (req, res) => {
    const id = req.body.id || uuidv4();
    const { complaint_id, status, technician, created_at } = req.body;
    const ts = created_at || new Date().toISOString();
    try {
        await db.query(
            'INSERT INTO status_logs (id, complaint_id, status, technician, created_at) VALUES ($1, $2, $3, $4, $5)',
            [id, complaint_id, status, technician, ts]
        );

        // Notification for status changes (skip initial creation log)
        if (status && status !== 'Pending (Request Created)') {
            const csrRes = await db.query('SELECT csr_number FROM complaints WHERE id = $1', [complaint_id]);
            const csrNum = csrRes.rows[0]?.csr_number || '';
            createNotification({
                message: `Status changed to ${status} for #${csrNum} by ${technician || 'System'}`,
                complaint_id,
                csr_number: csrNum,
                created_by: technician
            });
        }

        res.json({ id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/status_logs', async (req, res) => {
    const { complaint_id } = req.query;
    try {
        if (complaint_id) {
            const result = await db.query('SELECT * FROM status_logs WHERE complaint_id = $1 ORDER BY created_at DESC', [complaint_id]);
            res.json(result.rows);
        } else {
            const result = await db.query('SELECT * FROM status_logs');
            res.json(result.rows);
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== INVOICES ===============
app.post('/api/invoices', async (req, res) => {
    const id = req.body.id || uuidv4();
    const {
        complaint_id, receipt_number, proforma_number,
        service_fees, part_costs, taxable_amount,
        gst_rate, gst_type, cgst_amount, sgst_amount, igst_amount, grand_total, total,
        spares, warranty, customer_gstin, invoice_type, created_at,
        gst_inclusive, round_off, place_of_supply, notes
    } = req.body;
    const ts = created_at || new Date().toISOString();
    const finalTotal = grand_total ?? total ?? ((parseFloat(service_fees) || 0) + (parseFloat(part_costs) || 0));

    try {
        // Block billing updates if the complaint is already delivered or completed
        const currentComplaint = await db.query('SELECT status FROM complaints WHERE id = $1', [complaint_id]);
        if (currentComplaint.rows[0]) {
            const statusLower = currentComplaint.rows[0].status.trim().toLowerCase();
            if (statusLower === 'delivered' || statusLower === 'completed') {
                return res.status(400).json({ error: 'This service request is already completed/delivered and billing is locked.' });
            }
        }

        const resExist = await db.query('SELECT * FROM invoices WHERE complaint_id = $1', [complaint_id]);
        const existing = resExist.rows[0];
        if (existing) {
            await db.query(
                `UPDATE invoices SET 
                    receipt_number = $1, 
                    service_fees = $2, 
                    part_costs = $3, 
                    total = $4, 
                    spares = $5, 
                    warranty = $6,
                    proforma_number = $7,
                    taxable_amount = $8,
                    gst_rate = $9,
                    gst_type = $10,
                    cgst_amount = $11,
                    sgst_amount = $12,
                    igst_amount = $13,
                    grand_total = $14,
                    customer_gstin = $15,
                    invoice_type = $16,
                    gst_inclusive = $17,
                    round_off = $18,
                    place_of_supply = $19,
                    notes = $20
                WHERE complaint_id = $21`,
                [
                    receipt_number || existing.receipt_number,
                    service_fees ?? 0,
                    part_costs ?? 0,
                    finalTotal,
                    spares || '',
                    warranty || '',
                    proforma_number || existing.proforma_number || null,
                    taxable_amount ?? 0,
                    gst_rate ?? 18,
                    gst_type || 'CGST_SGST',
                    cgst_amount ?? 0,
                    sgst_amount ?? 0,
                    igst_amount ?? 0,
                    finalTotal,
                    customer_gstin || null,
                    invoice_type || 'Service Report',
                    !!gst_inclusive,
                    parseFloat(round_off) || 0,
                    place_of_supply || null,
                    notes || null,
                    complaint_id
                ]
            );

            // Notification: invoice updated
            const csrResUpd = await db.query('SELECT csr_number FROM complaints WHERE id = $1', [complaint_id]);
            const csrNumUpd = csrResUpd.rows[0]?.csr_number || '';
            createNotification({
                message: `Invoice updated for #${csrNumUpd}`,
                complaint_id,
                csr_number: csrNumUpd,
                created_by: null
            });

            const updated = await db.query('SELECT * FROM invoices WHERE complaint_id = $1', [complaint_id]);
            return res.json(updated.rows[0]);
        }
        
        const invoiceNum = receipt_number || ('INV-' + Date.now().toString().slice(-6));
        const profNum = proforma_number || ('PI-' + new Date().getFullYear() + '-' + Date.now().toString().slice(-5));
        await db.query(
            `INSERT INTO invoices (
                id, complaint_id, receipt_number, service_fees, part_costs, total, spares, warranty, created_at,
                proforma_number, taxable_amount, gst_rate, gst_type, cgst_amount, sgst_amount, igst_amount, grand_total, customer_gstin, invoice_type,
                gst_inclusive, round_off, place_of_supply, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
            [
                id, complaint_id, invoiceNum, service_fees ?? 0, part_costs ?? 0, finalTotal, spares || '', warranty || '', ts,
                profNum, taxable_amount ?? 0, gst_rate ?? 18, gst_type || 'CGST_SGST', cgst_amount ?? 0, sgst_amount ?? 0, igst_amount ?? 0, finalTotal, customer_gstin || null, invoice_type || 'Service Report',
                !!gst_inclusive, parseFloat(round_off) || 0, place_of_supply || null, notes || null
            ]
        );

        // Notification: invoice created
        const csrResNew = await db.query('SELECT csr_number FROM complaints WHERE id = $1', [complaint_id]);
        const csrNumNew = csrResNew.rows[0]?.csr_number || '';
        createNotification({
            message: `Invoice created for #${csrNumNew}`,
            complaint_id,
            csr_number: csrNumNew,
            created_by: null
        });

        const created = await db.query('SELECT * FROM invoices WHERE id = $1', [id]);
        res.json(created.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/invoices', async (req, res) => {
    const { complaint_id } = req.query;
    try {
        if (complaint_id) {
            const result = await db.query('SELECT * FROM invoices WHERE complaint_id = $1', [complaint_id]);
            res.json(result.rows[0] ? [result.rows[0]] : []);
        } else {
            const result = await db.query('SELECT * FROM invoices');
            res.json(result.rows);
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== INVENTORY ===============
app.get('/api/inventory', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM inventory ORDER BY name ASC');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/inventory', async (req, res) => {
    const id = req.body.id || uuidv4();
    const { name, part_number, category, unit_price, cost_price, quantity, hsn_code, gst_rate } = req.body;
    try {
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Item name is required' });
        }
        await db.query(
            'INSERT INTO inventory (id, name, part_number, category, unit_price, cost_price, quantity, hsn_code, gst_rate) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
            [id, name.trim(), part_number || '', category || 'General', parseFloat(unit_price) || 0, parseFloat(cost_price) || 0, parseInt(quantity, 10) || 0, hsn_code || '8473', parseFloat(gst_rate) || 18]
        );
        const result = await db.query('SELECT * FROM inventory WHERE id = $1', [id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/inventory/:id', async (req, res) => {
    const { name, part_number, category, unit_price, cost_price, quantity, hsn_code, gst_rate } = req.body;
    try {
        await db.query(
            'UPDATE inventory SET name = $1, part_number = $2, category = $3, unit_price = $4, cost_price = $5, quantity = $6, hsn_code = $7, gst_rate = $8 WHERE id = $9',
            [name.trim(), part_number || '', category || 'General', parseFloat(unit_price) || 0, parseFloat(cost_price) || 0, parseInt(quantity, 10) || 0, hsn_code || '8473', parseFloat(gst_rate) || 18, req.params.id]
        );
        const result = await db.query('SELECT * FROM inventory WHERE id = $1', [req.params.id]);
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/inventory/:id', async (req, res) => {
    try {
        await db.query('DELETE FROM inventory WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== ANALYTICS / DASHBOARD ===============
app.get('/api/dashboard', async (req, res) => {
    try {
        const [
            totalRes,
            pendingRes,
            repairingRes,
            readyRes,
            deliveredRes,
            complaintsRes,
            logsRes
        ] = await Promise.all([
            db.query('SELECT COUNT(*) as count FROM complaints'),
            db.query("SELECT COUNT(*) as count FROM complaints WHERE status = 'Pending'"),
            db.query("SELECT COUNT(*) as count FROM complaints WHERE status = 'Repairing'"),
            db.query("SELECT COUNT(*) as count FROM complaints WHERE status = 'Ready'"),
            db.query("SELECT COUNT(*) as count FROM complaints WHERE status = 'Delivered'"),
            db.query(`
                SELECT c.*, cust.name as "customerName", cust.phone as "customerPhone" 
                FROM complaints c 
                LEFT JOIN customers cust ON c.customer_id = cust.id
            `),
            db.query('SELECT * FROM status_logs')
        ]);

        res.json({
            total: parseInt(totalRes.rows[0].count, 10),
            pending: parseInt(pendingRes.rows[0].count, 10),
            repairing: parseInt(repairingRes.rows[0].count, 10),
            ready: parseInt(readyRes.rows[0].count, 10),
            delivered: parseInt(deliveredRes.rows[0].count, 10),
            complaints: complaintsRes.rows,
            status_logs: logsRes.rows
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== PENDING BOOK PDF DOWNLOAD ===============
app.get('/api/pending-book/pdf', async (req, res) => {
    try {
        let shopName = 'Hypertech Digital';
        let shopAddress = '';
        let shopPhone = '';
        try {
            const setRes = await db.query("SELECT setting_value FROM settings WHERE setting_key = 'print_settings'");
            if (setRes.rows[0]?.setting_value) {
                const conf = JSON.parse(setRes.rows[0].setting_value);
                if (conf.shopName) shopName = conf.shopName;
                if (conf.shopAddress) shopAddress = conf.shopAddress;
                if (conf.shopPhone) shopPhone = conf.shopPhone;
            }
        } catch (e) {
            console.error('Error loading shop settings for PDF:', e.message);
        }

        const result = await db.query(`
            SELECT 
                c.id, c.csr_number, c.item_name, c.issue, c.status, 
                c.service_mode, c.service_type, c.created_at,
                cust.name AS customer_name, cust.phone AS customer_phone
            FROM complaints c
            LEFT JOIN customers cust ON c.customer_id = cust.id
            WHERE LOWER(COALESCE(c.status, '')) NOT IN ('delivered', 'completed', 'returned')
            ORDER BY c.created_at DESC
        `);

        const pdfBuffer = generatePendingBookPdf({
            shopName,
            shopAddress,
            shopPhone,
            generatedDate: new Date().toLocaleDateString('en-GB'),
            records: result.rows
        });

        const filename = `Pending_Book_${new Date().toISOString().split('T')[0]}.pdf`;
        const isView = req.query.view === '1' || req.query.inline === '1';
        const disposition = isView ? 'inline' : `attachment; filename="${filename}"`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', disposition);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.send(pdfBuffer);
    } catch (err) {
        console.error('Error generating pending book PDF:', err);
        res.status(500).json({ error: 'Failed to generate Pending Book PDF: ' + err.message });
    }
});

// =============== SETTINGS DOWNLOAD DB & TEMPLATES ===============
app.get('/api/download-db', async (req, res) => {
    try {
        const tables = ['users', 'customers', 'complaints', 'service_records', 'status_logs', 'invoices', 'settings', 'notifications', 'inventory'];
        const backup = {};
        for (const table of tables) {
            const result = await db.query(`SELECT * FROM ${table}`);
            backup[table] = result.rows;
        }
        res.setHeader('Content-Type', 'application/json');
        res.attachment(`hypertech_backup_${new Date().toISOString().split('T')[0]}.json`);
        res.send(JSON.stringify(backup, null, 2));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/settings', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM settings');
        const settingsObj = {};
        result.rows.forEach(s => settingsObj[s.setting_key] = s.setting_value);
        res.json(settingsObj);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/settings', async (req, res) => {
    const { setting_key, setting_value } = req.body;
    try {
        const resExist = await db.query('SELECT * FROM settings WHERE setting_key = $1', [setting_key]);
        const existing = resExist.rows[0];
        if (existing) {
            await db.query('UPDATE settings SET setting_value = $1 WHERE setting_key = $2', [setting_value, setting_key]);
        } else {
            await db.query('INSERT INTO settings (setting_key, setting_value) VALUES ($1, $2)', [setting_key, setting_value]);
        }
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== ADMIN DATABASE CONFIGURATION ===============
app.get('/api/admin/database', async (req, res) => {
    try {
        const info = db.getConnectionInfo();
        let dbVersion = 'Unknown';
        let isConnected = false;
        let counts = { complaints: 0, users: 0, customers: 0 };
        try {
            const check = await db.query('SELECT version(), current_database(), current_user');
            dbVersion = check.rows[0]?.version || 'Unknown';
            isConnected = true;
            const cRes = await db.query('SELECT COUNT(*)::int as count FROM complaints');
            const uRes = await db.query('SELECT COUNT(*)::int as count FROM users');
            const custRes = await db.query('SELECT COUNT(*)::int as count FROM customers');
            counts = {
                complaints: cRes.rows[0]?.count || 0,
                users: uRes.rows[0]?.count || 0,
                customers: custRes.rows[0]?.count || 0
            };
        } catch (e) {
            isConnected = false;
        }
        res.json({
            ...info,
            isConnected,
            dbVersion,
            counts
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/database/test', async (req, res) => {
    try {
        const { connectionUrl, ssl } = req.body;
        if (!connectionUrl) {
            return res.status(400).json({ success: false, error: 'Database connection URL is required' });
        }
        const result = await db.testConnection(connectionUrl, ssl);
        res.json(result);
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/admin/database/save', async (req, res) => {
    try {
        const { connectionUrl, ssl } = req.body;
        if (!connectionUrl) {
            return res.status(400).json({ success: false, error: 'Database connection URL is required' });
        }
        // Test connection first before applying
        const testRes = await db.testConnection(connectionUrl, ssl);
        if (!testRes.success) {
            return res.status(400).json({ success: false, error: 'Could not connect to target database: ' + testRes.error });
        }
        
        // Write to .env
        updateEnvDatabaseUrl(connectionUrl, ssl);
        process.env.DATABASE_URL = connectionUrl;
        process.env.DB_SSL = ssl ? '1' : '0';

        // Reconnect pool & run schema initialization/migrations
        const reconf = await db.reconfigure(connectionUrl, ssl);
        if (!reconf.success) {
            return res.status(500).json({ success: false, error: 'Failed to initialize schema on new database: ' + reconf.error });
        }

        res.json({
            success: true,
            message: 'Database location updated and connected successfully! Schema initialized.',
            database: testRes.database,
            version: testRes.version
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// =============== NOTIFICATIONS ===============
app.get('/api/notifications', async (req, res) => {
    try {
        const result = await db.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/notifications/unread-count', async (req, res) => {
    try {
        const result = await db.query('SELECT COUNT(*) as count FROM notifications WHERE is_read = false');
        res.json({ count: parseInt(result.rows[0].count, 10) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/notifications/:id/read', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = true WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/notifications/read-all', async (req, res) => {
    try {
        await db.query('UPDATE notifications SET is_read = true WHERE is_read = false');
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =============== FALLBACK FOR REACT ROUTER ===============
app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.sendFile(path.join(__dirname, '../dist/index.html'));
    } else {
        next();
    }
});

// Start local listener if not running as a Vercel Serverless Function
if (!process.env.VERCEL) {
    db.ensureInitialized().then((initRes) => {
        if (initRes && !initRes.success) {
            console.error("Fatal: Database initialization failed:", initRes.error);
            console.error("Exiting process so systemd can restart after PostgreSQL is ready.");
            process.exit(1);
        }

        const sslKey = process.env.SSL_KEY_PATH;
        const sslCert = process.env.SSL_CERT_PATH;
        let server;
        if (sslKey && sslCert && fs.existsSync(sslKey) && fs.existsSync(sslCert)) {
            const httpsOptions = {
                key: fs.readFileSync(sslKey),
                cert: fs.readFileSync(sslCert)
            };
            server = https.createServer(httpsOptions, app);
            server.listen(PORT, '0.0.0.0', () => {
                console.log(`Hyper-CSR Secure HTTPS Server running on port ${PORT}`);
                console.log(`Access locally: https://localhost:${PORT}`);
            });
        } else {
            server = http.createServer(app);
            server.listen(PORT, '0.0.0.0', () => {
                console.log(`Hyper-CSR Server running on port ${PORT}`);
                console.log(`Access locally: http://localhost:${PORT}`);
            });
        }
    }).catch((err) => {
        console.error("Fatal startup error:", err);
        process.exit(1);
    });
}

module.exports = app;
