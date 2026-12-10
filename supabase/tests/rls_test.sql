-- Tenant isolation and safeguard tests. Run against a scratch database:
--   psql -v ON_ERROR_STOP=1 -f supabase_shim.sql -f ../migrations/*.sql -f rls_test.sql
\set QUIET on
create or replace function t_ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAIL: %', msg; end if; raise notice 'ok - %', msg; end $$;
create or replace function t_err(stmt text, msg text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok - % (blocked: %)', msg, sqlerrm; return; end;
  raise exception 'FAIL (no error): %', msg;
end $$;
create or replace function t_as(uid uuid, r text default 'authenticated') returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false); perform set_config('request.jwt.claim.role', r, false); end $$;
grant execute on function t_ok(boolean, text), t_err(text, text), t_as(uuid, text) to authenticated, anon;

-- fixtures (as superuser)
insert into workspaces (id, name, is_demo, features) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Leve à Mesa', true, '{"real_sending": false}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Outra Empresa', false, '{"real_sending": false}');
insert into workspace_members values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000a', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000b', 'operator'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000c', 'viewer'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '22222222-0000-0000-0000-00000000000a', 'owner');
insert into agency_staff values ('99999999-0000-0000-0000-000000000001', 'admin');
insert into organization_agents (workspace_id, agent_id, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'revenue', 'active'), ('bbbbbbbb-0000-0000-0000-000000000002', 'revenue', 'active');
insert into customers (id, workspace_id, name, phone_e164, consent, consent_source) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Ana', '+5548990000001', 'opt_in', 'checkout_site'),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Bruno', '+5548990000002', 'opt_out', 'whatsapp'),
  ('c0000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'Carla', '+5548990000003', 'opt_in', 'balcao');
insert into message_templates (id, workspace_id, meta_name, category, status, body) values
  ('d0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'reativacao_v1', 'marketing', 'aprovado', 'Oi {{1}}');
insert into campaigns (id, workspace_id, name, objective, status, created_by, segment_rule, template_id, message_body, simulated) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Demo', 'reativacao', 'aguardando_aprovacao', 'agente', '{}', 'd0000000-0000-0000-0000-000000000001', 'Oi {{1}}', true),
  ('e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'Real', 'reativacao', 'aguardando_aprovacao', 'agente', '{}', 'd0000000-0000-0000-0000-000000000001', 'Oi {{1}}', false);
insert into integrations (workspace_id, provider, config, secret_ciphertext, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'whatsapp', '{"phone_number_id":"PN1"}', 'v1:iv:tag:ct', 'conectado');
insert into deliveries (workspace_id, campaign_id, customer_id, idempotency_key, simulated) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'e1:c1', true);
insert into job_queue (workspace_id, kind, idempotency_key) values ('aaaaaaaa-0000-0000-0000-000000000001', 'send_campaign', 'job1');

set role authenticated;

-- 1. Tenant isolation
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select count(*) from customers) = 2, 'owner A sees only workspace A customers');
select t_ok((select count(*) from workspaces) = 1, 'owner A sees only workspace A');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from customers) = 1 and (select name from customers) = 'Carla', 'owner B sees only workspace B customers');
select t_ok((select count(*) from campaigns) = 0, 'owner B cannot see workspace A campaigns');
select t_ok((select count(*) from deliveries) = 0, 'owner B cannot see workspace A deliveries');
select t_err($$insert into customers (workspace_id, name, phone_e164) values ('aaaaaaaa-0000-0000-0000-000000000001','X','+5548990000009')$$, 'owner B cannot insert into workspace A');
update customers set name = 'hacked' where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select t_as(null, 'anon');
select t_ok((select count(*) from customers) = 0, 'anonymous sees nothing');

-- 2. Roles
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok((select count(*) from customers) = 2, 'viewer can read');
select t_err($$insert into customers (workspace_id, name, phone_e164) values ('aaaaaaaa-0000-0000-0000-000000000001','X','+5548990000010')$$, 'viewer cannot write');
select t_as('11111111-0000-0000-0000-00000000000b');
select t_err($$update campaigns set status = 'agendada' where id = 'e0000000-0000-0000-0000-000000000001'$$, 'operator cannot approve a campaign');
select t_err($$update sending_rules set emergency_stop = false where true; insert into sending_rules (workspace_id) values ('aaaaaaaa-0000-0000-0000-000000000001')$$, 'operator cannot change budgets/emergency stop');
select t_err($$insert into automation_rules (workspace_id, objective, enabled, authorized_for_automatic) values ('aaaaaaaa-0000-0000-0000-000000000001','vip',true,true)$$, 'operator cannot authorize automatic mode');
select t_as('11111111-0000-0000-0000-00000000000a');
update campaigns set status = 'agendada' where id = 'e0000000-0000-0000-0000-000000000001';
select t_ok((select status = 'agendada' and approved_by = '11111111-0000-0000-0000-00000000000a' from campaigns where id = 'e0000000-0000-0000-0000-000000000001'), 'owner approves; approver recorded');
select t_ok((select count(*) from campaign_events where campaign_id = 'e0000000-0000-0000-0000-000000000001') = 1, 'status change logged');
select t_err($$update campaigns set status = 'agendada' where id = 'e0000000-0000-0000-0000-000000000002'$$, 'real (non-simulated) sending blocked until feature flag enabled');
insert into automation_rules (workspace_id, objective, enabled, authorized_for_automatic) values ('aaaaaaaa-0000-0000-0000-000000000001','vip',true,true);
select t_ok((select authorized_by = '11111111-0000-0000-0000-00000000000a' from automation_rules where objective='vip'), 'owner authorizes automatic rule; authorizer recorded');

-- 3. Secrets are not readable by clients
select t_err($$select secret_ciphertext from integrations$$, 'secret column not selectable even by owner');
select t_ok((select status from integrations where provider='whatsapp') = 'conectado', 'non-secret integration status readable by owner');
select t_as('11111111-0000-0000-0000-00000000000b');
select t_ok((select count(*) from integrations) = 0, 'operator cannot see integrations');
select t_err($$select * from job_queue$$, 'clients cannot read the job queue');
select t_err($$select claim_jobs('w1')$$, 'clients cannot claim jobs');

-- 4. Idempotency
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$insert into deliveries (workspace_id, campaign_id, customer_id, idempotency_key) values ('aaaaaaaa-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','other-key')$$, 'second delivery for same campaign+customer rejected');

-- 5. Consent ledger and sticky opt-out
select t_ok((select count(*) from consent_events where customer_id = 'c0000000-0000-0000-0000-000000000002') = 1, 'consent recorded on insert');
select t_err($$update customers set consent = 'opt_in', consent_source = 'importacao' where id = 'c0000000-0000-0000-0000-000000000002'$$, 'import cannot reverse an opt-out');
update customers set consent = 'opt_out' where id = 'c0000000-0000-0000-0000-000000000001';
select t_ok((select opt_out_at is not null from customers where id = 'c0000000-0000-0000-0000-000000000001'), 'opt-out timestamp set automatically');

-- 6. Audit log is append-only and only via log_audit
select log_audit('aaaaaaaa-0000-0000-0000-000000000001', 'teste', 'x');
select t_ok((select count(*) from audit_logs where action = 'teste') = 1, 'log_audit writes');
select t_err($$insert into audit_logs (actor_type, action) values ('user','forjado')$$, 'direct insert into audit log blocked');
select t_err($$update audit_logs set action = 'x'$$, 'audit log cannot be updated');
select t_err($$delete from audit_logs$$, 'audit log cannot be deleted');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select log_audit('aaaaaaaa-0000-0000-0000-000000000001', 'forjado', 'x')$$, 'cannot write audit entries for another workspace');

-- 7. Agency access requires explicit, audited authorization
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select count(*) from workspaces) = 2, 'agency staff see workspace metadata for administration');
select t_ok((select count(*) from customers) = 0, 'agency staff cannot read customer tables directly');
select t_err($$select * from agency_read_customers('aaaaaaaa-0000-0000-0000-000000000001')$$, 'agency read without grant blocked');
select agency_pause_agent('aaaaaaaa-0000-0000-0000-000000000001', true, 'investigação de erro');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select agent_paused from workspaces where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'agency can pause an agent');
insert into agency_access_grants (workspace_id, granted_to, granted_by, scope, reason, expires_at)
values ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000a', 'customer_data', 'suporte na importação', now() + interval '2 days');
select t_err($$insert into agency_access_grants (workspace_id, granted_to, granted_by, scope, reason, expires_at) values ('aaaaaaaa-0000-0000-0000-000000000001','99999999-0000-0000-0000-000000000001','11111111-0000-0000-0000-00000000000a','customer_data','x', now() + interval '90 days')$$, 'grants cannot exceed 30 days');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select count(*) from agency_read_customers('aaaaaaaa-0000-0000-0000-000000000001')) = 2, 'agency reads with active grant');
select t_err($$select * from agency_read_customers('bbbbbbbb-0000-0000-0000-000000000002')$$, 'grant for A does not open B');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select count(*) from audit_logs where action in ('agency_read_customers','agency_paused_agent')) = 2, 'agency actions are audited and visible to the owner');
update agency_access_grants set revoked_at = now();
select t_as('99999999-0000-0000-0000-000000000001');
select t_err($$select * from agency_read_customers('aaaaaaaa-0000-0000-0000-000000000001')$$, 'revoked grant blocks access');

-- 8. LGPD export and deletion
select t_as('11111111-0000-0000-0000-00000000000b');
select t_err($$select lgpd_export_customer('c0000000-0000-0000-0000-000000000001')$$, 'operator cannot export personal data');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select lgpd_export_customer('c0000000-0000-0000-0000-000000000001')->'cliente'->>'name') = 'Ana', 'owner exports a customer');
select lgpd_delete_customer('c0000000-0000-0000-0000-000000000001');
select t_ok((select count(*) from customers where id = 'c0000000-0000-0000-0000-000000000001') = 0, 'customer erased');
select t_ok((select count(*) from deliveries where customer_id = 'c0000000-0000-0000-0000-000000000001') = 0, 'erasure cascades to deliveries');
select t_ok((select count(*) from suppression_list where phone_e164 like 'sha256:%') = 1, 'erased phone kept only as hash in suppression list');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select lgpd_delete_customer('c0000000-0000-0000-0000-000000000002')$$, 'cannot erase customers of another workspace');

-- 8b. Weekly automations: tenant isolation and owner-only automatic execution
select t_as('11111111-0000-0000-0000-00000000000b');
insert into weekly_automations (workspace_id, name, objective, weekday, hour, segment_rule, audience_name)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Sentimos sua falta', 'reativacao', 1, 10, '{"match":"all","conditions":[]}', 'Inativos');
select t_ok((select count(*) from weekly_automations) = 1, 'operator creates an assisted weekly automation');
select t_err($$update weekly_automations set mode = 'automatico', authorized_at = now()$$, 'operator cannot authorize automatic execution');
select t_as('11111111-0000-0000-0000-00000000000a');
update weekly_automations set mode = 'automatico', authorized_at = now();
select t_ok((select authorized_by from weekly_automations) = '11111111-0000-0000-0000-00000000000a', 'owner authorization is recorded');
update weekly_automations set mode = 'assistido';
select t_ok((select authorized_at is null from weekly_automations), 'back to assisted clears the authorization');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from weekly_automations) = 0, 'other tenants cannot see automations');
select t_err($$insert into weekly_automations (workspace_id, name, objective, weekday, hour, segment_rule, audience_name) values ('aaaaaaaa-0000-0000-0000-000000000001','x','vip',2,10,'{}','x')$$, 'cannot create automations in another workspace');

-- 8c. Real workspaces: onboarding, members, import
reset role;
insert into auth.users values ('11111111-0000-0000-0000-00000000000a', 'dono@a.test'), ('33333333-0000-0000-0000-00000000000d', 'nova@leve.test'), ('99999999-0000-0000-0000-000000000001', 'staff@forma.test');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select create_workspace('Cliente X')$$, 'a regular user cannot create workspaces');
select t_as('99999999-0000-0000-0000-000000000001');
select set_config('t.ws', create_workspace('Leve Real', 'alimentacao')::text, false);
select t_ok((select count(*) from my_workspaces() where name = 'Leve Real' and role = 'owner' and real_sending = false) = 1, 'Forma staff creates a workspace and becomes owner, sending off');
select t_ok((select count(*) from sending_rules where workspace_id = current_setting('t.ws')::uuid) = 1, 'new workspace gets default sending rules');
select t_err($$select add_member(current_setting('t.ws')::uuid, 'ninguem@x.test', 'admin')$$, 'cannot add someone who never signed in');
select add_member(current_setting('t.ws')::uuid, 'NOVA@leve.test', 'admin');
select t_as('33333333-0000-0000-0000-00000000000d');
select t_ok((select count(*) from my_workspaces()) = 1, 'added admin sees the workspace');
select t_err($$select add_member(current_setting('t.ws')::uuid, 'dono@a.test', 'owner')$$, 'an admin cannot create owners');
select t_ok((select (r->>'inserted')::int = 2 and (r->>'skipped')::int = 2 from (select import_customers(current_setting('t.ws')::uuid,
  '[{"name":"Maria","phone":"+5521999990001","consent":"opt_in","consent_source":"checkout_site","stats":{"totalPurchases":3,"lifetimeSpend":210}},
    {"name":"João","phone":"+5521999990002","consent":"opt_out"},
    {"name":"Sem fone","phone":"21999"},
    {"name":"","phone":"+5521999990003"}]'::jsonb) r) q), 'import inserts valid rows and skips invalid ones');
select t_ok((select count(*) from consent_events where workspace_id = current_setting('t.ws')::uuid) = 2, 'imported consent goes to the ledger');
select t_ok((select (r->>'updated')::int = 2 from (select import_customers(current_setting('t.ws')::uuid,
  '[{"name":"Maria S.","phone":"+5521999990001","consent":"unknown"},{"name":"João","phone":"+5521999990002","consent":"opt_in","consent_source":"planilha"}]'::jsonb) r) q), 're-import updates existing customers');
select t_ok((select consent = 'opt_out' from customers where phone_e164 = '+5521999990002' and workspace_id = current_setting('t.ws')::uuid), 'a spreadsheet never reverses an opt-out');
select t_ok((select consent = 'opt_in' and name = 'Maria S.' and (imported_stats->>'totalPurchases')::int = 3 from customers where phone_e164 = '+5521999990001' and workspace_id = current_setting('t.ws')::uuid), 'unknown never overwrites a known consent; stats kept');
select t_ok((select count(*) from audit_logs where workspace_id = current_setting('t.ws')::uuid and action = 'customers.import') = 2, 'imports are audited');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select import_customers(current_setting('t.ws')::uuid, '[{"name":"X","phone":"+5521999990009"}]'::jsonb)$$, 'cannot import into another workspace');
select t_ok((select count(*) from my_workspaces() where name = 'Leve Real') = 0, 'other tenants do not see the new workspace');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_err($$select import_customers('aaaaaaaa-0000-0000-0000-000000000001', '[{"name":"X","phone":"+5521999990009"}]'::jsonb)$$, 'viewer cannot import');
select t_as(null, 'anon');
select t_ok((select count(*) from my_workspaces()) = 0, 'signed-out requests see no workspaces');

-- 8d. Orders import
select t_as('33333333-0000-0000-0000-00000000000d');
select set_config('t.c1', (select id::text from customers where workspace_id = current_setting('t.ws')::uuid and phone_e164 = '+5521999990001'), false);
select t_ok((select (r->>'inserted')::int = 2 and (r->>'skipped')::int = 1 from (select import_orders(current_setting('t.ws')::uuid, jsonb_build_array(
  jsonb_build_object('external_id','P1','customer_id',current_setting('t.c1'),'ordered_at','2026-10-01','total',100),
  jsonb_build_object('external_id','P2','customer_id',current_setting('t.c1'),'ordered_at','2026-11-01','total',50.5,'channel','site'),
  jsonb_build_object('external_id','P3','customer_id','c0000000-0000-0000-0000-000000000003','ordered_at','2026-11-01','total',10))) r) q), 'orders import; a customer of another workspace is skipped');
select t_ok((select (r->>'inserted')::int = 0 and (r->>'updated')::int = 1 and (r->>'removed')::int = 1 from (select import_orders(current_setting('t.ws')::uuid, jsonb_build_array(
  jsonb_build_object('external_id','P1','customer_id',current_setting('t.c1'),'ordered_at','2026-10-01','total',120)), array['P2']) r) q), 're-import updates by code and removes cancelled orders');
select t_ok((select count(*) = 1 and sum(total) = 120 from orders where workspace_id = current_setting('t.ws')::uuid), 'no duplicates after re-import');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select import_orders(current_setting('t.ws')::uuid, '[]'::jsonb)$$, 'cannot import orders into another workspace');
select t_ok((select count(*) from orders where workspace_id = current_setting('t.ws')::uuid) = 0, 'other tenants cannot read the orders');

-- 8e. Portal: entitlements, Control, invites, isolation
reset role;
insert into agency_staff values ('99999999-0000-0000-0000-000000000002', 'support');
insert into auth.users values ('44444444-0000-0000-0000-00000000000e', 'cliente@cafe.test');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select admin_create_workspace('{"name":"Hack"}')$$, 'customers cannot create workspaces in Control');
select t_err($$select admin_workspaces()$$, 'customers cannot list all workspaces');
select t_err($$select admin_set_agent('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'active')$$, 'customers cannot change entitlements');
select t_err($$select open_agent('aaaaaaaa-0000-0000-0000-000000000001', 'rights')$$, 'opening a non-subscribed agent is rejected by the database');
select t_ok((select open_agent('aaaaaaaa-0000-0000-0000-000000000001', 'revenue')) = '#/conta/aaaaaaaa-0000-0000-0000-000000000001', 'opening the subscribed agent returns its app');
select t_ok((select count(*) from agent_catalog) = 8, 'signed-in users can read the agent catalog');
select t_ok((select portal_workspace('aaaaaaaa-0000-0000-0000-000000000001') ->> 'name') = 'Leve à Mesa', 'portal shows own workspace');
select t_err($$select portal_workspace('bbbbbbbb-0000-0000-0000-000000000002')$$, 'portal of another tenant is rejected');
select t_ok((select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'Queremos atendimento no site')) is not null, 'customer admin requests activation');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_err($$select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'sales')$$, 'customer member (viewer) cannot request activation');
select t_ok((select count(*) from activation_requests) = 0, 'members do not see activation requests');
select t_as('99999999-0000-0000-0000-000000000002');
select set_config('t.cafe', admin_create_workspace('{"name":"Café Praiano","industry":"food","language":"en","timezone":"America/Sao_Paulo","currency":"BRL"}')::text, false);
select t_ok((select count(*) from workspace_members where workspace_id = current_setting('t.cafe')::uuid) = 0, 'Forma operator creates a workspace without becoming a member');
select t_ok((select count(*) from customers where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0, 'Forma staff still cannot read customer data');
select t_err($$select admin_set_agent(current_setting('t.cafe')::uuid, 'support', 'active')$$, 'a coming-soon agent cannot be activated');
select admin_set_agent(current_setting('t.cafe')::uuid, 'revenue', 'active', 1500, 790, 'BRL');
select t_ok((select monthly_fee = 790 and status = 'active' from organization_agents where workspace_id = current_setting('t.cafe')::uuid and agent_id = 'revenue'), 'operator activates Revenue with custom pricing');
select admin_invite(current_setting('t.cafe')::uuid, 'Cliente@Cafe.test', 'owner');
select t_ok((select count(*) from activation_requests where status = 'pending') = 1, 'Control sees activation requests');
select t_ok((select mrr = 790 and jsonb_array_length(agents) = 1 from admin_workspaces() where id = current_setting('t.cafe')::uuid), 'Control table: MRR and agents');
select t_ok((select count(*) from admin_activity() where action in ('workspace.create','agent.active','member.invited')) >= 3, 'administrative actions are audited');
reset role;
insert into auth.users (id, email, email_confirmed_at) values ('44444444-0000-0000-0000-00000000000f', 'cliente@cafe.test', null);
set role authenticated;
select t_as('44444444-0000-0000-0000-00000000000f');
select set_config('request.jwt.claim.email', 'cliente@cafe.test', false);
select t_ok((select count(*) from my_pending_invites()) = 0, 'unconfirmed account with the invited e-mail does not see the invitation');
select t_ok((select accept_my_invites()) = 0, 'unconfirmed account with the invited e-mail cannot accept it');
select t_as('44444444-0000-0000-0000-00000000000e');
select t_ok((select workspace_name from my_pending_invites()) = 'Café Praiano', 'invited person sees which company invited them');
select t_ok((select accept_my_invites()) = 1, 'invited customer joins on first sign-in');
select t_ok((select count(*) from my_pending_invites()) = 0, 'accepted invitation no longer pending');
select t_ok((select (portal_workspace(current_setting('t.cafe')::uuid) ->> 'role') = 'owner'), 'invited customer is the workspace owner');
select t_ok((select count(*) from notifications where workspace_id = current_setting('t.cafe')::uuid) = 1, 'customer sees the activation notification');
select t_ok((select count(*) from customers) = 0 and (select count(*) from workspaces) = 1, 'new customer sees only their own workspace');
select t_err($$select open_agent('aaaaaaaa-0000-0000-0000-000000000001', 'revenue')$$, 'cannot open an agent of another workspace');
insert into customers (workspace_id, name, phone_e164) values (current_setting('t.cafe')::uuid, 'Cliente Café', '+5521999998888');
select t_ok((select count(*) from customers) = 1, 'customer writes Revenue data while Revenue is active');
select set_config('request.jwt.claim.email', '', false);
select t_as('99999999-0000-0000-0000-000000000002');
select admin_set_agent(current_setting('t.cafe')::uuid, 'revenue', 'suspended');
select t_as('44444444-0000-0000-0000-00000000000e');
select t_ok((select count(*) from customers) = 0, 'suspending Revenue cuts access to its data immediately');
select t_err($$select open_agent(current_setting('t.cafe')::uuid, 'revenue')$$, 'suspended agent cannot be opened');
select t_err($$insert into customers (workspace_id, name, phone_e164) values (current_setting('t.cafe')::uuid, 'X', '+5521999997777')$$, 'suspended agent cannot receive data');
select t_ok((select count(*) from usage_events) = 0 and (select count(*) from billing_records) >= 0, 'customers never see Forma usage costs');
select t_as('99999999-0000-0000-0000-000000000002');
select t_err($$insert into agent_catalog (id, name, tagline) values ('fake', 'Fake', 'x')$$, 'operators cannot edit the agent registry');
select t_as('99999999-0000-0000-0000-000000000001');
insert into agent_catalog (id, name, tagline) values ('scheduling', 'Scheduling', 'Book appointments for you.');
select t_ok((select availability = 'coming_soon' and health = 'not_operational' from agent_catalog where id = 'scheduling'), 'a newly registered agent is never operational by default');

-- 8f. Rights + Contract Intelligence (Phase 2)
reset role;
insert into organization_agents (workspace_id, agent_id, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'rights', 'active'), ('aaaaaaaa-0000-0000-0000-000000000001', 'contract-intelligence', 'active'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'rights', 'active');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select agent_access('aaaaaaaa-0000-0000-0000-000000000001', 'rights')) = 'owner', 'agent_access returns the caller role');
select t_err($$select agent_access('bbbbbbbb-0000-0000-0000-000000000002', 'rights')$$, 'agent_access rejects another tenant');
insert into rights_assets (id, workspace_id, name) values ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Bolsa Linha Verão');
select t_ok((select created_by = '11111111-0000-0000-0000-00000000000a' from rights_assets), 'asset creator is recorded from the token');
insert into rights_asset_images (id, workspace_id, asset_id, storage_path, sha256, pdq, pdq_quality) values
  ('f2000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001',
   'aaaaaaaa-0000-0000-0000-000000000001/rights/a.jpg', repeat('a', 64), repeat('0', 256)::bit(256), 90);
select t_err($$insert into rights_asset_images (workspace_id, asset_id, storage_path, sha256, pdq, pdq_quality, embedding) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001/rights/b.jpg', repeat('b', 64), repeat('0', 256)::bit(256), 90, '{1,2}')$$, 'users cannot write embeddings');
select t_err($$insert into rights_asset_images (workspace_id, asset_id, storage_path, sha256, pdq, pdq_quality) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002/rights/x.jpg', repeat('b', 64), repeat('0', 256)::bit(256), 90)$$, 'storage path must belong to the workspace');
insert into rights_candidates (id, workspace_id, source, url, pdq, pdq_quality) values
  ('f3000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'manual_link', 'https://example.test/item', (repeat('1', 10) || repeat('0', 246))::bit(256), 80),
  ('f3000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'manual_upload', null, (repeat('1', 128) || repeat('0', 128))::bit(256), 80);
select t_err($$insert into rights_candidates (workspace_id, source, url) values ('aaaaaaaa-0000-0000-0000-000000000001', 'mercadolivre', 'https://fake.test')$$, 'users cannot fabricate discovery results');
select t_err($$insert into rights_candidates (workspace_id, source, url, raw) values ('aaaaaaaa-0000-0000-0000-000000000001', 'manual_link', 'https://x.test', '{"fake":true}')$$, 'users cannot attach provider metadata');
select t_ok((select verdict from rights_matches('aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000001')) = 'same_image', 'PDQ distance 10 is a same-image match');
select t_ok((select pdq_distance from rights_matches('aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000002')) = 128 and (select verdict from rights_matches('aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000002')) = 'different', 'PDQ distance 128 is different');
update rights_candidates set status = 'investigating' where id = 'f3000000-0000-0000-0000-000000000001';
select t_ok((select status from rights_candidates where id = 'f3000000-0000-0000-0000-000000000001') = 'investigating', 'status of a candidate can change');
select t_err($$update rights_candidates set url = 'https://other.test' where id = 'f3000000-0000-0000-0000-000000000001'$$, 'candidate evidence cannot be edited');
insert into rights_investigations (id, workspace_id, candidate_id, asset_id) values ('f4000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001');
select t_err($$insert into rights_drafts (workspace_id, investigation_id, body, model) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'x', 'claude')$$, 'users cannot insert drafts labelled as AI');
reset role;
insert into rights_drafts (id, workspace_id, investigation_id, body, model) values ('f5000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'Draft notice', 'claude-test');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$update rights_drafts set status = 'sent_manually' where id = 'f5000000-0000-0000-0000-000000000001'$$, 'a draft must be approved before it is marked as sent');
update rights_drafts set status = 'approved' where id = 'f5000000-0000-0000-0000-000000000001';
select t_ok((select approved_by = '11111111-0000-0000-0000-00000000000a' and approved_at is not null from rights_drafts), 'approval records who approved and when');
-- Rights Phase 1: review decisions, case fields, evidence, timeline.
select t_ok((select case_number from rights_investigations where id = 'f4000000-0000-0000-0000-000000000001') = 1, 'cases get a sequential number per workspace');
select t_ok((select assigned_to = '11111111-0000-0000-0000-00000000000a' from rights_investigations where id = 'f4000000-0000-0000-0000-000000000001'), 'a new case is assigned to whoever opened it');
update rights_candidates set status = 'authorized', review_reason = 'Revendedor autorizado' where id = 'f3000000-0000-0000-0000-000000000002';
select t_ok((select reviewed_by = '11111111-0000-0000-0000-00000000000a' and reviewed_at is not null from rights_candidates where id = 'f3000000-0000-0000-0000-000000000002'), 'review decision records who and when');
update rights_candidates set reviewed_by = '22222222-0000-0000-0000-00000000000a' where id = 'f3000000-0000-0000-0000-000000000002';
select t_ok((select reviewed_by = '11111111-0000-0000-0000-00000000000a' from rights_candidates where id = 'f3000000-0000-0000-0000-000000000002'), 'reviewer cannot be forged');
select t_err($$update rights_candidates set match_type = 'full' where id = 'f3000000-0000-0000-0000-000000000002'$$, 'match type is set by the provider only');
select t_err($$update rights_candidates set status = 'removed' where id = 'f3000000-0000-0000-0000-000000000002'$$, 'there is no unverified removed status');
select t_ok((select count(*) from rights_events where candidate_id = 'f3000000-0000-0000-0000-000000000002' and kind = 'review') = 1, 'review decisions land on the timeline');
update rights_investigations set priority = 'high', status = 'in_review', title = 'Caso teste' where id = 'f4000000-0000-0000-0000-000000000001';
update rights_investigations set case_number = 99 where id = 'f4000000-0000-0000-0000-000000000001';
select t_ok((select case_number from rights_investigations where id = 'f4000000-0000-0000-0000-000000000001') = 1, 'case number cannot be changed');
select t_err($$update rights_investigations set candidate_id = 'f3000000-0000-0000-0000-000000000002' where id = 'f4000000-0000-0000-0000-000000000001'$$, 'the origin of a case cannot be changed');
select t_err($$update rights_investigations set assigned_to = '22222222-0000-0000-0000-00000000000a' where id = 'f4000000-0000-0000-0000-000000000001'$$, 'cases can only be assigned to workspace members');
insert into rights_evidence (workspace_id, investigation_id, kind, storage_path, sha256, mime, bytes) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'screenshot', 'aaaaaaaa-0000-0000-0000-000000000001/rights/ev.png', repeat('e', 64), 'image/png', 100);
insert into rights_evidence (workspace_id, investigation_id, kind, url) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'link', 'https://loja.test/item');
select t_ok((select count(*) from rights_evidence where created_by = '11111111-0000-0000-0000-00000000000a') = 2, 'evidence is stored with its author');
select t_err($$insert into rights_evidence (workspace_id, investigation_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'screenshot')$$, 'file evidence needs a stored file and a hash');
select t_err($$insert into rights_evidence (workspace_id, investigation_id, kind, storage_path, sha256) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f4000000-0000-0000-0000-000000000001', 'file', 'bbbbbbbb-0000-0000-0000-000000000002/rights/x.pdf', repeat('e', 64))$$, 'evidence files must live in the workspace folder');
update rights_evidence set note = 'changed';
delete from rights_evidence;
select t_ok((select count(*) from rights_evidence) = 2 and (select count(*) from rights_evidence where note = 'changed') = 0, 'evidence cannot be edited or deleted by users');
select t_err($$insert into rights_events (workspace_id, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', 'case_closed')$$, 'users cannot write timeline events');
select t_ok((select count(*) from rights_events where investigation_id = 'f4000000-0000-0000-0000-000000000001' and kind in ('case_opened','case_updated','evidence_added')) >= 4, 'case changes and evidence land on the timeline');
insert into rights_candidates (id, workspace_id, source, url, logo, match_type, last_seen_at) values ('f3000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'manual_link', 'https://www.Loja.test/p?x=1', '{"logos":[]}', 'full', now());
select t_ok((select logo is null and match_type = 'manual' and last_seen_at is null and domain = 'loja.test' from rights_candidates where id = 'f3000000-0000-0000-0000-000000000009'), 'manual findings cannot carry provider fields; domain is derived');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_err($$insert into rights_assets (workspace_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'X')$$, 'viewer cannot create assets');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from rights_assets) = 0 and (select count(*) from rights_candidates) = 0 and (select count(*) from rights_drafts) = 0, 'other tenant sees none of the Rights data');
select t_err($$select * from rights_matches('aaaaaaaa-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000001')$$, 'other tenant cannot run matches');
select t_err($$select agent_access('bbbbbbbb-0000-0000-0000-000000000002', 'contract-intelligence')$$, 'unsubscribed agent is rejected even for own workspace');
select t_as('11111111-0000-0000-0000-00000000000a');
insert into ci_documents (id, workspace_id, title, storage_path, mime, bytes, sha256, extraction_status, pages) values
  ('f6000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Contrato v1', 'aaaaaaaa-0000-0000-0000-000000000001/ci/v1.pdf', 'application/pdf', 1000, repeat('c', 64), 'done', 99);
select t_ok((select extraction_status = 'pending' and pages is null and uploaded_by = '11111111-0000-0000-0000-00000000000a' from ci_documents), 'uploaded documents start pending; users cannot claim extraction');
select t_err($$insert into ci_pages (document_id, workspace_id, page, text, method) values ('f6000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'fake', 'claude_ocr')$$, 'users cannot write extracted text');
select t_err($$insert into ci_questions (workspace_id, document_ids, question, answer, model) values ('aaaaaaaa-0000-0000-0000-000000000001', '{}', 'q?', 'fake', 'claude')$$, 'users cannot fabricate AI answers');
select t_err($$update ci_documents set extraction_status = 'done' where id = 'f6000000-0000-0000-0000-000000000001'$$, 'users cannot mark documents as extracted');
select t_err($$insert into ci_comparisons (workspace_id, base_document_id, revised_document_id, side, result) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000001', 'neutral', '{}')$$, 'users cannot write comparisons or AI analyses');
reset role;
insert into ci_documents (id, workspace_id, title, storage_path, mime, bytes, sha256, extraction_status, pages) values
  ('f6000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'v2', 'aaaaaaaa-0000-0000-0000-000000000001/ci/b.pdf', 'application/pdf', 10, repeat('d', 64), 'done', 1);
insert into ci_comparisons (id, workspace_id, base_document_id, revised_document_id, side, result, focus, concerns)
  values ('f7000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000002', 'neutral', '{}', '{multas,prazos}', 'Verifique multas');
select t_err($$insert into ci_comparisons (workspace_id, base_document_id, revised_document_id, side, result, focus) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-000000000002', 'neutral', '{}', '{hack}')$$, 'only known focus topics are stored');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select side = 'neutral' and focus = '{multas,prazos}' from ci_comparisons where id = 'f7000000-0000-0000-0000-000000000001'), 'impartial perspective and focus topics are stored');
update ci_comparisons set explanations = '{"supplier":{"explanation":"fake"}}', side = 'client' where id = 'f7000000-0000-0000-0000-000000000001';
select t_ok((select explanations = '{}'::jsonb and side = 'neutral' from ci_comparisons where id = 'f7000000-0000-0000-0000-000000000001'), 'users cannot forge AI analyses or edit comparisons directly');
update ci_documents set title = 'Contrato versão 1' where id = 'f6000000-0000-0000-0000-000000000001';
select t_ok((select title from ci_documents where id = 'f6000000-0000-0000-0000-000000000001') = 'Contrato versão 1', 'document title can be edited');
reset role;
update organization_agents set status = 'suspended' where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and agent_id = 'contract-intelligence';
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select count(*) from ci_documents) = 0, 'suspending Contract Intelligence cuts access to its documents');
select t_ok((select count(*) from rights_assets) = 1, 'Rights stays available while active');

-- 8g. Workspace logo
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select set_workspace_logo('aaaaaaaa-0000-0000-0000-000000000001', 'data:image/png;base64,iVBORw0KGgo=');
select t_ok((select workspace_logo('aaaaaaaa-0000-0000-0000-000000000001')) like 'data:image/png;base64,%', 'owner sets and reads the workspace logo');
select t_err($$select set_workspace_logo('aaaaaaaa-0000-0000-0000-000000000001', 'javascript:alert(1)')$$, 'only image data URLs are accepted');
select t_err($$select set_workspace_logo('aaaaaaaa-0000-0000-0000-000000000001', 'https://evil.test/x.png')$$, 'remote logo URLs are rejected');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_err($$select set_workspace_logo('aaaaaaaa-0000-0000-0000-000000000001', null)$$, 'members cannot change the logo');
select t_ok((select workspace_logo('aaaaaaaa-0000-0000-0000-000000000001')) is not null, 'members can see the logo');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select workspace_logo('aaaaaaaa-0000-0000-0000-000000000001')$$, 'other tenants cannot read the logo');
select t_as('99999999-0000-0000-0000-000000000002');
select set_workspace_logo('aaaaaaaa-0000-0000-0000-000000000001', null);
select t_ok((select workspace_logo('aaaaaaaa-0000-0000-0000-000000000001')) is null, 'Forma staff can remove a logo');

-- 9. Job queue (service role)
reset role;
select t_ok((select count(*) from claim_jobs('worker-1')) = 1, 'worker claims queued job');
select t_ok((select count(*) from claim_jobs('worker-2')) = 0, 'claimed job is not handed to a second worker');
-- 10. Site assistant funnel: service role counts, only Forma staff read, nobody else touches it
select widget_track('leveamesa', 'chat_open'); select widget_track('leveamesa', 'chat_open'); select widget_track('leveamesa', 'order_whatsapp', 169.5);
select t_ok((select n from widget_events_daily where event = 'chat_open') = 2 and (select value from widget_events_daily where event = 'order_whatsapp') = 169.5, 'funnel counters increment per day');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select widget_track('leveamesa', 'chat_open')$$, 'customers cannot write funnel counters');
select t_err($$select * from widget_stats('leveamesa', 30)$$, 'customers cannot read the funnel');
select t_err($$select * from widget_events_daily$$, 'funnel table is closed to users');
select t_err($$select * from widget_catalogs$$, 'menu table is closed to users');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select sum(n) from widget_stats('leveamesa', 30)) = 3, 'Forma staff reads the funnel');
reset role;
insert into widget_clients values ('leveamesa', 'aaaaaaaa-0000-0000-0000-000000000001', 'https://www.leveamesa.com.br');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok((select jsonb_array_length(workspace_site_assistant('aaaaaaaa-0000-0000-0000-000000000001', 30) -> 'rows')) = 2, 'members of the owning workspace see its site funnel');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select workspace_site_assistant('aaaaaaaa-0000-0000-0000-000000000001', 30)$$, 'another customer cannot see the funnel');
select t_ok(workspace_site_assistant('bbbbbbbb-0000-0000-0000-000000000002', 30) is null, 'a workspace without a site assistant gets nothing');
reset role;
select t_err($$insert into organization_agents (workspace_id, agent_id, status) values ('aaaaaaaa-0000-0000-0000-000000000001', 'site', 'active')$$, 'site. can no longer be activated as a separate agent');
insert into organization_agents (workspace_id, agent_id, status, migrated_from) values ('aaaaaaaa-0000-0000-0000-000000000001', 'sales', 'active', 'site');
insert into organization_agents (workspace_id, agent_id, status) values ('aaaaaaaa-0000-0000-0000-000000000001', 'site', 'migrated');
select t_err($$update organization_agents set status = 'active' where agent_id = 'site'$$, 'a migrated site. row cannot be reactivated');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select open_agent('aaaaaaaa-0000-0000-0000-000000000001', 'site')) = '#/workspace/sales?org=aaaaaaaa-0000-0000-0000-000000000001', 'old site. links open the sales. page through the sales. entitlement');
select t_ok((workspace_site_assistant('aaaaaaaa-0000-0000-0000-000000000001', 30) ? 'menu'), 'site page includes the menu status');
reset role;
-- 11. Workspace overview, commercial events, interest requests
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok(not ((workspace_overview('aaaaaaaa-0000-0000-0000-000000000001', 30) -> 'agents') ? 'site'), 'legacy overview no longer lists site. as an agent');
select t_ok(jsonb_array_length(workspace_overview('aaaaaaaa-0000-0000-0000-000000000001', 30) -> 'estimated') = 0, 'no estimates without a documented method');
select t_err($$select workspace_overview('bbbbbbbb-0000-0000-0000-000000000002', 30)$$, 'overview of another tenant is rejected');
select log_commercial_event('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'agent_viewed');
select log_commercial_event('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'agent_viewed');
select t_err($$select log_commercial_event('bbbbbbbb-0000-0000-0000-000000000002', 'support', 'agent_viewed')$$, 'commercial events only for own workspace');
select t_err($$select log_commercial_event('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'activation_requested')$$, 'activation events cannot be faked');
select t_ok((select count(*) from commercial_events) = 0, 'customers cannot read commercial events');
select t_err($$select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'x')$$, 'viewers cannot request agents');
select t_as('11111111-0000-0000-0000-00000000000a');
select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'support', 'Queremos qualificar leads');
select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'support', null);
select t_ok((select count(*) from activation_requests where agent_id = 'support' and status = 'pending') = 1 and (select kind from activation_requests where agent_id = 'support') = 'interest' and (select message from activation_requests where agent_id = 'support') = 'Queremos qualificar leads', 'in-development agents register interest once, keeping the context');
select t_ok((portal_workspace('aaaaaaaa-0000-0000-0000-000000000001') -> 'agents' -> 0) ? 'monthly_fee', 'owners see their commercial terms');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok(not ((portal_workspace('aaaaaaaa-0000-0000-0000-000000000001') -> 'agents' -> 0) ? 'monthly_fee'), 'viewers do not see prices');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select count(*) from commercial_events where event = 'agent_viewed') = 1 and (select count(*) from commercial_events where event = 'interest_registered' and agent_id = 'support') >= 2, 'Forma staff sees deduplicated interest events');
reset role;
-- 12. Forma Impact Engine (site. capability now inside sales.)
reset role;
insert into widget_catalogs (client, products, fetched_at, status) values ('leveamesa', '[{"id":"1","url":"https://www.leveamesa.com.br/p1","name":"Prato 1","price":32},{"id":"2","url":"https://www.leveamesa.com.br/p2","name":"Prato 2","price":40.5}]', now(), 'ok')
  on conflict (client) do update set products = excluded.products;
select t_ok((impact_site_event('leveamesa', 'abcdef0123456789', 'chat_open') ->> 'new')::boolean, 'site event recorded');
select t_ok(not (impact_site_event('leveamesa', 'abcdef0123456789', 'chat_open') ->> 'new')::boolean, 'same visit, same step is counted once');
select impact_site_event('leveamesa', 'abcdef0123456789', 'item_added');
select impact_site_event('leveamesa', 'abcdef0123456789', 'order_built', '[{"id":"p1","qty":2},{"id":"p2","qty":1}]');
select impact_site_event('leveamesa', 'abcdef0123456789', 'order_whatsapp', '[{"id":"p1","qty":2,"price":1},{"id":"p2","qty":1}]');
select t_ok((select value from impact_events where event_type = 'whatsapp_order_click') = 104.5, 'cart value comes from the recorded menu, not from the browser');
select impact_site_event('leveamesa', '1111111111111111', 'order_whatsapp', '[{"id":"nope","qty":1}]');
select t_ok((select value is null from impact_events where event_type = 'whatsapp_order_click' and metadata->>'visit' = '1111111111111111'), 'unknown dishes leave the value unavailable instead of guessing');
select t_ok((impact_site_event('leveamesa', 'not a visit', 'chat_open') ->> 'ok')::boolean is false, 'malformed visit ids are rejected');
select t_ok((impact_site_event('unknown-client', 'abcdef0123456789', 'chat_open') ->> 'ok')::boolean is false, 'unknown sites are rejected');
select t_ok((impact_site_event('leveamesa', 'abcdef0123456789', 'purchase_completed') ->> 'ok')::boolean is false, 'event types outside the model are rejected');
select t_err($$select impact_record('aaaaaaaa-0000-0000-0000-000000000001', 'sales', 'sale_completed', now(), 'server', 'x:1')$$, 'impact_record refuses unknown event types');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select impact_site_event('leveamesa', 'abcdef0123456789', 'chat_open')$$, 'customers cannot write site events');
select t_err($$select impact_record('aaaaaaaa-0000-0000-0000-000000000001', 'sales', 'order_built', now(), 'server', 'x:2')$$, 'customers cannot write impact events');
select t_ok((select count(*) from impact_events) = 0, 'customers cannot read raw impact events');
select t_ok((select (x->>'value')::numeric from jsonb_array_elements(workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now() + interval '1 minute') -> 'agents' -> 'sales' -> 'metrics') x where x->>'id' = 'cart_value') = 104.5, 'members see the forwarded cart value');
select t_ok((select (x->>'value')::numeric from jsonb_array_elements(workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now() + interval '1 minute') -> 'agents' -> 'sales' -> 'metrics') x where x->>'id' = 'conversation_to_whatsapp') = 100, 'conversion uses the same visit denominator');
select t_ok((select (site_dashboard('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now() + interval '1 minute') -> 'funnel' ->> 'opened')::int) = 1, 'site dashboard funnel counts distinct visits');
select t_ok(jsonb_array_length(site_dashboard('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now() + interval '1 minute') -> 'orders') = 2, 'prepared orders listed anonymously');
select t_ok(exists (select 1 from jsonb_array_elements(workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now()) -> 'agents' -> 'revenue' -> 'metrics') x where x->>'id' = 'tracked_clicks' and x->'value' = 'null'::jsonb and x->>'reason' = 'not_instrumented'), 'click metrics marked as not instrumented, never zero');
reset role;
update integrations set status = 'desconectado' where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and provider = 'whatsapp';
set role authenticated;
select t_ok(exists (select 1 from jsonb_array_elements(workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now()) -> 'agents' -> 'revenue' -> 'metrics') x where x->>'id' = 'messages_sent' and x->'value' = 'null'::jsonb and x->>'reason' = 'whatsapp_not_connected'), 'revenue message metrics are unavailable without the WhatsApp connection');
reset role;
update integrations set status = 'conectado' where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and provider = 'whatsapp';
set role authenticated;
select t_ok(not (workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now()) -> 'agents' ? 'site'), 'retired site. is not shown next to sales.');
select t_err($$select request_activation('aaaaaaaa-0000-0000-0000-000000000001', 'site', null)$$, 'retired agents cannot be requested');
select t_ok((select count(*) from organization_agents where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and agent_id in ('site','sales') and status = 'active') = 1, 'exactly one active product for the website assistant (no double billing)');
select t_ok((select availability from agent_catalog where id = 'sales') = 'available' and (select availability from agent_catalog where id = 'support') = 'coming_soon', 'catalog only sells what operates');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_err($$select workspace_impact('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now())$$, 'impact of another tenant is rejected');
select t_err($$select site_dashboard('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '30 days', now())$$, 'site dashboard of another tenant is rejected');
select t_err($$select impact_agent_metrics('aaaaaaaa-0000-0000-0000-000000000001', 'sales', now() - interval '30 days', now())$$, 'agent metrics of another tenant are rejected');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select count(*) from impact_events where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and agent_id = 'sales') = 5, 'Forma staff reads the deduplicated event log');
reset role;
select t_ok((select count(*) from impact_events where event_type = 'match_found') = (select count(*) from rights_candidates) and (select count(*) from rights_candidates) > 0, 'rights matches register impact events through the trigger');
select t_ok((select count(*) from impact_events where event_type = 'match_reviewed') = (select count(*) from rights_candidates where reviewed_at is not null), 'reviews register once per match');
select t_ok((select count(*) from impact_events where event_type = 'investigation_opened') = (select count(*) from rights_investigations), 'investigations register impact events');
select t_ok((select count(*) from impact_events where event_type = 'comparison_completed') = (select count(*) from ci_comparisons), 'contract comparisons register impact events');
reset role;

-- prospects from the public site
select t_as(null, 'anon');
set role anon;
select t_ok((submit_prospect('{"kind":"signup","name":"Ana Teste","email":"ana@empresa.test","company":"Empresa X","agents":["sales","nope"],"lang":"pt","consent":true}')->>'ok')::boolean, 'anon can submit a prospect through the RPC');
select t_err($$select submit_prospect('{"kind":"contact","name":"Ana","email":"ana@empresa.test","consent":false}')$$, 'prospect without consent is rejected');
select t_err($$select submit_prospect('{"kind":"contact","name":"Ana","email":"not-an-email","consent":true}')$$, 'invalid e-mail is rejected');
select t_err($$select * from prospects$$, 'anon cannot read prospects');
select t_err($$insert into prospects (kind,name,email,consent) values ('contact','X Y','x@y.test',true)$$, 'anon cannot insert directly');
select submit_prospect('{"kind":"contact","name":"Ana Teste","email":"ana@empresa.test","message":"oi","consent":true}');
select submit_prospect('{"kind":"contact","name":"Ana Teste","email":"ana@empresa.test","message":"oi","consent":true}');
select t_err($$select submit_prospect('{"kind":"contact","name":"Ana Teste","email":"ANA@empresa.test","consent":true}')$$, 'per-email rate limit');
select t_ok((submit_prospect('{"kind":"contact","name":"Bot","email":"bot@spam.test","hp":"x","consent":true}')->>'ok')::boolean, 'honeypot is accepted silently');
reset role;
select t_ok((select count(*) from prospects) = 3 and not exists (select 1 from prospects where email = 'bot@spam.test'), 'honeypot submissions are not stored');
select t_ok((select agents from prospects where kind = 'signup') = array['sales'], 'only known agent ids are kept');
select t_as('11111111-0000-0000-0000-00000000000a');
set role authenticated;
select t_ok((select count(*) from prospects) = 0, 'customers cannot see prospects');
update prospects set status = 'contacted';
reset role;
select t_ok((select count(*) from prospects where status = 'new') = 3, 'customers cannot update prospects');
select t_as('99999999-0000-0000-0000-000000000001');
set role authenticated;
select t_ok((select count(*) from prospects) = 3, 'Forma staff reads prospects');
update prospects set status = 'contacted', notes = 'liguei' where kind = 'signup';
select t_err($$update prospects set email = 'x@y.test'$$, 'staff cannot rewrite what the prospect submitted');
reset role;
select t_ok((select status from prospects where kind = 'signup') = 'contacted' and (select updated_by from prospects where kind = 'signup') = '99999999-0000-0000-0000-000000000001', 'staff status updates are attributed');
select t_as('11111111-0000-0000-0000-00000000000a');
set role authenticated;
select t_err($$select * from list_prospects()$$, 'customers cannot list prospects via RPC');
select t_err($$select update_prospect((select id from prospects limit 1), 'won', null)$$, 'customers cannot update prospects via RPC');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok((select count(*) from list_prospects()) = 3 and (select count(*) from list_prospects('contacted')) = 1, 'staff lists and filters prospects');
select update_prospect((select id from prospects where kind = 'signup'), 'qualified', 'retornar terça');
select t_ok((select status from prospects where kind = 'signup') = 'qualified', 'staff updates a prospect via RPC');
select t_err($$select update_prospect((select id from prospects where kind = 'signup'), 'paid', null)$$, 'unknown status is rejected');
reset role;

-- ───────────── Rights MVP ─────────────
select t_as('11111111-0000-0000-0000-00000000000a');
set role authenticated;
select t_err($$update rights_candidates set suggested_type = 'counterfeit' where id = 'f3000000-0000-0000-0000-000000000001'$$, 'users cannot write the server suggestion');
select t_err($$update rights_candidates set removed_verified_at = now() where id = 'f3000000-0000-0000-0000-000000000001'$$, 'users cannot claim a server-verified removal');
update rights_candidates set violation_type = 'counterfeit', clip_similarity = 0.91, clip_model = 'clip-test' where id = 'f3000000-0000-0000-0000-000000000001';
select t_ok((select violation_type = 'counterfeit' and clip_similarity > 0.9 from rights_candidates where id = 'f3000000-0000-0000-0000-000000000001'), 'a person sets the violation type; the browser stores CLIP similarity');
select t_ok((select count(*) from rights_events where candidate_id = 'f3000000-0000-0000-0000-000000000001' and kind = 'type_set') = 1, 'violation type decisions land on the timeline');
insert into rights_candidates (id, workspace_id, source, url, suggested_type, confidence) values ('f3000000-0000-0000-0000-0000000000a9', 'aaaaaaaa-0000-0000-0000-000000000001', 'manual_link', 'https://m.test/1', 'counterfeit', 99);
select t_ok((select suggested_type is null and confidence is null from rights_candidates where id = 'f3000000-0000-0000-0000-0000000000a9'), 'manual findings cannot pre-fill server signals');
select t_err($$update rights_investigations set enforcement_status = 'filed' where id = 'f4000000-0000-0000-0000-000000000001'$$, 'a notice must be approved before it is filed');
update rights_investigations set enforcement_status = 'approved', platform = 'mercadolivre' where id = 'f4000000-0000-0000-0000-000000000001';
update rights_investigations set enforcement_status = 'filed' where id = 'f4000000-0000-0000-0000-000000000001';
select t_ok((select filed_at is not null from rights_investigations where id = 'f4000000-0000-0000-0000-000000000001'), 'filing records the date');
select t_err($$update rights_investigations set removal_check = '{"result":"gone"}' where id = 'f4000000-0000-0000-0000-000000000001'$$, 'removal checks are written by the server only');
insert into rights_settings (workspace_id, weekly_scan, monthly_budget_usd) values ('aaaaaaaa-0000-0000-0000-000000000001', true, 30);
select t_ok((select updated_by = '11111111-0000-0000-0000-00000000000a' from rights_settings), 'settings changes are attributed');
select t_err($$insert into rights_settings (workspace_id) values ('bbbbbbbb-0000-0000-0000-000000000002')$$, 'settings of another tenant cannot be written');
select t_err($$update rights_settings set monthly_budget_usd = 5000$$, 'budget has a hard ceiling');
insert into rights_authorized (workspace_id, kind, value) values ('aaaaaaaa-0000-0000-0000-000000000001', 'domain', 'https://www.Revenda-Oficial.com.br/loja');
select t_ok((select value from rights_authorized) = 'revenda-oficial.com.br', 'authorized domains are normalized');
select t_err($$select * from rights_cache$$, 'the provider cache is server-only');
select t_ok((select budget_usd from rights_spend('aaaaaaaa-0000-0000-0000-000000000001')) = 30, 'spend shows the configured budget');
select t_ok((select count(*) from rights_provider_stats('aaaaaaaa-0000-0000-0000-000000000001')) >= 0, 'provider analytics are readable by members');
select t_err($$select * from rights_provider_stats('bbbbbbbb-0000-0000-0000-000000000002')$$, 'provider analytics of another tenant are refused');
reset role;

-- ───────────── Copiloto do dono (Revenue) ─────────────
insert into workspace_members values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-00000000000d', 'admin');
insert into campaigns (id, workspace_id, name, objective, status, created_by, segment_rule, template_id, message_body, simulated) values
  ('e0000000-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Copiloto simulada', 'reativacao', 'aguardando_aprovacao', 'agente', '{}', 'd0000000-0000-0000-0000-000000000001', 'Oi {{1}}', true),
  ('e0000000-0000-0000-0000-0000000000c2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Copiloto real', 'reativacao', 'aguardando_aprovacao', 'agente', '{}', 'd0000000-0000-0000-0000-000000000001', 'Oi {{1}}', false),
  ('e0000000-0000-0000-0000-0000000000c3', 'aaaaaaaa-0000-0000-0000-000000000001', 'Copiloto pular', 'reativacao', 'aguardando_aprovacao', 'agente', '{}', 'd0000000-0000-0000-0000-000000000001', 'Oi {{1}}', false);
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000b');
select t_err($$select set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"digest":"semanal"}')$$, 'operators cannot change the copilot');
select t_as('11111111-0000-0000-0000-00000000000d');
select t_err($$select set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"owner_phone":"+5548999990000"}')$$, 'admins cannot set the owner phone');
select t_ok((select (set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"digest":"semanal"}')).digest) = 'semanal', 'admins can choose what the owner receives');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"enabled":true}')$$, 'the copilot needs the owner phone before turning on');
select t_ok((select (set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"owner_phone":"+55 (48) 99999-0000","enabled":true,"owner_name":"Marcos"}')).owner_phone) = '+5548999990000', 'the owner sets the phone and turns it on');
select t_err($$select set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"digest":"toda hora"}')$$, 'unknown digest is rejected');
select t_ok((select count(*) from copilot_settings) = 1, 'owner reads the copilot settings');
select t_ok((get_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001'))->>'whatsapp' = 'true', 'the settings screen shows the WhatsApp connection');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok((select count(*) from copilot_settings) = 0, 'viewers do not see the owner phone');
select t_err($$select get_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001')$$, 'viewers cannot read the copilot screen');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from copilot_settings) = 0, 'other tenants do not see the copilot');
select t_err($$select set_copilot_settings('aaaaaaaa-0000-0000-0000-000000000001', '{"digest":"diario"}')$$, 'other tenants cannot change the copilot');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c1', '+5548999990000', 'aprovar')$$, 'users cannot call the WhatsApp decision directly');
select t_err($$insert into copilot_messages (workspace_id, direction, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', 'in', 'x')$$, 'users cannot write the copilot conversation');
reset role;
select t_as(null, 'service_role');
set role service_role;
select t_ok((copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c1', '+5521965652329', 'aprovar'))->>'reason' = 'not_owner', 'a different phone cannot approve');
select t_ok((copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c3', '+5548999990000', 'pular'))->>'status' = 'rascunho', 'skipping returns the campaign to draft');
select t_ok((copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c2', '+5548999990000', 'aprovar'))->>'reason' = 'real_sending_off', 'WhatsApp approval respects the real-sending lock');
select t_ok((copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c1', '+5548999990000', 'aprovar'))->>'status' = 'agendada', 'the owner approves from WhatsApp');
select t_ok((copilot_decide('aaaaaaaa-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-0000000000c1', '+5548999990000', 'aprovar'))->>'reason' = 'already_decided', 'a repeated tap does not approve twice');
select t_ok((copilot_decide('bbbbbbbb-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-0000000000c2', '+5548999990000', 'aprovar'))->>'reason' = 'not_owner', 'another workspace cannot decide this campaign');
select t_ok(copilot_set_digest('aaaaaaaa-0000-0000-0000-000000000001', '+5548999990000', 'alertas'), 'the owner changes the digest from WhatsApp');
select t_ok(not copilot_set_digest('aaaaaaaa-0000-0000-0000-000000000001', '+5521965652329', 'nenhum'), 'other phones cannot change the digest');
reset role;
select t_ok((select note from campaign_events where campaign_id = 'e0000000-0000-0000-0000-0000000000c1' order by id desc limit 1) = 'aprovada pelo WhatsApp do dono', 'the approval is recorded as coming from WhatsApp');
select t_ok((select count(*) from audit_logs where action = 'copilot_aprovar') = 1, 'WhatsApp approvals are audited');
select t_ok((select decision from copilot_approvals where campaign_id = 'e0000000-0000-0000-0000-0000000000c3') = 'pular', 'decisions are kept per campaign');
-- 8z. Atendimento no WhatsApp (Sales): leitura por membros com Sales ativo; escrita só pelo servidor
reset role;
insert into organization_agents (workspace_id, agent_id, status) values ('aaaaaaaa-0000-0000-0000-000000000001', 'sales', 'active')
  on conflict do nothing;
insert into wa_agent_settings (workspace_id, mode, test_numbers) values ('aaaaaaaa-0000-0000-0000-000000000001', 'test', '{+5521999990000}');
insert into wa_conversations (id, workspace_id, wa_id, contact_name) values ('f0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', '5521999990000', 'Ana');
insert into wa_messages (workspace_id, conversation_id, direction, author, body, wamid) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a1', 'in', 'customer', 'oi', 'wamid.T1');
select t_err($$insert into wa_messages (workspace_id, conversation_id, direction, author, body, wamid) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a1', 'in', 'customer', 'oi', 'wamid.T1')$$, 'the same WhatsApp message is stored once');
select t_err($$insert into wa_conversations (workspace_id, wa_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '5521999990000')$$, 'one conversation per customer number');
select t_err($$insert into wa_agent_settings (workspace_id, mode) values ('bbbbbbbb-0000-0000-0000-000000000002', 'sempre')$$, 'only known modes');
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok((select count(*) from wa_conversations) = 1 and (select count(*) from wa_messages) = 1, 'members of the workspace read its WhatsApp conversations');
select t_ok((select mode from wa_agent_settings) = 'test', 'members read the attendant mode');
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$update wa_agent_settings set mode = 'live'$$, 'not even the owner changes the mode directly (only through the server)');
select t_err($$insert into wa_messages (workspace_id, conversation_id, direction, author, body) values ('aaaaaaaa-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-0000000000a1', 'out', 'team', 'x')$$, 'users cannot write WhatsApp messages directly');
select t_err($$update wa_conversations set status = 'human'$$, 'users cannot change conversations directly');
select t_err($$delete from wa_messages$$, 'users cannot delete WhatsApp messages');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from wa_conversations) = 0 and (select count(*) from wa_messages) = 0 and (select count(*) from wa_agent_settings) = 0, 'other tenants see none of it');
reset role;
update organization_agents set status = 'paused' where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001' and agent_id = 'sales';
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_ok((select count(*) from wa_conversations) = 0, 'without Sales active the conversations are hidden');
reset role;
select t_ok(apply_retention() >= 0, 'retention runs with the WhatsApp tables');
-- 8zz. Modelos por empresa: só a equipe da Forma aplica; cada empresa vê só os seus; auditoria
reset role;
set role authenticated;
select t_as('11111111-0000-0000-0000-00000000000a');
select t_err($$select admin_apply_flow('aaaaaaaa-0000-0000-0000-000000000001', 'atendente-whatsapp', 1, '{"businessName":"X"}'::jsonb, 'active')$$, 'a customer owner cannot apply templates');
select t_err($$insert into workspace_flows (workspace_id, template_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x')$$, 'no direct writes to workspace_flows');
select t_err($$select * from admin_flows()$$, 'customers cannot list every company''s templates');
select t_as('99999999-0000-0000-0000-000000000001');
select t_ok(admin_apply_flow('aaaaaaaa-0000-0000-0000-000000000001', 'atendente-whatsapp', 1, '{"businessName":"Empresa A"}'::jsonb, 'active') is not null, 'staff applies a template to company A');
select t_ok(admin_apply_flow('bbbbbbbb-0000-0000-0000-000000000002', 'atendente-whatsapp', 1, '{"businessName":"Empresa B"}'::jsonb, 'paused') is not null, 'staff applies the same template to company B');
select t_ok(admin_apply_flow('aaaaaaaa-0000-0000-0000-000000000001', 'atendente-whatsapp', 1, '{"businessName":"Empresa A2"}'::jsonb, 'active') = (select id from workspace_flows where workspace_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'applying again updates the same row');
select t_err($$select admin_apply_flow('aaaaaaaa-0000-0000-0000-000000000001', 'atendente-whatsapp', 1, '[]'::jsonb, 'active')$$, 'params must be an object');
select t_err($$select admin_apply_flow('aaaaaaaa-0000-0000-0000-000000000001', 'Bad Id!', 1, '{}'::jsonb, 'active')$$, 'template ids are validated');
select t_err($$select admin_apply_flow('00000000-0000-0000-0000-00000000dead', 'atendente-whatsapp', 1, '{}'::jsonb, 'active')$$, 'unknown company is rejected');
select t_ok((select count(*) from admin_flows()) = 2, 'staff lists both companies');
select t_ok((select params->>'businessName' from workspace_flows where workspace_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'Empresa B', 'company B keeps its own data');
select t_as('11111111-0000-0000-0000-00000000000c');
select t_ok((select count(*) from workspace_flows) = 1 and (select params->>'businessName' from workspace_flows) = 'Empresa A2', 'a member of A sees only A''s template data');
select t_as('22222222-0000-0000-0000-00000000000a');
select t_ok((select count(*) from workspace_flows) = 1 and (select params->>'businessName' from workspace_flows) = 'Empresa B', 'a member of B sees only B''s template data');
select t_as('99999999-0000-0000-0000-000000000001');
select admin_set_flow_status((select id from workspace_flows where workspace_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 'archived');
select t_ok((select status from workspace_flows where workspace_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 'archived', 'staff removes a template from a company (kept as history)');
select t_err($$select admin_set_flow_status((select id from workspace_flows limit 1), 'deleted')$$, 'only known statuses');
reset role;
select t_ok((select count(*) from audit_logs where action in ('flow.applied', 'flow.updated', 'flow.status')) >= 4, 'every change is audited');
select 'ALL RLS TESTS PASSED' as result;
