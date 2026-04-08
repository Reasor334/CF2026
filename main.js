// Data Storage
let manifests = [];
let cargo = [];
let users = [];
let currentUser = JSON.parse(localStorage.getItem('dinac_user')) || null;
let isSaving = false;
let selectedLoginRole = 'admin';

// OCR Worker
let tesseractWorker = null;
async function initOCR() {
    if (window.Tesseract && !tesseractWorker) {
        tesseractWorker = await Tesseract.createWorker();
        await tesseractWorker.loadLanguage('spa+eng');
        await tesseractWorker.initialize('spa+eng');
    }
}

// Editing State
let editingManifestId = null;
let editingCargoId = null;

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
    setupLoginRoleTabs();
    if (currentUser) {
        await initApp();
        initOCR();
    } else {
        showLogin();
    }
    if (window.lucide) window.lucide.createIcons();
});

function setupLoginRoleTabs() {
    const tabs = document.querySelectorAll('.role-tab');
    tabs.forEach(tab => {
        tab.onclick = () => {
            tabs.forEach(t => { t.classList.remove('active'); t.style.background = 'transparent'; t.style.color = 'var(--text-muted)'; });
            tab.classList.add('active');
            tab.style.background = 'var(--bg-cold)';
            tab.style.color = 'var(--text-main)';
            selectedLoginRole = tab.dataset.role;
        };
    });
}

function showLogin() {
    document.getElementById('login-screen')?.classList.remove('hidden');
    document.getElementById('app-main')?.classList.add('hidden');
    document.getElementById('login-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch('/api/data');
            const data = await res.json();
            users = data.users || [];
            const userVal = document.getElementById('login-user').value;
            const passVal = document.getElementById('login-pass').value;
            const found = users.find(u => u.username === userVal && u.password === passVal && u.role === selectedLoginRole);
            if (found) {
                currentUser = found;
                localStorage.setItem('dinac_user', JSON.stringify(found));
                await initApp();
                initOCR();
            } else {
                const err = document.getElementById('login-error');
                err.textContent = `Acceso denegado para ${selectedLoginRole.toUpperCase()}`;
                err.classList.remove('hidden');
            }
        } catch (err) { alert("Error de conexión"); }
    };
}

async function initApp() {
    document.getElementById('login-screen')?.classList.add('hidden');
    document.getElementById('app-main')?.classList.remove('hidden');
    if (currentUser && document.getElementById('user-role-display')) {
        document.getElementById('user-role-display').textContent = `${currentUser.role.toUpperCase()}: ${currentUser.username}`;
    }
    const isAdmin = currentUser && currentUser.role === 'admin';
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !isAdmin));
    await loadDataFromServer();
    setupAppEventListeners();
    setupDragAndDrop();
    updateView();
    setInterval(async () => { if (!isSaving) await loadDataFromServer(); }, 10000);
}

async function loadDataFromServer() {
    if (!currentUser) return;
    try {
        const response = await fetch('/api/data');
        const data = await response.json();
        manifests = data.manifests || [];
        cargo = data.cargo || [];
        users = data.users || [];
        updateView();
        updateManifestOptions();
        if (currentUser.role === 'admin') renderUsers();
    } catch (err) { console.error("Sync Error:", err); }
}

async function saveDataToServer() {
    if (!currentUser) return;
    isSaving = true;
    try {
        await fetch('/api/data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ manifests, cargo, users })
        });
    } catch (err) { console.error("Save Error:", err); }
    finally { isSaving = false; }
}

function setupDragAndDrop() {
    const zone = document.getElementById('drop-zone-manifest');
    if (!zone) return;
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evt => zone.addEventListener(evt, (e) => { e.preventDefault(); e.stopPropagation(); }));
    zone.addEventListener('dragover', () => zone.classList.add('dragover'));
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e) => {
        zone.classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files.length) handleOCR(files[0]);
    });
}

