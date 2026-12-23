// Admin Panel JavaScript
// Author : Newton Paul
// Project: Mengo Hub School (MHS)
// Purpose: Administration console. Every call is authorised by the signed-in
//          session and role - there is no static token in this file.
let currentView = 'overview';

/* Escape anything that came from a person before it goes into the page.
   Names, feedback and log details are user text, so they must never be
   treated as HTML. */
function esc(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* Escape every text field of a list of rows in one place. */
function cleanRows(rows) {
    return (rows || []).map(function (row) {
        const out = {};
        Object.keys(row || {}).forEach(function (key) {
            const value = row[key];
            out[key] = typeof value === 'string' ? esc(value) : value;
        });
        return out;
    });
}

function adminFetch(url, options = {}) {
    const opts = { ...options, credentials: 'same-origin' };
    opts.headers = MHS.headers(options.headers);
    if (opts.body && typeof opts.body !== 'string') {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(opts.body);
    }
    return fetch(url, opts).then(function (response) {
        // Terms not accepted yet: send the console user to read them.
        if (response.status === 403) {
            response.clone().json().then(function (data) {
                if (data && data.code === 'terms_required') {
                    window.location.href = '/terms?next=' + encodeURIComponent('/admin');
                }
            }).catch(function () { /* not JSON: leave it to the caller */ });
        }
        return response;
    });
}

//function openDB() {
//    return new Promise((resolve, reject) => {
//        const request = indexedDB.open(DB_NAME, 1);
//        request.onerror = () => reject(request.error);
//        request.onsuccess = () => resolve(request.result);
//        request.onupgradeneeded = (event) => {
//            const db = event.target.result;
//            if (!db.objectStoreNames.contains(CERT_STORE)) {
//                db.createObjectStore(CERT_STORE, { keyPath: 'serialNumber' });
//            }
//        };
//    });
//}

//async function getAllCertificates() {
//    const db = await openDB();
//    const transaction = db.transaction([CERT_STORE], 'readonly');
//    const store = transaction.objectStore(CERT_STORE);
//    return new Promise((resolve, reject) => {
//        const request = store.getAll();
//        request.onsuccess = () => resolve(request.result);
//        request.onerror = () => reject(request.error);
//    });
//}

function getCurrentAdminInfo() {
    const user = (typeof MHS !== 'undefined' && MHS.currentUser) ? (MHS.currentUser() || {}) : {};
    const userId = user.id || sessionStorage.getItem('adminUserId') || '';
    const username = user.username || sessionStorage.getItem('adminUserName') || '';
    return {
        userId,
        username,
        isSuperAdmin: user.role === 'system_admin' || !!user.is_admin || userId === 'A000'
    };
}

//async function verifyAdminAccess() {
//    try {
//        const response = await adminFetch('/api/admin');
//        const data = await response.json();
//        if (!data.success) {
//            throw new Error('Admin verification failed');
//        }
//    } catch (error) {
//        console.error('Admin access verification failed:', error);
//        alert('Admin access could not be verified. Please reinstall the certificate or contact support.');
//        window.location.href = 'install.html';
//    }
//}


function applyAdminRestrictions() {
    const { isSuperAdmin } = getCurrentAdminInfo();
    const restricted = ['users', 'account-check'];

    restricted.forEach(view => {
        const menuItem = document.querySelector(`[data-view="${view}"]`);
        if (menuItem) {
            menuItem.style.display = isSuperAdmin ? 'flex' : 'none';
        }
    });
}

function denyRestrictedView(contentArea, viewName) {
    contentArea.innerHTML = `
        <h2>Restricted Access</h2>
        <p>The <strong>${esc(viewName)}</strong> section is available only to an administrator account.</p>
        <p>Please use the overview, payments, logs, and other general admin tools.</p>
    `;
}

//window.addEventListener('load', () => {
//    loadAdminData();
//    setupMenuHandlers();
//});

function setupMenuHandlers() {
    const menu = document.querySelector('.menu');
    if (menu && !menu.dataset.bound) {
        menu.dataset.bound = 'true';
        menu.addEventListener('click', (event) => {
            const item = event.target.closest('[data-view]');
            if (!item) return;
            const view = item.dataset.view;
            if (view === 'more') {
                const panel = document.getElementById('admin-more-menu');
                const expanded = item.getAttribute('aria-expanded') === 'true';
                item.setAttribute('aria-expanded', String(!expanded));
                panel.hidden = expanded;
                return;
            }
            switchView(view);
            const more = document.getElementById('admin-more-menu');
            const toggle = document.querySelector('[data-view="more"]');
            if (more && more.contains(item)) {
                more.hidden = true;
                toggle?.setAttribute('aria-expanded', 'false');
            }
        });
    }
    document.querySelector('[data-settings-toggle]')?.addEventListener('click', () => {
        const button = document.querySelector('[data-settings-toggle]');
        const panel = document.getElementById('admin-settings-menu');
        const expanded = button.getAttribute('aria-expanded') === 'true';
        button.setAttribute('aria-expanded', String(!expanded));
        panel.hidden = expanded;
    });
    document.querySelectorAll('[data-admin-theme]').forEach(button => {
        button.addEventListener('click', () => {
            document.documentElement.dataset.adminTheme = button.dataset.adminTheme;
            localStorage.setItem('mhs-admin-theme', button.dataset.adminTheme);
        });
    });
    document.querySelector('[data-about-toggle]')?.addEventListener('click', () => {
        const about = document.getElementById('about-mss');
        about.hidden = !about.hidden;
        if (!about.hidden) about.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    });
}

function switchView(view) {
    if (!view || view === 'more' || !document.querySelector(`[data-view="${view}"]`)) return;
    currentView = view;
    
    // Update active menu item
    document.querySelectorAll('.menu-item').forEach(item => {
        item.classList.remove('active');
    });
    document.querySelector(`[data-view="${view}"]`)?.classList.add('active');
    
    // Load view content
    loadView(view);
}

async function loadView(view) {
    const contentArea = document.getElementById('content-area');

    try {
        switch (view) {

            case 'overview':
                await loadOverview();
                break;

            case 'users':
                if (!getCurrentAdminInfo().isSuperAdmin) {
                    denyRestrictedView(contentArea, 'User Accounts');
                    break;
                }
                await loadUsers();
                break;

            case 'account-check':
                if (!getCurrentAdminInfo().isSuperAdmin) {
                    denyRestrictedView(contentArea, 'Account Check');
                    break;
                }
                await loadAccountCheck();
                break;

            case 'payments':
                await loadPayments();
                break;

            case 'feedback':
                await loadFeedbacks();
                break;

            case 'logs':
                await loadLogs();
                break;

            case 'system-health':
                await loadSystemHealth();
                break;

            case 'audit':
                await loadSecurityAudit();
                break;

            case 'add-account':
                loadAddAccount();
                break;

            case 'media':
                loadMediaManager();
                break;

            case 'refresh':
                loadSystemRefresh();
                break;

            case 'recovery':
                loadRecovery();
                break;

            case 'certificates':
                //loadCertificates();
            case 'certificates':
                contentArea.innerHTML = `
                <div class="card">
                    <h2>Certificate Management</h2>
                    <p>Certificate management is temporarily disabled.</p>
                    <p>We will implement this module later.</p>
                </div>
            `;
            break;

            case 'feature-controls':
                await loadFeatureToggles();
                break;

            case 'email-management':
                await loadEmailManagement();
                break;

            case 'ai-configuration':
                await loadAIConfiguration();
                break;

            case 'certificate-manager':
                await loadCertificateManager();
                break;

            case 'system-logs':
                await loadSystemLogs();
                break;

            case 'n8n-webhooks':
                await loadN8NWebhooks();
                break;

            case '3d-models':
                await load3DModels();
                break;

            case 'audio-beats':
                await loadAudioBeats();
                break;

            default:
                contentArea.innerHTML = `
                    <div class="card">
                        <h2>Unknown Admin View</h2>
                        <p>No handler exists for:</p>
                        <code>${view}</code>
                    </div>
                `;
        }

    } catch (error) {
        console.error(`Error loading view "${view}":`, error);

        contentArea.innerHTML = `
            <div class="card">
                <h2>Tool Error</h2>
                <p>Could not load <strong>${esc(view)}</strong>.</p>
                <pre>${esc(error.message)}</pre>
            </div>
        `;
    }
}

//async function loadAdminData() {
    // Check for admin certificate in IndexedDB
//    const DB_NAME = 'MengoHubCertificates';
//    const CERT_STORE = 'certificates';
//
//    function openDB() {
//        return new Promise((resolve, reject) => {
//            const request = indexedDB.open(DB_NAME, 1);
//            request.onerror = () => reject(request.error);
//            request.onsuccess = () => resolve(request.result);
//            request.onupgradeneeded = (event) => {
//                const db = event.target.result;
//                if (!db.objectStoreNames.contains(CERT_STORE)) {
//                    db.createObjectStore(CERT_STORE, { keyPath: 'serialNumber' });
//                }
//            };
//        });
//    }

//    try {
//        const certificates = await getAllCertificates();
//        const adminCerts = certificates.filter(cert =>
//            cert.extensions.certificateType === 'admin'
//        );

//        if (adminCerts.length === 0) {
//            // No admin certificate found, redirect to install
//            alert('Admin certificate required. Redirecting to certificate installation.');
//            window.location.href = 'install.html';
//            return;
//        }

        // Find the most recent valid admin certificate
//        const now = new Date();
//        const validAdminCerts = adminCerts.filter(cert => {
//            const notAfter = new Date(cert.validity.notAfter);
//            return now <= notAfter;
//        });

//        if (validAdminCerts.length === 0) {
//            alert('Admin certificate expired. Redirecting to certificate renewal.');
//            window.location.href = 'install.html';
//            return;
//        }

        // Use the most recent admin certificate
//        const adminCert = validAdminCerts.sort((a, b) =>
//            new Date(b.extensions.issuedDate) - new Date(a.extensions.issuedDate)
//        )[0];

        // Admin access granted
//        sessionStorage.setItem('is_admin', true);
//        sessionStorage.setItem('adminUserId', adminCert.extensions.userId || '');
//        sessionStorage.setItem('adminUserName', adminCert.subject?.commonName || '');
//        applyAdminRestrictions();
//        await verifyAdminAccess();
//        loadView('overview');
//    } catch (error) {
//        console.error('Certificate check error:', error);
//        alert('Certificate verification failed. Redirecting to installation.');
//        window.location.href = 'install.html';
//    }
//}


async function loadAdminData() {
    try {
        const response = await adminFetch('/api/admin/users');
        if (!response.ok) {
            throw new Error(`Admin API returned ${response.status}`);
        }

        const data = await response.json();
        if (!data.success) {
            throw new Error(data.message || 'Admin verification failed');
        }

        sessionStorage.setItem('is_admin', 'true');
        applyAdminRestrictions();
        await loadView('overview');

    } catch (error) {
        console.error('[Admin] initialization failed:', error);

        document.getElementById('content-area').innerHTML = `
            <div class="card">
                <h2>Admin Initialization Error</h2>
                <p>${error.message}</p>
                <button class="btn btn-primary" onclick="loadAdminData()">
                    Retry
                </button>
            </div>
        `;
    }
}

// Feature Toggles
async function loadFeatureToggles() {
    try {
        const res = await fetch('/api/admin/feature-toggles', {
            headers: MHS.headers()
        });
        const data = await res.json();
        
        if (data.success) {
            const html = `
                <div class="admin-controls">
                    <h2>Feature Controls</h2>
                    <div class="toggle-grid">
                        ${Object.entries(data.features || {}).map(([key, val]) => `
                            <div class="toggle-item">
                                <label>${key.replace(/_/g, ' ')}</label>
                                <input type="checkbox" 
                                       id="toggle_${key}" 
                                       ${val ? 'checked' : ''} 
                                       onchange="updateFeature('${key}', this.checked)">
                            </div>
                        `).join('')}
                    </div>
                    <h2 style="margin-top:1.4rem">Landing page effects</h2>
                    <p style="color:#8a94a6;font-size:.85rem">The construction team and the 3D cube are on by default for every visitor. Switch them here on this device.</p>
                    <div class="toggle-grid">
                        <div class="toggle-item">
                            <label>Construction team and cube</label>
                            <input type="checkbox" id="landingEffects" onchange="updateLandingEffects(this.checked)">
                        </div>
                    </div>
                </div>
            `;
            document.getElementById('content-area').innerHTML = html;
            const fx = document.getElementById('landingEffects');
            if (fx) fx.checked = readLandingEffects();
        }
    } catch (e) {
        console.error(e);
    }
}

/* Landing effects are a browser preference, so the switch lives on this
   device only. The landing page reads the same key. */
function readLandingEffects() {
    try {
        const raw = localStorage.getItem('mhs.construction.settings.v1');
        const s = raw ? JSON.parse(raw) : {};
        return s.enabled !== false && s.cubeEnabled !== false;
    } catch (e) { return true; }
}

function updateLandingEffects(on) {
    try {
        const key = 'mhs.construction.settings.v1';
        const raw = localStorage.getItem(key);
        const s = raw ? JSON.parse(raw) : {};
        localStorage.setItem(key, JSON.stringify({ ...s, enabled: !!on, cubeEnabled: !!on }));
    } catch (e) { /* private mode */ }
    showNotification(on ? 'Landing effects on for this device' : 'Landing effects off for this device');
}

async function updateFeature(key, enabled) {
    const payload = {};
    payload[key] = enabled;
    
    const res = await fetch('/api/admin/feature-toggles', {
        method: 'POST',
        headers: MHS.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    showNotification(data.message);
}

// Email Configuration
async function configureEmail() {
    const provider = document.getElementById('emailProvider').value;
    const payload = {
        admin_id: 'A000',
        provider: provider,
        config: {
            smtp_server: document.getElementById('smtpServer').value,
            smtp_port: parseInt(document.getElementById('smtpPort').value),
            sender_email: document.getElementById('senderEmail').value
        }
    };
    
    const res = await fetch('/api/admin/email-config', {
        method: 'POST',
        headers: MHS.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    showNotification(data.message);
}

async function testEmailConfig() {
    const email = document.getElementById('testEmail').value;
    
    const res = await fetch('/api/admin/email-config/test', {
        method: 'POST',
        headers: MHS.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ to_email: email })
    });
    const data = await res.json();
    showNotification(data.success ? 'Test email sent!' : 'Failed to send test email');
}

// Certificate Manager
async function validateCertificate() {
    const field = document.getElementById('userIdToValidate') || document.getElementById('certUserId');
    const userId = field ? field.value.trim() : '';
    const result = document.getElementById('certResult');
    if (!userId) {
        if (result) result.innerHTML = '<p class="error">Enter a user ID first.</p>';
        return;
    }

    try {
        const res = await adminFetch(`/api/admin/validate-certificate?user_id=${encodeURIComponent(userId)}`);
        const data = await res.json();
        if (!result) return;
        if (!data.success) {
            result.innerHTML = `<p class="error">${esc(data.message || 'Account not found')}</p>`;
            return;
        }
        result.innerHTML = `
            <div class="validation-result">
                <p>User: ${esc(data.user_id)} (${esc(data.fullname || data.username)})</p>
                <p>Type: ${esc(data.type)}</p>
                <p>Role: ${esc(data.role || 'N/A')}</p>
                <p>Is Admin: ${data.is_admin ? 'YES' : 'NO'}</p>
                <p>Has Certificate: ${data.has_certificate ? 'YES' : 'NO'}</p>
                <p>Active: ${data.is_active ? 'YES' : 'NO'}</p>
                <p>Status: ${esc(data.message)}</p>
            </div>
        `;
    } catch (error) {
        if (result) result.innerHTML = '<p class="error">Could not check this account.</p>';
    }
}

async function loadOverview() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = '<div class="overview-grid" id="overviewStats"><p>Loading overview…</p></div>';
    try {
        const response = await adminFetch('/api/admin/reports');
        if (!response.ok) throw new Error('Overview request failed');
        const data = await response.json();
        if (!data.success || !data.report) throw new Error('Overview data unavailable');
        const stats = data.report;
        const cards = [
            ['Students', stats.student_count ?? 0],
            ['Teachers', stats.teacher_count ?? 0],
            ['Administrators', stats.admin_count ?? 0],
            ['Active sessions', stats.active_sessions ?? 0]
        ];
        contentArea.innerHTML = `
            <section class="admin-page-intro">
                <div><h2>Overview</h2><p>A concise view of the system's current activity.</p></div>
                <span class="status-pill">System overview</span>
            </section>
            <div class="overview-grid compact-overview">
                ${cards.map(([label, value]) => `<article class="stat-card"><h3>${esc(label)}</h3><div class="stat-number">${esc(value)}</div></article>`).join('')}
            </div>
            <section class="admin-quick-actions">
                <h3>Quick access</h3>
                <button class="btn btn-primary" onclick="switchView('users')">Review accounts</button>
                <button class="btn btn-secondary" onclick="switchView('feedback')">Review feedback</button>
                <button class="btn btn-secondary" onclick="switchView('system-health')">System health</button>
            </section>`;
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load the system overview. Use Refresh to try again.</p>';
        console.error('[Admin] overview failed:', error);
    }
}

async function loadDashboardStats() {
    const res = await fetch('/api/admin/reports', {
        headers: MHS.headers()
    });
    const data = await res.json();
    
    const stats = data.report;
    const html = `
        <div class="stats-grid">
            <div class="stat-card">
                <h3>${stats.student_count}</h3>
                <p>Total Students</p>
            </div>
            <div class="stat-card">
                <h3>${stats.teacher_count}</h3>
                <p>Teachers</p>
            </div>
            <div class="stat-card">
                <h3>${stats.admin_count}</h3>
                <p>Admins</p>
            </div>
            <div class="stat-card">
                <h3>${stats.unresolved_payments || 0}</h3>
                <p>Pending Payments</p>
            </div>
        </div>
    `;
    document.getElementById('dashStats').innerHTML = html;
}

async function loadUsers() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <section class="admin-page-intro">
            <div><h2>User Accounts</h2><p>Search and review accounts. Lists show eight records at a time.</p></div>
            <button class="btn btn-primary" onclick="switchView('add-account')">Add account</button>
        </section>
        <div id="userCounts" class="overview-grid compact-overview"></div>
        <div class="user-toolbar">
            <label class="user-search-label">Search accounts
                <input type="search" id="userSearch" placeholder="Name, username, ID or email">
            </label>
            <label>Account type
                <select id="userTypeFilter"><option value="all">All types</option><option value="student">Students</option><option value="teacher">Teachers</option><option value="admin">Admins</option></select>
            </label>
            <label>Account status
                <select id="userStatusFilter"><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
            </label>
        </div>
        <div id="userTables" class="user-table-stack"><p>Loading accounts…</p></div>`;
    try {
        const [usersResponse, adminsResponse] = await Promise.all([
            adminFetch('/api/admin/users?limit=2000'),
            adminFetch('/api/admin/admins?limit=2000')
        ]);
        if (!usersResponse.ok || !adminsResponse.ok) throw new Error('Account API request failed');
        const usersData = await usersResponse.json();
        const adminsData = await adminsResponse.json();
        if (!usersData.success || !adminsData.success) throw new Error('Account data unavailable');

        const normalUsers = (usersData.users || []).filter(user => !user.is_admin);
        const grouped = {
            student: normalUsers.filter(user => user.type === 'student'),
            teacher: normalUsers.filter(user => user.type === 'teacher'),
            admin: adminsData.admins || []
        };
        const sortName = (a, b) => String(a.fullName || a.username || '').localeCompare(String(b.fullName || b.username || ''), undefined, {sensitivity:'base'});
        Object.values(grouped).forEach(rows => rows.sort(sortName));
        const total = grouped.student.length + grouped.teacher.length + grouped.admin.length;
        document.getElementById('userCounts').innerHTML = [
            ['Students', grouped.student.length], ['Teachers', grouped.teacher.length],
            ['Admins', grouped.admin.length], ['Total users', total]
        ].map(([label, count]) => `<article class="stat-card"><h3>${esc(label)}</h3><div class="stat-number">${esc(count)}</div></article>`).join('');

        const stateMark = (value, label) => value
            ? `<span class="boolean-mark yes" role="img" aria-label="${label}">✔</span>`
            : `<span class="boolean-mark no" role="img" aria-label="Not ${label.toLowerCase()}">✕</span>`;
        const renderRows = (rows, type) => {
            if (!rows.length) return '<tr><td colspan="7" class="empty-cell">No accounts found.</td></tr>';
            return rows.map(user => {
                const search = [user.id,user.username,user.fullName,user.email,user.class,user.stream,user.subjects,user.role].join(' ').toLowerCase();
                const admin = type === 'admin';
                const paid = String(user.payment_status || '').toLowerCase() === 'paid';
                return `<tr data-account-row data-search="${esc(search)}" data-active="${user.is_active === false ? 'inactive' : 'active'}" data-type="${type}">
                    <td>${esc(user.id || '—')}</td><td><strong>${esc(user.username || '—')}</strong><small>${esc(user.email || '')}</small></td>
                    <td>${esc(user.fullName || '—')}</td><td>${esc(user.class || user.subjects || '—')}${user.stream ? `<small>${esc(user.stream)}</small>` : ''}</td>
                    <td>${esc(user.role || (type === 'student' ? 'Student' : type === 'teacher' ? 'Teacher' : 'Administrator'))}</td>
                    <td>${stateMark(user.is_active !== false, 'Active')}</td>
                    ${admin ? '' : `<td>${stateMark(paid, 'Paid')}</td>`}
                </tr>`;
            }).join('');
        };
        const renderGroup = (type, title, rows) => `
            <section class="card user-list-card" data-user-group="${type}">
                <div class="user-list-heading"><h3>${title} <span class="count-chip">${rows.length}</span></h3>
                    <button type="button" class="text-button" data-show-all="${type}" aria-expanded="false">Show full list</button>
                </div>
                <div class="table-scroll"><table class="data-table compact-user-table">
                    <thead><tr><th>ID</th><th>Account</th><th>Full name</th><th>Class / Subjects</th><th>Role</th><th>Active</th>${type === 'admin' ? '' : '<th>Paid</th>'}</tr></thead>
                    <tbody>${renderRows(rows.slice(0, 8), type)}</tbody>
                </table></div>
                <p class="list-count-note">Showing ${Math.min(rows.length,8)} of ${rows.length}</p>
            </section>`;
        document.getElementById('userTables').innerHTML =
            renderGroup('student','Students',grouped.student) +
            renderGroup('teacher','Teachers',grouped.teacher) +
            renderGroup('admin','Administrators',grouped.admin);

        let showAll = {};
        const applyFilters = () => {
            const query = document.getElementById('userSearch').value.trim().toLowerCase();
            const type = document.getElementById('userTypeFilter').value;
            const status = document.getElementById('userStatusFilter').value;
            document.querySelectorAll('[data-user-group]').forEach(group => {
                const groupType = group.dataset.userGroup;
                group.hidden = type !== 'all' && type !== groupType;
                const allRows = grouped[groupType].filter(user => {
                    const haystack = [user.id,user.username,user.fullName,user.email,user.class,user.stream,user.subjects,user.role].join(' ').toLowerCase();
                    const active = user.is_active === false ? 'inactive' : 'active';
                    return (!query || haystack.includes(query)) && (status === 'all' || status === active);
                });
                const displayRows = showAll[groupType] || query || status !== 'all' ? allRows : allRows.slice(0, 8);
                const tbody = group.querySelector('tbody');
                tbody.innerHTML = renderRows(displayRows, groupType);
                group.querySelector('.list-count-note').textContent = `Showing ${displayRows.length} of ${allRows.length}`;
                const toggle = group.querySelector('[data-show-all]');
                toggle.hidden = allRows.length <= 8;
                toggle.textContent = showAll[groupType] ? 'Show less' : 'Show full list';
                toggle.setAttribute('aria-expanded', String(!!showAll[groupType]));
            });
        };
        document.getElementById('userSearch').addEventListener('input', applyFilters);
        document.getElementById('userTypeFilter').addEventListener('change', applyFilters);
        document.getElementById('userStatusFilter').addEventListener('change', applyFilters);
        document.querySelectorAll('[data-show-all]').forEach(button => button.addEventListener('click', () => {
            const type = button.dataset.showAll;
            showAll[type] = !showAll[type];
            applyFilters();
        }));
        applyFilters();
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load user accounts. Please retry.</p>';
        console.error('[Admin] account list failed:', error);
    }
}
async function loadAccountCheck() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Account Check</h2>
        <p>Review registered users, their active details, and recent activity logs.</p>
        <div class="overview-grid" id="accountStats"></div>
        <div class="card" id="accountDetails"></div>
        <div class="card" id="recentActivities"></div>
    `;

    try {
        const [usersRes, logsRes] = await Promise.all([
            adminFetch('/api/admin/users'),
            adminFetch('/api/logs')
        ]);
        const usersData = await usersRes.json();
        const logsData = await logsRes.json();

        const users = cleanRows(usersData.users);
        const logs = cleanRows(logsData.logs);
        const userCount = users.length;
        const paidCount = users.filter(u => u.payment_status === 'paid').length;
        const adminCount = users.filter(u => u.is_admin).length;
        const recentLogs = logs.slice(0, 10);

        document.getElementById('accountStats').innerHTML = `
            <div class="stat-card"><h3>Total Users</h3><div class="stat-number">${userCount}</div></div>
            <div class="stat-card"><h3>Paid Users</h3><div class="stat-number">${paidCount}</div></div>
            <div class="stat-card"><h3>Admins</h3><div class="stat-number">${adminCount}</div></div>
        `;

        document.getElementById('accountDetails').innerHTML = `
            <h3>User Accounts</h3>
            <table class="data-table">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Username</th>
                        <th>Full Name</th>
                        <th>Email</th>
                        <th>Type</th>
                        <th>Role</th>
                        <th>Class</th>
                        <th>Stream</th>
                        <th>Payment</th>
                        <th>Admin</th>
                    </tr>
                </thead>
                <tbody>
                    ${users.map(user => `
                        <tr>
                            <td>${user.id}</td>
                            <td>${user.username}</td>
                            <td>${user.fullName}</td>
                            <td>${user.email || 'N/A'}</td>
                            <td>${user.type}</td>
                            <td>${user.role || 'N/A'}</td>
                            <td>${user.class || 'N/A'}</td>
                            <td>${user.stream || 'N/A'}</td>
                            <td>${user.payment_status || 'N/A'}</td>
                            <td>${user.is_admin ? 'Yes' : 'No'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;

        document.getElementById('recentActivities').innerHTML = `
            <h3>Recent Activity Logs</h3>
            <table class="data-table">
                <thead>
                    <tr>
                        <th>User ID</th>
                        <th>Username</th>
                        <th>Action</th>
                        <th>IP</th>
                        <th>Time</th>
                    </tr>
                </thead>
                <tbody>
                    ${recentLogs.map(log => `
                        <tr>
                            <td>${log.userId}</td>
                            <td>${log.username}</td>
                            <td>${log.action || 'login'}</td>
                            <td>${log.ipAddress || 'N/A'}</td>
                            <td>${new Date(log.loginTime).toLocaleString()}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } catch (error) {
        console.error('Account check error:', error);
        contentArea.innerHTML = '<p class="error">Failed to load account check details</p>';
    }
}

async function loadPayments() {
    const contentArea = document.getElementById('content-area');
    
    try {
        const response = await adminFetch('/api/admin/payments');
        const data = await response.json();
        
        if (data.success) {
            const payments = cleanRows(data.payments);
            const paymentsHtml = payments.map(payment => `
                <tr>
                    <td>${payment.user_id}</td>
                    <td>${payment.user_type}</td>
                    <td>${payment.transaction_id}</td>
                    <td>UGX ${payment.amount}</td>
                    <td>${payment.payment_method}</td>
                    <td>${payment.status}</td>
                    <td>${new Date(payment.created_at).toLocaleString()}</td>
                </tr>
            `).join('');
            
            contentArea.innerHTML = `
                <h2>Payment Records</h2>
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>User Type</th>
                            <th>Transaction ID</th>
                            <th>Amount</th>
                            <th>Method</th>
                            <th>Status</th>
                            <th>Date</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${paymentsHtml}
                    </tbody>
                </table>
            `;
        } else {
            contentArea.innerHTML = '<p class="error">Failed to load payments</p>';
        }
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Error loading payments</p>';
    }
}

async function loadFeedbacks() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Feedback</h2>
        <p>Review user feedback submissions saved in the system.</p>
        <div id="feedbackSection"></div>
    `;

    try {
        const response = await adminFetch('/api/feedbacks');
        const data = await response.json();

        if (data.success) {
            const rows = cleanRows(data.feedback);
            document.getElementById('feedbackSection').innerHTML = `
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Account</th>
                            <th>Rating</th>
                            <th>Message</th>
                            <th>Date</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(item => `
                            <tr>
                                <td>${item.id}</td>
                                <td>${item.fullName || 'Guest'}</td>
                                <td>${item.email || 'N/A'}</td>
                                <td>${item.message}</td>
                                <td>${new Date(item.created_at).toLocaleString()}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            document.getElementById('feedbackSection').innerHTML = '<p>No feedback available.</p>';
        }
    } catch (error) {
        console.error('Feedback load error:', error);
        document.getElementById('feedbackSection').innerHTML = '<p class="error">Failed to load feedback.</p>';
    }
}

async function loadLogs() {
    const contentArea = document.getElementById('content-area');
    
    try {
        const response = await adminFetch('/api/logs');
        const data = await response.json();
        
        if (data.success) {
            const logs = cleanRows(data.logs);
            const logsHtml = logs.map(log => `
                <tr>
                    <td>${log.userId}</td>
                    <td>${log.userType}</td>
                    <td>${log.username}</td>
                    <td>${log.action || 'login'}</td>
                    <td>${log.ipAddress}</td>
                    <td>${new Date(log.loginTime).toLocaleString()}</td>
                </tr>
            `).join('');
            
            contentArea.innerHTML = `
                <h2>Activity Logs</h2>
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>User Type</th>
                            <th>Username</th>
                            <th>Action</th>
                            <th>IP Address</th>
                            <th>Time</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${logsHtml}
                    </tbody>
                </table>
            `;
        } else {
            contentArea.innerHTML = '<p class="error">Failed to load logs</p>';
        }
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Error loading logs</p>';
    }
}

function loadRecovery() {
    const contentArea = document.getElementById('content-area');
    
    contentArea.innerHTML = `
        <h2>Recovery Tools</h2>
        <div class="recovery-form">
            <h3>Issue a temporary password</h3>
            <p>The account is signed out everywhere and must choose a new password at the next sign-in.</p>
            <form onsubmit="handlePasswordReset(event)">
                <div class="form-group">
                    <label for="resetUserId">Account ID</label>
                    <input type="text" id="resetUserId" placeholder="e.g. S001" required>
                </div>
                <div class="form-group">
                    <label for="resetRole">Account type</label>
                    <select id="resetRole" required>
                        <option value="student">Student</option>
                        <option value="teacher">Teacher</option>
                    </select>
                </div>
                <button type="submit" class="btn btn-primary">Issue temporary password</button>
            </form>
            <div id="resetResult"></div>
        </div>
    `;
}

async function handlePasswordReset(event) {
    event.preventDefault();

    const userId = document.getElementById('resetUserId').value.trim();
    const role = document.getElementById('resetRole').value;
    const result = document.getElementById('resetResult');

    try {
        const response = await adminFetch('/api/admin/users/' + encodeURIComponent(userId) + '/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_type: role })
        });
        const data = await response.json();

        if (data.success) {
            /* The password is shown once. Hand it to the person, then close this page. */
            result.innerHTML = '<p>Temporary password: <strong>' + esc(data.temporary_password) + '</strong></p>' +
                '<p>Give it to the account holder. They must change it at the next sign-in.</p>';
            document.getElementById('resetUserId').value = '';
        } else {
            result.innerHTML = '<p class="error">' + esc(data.message || 'Password reset failed') + '</p>';
        }
    } catch (error) {
        console.error('Recovery error:', error);
        result.innerHTML = '<p class="error">Recovery request failed.</p>';
    }
}

async function updatePaymentStatus(userId, userType, status) {
    try {
        const response = await adminFetch('/api/admin/update-payment', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ user_id: userId, user_type: userType, status })
        });
        
        const data = await response.json();
        
        if (data.success) {
            alert('Payment status updated');
        } else {
            alert('Update failed: ' + data.message);
        }
    } catch (error) {
        console.error('Update error:', error);
        alert('Update error');
    }
}

function logout() {
    MHS.logout();
}

async function loadSystemHealth() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>System Health</h2>
        <div id="systemHealthSummary" class="overview-grid"></div>
        <div class="card">
            <h3>Database and Memory</h3>
            <pre id="healthDetails">Loading system health data...</pre>
        </div>
    `;

    try {
        const [usersRes, paymentsRes, logsRes] = await Promise.all([
            adminFetch('/api/admin/users'),
            adminFetch('/api/admin/payments'),
            adminFetch('/api/logs')
        ]);

        const usersData = await usersRes.json();
        const paymentsData = await paymentsRes.json();
        const logsData = await logsRes.json();

        const users = usersData.users || [];
        const payments = paymentsData.payments || [];
        const logs = logsData.logs || [];

        const activeUsers = users.filter(u => u.payment_status === 'paid').length;
        const adminUsers = users.filter(u => u.is_admin).length;

        document.getElementById('systemHealthSummary').innerHTML = `
            <div class="stat-card"><h3>Users</h3><div class="stat-number">${users.length}</div></div>
            <div class="stat-card"><h3>Active Paid</h3><div class="stat-number">${activeUsers}</div></div>
            <div class="stat-card"><h3>Admins</h3><div class="stat-number">${adminUsers}</div></div>
            <div class="stat-card"><h3>Recent Logs</h3><div class="stat-number">${logs.length}</div></div>
        `;

        document.getElementById('healthDetails').textContent = JSON.stringify({
            totalUsers: users.length,
            activePaidUsers: activeUsers,
            adminUsers,
            totalPayments: payments.length,
            totalLogs: logs.length,
            lastUpdated: new Date().toISOString()
        }, null, 2);
    } catch (error) {
        document.getElementById('healthDetails').textContent = 'Unable to load health data.';
        console.error('System health error:', error);
    }
}

async function loadSecurityAudit() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Security Audit</h2>
        <p>Review suspicious login activity and feedback for potential risks.</p>
        <div id="auditResults"></div>
    `;

    try {
        const response = await adminFetch('/api/admin/suspicious');
        const data = await response.json();

        if (data.success) {
            const suspicious = data.suspicious || {};
            const loginAttempts = cleanRows(suspicious.loginAttempts);
            const bruteForce = cleanRows(suspicious.bruteForce);
            const suspiciousFeedback = cleanRows(suspicious.suspiciousFeedback);
            document.getElementById('auditResults').innerHTML = `
                <h3>Failed Login Attempts</h3>
                <table class="data-table">
                    <thead><tr><th>User</th><th>Action</th><th>IP</th><th>Time</th></tr></thead>
                    <tbody>${loginAttempts.map(log => `
                        <tr>
                            <td>${log.username || 'N/A'}</td>
                            <td>${log.action || 'failed_login'}</td>
                            <td>${log.ipaddress || 'N/A'}</td>
                            <td>${log.logintime ? new Date(log.logintime).toLocaleString() : 'N/A'}</td>
                        </tr>
                    `).join('')}</tbody>
                </table>
                <h3>Brute Force Suspects</h3>
                <table class="data-table">
                    <thead><tr><th>Username</th><th>Attempts</th></tr></thead>
                    <tbody>${bruteForce.map(item => `
                        <tr><td>${item.username}</td><td>${item.attempts}</td></tr>
                    `).join('')}</tbody>
                </table>
                <h3>Suspicious Feedback</h3>
                <table class="data-table">
                    <thead><tr><th>User</th><th>Rating</th><th>Message</th><th>Date</th></tr></thead>
                    <tbody>${suspiciousFeedback.map(item => `
                        <tr>
                            <td>${item.user_id || 'Guest'}</td>
                            <td>${item.rating || 'N/A'}</td>
                            <td>${item.message || ''}</td>
                            <td>${item.created_at ? new Date(item.created_at).toLocaleString() : 'N/A'}</td>
                        </tr>
                    `).join('')}</tbody>
                </table>
            `;
        } else {
            document.getElementById('auditResults').innerHTML = '<p class="error">Failed to load audit information.</p>';
        }
    } catch (error) {
        console.error('Security audit error:', error);
        document.getElementById('auditResults').innerHTML = '<p class="error">Error loading audit details.</p>';
    }
}

function loadAddAccount() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Add Account</h2>
        <form id="addAccountForm" class="card">
            <div class="form-group"><label>User Type</label><select id="newAccountType"><option value="student">Student</option><option value="teacher">Teacher</option></select></div>
            <div class="form-group"><label>ID</label><input id="newAccountId" type="text" required></div>
            <div class="form-group"><label>Username</label><input id="newAccountUsername" type="text" required></div>
            <div class="form-group"><label>Password</label><input id="newAccountPassword" type="password" required></div>
            <div class="form-group"><label>Full Name</label><input id="newAccountFullName" type="text" required></div>
            <div class="form-group"><label>Email</label><input id="newAccountEmail" type="email"></div>
            <div class="form-group"><label>Role</label><select id="newAccountRole"><option value="">Choose a role…</option></select></div>
            <div class="form-group"><label>Class</label><input id="newAccountClass" type="text"></div>
            <div class="form-group"><label>Guardian username (optional, links a learner to a parent account)</label><input id="newAccountGuardian" type="text" placeholder="parent.username"></div>
            <div class="form-group"><label>Stream</label><input id="newAccountStream" type="text"></div>
            <div class="form-group"><label>Admin?</label><select id="newAccountIsAdmin"><option value="0">No</option><option value="1">Yes</option></select></div>
            <div class="form-group"><label>Payment Status</label><select id="newAccountPaymentStatus"><option value="unpaid">Unpaid</option><option value="paid">Paid</option></select></div>
            <button type="submit" class="btn btn-primary">Create Account</button>
        </form>
        <div id="accountResponse"></div>
    `;

    // The role list comes from the server registry, so the console always
    // offers every real role and never a made-up one.
    adminFetch('/api/admin/roles').then(async (response) => {
        const data = await response.json();
        const select = document.getElementById('newAccountRole');
        if (!data.success || !select) return;
        select.insertAdjacentHTML('beforeend', data.roles.map((role) =>
            `<option value="${esc(role.key)}">${esc(role.title)}</option>`
        ).join(''));
    }).catch((error) => {
        console.warn('Could not load the role list', error);
    });

    document.getElementById('addAccountForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const payload = {
            type: document.getElementById('newAccountType').value,
            id: document.getElementById('newAccountId').value,
            username: document.getElementById('newAccountUsername').value,
            password: document.getElementById('newAccountPassword').value,
            fullName: document.getElementById('newAccountFullName').value,
            email: document.getElementById('newAccountEmail').value,
            role: document.getElementById('newAccountRole').value,
            guardian_username: document.getElementById('newAccountGuardian').value,
            class: document.getElementById('newAccountClass').value,
            stream: document.getElementById('newAccountStream').value,
            is_admin: document.getElementById('newAccountIsAdmin').value,
            payment_status: document.getElementById('newAccountPaymentStatus').value
        };

        try {
            const response = await adminFetch('/api/admin/add-account', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            document.getElementById('accountResponse').textContent = result.success ? result.message : `Error: ${result.message}`;
        } catch (error) {
            console.error('Create account error:', error);
            document.getElementById('accountResponse').textContent = 'Failed to create account.';
        }
    });
}

