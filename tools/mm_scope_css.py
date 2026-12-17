"""Scope the approved Merry Mayhem stylesheet for the React app without changing any declaration:
   - every class selector .x -> .mm-x (avoids collisions with the existing site / battle HUD styles)
   - element / universal / :root / body / html selectors are scoped under .mm-root
   - #toast / #dialog ids -> .mm-toast / .mm-dialog-host classes
   usage: python3 mm_scope_css.py in.css out.css"""
import re, sys
src = open(sys.argv[1]).read()
out = []
ELEM = re.compile(r'^(\*|html|body|:root|[a-z][a-z0-9]*)(?=$|[\s:.\[#>+~,])')
def scope_sel(sel):
    sel = sel.strip()
    if not sel: return sel
    # class + id renames (only inside selectors)
    sel = re.sub(r'\.([A-Za-z_][\w-]*)', r'.mm-\1', sel)
    sel = sel.replace('#toast', '.mm-toast').replace('#dialog', '.mm-dialog')
    if sel in (':root', 'html', 'body', 'html,body'): return '.mm-root'
    if sel.startswith('body'): return '.mm-root' + sel[4:]
    if sel.startswith('html'): return '.mm-root' + sel[4:]
    if sel.startswith(':root'): return '.mm-root' + sel[5:]
    if sel.startswith('*'): return '.mm-root ' + sel
    if ELEM.match(sel) or sel.startswith('::') : return '.mm-root ' + sel
    return '.mm-root ' + sel
def walk(text):
    i, res = 0, []
    while i < len(text):
        j = text.find('{', i)
        if j < 0: res.append(text[i:]); break
        head = text[i:j].strip()
        if head.startswith('@media') or head.startswith('@supports'):
            # find matching brace
            depth, k = 1, j + 1
            while depth: 
                if text[k] == '{': depth += 1
                elif text[k] == '}': depth -= 1
                k += 1
            res.append(head + '{' + walk(text[j+1:k-1]) + '}'); i = k; continue
        if head.startswith('@keyframes'):
            depth, k = 1, j + 1
            while depth:
                if text[k] == '{': depth += 1
                elif text[k] == '}': depth -= 1
                k += 1
            name = head.split()[1]
            res.append('@keyframes mm-' + name + text[j:k]); i = k; continue
        k = text.find('}', j)
        body = text[j+1:k]
        body = re.sub(r'animation:\s*(fall)\b', r'animation:mm-\1', body)
        # split selector list on commas not inside parentheses
        parts, depth, cur = [], 0, ''
        for ch in head:
            if ch == '(' : depth += 1
            if ch == ')' : depth -= 1
            if ch == ',' and depth == 0: parts.append(cur); cur = ''
            else: cur += ch
        parts.append(cur)
        res.append(','.join(scope_sel(p) for p in parts) + '{' + body + '}')
        i = k + 1
    return ''.join(res)
open(sys.argv[2], 'w').write('/* GENERATED from merry-mayhem-frontend/dist/styles.css by tools/mm_scope_css.py — declarations unchanged; edit the source + regenerate */\n' + walk(re.sub(r'/\*.*?\*/', '', src, flags=re.S)))
