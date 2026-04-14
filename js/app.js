// ── State ──
let results = [];

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
    const savedKey = localStorage.getItem('yt_api_key');
    if (savedKey) {
        document.getElementById('apiKey').value = savedKey;
    }
});

// ── API Key ──
function toggleApiKey() {
    const input = document.getElementById('apiKey');
    const btn = document.getElementById('toggleBtn');
    if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = 'Hide';
    } else {
        input.type = 'password';
        btn.textContent = 'Show';
    }
}

function saveApiKey() {
    const key = document.getElementById('apiKey').value.trim();
    if (key) {
        localStorage.setItem('yt_api_key', key);
        showToast('API key saved to browser storage');
    }
}

// ── Toast ──
function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
}

// ── Input Parsing ──
function extractHandle(input) {
    input = input.trim();
    if (!input) return null;

    // Already a channel ID
    if (/^UC[\w-]{22}$/.test(input)) {
        return { type: 'id', value: input };
    }

    let match;

    // URL: youtube.com/@handle
    match = input.match(/youtube\.com\/@([\w.-]+)/i);
    if (match) return { type: 'handle', value: match[1] };

    // URL: youtube.com/channel/UCxxxxx
    match = input.match(/youtube\.com\/channel\/(UC[\w-]{22})/i);
    if (match) return { type: 'id', value: match[1] };

    // Raw @handle
    if (input.startsWith('@')) {
        return { type: 'handle', value: input.substring(1) };
    }

    // Plain text — assume handle
    return { type: 'handle', value: input };
}

// ── API Lookup ──
async function lookupChannel(item, apiKey) {
    if (!item.type) {
        return { input: item.raw, channelId: null, channelName: null, error: 'Invalid input' };
    }

    const param = item.type === 'id'
        ? `id=${item.value}`
        : `forHandle=${encodeURIComponent(item.value)}`;

    try {
        const resp = await fetch(
            `https://www.googleapis.com/youtube/v3/channels?part=snippet&${param}&key=${apiKey}`
        );
        const data = await resp.json();

        if (data.error) {
            return { input: item.raw, channelId: null, channelName: null, error: data.error.message };
        }
        if (data.items && data.items.length > 0) {
            return {
                input: item.raw,
                channelId: data.items[0].id,
                channelName: data.items[0].snippet.title,
                error: null
            };
        }
        return { input: item.raw, channelId: null, channelName: null, error: 'Channel not found' };
    } catch (e) {
        return { input: item.raw, channelId: null, channelName: null, error: e.message };
    }
}

// ── Convert ──
async function convert() {
    const apiKey = document.getElementById('apiKey').value.trim();
    if (!apiKey) {
        showToast('Please enter your API key first');
        return;
    }

    const rawInput = document.getElementById('handles').value.trim();
    if (!rawInput) {
        showToast('Please enter at least one channel handle');
        return;
    }

    const lines = rawInput.split('\n').map(l => l.trim()).filter(l => l);
    const parsed = lines.map(l => ({ raw: l, ...extractHandle(l) }));

    const convertBtn = document.getElementById('convertBtn');
    const progressBar = document.getElementById('progressBar');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');

    convertBtn.disabled = true;
    convertBtn.textContent = 'Converting...';
    progressBar.style.display = 'block';
    progressText.style.display = 'block';
    progressFill.style.width = '0%';

    results = [];
    let completed = 0;

    const batchSize = 5;
    for (let i = 0; i < parsed.length; i += batchSize) {
        const batch = parsed.slice(i, i + batchSize);
        const batchResults = await Promise.all(
            batch.map(item => lookupChannel(item, apiKey))
        );
        results.push(...batchResults);

        completed += batch.length;
        const pct = Math.round((completed / parsed.length) * 100);
        progressFill.style.width = pct + '%';
        progressText.textContent = `Processing ${completed} of ${parsed.length}...`;
    }

    renderResults();

    convertBtn.disabled = false;
    convertBtn.textContent = 'Convert All';
    progressBar.style.display = 'none';
    progressText.style.display = 'none';
}

// ── Render Results ──
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function renderResults() {
    const section = document.getElementById('resultsSection');
    const body = document.getElementById('resultsBody');
    const summary = document.getElementById('summary');

    const successCount = results.filter(r => r.channelId).length;
    const errorCount = results.filter(r => !r.channelId).length;

    summary.innerHTML = `
        <span><span class="dot dot-success"></span> ${successCount} resolved</span>
        <span><span class="dot dot-error"></span> ${errorCount} failed</span>
        <span>Total: ${results.length}</span>
    `;

    body.innerHTML = results.map((r, i) => `
        <tr>
            <td style="color:#555">${i + 1}</td>
            <td>${escapeHtml(r.input)}</td>
            <td>${r.channelName ? escapeHtml(r.channelName) : '<span class="error-msg">' + escapeHtml(r.error || 'N/A') + '</span>'}</td>
            <td class="${r.channelId ? 'status-success' : 'status-error'}">
                ${r.channelId || 'N/A'}
            </td>
        </tr>
    `).join('');

    section.style.display = 'block';
}

// ── Export ──
function copyIds() {
    const ids = results.filter(r => r.channelId).map(r => r.channelId).join('\n');
    navigator.clipboard.writeText(ids).then(() => showToast('Channel IDs copied to clipboard'));
}

function copyTable() {
    const rows = results.map(r =>
        `${r.input}\t${r.channelName || 'N/A'}\t${r.channelId || 'ERROR: ' + r.error}`
    );
    const text = 'Input\tChannel Name\tChannel ID\n' + rows.join('\n');
    navigator.clipboard.writeText(text).then(() => showToast('Table copied to clipboard'));
}

function exportCsv() {
    const csvEscape = (str) => (str || '').replace(/"/g, '""');
    const csvRows = [
        'Input,Channel Name,Channel ID',
        ...results.map(r =>
            `"${csvEscape(r.input)}","${csvEscape(r.channelName || 'N/A')}","${csvEscape(r.channelId || 'ERROR: ' + r.error)}"`
        )
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'youtube_channel_ids.csv';
    a.click();
    URL.revokeObjectURL(url);
}

// ── Clear ──
function clearAll() {
    document.getElementById('handles').value = '';
    document.getElementById('resultsSection').style.display = 'none';
    results = [];
}