function setupAppEventListeners() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.onclick = () => {
            const viewKey = item.dataset.view;
            if (viewKey === 'users' && currentUser.role !== 'admin') return;
            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            item.classList.add('active');
            document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== `view-${viewKey}`));
            document.getElementById('current-view-name').textContent = item.querySelector('span').textContent;
            updateView();
        };
    });

    document.getElementById('btn-logout').onclick = () => { localStorage.removeItem('dinac_user'); location.reload(); };

    document.getElementById('btn-add-manifest').onclick = () => {
        editingManifestId = null;
        document.getElementById('modal-manifest-title').textContent = 'Nuevo Manifiesto';
        document.getElementById('btn-save-manifest').textContent = 'Crear';
        document.getElementById('form-manifest').reset();
        document.getElementById('modal-manifest').classList.add('active');
    };

    document.getElementById('btn-add-cargo').onclick = () => {
        if (manifests.length === 0) return alert('No hay manifiestos');
        editingCargoId = null;
        document.getElementById('modal-cargo-title').textContent = 'Registrar Guía';
        document.getElementById('btn-save-cargo').textContent = 'Guardar';
        const now = new Date();
        document.getElementById('arrival-date').value = now.toISOString().split('T')[0];
        document.getElementById('arrival-time').value = now.toTimeString().substring(0, 5);
        document.getElementById('modal-cargo').classList.add('active');
    };

    document.querySelectorAll('.btn-cancel, .btn-close').forEach(b => b.onclick = () => document.querySelectorAll('.modal').forEach(m => m.classList.remove('active')));

    document.getElementById('import-sgd-file')?.addEventListener('change', handleSGDImport);

    document.getElementById('form-manifest').onsubmit = async (e) => {
        e.preventDefault();
        const mData = {
            operator: document.getElementById('flight-operator').value,
            flight: document.getElementById('flight-num').value,
            date: document.getElementById('manifest-date').value,
            code: document.getElementById('manifest-code').value
        };
        if (editingManifestId) {
            const m = manifests.find(man => man.id === editingManifestId);
            if (m) Object.assign(m, mData);
        } else {
            const mftId = "mft-" + Date.now();
            manifests.push({ id: mftId, ...mData });
            if (window.tempExtractedCargo) {
                window.tempExtractedCargo.forEach(c => { c.manifestId = mftId; cargo.push(c); });
                window.tempExtractedCargo = null;
            }
        }
        await saveDataToServer();
        document.getElementById('modal-manifest').classList.remove('active');
        updateView();
        updateManifestOptions();
    };

    document.getElementById('form-cargo').onsubmit = async (e) => {
        e.preventDefault();
        const mftId = document.getElementById('manifest-select').value;
        const cargoObj = {
            id: editingCargoId || "crg-" + Date.now(),
            manifestId: mftId,
            arrivalDate: document.getElementById('arrival-date').value,
            arrivalTime: document.getElementById('arrival-time').value,
            mawb: document.getElementById('mawb').value,
            pieces: document.getElementById('pieces').value,
            consignee: document.getElementById('consignee').value,
            weight: document.getElementById('weight').value,
            status: document.getElementById('status-toggle')?.checked ? 'OUT' : 'IN',
            dispatchDate: document.getElementById('status-toggle')?.checked ? new Date().toISOString() : null
        };
        if (editingCargoId) {
            const idx = cargo.findIndex(c => c.id === editingCargoId);
            if (idx !== -1) cargo[idx] = cargoObj;
        } else cargo.push(cargoObj);
        await saveDataToServer();
        document.getElementById('modal-cargo').classList.remove('active');
        updateView();
    };

    document.getElementById('inventory-search').oninput = renderInventory;
    document.getElementById('guides-search').oninput = renderGuides;
    document.getElementById('manifest-search').oninput = renderManifests;
}

window.editManifest = (id) => {
    const m = manifests.find(man => man.id === id);
    if (m) {
        editingManifestId = id;
        document.getElementById('modal-manifest-title').textContent = 'Editar Manifiesto';
        if(document.getElementById('flight-operator')) document.getElementById('flight-operator').value = m.operator || '';
        document.getElementById('flight-num').value = m.flight;
        document.getElementById('manifest-date').value = m.date;
        document.getElementById('manifest-code').value = m.code;
        document.getElementById('modal-manifest').classList.add('active');
    }
};

window.editCargo = (id) => {
    const c = cargo.find(item => item.id === id);
    if (c) {
        editingCargoId = id;
        document.getElementById('mawb').value = c.mawb;
        document.getElementById('pieces').value = c.pieces;
        document.getElementById('arrival-date').value = c.arrivalDate;
        document.getElementById('arrival-time').value = c.arrivalTime;
        document.getElementById('consignee').value = c.consignee;
        document.getElementById('weight').value = c.weight;
        document.getElementById('modal-cargo').classList.add('active');
    }
};

