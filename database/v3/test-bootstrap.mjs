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
    for(const file of ['014_personal.sql','015_ranking.sql','016_community.sql','017_member_stats.sql','018_titles.sql','019_title_history.sql']){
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
    const asUser=async id=>db.exec(`reset role;
      create or replace function auth.uid() returns uuid language sql as $$select '${id}'::uuid$$;
      set role authenticated;`);
    const rpc=async expr=>(await rows('select public.'+expr+' as result'))[0].result;
    const grant=`las_send(array['${member}'::uuid],'00000000-0000-4000-8000-000000000013',10,'private','gift')`;
    await assert.rejects(rpc(grant),/admin_only/);
    await asUser(uid);
    assert.equal(await rpc(grant),1);
    assert.equal(await rpc(grant),1);
    await assert.rejects(rpc(grant.replace('gift','other')),/request_conflict/);
    assert.equal(await rpc(`las_send(array['${member}'::uuid],gen_random_uuid(),null,null,'mail')`),1);
    assert.deepEqual(await rpc('las_inbox()'),[]);
    await asUser(member);
    const inbox=await rpc('las_inbox()');
    assert.equal(inbox.length,2);
    assert(!JSON.stringify(inbox).includes('private'));
    const gift=inbox.find(x=>x.amount===10);
    assert.equal(gift.body,'gift');
    assert.equal(gift.read,false);
    assert((await rpc(`las_inbox('${gift.id}')`)).find(x=>x.id===gift.id).read);
    const beforeReplay=await rpc('las_inbox()');
    await db.exec('reset role');
    await db.exec(await readFile(new URL('016_community.sql',import.meta.url),'utf8'));
    await db.exec('set role authenticated');
    assert.deepEqual(await rpc('las_inbox()'),beforeReplay);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('017_member_stats.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('018_titles.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('019_title_history.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('020_claim_gifts.sql',import.meta.url),'utf8'));
    const titles=async (days,earned,pulls)=>(await rows(`select las.member_awards('${member}',${pulls},${days},${earned},'{}') as a`))[0].a.filter(a=>!a.hidden&&!a.ranking);
    const all=await titles(200,2000,"array(select n from generate_series(1,300) n where n<>6) || array[1]");
    assert.equal(new Set(all.filter(a=>a.unlocked).map(a=>a.name)).size,all.length);
    for(let h=100;h<=1000;h+=100){
      const hit=async units=>(await titles(0,units,"'{}'")).some(a=>a.hint==='累計'+h+'時間在室する'&&a.unlocked);
      assert(await hit(2*h));assert(!await hit(2*h-1));
    }
    for(let n=20;n<=110;n+=10){
      const hit=async count=>(await titles(0,0,`array(select n from generate_series(1,${count+1}) n where n<>6)`)).some(a=>a.hint==='仲間を'+n+'種集める'&&a.unlocked);
      assert(await hit(n));assert(!await hit(n-1));
    }
    for(const [date,label] of [['12-31','研究納め'],['01-01','研究初め']]){
      await db.exec(`insert into las.punches(user_id,entered,stamped) values ('${member}',true,'2020-${date} 00:01+09');`);
      const awards=(await rows(`select las.member_awards('${member}','{}',0,0,'{}') as a`))[0].a;
      assert(awards.some(a=>a.name===label&&a.hidden&&a.unlocked));
      await db.exec(`delete from las.punches where user_id='${member}';`);
    }
    const sample=await titles(3,9,"array_fill(1,array[10])");
    assert.deepEqual(sample.filter(a=>a.unlocked).map(a=>a.name).sort(),['はじめの一歩','三度目の入室','観察開始','運試し','抽選入門'].sort());
    await db.exec('set role authenticated');
    const game=await rpc('las_game()');
    assert.equal(game.balance,10);
    assert.deepEqual(game.milestones,[4,8,12]);
    assert(game.awards.every(x=>!x.hidden||x.unlocked));
    const directory=await rpc('las_directory()');
    assert.equal(directory.length,2);
    const me=directory.find(m=>m.self);
    assert.equal(me.titles,game.awards.filter(a=>a.unlocked).length);
    assert.deepEqual([me.week,me.previous,me.month,me.total,me.weekDays],[0,0,0,0,0]);
    assert(!JSON.stringify(directory).includes('@'));
    assert.equal(directory.filter(m=>m.self).length,1);
    for(const [hours,bonus] of [[3,0],[4,5],[8,15],[12,30]]){
      await db.exec(`reset role;set timezone='Asia/Tokyo';
        delete from las.punches where user_id='${member}';
        insert into las.punches(user_id,entered,stamped) values
        ('${member}',true,current_date-interval '1 day'),
        ('${member}',false,current_date-interval '1 day'+interval '${hours} hours');
        set role authenticated;`);
      assert.equal((await rpc('las_game()')).balance,10+5+2*hours+bonus);
    }
    await db.exec(`reset role;
      delete from las.punches where user_id='${member}';
      insert into las.punches(user_id,entered,stamped) values
        ('${member}',true,date_trunc('week',now())-interval '1 hour'),
        ('${member}',false,least(now(),date_trunc('week',now())+interval '30 minutes'));
      set role authenticated;`);
    const stats=(await rpc('las_directory()')).find(m=>m.self);
    assert.equal(stats.previous,60);
    assert.equal(stats.total,60+stats.week);
    assert(stats.week<=30);
    assert.equal(stats.titles,(await rpc('las_game()')).awards.filter(a=>a.unlocked).length);
    assert(stats.titles>=1);
    await db.exec(`reset role;
      insert into las.rank_periods(kind,since)
      select 'month',date_trunc('month',now())-n*interval '1 month' from generate_series(1,3) n;
      insert into las.rank_results(kind,since,member,minutes,place,stones)
      select kind,since,'${member}',300,case when since=date_trunc('month',now())-interval '1 month' then 2 else 1 end,0
      from las.rank_periods where kind='month';
      set role authenticated;`);
    const history=(await rpc('las_game()')).awards;
    const expired=history.find(a=>a.name==='研究室の主');
    assert.equal(expired.wins,2);
    assert.equal(expired.unlocked,false);
    assert.equal((await rpc('las_directory()')).find(m=>m.self).titles,history.filter(a=>a.unlocked||a.wins).length);
    await assert.rejects(rpc("las_game('equip',null,'研究室の主')"),/locked/);
    for(const name of ['研究の開拓者','絶対王者']){
      assert.equal((await rpc(`las_game('equip',null,'${name}')`)).title,name);
    }
    await asUser(uid);
    const adminBalance=(await rpc('las_game()')).balance;
    await rpc(`las_send(array['${member}'::uuid,'${uid}'::uuid],gen_random_uuid(),20,null,'claim')`);
    const pending=(await rpc('las_inbox()')).find(x=>x.pending);
    assert.equal((await rpc('las_game()')).balance,adminBalance);
    await asUser(member);
    const beforeClaim=(await rpc('las_game()')).balance;
    assert.equal((await rpc('las_inbox()')).find(x=>x.id===gift.id).pending,false);
    for(let i=0;i<2;i++){
      assert.equal((await rpc(`las_inbox('${pending.id}')`)).find(x=>x.id===pending.id).pending,false);
      assert.equal((await rpc('las_game()')).balance,beforeClaim+20);
    }
    await asUser(uid);
    assert.equal((await rpc('las_game()')).balance,adminBalance);
    await db.exec('reset role');
    const privacy=await readFile(new URL('021_admin_visibility.sql',import.meta.url),'utf8');
    await db.exec(privacy);
    await db.exec(privacy);
    await db.exec(`insert into las.rank_results(kind,since,member,minutes,place,stones)
      values ('month',date_trunc('month',now())-interval '1 month','${uid}',500,1,100);
      set role authenticated;`);
    assert.equal((await rpc('las_home()')).inside,true);
    await asUser(member);
    assert.deepEqual((await rpc('las_home()')).members,[]);
    assert.deepEqual((await rpc('las_game()')).badges,[]);
    assert.deepEqual((await rpc('las_directory()')).map(x=>x.self),[true]);
    const past=await rpc("las_ranking('month',1)");
    assert.deepEqual(past.rows.map(x=>x.place),[2]);
    await db.exec(`reset role;
      delete from las.punches;
      insert into las.punches(user_id,entered,stamped) values
      ('${uid}',true,now()-interval '4 hours'),('${member}',true,now()-interval '1 hour');`);
    const visible=await rows("select member,place from las.rank_scores('week',current_date-1,current_date+1)");
    assert.deepEqual(visible,[{member,place:1}]);
    await db.exec('set role authenticated');
    assert.deepEqual((await rpc('las_home()')).members,['研究員']);
    assert.deepEqual((await rpc('las_game()')).badges.map(x=>x.nickname),['研究員']);
    for(const period of ['week','month']){
      assert((await rpc(`las_ranking('${period}')`)).rows.every(x=>x.self));
    }
    await db.exec('reset role');
    const scheduleSql=await readFile(new URL('022_scheduled_delivery.sql',import.meta.url),'utf8');
    await db.exec(scheduleSql);
    await db.exec(scheduleSql);
    const trio=await readFile(new URL('023_lab_trio.sql',import.meta.url),'utf8');
    await db.exec(trio);
    await db.exec(trio);
    for(const id of [177,178,179]){
      const [result]=await rows(`select las.member_awards('${member}',array[${id}],0,0,'{}') as awards`);
      for(const name of ['主人公補正','豪運の持ち主'])assert(result.awards.some(a=>a.name===name));
    }
    await asUser(member);
    await assert.rejects(rpc('las_scheduled()'),/admin_only/);
    const booking='00000000-0000-4000-8000-000000000050';
    const mail='00000000-0000-4000-8000-000000000051';
    const cancelled='00000000-0000-4000-8000-000000000052';
    const due=new Date(Date.now()+3600000).toISOString();
    const book=`las_schedule(array['${member}'::uuid,'${uid}'::uuid],'${booking}',25,'private','scheduled','${due}')`;
    await assert.rejects(rpc(book),/admin_only/);
    await asUser(uid);
    await assert.rejects(rpc(book.replace(due,'2000-01-01')),/invalid_schedule/);
    assert.equal(await rpc(book),2);
    assert.equal(await rpc(book),2);
    await assert.rejects(rpc(book.replace('25,','26,')),/request_conflict/);
    await rpc(book.replace(booking,cancelled));
    await rpc(book.replace(booking,mail).replace('25,','null,'));
    assert.equal((await rpc('las_scheduled()')).length,3);
    await rpc(`las_cancel_schedule('${cancelled}')`);
    assert.equal((await rpc('las_scheduled()')).length,2);
    assert(!(await rpc('las_grant_history()')).some(x=>x.id===booking));
    await asUser(member);
    await assert.rejects(rpc(`las_cancel_schedule('${booking}')`),/admin_only/);
    const oldBalance=(await rpc('las_game()')).balance;
    assert(!(await rpc(`las_inbox('${booking}')`)).some(x=>x.body==='scheduled'));
    assert.equal((await rpc('las_game()')).balance,oldBalance);
    await db.exec("reset role; update las.delivery_schedule set due=now()-interval '1 second'; set role authenticated;");
    const arrived=(await rpc('las_inbox()')).filter(x=>x.body==='scheduled');
    assert.equal(arrived.length,2);
    assert(arrived.some(x=>x.id===mail&&!x.amount));
    assert(arrived.some(x=>x.id===booking&&x.pending));
    assert(!JSON.stringify(arrived).includes('private'));
    for(let i=0;i<2;i++)await rpc(`las_inbox('${booking}')`);
    assert.equal((await rpc('las_game()')).balance,oldBalance+25);
    await asUser(uid);
    await assert.rejects(rpc(`las_cancel_schedule('${booking}')`),/schedule_closed/);
    assert.equal((await rpc('las_scheduled()')).length,0);
    assert((await rpc('las_grant_history()')).some(x=>x.id===booking));
    assert((await rpc('las_inbox()')).some(x=>x.id===booking&&x.pending));
    // Compare the in-app order with the generated catalog on a disposable database.
    await db.exec(`reset role;
      insert into las.rank_periods(kind,since)
      select 'month',date_trunc('month',now())-n*interval '1 month' from generate_series(1,6) n
      on conflict do nothing;
      insert into las.rank_results(kind,since,member,minutes,place,stones)
      select 'month',date_trunc('month',now())-n*interval '1 month','${member}',600,(n+1)/2,0
      from generate_series(1,6) n on conflict(kind,since,member) do update set place=excluded.place;`);
    const collectionSql=await readFile(new URL('024_collection_titles.sql',import.meta.url),'utf8');
    await db.exec(collectionSql);
    await db.exec(collectionSql);
    const requirements=[...collectionSql.matchAll(/array\[([\d,]+)\],'([^']+)',(\d+)\)/g)];
    assert.equal(requirements.length,55);
    const checkSet=async (ids,category,expected)=>{
      const awards=(await db.query(`select las.member_awards('${member}',$1::int[],0,0,'{}') as awards`,[ids])).rows[0].awards;
      assert.deepEqual(awards.filter(a=>a.category===category&&a.unlocked).map(a=>a.name),expected);
      return awards;
    };
    const partial=await checkSet([29,29,27],'カラバリ',[]);
    assert(partial.some(a=>a.hint.includes('CommUの色違い')&&a.hint.endsWith('（1/2）')));
    await checkSet([29,31],'カラバリ',['CommUのパレット']);
    await checkSet([173,176],'ロボット×レア',['Whill・SSR制覇']);
    await checkSet([9,22,23,32,33,53,54,177,178,178],'レアリティ別',[]);
    await checkSet([9,22,23,32,33,53,54,177,178,179],'レアリティ別',['伝説の立会人']);
    await checkSet(Array.from({length:20},(_,i)=>120+i*3),'ロボット別',['プロちゃんと同じ景色']);
    const html=await readFile(new URL('../../docs/catalog.html',import.meta.url),'utf8');
    const release=await readFile(new URL('026_research.sql',import.meta.url),'utf8');
    const gameSql=release.split('function las.game_for')[1];
    const pools=[...gameSql.matchAll(/(?:\w+_pool constant int\[\] :=) array\[([\d,\s]+)\]/g)];
    assert.equal(pools.length,5);
    for(const [index,rank] of ['N','R','SR','SSR','UR'].entries()){
      const ids=[...html.matchAll(/<article data-cat="(\w+)"[^\n]*?<small>ID (\d+)<\/small>/g)]
        .filter(m=>m[1]===rank).map(m=>Number(m[2]));
      assert.deepEqual(pools[index][1].split(',').map(Number),ids);
    }
    const entries=[...html.matchAll(/<tr data-cat="([^"]+)"><td><b>No\.(\d+)<\/b><br>[^<]+<\/td><th>([^<]+)<\/th>/g)];
    assert.equal(entries.filter(m=>m[1]==='ガチャ').length,62);
    assert.equal((html.match(/カラーバリエーション（基本色を除く）/g)??[]).length,5);
    assert(!html.includes('カラバリ'));
    const calendar=[...collectionSql.matchAll(/'((?:out)?\d\d-?\d\d)',\d+\)/g)].map(m=>m[1]);
    const janEntry=async date=>db.exec(`insert into las.punches(user_id,entered,stamped)
      values ('${member}',true,'${date}+09')`);
    for(const day of [4,3,2,1]){
      await db.exec(`delete from las.punches where user_id='${member}'`);
      await janEntry('2020-01-0'+day+' 00:01');
      const awarded=(await rows(`select las.member_awards('${member}','{}',0,0,'{}') as awards`))[0].awards;
      assert.equal(awarded.some(a=>a.hiddenNo===34&&a.name==='三が日の研究者'),day<=3);
      assert.equal(awarded.some(a=>a.hiddenNo===19&&a.name==='研究初め'),day===1);
    }
    // Operation titles: hidden until discovered, permanent, no currency or attendance effects.
    const operationSql=await readFile(new URL('025_operation_titles.sql',import.meta.url),'utf8');
    await db.exec(operationSql);
    await db.exec(operationSql);
    const operationRules=(await rows('select * from las.operation_title_rules() order by seq'));
    assert.equal(operationRules.length,26);
    assert.deepEqual(operationRules.map(r=>r.seq),Array.from({length:26},(_,i)=>i+35));
    assert.equal((await rows("select count(*)::int as n from las.operation_discoveries"))[0].n,0);
    await db.exec('set role anon');
    await assert.rejects(rpc("las_discover('logo')"),/permission denied/);
    await asUser(member);
    assert.equal((await rpc('las_game()')).awards.some(a=>a.hiddenNo>=35),false);
    const before=await rpc('las_game()');
    const beforeHome=await rpc('las_home()');
    await assert.rejects(rpc("las_discover('not_a_real_action')"),/invalid_operation/);
    await assert.rejects(rpc("las_discover('operation_master')"),/invalid_operation/);
    await assert.rejects(rpc("las_discover(null)"),/invalid_operation/);
    await assert.rejects(db.query("select * from las.operation_discoveries"),/permission denied/);
    assert.deepEqual((await rpc("las_discover('logo')")).map(a=>[a.hiddenNo,a.name]),[[35,'隠されたスイッチ']]);
    assert.deepEqual(await rpc("las_discover('logo')"),[]);
    assert.equal((await rpc('las_game()')).awards.some(a=>a.hiddenNo===35&&a.unlocked),true);
    assert.equal((await rpc("las_game('equip',null,'隠されたスイッチ',null)")).title,'隠されたスイッチ');
    await assert.rejects(rpc("las_game('equip',null,'人機共生',null)"),/locked/);
    const after=await rpc('las_game()');
    for(const key of ['balance','tickets','count','owned'])assert.deepEqual(after[key],before[key]);
    assert.deepEqual((await rpc('las_home()')).recent,beforeHome.recent);
    await asUser(uid);
    assert.equal((await rpc('las_game()')).awards.some(a=>a.hiddenNo===35),false);
    const outsider='00000000-0000-4000-8000-000000000099';
    await db.exec(`reset role;insert into auth.users values ('${outsider}','outsider@example.org',now());`);
    await asUser(outsider);
    await assert.rejects(rpc("las_discover('logo')"),/not_member/);
    await db.exec(`reset role;update auth.users set email_confirmed_at=null where id='${outsider}';`);
    await asUser(outsider);
    await assert.rejects(rpc("las_discover('logo')"),/unverified_email/);
    await db.exec(`reset role;update las.profiles set suspended=true where user_id='${member}';`);
    await asUser(member);
    await assert.rejects(rpc("las_discover('pet')"),/suspended/);
    await db.exec(`reset role;update las.profiles set suspended=false where user_id='${member}';`);
    await asUser(member);
    for(const rule of operationRules.filter(r=>r.family!=='master'&&r.operation!=='logo')){
      const gained=await rpc("las_discover('"+rule.operation+"')");
      assert(gained.some(a=>a.hiddenNo===rule.seq));
    }
    const finished=await rpc('las_game()');
    assert.equal(finished.awards.filter(a=>a.hiddenNo>=35).length,26);
    assert.equal(finished.awards.some(a=>a.hiddenNo===60&&a.unlocked),true);
    await db.exec('reset role');
    await db.exec(release); await db.exec(release);
    const catalogAwards=(await db.query(`select las.member_awards('${member}',array[9,1,1,1,1,1] ||
      array(select n from generate_series(1,400) n where n<>6),9999,99999,$1::text[]) as awards`,[calendar])).rows[0].awards;
    const sections=[catalogAwards.filter(a=>!a.hidden&&!a.ranking).concat(catalogAwards.filter(a=>a.ranking&&!a.limited)),
      catalogAwards.filter(a=>a.hidden),catalogAwards.filter(a=>a.limited)];
    assert.deepEqual(entries.map(m=>[Number(m[2]),m[3]]),sections.flatMap(group=>group.map((a,i)=>[a.hiddenNo??i+1,a.name])));
    await db.exec(`update las.players set pity=49,ultra=141,rp=75 where member_id='${member}';
      insert into las.punches(user_id,entered,stamped) values ('${member}',true,now());`);
    const play=async (op='view',count=null,id=null)=>(await rows(`select las.game_for('${member}','${op}',${id},null,${count}) as g`))[0].g;
    const reward=await play('claim');
    assert(reward.received>0);
    assert.equal((await play('claim')).received,0);
    const swap=await play('exchange',reward.count,194);
    assert.equal(swap.rp,0);
    assert.equal(swap.balance,reward.balance);
    await assert.rejects(play('exchange',reward.count,194),/stale_draw/);
    await assert.rejects(play('exchange',swap.count,194),/invalid_exchange/);
    await db.exec(`insert into las.mission_claims values ('${member}','test',current_date,'test',1,100000)`);
    const preTen=await play();
    const ten=await play('ten',preTen.count);
    assert.equal(ten.balance,preTen.balance-100);
    assert.equal(ten.rp,10);
    const pool=i=>pools[i][1].split(',').map(Number);
    assert([...pool(3),...pool(4)].includes(ten.results[0]));
    assert(ten.results.some(x=>pool(4).includes(x)));
    assert([...pool(2),...pool(3),...pool(4)].includes(ten.results[9]));
    assert.equal((await play()).balance,ten.balance);
    await db.exec(`insert into las.punches(user_id,entered,stamped) select '${member}',true,now()-i*interval '1 day' from generate_series(1,100) i`);
    const voucherDraw=await play('voucher',ten.count,3);
    assert(pool(4).includes(voucherDraw.results[0])&&!ten.owned[voucherDraw.results[0]]);
    assert.equal(voucherDraw.rp,10);
    assert.equal((await play()).balance,voucherDraw.balance);
    await assert.rejects(play('voucher',voucherDraw.count,3),/low_tickets/);
    return catalog;
  }finally{await db.close();}
}
assert.deepEqual(await inspect(true),await inspect(false));
console.log('Fresh install, re-run protection, schema, RPC permissions and balances passed');
