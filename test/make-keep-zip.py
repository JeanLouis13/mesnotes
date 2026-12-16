# Fabrique un faux export Google Takeout (Keep) pour le test d'import (s5).
import zipfile, json, struct, zlib, os
os.makedirs('/tmp/keep', exist_ok=True)
def png(w,h,rgb):
    raw=b''.join(b'\x00'+bytes(rgb)*w for _ in range(h))
    def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
notes=[
 {"color":"YELLOW","isTrashed":False,"isPinned":True,"isArchived":False,"textContent":"Acheter des ampoules\nhttps://exemple.fr","title":"Bricolage","userEditedTimestampUsec":1700000000000000,"createdTimestampUsec":1690000000000000,"labels":[{"name":"Maison"}],"annotations":[{"url":"https://exemple.fr","title":"x","source":"WEBLINK"}]},
 {"color":"CERULEAN","isTrashed":False,"isPinned":False,"isArchived":True,"title":"Liste Noël","listContent":[{"text":"Jouet","isChecked":False},{"text":"Chocolats","isChecked":True}],"userEditedTimestampUsec":1700000000000000,"createdTimestampUsec":1691000000000000,"labels":[{"name":"Famille"}]},
 {"color":"DEFAULT","isTrashed":False,"isPinned":False,"isArchived":False,"title":"Photo plaque","textContent":"","attachments":[{"filePath":"1a2b3c.jpeg","mimetype":"image/png"}],"userEditedTimestampUsec":1700000000000000,"createdTimestampUsec":1692000000000000},
 {"color":"RED","isTrashed":True,"isPinned":False,"isArchived":False,"title":"Vieille note","textContent":"supprimée","userEditedTimestampUsec":1700000000000000,"createdTimestampUsec":1693000000000000},
]
with zipfile.ZipFile('/tmp/keep/takeout-20261216.zip','w',zipfile.ZIP_DEFLATED) as z:
    for i,n in enumerate(notes):
        z.writestr(f'Takeout/Keep/note{i}.json', json.dumps(n))
        z.writestr(f'Takeout/Keep/note{i}.html', '<html></html>')
    z.writestr('Takeout/Keep/1a2b3c.png', png(40,30,(0,128,255)))
print('ok')
