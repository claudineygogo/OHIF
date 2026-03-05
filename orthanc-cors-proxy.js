const http = require('http');
const url = require('url');

const ORTHANC_HOST = process.env.ORTHANC_HOST || 'localhost';
const ORTHANC_PORT = parseInt(process.env.ORTHANC_PORT || '8042');
const PROXY_PORT = parseInt(process.env.PROXY_PORT || '8043');
const ORTHANC_USERNAME = process.env.ORTHANC_USERNAME || 'readonly';
const ORTHANC_PASSWORD = process.env.ORTHANC_PASSWORD || 'readonly123';
const ALLOWED_DOMAIN = process.env.ALLOWED_DOMAIN || 'eno1.net';

// Create Basic Auth header
const authString = Buffer.from(`${ORTHANC_USERNAME}:${ORTHANC_PASSWORD}`).toString('base64');
const authHeader = `Basic ${authString}`;

// Function to check if URL is an admin or public web interface endpoint
function isBlockedUrl(urlPath) {
  // Orthanc admin and web interface endpoints to block
  const blockedPatterns = [
    '/app/',                    // Orthanc Explorer web interface
    '/system',                  // System information
    '/statistics',              // Statistics endpoint
    '/tools/',                  // Tools endpoints (reset, shutdown, etc.)
    '/plugins/',                // Plugin management
    '/peers/',                  // Peer management
    '/modalities/',             // Modality management
    '/jobs/',                   // Job management
    '/changes',                 // Changes feed
    '/exports',                 // Export history
    '/logs',                    // Log access
    '/lua/',                    // Lua scripting
    '/ui/',                     // New Orthanc UI
    '/osimis-viewer/',          // Osimis web viewer
    '/stone-webviewer/',        // Stone web viewer
    '/ohif/',                   // OHIF viewer (if integrated)
    '/web-viewer/',             // Generic web viewer
    '/viewer/',                 // Any viewer interface
    '/admin',                   // Admin interface
    '/configuration',           // Configuration endpoint
    '/reset',                   // Reset endpoint
    '/shutdown',                // Shutdown endpoint
  ];

  // Convert path to lowercase for case-insensitive matching
  const lowerPath = urlPath.toLowerCase();

  // Check if path starts with any blocked pattern
  return blockedPatterns.some(pattern => lowerPath.startsWith(pattern));
}

// Function to validate origin
function getAllowedOrigin(requestOrigin) {
  if (!requestOrigin) {
    return null;
  }

  try {
    const originUrl = new URL(requestOrigin);
    const hostname = originUrl.hostname;

    // Check if hostname ends with .eno1.net or is exactly eno1.net
    if (hostname === ALLOWED_DOMAIN || hostname.endsWith(`.${ALLOWED_DOMAIN}`)) {
      return requestOrigin;
    }

    // Also allow localhost for development
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return requestOrigin;
    }
  } catch (err) {
    console.warn('Invalid origin:', requestOrigin);
  }

  return null;
}

