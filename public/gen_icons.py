import struct, zlib, os

def create_png(path, size, r, g, b):
    width, height = size, size
    raw = b''
    for y in range(height):
        raw += b'\x00'
        for x in range(width):
            cx, cy = size//2, size//2
            rr = size * 0.28
            dist = ((x-cx)**2 + (y-cy*0.85)**2)**0.5
            if dist < rr:
                raw += bytes([255, 255, 255, 255])
            elif ((x-cx+size*0.15)**2 + (y-cy*1.15)**2)**0.5 < rr*0.3:
                raw += bytes([255, 255, 255, 255])
            elif y > cy*0.4 and y < cy*1.8 and abs(x-cx) < size*0.08:
                raw += bytes([255, 255, 255, 255])
            elif y > cy*1.15 and y < cy*1.5 and abs(x-cx+size*0.06) < size*0.12:
                raw += bytes([255, 255, 255, 255])
            elif y > cy*0.3 and y < cy*0.65 and abs(x-cx-size*0.06) < size*0.12:
                raw += bytes([255, 255, 255, 255])
            else:
                raw += bytes([r, g, b, 255])

    def chunk(ctype, data):
        c = ctype + data
        return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xffffffff)

    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    out = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', ihdr)
    out += chunk(b'IDAT', zlib.compress(raw))
    out += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(out)

public = os.path.dirname(os.path.abspath(__file__))
create_png(os.path.join(public, 'icon-192.png'), 192, 24, 95, 165)
create_png(os.path.join(public, 'icon-512.png'), 512, 24, 95, 165)
print('Icons created successfully')
