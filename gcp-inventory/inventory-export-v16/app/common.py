import os, datetime as D, hashlib
PROJECT = os.environ.get('PROJECT', 'main-business-514122')
REGION = os.environ.get('REGION', 'us-west1')
DATASET = os.environ.get('DATASET', 'inventory')
BUCKET = os.environ.get('BUCKET', 'main-business-514122-inventory')
def T(name): return f'{PROJECT}.{DATASET}.{name}'
def now(): return D.datetime.now(D.timezone.utc)
def iso(dt): return dt.strftime('%Y-%m-%dT%H:%M:%S.%fZ')
def iso_ms(dt): return dt.astimezone(D.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + f'{dt.microsecond // 1000:03d}Z'
def h(s, n=16): return hashlib.sha1(s.encode()).hexdigest()[:n]