const server = http.createServer((clientReq, clientRes) => {
  const parsedUrl = url.parse(clientReq.url);
  const origin = clientReq.headers.origin || clientReq.headers.referer;
  const allowedOrigin = getAllowedOrigin(origin) || `https://${ALLOWED_DOMAIN}`;

  // Log incoming request for debugging
  console.log(`[${new Date().toISOString()}] ${clientReq.method} ${clientReq.url}`);
  console.log(`  Origin: ${origin || 'none'}`);
  console.log(`  Allowed Origin: ${allowedOrigin}`);

  // Handle preflight OPTIONS requests
  if (clientReq.method === 'OPTIONS') {
    clientRes.writeHead(200, {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Authorization, X-Requested-With, Accept, Range, Accept-Encoding',
      'Access-Control-Max-Age': '86400',
      'Access-Control-Allow-Credentials': 'true',
      'Vary': 'Origin',
    });
    clientRes.end();
    return;
  }

  // Block non-read operations for read-only mode
  if (!['GET', 'HEAD'].includes(clientReq.method)) {
    clientRes.writeHead(405, {
      'Content-Type': 'text/plain',
      'Access-Control-Allow-Origin': allowedOrigin,
      'Vary': 'Origin',
    });
    clientRes.end('Method Not Allowed - Read-only mode enabled');
    return;
  }

  // Validate origin for security (but allow requests without origin for direct access)
  if (origin && !getAllowedOrigin(origin)) {
    console.warn(`Blocked request from unauthorized origin: ${origin}`);
    clientRes.writeHead(403, {
      'Content-Type': 'text/plain',
    });
    clientRes.end('Forbidden - Origin not allowed');
    return;
  }

  // Block access to admin and web interface endpoints
  if (isBlockedUrl(parsedUrl.pathname)) {
    console.warn(`Blocked web interface request: ${clientReq.method} ${parsedUrl.pathname} from origin: ${origin || 'none'}`);
    clientRes.writeHead(404, {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Vary': 'Origin',
    });
    clientRes.end();
    return;
  }

  // Prepare headers - copy client headers but override authentication
  const proxyHeaders = {
    ...clientReq.headers,
  };

  // Remove headers that should not be forwarded
  delete proxyHeaders.host;
  delete proxyHeaders.authorization;  // Remove any client auth
  delete proxyHeaders.cookie;  // Don't forward cookies

  // Add our proxy authentication for Orthanc
  proxyHeaders['authorization'] = authHeader;

  console.log(`  Forwarding to Orthanc with auth: ${ORTHANC_USERNAME}`);

  // Proxy the request to Orthanc
  const options = {
    hostname: ORTHANC_HOST,
    port: ORTHANC_PORT,
    path: clientReq.url,
    method: clientReq.method,
    headers: proxyHeaders,
  };

  const proxyReq = http.request(options, proxyRes => {
    console.log(`  Response from Orthanc: ${proxyRes.statusCode}`);

    // If Orthanc returns 401, it means our proxy credentials are wrong
    // This should never happen in production, so convert to 500
    if (proxyRes.statusCode === 401) {
      console.error('ERROR: Proxy authentication to Orthanc failed! Check credentials.');
      clientRes.writeHead(500, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': allowedOrigin,
        'Vary': 'Origin',
      });
      clientRes.end(JSON.stringify({
        error: 'Internal proxy authentication error',
        message: 'The proxy could not authenticate with the backend server'
      }));
      return;
    }

    // Add CORS headers to the response
    const headers = {
      ...proxyRes.headers,
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Authorization, X-Requested-With, Accept, Range, Accept-Encoding',
      'Access-Control-Expose-Headers': 'Content-Type, Content-Length, Content-Range',
      'Access-Control-Allow-Credentials': 'true',
      'Vary': 'Origin',
    };

    // Remove WWW-Authenticate header to prevent browser auth prompts
    delete headers['www-authenticate'];

    clientRes.writeHead(proxyRes.statusCode, headers);
    proxyRes.pipe(clientRes);
  });

  proxyReq.on('error', err => {
    console.error('Proxy request error:', err);
    clientRes.writeHead(500, {
      'Content-Type': 'text/plain',
      'Access-Control-Allow-Origin': allowedOrigin,
      'Vary': 'Origin',
    });
    clientRes.end('Proxy error: ' + err.message);
  });

  // Pipe the client request to the proxy request
  clientReq.pipe(proxyReq);
});

server.listen(PROXY_PORT, () => {
  console.log(`\n========================================`);
  console.log(`CORS Proxy Server for Orthanc`);
  console.log(`========================================`);
  console.log(`Proxy running on: http://localhost:${PROXY_PORT}`);
  console.log(`Forwarding to:    http://${ORTHANC_HOST}:${ORTHANC_PORT}`);
  console.log(`Allowed domain:   *.${ALLOWED_DOMAIN}`);
  console.log(`Authentication:   ${ORTHANC_USERNAME} (enabled)`);
  console.log(`\nSecurity Features:`);
  console.log(`  ✓ Origin restricted to *.${ALLOWED_DOMAIN}`);
  console.log(`  ✓ Read-only mode (GET, HEAD only)`);
  console.log(`  ✓ Admin and web interface endpoints blocked`);
  console.log(`  ✓ Localhost allowed for development`);
  console.log(`  ✓ HTTP Basic Authentication enabled`);
  console.log(`\nUpdate your OHIF configuration to use:`);
  console.log(`  qidoRoot: 'https://orthanc.${ALLOWED_DOMAIN}/dicom-web'`);
  console.log(`  wadoRoot: 'https://orthanc.${ALLOWED_DOMAIN}/dicom-web'`);
  console.log(`========================================\n`);
});