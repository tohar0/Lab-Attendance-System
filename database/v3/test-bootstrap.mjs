import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {build,baseline,bootstrap} from './build-bootstrap.mjs';

const sql=await readFile(bootstrap,'utf8');
assert.equal(sql===await build(),true,'bootstrap_013.sql is stale');
const uid='00000000-0000-4000-8000-000000000001';
async function inspect(fresh){
  const db=new PGlite();
  try{
    await db.exec(`create role anon;create role authenticated;create role service_role;create role supabase_auth_admin;
      create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql as $$select '${uid}'::uuid$$;`);
    if(fresh){
      await db.exec(sql);
      await assert.rejects(db.exec(sql),/LAS already exists/);
      await db.exec('rollback;');
    }else{
      for(const name of baseline)await db.exec(await readFile(new URL(name,import.meta.url),'utf8'));
    }
    const rows=async query=>(await db.query(query)).rows;
    for(const file of ['014_personal.sql','015_ranking.sql']){
      await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
    }
    // Check effective privileges, including those inherited through PUBLIC.
    assert.deepEqual(await rows(`select relname from pg_class
      where relnamespace='las'::regnamespace and relkind in ('r','p') and not relrowsecurity`),[]);
    assert.deepEqual(await rows(`select proname from pg_proc
      where pronamespace='public'::regnamespace and left(proname,4)='las_'
      and (has_function_privilege('anon',oid,'execute')
        or (proname in ('las_due_reminders','las_expire_reminder','las_before_signup')
          and has_function_privilege('authenticated',oid,'execute')))`),[]);
    for(const role of ['anon','authenticated']){
      assert.equal((await rows("select has_schema_privilege('"+role+"','las','usage') as allowed"))[0].allowed,false);
    }
    const catalog={
      functions:await rows(`select nspname,proname,pg_get_functiondef(p.oid) as definition,proacl::text as acl
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where nspname in ('las','public') order by 1,2,3`),
      tables:await rows(`select relname,relkind,relrowsecurity,relacl::text as acl from pg_class
        where relnamespace='las'::regnamespace order by 1`),
      columns:await rows(`select table_name,column_name,data_type,is_nullable,column_default,is_identity
        from information_schema.columns where table_schema='las' order by table_name,ordinal_position`),
      constraints:await rows(`select conname,pg_get_constraintdef(oid) from pg_constraint
        where connamespace='las'::regnamespace order by 1,2`),
      indexes:await rows("select indexdef from pg_indexes where schemaname='las' order by 1")
    };
    await db.exec(`insert into auth.users values ('${uid}','test@example.org',now());
      insert into las.profiles(user_id,nickname,is_admin) values ('${uid}','Admin',true);
      set role authenticated;`);
    assert.equal((await rows("select public.las_me()->>'accepting' as open"))[0].open,'false');
    await db.exec(`select public.las_home('enter',0);
      select public.las_grant_stones(array['${uid}'::uuid],gen_random_uuid(),10,'Test');`);
    assert.equal((await rows("select public.las_game()->>'balance' as amount"))[0].amount,'15');
    // Exercise the same named arguments as PostgREST after all migrations.
    const code=(await rows('select public.las_invite(true) as code'))[0].code;
    const member='00000000-0000-4000-8000-000000000002';
    await db.exec(`reset role;
      insert into auth.users values ('${member}','member@example.org',now());
      create or replace function auth.uid() returns uuid language sql as $$select '${member}'::uuid$$;
      set role authenticated;`);
    await db.query('select public.las_join(code => $1,nickname => $2)',[code,'研究員']);
    const profile=(await rows('select public.las_me() as profile'))[0].profile;
    assert.equal(profile.nickname,'研究員');
    assert.equal(profile.is_admin,false);
    return catalog;
  }finally{await db.close();}
}
assert.deepEqual(await inspect(true),await inspect(false));
console.log('Fresh install, re-run protection, schema, RPC permissions and balances passed');
