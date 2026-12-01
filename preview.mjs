import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = Number(process.argv[2] ?? 8080);
const frontend = fileURLToPath(new URL('./frontend/', import.meta.url));
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('Invalid request path.');
    return;
  }

  const file = resolve(frontend, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
  const inside = relative(frontend, file);
  const contentType = contentTypes[extname(file).toLowerCase()];
  if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside) || !contentType) {
    response.writeHead(404).end('Page not found.');
    return;
  }

  try {
    const data = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) {
      response.writeHead(404).end('Page not found.');
      return;
    }
    response.writeHead(500).end('Unable to read the page.');
  }
});

server.listen(port, host, () => console.log(`Preview available at http://${host}:${server.address().port}/`));
