// ==================== 人物关系脉络系统 - 数据管理中心 ====================
// ==================== API 层 ====================
const API_BASE = 'http://127.0.0.1:8899/api';
let authToken = null;

function apiHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (authToken) h['Authorization'] = 'Bearer ' + authToken;
    return h;
}

async function api(method, path, body) {
    const url = API_BASE + path;
    const opts = { method, headers: apiHeaders() };
    if (body && (method === 'POST' || method === 'PUT')) {
        opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    const json = await res.json();
    // 后端 code=0 表示成功，非 0（如 400/401/404）表示失败
    if (json.code !== 0) throw new Error(json.message || '请求失败');
    return json;
}

async function loginAPI(username, password) {
    const url = API_BASE + '/auth/login';
    const res = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });
    const json = await res.json();
    if (json.code !== 0) throw new Error(json.message || '登录失败');
    authToken = json.data.token;
    localStorage.setItem('rm_auth_token', authToken);
    localStorage.setItem('rm_username', json.data.username);
    return json.data;
}

function logoutAPI() {
    authToken = null;
    localStorage.removeItem('rm_auth_token');
    localStorage.removeItem('rm_username');
}
authToken = localStorage.getItem('rm_auth_token') || null;

// ==================== 数据层 ====================
let categories = [];
let allApiCategories = [];
let nodes = [];
let edges = [];

// 关系管理视图状态
let edgesViewMode = 'tree';
let edgesFlatPage = 1;
let edgesRootId = null;
const EDGES_PAGE_SIZE = 20;

function buildCategories(rawCategories) {
    allApiCategories = rawCategories;
    const parents = {};
    rawCategories.filter(c => Number(c.parent_id) === 0).forEach(c => { parents[c.id] = c; });
    return rawCategories
        .filter(c => Number(c.parent_id) > 0)
        .map(c => ({
            id: Number(c.id),
            primaryName: parents[c.parent_id] ? parents[c.parent_id].name : c.name,
            secondaryName: c.name,
            color: c.color
        }));
}

async function loadDataFromAPI() {
    const [catRes, nodeRes, nodeDelRes, edgeRes] = await Promise.all([
        api('GET', '/categories'),
        api('GET', '/nodes?page_size=999'),
        api('GET', '/nodes?page_size=999&deleted=1'),
        api('GET', '/edges'),
    ]);
    categories = buildCategories(catRes.data || []);

    // 合并活跃节点和已删除节点
    const activeList = (nodeRes.data && nodeRes.data.list ? nodeRes.data.list : []);
    const deletedList = (nodeDelRes.data && nodeDelRes.data.list ? nodeDelRes.data.list : []);
    const allNodeList = [...activeList, ...deletedList];

    nodes = allNodeList.map(n => ({
        id: Number(n.id), name: n.name, categoryId: Number(n.category_id),
        title: n.title || '', company: n.company || '',
        phone: n.phone || '', email: n.email || '', wechat: n.wechat || '',
        avatar: n.avatar || '', tags: n.tags || '', importance: Number(n.importance) || 3,
        x_pos: Number(n.x_pos) || 0, y_pos: Number(n.y_pos) || 0,
        detail: n.note || '', deleted: !!Number(n.is_deleted),
        created_at: n.created_at || ''
    }));

    const edgeData = edgeRes.data;
    const edgeList = Array.isArray(edgeData) ? edgeData : (edgeData && edgeData.list ? edgeData.list : []);
    edges = (edgeList || []).map(e => ({
        id: Number(e.id), source: Number(e.source_id), target: Number(e.target_id),
        label: e.label, type: e.relation_type || 'default',
        strength: Number(e.strength) || 3, note: e.note || '',
        deleted: !!Number(e.is_deleted)
    }));
}

// ==================== 便捷函数 ====================
function getCategoryById(catId) { return categories.find(c => c.id === Number(catId)); }
function getNodeColor(node) { const cat = getCategoryById(node.categoryId); return cat ? cat.color : '#a0a0a0'; }
function getActiveNodes() { return nodes.filter(n => !n.deleted); }
function getActiveEdges() { return edges.filter(e => !e.deleted); }
function getNodeIdByName(name) { const n = nodes.find(n => n.name === name && !n.deleted); return n ? n.id : null; }
function getNodeById(id) { return nodes.find(n => n.id === Number(id)); }
function getEdgeById(id) { return edges.find(e => e.id === Number(id)); }

// 关系类型中文化
const TYPE_LABELS = { family:'家人', friend:'朋友', colleague:'同事', company_relation:'公司', social_platform:'社交', business:'业务', default:'其他' };
const TYPE_OPTS_HTML = '<option value="family">家人</option><option value="friend">朋友</option><option value="colleague">同事</option><option value="company_relation">公司</option><option value="social_platform">社交</option><option value="business">业务</option><option value="default">其他</option>';
function typeLabel(type) { return TYPE_LABELS[type] || type; }

// BFS 构建以某节点为根的层级树
function buildTreeFromRoot(rootId) {
    const activeNodes = getActiveNodes();
    const activeEdges = getActiveEdges();
    const nodeMap = {}; activeNodes.forEach(n => nodeMap[n.id] = n);
    const adj = new Map(); activeNodes.forEach(n => adj.set(n.id, []));
    activeEdges.forEach(e => {
        if (adj.has(e.source)) adj.get(e.source).push({ nodeId: e.target, edge: e, dir: 'out' });
        if (adj.has(e.target)) adj.get(e.target).push({ nodeId: e.source, edge: e, dir: 'in' });
    });
    const visited = new Set(), rows = [];
    const rootNode = nodeMap[rootId];
    if (!rootNode) return { tree: [], visitedIds: new Set() };
    rows.push({ level:0, sourceId:rootId, sourceName:rootNode.name, edgeId:null, label:'本人', targetId:null, targetName:'-', type:'', dir:null });
    visited.add(rootId);
    let queue = [rootId], level = 1;
    while (queue.length > 0) {
        const nextQ = [];
        for (const nid of queue) {
            for (const nb of (adj.get(nid)||[])) {
                if (!visited.has(nb.nodeId)) {
                    visited.add(nb.nodeId);
                    rows.push({ level, sourceId:nid, sourceName:nodeMap[nid]?.name||'', edgeId:nb.edge.id, label:nb.edge.label||'关联', targetId:nb.nodeId, targetName:nodeMap[nb.nodeId]?.name||'', type:nb.edge.type||'default', dir:nb.dir });
                    nextQ.push(nb.nodeId);
                }
            }
        }
        queue = nextQ; level++;
    }
    return { tree: rows, visitedIds: visited };
}

function buildTreeFromMe() {
    const me = getActiveNodes().find(n => n.name === '我');
    if (!me) { const first = getActiveNodes()[0]; return first ? buildTreeFromRoot(first.id) : { tree:[], visitedIds:new Set() }; }
    return buildTreeFromRoot(me.id);
}

// ==================== API 写操作 ====================
async function addNodeAPI(name, categoryId, detail, extra) {
    if (!authToken) throw new Error('请先登录');
    const body = { name, category_id: categoryId, note: detail || '' };
    if (extra) Object.assign(body, extra);
    return (await api('POST', '/nodes', body)).data;
}
async function updateNodeAPI(id, data) {
    if (!authToken) throw new Error('请先登录');
    const body = {};
    const fieldMap = { name:'name', category_id:'category_id', note:'note', detail:'note', title:'title', company:'company', phone:'phone', email:'email', wechat:'wechat', tags:'tags', importance:'importance', avatar:'avatar', x_pos:'x_pos', y_pos:'y_pos' };
    for (const [k,v] of Object.entries(data)) {
        const apiKey = fieldMap[k] || k;
        if (v !== undefined) body[apiKey] = v;
    }
    return await api('PUT', '/nodes/' + id, body);
}
async function deleteNodeAPI(id) { if (!authToken) throw new Error('请先登录'); return await api('DELETE', '/nodes/' + id); }
async function restoreNodeAPI(id) { if (!authToken) throw new Error('请先登录'); return await api('POST', '/nodes/' + id + '/restore'); }
async function forceDeleteNodeAPI(id) { if (!authToken) throw new Error('请先登录'); return await api('DELETE', '/nodes/' + id + '/force'); }
async function addEdgeAPI(sourceId, targetId, label, type, strength, note) {
    if (!authToken) throw new Error('请先登录');
    return (await api('POST', '/edges', {
        source_id: Number(sourceId), target_id: Number(targetId),
        label: label || '朋友', relation_type: type || 'friend',
        strength: strength || 3, note: note || ''
    })).data;
}
async function updateEdgeAPI(id, data) { if (!authToken) throw new Error('请先登录'); return await api('PUT', '/edges/' + id, data); }
async function deleteEdgeAPI(id) { if (!authToken) throw new Error('请先登录'); return await api('DELETE', '/edges/' + id); }
async function addCategoryAPI(name, parentId, color) {
    if (!authToken) throw new Error('请先登录');
    return (await api('POST', '/categories', { name, parent_id: parentId || 0, color })).data;
}
async function updateCategoryAPI(id, data) { if (!authToken) throw new Error('请先登录'); return await api('PUT', '/categories/' + id, data); }
async function deleteCategoryAPI(id) { if (!authToken) throw new Error('请先登录'); return await api('DELETE', '/categories/' + id); }

// ==================== 管理员 API ====================
async function getAdminsAPI() { return (await api('GET', '/admins')).data || []; }
async function createAdminAPI(data) { return (await api('POST', '/admins', data)).data; }
async function updateAdminAPI(id, data) { return await api('PUT', '/admins/' + id, data); }
async function deleteAdminAPI(id) { return await api('DELETE', '/admins/' + id); }
async function resetAdminPasswordAPI(id) { return await api('POST', '/admins/' + id + '/reset-password'); }

// ==================== 图谱渲染 ====================
let currentChart = null, currentHighlight = null, currentPrimaryFilter = null;

function buildAdj() {
    const adj = new Map();
    getActiveNodes().forEach(n => adj.set(n.id, []));
    getActiveEdges().forEach(e => {
        if (!adj.has(e.source)) adj.set(e.source, []);
        if (!adj.has(e.target)) adj.set(e.target, []);
        adj.get(e.source).push({ target: e.target, label: e.label, type: e.type });
        adj.get(e.target).push({ target: e.source, label: e.label, type: e.type });
    });
    return adj;
}

function getRelatedSet(nodeId, adj) {
    const set = new Set([nodeId]);
    (adj.get(nodeId) || []).forEach(n => set.add(n.target));
    return set;
}

