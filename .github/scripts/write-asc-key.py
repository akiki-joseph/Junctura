#!/usr/bin/env python3
"""Writes the App Store Connect API key from the ASC_KEY_P8 secret to a file Xcode can read.

  ASC_KEY_P8=... python3 write-asc-key.py /path/AuthKey_XXXXXXXXXX.p8

The secret may be the text of the .p8 file as Apple gave it, the same text with its line breaks lost
(pasting on a phone often does that), or the whole file encoded as base64. Nothing of the key is printed.
"""
import base64
import os
import re
import sys


def body_of(text):
    """The base64 body of a PEM private key, without header, footer or white space ('' if there is none)."""
    m = re.search(r'-----BEGIN PRIVATE KEY-----(.*?)-----END PRIVATE KEY-----', text, re.S)
    return re.sub(r'[^A-Za-z0-9+/=]', '', m.group(1)) if m else ''


def pem(secret):
    secret = (secret or '').strip().replace('\\n', '\n')
    body = body_of(secret)
    if not body:
        try:  # the whole file as base64
            body = body_of(base64.b64decode(re.sub(r'\s', '', secret), validate=True).decode('ascii'))
        except Exception:
            body = ''
    if not body:  # only the middle part was pasted
        body = re.sub(r'\s', '', secret)
    try:
        der = base64.b64decode(body, validate=True)
    except Exception:
        der = b''
    # An App Store Connect key is a small PKCS#8 file (an elliptic-curve key): it starts with 0x30
    if len(der) < 100 or len(der) > 400 or der[0] != 0x30:
        return None
    lines = [body[i:i + 64] for i in range(0, len(body), 64)]
    return '-----BEGIN PRIVATE KEY-----\n' + '\n'.join(lines) + '\n-----END PRIVATE KEY-----\n'


if __name__ == '__main__':
    out = pem(os.environ.get('ASC_KEY_P8'))
    if not out:
        print('::error::The ASC_KEY_P8 secret is not an App Store Connect key. Open the AuthKey_….p8 file you '
              'downloaded from App Store Connect as text, copy all of it (from -----BEGIN PRIVATE KEY----- to '
              '-----END PRIVATE KEY-----) and save the secret again.')
        sys.exit(1)
    fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(out)
    print('App Store Connect key written.')
