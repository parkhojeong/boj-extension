#!/usr/bin/env python3
"""Repairs the class stubs javac compiles against (compile-classlib-teavm.bin).

The file from teavm.org/playground is TeaVM's class library with the classes renamed to
their java.* names, but the method-level annotations were not applied, so javac sees
`Throwable.getMessage0()` instead of `getMessage()`, `Object.getClass0()`, two
`StringBuilder.append(Object)` and so on. This applies them:
  @org.teavm.interop.Rename("x")  -> the method is named x
  @org.teavm.interop.Remove       -> the method is dropped
and then drops methods that repeat an earlier name + descriptor. Class names left in
TeaVM's own form (org/teavm/classlib/java/util/TMap$Entry, in the InnerClasses tables) are
mapped to the java.* name too, which is what makes nested classes like Map.Entry visible.

usage: patch-sdk.py <original.bin> <patched.bin>
Container format: gzip of repeated [u16 name length][name][u32 size][bytes].
"""
import gzip
import struct
import sys

RENAME = 'Lorg/teavm/interop/Rename;'
REMOVE = 'Lorg/teavm/interop/Remove;'


CLASSLIB = 'org/teavm/classlib/'


def java_name(name):
    """org/teavm/classlib/java/util/TMap$Entry -> java/util/Map$Entry"""
    package, _, simple = name[len(CLASSLIB):].rpartition('/')
    return f'{package}/{simple[1:]}' if simple.startswith('T') else None


def rename_classes(data, known):
    """Rewrites constant pool strings that are exactly a TeaVM class name with a java.* twin."""
    out = bytearray(data[:10])
    pos = 10
    count = struct.unpack_from('>H', data, 8)[0]
    index = 1
    while index < count:
        tag = data[pos]
        if tag == 1:
            length = struct.unpack_from('>H', data, pos + 1)[0]
            raw = data[pos + 3:pos + 3 + length]
            if raw.startswith(CLASSLIB.encode()):
                mapped = java_name(raw.decode())
                if mapped in known:
                    raw = mapped.encode()
            out += b'\x01' + struct.pack('>H', len(raw)) + raw
            pos += 3 + length
        else:
            size = {3: 5, 4: 5, 5: 9, 6: 9, 7: 3, 8: 3, 9: 5, 10: 5, 11: 5, 12: 5, 15: 4, 16: 3, 17: 5, 18: 5, 19: 3, 20: 3}[tag]
            out += data[pos:pos + size]
            pos += size
            if tag in (5, 6):
                index += 1
        index += 1
    return bytes(out) + data[pos:]