function loadMediaManager() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Media Manager</h2>
        <p>Upload or update user profile photos for students and teachers.</p>
        <form id="mediaForm" class="card">
            <div class="form-group"><label>User Type</label><select id="mediaUserType"><option value="student">Student</option><option value="teacher">Teacher</option></select></div>
            <div class="form-group"><label>User ID</label><input id="mediaUserId" type="text" required></div>
            <div class="form-group"><label>Photo File</label><input id="mediaPhotoFile" type="file" accept="image/*" required></div>
            <button type="submit" class="btn btn-primary">Upload Photo</button>
        </form>
        <div id="mediaResponse"></div>
    `;

    document.getElementById('mediaForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        const userType = document.getElementById('mediaUserType').value;
        const userId = document.getElementById('mediaUserId').value;
        const fileInput = document.getElementById('mediaPhotoFile');

        if (!fileInput.files.length) {
            document.getElementById('mediaResponse').textContent = 'Please choose a file to upload.';
            return;
        }

        const file = fileInput.files[0];
        const reader = new FileReader();

        reader.onload = async () => {
            const payload = {
                user_type: userType,
                user_id: userId,
                filename: file.name,
                fileData: reader.result
            };

            try {
                const response = await adminFetch('/api/admin/upload-photo', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const result = await response.json();
                document.getElementById('mediaResponse').textContent = result.success ? result.message : `Error: ${result.message}`;
            } catch (error) {
                console.error('Media upload error:', error);
                document.getElementById('mediaResponse').textContent = 'Failed to upload photo.';
            }
        };

        reader.readAsDataURL(file);
    });
}

function loadSystemRefresh() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>System Refresh</h2>
        <p>Run cleanup tasks, reload CSV imports, and refresh core data.</p>
        <button class="btn btn-primary" id="refreshSystemButton">Trigger Refresh</button>
        <div id="refreshResult" class="mt-3"></div>
    `;

    document.getElementById('refreshSystemButton').addEventListener('click', async () => {
        try {
            const response = await adminFetch('/api/admin/system-refresh', { method: 'POST' });
            const result = await response.json();
            document.getElementById('refreshResult').textContent = result.success ? result.message : `Error: ${result.message}`;
        } catch (error) {
            console.error('System refresh error:', error);
            document.getElementById('refreshResult').textContent = 'Failed to refresh system.';
        }
    });
}

