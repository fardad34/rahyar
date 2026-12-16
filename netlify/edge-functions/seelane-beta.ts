import type { Context } from "@netlify/edge-functions";

export default async function handler(request: Request, context: Context) {
  const url = new URL(request.url);
  if (['/','/index.html','/index'].includes(url.pathname)) return context.next();
  try {
    const check = await fetch(new URL('/.netlify/functions/seelane-access', url), {
      headers: {cookie: request.headers.get('cookie') || ''},
      signal: AbortSignal.timeout(8000)
    });
    if (!check.ok) throw new Error('Access service unavailable');
    const {enabled, allowed} = await check.json();
    if (enabled && !allowed) {
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) {
        return Response.json({error:'SeeLane beta activation required'}, {status:403, headers:{'Cache-Control':'no-store'}});
      }
      return new Response(null,{status:302,headers:{Location:'/beta.html','Cache-Control':'no-store'}});
    }
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set('x-seelane-beta', enabled ? 'active' : 'owner-setup');
    headers.set('Cache-Control','private, no-store');
    return new Response(response.body, {status:response.status,headers});
  } catch {
    return new Response('SeeLane access verification is temporarily unavailable.', {status:503,headers:{'Cache-Control':'no-store'}});
  }
}
