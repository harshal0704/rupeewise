import { createServer } from 'node:http';
import apiHandler from '../api/index.js';

const port = Number(process.env.PORT ?? 3001);

const server = createServer(async (req, res) => {
  try {
    await apiHandler(req, res);
  } catch (err) {
    console.error('[dev-api-server]', err);
    if (!res.writableEnded) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Local API adapter error', code: 'INTERNAL_ERROR' }));
    }
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`RupeeWise local API listening on http://localhost:${port}`);
});
