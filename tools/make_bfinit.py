#!/usr/bin/env python3
"""Erzeugt js/bfinit.js: Blowfish-Startwerte (P-Array + S-Boxen) = Nachkommastellen von Pi (hex)."""

WORDS = 18 + 4 * 256
BITS = WORDS * 32 + 64

def atan_inv(x, one):
    # arctan(1/x) * one, Ganzzahl-Reihe
    total = term = one // x
    x2, n, sign = x * x, 3, -1
    while term:
        term //= x2
        total += sign * (term // n)
        sign, n = -sign, n + 2
    return total

one = 1 << BITS
pi = 4 * (4 * atan_inv(5, one) - atan_inv(239, one))
frac = pi - (3 << BITS)
words = [(frac >> (BITS - 32 * (i + 1))) & 0xFFFFFFFF for i in range(WORDS)]
assert words[0] == 0x243F6A88
with open('js/bfinit.js', 'w') as f:
    f.write("'use strict';\n// Blowfish-Startwerte (Hex-Stellen von Pi), erzeugt von tools/make_bfinit.py\n")
    f.write('const BF_INIT = new Uint32Array([' + ','.join('0x%08x' % w for w in words) + ']);\n')
print('ok', hex(words[-1]))
