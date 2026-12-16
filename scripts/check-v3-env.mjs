// Read environment variables only. Never print their values.
const required=['NEXT_PUBLIC_V3_SUPABASE_URL','NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY'];
if(process.argv.includes('--push')){
  required.push('NEXT_PUBLIC_LAS_PUSH_KEY','LAS_PUSH_PRIVATE_KEY','CRON_SECRET','V3_SUPABASE_SECRET_KEY');
}
const errors=required.filter(key=>!process.env[key]?.trim()).map(key=>'未設定 '+key);
const url=process.env.NEXT_PUBLIC_V3_SUPABASE_URL;
if(url){
  if(!URL.canParse(url)||new URL(url).protocol!=='https:')errors.push('V3 の HTTPS URL を確認してください。');
  else if(URL.canParse(process.env.NEXT_PUBLIC_SUPABASE_URL)&&
    new URL(url).origin===new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin){
    errors.push('旧版と V3 の接続先が同じです。');
  }
}
if(process.env.NEXT_PUBLIC_V3_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_secret_')){
  errors.push('V3 の公開キー設定に秘密鍵を使用できません。');
}
if(errors.length){
  console.error(errors.join('\n'));
  process.exitCode=1;
}else console.log('V3 環境変数の確認完了（接続・送信なし）');