function loadCertificates() {
    const contentArea = document.getElementById('content-area');

    contentArea.innerHTML = `
        <h2>Certificate Management</h2>
        <div class="certificate-section">
            <h3>Certificate Information</h3>
            <p>Certificate generation has been moved to the <a href="admin-install.html" target="_blank">Certificate Installation page</a> for better security and control.</p>
            <p><strong>Access Certificates:</strong> Automatically installed for all users visiting the site.</p>
            <p><strong>Privileged Certificates:</strong> Generated by administrators through the install page for specific users.</p>

            <div class="certificate-stats" id="certificateStats">
                <p>Loading certificate statistics...</p>
            </div>
        </div>

        <div class="certificate-instructions">
            <h3>How to Generate Certificates</h3>
            <ol>
                <li>Go to the <a href="admin-install.html" target="_blank">Certificate Installation page</a></li>
                <li>Access certificates are automatically available for everyone</li>
                <li>For privileged certificates (paid user, admin, regular user):
                    <ul>
                        <li>Enter the User ID</li>
                        <li>Select the User Type (Student/Teacher)</li>
                        <li>Choose the Certificate Type</li>
                        <li>Generate and install the certificate</li>
                    </ul>
                </li>
            </ol>
        </div>
    `;

    loadCertificateStats();
}

