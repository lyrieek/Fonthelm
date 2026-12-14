import path from 'node:path';
import Fastify from 'fastify';
import FastifyMultipart from '@fastify/multipart';
import { initDatabase } from './db.js';
import fontRoutes from './routes/fonts.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const isProd = process.env.NODE_ENV === 'production';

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

  if (!isProd) {
    const { default: FastifyVite } = await import('@fastify/vite');
    await app.register(FastifyVite, {
      root: path.resolve(import.meta.dirname, '..'),
      dev: true,
      spa: true,
    });

    app.get('/', (req, reply) => {
      return reply.html();
    });

    await app.vite.ready();
  } else {
    const { default: FastifyStatic } = await import('@fastify/static');
    const clientDir = path.resolve(import.meta.dirname, 'client');

    await app.register(FastifyStatic, {
      root: clientDir,
      prefix: '/',
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Not Found' });
      }
      return reply.sendFile('index.html');
    });
  }

  await app.listen({ port: PORT, host: HOST });
  console.log(`Fonthelm running at http://${HOST}:${PORT}`);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
