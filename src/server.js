import mongoose from 'mongoose';
import app from './app.js';
import { config } from './config.js';

await mongoose.connect(config.mongoUri);
console.log('MongoDB connected');
app.listen(config.port, () => console.log(`API running on http://localhost:${config.port}/api`));
