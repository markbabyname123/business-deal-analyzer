import { handle } from '../../api-lib/api.js';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