window.deleteCargo = async (id) => { if (confirm("¿Eliminar guía?")) { cargo = cargo.filter(c => c.id !== id); await saveDataToServer(); updateView(); } };
window.deleteManifest = async (id) => { if (confirm("¿Eliminar manifiesto y sus guías?")) { manifests = manifests.filter(m => m.id !== id); cargo = cargo.filter(c => c.manifestId !== id); await saveDataToServer(); updateView(); updateManifestOptions(); } };

async function handleSGDImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
        try {
            const data = new Uint8Array(evt.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            const json = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
            
            if (json.length < 2) return alert("El archivo de SGD está vacío.");
            
            const headers = json[0].map(h => String(h).toUpperCase());
            const rows = json.slice(1);
            
            const idxGuia = headers.findIndex(h => h.includes("GUIA") || h.includes("AWB"));
            const idxCons = headers.findIndex(h => h.includes("CONSIGNATARIO") || h.includes("CLIENTE"));
            const idxBultos = headers.findIndex(h => h.includes("BULTOS") || h.includes("PCS"));
            const idxPeso = headers.findIndex(h => h.includes("PESO") || h.includes("WT"));
            const idxEstado = headers.findIndex(h => h.includes("ESTADO") || h.includes("SITUACION"));
            const idxSalida = headers.findIndex(h => h.includes("SALIDA") || h.includes("ENTREGA"));

            if (idxGuia === -1) return alert("No se encontró columna de Guía.");

            const mftId = "sgd-" + Date.now();
            manifests.push({
                id: mftId,
                operator: "SGD DINAC",
                flight: "IMPORTADO",
                date: new Date().toISOString().split('T')[0],
                code: "SGD-" + file.name.substring(0, 10).toUpperCase()
            });

            let outCount = 0;
            rows.forEach((row, i) => {
                if (row[idxGuia]) {
                    const estado = String(row[idxEstado] || "").toUpperCase();
                    const tieneSalida = estado.includes("ENTREGADO") || estado.includes("SALIDA") || row[idxSalida];
                    
                    if (tieneSalida) outCount++;

                    cargo.push({
                        id: `sgd-${Date.now()}-${i}`,
                        manifestId: mftId,
                        arrivalDate: new Date().toISOString().split('T')[0],
                        arrivalTime: new Date().toTimeString().substring(0, 5),
                        mawb: String(row[idxGuia]),
                        pieces: row[idxBultos] ? String(row[idxBultos]) : '1/1',
                        consignee: row[idxCons] ? String(row[idxCons]) : 'S/D SGD',
                        weight: row[idxPeso] ? String(row[idxPeso]) : '0.0',
                        status: tieneSalida ? 'OUT' : 'IN',
                        dispatchDate: tieneSalida ? new Date().toISOString() : null
                    });
                }
            });

            await saveDataToServer();
            updateView();
            updateManifestOptions();
            showToast(`Importación exitosa: ${rows.length} guías (${outCount} ya en Salida).`);
        } catch (err) { alert("Error al procesar reporte SGD."); }
    };
    reader.readAsArrayBuffer(file);
}

