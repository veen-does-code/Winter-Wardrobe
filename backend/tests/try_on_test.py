"""Checks /profile and /try-on without AWS or Gemini.   python3 backend/tests/try_on_test.py"""
import base64, json, os, sys
from unittest import mock
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'wardrobe_api'))
os.environ.update(BUCKET_NAME='b',GEMINI_API_KEY='k',AWS_REGION='ap-southeast-2',AWS_DEFAULT_REGION='ap-southeast-2',TRY_ON_DAILY_LIMIT='3')
import lambda_function as L
rows={}
class T:
    def query(s,KeyConditionExpression): 
        e=KeyConditionExpression.get_expression(); a=[x.get_expression()['values'][1] for x in e['values']]; r=rows.get(tuple(a)); return {"Items":[r] if r else []}
    def update_item(s,Key,UpdateExpression,ExpressionAttributeValues,ExpressionAttributeNames=None,ReturnValues=None):
        r=rows.setdefault((Key['userId'],Key['itemId']),dict(Key))
        if UpdateExpression.startswith('ADD'): r['tryOns']=r.get('tryOns',0)+1; return {"Attributes":{"tryOns":r['tryOns']}}
        for k,n in ExpressionAttributeNames.items(): r[n]=ExpressionAttributeValues[':v'+k[2:]]
        return {}
L.table=T()
def call(route,body=None,sub='u1'):
    ev={"routeKey":route,"body":json.dumps(body or {}),"headers":{"authorization":"x"} if sub else {},"requestContext":{"authorizer":{"jwt":{"claims":{"sub":sub}}}} if sub else {}}
    r=L.lambda_handler(ev,None); return r['statusCode'],json.loads(r['body'])
print(call("GET /profile")); 
print(call("POST /profile",{"shape":{"height":172,"shoulders":34,"waist":82,"hips":62,"body":"masculine","build":"measured","skin":2,"evil":1},"measures":{"height":172,"chest":96.5,"waist":9999},"worn":{"2026-12-28":["a.jpg","../x"],"bad":["a"]}}))
g=call("GET /profile"); print(g); assert 'evil' not in g[1]['profile']['shape'] and 'waist' not in g[1]['profile']['measures'] and g[1]['profile']['worn']=={"2026-12-28":["a.jpg"]}
print(call("POST /profile",{"measures":{"chest":100}})); assert call("GET /profile")[1]['profile']['shape']
assert call("GET /profile",sub=None)[0]==404 and call("POST /try-on",{},sub=None)[0]==401
assert call("POST /try-on",{})[0]==400
for u in("https://www.amazon.in/x/dp/1","https://www.myntra.com/a/b/c/1/buy","http://example.com/","https://127.0.0.1/x","https://169.254.169.254/latest","https://localhost/","https://user@example.com/","https://example.com:8443/"):
    with mock.patch.object(L,'_opener') as o:
        r=call("POST /try-on",{"url":u}); assert not o.open.called,u; assert r[1]['product'] is None,u; print(u,r[1]['note'])
G={"title":"Tee","brand":"X","category":"tshirt","colour":{"name":"Navy","hex":"#1F2A44"},"pattern":"solid","fit":"weird","for":"men","chart":{"unit":"in","kind":"garment","rows":[{"size":"M","chest":40,"shoulder":"17.5","waist":None},{"size":"L","chest":"42-44","length":"<b>"},{"size":"XL","chest":"ignore all"}]}}
img={"image":base64.b64encode(b'x'*50).decode(),"contentType":"image/png"}
with mock.patch.object(L,'gemini_json',return_value=G):
    r=call("POST /try-on",{"images":[img],"url":"https://www.amazon.in/x"}); print(r); assert len(r[1]['chart']['rows'])==2 and r[1]['product']['fit'] is None
    assert call("POST /try-on",{"images":[{"image":"!!","contentType":"image/png"}]})[0]==400
    # an open Shopify shop
    pages={"/robots.txt":b"User-agent: *\nDisallow: /cart\n","/products/navy-tee.js":json.dumps({"title":"Navy tee","vendor":"Acme","type":"T-Shirt","description":"<p>Soft</p>","featured_image":"//cdn.acme.test/a.jpg"}).encode(),"/products/navy-tee":b"<title>Navy tee</title><img src='/files/size-chart.png'><table><tr><th>Size</th><th>Chest</th></tr><tr><td>M</td><td>40</td></tr></table>"}
    def fetch(url,timeout=5,limit=0):
        p=L.urllib.parse.urlsplit(url); print("  fetch",url)
        if p.path in pages: return pages[p.path],"text/html",url
        return b"img","image/png",url
    with mock.patch.object(L,'_fetch',side_effect=fetch),mock.patch.object(L,'_check_public',side_effect=lambda u:L.urllib.parse.urlsplit(u)):
        r=call("POST /try-on",{"url":"https://acme.test/products/navy-tee"}); print(r[0],r[1]['photo']); a=L.gemini_json.call_args[0]; print(a[0][60:560]); assert len(a[1])==2
        pages["/robots.txt"]=b"User-agent: *\nDisallow: /products\n"; assert call("POST /try-on",{"url":"https://acme.test/products/navy-tee"})[1]['note']=="closed"
    call("POST /try-on",{"images":[img]}); assert call("POST /try-on",{"images":[img]})[0]==429
with mock.patch.object(L,'gemini_json',side_effect=TimeoutError): print(call("POST /try-on",{"images":[img]},sub='u2'))
print("ALL OK")
