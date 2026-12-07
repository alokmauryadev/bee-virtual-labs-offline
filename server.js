const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = process.env.PORT || 8777;
const BASE_DIR = __dirname;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.eot': 'application/vnd.ms-fontobject',
    '.otf': 'font/otf',
    '.wasm': 'application/wasm',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/plain; charset=utf-8'
};

function openUrlInBrowser(targetPath) {
    return new Promise((resolve) => {
        if (typeof targetPath !== 'string' || !targetPath.startsWith('/')) {
            return resolve(false);
        }
        const fullUrl = `http://localhost:${PORT}${targetPath}`;
        // Validate characters to prevent shell injection
        if (!/^http:\/\/localhost:\d+\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/.test(fullUrl)) {
            return resolve(false);
        }
        if (process.platform === 'win32') {
            exec(`start "" "${fullUrl}"`, { windowsHide: true }, () => resolve(true));
        } else if (process.platform === 'darwin') {
            exec(`open "${fullUrl}"`, () => resolve(true));
        } else {
            exec(`xdg-open "${fullUrl}"`, () => resolve(true));
        }
    });
}

function shouldInjectAutoRunner(safeUrl) {
    const normalized = safeUrl.replace(/\\/g, '/').toLowerCase();
    if (normalized === '/falstad/circuitjs.html') return true;
    if (normalized === '/exp-20-spwm-inverter/studio.html') return true;
    if (
        normalized === '/exp-18-three-phase-conduction/studio/index.html' ||
        normalized === '/exp-19-regulated-power-supply/studio.html' ||
        normalized === '/exp-21-breadboard-basics/studio.html'
    ) {
        return true;
    }
    if (normalized.startsWith('/exp-') && normalized.includes('/simulation/')) {
        return true;
    }
    return false;
}

const server = http.createServer((req, res) => {
    const reqUrlObj = new URL(req.url, `http://localhost:${PORT}`);
    let safeUrl = decodeURIComponent(reqUrlObj.pathname);

    // API: Launch one or more simulation tabs in browser
    if (req.method === 'POST' && safeUrl === '/api/launch') {
        let body = '';
        req.on('data', chunk => {
            body += chunk;
            if (body.length > 65536) req.destroy();
        });
        req.on('end', async () => {
            try {
                const payload = JSON.parse(body || '{}');
                const urls = Array.isArray(payload.urls) ? payload.urls.slice(0, 16) : [];
                let launched = 0;
                for (let i = 0; i < urls.length; i++) {
                    const u = urls[i];
                    const ok = await openUrlInBrowser(u);
                    if (ok) launched++;
                    if (i < urls.length - 1) {
                        await new Promise(r => setTimeout(r, 280));
                    }
                }
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: true, launched }));
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: false, error: e.message }));
            }
        });
        return;
    }

    if (req.method === 'GET' && (safeUrl === '/auto' || safeUrl === '/autopilot')) {
        safeUrl = '/autopilot.html';
    }

    let filePath = path.resolve(BASE_DIR, '.' + safeUrl);
    if (!filePath.startsWith(path.resolve(BASE_DIR))) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('403 Forbidden');
        return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        if (!safeUrl.endsWith('/')) safeUrl += '/';
        safeUrl += 'index.html';
    }

    fs.stat(filePath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('404 Not Found');
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';

        // Inject Auto-Runner script dynamically into simulation HTML pages (if not already embedded statically)
        const noHook = reqUrlObj.searchParams.get('nohook') === '1';
        if (ext === '.html' && !noHook && shouldInjectAutoRunner(safeUrl)) {
            fs.readFile(filePath, 'utf8', (readErr, html) => {
                if (readErr) {
                    res.writeHead(500);
                    res.end('Read Error');
                    return;
                }
                let outHtml = html;
                if (!outHtml.includes('/_autopilot/auto-runner.js')) {
                    const hookTag = `\n<script src="/_autopilot/auto-runner.js"></script>\n`;
                    if (/<\/body>/i.test(outHtml)) {
                        outHtml = outHtml.replace(/<\/body>/i, hookTag + '</body>');
                    } else {
                        outHtml += hookTag;
                    }
                }
                const buf = Buffer.from(outHtml, 'utf8');
                res.writeHead(200, {
                    'Content-Type': contentType,
                    'Content-Length': buf.length,
                    'Cache-Control': 'no-cache',
                    'Access-Control-Allow-Origin': '*'
                });
                res.end(buf);
            });
            return;
        }

        res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': stats.size,
            'Cache-Control': 'no-cache',
            'Access-Control-Allow-Origin': '*'
        });

        fs.createReadStream(filePath).pipe(res);
    });
});

server.listen(PORT, () => {
    console.log(`\n======================================================`);
    console.log(`⚡ BEE Virtual Labs + Auto-Simulator Server Running!`);
    console.log(`🌐 Main Portal:     http://localhost:${PORT}/`);
    console.log(`🤖 Auto-Simulator:  http://localhost:${PORT}/autopilot.html`);
    console.log(`🔌 Offline Falstad: http://localhost:${PORT}/falstad/circuitjs.html`);
    console.log(`💡 Press Ctrl+C in this window to stop the server.`);
    console.log(`======================================================\n`);
});
