import { createServer } from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import app from '../server/app.js';
import { runWithCloudflareBindings } from '../server/db.js';
import { processAllTenantFollowUps } from '../server/services/cronService.js';

const server = createServer(app);
server.listen(3000);

export default {
  async fetch(request, env) {
    return runWithCloudflareBindings(env, () => handleAsNodeRequest(3000, request));
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runWithCloudflareBindings(env, () => processAllTenantFollowUps()));
  },
};