async function handleOCR(file) {
    if (!file) return;
    const zone = document.getElementById('drop-zone-manifest');
    zone.innerHTML = `<span class="loader"></span> Analizando IATA / SGD...`;
    
    let detectedText = "";
    try {
        if (!tesseractWorker) await initOCR();
        const { data: { text } } = await tesseractWorker.recognize(file);
        detectedText = text;
    } catch (e) { return; }

    const today = new Date().toISOString().split('T')[0];
    const nowTime = new Date().toTimeString().substring(0, 5);
    const textBlob = detectedText.toUpperCase();
    const rows = detectedText.split('\n').map(r => r.trim()).filter(r => r.length > 5);
    window.tempExtractedCargo = [];

    const awbRegex = /\d{3}[- ]\d{8}/g; 
    const piecesRegex = /\d+\/\d+/;
    const weightRegex = /\b\d+\.\d+\b/;

    const prefixMap = { '230': 'Copa Cargo', '045': 'LATAM Cargo', '134': 'Avianca Cargo', '996': 'Air Europa', '044': 'Aerolineas', '020': 'Lufthansa', '615': 'DHL' };

    let currentSection = "HEADER";
    rows.forEach((row, i) => {
        const urow = row.toUpperCase();
        if (urow.includes("LOCAL") || urow.includes("ARRIVAL")) currentSection = "LOCAL";
        if (urow.includes("TRANSIT") || urow.includes("TRANSFER")) currentSection = "TRANSIT";

        if ((currentSection === "LOCAL" || currentSection === "TRANSIT") && row.match(awbRegex)) {
            const rawMatch = row.match(awbRegex)[0];
            const cleanAWB = rawMatch.replace(/\s/g, '').replace(/(\d{3})(\d{8})/, '$1-$2');
            const prefix = cleanAWB.substring(0, 3);
            const columns = row.split(/\s{2,}/); 
            let consignee = columns.find(c => c.length > 8 && !c.includes('-') && !c.includes('/')) || "VER SGD";

            window.tempExtractedCargo.push({
                id: `uni-${Date.now()}-${i}`,
                mawb: cleanAWB,
                consignee: consignee,
                pieces: row.match(piecesRegex) ? row.match(piecesRegex)[0] : '1/1',
                weight: row.match(weightRegex) ? row.match(weightRegex)[0] : '0.0',
                status: 'IN',
                arrivalDate: today,
                arrivalTime: nowTime,
                airlineName: prefixMap[prefix] || 'ADUANA PY'
            });
        }
    });

    if (window.tempExtractedCargo.length > 0) {
        zone.innerHTML = `<i data-lucide="check" style="color:var(--success)"></i> ${window.tempExtractedCargo.length} Detectadas`;
        document.getElementById('flight-operator').value = window.tempExtractedCargo[0].airlineName;
        document.getElementById('flight-num').value = textBlob.match(/(CM|LA|AF|ZP)\d{3,4}/) ? textBlob.match(/(CM|LA|AF|ZP)\d{3,4}/)[0] : 'SGD-SCAN';
        document.getElementById('manifest-date').value = today;
        document.getElementById('manifest-code').value = `SGD-SCAN-${Math.floor(Math.random()*9000)}`;
    } else {
        zone.innerHTML = `<i data-lucide="help-circle" style="color:var(--warning)"></i> No se reconoció texto`;
    }
    if (window.lucide) window.lucide.createIcons();
}

function updateView() {
    const v = document.querySelector('.view:not(.hidden)');
    if (!v) return;
    const key = v.id.replace('view-', '');
    if (key === 'inventory') renderInventory();
    if (key === 'guides') renderGuides();
    if (key === 'manifests') renderManifests();
    if (key === 'dashboard') renderDashboard();
    if (key === 'dispatch') renderDispatch();
}

function renderInventory() {
    const table = document.getElementById('inventory-table-body');
    if(!table) return;
    const search = document.getElementById('inventory-search').value.toLowerCase();
    const filtered = cargo.filter(c => c.status === 'IN' && (c.mawb.includes(search) || c.consignee.toLowerCase().includes(search)));
    const groups = {};
    filtered.forEach(c => { if (!groups[c.manifestId]) groups[c.manifestId] = []; groups[c.manifestId].push(c); });
    table.innerHTML = Object.keys(groups).length > 0 ? Object.keys(groups).map(mId => {
        const m = manifests.find(man => man.id === mId);
        return `<tr class="group-header"><td colspan="6" style="background:#f1f5f9;font-weight:700;padding:10px;">${m ? `${m.operator} | ${m.code}` : 'Sin MFT'}</td></tr>` +
            groups[mId].map(c => `<tr><td>${formatDate(c.arrivalDate)} <span class="text-muted" style="font-size:0.75rem">${c.arrivalTime}</span></td><td><strong>${c.mawb}</strong></td><td>${c.consignee}</td><td>${c.pieces} pcs | ${c.weight}kg</td><td>${calculateDays(c.arrivalDate)}d</td><td><div style="display:flex;gap:4px;"><button class="btn btn-secondary btn-sm" onclick="editCargo('${c.id}')">✎</button><button class="btn btn-sm" style="background:#fee2e2;color:#b91c1c" onclick="deleteCargo('${c.id}')">✕</button><button class="btn btn-primary btn-sm" onclick="dispatchCargo('${c.id}')">✓</button></div></td></tr>`).join('');
    }).join('') : '<tr><td colspan="6" style="text-align:center;padding:2rem;" class="text-muted">No hay carga en depósito</td></tr>';
}