function renderGraphWithHighlight(highlightNodeId, filterPrimary = null, highlightSet = null) {
    let activeNodes = getActiveNodes();
    if (filterPrimary) {
        activeNodes = activeNodes.filter(node => {
            const cat = getCategoryById(node.categoryId);
            return cat && cat.primaryName === filterPrimary;
        });
    }
    const activeEdges = getActiveEdges().filter(edge =>
        activeNodes.some(n => n.id === edge.source) && activeNodes.some(n => n.id === edge.target)
    );
    const adj = buildAdj();
    let relatedSet;
    if (highlightSet && highlightSet.size > 0) {
        relatedSet = new Set(highlightSet);
    } else if (highlightNodeId && activeNodes.some(n => n.id === highlightNodeId)) {
        relatedSet = getRelatedSet(highlightNodeId, adj);
    } else {
        relatedSet = new Set(); activeNodes.forEach(n => relatedSet.add(n.id));
    }
    const styledNodes = activeNodes.map(node => ({
        id: String(node.id), name: node.name, category: 0,
        symbolSize: 16 + (node.importance || 3) * 8,
        itemStyle: { color: relatedSet.has(node.id) ? getNodeColor(node) : '#d1d9e6', opacity: relatedSet.has(node.id) ? 1 : 0.4 },
        label: { show: true, fontSize: 10 + (node.importance || 3) * 0.5 }
    }));
    const styledLinks = activeEdges.map(edge => {
        const baseW = 0.5 + (edge.strength || 3) * 0.5;
        const lit = relatedSet.has(edge.source) && relatedSet.has(edge.target);
        return {
        source: String(edge.source), target: String(edge.target),
        label: { show: true, formatter: edge.label, fontSize: 8, color: lit ? '#2c5368' : '#cbd5e1' },
        lineStyle: { color: lit ? '#6f8faa' : '#d4dfe9', width: lit ? baseW : 0.8 }
    }});
    currentChart.setOption({
        series: [{
            type: 'graph', layout: 'force', force: { repulsion: 500, edgeLength: 130 },
            roam: true, draggable: true, data: styledNodes, links: styledLinks,
            label: { show: true, position: 'bottom' }, edgeSymbol: ['none', 'arrow'], lineStyle: { curveness: 0.2 }
        }]
    }, true);
}

function renderDetailPanel(nodeId, nodeName, nodeDetail, nodeCategoryId) {
    const node = getNodeById(nodeId);
    const adj = buildAdj();
    const neighbors = adj.get(nodeId) || [];
    const family = [], friendClassmate = [], company = [], platform = [];
    neighbors.forEach(rel => {
        const targetNode = getActiveNodes().find(n => n.id === rel.target);
        if (!targetNode) return;
        const item = { name: targetNode.name, relation: rel.label };
        if (rel.type === 'family') family.push(item);
        else if (rel.type === 'company_relation') company.push(item);
        else if (rel.type === 'social_platform') platform.push(item);
        else friendClassmate.push(item);
    });
    const cat = getCategoryById(nodeCategoryId);
    const hierarchy = cat ? cat.primaryName + ' → ' + cat.secondaryName : '未分类';

    const fields = [];
    if (node && node.title) fields.push({ icon: '💼', label: '职位', val: node.title });
    if (node && node.company) fields.push({ icon: '🏢', label: '公司', val: node.company });
    if (node && node.phone) fields.push({ icon: '📞', label: '电话', val: node.phone });
    // 邮箱和微信在详情面板中隐藏（字段保留，仅不展示）
    if (node && node.tags) fields.push({ icon: '🏷️', label: '标签', val: node.tags });
    if (node && node.importance) {
        const stars = '⭐'.repeat(node.importance) + '☆'.repeat(5 - node.importance);
        fields.push({ icon: '📊', label: '重要度', val: stars + ' (' + node.importance + '/5)' });
    }

    const infoCardHTML = fields.length ? `
        <div class="category-card">
            <div class="category-header">📋 人物信息卡</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:4px 0;">
                ${fields.map(f => `
                    <div style="display:flex;align-items:center;gap:6px;font-size:0.82rem;padding:4px 8px;background:#f8fafc;border-radius:8px;">
                        <span>${f.icon}</span>
                        <span style="color:#475569;font-size:0.7rem;">${f.label}:</span>
                        <span style="font-weight:500;">${escapeHtml(f.val)}</span>
                    </div>`).join('')}
            </div>
        </div>` : '';

    const detailHtml = nodeDetail ? '<div class="category-card"><div class="category-header">📝 备注</div><div style="font-size:0.82rem;color:#475569;">' + escapeHtml(nodeDetail) + '</div></div>' : '';

    document.getElementById('detailContent').innerHTML =
        '<div class="category-card"><div class="category-header">📌 层级归属</div><div>' + hierarchy + '</div></div>' +
        infoCardHTML + detailHtml +
        '<div class="category-card"><div class="category-header">👥 同事·朋友·同学 (' + friendClassmate.length + ')</div><div class="relation-items">' + (friendClassmate.map(f => '<span class="relation-bubble">' + f.name + ' · ' + f.relation + '</span>').join('') || '<div class="empty-placeholder">暂无</div>') + '</div></div>' +
        '<div class="category-card"><div class="category-header">🏠 家庭关系 (' + family.length + ')</div><div class="company-list">' + (family.map(f => '<div class="company-item"><span>' + escapeHtml(f.name) + '</span><span class="relation-badge">' + escapeHtml(f.relation) + '</span></div>').join('') || '<div class="empty-placeholder">暂无</div>') + '</div></div>' +
        '<div class="category-card"><div class="category-header">🏢 公司关系 (' + company.length + ')</div><div class="company-list">' + (company.map(c => '<div class="company-item"><span>' + c.name + '</span><span class="relation-badge">' + c.relation + '</span></div>').join('') || '<div class="empty-placeholder">暂无</div>') + '</div></div>' +
        '<div class="category-card"><div class="category-header">📱 平台账号 (' + platform.length + ')</div><div class="relation-items">' + (platform.map(p => '<span class="relation-bubble">' + p.name + ' · ' + p.relation + '</span>').join('') || '<div class="empty-placeholder">暂无</div>') + '</div></div>';
    document.getElementById('detailName').innerHTML = nodeName;
    document.getElementById('detailType').innerText = cat ? cat.secondaryName : '节点';
}

let _centerRetries = 0;
let _centerNodeId = null;

function focusOnNode(nodeId) {
    const node = getActiveNodes().find(n => n.id === nodeId);
    if (!node) return;
    currentHighlight = nodeId;
    renderGraphWithHighlight(nodeId, currentPrimaryFilter);
    renderDetailPanel(nodeId, node.name, node.detail, node.categoryId);

    // 居中：等 force 布局稳定后偏移所有节点
    _centerNodeId = nodeId;
    _centerRetries = 0;
    _tryCenterNode();
}

function _tryCenterNode() {
    if (_centerRetries > 10) { _centerNodeId = null; return; }
    _centerRetries++;

    try {
        var model = currentChart.getModel();
        var sm = model.getSeriesByIndex(0);
        if (!sm) { setTimeout(_tryCenterNode, 400); return; }
        var g = sm.getGraph();
        var target = g.getNodeById(String(_centerNodeId));
        if (!target) { setTimeout(_tryCenterNode, 400); return; }
        var lay = target.getLayout();
        if (!lay || lay.x == null) { setTimeout(_tryCenterNode, 400); return; }

        var cw = currentChart.getWidth();
        var ch = currentChart.getHeight();
        var ox = cw / 2 - lay.x;
        var oy = ch / 2 - lay.y;

        // 从 graph model 读取所有节点位置（比 getOption().data 可靠）
        var nodes = g.nodes || [];
        var shifted = [];
        var idSet = {};
        nodes.forEach(function (n) {
            var nl = n.getLayout();
            if (nl && nl.x != null) {
                var sid = String(n.id);
                shifted.push({ id: sid, x: nl.x + ox, y: nl.y + oy, fixed: true });
                idSet[sid] = true;
            }
        });

        // 合并原始属性（name, category, symbolSize 等）
        var opt = currentChart.getOption();
        var origList = (opt.series[0] || {}).data || [];
        var origMap = {};
        origList.forEach(function (d) {
            var key = String(d.id || d.name || '');
            if (key) origMap[key] = d;
        });

        var finalData = shifted.map(function (s) {
            var orig = origMap[s.id] || {};
            var r = {};
            for (var k in orig) r[k] = orig[k];
            r.x = s.x;
            r.y = s.y;
            r.fixed = true;
            return r;
        });

        // 补回不在 graph model 中的节点
        origList.forEach(function (d) {
            var key = String(d.id || d.name || '');
            if (key && !idSet[key]) {
                var r = {};
                for (var k in d) r[k] = d[k];
                r.fixed = true;
                finalData.push(r);
            }
        });

        currentChart.setOption({
            series: [{
                type: 'graph',
                layout: 'none',
                data: finalData,
                links: opt.series[0].links
            }]
        }, false);

        _centerNodeId = null;
    } catch (e) {
        _centerNodeId = null;
    }
}

function renderQuickFilterBar() {
    const primaryNames = [...new Set(categories.map(c => c.primaryName))];
    const container = document.getElementById('quickFilterBar');
    container.innerHTML = '<span class="filter-chip ' + (!currentPrimaryFilter ? 'active' : '') + '" data-filter="">全部</span>' +
        primaryNames.map(p => '<span class="filter-chip ' + (currentPrimaryFilter === p ? 'active' : '') + '" data-filter="' + p + '">' + p + '</span>').join('');
    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            currentPrimaryFilter = chip.dataset.filter || null;
            renderQuickFilterBar();
            if (currentHighlight) {
                const nodeExists = getActiveNodes().some(n => n.id === currentHighlight &&
                    (!currentPrimaryFilter || (getCategoryById(n.categoryId) || {}).primaryName === currentPrimaryFilter));
                if (!nodeExists) currentHighlight = null;
            }
            renderGraphWithHighlight(currentHighlight, currentPrimaryFilter);
            if (currentHighlight) {
                const node = getActiveNodes().find(n => n.id === currentHighlight);
                if (node) renderDetailPanel(currentHighlight, node.name, node.detail, node.categoryId);
            } else {
                const me = getActiveNodes().find(n => n.name === '我');
                if (me) renderDetailPanel(me.id, me.name, me.detail, me.categoryId);
            }
        });
    });
}

// ==================== 数据管理中心 ====================
let currentPanel = 'dashboard';

function getNodeEdgeCount(nodeId) {
    return getActiveEdges().filter(e => e.source === nodeId || e.target === nodeId).length;
}

