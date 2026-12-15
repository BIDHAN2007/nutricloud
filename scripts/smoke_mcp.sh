#!/usr/bin/env bash
set -u
export DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5433/nutricloud"
export ACCESS_TOKEN_SECRET="dev-local-access-secret-0123456789"
export JWT_ISSUER="nutricloud"
export MCP_HTTP_PORT=4001
cd /home/z/my-project/nutricloud/apps/api && node dist/main.js > /tmp/api.log 2>&1 & API_PID=$!
cd /home/z/my-project/nutricloud/apps/mcp && node dist/index.js > /tmp/mcp.log 2>&1 & MCP_PID=$!
sleep 6
BASE=http://127.0.0.1:4000/api/v1
TOKEN_A=$(curl -s -X POST $BASE/auth/login/password -H 'content-type: application/json' -d '{"email":"admin.apollo@nutricloud.example.in","password":"ChangeMe#2024"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['data']['accessToken'])")
TOKEN_B=$(curl -s -X POST $BASE/auth/login/password -H 'content-type: application/json' -d '{"email":"admin.fortis@nutricloud.example.in","password":"ChangeMe#2024"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['data']['accessToken'])")
echo "== MCP health =="; curl -s http://127.0.0.1:4001/mcp/health; echo
echo "== unauthenticated tools/call (expect 401) =="
curl -s -o /tmp/m1.json -w "HTTP %{http_code}\n" -X POST http://127.0.0.1:4001/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"calculate_bmi","arguments":{"weightKg":70,"heightCm":175}}}'; head -c 120 /tmp/m1.json; echo
echo "== initialize (Apollo admin) =="
curl -s -D /tmp/mh.txt -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"probe","version":"1"}}}' -o /tmp/init.txt
grep -i "mcp-session-id" /tmp/mh.txt | head -1
head -c 260 /tmp/init.txt; echo
echo "== tools/list =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' -o /tmp/tools.txt
python3 - <<'PY'
import json,re
raw=open('/tmp/tools.txt').read()
m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
names=[t['name'] for t in d['result']['tools']]
print('tools count:', len(names)); print('tools:', ', '.join(names))
PY
echo "== tools/call calculate_bmi (pure) =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"calculate_bmi","arguments":{"weightKg":70,"heightCm":175}}}' -o /tmp/bmi.txt
python3 -c "
import json,re
raw=open('/tmp/bmi.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
inner=json.loads(d['result']['content'][0]['text'])
print('BMI tool:', inner['data'])
"
echo "== tools/call search_patients (scoped) =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"search_patients","arguments":{"query":"Gupta"}}}' -o /tmp/sp.txt
python3 -c "
import json,re
raw=open('/tmp/sp.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
inner=json.loads(d['result']['content'][0]['text'])
pats=inner['data']['patients']
print('found:', [p['fullName'] for p in pats])
APOLLO_ID=[p for p in pats if p['fullName']=='Ramesh Gupta'][0]['id'] if pats else ''
open('/tmp/apollo_id.txt','w').write(APOLLO_ID)
"
APOLLO_ID=$(cat /tmp/apollo_id.txt)
echo "== CROSS-TENANT get_patient_profile: Fortis admin asks for Apollo patient (expect TENANT_VIOLATION / NOT_FOUND, never data) =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_B" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "{\"jsonrpc\":\"2.0\",\"id\":5,\"method\":\"tools/call\",\"params\":{\"name\":\"get_patient_profile\",\"arguments\":{\"patientId\":\"$APOLLO_ID\"}}}" -o /tmp/xt.txt
python3 -c "
import json,re
raw=open('/tmp/xt.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
inner=json.loads(d['result']['content'][0]['text'])
assert 'Ramesh' not in json.dumps(inner), 'LEAK!'
print('cross-tenant result (safe):', inner['error'] or inner['data'])
"
echo "== consequential write without confirm (expect CONFIRMATION_REQUIRED) =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"register_patient","arguments":{"fullName":"MCP Test Patient","mobile":"9812345699","dateOfBirth":"1991-04-04","gender":"FEMALE"}}}' -o /tmp/cw.txt
python3 -c "
import json,re
raw=open('/tmp/cw.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
inner=json.loads(d['result']['content'][0]['text'])
print('unconfirmed write:', inner['error']['code'])
"
echo "== same write WITH confirm=true =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"register_patient","arguments":{"confirm":true,"fullName":"MCP Test Patient","mobile":"9812345699","dateOfBirth":"1991-04-04","gender":"FEMALE","bloodGroup":"O+"}}}' -o /tmp/cw2.txt
python3 -c "
import json,re
raw=open('/tmp/cw2.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
inner=json.loads(d['result']['content'][0]['text'])
print('confirmed write:', inner['data'] or inner['error'])
"
echo "== resources/list =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":8,"method":"resources/list","params":{}}' -o /tmp/rl.txt
python3 -c "
import json,re
raw=open('/tmp/rl.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
print('resources:', [r['uri'] for r in d['result']['resources']])
"
echo "== prompts/list =="
curl -s -X POST http://127.0.0.1:4001/mcp -H "Authorization: Bearer $TOKEN_A" -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":9,"method":"prompts/list","params":{}}' -o /tmp/pl.txt
python3 -c "
import json,re
raw=open('/tmp/pl.txt').read(); m=re.search(r'data: (.*)',raw)
d=json.loads(m.group(1) if m else raw)
print('prompts:', [p['name'] for p in d['result']['prompts']])
"
echo "== audit rows created by MCP =="
node -e "const{PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.auditLog.count({where:{source:'MCP'}}).then(async c=>{console.log('MCP audit rows:',c);await p.\$disconnect();process.exit(0)})"
kill $API_PID $MCP_PID 2>/dev/null
echo MCP-SMOKE-DONE