function renderGuides() {
    const table = document.getElementById('guides-table-body');
    if(!table) return;
    table.innerHTML = cargo.filter(c => c.mawb.includes(document.getElementById('guides-search').value.toLowerCase())).map(c => `<tr><td>${c.mawb}</td><td>${manifests.find(m=>m.id===c.manifestId)?.operator || '--'}</td><td>${c.pieces} pcs | ${c.weight}kg</td><td>${c.consignee}</td><td><span class="status-badge" style="background:${c.status==='IN'?'#dcfce7':'#fee2e2'};color:${c.status==='IN'?'#166534':'#991b1b'}">${c.status}</span></td><td><div style="display:flex;gap:4px;"><button class="btn btn-secondary btn-sm" onclick="editCargo('${c.id}')">✎</button><button class="btn btn-sm" style="background:#fee2e2;color:#b91c1c" onclick="deleteCargo('${c.id}')">✕</button></div></td></tr>`).join('');
}

function renderManifests() {
    const table = document.getElementById('manifests-table-body');
    if(!table) return;
    table.innerHTML = manifests.map(m => `<tr><td>${formatDate(m.date)}</td><td><strong>${m.operator}</strong><br><small>${m.flight}</small></td><td>${m.code}</td><td>${cargo.filter(c=>c.manifestId===m.id).length}/100</td><td><div style="display:flex;gap:4px;"><button class="btn btn-secondary btn-sm" onclick="editManifest('${m.id}')">✎</button><button class="btn btn-sm" style="background:#fee2e2;color:#b91c1c" onclick="deleteManifest('${m.id}')">✕</button><button class="btn btn-secondary btn-sm" onclick="viewManifestDetails('${m.id}')">👁</button></div></td></tr>`).join('');
}

function renderDashboard() {
    if(document.getElementById('stat-total-cargo')) document.getElementById('stat-total-cargo').textContent = cargo.filter(c => c.status === 'IN').length;
    if(document.getElementById('stat-total-manifests')) document.getElementById('stat-total-manifests').textContent = manifests.length;
    if(document.getElementById('stat-total-dispatched')) document.getElementById('stat-total-dispatched').textContent = cargo.filter(c => c.status === 'OUT').length;
}

function renderDispatch() {
    const table = document.getElementById('dispatch-table-body');
    if(!table) return;
    table.innerHTML = cargo.filter(c => c.status === 'OUT').map(c => `<tr><td>${formatDate(c.dispatchDate)}</td><td><strong>${c.mawb}</strong></td><td>${c.consignee}</td><td><span style="color:var(--success)">ENTREGADO</span></td></tr>`).join('');
}

function renderUsers() {
    const table = document.getElementById('users-table-body');
    if (table) table.innerHTML = users.map(u => `<tr><td><strong>${u.username}</strong></td><td>${u.role}</td><td><button class="btn btn-sm btn-outline" style="color:var(--danger)" onclick="deleteUser('${u.username}')">Eli</button></td></tr>`).join('');
}

window.deleteUser = async (u) => { if (u!=='admin') { users = users.filter(usr => usr.username !== u); await saveDataToServer(); renderUsers(); } }
window.dispatchCargo = async (id) => { const c = cargo.find(i => i.id === id); if (c) { c.status = 'OUT'; c.dispatchDate = new Date().toISOString(); await saveDataToServer(); updateView(); } }
window.viewManifestDetails = (id) => {
    const m = manifests.find(man => man.id === id);
    if (m) {
        document.getElementById('details-manifest-code').textContent = `${m.operator} - ${m.code}`;
        document.getElementById('details-table-body').innerHTML = cargo.filter(c => c.manifestId === id).map(c => `<tr><td>${c.mawb}</td><td>${c.pieces} pcs</td><td>${c.weight} kg</td><td>${c.consignee}</td><td>${c.status}</td></tr>`).join('');
        document.getElementById('modal-details').classList.add('active');
    }
}
function updateManifestOptions() { const select = document.getElementById('manifest-select'); if (select) select.innerHTML = manifests.map(m => `<option value="${m.id}">${m.operator} | ${m.code}</option>`).join(''); }
function formatDate(d) { return d ? new Date(d).toLocaleDateString('es-PY', { day: '2-digit', month: '2-digit' }) : '--/--'; }
function calculateDays(d) { const diff = Math.abs(new Date() - new Date(d)); return Math.ceil(diff / (1000 * 60 * 60 * 24)) || 1; }
function showToast(m) { const t = document.createElement('div'); t.style.cssText='position:fixed;bottom:90px;left:50%;transform:translateX(-50%);background:#2563eb;color:white;padding:10px 20px;border-radius:30px;z-index:9999;font-weight:600;'; t.innerText=m; document.body.appendChild(t); setTimeout(()=>t.remove(), 2500); }