// ===== 仪表盘 =====
function renderDashboard() {
    try {
        const activeNodes = getActiveNodes();
        const activeEdges = getActiveEdges();
        const deletedCount = nodes.filter(n => n.deleted).length;
        const panel = document.getElementById('panelDashboard');
        if (!panel) return;

        // 统计卡片
        let html = '<div class="stats-row">';
        html += '<div class="stat-card"><div class="stat-icon blue">👤</div><div class="stat-info"><div class="stat-num">' + activeNodes.length + '</div><div class="stat-label">活跃节点</div></div></div>';
        html += '<div class="stat-card"><div class="stat-icon green">🔗</div><div class="stat-info"><div class="stat-num">' + activeEdges.length + '</div><div class="stat-label">活跃关系</div></div></div>';
        html += '<div class="stat-card"><div class="stat-icon orange">🏷️</div><div class="stat-info"><div class="stat-num">' + categories.length + '</div><div class="stat-label">二级分类</div></div></div>';
        html += '<div class="stat-card"><div class="stat-icon red">🗑️</div><div class="stat-info"><div class="stat-num">' + deletedCount + '</div><div class="stat-label">回收站</div></div></div>';
        html += '</div>';

        // 最近添加的节点（按 created_at 倒序，fallback 到数组倒序）
        const sorted = activeNodes.slice().sort(function(a, b) {
            var ta = a.created_at ? String(a.created_at) : '';
            var tb = b.created_at ? String(b.created_at) : '';
            if (ta && tb) return tb.localeCompare(ta);
            if (ta) return -1;
            if (tb) return 1;
            return 0;
        });
        const recent = sorted.slice(0, 8);

        html += '<h3 style="margin:20px 0 12px;color:#1e293b;">🕐 最近添加的节点</h3>';
        html += '<table class="data-table"><thead><tr><th>名称</th><th>分类</th><th>重要度</th><th>关联</th><th>职位/公司</th></tr></thead><tbody>';
        if (recent.length === 0) {
            html += '<tr><td colspan="5" class="empty-placeholder">暂无节点</td></tr>';
        } else {
            for (var i = 0; i < recent.length; i++) {
                var n = recent[i];
                var cat = getCategoryById(n.categoryId);
                var stars = '';
                for (var s = 0; s < (n.importance || 3); s++) stars += '⭐';
                var info = [n.title, n.company].filter(Boolean).join(' / ') || '-';
                var catText = cat ? (escapeHtml(cat.primaryName) + ' → ' + escapeHtml(cat.secondaryName)) : '-';
                html += '<tr>';
                html += '<td><span class="clickable" onclick="focusOnNode(' + n.id + ');document.getElementById(\'dataModal\').style.display=\'none\';">' + escapeHtml(n.name) + '</span></td>';
                html += '<td>' + catText + '</td>';
                html += '<td>' + stars + '</td>';
                html += '<td>' + getNodeEdgeCount(n.id) + '</td>';
                html += '<td style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.75rem;">' + escapeHtml(info) + '</td>';
                html += '</tr>';
            }
        }
        html += '</tbody></table>';

        html += '<div class="panel-toolbar" style="margin-top:16px;">';
        html += '<button class="btn btn-primary btn-sm" onclick="switchPanel(\'nodes\')">👤 管理节点</button>';
        html += '<button class="btn btn-primary btn-sm" onclick="switchPanel(\'edges\')">🔗 管理关系</button>';
        html += '<button class="btn btn-primary btn-sm" onclick="switchPanel(\'quickAdd\')">⚡ 快速录入</button>';
        html += '</div>';

        panel.innerHTML = html;
        updateNavBadges();
    } catch(e) {
        var p = document.getElementById('panelDashboard');
        if (p) p.innerHTML = '<div style="color:red;padding:20px;">仪表盘渲染失败: ' + escapeHtml(e.message) + '</div>';
        console.error('renderDashboard error:', e);
    }
}

// ===== 节点管理 =====
let nodeSearch = '', nodeCatFilter = 0;

function renderNodesPanel() {
    let filtered = getActiveNodes();
    if (nodeSearch) filtered = filtered.filter(n => n.name.includes(nodeSearch));
    if (nodeCatFilter) filtered = filtered.filter(n => n.categoryId === nodeCatFilter);
    const catOpts = '<option value="0">全部分类</option>' + categories.map(c => '<option value="'+c.id+'">'+c.primaryName+' → '+c.secondaryName+'</option>').join('');
    const catSelOpts = categories.map(c => '<option value="'+c.id+'">'+c.primaryName+' → '+c.secondaryName+'</option>').join('');
    document.getElementById('panelNodes').innerHTML = `
        <div class="edit-panel" id="nodeEditPanel">
            <h4 style="margin-bottom:16px;">✏️ <span id="nodeEditTitle">编辑节点</span></h4>
            <div class="form-row">
                <div class="form-group"><label>名称 *</label><input type="text" id="editNodeName" /></div>
                <div class="form-group"><label>分类</label><select id="editNodeCat">${catSelOpts}</select></div>
            </div>
            <div class="form-row">
                <div class="form-group"><label>职位/头衔</label><input type="text" id="editNodeTitle" placeholder="如：CTO、设计师" /></div>
                <div class="form-group"><label>公司/组织</label><input type="text" id="editNodeCompany" placeholder="如：云创科技" /></div>
            </div>
            <div class="form-row">
                <div class="form-group"><label>电话</label><input type="text" id="editNodePhone" placeholder="手机号" /></div>
                <div class="form-group"><label>邮箱</label><input type="text" id="editNodeEmail" placeholder="email" /></div>
                <div class="form-group"><label>微信</label><input type="text" id="editNodeWechat" placeholder="微信号" /></div>
            </div>
            <div class="form-row">
                <div class="form-group"><label>标签（逗号分隔）</label><input type="text" id="editNodeTags" placeholder="如：重要,合伙人,Mentor" /></div>
                <div class="form-group"><label>重要度 (1-5)</label>
                    <select id="editNodeImportance">
                        <option value="1">⭐ 很低</option><option value="2">⭐⭐ 较低</option>
                        <option value="3" selected>⭐⭐⭐ 普通</option><option value="4">⭐⭐⭐⭐ 重要</option>
                        <option value="5">⭐⭐⭐⭐⭐ 极重要</option>
                    </select>
                </div>
            </div>
            <div class="form-group"><label>备注</label><textarea id="editNodeDetail" rows="2"></textarea></div>
            <div class="panel-toolbar">
                <button class="btn btn-primary btn-sm" id="saveNodeEditBtn">💾 保存</button>
                <button class="btn btn-sm" id="cancelNodeEditBtn">取消</button>
            </div>
        </div>
        <div class="panel-toolbar">
            <input type="text" class="search-input" id="nodeTableSearch" value="${escapeHtml(nodeSearch)}" placeholder="搜索节点..." />
            <select id="nodeTableCatFilter">${catOpts}</select>
            <button class="btn btn-danger btn-sm" id="batchDelNodesBtn">🗑 批量删除</button>
            <button class="btn btn-sm" id="refreshNodesPanelBtn">⟳ 刷新</button>
        </div>
        <table class="data-table" id="nodesDataTable">
            <thead><tr>
                <th style="width:32px;"><input type="checkbox" class="chk-all" id="nodeChkAll" /></th>
                <th>名称</th><th>分类</th><th>职位/公司</th><th>标签</th><th>重要度</th><th>关联</th><th style="width:120px;">操作</th>
            </tr></thead>
            <tbody>
                ${filtered.map(n => {
                    const cat = getCategoryById(n.categoryId);
                    const edgeCnt = getNodeEdgeCount(n.id);
                    const stars = '⭐'.repeat(n.importance||3);
                    const info = [n.title, n.company].filter(Boolean).join('/') || '-';
                    return `<tr>
                        <td><input type="checkbox" class="node-chk" data-id="${n.id}" /></td>
                        <td><span class="clickable" onclick="openNodeEditor(${n.id})">${escapeHtml(n.name)}</span></td>
                        <td>${cat ? cat.primaryName+' → '+cat.secondaryName : '-'}</td>
                        <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.75rem;">${escapeHtml(info)}</td>
                        <td style="font-size:0.7rem;">${escapeHtml((n.tags||'').substring(0,30)) || '-'}</td>
                        <td>${stars}</td>
                        <td>${edgeCnt}</td>
                        <td><div class="actions">
                            <button class="btn btn-xs" onclick="openNodeEditor(${n.id})">✏️</button>
                            <button class="btn btn-xs btn-danger" onclick="quickDeleteNode(${n.id})">🗑</button>
                        </div></td>
                    </tr>`;
                }).join('') || '<tr><td colspan="8" class="empty-placeholder">暂无节点数据</td></tr>'}
            </tbody>
        </table>
        <div class="tip-small">💡 职位/公司/电话/邮箱/微信/标签/重要度 均为后端已支持的字段，编辑后刷新图谱可见效果</div>`;
    // 事件绑定
    document.getElementById('nodeTableSearch').addEventListener('input', debounce(e => { nodeSearch = e.target.value; renderNodesPanel(); }, 300));
    document.getElementById('nodeTableCatFilter').addEventListener('change', e => { nodeCatFilter = Number(e.target.value); renderNodesPanel(); });
    document.getElementById('batchDelNodesBtn').onclick = batchDeleteNodes;
    document.getElementById('refreshNodesPanelBtn').onclick = () => refreshDataPanel('nodes');
    document.getElementById('nodeChkAll').onchange = function() {
        document.querySelectorAll('.node-chk').forEach(cb => cb.checked = this.checked);
    };
    document.getElementById('saveNodeEditBtn').onclick = saveNodeEdit;
    document.getElementById('cancelNodeEditBtn').onclick = closeNodeEditor;
    if (nodeCatFilter) document.getElementById('nodeTableCatFilter').value = nodeCatFilter;
}

let currentEditNodeId = null;

function openNodeEditor(nodeId) {
    const node = getNodeById(nodeId);
    if (!node) return;
    currentEditNodeId = nodeId;
    document.getElementById('nodeEditTitle').textContent = '编辑: ' + node.name;
    document.getElementById('editNodeName').value = node.name;
    document.getElementById('editNodeCat').value = node.categoryId;
    document.getElementById('editNodeTitle').value = node.title || '';
    document.getElementById('editNodeCompany').value = node.company || '';
    document.getElementById('editNodePhone').value = node.phone || '';
    document.getElementById('editNodeEmail').value = node.email || '';
    document.getElementById('editNodeWechat').value = node.wechat || '';
    document.getElementById('editNodeTags').value = node.tags || '';
    document.getElementById('editNodeImportance').value = node.importance || 3;
    document.getElementById('editNodeDetail').value = node.detail || '';
    document.getElementById('nodeEditPanel').classList.add('active');
    document.getElementById('nodeEditPanel').scrollIntoView({ behavior: 'smooth' });
}

function closeNodeEditor() { document.getElementById('nodeEditPanel').classList.remove('active'); currentEditNodeId = null; }

async function saveNodeEdit() {
    const name = document.getElementById('editNodeName').value.trim();
    if (!name) { showToast('名称不能为空', 'warn'); return; }
    const data = {
        name,
        category_id: Number(document.getElementById('editNodeCat').value),
        title: document.getElementById('editNodeTitle').value.trim(),
        company: document.getElementById('editNodeCompany').value.trim(),
        phone: document.getElementById('editNodePhone').value.trim(),
        email: document.getElementById('editNodeEmail').value.trim(),
        wechat: document.getElementById('editNodeWechat').value.trim(),
        tags: document.getElementById('editNodeTags').value.trim(),
        importance: Number(document.getElementById('editNodeImportance').value),
        note: document.getElementById('editNodeDetail').value
    };
    try {
        await withAuth(() => updateNodeAPI(currentEditNodeId, data));
        closeNodeEditor();
        await refreshDataPanel('nodes');
    } catch(e) { showToast('保存失败: '+e.message, 'error'); }
}

