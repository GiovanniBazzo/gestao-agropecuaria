import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { app } from './app.ts';

const port = Number(process.env.PORT ?? 3001);

// Em modo "start", também serve o frontend já compilado (frontend/dist).
const dist = resolve(import.meta.dirname, '../../frontend/dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

app.listen(port, (err?: Error) => {
  if (err) {
    console.error(
      (err as NodeJS.ErrnoException).code === 'EADDRINUSE'
        ? `A porta ${port} já está em uso. Feche o outro processo ou defina PORT no backend/.env.`
        : err,
    );
    process.exit(1);
  }
  console.log(`API rodando em http://localhost:${port}`);
});
