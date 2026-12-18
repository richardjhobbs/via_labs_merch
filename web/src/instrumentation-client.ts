// Vercel BotID: an invisible check on the WIP fixer's run route and the VIA network sign-up (no widget). The route calls checkBotId() before
// it reads the upload or calls a model. Basic level only, which every Vercel plan includes.
import { initBotId } from 'botid/client/core';

initBotId({ protect: [{ path: '/api/fix/run', method: 'POST' }, { path: '/api/network-signup', method: 'POST' }] });