async function quickDeleteNode(nodeId) {
    if (!confirm('将此节点移入回收站？')) return;
    try { await withAuth(() => deleteNodeAPI(nodeId)); await refreshDataPanel('nodes'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

async function batchDeleteNodes() {
    const checked = [...document.querySelectorAll('.node-chk:checked')].map(cb => Number(cb.dataset.id));
    if (!checked.length) return;
    if (!confirm(`确认将 ${checked.length} 个节点移入回收站？`)) return;
    try { for (const id of checked) await withAuth(() => deleteNodeAPI(id)); await refreshDataPanel('nodes'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 关系管理 =====
function getTreeRoot() {
    if (edgesRootId) {
        const n = getNodeById(edgesRootId);
        if (n && !n.deleted) return n;
    }
    const me = getActiveNodes().find(n => n.name === '我');
    if (me) { edgesRootId = me.id; return me; }
    const first = getActiveNodes()[0];
    if (first) { edgesRootId = first.id; return first; }
    return null;
}

function renderEdgesPanel() {
    const root = getTreeRoot();
    const { tree: treeRows } = root ? buildTreeFromRoot(root.id) : { tree: [] };
    const activeEdges = getActiveEdges();
    const flatTotal = activeEdges.length;
    const flatPages = Math.ceil(flatTotal / EDGES_PAGE_SIZE);
    if (edgesFlatPage > flatPages) edgesFlatPage = Math.max(1, flatPages);
    const flatStart = (edgesFlatPage - 1) * EDGES_PAGE_SIZE;
    const flatRows = activeEdges.slice(flatStart, flatStart + EDGES_PAGE_SIZE);
    const activeNodes = getActiveNodes();

    function edgeRowHTML(e, idx) {
        const src = getNodeById(e.source), tgt = getNodeById(e.target);
        const typeOpts = TYPE_OPTS_HTML.replace(`value="${e.type}"`,`value="${e.type}" selected`);
        return `<tr>
            <td style="color:#94a3b8;">${flatStart+idx+1}</td>
            <td><span class="clickable" onclick="focusOnNode(${e.source});document.getElementById('dataModal').style.display='none';">${src?escapeHtml(src.name):e.source}</span></td>
            <td><input class="inline-edit" value="${escapeHtml(e.label)}" data-id="${e.id}" data-field="label" /></td>
            <td><span class="clickable" onclick="focusOnNode(${e.target});document.getElementById('dataModal').style.display='none';">${tgt?escapeHtml(tgt.name):e.target}</span></td>
            <td><select class="inline-select" data-id="${e.id}" data-field="type">${typeOpts}</select></td>
            <td style="font-size:0.7rem;">${'⭐'.repeat(e.strength||3)}</td>
            <td style="max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.7rem;color:#94a3b8;">${escapeHtml((e.note||'').substring(0,20))}</td>
            <td><div class="actions"><button class="btn btn-xs" onclick="editEdgeForm(${e.id})">✏️</button><button class="btn btn-xs btn-danger" onclick="quickDeleteEdge(${e.id})">🗑</button></div></td>
        </tr>`;
    }

    function treeRowHTML(row, idx) {
        const indent = row.level > 0 ? '<span style="color:#cbd5e1;margin-left:'+(row.level-1)*20+'px;">' + '└─ '.repeat(Math.min(row.level,1)) + (row.level>1?'├─ '.repeat(row.level-2)+'': '') + '</span>' : '';
        const lvlBadge = row.level === 0 ? '' : `<span style="background:#e2e8f0;color:#64748b;padding:1px 6px;border-radius:10px;font-size:0.65rem;">L${row.level}</span>`;
        const hasTgt = row.targetId !== null;
        const bg = row.level === 0 ? 'background:#eff6ff;font-weight:600;' : (row.level%2===0?'background:#fafbfc;':'');
        return `<tr style="${bg}">
            <td style="color:#94a3b8;">${idx}</td>
            <td>${lvlBadge}</td>
            <td>${indent}<span class="clickable" onclick="focusOnNode(${row.sourceId});document.getElementById('dataModal').style.display='none';">${escapeHtml(row.sourceName)}</span></td>
            <td style="color:#3b82f6;font-weight:500;">${escapeHtml(row.label)}</td>
            <td>${hasTgt?`<span class="clickable" onclick="focusOnNode(${row.targetId});document.getElementById('dataModal').style.display='none';">${escapeHtml(row.targetName)}</span>`:'-'}</td>
            <td>${hasTgt?typeLabel(row.type):'-'}</td>
            <td>-</td>
            <td>-</td>
            <td><div class="actions">${hasTgt?`<button class="btn btn-xs" onclick="editEdgeForm(${row.edgeId})">✏️</button><button class="btn btn-xs btn-danger" onclick="quickDeleteEdge(${row.edgeId})">🗑</button>`:''}</div></td>
        </tr>`;
    }

    let pagHTML = '';
    if (edgesViewMode === 'flat' && flatPages > 1) {
        let btns = '';
        for (let p=Math.max(1,edgesFlatPage-3); p<=Math.min(flatPages,edgesFlatPage+3); p++) {
            btns += `<button class="btn btn-xs ${p===edgesFlatPage?'btn-primary':''}" onclick="edgesFlatPage=${p};renderEdgesPanel();">${p}</button>`;
        }
        pagHTML = `<div style="display:flex;gap:4px;align-items:center;margin-top:12px;flex-wrap:wrap;">
            <button class="btn btn-xs" onclick="edgesFlatPage=1;renderEdgesPanel();" ${edgesFlatPage===1?'disabled':''}>«</button>
            ${btns}
            <button class="btn btn-xs" onclick="edgesFlatPage=${flatPages};renderEdgesPanel();" ${edgesFlatPage===flatPages?'disabled':''}>»</button>
            <span style="font-size:0.75rem;color:#64748b;margin-left:8px;">共 ${flatTotal} 条</span>
        </div>`;
    }

    const nodeOpts = activeNodes.map(n => `<option value="${n.id}">${escapeHtml(n.name)}</option>`).join('');
    const me = activeNodes.find(n => n.name==='我');

    document.getElementById('panelEdges').innerHTML = `
        <div class="panel-toolbar">
            <button class="btn btn-sm ${edgesViewMode==='tree'?'btn-primary':''}" onclick="edgesViewMode='tree';renderEdgesPanel();">🌲 树形视图</button>
            <button class="btn btn-sm ${edgesViewMode==='flat'?'btn-primary':''}" onclick="edgesFlatPage=1;edgesViewMode='flat';renderEdgesPanel();">📋 平铺视图</button>
            <select id="edgeTreeRoot" style="padding:4px 10px;border-radius:20px;border:1px solid #cbd5e1;font-size:0.75rem;${edgesViewMode!=='tree'?'display:none;':''}">
                <option value="0" ${!edgesRootId?'selected':''}>🌐 自动（以"我"为根）</option>
                ${activeNodes.map(n => `<option value="${n.id}" ${n.id===root?.id&&edgesRootId?'selected':''}>${escapeHtml(n.name)}</option>`).join('')}
            </select>
            <button class="btn btn-xs" style="${edgesViewMode!=='tree'?'display:none;':''}" onclick="edgesRootId=null;document.getElementById('edgeTreeRoot').value='0';renderEdgesPanel();">🔄 重置根</button>
            <input type="text" class="search-input" id="edgeTableSearch" placeholder="搜索..." style="width:120px;" />
            <button class="btn btn-primary btn-sm" id="addEdgeQuickBtn">+ 快速添加</button>
            <button class="btn btn-sm" id="refreshEdgesPanelBtn">⟳ 刷新</button>
            <span style="font-size:0.75rem;color:#64748b;">${edgesViewMode==='tree'?treeRows.length+' 行（'+flatTotal+' 条关系）':'共 '+flatTotal+' 条'}</span>
        </div>
        <div id="edgeQuickAddBar" style="display:none;background:#f1f5f9;border-radius:12px;padding:12px;margin-bottom:12px;">
            <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">
                <div><label style="font-size:0.7rem;display:block;">上级节点</label><select id="eqSrc" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;">${nodeOpts}</select></div>
                <div style="font-size:1.2rem;padding-top:12px;">→</div>
                <div><label style="font-size:0.7rem;display:block;">关系标签</label><input id="eqLabel" value="朋友" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;width:80px;" /></div>
                <div><label style="font-size:0.7rem;display:block;">目标节点</label><select id="eqTgt" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;">${nodeOpts}</select></div>
                <div><label style="font-size:0.7rem;display:block;">类型</label><select id="eqType" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;">${TYPE_OPTS_HTML}</select></div>
                <div><label style="font-size:0.7rem;display:block;">强度(1-5)</label><select id="eqStrength" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;"><option value="1">1</option><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="5">5</option></select></div>
                <button class="btn btn-primary btn-sm" id="eqSaveBtn">✓ 添加</button>
                <button class="btn btn-sm" id="eqCancelBtn">✕ 取消</button>
            </div>
            <div class="tip-small">强度影响图谱线条粗细</div>
        </div>
        <table class="data-table" id="edgesDataTable">
            <thead><tr>
                <th style="width:40px;">序号</th>
                <th style="width:50px;">层级</th>
                <th>来源</th><th>关系</th><th>目标</th>
                <th style="width:60px;">类型</th>
                <th style="width:45px;">强度</th>
                <th style="width:70px;">备注</th>
                <th style="width:80px;">操作</th>
            </tr></thead>
            <tbody>
                ${edgesViewMode==='tree'
                    ? treeRows.map((r,i) => treeRowHTML(r,i+1)).join('')
                    : (flatRows.map((e,i) => edgeRowHTML(e,i)).join('') || '<tr><td colspan="9" class="empty-placeholder">暂无关系</td></tr>')}
            </tbody>
        </table>
        ${pagHTML}`;

    const rootSel = document.getElementById('edgeTreeRoot');
    if (rootSel) {
        rootSel.addEventListener('change', function() {
            const val = Number(this.value);
            edgesRootId = val > 0 ? val : null;
            renderEdgesPanel();
        });
    }

    document.getElementById('edgeTableSearch').addEventListener('input', debounce(e => {
        const kw = e.target.value.toLowerCase();
        document.querySelectorAll('#edgesDataTable tbody tr').forEach(tr => {
            tr.style.display = kw ? (tr.textContent.toLowerCase().includes(kw)?'':'none') : '';
        });
    }, 200));
    document.getElementById('addEdgeQuickBtn').onclick = () => {
        const bar = document.getElementById('edgeQuickAddBar');
        bar.style.display = bar.style.display==='none'?'block':'none';
    };
    document.getElementById('eqCancelBtn').onclick = () => document.getElementById('edgeQuickAddBar').style.display='none';
    let initTgt = activeNodes.find(n => n.id !== (me?me.id:0));
    if (initTgt) {
        document.getElementById('eqTgt').value = initTgt.id;
        document.getElementById('eqType').value = 'friend';
    }
    document.getElementById('eqSaveBtn').onclick = async () => {
        const src = Number(document.getElementById('eqSrc').value);
        const tgt = Number(document.getElementById('eqTgt').value);
        if (src === tgt) { showToast('不能与自己建立关系', 'warn'); return; }
        try {
            await withAuth(() => addEdgeAPI(src, tgt,
                document.getElementById('eqLabel').value,
                document.getElementById('eqType').value,
                Number(document.getElementById('eqStrength').value),
                ''));
            document.getElementById('edgeQuickAddBar').style.display = 'none';
            await refreshDataPanel('edges');
        } catch(e) { showToast('操作失败: '+e.message, 'error'); }
    };
    document.getElementById('refreshEdgesPanelBtn').onclick = () => refreshDataPanel('edges');

    document.querySelectorAll('#panelEdges .inline-edit').forEach(inp => {
        inp.addEventListener('change', async () => {
            try { await withAuth(() => updateEdgeAPI(Number(inp.dataset.id), { [inp.dataset.field]: inp.value })); await refreshDataPanel('edges'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
        });
    });
    document.querySelectorAll('#panelEdges .inline-select').forEach(sel => {
        sel.addEventListener('change', async () => {
            try { await withAuth(() => updateEdgeAPI(Number(sel.dataset.id), { relation_type: sel.value })); await refreshDataPanel('edges'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
        });
    });
}

function editEdgeForm(edgeId) {
    const e = getEdgeById(edgeId);
    if (!e) return;
    const src = getNodeById(e.source), tgt = getNodeById(e.target);
    const info = `编辑关系: ${src?src.name:e.source} → ${tgt?tgt.name:e.target}`;
    const label = prompt(info + '\n\n关系标签', e.label);
    if (label === null) return;
    const strength = prompt('关系强度 (1-5)', e.strength || 3);
    const note = prompt('关系备注（可选）', e.note || '');
    withAuth(() => updateEdgeAPI(edgeId, {
        label: label || e.label,
        strength: strength ? parseInt(strength) : (e.strength||3),
        note: note !== null ? note : (e.note||'')
    })).then(() => refreshDataPanel('edges')).catch(err => showToast('编辑失败: '+err.message, 'error'));
}

async function quickDeleteEdge(edgeId) {
    if (!confirm('删除此关系？')) return;
    try { await withAuth(() => deleteEdgeAPI(edgeId)); await refreshDataPanel('edges'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 分类管理 =====
function renderCategoriesPanel() {
    const parents = allApiCategories.filter(c => Number(c.parent_id) === 0);
    let html = `<div class="panel-toolbar">
        <button class="btn btn-primary btn-sm" id="addPrimaryCatBtn">+ 添加一级分类</button>
        <button class="btn btn-primary btn-sm" id="addSecondaryCatBtn">+ 添加二级分类</button>
        <button class="btn btn-sm" id="refreshCatsPanelBtn">⟳ 刷新</button>
    </div>
    <div id="catAddForm" style="display:none;background:#eff6ff;border-radius:14px;padding:16px;margin-bottom:16px;border:1px solid #93c5fd;">
        <h4 id="catFormTitle" style="margin-bottom:12px;">添加分类</h4>
        <div class="form-row">
            <div class="form-group"><label>分类名称 *</label><input type="text" id="catFormName" style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;width:100%;" /></div>
            <div class="form-group" id="catFormParentGroup">
                <label>父级分类</label>
                <select id="catFormParent" style="padding:8px;border-radius:8px;border:1px solid #cbd5e1;width:100%;">
                    <option value="0">无（一级分类）</option>
                    ${parents.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')}
                </select>
            </div>
            <div class="form-group"><label>颜色</label><input type="color" id="catFormColor" value="#409EFF" style="width:60px;height:38px;border-radius:8px;border:1px solid #cbd5e1;" /></div>
        </div>
        <div class="panel-toolbar">
            <button class="btn btn-primary btn-sm" id="catFormSaveBtn">💾 保存</button>
            <button class="btn btn-sm" id="catFormCancelBtn">取消</button>
        </div>
    </div>
    <div class="tree-list">`;
    parents.forEach(p => {
        const children = allApiCategories.filter(c => Number(c.parent_id) === p.id);
        html += `<div class="tree-parent open">
            <div class="tree-parent-header" onclick="this.parentElement.classList.toggle('open')">
                <span class="tree-arrow">▶</span>
                <span class="color-dot" style="background:${p.color||'#94a3b8'};"></span>
                <span>${escapeHtml(p.name)}</span>
                <span style="color:#94a3b8;font-size:0.7rem;margin-left:auto;">${children.length} 子类</span>
                <button class="btn btn-xs" onclick="event.stopPropagation();editCategoryForm(${p.id},'${escapeHtml(p.name)}','${p.color||'#94a3b8'}',0)">✏️</button>
                <button class="btn btn-xs btn-danger" onclick="event.stopPropagation();deleteCategoryConfirm(${p.id})">🗑</button>
            </div>
            <div class="tree-children">`;
        children.forEach(c => {
            const subNodeCnt = nodes.filter(n => n.categoryId === c.id).length;
            html += `<div class="tree-child">
                <span class="color-dot" style="background:${c.color||'#94a3b8'};"></span>
                <span>${escapeHtml(c.name)}</span>
                <span style="color:#94a3b8;font-size:0.7rem;margin-left:auto;">${subNodeCnt} 节点</span>
                <button class="btn btn-xs" onclick="editCategoryForm(${c.id},'${escapeHtml(c.name)}','${c.color||'#94a3b8'}',${p.id})">✏️</button>
                <button class="btn btn-xs btn-danger" onclick="deleteCategoryConfirm(${c.id})">🗑</button>
            </div>`;
        });
        html += '</div></div>';
    });
    html += '</div>';
    document.getElementById('panelCategories').innerHTML = html;

    document.getElementById('addPrimaryCatBtn').onclick = () => showCatForm(false);
    document.getElementById('addSecondaryCatBtn').onclick = () => showCatForm(true);
    document.getElementById('refreshCatsPanelBtn').onclick = () => refreshDataPanel('categories');
    document.getElementById('catFormSaveBtn').onclick = saveCatForm;
    document.getElementById('catFormCancelBtn').onclick = hideCatForm;
}

let catFormMode = { editing: false, id: 0, isSecondary: false };

function showCatForm(isSecondary) {
    catFormMode = { editing: false, id: 0, isSecondary };
    document.getElementById('catFormTitle').textContent = isSecondary ? '添加二级分类' : '添加一级分类';
    document.getElementById('catFormName').value = '';
    document.getElementById('catFormParent').value = '0';
    document.getElementById('catFormColor').value = randomColor();
    document.getElementById('catFormParentGroup').style.display = isSecondary ? '' : 'none';
    document.getElementById('catAddForm').style.display = 'block';
    document.getElementById('catAddForm').scrollIntoView({ behavior: 'smooth' });
}

function hideCatForm() { document.getElementById('catAddForm').style.display = 'none'; }

async function saveCatForm() {
    const name = document.getElementById('catFormName').value.trim();
    if (!name) { showToast('分类名称不能为空', 'warn'); return; }
    const parentId = catFormMode.isSecondary ? Number(document.getElementById('catFormParent').value) : 0;
    const color = document.getElementById('catFormColor').value;
    try {
        if (catFormMode.editing) {
            await withAuth(() => updateCategoryAPI(catFormMode.id, { name, color }));
        } else {
            await withAuth(() => addCategoryAPI(name, parentId, color));
        }
        hideCatForm();
        await refreshDataPanel('categories');
    } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

function editCategoryForm(id, name, color, parentId) {
    catFormMode = { editing: true, id, isSecondary: parentId > 0 };
    document.getElementById('catFormTitle').textContent = '编辑分类: ' + name;
    document.getElementById('catFormName').value = name;
    document.getElementById('catFormParent').value = parentId || '0';
    document.getElementById('catFormParentGroup').style.display = parentId > 0 ? '' : 'none';
    document.getElementById('catFormColor').value = color;
    document.getElementById('catAddForm').style.display = 'block';
    document.getElementById('catAddForm').scrollIntoView({ behavior: 'smooth' });
}

async function deleteCategoryConfirm(id) {
    if (nodes.some(n => n.categoryId === id && !n.deleted)) { showToast('该分类下有节点，无法删除', 'warn'); return; }
    if (allApiCategories.some(c => Number(c.parent_id) === id)) { showToast('该分类下有子分类，无法删除', 'warn'); return; }
    if (!confirm('确认删除此分类？')) return;
    try { await withAuth(() => deleteCategoryAPI(id)); await refreshDataPanel('categories'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 快速录入 =====
let quickRels = [];
let qaParentId = null;

function renderQuickAddPanel() {
    const catOpts = categories.map(c => '<option value="'+c.id+'">'+c.primaryName+' → '+c.secondaryName+'</option>').join('');
    const activeNodes = getActiveNodes();
    const me = activeNodes.find(n => n.name === '我');
    if (!qaParentId && me) qaParentId = me.id;
    const parentOpts = activeNodes.map(n => '<option value="'+n.id+'"'+(n.id===qaParentId?' selected':'')+'>'+escapeHtml(n.name)+'</option>').join('');
    document.getElementById('panelQuickAdd').innerHTML = `
        <div style="background:linear-gradient(135deg,#eff6ff,#f0fdf4);border-radius:16px;padding:16px 20px;margin-bottom:16px;border:1px solid #bfdbfe;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
                <span style="font-size:1rem;">📌</span>
                <span style="font-weight:600;color:#1e40af;">关联上级节点</span>
                <span style="font-size:0.7rem;color:#64748b;">（新节点将与选中的上级建立关系）</span>
            </div>
            <select id="qaParentNode" style="width:100%;padding:10px;border-radius:10px;border:1px solid #93c5fd;font-size:0.9rem;background:white;">${parentOpts}</select>
        </div>
        <div class="quick-add-layout">
            <div class="quick-add-left">
                <h4 style="margin-bottom:12px;">📝 新节点信息</h4>
                <div class="form-group"><label>节点名称 *</label><input type="text" id="qaNodeName" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:0.9rem;" placeholder="输入姓名或名称" /></div>
                <div class="form-group"><label>所属分类</label><select id="qaNodeCat" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:0.9rem;">${catOpts}</select></div>
                <div class="form-row">
                    <div class="form-group"><label>职位</label><input type="text" id="qaNodeTitle" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:0.85rem;" placeholder="如：CTO" /></div>
                    <div class="form-group"><label>公司</label><input type="text" id="qaNodeCompany" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:0.85rem;" placeholder="如：云创科技" /></div>
                </div>
                <div class="form-group"><label>节点详情</label><textarea id="qaNodeDetail" rows="2" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;font-size:0.85rem;" placeholder="可选备注信息"></textarea></div>
            </div>
            <div class="quick-add-right">
                <h4 style="margin-bottom:12px;">🔗 自动生成关系</h4>
                <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px;">
                    <div class="form-group"><label>关系标签</label><input type="text" id="qaRelLabel" value="朋友" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.85rem;" /></div>
                    <div class="form-group"><label>关系类型 <span style="font-size:0.7rem;color:#64748b;">（自动取二级分类，可手动修改）</span></label>
                        <input type="text" id="qaRelType" value="" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.85rem;" placeholder="自动取分类名" />
                    </div>
                    <div class="form-group"><label>方向</label>
                        <select id="qaRelDir" style="width:100%;padding:8px;border-radius:8px;border:1px solid #cbd5e1;font-size:0.85rem;">
                            <option value="parent2new">上级 → 新节点（默认）</option>
                            <option value="new2parent">新节点 → 上级</option>
                        </select>
                    </div>
                    <div class="tip-small" style="margin-top:6px;">
                        上级 <span id="qaPreviewSrc">-</span> 
                        <span style="color:#3b82f6;font-weight:500;" id="qaPreviewRel">关联</span> 
                        <span id="qaPreviewTgt">新节点</span>
                    </div>
                </div>
                <div style="margin-top:12px;">
                    <h4 style="margin-bottom:8px;">🔗 额外关联 <button class="btn btn-xs" id="qaAddRelBtn">+ 添加下级</button></h4>
                    <div id="qaRelContainer"></div>
                </div>
            </div>
        </div>
        <div class="panel-toolbar" style="margin-top:16px;">
            <button class="btn btn-primary" id="qaSubmitBtn" style="padding:10px 30px;">✅ 一步创建（节点 + 关系）</button>
            <button class="btn" id="qaClearBtn">🗑 清空</button>
        </div>`;

    // 分类变更时自动填充关系类型为二级分类名
    document.getElementById('qaNodeCat').addEventListener('change', function() {
        const catId = Number(this.value);
        const cat = categories.find(c => c.id === catId);
        if (cat) {
            document.getElementById('qaRelType').value = cat.secondaryName;
        }
        updateQAPreview();
    });

    // 初始化填充
    (function initRelType() {
        const initCat = Number(document.getElementById('qaNodeCat').value);
        if (initCat) {
            const cat = categories.find(c => c.id === initCat);
            if (cat) document.getElementById('qaRelType').value = cat.secondaryName;
        }
    })();

    function updateQAPreview() {
        const parentId = Number(document.getElementById('qaParentNode').value);
        const parentNode = getNodeById(parentId);
        const dir = document.getElementById('qaRelDir').value;
        const label = document.getElementById('qaRelLabel').value;
        document.getElementById('qaPreviewSrc').textContent = parentNode ? parentNode.name : '上级';
        document.getElementById('qaPreviewRel').textContent = label;
        document.getElementById('qaPreviewTgt').textContent = document.getElementById('qaNodeName').value || '新节点';
    }
    document.getElementById('qaRelLabel').addEventListener('input', updateQAPreview);
    document.getElementById('qaRelType').addEventListener('input', updateQAPreview);
    document.getElementById('qaRelDir').addEventListener('change', updateQAPreview);
    document.getElementById('qaNodeName').addEventListener('input', updateQAPreview);
    document.getElementById('qaParentNode').addEventListener('change', updateQAPreview);
    updateQAPreview();

    document.getElementById('qaAddRelBtn').onclick = () => {
        quickRels.push({ targetId: 0, label: '朋友', type: 'friend' });
        renderQuickRels();
    };
    document.getElementById('qaSubmitBtn').onclick = quickSubmit;
    document.getElementById('qaClearBtn').onclick = () => { quickRels = []; document.getElementById('qaNodeName').value = ''; document.getElementById('qaNodeDetail').value = ''; document.getElementById('qaNodeTitle').value = ''; document.getElementById('qaNodeCompany').value = ''; renderQuickRels(); };
    renderQuickRels();
}

function renderQuickRels() {
    const nodeOpts = getActiveNodes().map(n => '<option value="'+n.id+'">'+escapeHtml(n.name)+'</option>').join('');
    const c = document.getElementById('qaRelContainer');
    if (!c) return;
    c.innerHTML = quickRels.map((rel, i) => `
        <div class="rel-row">
            <select class="qr-target" data-i="${i}" style="flex:1;padding:6px;border-radius:8px;border:1px solid #cbd5e1;">${'<option value="0">选择目标节点</option>'+nodeOpts}</select>
            <input class="qr-label" data-i="${i}" value="${escapeHtml(rel.label)}" placeholder="标签" style="width:80px;padding:6px;border-radius:8px;border:1px solid #cbd5e1;" />
            <select class="qr-type" data-i="${i}" style="padding:6px;border-radius:8px;border:1px solid #cbd5e1;">${TYPE_OPTS_HTML}</select>
            <select class="qr-strength" data-i="${i}" style="width:50px;padding:6px;border-radius:8px;border:1px solid #cbd5e1;"><option value="1">1</option><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="5">5</option></select>
            <button class="btn btn-xs btn-danger" onclick="quickRels.splice(${i},1);renderQuickRels();">✕</button>
        </div>`).join('');
    document.querySelectorAll('.qr-target').forEach(sel => {
        const i = Number(sel.dataset.i);
        if (quickRels[i]) sel.value = quickRels[i].targetId;
        sel.addEventListener('change', () => { quickRels[i].targetId = Number(sel.value); });
    });
    document.querySelectorAll('.qr-label').forEach(inp => {
        const i = Number(inp.dataset.i);
        inp.addEventListener('change', () => { quickRels[i].label = inp.value; });
    });
    document.querySelectorAll('.qr-type').forEach(sel => {
        const i = Number(sel.dataset.i);
        sel.value = quickRels[i].type;
        sel.addEventListener('change', () => { quickRels[i].type = sel.value; });
    });
    document.querySelectorAll('.qr-strength').forEach(sel => {
        const i = Number(sel.dataset.i);
        if (quickRels[i]) sel.value = quickRels[i].strength || 3;
        sel.addEventListener('change', () => { quickRels[i].strength = Number(sel.value); });
    });
}

async function quickSubmit() {
    const name = document.getElementById('qaNodeName').value.trim();
    if (!name) { showToast('请填写节点名称', 'warn'); return; }
    const catId = Number(document.getElementById('qaNodeCat').value) || (categories[0]?.id || 0);
    const detail = document.getElementById('qaNodeDetail').value;
    const title = document.getElementById('qaNodeTitle').value.trim();
    const company = document.getElementById('qaNodeCompany').value.trim();
    const parentId = Number(document.getElementById('qaParentNode').value);
    const relLabel = document.getElementById('qaRelLabel').value || '朋友';
    const relType = document.getElementById('qaRelType').value || 'friend';
    const relDir = document.getElementById('qaRelDir').value;
    try {
        const newNode = await withAuth(() => addNodeAPI(name, catId, detail, { title, company }));
        if (parentId) {
            const src = relDir === 'parent2new' ? parentId : newNode.id;
            const tgt = relDir === 'parent2new' ? newNode.id : parentId;
            await withAuth(() => addEdgeAPI(src, tgt, relLabel, relType));
        }
        for (const rel of quickRels) {
            if (rel.targetId) await withAuth(() => addEdgeAPI(newNode.id, rel.targetId, rel.label, rel.type, rel.strength || 3));
        }
        qaParentId = parentId;
        quickRels = [];
        document.getElementById('qaNodeName').value = '';
        document.getElementById('qaNodeDetail').value = '';
        document.getElementById('qaNodeTitle').value = '';
        document.getElementById('qaNodeCompany').value = '';
        renderQuickRels();
        await refreshDataPanel('quickAdd');
        showToast('✅ 创建成功！节点已关联到上级。', 'success');
    } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 关系探索 =====
function renderPathExplorerPanel() {
    const activeNodes = getActiveNodes();
    const opts = activeNodes.map(n => '<option value="'+n.id+'">'+escapeHtml(n.name)+'</option>').join('');
    document.getElementById('panelPathExplorer').innerHTML = `
        <h3>🔍 多层级关系链探索</h3>
        <div style="display:flex;gap:12px;margin:16px 0;flex-wrap:wrap;align-items:center;">
            <select id="pathStart" style="flex:1;padding:10px;border-radius:10px;border:1px solid #cbd5e1;">${opts}</select>
            <span style="font-weight:bold;color:#3b82f6;">→</span>
            <select id="pathEnd" style="flex:1;padding:10px;border-radius:10px;border:1px solid #cbd5e1;">${opts}</select>
            <button class="btn btn-primary" id="findPathBtn">查询路径</button>
        </div>
        <div id="pathResults"></div>`;
    document.getElementById('findPathBtn').onclick = () => {
        const s = Number(document.getElementById('pathStart').value);
        const e = Number(document.getElementById('pathEnd').value);
        if (!s || !e || s === e) { showToast('请选择不同的起止节点', 'warn'); return; }
        const paths = findAllPaths(s, e, 5);
        const c = document.getElementById('pathResults');
        if (!paths.length) { c.innerHTML = '<div class="empty-placeholder">未找到路径</div>'; return; }
        c.innerHTML = `<div><strong>找到 ${paths.length} 条路径（深度≤5）</strong></div>` +
            paths.map(p => {
                let str = '';
                for (let i=0;i<p.nodes.length;i++) {
                    const n = getActiveNodes().find(x => x.id === p.nodes[i]);
                    str += `<span class="path-step">${n?n.name:p.nodes[i]}</span>`;
                    if (i < p.edges.length) str += `<span style="margin:0 4px;">→[${escapeHtml(p.edges[i].label)}]→</span>`;
                }
                return `<div class="path-item">${str}</div>`;
            }).join('');
    };
}

function findAllPaths(startId, endId, maxDepth = 5) {
    const adj = new Map();
    getActiveNodes().forEach(n => adj.set(n.id, []));
    getActiveEdges().forEach(e => {
        if (!adj.has(e.source)) adj.set(e.source, []);
        if (!adj.has(e.target)) adj.set(e.target, []);
        adj.get(e.source).push({ target: e.target, label: e.label, type: e.type });
        adj.get(e.target).push({ target: e.source, label: e.label, type: e.type });
    });
    const paths = [];
    function dfs(cur, end, visited, pathNodes, pathEdges) {
        if (pathNodes.length > maxDepth) return;
        if (cur === end) { paths.push({ nodes: [...pathNodes], edges: [...pathEdges] }); return; }
        for (const nb of (adj.get(cur)||[])) {
            if (!visited.has(nb.target)) {
                visited.add(nb.target); pathNodes.push(nb.target); pathEdges.push({ source: cur, target: nb.target, label: nb.label, type: nb.type });
                dfs(nb.target, end, visited, pathNodes, pathEdges);
                pathNodes.pop(); pathEdges.pop(); visited.delete(nb.target);
            }
        }
    }
    dfs(startId, endId, new Set([startId]), [startId], []);
    return paths;
}

// ===== 导入导出 =====
function renderImportExportPanel() {
    document.getElementById('panelImportExport').innerHTML = `
        <h3 style="margin-bottom:12px;">📤 导出数据</h3>
        <p style="font-size:0.8rem;color:#64748b;margin-bottom:8px;">导出包含节点全部字段（名称/职位/公司/电话/邮箱/微信/标签/重要度等）+ 关系全部字段（标签/类型/强度/备注）</p>
        <button class="btn btn-primary" id="exportNowBtn">📥 导出 JSON 文件</button>
        <hr />
        <h3 style="margin-bottom:12px;">📥 导入数据</h3>
        <p style="font-size:0.8rem;color:#64748b;margin-bottom:8px;">⚠️ 导入将清空现有数据。支持 v1.0+ 格式（含完整字段）</p>
        <textarea id="jsonImportArea" rows="6" placeholder="粘贴 JSON 数据..." style="width:100%;padding:12px;border-radius:12px;border:1px solid #cbd5e1;font-size:0.8rem;font-family:monospace;"></textarea>
        <button class="btn btn-primary" id="importNowBtn" style="margin-top:8px;">📤 导入并替换</button>
        <hr />
        <h3 style="margin-bottom:12px;">📋 批量文本导入</h3>
        <p style="font-size:0.8rem;color:#64748b;">节点：每行 "名称,二级分类,详情,职位,公司,电话,标签"（后4项可选）</p>
        <textarea id="batchNodesInput" rows="3" placeholder="张三,朋友,大学同学,CTO,云创科技,138xxxx,重要" style="width:100%;padding:12px;border-radius:12px;border:1px solid #cbd5e1;font-size:0.8rem;"></textarea>
        <button class="btn" id="execBatchNodesBtn" style="margin-top:8px;">批量添加节点</button>
        <p style="font-size:0.8rem;color:#64748b;margin-top:12px;">关系：每行 "源名称,目标名称,标签,类型,强度"（强度可选，默认3）</p>
        <textarea id="batchEdgesInput" rows="3" placeholder="张三,李四,同事,colleague,4" style="width:100%;padding:12px;border-radius:12px;border:1px solid #cbd5e1;font-size:0.8rem;"></textarea>
        <button class="btn" id="execBatchEdgesBtn" style="margin-top:8px;">批量添加关系</button>`;
    document.getElementById('exportNowBtn').onclick = exportJSON;
    document.getElementById('importNowBtn').onclick = importJSON;
    document.getElementById('execBatchNodesBtn').onclick = batchAddNodes;
    document.getElementById('execBatchEdgesBtn').onclick = batchAddEdges;
}

function exportJSON() {
    const exportNodes = getActiveNodes().map(n => ({
        name: n.name, category_id: n.categoryId,
        title: n.title || '', company: n.company || '',
        phone: n.phone || '', email: n.email || '', wechat: n.wechat || '',
        tags: n.tags || '', importance: n.importance || 3,
        note: n.detail || ''
    }));
    const exportEdges = getActiveEdges().map(e => {
        const src = getNodeById(e.source), tgt = getNodeById(e.target);
        return {
            source_name: src ? src.name : '(未知)',
            target_name: tgt ? tgt.name : '(未知)',
            label: e.label, relation_type: e.type,
            strength: e.strength || 3, note: e.note || ''
        };
    });
    const data = {
        version: '1.0',
        exported_at: new Date().toISOString(),
        categories: allApiCategories.filter(c => Number(c.parent_id) === 0).map(p => ({
            name: p.name, color: p.color || '#409EFF',
            children: allApiCategories.filter(c => Number(c.parent_id) === p.id).map(c => ({
                name: c.name, color: c.color || '#409EFF'
            }))
        })),
        nodes: exportNodes,
        edges: exportEdges
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'relation_data_v1.0_' + new Date().toISOString().slice(0,10) + '.json'; a.click(); URL.revokeObjectURL(a.href);
}

async function importJSON() {
    if (!authToken) { showToast('请先登录', 'warn'); showLoginModal(); return; }
    try {
        const d = JSON.parse(document.getElementById('jsonImportArea').value);
        if (!confirm('⚠️ 此操作将清空现有数据并导入新数据，确定继续？')) return;

        const catNameToId = {};
        for (const p of (d.categories || [])) {
            const pCreated = await addCategoryAPI(p.name, 0, p.color || '#409EFF');
            for (const c of (p.children || [])) {
                const cCreated = await addCategoryAPI(c.name, pCreated.id, c.color || '#409EFF');
                catNameToId[c.name] = cCreated.id;
            }
        }

        await loadDataFromAPI();
        for (const node of (d.nodes || [])) {
            await addNodeAPI(node.name, node.category_id || categories[0]?.id || 0, node.note || node.detail || '', {
                title: node.title || '', company: node.company || '',
                phone: node.phone || '', email: node.email || '', wechat: node.wechat || '',
                tags: node.tags || '', importance: node.importance || 3
            });
        }

        const nodesAfter = (await api('GET', '/nodes?page_size=999')).data;
        const nodeList = nodesAfter && nodesAfter.list ? nodesAfter.list : [];
        for (const edge of (d.edges || [])) {
            const srcNode = nodeList.find(n => n.name === edge.source_name);
            const tgtNode = nodeList.find(n => n.name === edge.target_name);
            if (srcNode && tgtNode) {
                await addEdgeAPI(srcNode.id, tgtNode.id,
                    edge.label || edge.relation || '关联',
                    edge.relation_type || edge.type || 'default',
                    edge.strength || 3, edge.note || '');
            }
        }
        await refreshDataPanel('importExport');
        showToast('✅ 导入成功！', 'success');
    } catch(e) { showToast('导入失败: ' + e.message, 'error'); }
}

async function batchAddNodes() {
    const lines = document.getElementById('batchNodesInput').value.split('\n').filter(l => l.trim());
    try {
        for (const line of lines) {
            const parts = line.split(',').map(p=>p.trim());
            if (parts[0] && parts[1]) {
                const cat = categories.find(c => c.secondaryName === parts[1]);
                await withAuth(() => addNodeAPI(parts[0], cat ? cat.id : categories[0]?.id || 1, parts[2] || '', {
                    title: parts[3] || '', company: parts[4] || '', phone: parts[5] || '', tags: parts[6] || ''
                }));
            }
        }
        await refreshDataPanel('importExport');
        showToast('批量添加完成', 'success');
    } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

async function batchAddEdges() {
    const lines = document.getElementById('batchEdgesInput').value.split('\n').filter(l => l.trim());
    try {
        await loadDataFromAPI();
        for (const line of lines) {
            const parts = line.split(',').map(p=>p.trim());
            if (parts.length >= 2) {
                const s = getNodeIdByName(parts[0]), t = getNodeIdByName(parts[1]);
                if (s && t) await withAuth(() => addEdgeAPI(s, t, parts[2] || '关联', parts[3] || 'default', parseInt(parts[4]) || 3, ''));
            }
        }
        await refreshDataPanel('importExport');
        showToast('批量添加完成', 'success');
    } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 回收站 =====
function renderRecyclePanel() {
    const deleted = nodes.filter(n => n.deleted);
    document.getElementById('panelRecycle').innerHTML = `
        <div class="panel-toolbar">
            <button class="btn btn-primary btn-sm" id="batchRestoreBtn">✅ 批量恢复</button>
            <button class="btn btn-danger btn-sm" id="batchForceDelBtn">💀 永久删除</button>
            <button class="btn btn-sm" id="refreshRecycleBtn">⟳ 刷新</button>
        </div>
        <table class="data-table">
            <thead><tr>
                <th style="width:32px;"><input type="checkbox" class="chk-all" id="recycleChkAll" /></th>
                <th>名称</th><th>分类</th><th>详情</th><th style="width:140px;">操作</th>
            </tr></thead>
            <tbody>
                ${deleted.map(n => {
                    const cat = getCategoryById(n.categoryId);
                    return `<tr>
                        <td><input type="checkbox" class="recycle-chk" data-id="${n.id}" /></td>
                        <td>${escapeHtml(n.name)}</td>
                        <td>${cat ? cat.primaryName+' → '+cat.secondaryName : '-'}</td>
                        <td>${escapeHtml((n.detail||'').substring(0,40))}</td>
                        <td><div class="actions">
                            <button class="btn btn-xs btn-primary" onclick="quickRestoreNode(${n.id})">↩ 恢复</button>
                            <button class="btn btn-xs btn-danger" onclick="quickForceDeleteNode(${n.id})">💀</button>
                        </div></td>
                    </tr>`;
                }).join('') || '<tr><td colspan="5" class="empty-placeholder">回收站为空 🎉</td></tr>'}
            </tbody>
        </table>`;
    document.getElementById('recycleChkAll').onchange = function() {
        document.querySelectorAll('.recycle-chk').forEach(cb => cb.checked = this.checked);
    };
    document.getElementById('batchRestoreBtn').onclick = batchRestoreNodes;
    document.getElementById('batchForceDelBtn').onclick = batchForceDeleteNodes;
    document.getElementById('refreshRecycleBtn').onclick = () => refreshDataPanel('recycle');
    updateNavBadges();
}

async function quickRestoreNode(id) {
    try { await withAuth(() => restoreNodeAPI(id)); await refreshDataPanel('recycle'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

async function quickForceDeleteNode(id) {
    if (!confirm('⚠️ 永久删除后无法恢复，确定？')) return;
    try { await withAuth(() => forceDeleteNodeAPI(id)); await refreshDataPanel('recycle'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

async function batchRestoreNodes() {
    const checked = [...document.querySelectorAll('.recycle-chk:checked')].map(cb => Number(cb.dataset.id));
    if (!checked.length) return;
    if (!confirm(`恢复 ${checked.length} 个节点？`)) return;
    try { for (const id of checked) await withAuth(() => restoreNodeAPI(id)); await refreshDataPanel('recycle'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

async function batchForceDeleteNodes() {
    const checked = [...document.querySelectorAll('.recycle-chk:checked')].map(cb => Number(cb.dataset.id));
    if (!checked.length) return;
    if (!confirm(`⚠️ 永久删除 ${checked.length} 个节点，无法恢复！确定？`)) return;
    try { for (const id of checked) await withAuth(() => forceDeleteNodeAPI(id)); await refreshDataPanel('recycle'); } catch(e) { showToast('操作失败: '+e.message, 'error'); }
}

// ===== 用户管理 =====
function renderAdminsPanel() {
    const container = document.getElementById('panelAdmins');
    container.innerHTML = `
        <div class="edit-panel" id="adminEditPanel">
            <h4 style="margin-bottom:16px;">✏️ <span id="adminEditTitle">添加管理员</span></h4>
            <div class="form-row">
                <div class="form-group"><label>用户名 *</label><input type="text" id="adminEditUsername" /></div>
                <div class="form-group"><label>昵称</label><input type="text" id="adminEditNickname" /></div>
                <div class="form-group"><label>邮箱</label><input type="text" id="adminEditEmail" /></div>
                <div class="form-group"><label>状态</label>
                    <select id="adminEditStatus">
                        <option value="1">启用</option>
                        <option value="0">禁用</option>
                    </select>
                </div>
            </div>
            <div class="panel-toolbar">
                <button class="btn btn-primary btn-sm" id="adminSaveBtn">💾 保存</button>
                <button class="btn btn-sm" id="adminCancelBtn">取消</button>
            </div>
        </div>
        <div class="panel-toolbar">
            <button class="btn btn-primary btn-sm" id="addAdminBtn">+ 添加管理员</button>
            <button class="btn btn-sm" id="refreshAdminsBtn">⟳ 刷新</button>
        </div>
        <table class="data-table" id="adminsDataTable">
            <thead><tr>
                <th>ID</th><th>用户名</th><th>昵称</th><th>邮箱</th><th>状态</th><th>最后登录</th><th style="width:220px;">操作</th>
            </tr></thead>
            <tbody id="adminsTbody"><tr><td colspan="7" class="empty-placeholder">加载中...</td></tr></tbody>
        </table>`;
    loadAdminsList();

    document.getElementById('addAdminBtn').onclick = openAdminAddForm;
    document.getElementById('refreshAdminsBtn').onclick = loadAdminsList;
    document.getElementById('adminSaveBtn').onclick = saveAdminForm;
    document.getElementById('adminCancelBtn').onclick = closeAdminForm;
}

let currentAdminId = null;

function openAdminAddForm() {
    currentAdminId = null;
    document.getElementById('adminEditTitle').textContent = '添加管理员';
    document.getElementById('adminEditUsername').value = '';
    document.getElementById('adminEditNickname').value = '';
    document.getElementById('adminEditEmail').value = '';
    document.getElementById('adminEditStatus').value = '1';
    document.getElementById('adminEditPanel').classList.add('active');
}

function openAdminEditForm(admin) {
    currentAdminId = admin.id;
    document.getElementById('adminEditTitle').textContent = '编辑: ' + admin.username;
    document.getElementById('adminEditUsername').value = admin.username;
    document.getElementById('adminEditNickname').value = admin.nickname || '';
    document.getElementById('adminEditEmail').value = admin.email || '';
    document.getElementById('adminEditStatus').value = admin.status;
    document.getElementById('adminEditPanel').classList.add('active');
    document.getElementById('adminEditPanel').scrollIntoView({ behavior: 'smooth' });
}

function closeAdminForm() {
    document.getElementById('adminEditPanel').classList.remove('active');
    currentAdminId = null;
}

async function saveAdminForm() {
    const username = document.getElementById('adminEditUsername').value.trim();
    if (!username) { showToast('用户名不能为空', 'warn'); return; }
    const data = {
        username,
        nickname: document.getElementById('adminEditNickname').value.trim(),
        email: document.getElementById('adminEditEmail').value.trim(),
        status: Number(document.getElementById('adminEditStatus').value)
    };
    try {
        if (currentAdminId) {
            await withAuth(() => updateAdminAPI(currentAdminId, data));
        } else {
            await withAuth(() => createAdminAPI(data));
        }
        closeAdminForm();
        loadAdminsList();
        showToast(currentAdminId ? '管理员更新成功' : '管理员创建成功（默认密码: 123321123）', 'success');
    } catch(e) { showToast('操作失败: ' + e.message, 'error'); }
}

async function loadAdminsList() {
    try {
        const admins = await withAuth(() => getAdminsAPI());
        const tbody = document.getElementById('adminsTbody');
        if (!admins.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="empty-placeholder">暂无管理员</td></tr>';
            return;
        }
        tbody.innerHTML = admins.map(a => {
            const statusClass = a.status === 1 ? 'active' : 'disabled';
            const statusText = a.status === 1 ? '启用' : '禁用';
            const lastLogin = a.last_login_at ? new Date(Number(a.last_login_at) * 1000).toLocaleString('zh-CN') : '-';
            return `<tr>
                <td>${a.id}</td>
                <td><strong>${escapeHtml(a.username)}</strong></td>
                <td>${escapeHtml(a.nickname || '-')}</td>
                <td>${escapeHtml(a.email || '-')}</td>
                <td><span class="admin-status ${statusClass}">${statusText}</span></td>
                <td style="font-size:0.72rem;">${lastLogin}</td>
                <td><div class="actions">
                    <button class="btn btn-xs" onclick="openAdminEditForm(${JSON.stringify(a).replace(/"/g, '&quot;')})">✏️</button>
                    <button class="btn btn-xs btn-warn" onclick="resetAdminPassword(${a.id},'${escapeHtml(a.username)}')">🔑 重置密码</button>
                    <button class="btn btn-xs btn-danger" onclick="deleteAdminConfirm(${a.id},'${escapeHtml(a.username)}')">🗑</button>
                </div></td>
            </tr>`;
        }).join('');
    } catch(e) { showToast('加载管理员失败: ' + e.message, 'error'); }
}

async function resetAdminPassword(id, username) {
    if (!confirm(`重置 ${username} 的密码为 123321123？`)) return;
    try {
        await withAuth(() => resetAdminPasswordAPI(id));
        showToast(`${username} 的密码已重置为 123321123`, 'success');
    } catch(e) { showToast('操作失败: ' + e.message, 'error'); }
}

async function deleteAdminConfirm(id, username) {
    if (!confirm(`确认删除管理员 ${username}？此操作不可撤销。`)) return;
    try {
        await withAuth(() => deleteAdminAPI(id));
        loadAdminsList();
        showToast(`已删除管理员 ${username}`, 'success');
    } catch(e) { showToast('操作失败: ' + e.message, 'error'); }
}

// ===== 导航切换 =====
function switchPanel(panelName) {
    currentPanel = panelName;
    document.querySelectorAll('.data-sidebar .nav-item').forEach(n => n.classList.remove('active'));
    const navItem = document.querySelector(`.data-sidebar .nav-item[data-panel="${panelName}"]`);
    if (navItem) navItem.classList.add('active');
    document.querySelectorAll('.data-main .panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById('panel' + panelName.charAt(0).toUpperCase() + panelName.slice(1));
    if (panel) panel.classList.add('active');
    renderCurrentPanel();
}

function renderCurrentPanel() {
    switch (currentPanel) {
        case 'dashboard': renderDashboard(); break;
        case 'nodes': renderNodesPanel(); break;
        case 'edges': renderEdgesPanel(); break;
        case 'categories': renderCategoriesPanel(); break;
        case 'quickAdd': renderQuickAddPanel(); break;
        case 'pathExplorer': renderPathExplorerPanel(); break;
        case 'importExport': renderImportExportPanel(); break;
        case 'recycle': renderRecyclePanel(); break;
        case 'admins': renderAdminsPanel(); break;
    }
}

async function refreshDataPanel(panelName) {
    await loadDataFromAPI();
    if (currentChart) {
        renderGraphWithHighlight(currentHighlight, currentPrimaryFilter);
        if (currentHighlight) { const n = getActiveNodes().find(x => x.id === currentHighlight); if (n) renderDetailPanel(currentHighlight, n.name, n.detail, n.categoryId); }
        else { const me = getActiveNodes().find(n => n.name === '我'); if (me) renderDetailPanel(me.id, me.name, me.detail, me.categoryId); }
    }
    renderQuickFilterBar();
    if (currentPanel === panelName || !panelName) renderCurrentPanel();
    updateNavBadges();
}

function updateNavBadges() {
    const badgeNodes = document.getElementById('navBadgeNodes');
    if (badgeNodes) badgeNodes.textContent = getActiveNodes().length;
    const badgeRecycle = document.getElementById('navBadgeRecycle');
    if (badgeRecycle) badgeRecycle.textContent = nodes.filter(n => n.deleted).length;
}

// ===== Auth =====
async function withAuth(fn) {
    if (!authToken) { showLoginModal(); throw new Error('请先登录'); }
    try { return await fn(); } catch (e) { if (e.message && e.message.includes('未授权')) { logoutAPI(); showLoginModal(); throw new Error('登录已过期'); } throw e; }
}
function showLoginModal() { document.getElementById('loginModal').style.display = 'flex'; document.getElementById('loginError').style.display = 'none'; }
function updateAuthUI() {
    const s = document.getElementById('authStatus'), b = document.getElementById('loginBtn');
    if (authToken) { s.style.display='inline'; s.textContent='👤 '+ (localStorage.getItem('rm_username')||'admin'); b.textContent='🚪 退出'; }
    else { s.style.display='none'; b.textContent='🔐 登录管理'; }
}

// ===== 工具 =====
function escapeHtml(str) { if (!str) return ''; return String(str).replace(/[&<>]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[m])); }
function randomColor() { return '#' + Math.floor(Math.random()*16777215).toString(16).padStart(6,'0'); }
function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(()=>fn(...args), ms); }; }

function showToast(msg, type = 'info') {
    const icons = { success: '✅', error: '❌', warn: '⚠️', info: 'ℹ️' };
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = '<span>' + (icons[type]||'') + '</span> ' + msg;
    document.getElementById('toastContainer').appendChild(el);
    setTimeout(() => el.remove(), 3000);
}

// ===== 初始化 =====
async function init() {
    await loadDataFromAPI();
    const dom = document.getElementById('relationGraph');
    currentChart = echarts.init(dom);
    // flex 布局下容器高度需异步确定，init 后 resize 一次确保尺寸正确
    setTimeout(() => { currentChart.resize(); }, 50);
    // 窗口缩放时同步图谱尺寸
    window.addEventListener('resize', () => { if (currentChart) currentChart.resize(); });
    renderGraphWithHighlight(null, null);
    const me = getActiveNodes().find(n => n.name === '我');
    if (me) renderDetailPanel(me.id, me.name, me.detail, me.categoryId);
    renderQuickFilterBar();
    updateAuthUI();
    updateNavBadges();

    // 图谱点击
    currentChart.on('click', params => { if (params.dataType === 'node') focusOnNode(Number(params.data.id)); });

    // 重置高亮
    document.getElementById('resetGraphViewBtn').onclick = () => {
        currentHighlight = null; currentPrimaryFilter = null;
        renderGraphWithHighlight(null, null);
        const m = getActiveNodes().find(n => n.name === '我');
        if (m) renderDetailPanel(m.id, m.name, m.detail, m.categoryId);
        renderQuickFilterBar();
    };

    // 搜索节点
    document.getElementById('searchNodeBtn').onclick = () => {
        const kw = document.getElementById('nodeSearchInput').value.trim().toLowerCase();
        if (!kw) { showToast('请输入搜索关键词', 'warn'); return; }
        const matches = getActiveNodes().filter(n => {
            const fields = [n.name, n.title, n.company, n.phone, n.email, n.wechat, n.tags, n.detail];
            return fields.some(f => (f || '').toLowerCase().includes(kw));
        });
        if (!matches.length) { showToast('未找到匹配节点', 'warn'); return; }
        const highlightSet = new Set(matches.map(n => n.id));
        currentHighlight = matches[0].id;
        renderGraphWithHighlight(null, currentPrimaryFilter, highlightSet);
        renderDetailPanel(matches[0].id, matches[0].name, matches[0].detail, matches[0].categoryId);
        const highlightKw = (text) => {
            if (!text) return '';
            const idx = text.toLowerCase().indexOf(kw);
            if (idx === -1) return escapeHtml(text);
            return escapeHtml(text.substring(0, idx)) + '<span class="match-highlight">' + escapeHtml(text.substring(idx, idx + kw.length)) + '</span>' + escapeHtml(text.substring(idx + kw.length));
        };
        const listHTML = matches.map(n => {
            const cat = getCategoryById(n.categoryId);
            const info = [n.title, n.company].filter(Boolean).join(' / ');
            return '<div class="search-result-item" onclick="focusOnNode(' + n.id + ')">' +
                '<span class="match-name">' + highlightKw(n.name) + '</span>' +
                '<span class="match-info">' + (cat ? cat.primaryName + ' → ' + cat.secondaryName : '') + (info ? ' · ' + escapeHtml(info) : '') + '</span>' +
                '</div>';
        }).join('');
        document.getElementById('detailContent').innerHTML =
            '<div style="background:#eff6ff;border-radius:12px;padding:12px;margin-bottom:12px;font-size:0.85rem;">🔍 搜索 "<strong>' + escapeHtml(kw) + '</strong>" 找到 <strong>' + matches.length + '</strong> 个匹配</div>' +
            listHTML;
        document.getElementById('detailName').textContent = '搜索结果';
        document.getElementById('detailType').textContent = matches.length + ' 个匹配';
        showToast('找到 ' + matches.length + ' 个匹配节点', 'success');
    };
    document.getElementById('nodeSearchInput').addEventListener('keydown', e => {
        if (e.key === 'Enter') document.getElementById('searchNodeBtn').click();
    });

    // 数据管理模态框
    const modal = document.getElementById('dataModal');
    document.getElementById('openDataBtn').onclick = () => { modal.style.display = 'flex'; switchPanel('dashboard'); };
    document.getElementById('closeModalBtn').onclick = () => modal.style.display = 'none';
    window.onclick = e => { if (e.target === modal) modal.style.display = 'none'; };

    // 侧边栏导航
    document.querySelectorAll('.data-sidebar .nav-item').forEach(item => {
        item.addEventListener('click', () => switchPanel(item.dataset.panel));
    });

    // 登录
    document.getElementById('loginBtn').onclick = () => { if (authToken) { if (confirm('退出？')) { logoutAPI(); updateAuthUI(); } } else showLoginModal(); };
    document.getElementById('closeLoginBtn').onclick = () => document.getElementById('loginModal').style.display = 'none';
    document.getElementById('doLoginBtn').onclick = async () => {
        const u = document.getElementById('loginUsername').value.trim(), p = document.getElementById('loginPassword').value;
        try { await loginAPI(u, p); document.getElementById('loginModal').style.display = 'none'; updateAuthUI(); showToast('登录成功！', 'success'); } catch(e) { document.getElementById('loginError').textContent = e.message; document.getElementById('loginError').style.display = 'block'; }
    };

    document.getElementById('loadingOverlay').style.display = 'none';
}

init();