//async function loadCertificateStats() {
//    try {
//        // Get all certificates from IndexedDB
//        const certificates = await getAllCertificates();
//        const now = new Date();

        // Count different types
//        const accessCerts = certificates.filter(cert => cert.extensions.certificateType === 'access');
//        const paidUserCerts = certificates.filter(cert => cert.extensions.certificateType === 'paid_user');
//        const adminCerts = certificates.filter(cert => cert.extensions.certificateType === 'admin');

        // Count valid certificates
//        const validAccessCerts = accessCerts.filter(cert => new Date(cert.validity.notAfter) > now);
//        const validPaidUserCerts = paidUserCerts.filter(cert => new Date(cert.validity.notAfter) > now);
//        const validAdminCerts = adminCerts.filter(cert => new Date(cert.validity.notAfter) > now);
//
//        const statsDiv = document.getElementById('certificateStats');
//        statsDiv.innerHTML = `
//            <div class="stats-grid">
//                <div class="stat-item">
//                    <h4>Access Certificates</h4>
//                    <p class="stat-number">${validAccessCerts.length} valid / ${accessCerts.length} total</p>
//                </div>
//                <div class="stat-item">
//                    <h4>Paid User Certificates</h4>
//                    <p class="stat-number">${validPaidUserCerts.length} valid / ${paidUserCerts.length} total</p>
//                </div>
//                <div class="stat-item">
//                    <h4>Admin Certificates</h4>
//                    <p class="stat-number">${validAdminCerts.length} valid / ${adminCerts.length} total</p>
//                </div>
//            </div>
//            <p class="stats-note">Certificates expire automatically. Access certificates are valid for 35 days, paid-user certificates are valid for 120 days, and admin certificates remain valid for 1 year.</p>
//        `;
//    } catch (error) {
//        console.error('Error loading certificate stats:', error);
//        document.getElementById('certificateStats').innerHTML = '<p class="error">Error loading certificate statistics</p>';
//    }
//}

