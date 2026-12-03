// Request field shapes shared by the owner and staff routes. A date or month must be a real one, not just look like one,
// so "2026-02-30" or "2026-13" never reaches salary maths, leave counting or the database.
import { z } from 'zod';
import { isRealDate, isRealMonth } from './rules.js';

export const isoDate = z.string().refine(isRealDate, 'Pick a real date.');
export const isoMonth = z.string().refine(isRealMonth, 'Pick a real month.');
