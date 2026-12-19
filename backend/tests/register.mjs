// Entry point for `node --import ./backend/tests/register.mjs`.
// Registers the resolve hook before any application module (the Lambda under
// test) is loaded, so its AWS SDK imports resolve to the local stubs.

import { register } from 'node:module';

register(new URL('./resolve-hooks.mjs', import.meta.url));
