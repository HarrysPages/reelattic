"""Check the immutable DEC-014 reservation. Independent QA is documented privately."""
import json
import os
from pathlib import Path
import re
import sys
import time


def verify(record, expected, env, now):
    if (env['GITHUB_ACTOR'] != 'HarrysPages' or
            env['GITHUB_REPOSITORY'] != 'HarrysPages/reelattic' or
            env['GITHUB_REF'] != 'refs/heads/main' or
            env['GITHUB_EVENT_NAME'] != 'workflow_dispatch' or
            env['GITHUB_RUN_ATTEMPT'] != '1' or
            [p['sha'] for p in record['parents']] != [env['GITHUB_SHA']]):
        raise ValueError('Invalid delivery context')
    binding, decision = record['message'].split('\n')
    match = re.fullmatch(r'DEC-014 (routine_candidate|personal_review) ([0-9]{10}) ([0-9a-f]{64})', decision)
    if binding != expected or not match or not 0 <= now-int(match[2]) < 3600:
        raise ValueError('Missing, stale or mismatched decision')
    return match[1]


if __name__ == '__main__':
    print(verify(json.loads(Path(sys.argv[1]).read_text()), sys.argv[2], os.environ, int(time.time())))
