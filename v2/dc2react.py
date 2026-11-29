"""Compile a Design Component (.dc.html) into a React module: same template, same logic class.
Holes {{path}}, <sc-for list as>, <sc-if value>, JSX-style events. Output: ES module text."""
import re, json, sys
from html.parser import HTMLParser
VOID={'area','base','br','col','embed','hr','img','input','link','meta','source','track','wbr'}
ATTR={'class':'className','for':'htmlFor','onclick':'onClick','oninput':'onChange','onchange':'onChange','onmousemove':'onMouseMove','onmouseenter':'onMouseEnter',
'viewbox':'viewBox','preserveaspectratio':'preserveAspectRatio','tabindex':'tabIndex','inputmode':'inputMode','autocomplete':'autoComplete','maxlength':'maxLength',
'readonly':'readOnly','colspan':'colSpan','rowspan':'rowSpan','srcset':'srcSet','crossorigin':'crossOrigin','referrerpolicy':'referrerPolicy'}
HOLE=re.compile(r'\{\{\s*([^}]+?)\s*\}\}')
class Node:
    def __init__(s,tag,attrs,parent): s.tag=tag; s.attrs=attrs; s.children=[]; s.parent=parent
class P(HTMLParser):
    def __init__(s):
        super().__init__(convert_charrefs=True); s.root=Node('#root',[],None); s.cur=s.root
    def handle_starttag(s,tag,attrs):
        n=Node(tag,attrs,s.cur); s.cur.children.append(n)
        if tag not in VOID: s.cur=n
    def handle_startendtag(s,tag,attrs): s.cur.children.append(Node(tag,attrs,s.cur))
    def handle_endtag(s,tag):
        if tag in VOID: return
        n=s.cur
        while n is not None and n.tag!=tag: n=n.parent
        if n is not None: s.cur=n.parent
    def handle_data(s,d): s.cur.children.append(d)
def jsstr(x): return json.dumps(x,ensure_ascii=False)
def expr(path): 
    path=path.strip()
    if path in ('true','false','null'): return path
    if re.fullmatch(r'-?\d+(\.\d+)?',path): return path
    return 'G(s,%s)'%jsstr(path)
def value(v):
    if v is None: return 'true'
    m=HOLE.fullmatch(v.strip())
    if m: return expr(m.group(1))
    parts=[]; last=0
    for m in HOLE.finditer(v):
        if m.start()>last: parts.append(jsstr(v[last:m.start()]))
        parts.append('S(%s)'%expr(m.group(1))); last=m.end()
    if last<len(v): parts.append(jsstr(v[last:]))
    return '+'.join(parts) if parts else '""'
def camel(k): return re.sub(r'-([a-z])',lambda m:m.group(1).upper(),k)
def gen(n, svg=False):
    if isinstance(n,str):
        if not n.strip():
            return None if '\n' in n else jsstr(n)
        out=[]; last=0
        for m in HOLE.finditer(n):
            if m.start()>last: out.append(jsstr(n[last:m.start()]))
            out.append('S(%s)'%expr(m.group(1))); last=m.end()
        if last<len(n): out.append(jsstr(n[last:]))
        return ','.join(out)
    a=dict(n.attrs)
    kids=lambda sv: ','.join(c for c in (gen(x,sv) for x in n.children) if c)
    if n.tag=='sc-for':
        lst=HOLE.fullmatch(a['list'].strip()).group(1); as_=a.get('as','item')
        return '...((G(s,%s)||[]).map((it,i)=>((s)=>h(F,{key:i},%s))(X(s,%s,it,i))))'%(jsstr(lst),kids(svg) or 'null',jsstr(as_))
    if n.tag=='sc-if':
        cond=HOLE.fullmatch(a['value'].strip()).group(1)
        return '(%s?h(F,null,%s):null)'%(expr(cond),kids(svg) or 'null')
    if n.tag=='dc-import': raise SystemExit('dc-import not supported')
    sv=svg or n.tag=='svg'
    props=[]
    for k,v in n.attrs:
        if k.startswith('hint-'): continue
        if k=='style': props.append('style:ST(%s)'%value(v)); continue
        if k.startswith('aria-') or k.startswith('data-'): name=k
        elif k in ATTR: name=ATTR[k]
        elif sv and '-' in k: name=camel(k)
        else: name=k
        if n.tag in ('input','textarea','select') and name=='value': name='value'
        props.append('%s:%s'%(jsstr(name),value(v)))
    return 'h(%s,{%s}%s)'%(jsstr(n.tag),','.join(props),(','+kids(sv)) if n.children else '')
def compile_dc(src, name):
    head=src[src.index('<x-dc>')+6:src.index('</x-dc>')]
    helmet=''
    if '<helmet>' in head:
        helmet=head[head.index('<helmet>')+8:head.index('</helmet>')]; head=head[:head.index('<helmet>')]+head[head.index('</helmet>')+9:]
    css='\n'.join(re.findall(r'<style>(.*?)</style>',helmet,re.S))
    sm=re.search(r'<script type="text/x-dc"[^>]*data-props=\'(.*?)\'>(.*?)</script>',src,re.S)
    props=json.loads(sm.group(1).replace('&#39;',"'").replace('&amp;','&')); code=sm.group(2)
    defaults={k:v.get('default') for k,v in props.items() if isinstance(v,dict) and 'default' in v and not k.startswith('$')}
    title=re.search(r'<title>(.*?)</title>',src).group(1)
    p=P(); p.feed(head.strip())
    body=','.join(c for c in (gen(x) for x in p.root.children) if c)
    code=code.replace('class Component extends DCLogic','class Component extends DCLogic',1)
    js=f'''import {{ DCLogic, h, F, G, S, ST, X }} from "../rt.js";
{code}
Component.tpl = (s) => h(F,null,{body});
Component.defaults = {jsstr(defaults)};
export default Component;
export const title = {jsstr(title)};
'''
    return js, css
if __name__=='__main__':
    src=open(sys.argv[1]).read(); js,css=compile_dc(src,'x'); print(js[:400]); print(len(js),len(css))
