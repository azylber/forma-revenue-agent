window.formaSubmit = async (p) => {
  const r = await fetch('https://fhpldqsybyvmlvrxdaxg.supabase.co/rest/v1/rpc/submit_prospect', { method: 'POST', headers: { 'content-type': 'application/json', apikey: 'sb_publishable_BjgLxOhiY-Ff64AHPLpbjA_1fIueW2H', authorization: 'Bearer sb_publishable_BjgLxOhiY-Ff64AHPLpbjA_1fIueW2H' }, body: JSON.stringify({ p }) });
  if (!r.ok) throw new Error('submit failed ' + r.status);
  return r.json();
};