/* ------------------------------------------------------------------ */
/* Console views that use real data                                   */
/* ------------------------------------------------------------------ */

/* Friendly column names for the generic tables. */
function columnLabel(col) {
    const names = {
        logintime: 'Time', ipaddress: 'IP address', userid: 'User ID',
        usertype: 'Type', created_at: 'Created', updated_at: 'Updated',
        file_size: 'Size', model_url: 'Model' };
    if (names[col]) return names[col];
    return String(col).replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}

/* A simple table for rows whose columns we do not know in advance. */
function rowsTable(rows, columns, emptyText) {
    rows = rows || [];
    if (!rows.length) return '<p>' + esc(emptyText || 'No records yet.') + '</p>';
    const cols = columns || Object.keys(rows[0]).slice(0, 6);
    return '<table class="data-table"><thead><tr>' +
        cols.map(function (col) { return '<th>' + esc(columnLabel(col)) + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        rows.map(function (row) {
            return '<tr>' + cols.map(function (col) {
                const value = row[col];
                return '<td>' + (value === null || value === undefined ? '' : esc(String(value))) + '</td>';
            }).join('') + '</tr>';
        }).join('') + '</tbody></table>';
}

async function loadAIConfiguration() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>AI Configuration</h2>
        <p>The assistant answers from a model file on the school server. It needs no internet connection.</p>
        <div id="aiStatus" class="card"><p>Checking the local model...</p></div>
    `;
    try {
        const res = await adminFetch('/api/ai/status');
        const data = await res.json();
        document.getElementById('aiStatus').innerHTML =
            '<h3>Local model status</h3><pre>' + esc(JSON.stringify(data, null, 2)) + '</pre>' +
            '<p>To change the model file, set <code>GGUF_MODEL_PATH</code> in .env and restart the server.</p>';
    } catch (error) {
        document.getElementById('aiStatus').innerHTML = '<p class="error">Could not read the AI status.</p>';
    }
}

function loadCertificateManager() {
    const contentArea = document.getElementById('content-area');
    contentArea.innerHTML = `
        <h2>Certificate Manager</h2>
        <p>Check whether an account has admin access and an access certificate on record.</p>
        <div class="card">
            <div class="form-group">
                <label for="userIdToValidate">Account ID</label>
                <input type="text" id="userIdToValidate" placeholder="e.g. S001 or T001">
            </div>
            <button class="btn btn-primary" onclick="validateCertificate()">Check account</button>
            <div id="certResult"></div>
        </div>
    `;
}

async function loadSystemLogs() {
    const contentArea = document.getElementById('content-area');
    try {
        const res = await adminFetch('/api/admin/audit?limit=200');
        const data = await res.json();
        contentArea.innerHTML = `
            <h2>System Logs</h2>
            <p>Every sign-in, sign-out and security action, newest first.</p>
            ${rowsTable(data.logs, ['logintime', 'username', 'action', 'ipaddress', 'detail'], 'No events recorded yet.')}
        `;
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load the system logs.</p>';
    }
}

async function loadN8NWebhooks() {
    const contentArea = document.getElementById('content-area');
    try {
        const res = await adminFetch('/api/admin/webhooks');
        const data = await res.json();
        contentArea.innerHTML = `
            <h2>Automation (N8N) Webhooks</h2>
            <p>${esc(data.message || 'No automation service is connected.')}</p>
            <h3>Stored triggers (${data.trigger_count || 0})</h3>
            ${rowsTable(data.triggers, null, 'No trigger records stored.')}
            <h3>Recent runs (${data.run_count || 0})</h3>
            ${rowsTable(data.runs, null, 'No runs recorded.')}
        `;
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load the automation records.</p>';
    }
}

async function load3DModels() {
    const contentArea = document.getElementById('content-area');
    try {
        const res = await adminFetch('/api/admin/library');
        const data = await res.json();
        contentArea.innerHTML = `
            <h2>3D Models</h2>
            <p>${data.model_count || 0} model(s) on record. Students open these in the simulations page.</p>
            ${rowsTable(data.models, null, 'No 3D models uploaded yet.')}
        `;
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load the 3D model list.</p>';
    }
}

async function loadAudioBeats() {
    const contentArea = document.getElementById('content-area');
    try {
        const res = await adminFetch('/api/admin/library');
        const data = await res.json();
        contentArea.innerHTML = `
            <h2>Audio Library</h2>
            <p>${data.audio_count || 0} audio file(s) on record. Beat generation is not enabled on this server.</p>
            ${rowsTable(data.audio, null, 'No audio files uploaded yet.')}
        `;
    } catch (error) {
        contentArea.innerHTML = '<p class="error">Could not load the audio list.</p>';
    }
}

// Start the console only when a signed-in session exists.
(function bootAdmin() {
    setupMenuHandlers();
    const savedTheme = localStorage.getItem('mhs-admin-theme');
    if (savedTheme === 'dark' || savedTheme === 'light') document.documentElement.dataset.adminTheme = savedTheme;
    if (typeof MHS === 'undefined') return;
    MHS.requireSession('/login').then(function (user) {
        if (!user) return;
        if (!user.is_admin) {
            window.location.href = '/dashboard';
            return;
        }
        loadAdminData();
    });
})();
