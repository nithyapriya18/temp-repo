// Used by `npm run dev`: wait until the local database (npm run db, port 54341) accepts connections.
import { connect } from 'node:net';

const deadline = Date.now() + 60_000;
const tryOnce = () => new Promise((resolve) => {
  const s = connect(54341, '127.0.0.1', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});
while (!(await tryOnce())) {
  if (Date.now() > deadline) { console.error('The local database did not start on 127.0.0.1:54341 within 60 s. Run `npm run db` on its own to see why.'); process.exit(1); }
  await new Promise((r) => setTimeout(r, 500));
}