def patch_class(data):
    """Returns (patched bytes, renamed count, dropped count)."""
    pos = 8
    count = struct.unpack_from('>H', data, pos)[0]
    pos += 2
    utf8 = {}
    index = 1
    while index < count:
        tag = data[pos]
        if tag == 1:
            length = struct.unpack_from('>H', data, pos + 1)[0]
            utf8[index] = data[pos + 3:pos + 3 + length].decode('utf-8', 'replace')
            pos += 3 + length
        elif tag in (5, 6):
            pos += 9
            index += 1
        else:
            pos += {3: 5, 4: 5, 7: 3, 8: 3, 9: 5, 10: 5, 11: 5, 12: 5, 15: 4, 16: 3, 17: 5, 18: 5, 19: 3, 20: 3}[tag]
        index += 1
    pos += 6  # access, this, super
    pos += 2 + 2 * struct.unpack_from('>H', data, pos)[0]  # interfaces

    def members(p):
        """Returns ([(start, end, name, descriptor, annotation table offsets)], end offset)."""
        n = struct.unpack_from('>H', data, p)[0]
        p += 2
        out = []
        for _ in range(n):
            start = p
            name_index, descriptor_index, attributes = struct.unpack_from('>HHH', data, p + 2)
            p += 8
            annotations = []
            for _ in range(attributes):
                attribute_name, length = struct.unpack_from('>HI', data, p)
                if utf8.get(attribute_name) in ('RuntimeVisibleAnnotations', 'RuntimeInvisibleAnnotations'):
                    annotations.append(p + 6)
                p += 6 + length
            out.append((start, p, utf8[name_index], utf8[descriptor_index], annotations))
        return out, p

    _, methods_at = members(pos)  # fields
    methods, methods_end = members(methods_at)

    def element_value(p):
        tag = chr(data[p])
        p += 1
        if tag in 'BCDFIJSZsc':
            return p + 2
        if tag == 'e':
            return p + 4
        if tag == '@':
            return annotation(p)[1]
        n = struct.unpack_from('>H', data, p)[0]
        p += 2
        for _ in range(n):
            p = element_value(p)
        return p

    def annotation(p):
        """Returns ((type, {name: utf8 index of a string value}), end)."""
        type_index, pairs = struct.unpack_from('>HH', data, p)
        p += 4
        strings = {}
        for _ in range(pairs):
            name = utf8[struct.unpack_from('>H', data, p)[0]]
            p += 2
            if chr(data[p]) == 's':
                strings[name] = struct.unpack_from('>H', data, p + 1)[0]
            p = element_value(p)
        return (utf8[type_index], strings), p

    kept = []
    seen = set()
    renamed = dropped = 0
    for start, end, name, descriptor, annotation_tables in methods:
        new_name_index = None
        remove = False
        for p in annotation_tables:
            n = struct.unpack_from('>H', data, p)[0]
            p += 2
            for _ in range(n):
                (kind, strings), p = annotation(p)
                if kind == REMOVE:
                    remove = True
                elif kind == RENAME and 'value' in strings:
                    new_name_index = strings['value']
        # Constructors are already right in the stubs (TeaVM swaps <init> with a helper).
        if new_name_index is not None and '<' in name + utf8[new_name_index]:
            new_name_index = None
        if remove:
            dropped += 1
            continue
        body = bytearray(data[start:end])
        if new_name_index is not None and utf8[new_name_index] != name:
            name = utf8[new_name_index]
            struct.pack_into('>H', body, 2, new_name_index)
            renamed += 1
        if (name, descriptor) in seen:
            dropped += 1
            continue
        seen.add((name, descriptor))
        kept.append(bytes(body))
    patched = data[:methods_at] + struct.pack('>H', len(kept)) + b''.join(kept) + data[methods_end:]
    return patched, renamed, dropped


def main(source, target):
    raw = gzip.open(source).read()
    out = bytearray()
    known = set()
    pos = 0
    while pos < len(raw):
        name_length = struct.unpack_from('>H', raw, pos)[0]
        name = raw[pos + 2:pos + 2 + name_length].decode()
        pos += 2 + name_length
        pos += 4 + struct.unpack_from('>I', raw, pos)[0]
        if name.endswith('.class'):
            known.add(name[:-len('.class')])
    pos = 0
    totals = [0, 0, 0, 0]
    while pos < len(raw):
        name_length = struct.unpack_from('>H', raw, pos)[0]
        name = raw[pos + 2:pos + 2 + name_length]
        pos += 2 + name_length
        size = struct.unpack_from('>I', raw, pos)[0]
        body = raw[pos + 4:pos + 4 + size]
        pos += 4 + size
        if name.endswith(b'.class'):
            relinked = rename_classes(body, known)
            totals[3] += relinked != body
            body, renamed, dropped = patch_class(relinked)
            totals[0] += bool(renamed or dropped)
            totals[1] += renamed
            totals[2] += dropped
        out += struct.pack('>H', len(name)) + name + struct.pack('>I', len(body)) + body
    with open(target, 'wb') as f:
        f.write(gzip.compress(bytes(out), 9, mtime=0))
    print(f'{totals[0]} classes changed: {totals[1]} methods renamed, {totals[2]} dropped; '
          f'class names fixed in {totals[3]} classes')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
