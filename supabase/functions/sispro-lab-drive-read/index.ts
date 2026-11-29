import {createReadHandler} from './handler.mjs'
Deno.serve(createReadHandler({url:Deno.env.get('SUPABASE_URL'),pub:Deno.env.get('SUPABASE_ANON_KEY'),service:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),secret:Deno.env.get('LAB_DRIVE_GATEWAY_SECRET'),enabled:Deno.env.get('LAB_DRIVE_EDGE_ENABLED')}))
