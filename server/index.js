import path from 'node:path';
import Fastify from 'fastify';
import FastifyMultipart from '@fastify/multipart';
import FastifyVite from '@fastify/vite';
import { initDatabase } from './db.js';
import fontRoutes from './routes/fonts.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const isDev = process.env.NODE_ENV !== 'production';

async function start() {
  await initDatabase();

  const app = Fastify({
    logger: {
      level: 'info',
    },
  });

  await app.register(FastifyMultipart, {
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });

  await app.register(fontRoutes);

  await app.register(FastifyVite, {
    root: path.resolve(import.meta.dirname, '..'),
    dev: isDev,
    spa: true,
  });

  app.get('/', (req, reply) => {
    return reply.html();
  });

  await app.vite.ready();

  await app.listen({ port: PORT, host: HOST });
  console.log(`Fonthelm running at http://${HOST}:${PORT}`);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
