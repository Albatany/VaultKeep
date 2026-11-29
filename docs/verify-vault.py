#!/usr/bin/env python3
"""Open a VaultKeep v2 vault file with standard tools, independent of the app.

Why this exists: a vault format you cannot check is a vault format you have to trust. This script
decrypts the file with Python's hashlib (scrypt) and the `cryptography` package (AES-256-GCM), so
anyone can confirm that the file is plain, standard cryptography with nothing exotic inside, and
that your data is never locked to this one program.

    pip install cryptography
    python3 verify-vault.py path/to/vault.vk            # asks for the master password, prints a summary
    python3 verify-vault.py path/to/vault.vk --show     # also prints usernames and passwords

Be careful with --show: it prints secrets to your terminal.

File format (VKV2), JSON:
    magic "VKV2", kdf {alg "scrypt", N, r, p, salt(base64)}, iv(12 bytes), tag(16 bytes), ct
    key  = scrypt(NFKC(password) as UTF-8, salt, N, r, p, 32 bytes)
    data = AES-256-GCM(key, iv, ct, tag) with AAD = "VKV2|scrypt|N|r|p|<salt as lowercase hex>"
"""
import base64
import getpass
import hashlib
import json
import sys
import unicodedata

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def decrypt(path, password):
    with open(path, "rb") as f:
        v = json.load(f)
    k = v["kdf"]
    if v.get("magic") != "VKV2" or k.get("alg") != "scrypt":
        raise ValueError("not a VaultKeep v2 vault")
    salt = base64.b64decode(k["salt"])
    key = hashlib.scrypt(
        unicodedata.normalize("NFKC", password).encode("utf-8"),
        salt=salt, n=k["N"], r=k["r"], p=k["p"], maxmem=256 * k["N"] * k["r"], dklen=32,
    )
    aad = f"VKV2|scrypt|{k['N']}|{k['r']}|{k['p']}|{salt.hex()}".encode()
    sealed = base64.b64decode(v["ct"]) + base64.b64decode(v["tag"])  # the library expects ciphertext || tag
    try:
        plain = AESGCM(key).decrypt(base64.b64decode(v["iv"]), sealed, aad)
    except Exception:
        raise ValueError("wrong password, or the file was modified") from None
    return json.loads(plain)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        sys.exit(__doc__)
    try:
        data = decrypt(args[0], getpass.getpass("Master password: "))
    except (ValueError, OSError) as err:
        sys.exit(f"Could not open the vault: {err}")
    entries = data["entries"]
    print(f"Decrypted OK: {len(entries)} entries, {len(data.get('icons', {}))} cached icons.")
    for e in entries:
        line = f"  - {e.get('title', '?')}"
        if "--show" in sys.argv:
            line += f"  user={e.get('username', '')!r}  password={e.get('password', '')!r}"
        print(line)


if __name__ == "__main__":
    main()
