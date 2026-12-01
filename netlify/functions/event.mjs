import {getStore} from '@netlify/blobs';
import {respond} from '../../server/event.mjs';
export default (req,context)=>respond(req,getStore({name:'unit-christmas-2026',consistency:'strong'}),process.env.UNIT_ADMIN_KEY,true,context.ip);
