
import { authenticateToken, optionalAuth } from '../src/middleware/auth';
import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET || 'your-secret-key';

function mockRes() {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
}

describe('authenticateToken', () => {
  it('нет заголовка — 401', () => {
    const req: any = { headers: {} };
    const res = mockRes();
    const next = jest.fn();
    authenticateToken(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('битый токен — 403', () => {
    const req: any = { headers: { authorization: 'Bearer bad.token.here' } };
    const res = mockRes();
    const next = jest.fn();
    authenticateToken(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('валидный токен — кладёт userId/email и вызывает next', () => {
    const token = jwt.sign({ userId: 7, email: 'a@b.c' }, SECRET);
    const req: any = { headers: { authorization: `Bearer ${token}` } };
    const res = mockRes();
    const next = jest.fn();
    authenticateToken(req, res, next);
    expect(req.userId).toBe(7);
    expect(req.email).toBe('a@b.c');
    expect(next).toHaveBeenCalled();
  });
});

describe('optionalAuth', () => {
  it('без токена — next без userId', () => {
    const req: any = { headers: {} };
    const res = mockRes();
    const next = jest.fn();
    optionalAuth(req, res, next);
    expect(req.userId).toBeUndefined();
    expect(next).toHaveBeenCalled();
  });

  it('битый токен — next без падения', () => {
    const req: any = { headers: { authorization: 'Bearer bad' } };
    const res = mockRes();
    const next = jest.fn();
    optionalAuth(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.userId).toBeUndefined();
  });

  it('валидный токен — кладёт userId и next', () => {
    const token = jwt.sign({ userId: 9, email: 'x@y.z' }, SECRET);
    const req: any = { headers: { authorization: `Bearer ${token}` } };
    const res = mockRes();
    const next = jest.fn();
    optionalAuth(req, res, next);
    expect(req.userId).toBe(9);
    expect(next).toHaveBeenCalled();
=======
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useAuthStore } from '@/store/auth';
import api from '@/services/api';

vi.mock('@/services/api', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('token инициализируется из localStorage', () => {
    localStorage.setItem('token', 'saved-token');
    const store = useAuthStore();
    expect(store.token).toBe('saved-token');
  });

  it('isAuthenticated = false без токена', () => {
    const store = useAuthStore();
    expect(store.isAuthenticated).toBe(false);
  });

  it('isAuthenticated = true при наличии токена', () => {
    const store = useAuthStore();
    store.token = 'abc';
    expect(store.isAuthenticated).toBe(true);
  });

  it('register вызывает api.post с правильными аргументами', async () => {
    (api.post as any).mockResolvedValue({ data: { token: 't1', user: { id: 1 } } });
    const store = useAuthStore();

    await store.register('a@b.c', 'secret123', 'Test');

    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      email: 'a@b.c',
      password: 'secret123',
      name: 'Test',
    });
  });

  it('register при успехе пишет token, user, localStorage', async () => {
    (api.post as any).mockResolvedValue({
      data: { token: 't1', user: { id: 1, email: 'a@b.c', name: 'Test' } },
    });
    const store = useAuthStore();

    await store.register('a@b.c', 'secret123', 'Test');

    expect(store.token).toBe('t1');
    expect(store.user).toEqual({ id: 1, email: 'a@b.c', name: 'Test' });
    expect(localStorage.getItem('token')).toBe('t1');
  });

  it('register пробрасывает ошибку (409) и не пишет токен', async () => {
    const err = { response: { status: 409, data: { error: 'EMAIL_EXISTS' } } };
    (api.post as any).mockRejectedValue(err);
    const store = useAuthStore();

    await expect(store.register('a@b.c', 'secret123', 'Test')).rejects.toBe(err);
    expect(store.token).toBeNull();
  });
});