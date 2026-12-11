import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';

const COOKIE = 'agro_session';
const SECRET = process.env.JWT_SECRET || (() => {
  if (process.env.NODE_ENV === 'production') throw new Error('Defina JWT_SECRET em produção.');
  // Em desenvolvimento, um segredo aleatório por execução (sessões caem ao reiniciar a API se não houver .env).
  return randomBytes(32).toString('hex');
})();
const MAX_AGE = 30 * 24 * 3600 * 1000;

export function setSession(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: MAX_AGE,
    path: '/',
  });
}
export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/' });
}

declare module 'express-serve-static-core' {
  interface Request {
    userId?: string;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) return res.status(401).json({ error: 'Entre na sua conta para continuar.' });
  try {
    const p = jwt.verify(token, SECRET) as { sub: string };
    req.userId = p.sub;
    next();
  } catch {
    clearSession(res);
    res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' });
  }
}
