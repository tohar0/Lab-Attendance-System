import {createECDH} from 'node:crypto';

export const dynamic='force-dynamic';

export function GET(){
  const publicKey=process.env.NEXT_PUBLIC_LAS_PUSH_KEY;
  const privateKey=process.env.LAS_PUSH_PRIVATE_KEY;
  let ready=false;
  if(publicKey&&privateKey&&process.env.CRON_SECRET&&process.env.NEXT_PUBLIC_V3_SUPABASE_URL&&process.env.V3_SUPABASE_SECRET_KEY){
    try{
      const pair=createECDH('prime256v1');
      pair.setPrivateKey(Buffer.from(privateKey,'base64url'));
      ready=pair.getPublicKey().toString('base64url')===publicKey;
    }catch{ /* Incomplete or invalid server configuration. */ }
  }
  return Response.json({ready},{headers:{'Cache-Control':'no-store'}});
}
