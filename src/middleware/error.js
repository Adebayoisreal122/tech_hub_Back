import { ZodError } from 'zod';
import { config } from '../config.js';

export const notFound = (req, res) => res.status(404).json({ message: 'Route not found.' });

// The frontend reads `message` from every error response.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) {
    return res.status(400).json({
      message: err.issues[0]?.message ?? 'Invalid input.',
      errors: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body.' });
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid id.' });
  if (err.code === 11000) return res.status(409).json({ message: 'That record already exists.' });

  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 && config.isProd ? 'Something went wrong on our side.' : err.message });
}
